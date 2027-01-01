// ============================================================
// 마니버스 수소충전소 실시간 현황 중계 — 한국석유관리원 (공공데이터포털)
//   · 15133338 수소충전소 실시간정보          https://apis.data.go.kr/B552532/h2nbiz_3/currentInfo
//   · 15161364 충전소별 대기차량대수 세분화   https://apis.data.go.kr/B552532/h2nbiz_5/waitVhcleInfo
//
//   GET /functions/v1/hydrogen-status?q=원창
//   → { ok, source: "kpetro_hydrogen", updatedAt, query, count, totalStations,
//       waitSourceOk, waitError?, stations: [{ id, name, operStatus, operCode, posStatus,
//       congestion, congestionCode, ttPressure, waitTotal, waitAll, waitBus, waitCar,
//       collectedAt, statusUpdatedAt }] }
//
// - 공공데이터포털 키(DATA_GO_KR_BIS_KEY)는 Supabase secret 환경변수에서만 읽고
//   응답·로그·코드에 키 값을 적지 않습니다.
// - 인메모리 60초 캐시. 개인정보 없음 → --no-verify-jwt 공개 배포.
// - 15133338 이 오류(예: 방금 신청한 키의 CODE 30 미등록)면 있는 그대로 { ok:false, code, error }.
// - 15161364(대기차량 세분화)만 실패하면 충전소 목록은 그대로 돌려주고 waitSourceOk:false 로 표시.
//
// 배포:
//   supabase functions deploy hydrogen-status --no-verify-jwt --project-ref hvpnpldmqngbjuhytutq
// ============================================================

const SERVICE_NAME = 'manibus-hydrogen-status';
export const CACHE_TTL_MS = 60000;
const UPSTREAM_TIMEOUT_MS = 12000;
const DEFAULT_CURRENT_URL = 'https://apis.data.go.kr/B552532/h2nbiz_3/currentInfo';
const DEFAULT_WAIT_URL = 'https://apis.data.go.kr/B552532/h2nbiz_5/waitVhcleInfo';
const DEFAULT_QUERY = '원창';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://songjunsuk.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

export interface HydrogenStation {
  id: string;
  name: string;
  operStatus: string;
  operCode: string;
  posStatus: string;
  congestion: string;
  congestionCode: string;
  ttPressure: number | null;
  /** 15133338 현재 대기차 대수 */
  waitTotal: number | null;
  /** 15161364 대기차량(종합) */
  waitAll: number | null;
  /** 15161364 대기차량(버스) */
  waitBus: number | null;
  /** 15161364 대기차량(승용) */
  waitCar: number | null;
  /** 15161364 데이터 수집 일자 */
  collectedAt: string;
  /** 15133338 운영상태 갱신 일자 */
  statusUpdatedAt: string;
}

export interface HydrogenPayload {
  /** currentInfo(15133338 실시간 운영정보) 성공 여부. 대기차량(15161364)만 성공하면 ok:false + partial:true */
  ok: boolean;
  partial?: boolean;
  source: 'kpetro_hydrogen';
  updatedAt: string;
  query: string;
  count: number;
  totalStations: number;
  currentSourceOk: boolean;
  currentError?: string;
  waitSourceOk: boolean;
  waitError?: string;
  stations: HydrogenStation[];
  cached?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  payload: HydrogenPayload;
}

const cache = new Map<string, CacheEntry>();

/* ─────────────────────────────────────────────────────────────
 * CORS · 응답 도우미
 * ───────────────────────────────────────────────────────────── */

function denoEnv(key: string): string {
  try {
    const d = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno;
    return (d?.env?.get?.(key) ?? '').trim();
  } catch {
    return '';
  }
}

function allowedOrigins(): Set<string> {
  const extra = denoEnv('ALLOWED_ORIGIN');
  return new Set([...(extra ? [extra] : []), ...DEFAULT_ALLOWED_ORIGINS]);
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = (request.headers.get('Origin') ?? '').trim();
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins().has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request),
      ...extraHeaders,
    },
  });
}

/* ─────────────────────────────────────────────────────────────
 * 공공데이터포털 공통 응답 파서
 * ───────────────────────────────────────────────────────────── */

export function normalizeServiceKey(raw: string | undefined): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  // 이미 URL 인코딩된 키(% 포함)가 들어 있어도 한 번 풀어 URLSearchParams 가 다시 인코딩하게 한다.
  if (value.includes('%')) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return value;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export type PortalResult =
  | { ok: true; items: Record<string, unknown>[]; totalCount: number }
  | { ok: false; code: string; message: string };

/**
 * data.go.kr JSON 응답 파서.
 * - 성공: {response:{header,body}} 또는 {header,body} (15161364 는 최상위 header/body)
 * - 실패: 403 등과 함께 {OpenAPI_ServiceResponse:{cmmMsgHeader:{errMsg,returnAuthMsg,returnReasonCode}}}
 */
export function parsePortalJson(body: unknown): PortalResult {
  const root = asRecord(body);
  if (!root) {
    return { ok: false, code: 'INVALID_RESPONSE', message: '응답 형식이 올바르지 않습니다.' };
  }
  const errEnvelope = asRecord(root.OpenAPI_ServiceResponse ?? root.openAPI_ServiceResponse);
  if (errEnvelope) {
    const hdr = asRecord(errEnvelope.cmmMsgHeader) ?? {};
    const errMsg = toText(hdr.errMsg);
    const authMsg = toText(hdr.returnAuthMsg);
    return {
      ok: false,
      code: toText(hdr.returnReasonCode) || 'ERROR',
      message: `${errMsg || '업스트림 오류'}${authMsg ? ` (${authMsg})` : ''}`,
    };
  }
  const inner = asRecord(root.response) ?? root;
  const headerRec = asRecord(inner.header);
  const bodyRec = asRecord(inner.body) ?? {};
  if (!headerRec && Object.keys(bodyRec).length === 0) {
    return { ok: false, code: 'INVALID_RESPONSE', message: '응답 형식이 올바르지 않습니다.' };
  }
  const header = headerRec ?? {};
  const code = String(header.resultCode ?? '').trim();
  const message = String(header.resultMsg ?? '').trim();
  if (code !== '00' && code !== '0') {
    return { ok: false, code: code || 'UNKNOWN', message: message || '업스트림 오류' };
  }
  const itemsWrap = asRecord(bodyRec.items);
  let items: Record<string, unknown>[] = [];
  if (itemsWrap) {
    const item = itemsWrap.item;
    if (Array.isArray(item)) {
      for (const r of item) {
        const rec = asRecord(r);
        if (rec) items.push(rec);
      }
    } else {
      const single = asRecord(item);
      if (single) items.push(single);
    }
  }
  const total = Number(bodyRec.totalCount ?? items.length);
  return { ok: true, items, totalCount: Number.isFinite(total) ? total : items.length };
}

/* ─────────────────────────────────────────────────────────────
 * 값 도우미
 * ───────────────────────────────────────────────────────────── */

function field(rec: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    if (name in rec) return rec[name];
  }
  // 대소문자 무시 폴백
  const lower = new Map(Object.keys(rec).map((k) => [k.toLowerCase(), rec[k]]));
  for (const name of names) {
    const hit = lower.get(name.toLowerCase());
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const s = String(value ?? '').trim();
  if (!s || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** 'YYYYMMDDHHMMSS' → ISO(+09:00) 로 보기 좋게. 형식이 아니면 원문 그대로 */
export function formatPortalDate(raw: unknown): string {
  const s = toText(raw).replace(/\D/g, '');
  if (s.length !== 14) return toText(raw);
  const y = s.slice(0, 4);
  const mo = s.slice(4, 6);
  const d = s.slice(6, 8);
  const hh = s.slice(8, 10);
  const mi = s.slice(10, 12);
  const ss = s.slice(12, 14);
  return `${y}-${mo}-${d}T${hh}:${mi}:${ss}+09:00`;
}

/** 15133338 행 → 기본 충전소 정보 */
export function normalizeStation(row: Record<string, unknown>): HydrogenStation | null {
  const id = toText(field(row, 'chrstn_mno'));
  const name = toText(field(row, 'chrstn_nm'));
  if (!id && !name) return null;
  const ttRaw = toNumberOrNull(field(row, 'tt_pressr'));
  return {
    id: id || name,
    name: name || id,
    operStatus: toText(field(row, 'oper_sttus_nm')),
    operCode: toText(field(row, 'oper_sttus_cd')),
    posStatus: toText(field(row, 'pos_sttus_nm')),
    congestion: toText(field(row, 'cnf_sttus_nm')),
    congestionCode: toText(field(row, 'cnf_sttus_cd')),
    ttPressure: ttRaw,
    waitTotal: toNumberOrNull(field(row, 'wait_vhcle_alge')),
    waitAll: null,
    waitBus: null,
    waitCar: null,
    collectedAt: '',
    statusUpdatedAt: formatPortalDate(field(row, 'last_mdfcn_dt')),
  };
}

/** 15161364(대기차량 세분화) 행에서 충전소 id·대기 대수 뽑기 — 필드명이 바뀌어도 찾도록 후보 다수 */
/** 15161364 실측 필드: chrstn_mno · chrstn_nm · wait_vhcle_alge(종합) · wait_vhcle_alge_bus · wait_vhcle_alge_car · last_mdfcn_dt */
export function pickWaitInfo(row: Record<string, unknown>): {
  id: string;
  name: string;
  waitAll: number | null;
  waitBus: number | null;
  waitCar: number | null;
  collectedAt: string;
} {
  const id = toText(field(row, 'chrstn_mno'));
  const name = toText(field(row, 'chrstn_nm'));
  const waitAll = toNumberOrNull(field(row, 'wait_vhcle_alge', 'wait_vhcle_alge_tot', 'wait_vhcle_alge_all'));
  const waitBus = toNumberOrNull(field(row, 'wait_vhcle_alge_bus'));
  const waitCar = toNumberOrNull(field(row, 'wait_vhcle_alge_car'));
  const collectedAt = formatPortalDate(field(row, 'last_mdfcn_dt'));
  return { id, name, waitAll, waitBus, waitCar, collectedAt };
}

/* ─────────────────────────────────────────────────────────────
 * 업스트림 호출
 * ───────────────────────────────────────────────────────────── */

async function fetchPortal(
  baseUrl: string,
  apiKey: string,
  numOfRows: number,
  pageNo: number,
): Promise<{ status: number; text: string }> {
  const url = new URL(baseUrl);
  url.searchParams.set('serviceKey', apiKey);
  url.searchParams.set('numOfRows', String(numOfRows));
  url.searchParams.set('pageNo', String(pageNo));
  url.searchParams.set('_type', 'json');
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const text = await res.text();
  return { status: res.status, text };
}

async function fetchAllItems(
  baseUrl: string,
  apiKey: string,
  pageSize = 1000,
): Promise<PortalResult> {
  const first = await fetchPortal(baseUrl, apiKey, pageSize, 1);
  let parsed: PortalResult | null = null;
  try {
    parsed = parsePortalJson(JSON.parse(first.text));
  } catch {
    parsed = null;
  }
  if (first.status < 200 || first.status >= 300) {
    // 403 등이어도 본문에 오류 코드(30 미등록 키 등)가 있으면 그 코드를 전달한다.
    if (parsed && !parsed.ok) return parsed;
    return { ok: false, code: `HTTP_${first.status}`, message: `업스트림 HTTP ${first.status}` };
  }
  if (!parsed) {
    return {
      ok: false,
      code: 'INVALID_RESPONSE',
      message: `JSON 응답이 아닙니다: ${first.text.slice(0, 120)}`,
    };
  }
  if (!parsed.ok) return parsed;
  const items = [...parsed.items];
  let total = parsed.totalCount;
  let page = 1;
  while (items.length < total && parsed.items.length >= pageSize && page < 5) {
    page += 1;
    try {
      const next = await fetchPortal(baseUrl, apiKey, pageSize, page);
      if (next.status < 200 || next.status >= 300) break;
      const nextParsed = parsePortalJson(JSON.parse(next.text));
      if (!nextParsed.ok || nextParsed.items.length === 0) break;
      items.push(...nextParsed.items);
      total = Math.max(total, nextParsed.totalCount);
    } catch {
      break;
    }
  }
  return { ok: true, items, totalCount: total };
}

export type HydrogenOutcome =
  | {
      ok: true;
      payload: Omit<HydrogenPayload, 'updatedAt' | 'source'>;
    }
  | { ok: false; error: string; code?: string; status: number };

export async function fetchHydrogenStatus(
  apiKey: string,
  query: string,
  opts: {
    currentUrl?: string;
    waitUrl?: string;
    pageSize?: number;
  } = {},
): Promise<HydrogenOutcome> {
  if (!apiKey) {
    return { ok: false, error: 'DATA_GO_KR_BIS_KEY 가 설정되지 않았습니다.', code: 'NO_API_KEY', status: 500 };
  }
  const currentUrl = opts.currentUrl ?? DEFAULT_CURRENT_URL;
  const waitUrl = opts.waitUrl ?? DEFAULT_WAIT_URL;
  // 15133338 실시간 운영정보 (운영/POS/혼잡/TT압력)
  let current: PortalResult;
  try {
    current = await fetchAllItems(currentUrl, apiKey, opts.pageSize ?? 1000);
  } catch (error) {
    current = {
      ok: false,
      code: 'UPSTREAM_UNREACHABLE',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  const currentSourceOk = current.ok;
  const currentError = current.ok ? undefined : `${current.code}: ${current.message}`;

  const stations: HydrogenStation[] = [];
  if (current.ok) {
    for (const row of current.items) {
      const st = normalizeStation(row);
      if (st) stations.push(st);
    }
  }

  // 15161364 대기차량 세분화 (종합·버스·승용) — 실측 필드 확인(2027-01-01)
  let waitSourceOk = true;
  let waitError: string | undefined;
  let wait: PortalResult | null = null;
  try {
    wait = await fetchAllItems(waitUrl, apiKey, opts.pageSize ?? 1000);
  } catch (error) {
    wait = {
      ok: false,
      code: 'UPSTREAM_UNREACHABLE',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  if (!wait.ok) {
    waitSourceOk = false;
    waitError = `${wait.code}: ${wait.message}`;
  }

  // 둘 다 실패하면 오류 — 정직하게 502
  if (!current.ok && !wait.ok) {
    return {
      ok: false,
      error: currentError ?? waitError ?? '업스트림 오류',
      code: current.ok ? undefined : current.code,
      status: current.code === 'UPSTREAM_UNREACHABLE' ? 502 : 502,
    };
  }

  if (wait.ok) {
    const byId = new Map<string, HydrogenStation>();
    const byName = new Map<string, HydrogenStation>();
    stations.forEach((s) => {
      byId.set(s.id, s);
      byName.set(s.name, s);
    });
    for (const row of wait.items) {
      const info = pickWaitInfo(row);
      let target = (info.id && byId.get(info.id)) || (info.name && byName.get(info.name)) || null;
      if (!target) {
        // currentInfo 가 아직 안 될 때(키 등록 대기 등): 대기차량 API 의 충전소 이름·대기 대수만으로 구성
        if (!info.id && !info.name) continue;
        target = {
          id: info.id || info.name,
          name: info.name || info.id,
          operStatus: '',
          operCode: '',
          posStatus: '',
          congestion: '',
          congestionCode: '',
          ttPressure: null,
          waitTotal: null,
          waitAll: info.waitAll,
          waitBus: info.waitBus,
          waitCar: info.waitCar,
          collectedAt: info.collectedAt,
          statusUpdatedAt: '',
        };
        stations.push(target);
        if (info.id) byId.set(info.id, target);
        if (info.name) byName.set(info.name, target);
        continue;
      }
      target.waitAll = info.waitAll;
      target.waitBus = info.waitBus;
      target.waitCar = info.waitCar;
      target.collectedAt = info.collectedAt;
    }
  }

  const q = query.trim();
  const matched = q
    ? stations.filter((s) => s.name.includes(q) || s.id.includes(q))
    : stations;
  return {
    ok: true,
    payload: {
      ok: currentSourceOk,
      ...(currentSourceOk ? {} : { partial: true }),
      query: q,
      count: matched.length,
      totalStations: current.ok ? stations.length : 0,
      currentSourceOk,
      ...(currentError ? { currentError } : {}),
      waitSourceOk,
      ...(waitError ? { waitError } : {}),
      stations: matched,
    },
  };
}

/* ─────────────────────────────────────────────────────────────
 * 요청 처리
 * ───────────────────────────────────────────────────────────── */

export function clearHydrogenCache(): void {
  cache.clear();
}

export function peekHydrogenCache(query: string): CacheEntry | null {
  return cache.get(query) ?? null;
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, source: 'kpetro_hydrogen', error: 'GET 만 지원합니다.' }, 405, request);
  }
  const url = new URL(request.url);
  const qParam = url.searchParams.get('q');
  const query = qParam === null ? DEFAULT_QUERY : qParam;
  const debug = url.searchParams.get('debug') === '1';
  const cacheKey = query.trim();

  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return jsonResponse({ ...hit.payload, cached: true }, 200, request);
  }

  const apiKey = normalizeServiceKey(denoEnv('DATA_GO_KR_BIS_KEY'));
  const outcome = await fetchHydrogenStatus(apiKey, query, {
    currentUrl: denoEnv('HYDROGEN_CURRENT_URL') || DEFAULT_CURRENT_URL,
    waitUrl: denoEnv('HYDROGEN_WAIT_URL') || DEFAULT_WAIT_URL,
  });
  if (!outcome.ok) {
    return jsonResponse(
      { ok: false, source: 'kpetro_hydrogen', error: outcome.error, code: outcome.code },
      outcome.status,
      request,
    );
  }
  const payload: HydrogenPayload = {
    source: 'kpetro_hydrogen',
    updatedAt: new Date().toISOString(),
    ...outcome.payload,
  };
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
  const body = debug
    ? { ...payload, debug: { currentUrl: DEFAULT_CURRENT_URL, waitUrl: DEFAULT_WAIT_URL } }
    : payload;
  return jsonResponse(body, 200, request);
}

export const config = { serviceName: SERVICE_NAME, cacheTtlMs: CACHE_TTL_MS };

const denoRuntime = (globalThis as { Deno?: { serve?: (h: (request: Request) => Response | Promise<Response>) => void } }).Deno;
if (denoRuntime && typeof denoRuntime.serve === 'function') {
  denoRuntime.serve(handler);
}
