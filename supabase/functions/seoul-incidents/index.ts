// ============================================================
// 마니버스 서울 실시간 돌발정보(TOPIS AccInfo) 중계 — 서울 열린데이터광장 OA-13315
// (Supabase Edge Function · 서울 리전 ap-northeast-2)
//
//   GET /functions/v1/seoul-incidents
//   → { ok: true, source: "seoul_topis", updatedAt, totalCount,
//       incidents: [{ id, typeCode, typeLabel, title, startedAt, expectedEndAt, lat, lon }] }
//
// - 업스트림: http://openapi.seoul.go.kr:8088/{KEY}/json/AccInfo/1/1000/
//   · 서울 열린데이터광장 키(SEOUL_OPEN_API_KEY)는 Supabase secret 환경변수에서만 읽고
//     응답·로그·코드에 키 값을 적지 않습니다.
//   · JSON 이 오지 않으면 XML(/xml/AccInfo/...)로 폴백합니다.
//   · INFO-200(해당하는 데이터가 없습니다)은 오류가 아니라 빈 목록 성공입니다.
//   · 인메모리 60초 캐시로 일일 트래픽을 보호합니다.
// - 좌표: grs80tm_x/y 는 EPSG:5181(Korea 2000 / Central Belt — GRS80 TM,
//   lat0 38°, lon0 127°, k0 1, FE 200000, FN 500000) → WGS84 위경도로 역변환합니다.
//   서울 범위(위도 37.3~37.8, 경도 126.6~127.3) 밖이면 null.
// - 개인정보 없음: 공공 도로 돌발 정보만 반환하므로 --no-verify-jwt 로 공개 배포합니다.
//
// 배포:
//   supabase functions deploy seoul-incidents --no-verify-jwt --project-ref hvpnpldmqngbjuhytutq
//   supabase secrets set SEOUL_OPEN_API_KEY=... --project-ref hvpnpldmqngbjuhytutq
// ============================================================

const SERVICE_NAME = 'manibus-seoul-incidents';
/** 실시간 돌발 목록 캐시 유지 시간 — 공공데이터 트래픽 보호용 */
export const CACHE_TTL_MS = 60000;
/** 업스트림(서울 열린데이터광장) 호출 타임아웃 */
const UPSTREAM_TIMEOUT_MS = 12000;
/** 한 번에 받아오는 최대 건수(서울 열린데이터광장 상한 1,000) */
const PAGE_SIZE = 1000;
/** 안전상 최대 페이지 수 */
const MAX_PAGES = 5;
/** 기본 업스트림 주소 — 서울 열린데이터광장 OpenAPI 는 8088 포트 HTTP 를 씁니다 */
const DEFAULT_API_BASE = 'http://openapi.seoul.go.kr:8088';
const DEFAULT_API_BASE_HTTPS = 'https://openapi.seoul.go.kr:8088';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://songjunsuk.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

/* ─────────────────────────────────────────────────────────────
 * 타입
 * ───────────────────────────────────────────────────────────── */

export interface SeoulIncident {
  id: string;
  typeCode: string;
  typeLabel: string;
  title: string;
  startedAt: string | null;
  expectedEndAt: string | null;
  lat: number | null;
  lon: number | null;
}

export interface SeoulIncidentsPayload {
  ok: true;
  source: 'seoul_topis';
  updatedAt: string;
  totalCount: number;
  incidents: SeoulIncident[];
  cached?: boolean;
}

export type ParseResult =
  | { ok: true; rows: Record<string, unknown>[]; totalCount: number }
  | { ok: false; status: 'empty' }
  | { ok: false; status: 'error'; code: string; message: string };

interface CacheEntry {
  expiresAt: number;
  payload: SeoulIncidentsPayload;
}

let incidentsCache: CacheEntry | null = null;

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
 * GRS80 TM(EPSG:5181 중부원점) → WGS84 위경도 (순수 함수)
 *   lat0 38°, lon0 127°, k0 1, FE 200,000, FN 500,000, GRS80 타원체
 *   Snyder 역 Transverse Mercator 급수. 서울 권역 오차 < 1m.
 * ───────────────────────────────────────────────────────────── */

export function tmToWgs84(x: number, y: number): { lat: number; lon: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // 0·비정상 값 방어
  if (x === 0 && y === 0) return null;
  const a = 6378137.0;
  const f = 1 / 298.257222101;
  const k0 = 1.0;
  const lat0 = (38 * Math.PI) / 180;
  const lon0 = (127 * Math.PI) / 180;
  const fe = 200000.0;
  const fn = 500000.0;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);

  const meridian = (phi: number): number =>
    a *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * phi));

  const m = meridian(lat0) + (y - fn) / k0;
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const n1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const t1 = tan1 * tan1;
  const c1 = ep2 * cos1 * cos1;
  const r1 = (a * (1 - e2)) / Math.pow(1 - e2 * sin1 * sin1, 1.5);
  const d = (x - fe) / (n1 * k0);

  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      (d * d / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * Math.pow(d, 4)) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * Math.pow(d, 6)) / 720);
  const lon =
    lon0 +
    (d -
      ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * Math.pow(d, 5)) / 120) /
      cos1;
  const latDeg = (lat * 180) / Math.PI;
  const lonDeg = (lon * 180) / Math.PI;
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return null;
  // 서울 권역 가드
  if (latDeg < 37.3 || latDeg > 37.8 || lonDeg < 126.6 || lonDeg > 127.3) return null;
  return { lat: latDeg, lon: lonDeg };
}

/* ─────────────────────────────────────────────────────────────
 * 돌발 유형 코드 → 한글 라벨
 *   A01 교통사고 · A02 차량고장 · A03 보행사고 · A04 공사 · A05 낙하물
 *   A09 기상/재해 · A10 집회및행사(10B01 훈련 · 10B02 집회 · 10B03 행사)
 *   그 밖의 코드는 '돌발'
 * ───────────────────────────────────────────────────────────── */

export function mapAccTypeLabel(accType: unknown, accDtype?: unknown): string {
  const code = String(accType ?? '').trim().toUpperCase();
  const dtype = String(accDtype ?? '').trim().toUpperCase();
  if (dtype.startsWith('10B') || code === 'A10') return '집회·행사';
  switch (code) {
    case 'A01':
    case 'A03':
      return '사고';
    case 'A02':
      return '고장';
    case 'A04':
      return '공사';
    case 'A05':
      return '낙하물';
    case 'A09':
      return '기상';
    default:
      return '돌발';
  }
}

/* ─────────────────────────────────────────────────────────────
 * 값 정리 도우미
 * ───────────────────────────────────────────────────────────── */

export function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number(dec);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** acc_info 의 HTML 엔티티·태그를 걷어내고 한 줄로 정리 */
export function cleanAccInfo(raw: unknown): string {
  const text = String(raw ?? '');
  if (!text.trim()) return '';
  const noTags = text.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const decoded = decodeEntities(noTags);
  return decoded.replace(/\s+/g, ' ').trim();
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** occr_date(YYYYMMDD) + occr_time(HHMM|HHMMSS) → KST ISO 문자열(+09:00). 형식이 어긋나면 null */
export function toKstIso(dateRaw: unknown, timeRaw: unknown): string | null {
  const d = String(dateRaw ?? '').trim();
  const t = String(timeRaw ?? '').trim();
  if (!/^\d{8}$/.test(d)) return null;
  if (!/^(\d{4}|\d{6})$/.test(t)) return null;
  const y = Number(d.slice(0, 4));
  const mo = Number(d.slice(4, 6));
  const da = Number(d.slice(6, 8));
  const hh = Number(t.slice(0, 2));
  const mi = Number(t.slice(2, 4));
  const ss = t.length === 6 ? Number(t.slice(4, 6)) : 0;
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || hh > 23 || mi > 59 || ss > 59) return null;
  const dt = new Date(Date.UTC(y, mo - 1, da, hh, mi, ss));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== da
  ) {
    return null;
  }
  return `${y}-${pad2(mo)}-${pad2(da)}T${pad2(hh)}:${pad2(mi)}:${pad2(ss)}+09:00`;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const s = String(value ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/** AccInfo row 한 건 → 정제된 돌발 항목 (id·유형·내용이 없으면 null) */
export function normalizeIncident(row: Record<string, unknown>): SeoulIncident | null {
  const id = toText(row.acc_id ?? row.ACC_ID);
  if (!id) return null;
  const typeCode = toText(row.acc_type ?? row.ACC_TYPE).toUpperCase();
  const accDtype = toText(row.acc_dtype ?? row.ACC_DTYPE);
  const title = cleanAccInfo(row.acc_info ?? row.ACC_INFO);
  if (!typeCode && !title) return null;

  const startedAt = toKstIso(row.occr_date ?? row.OCCR_DATE, row.occr_time ?? row.OCCR_TIME);
  const rawEnd = toKstIso(row.exp_clr_date ?? row.EXP_CLR_DATE, row.exp_clr_time ?? row.EXP_CLR_TIME);
  // 종료 예정이 시작보다 앞서면 잘못된 값 → 비움
  const expectedEndAt =
    rawEnd && (!startedAt || Date.parse(rawEnd) > Date.parse(startedAt)) ? rawEnd : null;

  const gx = toFiniteNumber(row.grs80tm_x ?? row.GRS80TM_X);
  const gy = toFiniteNumber(row.grs80tm_y ?? row.GRS80TM_Y);
  const point = gx !== null && gy !== null ? tmToWgs84(gx, gy) : null;

  return {
    id,
    typeCode,
    typeLabel: mapAccTypeLabel(typeCode, accDtype),
    title: title.slice(0, 300),
    startedAt,
    expectedEndAt,
    lat: point ? Number(point.lat.toFixed(6)) : null,
    lon: point ? Number(point.lon.toFixed(6)) : null,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 업스트림 응답 파서 (JSON 우선 · XML 폴백)
 * ───────────────────────────────────────────────────────────── */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** 서울 열린데이터광장 JSON 봉투(AccInfo) 파싱 */
export function parseAccInfoJson(body: unknown): ParseResult {
  const root = asRecord(body);
  const envelope = root ? asRecord(root.AccInfo ?? root.accInfo) : null;
  if (!envelope) return { ok: false, status: 'error', code: 'INVALID_RESPONSE', message: '응답 형식이 올바르지 않습니다.' };
  const result = asRecord(envelope.RESULT ?? envelope.result);
  const code = toText(result?.CODE ?? result?.code);
  const message = toText(result?.MESSAGE ?? result?.message);
  if (code === 'INFO-200') return { ok: false, status: 'empty' };
  if (code && code !== 'INFO-000') {
    return { ok: false, status: 'error', code: code || 'UNKNOWN', message: message || '업스트림 오류' };
  }
  const rawRows = envelope.row ?? envelope.ROW ?? [];
  const rows: Record<string, unknown>[] = [];
  if (Array.isArray(rawRows)) {
    for (const r of rawRows) {
      const rec = asRecord(r);
      if (rec) rows.push(rec);
    }
  } else {
    const single = asRecord(rawRows);
    if (single) rows.push(single);
  }
  const total = toFiniteNumber(envelope.list_total_count ?? envelope.LIST_TOTAL_COUNT);
  return { ok: true, rows, totalCount: total !== null ? total : rows.length };
}

function xmlTagText(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  let value = m[1].trim();
  const cdata = value.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) value = cdata[1].trim();
  return decodeEntities(value);
}

function xmlTagBlocks(block: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) out.push(m[1]);
  return out;
}

/** 서울 열린데이터광장 XML 봉투(AccInfo) 파싱 */
export function parseAccInfoXml(xml: string): ParseResult {
  const rootMatch = xml.match(/<AccInfo(?:\s[^>]*)?>([\s\S]*?)<\/AccInfo>/i);
  const inner = rootMatch ? rootMatch[1] : xml;
  const resultBlock = inner.match(/<RESULT(?:\s[^>]*)?>([\s\S]*?)<\/RESULT>/i);
  const code = resultBlock ? xmlTagText(resultBlock[1], 'CODE') : '';
  const message = resultBlock ? xmlTagText(resultBlock[1], 'MESSAGE') : '';
  if (code === 'INFO-200') return { ok: false, status: 'empty' };
  if (code && code !== 'INFO-000') {
    return { ok: false, status: 'error', code: code || 'UNKNOWN', message: message || '업스트림 오류' };
  }
  const rows = xmlTagBlocks(inner, 'row').map((block) => {
    const row: Record<string, unknown> = {};
    const fieldRe = /<([A-Za-z0-9_]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
    let m: RegExpExecArray | null;
    while ((m = fieldRe.exec(block)) !== null) {
      row[m[1]] = decodeEntities(m[2].trim());
    }
    return row;
  });
  const totalRaw = xmlTagText(inner, 'list_total_count');
  const total = toFiniteNumber(totalRaw);
  return { ok: true, rows, totalCount: total !== null ? total : rows.length };
}

/* ─────────────────────────────────────────────────────────────
 * 업스트림 호출
 * ───────────────────────────────────────────────────────────── */

function getApiKey(): string {
  return denoEnv('SEOUL_OPEN_API_KEY');
}

async function fetchPage(
  baseUrl: string,
  apiKey: string,
  format: 'json' | 'xml',
  start: number,
  end: number,
): Promise<{ status: number; text: string }> {
  // 키는 URL 경로에만 넣고 로그·응답에 남기지 않는다.
  const url = `${baseUrl}/${encodeURIComponent(apiKey)}/${format}/AccInfo/${start}/${end}/`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: format === 'json' ? 'application/json' : 'application/xml, text/xml, */*' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const text = await res.text();
  return { status: res.status, text };
}

function tryParse(format: 'json' | 'xml', text: string): ParseResult | null {
  if (format === 'json') {
    try {
      const parsed = JSON.parse(text);
      return parseAccInfoJson(parsed);
    } catch {
      return null;
    }
  }
  if (/<AccInfo|<RESULT/i.test(text)) return parseAccInfoXml(text);
  return null;
}

export interface FetchResult {
  ok: true;
  incidents: SeoulIncident[];
  totalCount: number;
}

export type FetchOutcome =
  | FetchResult
  | { ok: false; error: string; code?: string; status: number };

export async function fetchSeoulIncidentsFromUpstream(
  apiKey: string,
  bases: string[] = [DEFAULT_API_BASE, DEFAULT_API_BASE_HTTPS],
): Promise<FetchOutcome> {
  if (!apiKey) {
    return { ok: false, error: 'SEOUL_OPEN_API_KEY 가 설정되지 않았습니다.', code: 'NO_API_KEY', status: 500 };
  }
  let lastError: { error: string; code?: string; status: number } = {
    error: '업스트림에 연결하지 못했습니다.',
    code: 'UPSTREAM_UNREACHABLE',
    status: 502,
  };
  for (const base of bases) {
    for (const format of ['json', 'xml'] as const) {
      let first: { status: number; text: string };
      try {
        first = await fetchPage(base, apiKey, format, 1, PAGE_SIZE);
      } catch (error) {
        lastError = {
          error: `업스트림 호출 실패: ${error instanceof Error ? error.message : String(error)}`,
          code: 'UPSTREAM_UNREACHABLE',
          status: 502,
        };
        break; // 이 base 는 연결 자체가 안 됨 → 다음 base
      }
      if (first.status < 200 || first.status >= 300) {
        lastError = {
          error: `업스트림 HTTP ${first.status}`,
          code: 'UPSTREAM_HTTP_ERROR',
          status: 502,
        };
        continue; // 같은 base 의 다른 format 시도
      }
      const parsed = tryParse(format, first.text);
      if (!parsed) {
        lastError = { error: '업스트림 응답을 해석하지 못했습니다.', code: 'INVALID_RESPONSE', status: 502 };
        continue; // 다른 format 시도
      }
      if (!parsed.ok) {
        if (parsed.status === 'empty') return { ok: true, incidents: [], totalCount: 0 };
        const authError = parsed.code === 'INFO-100' || parsed.code === 'INFO-101' || parsed.code === 'INFO-102';
        return {
          ok: false,
          error: parsed.message || '업스트림 오류',
          code: parsed.code,
          status: authError ? 502 : 502,
        };
      }

      // 페이지 나누기 — 1,000건 이상이면 이어서 받는다
      const rows = [...parsed.rows];
      let total = parsed.totalCount;
      let page = 1;
      while (rows.length < total && parsed.rows.length >= PAGE_SIZE && page < MAX_PAGES) {
        page += 1;
        const start = page * PAGE_SIZE - PAGE_SIZE + 1;
        const end = page * PAGE_SIZE;
        try {
          const next = await fetchPage(base, apiKey, format, start, end);
          if (next.status < 200 || next.status >= 300) break;
          const nextParsed = tryParse(format, next.text);
          if (!nextParsed || !nextParsed.ok) break;
          rows.push(...nextParsed.rows);
          total = Math.max(total, nextParsed.totalCount);
          if (nextParsed.rows.length < PAGE_SIZE) break;
        } catch {
          break;
        }
      }

      const incidents: SeoulIncident[] = [];
      for (const row of rows) {
        const item = normalizeIncident(row);
        if (item) incidents.push(item);
      }
      return { ok: true, incidents, totalCount: incidents.length };
    }
  }
  return { ok: false, ...lastError };
}

/* ─────────────────────────────────────────────────────────────
 * 요청 처리
 * ───────────────────────────────────────────────────────────── */

export function clearIncidentsCache(): void {
  incidentsCache = null;
}

export function peekIncidentsCache(): CacheEntry | null {
  return incidentsCache;
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, source: 'seoul_topis', error: 'GET 만 지원합니다.' }, 405, request);
  }

  const now = Date.now();
  if (incidentsCache && incidentsCache.expiresAt > now) {
    return jsonResponse({ ...incidentsCache.payload, cached: true }, 200, request);
  }

  let outcome: FetchOutcome;
  try {
    outcome = await fetchSeoulIncidentsFromUpstream(getApiKey());
  } catch (error) {
    outcome = {
      ok: false,
      error: `서버 오류: ${error instanceof Error ? error.message : String(error)}`,
      code: 'INTERNAL_ERROR',
      status: 500,
    };
  }
  if (!outcome.ok) {
    return jsonResponse(
      { ok: false, source: 'seoul_topis', error: outcome.error, code: outcome.code },
      outcome.status,
      request,
    );
  }

  const payload: SeoulIncidentsPayload = {
    ok: true,
    source: 'seoul_topis',
    updatedAt: new Date().toISOString(),
    totalCount: outcome.totalCount,
    incidents: outcome.incidents,
  };
  incidentsCache = { expiresAt: Date.now() + CACHE_TTL_MS, payload };
  return jsonResponse(payload, 200, request);
}

export const config = { serviceName: SERVICE_NAME, cacheTtlMs: CACHE_TTL_MS };

const denoRuntime = (globalThis as { Deno?: { serve?: (h: (request: Request) => Response | Promise<Response>) => void } }).Deno;
if (denoRuntime && typeof denoRuntime.serve === 'function') {
  denoRuntime.serve(handler);
}
