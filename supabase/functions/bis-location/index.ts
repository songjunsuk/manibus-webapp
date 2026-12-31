// ============================================================
// 마니버스 실시간 버스 위치(BIS) 중계 — 인천광역시 버스위치정보(15059206) 1순위
// (Supabase Edge Function · 서울 리전 ap-northeast-2)
//
//   GET /functions/v1/bis-location?route=9500|1000|1400|1500
//   → { ok, source: "incheon_bis"|"tago", route, routeId, fetchedAt, count, totalCount, buses[] }
//
// - Cloudflare Workers 중계(workers/bis-relay)와 같은 응답 모양·파서를 그대로 이식했습니다.
//   Cloudflare 엣지에서 인천 BIS 가 04 HTTP_ERROR 로 막혀, 서울 리전 Edge Function 에서
//   인천 BIS(잔여좌석 REMAIND_SEAT 포함)를 직접 호출합니다. 실패 시에만 TAGO 로 폴백합니다.
// - 공공데이터포털 키(DATA_GO_KR_BIS_KEY)는 Supabase secret 환경변수에서만 읽고
//   응답·로그·코드에 키 값을 적지 않습니다.
// - 같은 노선 요청은 인메모리 15초 캐시로 공공데이터 일일 트래픽(10,000건)을 보호합니다.
// - 인천 BIS 게이트웨이는 요청의 Accept 헤더에 application/xml 이 없으면(별표만 보내면)
//   HTTP 200 + returnReasonCode 04 HTTP_ERROR 를 돌려준다 → fetch 에 Accept 헤더를 명시한다.
// - 개인정보 없음: 공공 버스 위치·잔여좌석만 반환하므로 --no-verify-jwt 로 공개 배포한다.
//
// 배포:
//   supabase functions deploy bis-location --no-verify-jwt --project-ref hvpnpldmqngbjuhytutq
//   supabase secrets set DATA_GO_KR_BIS_KEY=... --project-ref hvpnpldmqngbjuhytutq
// ============================================================

const SERVICE_NAME = 'manibus-bis-location';
/** 실시간 위치 캐시 유지 시간 — 공공데이터 일일 트래픽 보호용 */
const CACHE_TTL_MS = 15000;
/** 업스트림(공공데이터포털) 호출 타임아웃 */
const UPSTREAM_TIMEOUT_MS = 12000;
/** 인천 BIS 실패 후 TAGO 로 바로 가는 쿨다운 */
const INCHEON_FAIL_COOLDOWN_MS = 60000;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://songjunsuk.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

/** 인천광역시_버스위치정보 조회 (data.go.kr 15059206) — 1순위 */
const DEFAULT_INCHEON_API_BASE = 'https://apis.data.go.kr/6280000/busLocationService';
const INCHEON_BUS_LOCATION_OP = 'getBusRouteLocation';
/** 인천 BIS 잔여좌석·혼잡도의 '사용안함' 센티널 (서울·경기 차량) */
const INCHEON_UNUSED_SENTINEL = 255;
/** 인천 BIS 게이트웨이는 Accept 에 application/xml 이 없으면 04 HTTP_ERROR 를 돌려준다 */
const INCHEON_ACCEPT = 'application/xml, text/xml, */*';

/** 2026년 공공데이터포털 화면 기준 TAGO 버스위치정보 서비스 주소 — 2순위 폴백 */
const DEFAULT_API_BASE = 'https://apis.data.go.kr/1613000/BusLcInfo';
const BUS_LIST_OP = 'GetRouteAcctoBusLcList';
/** 구형(기존 문서·예제) 주소 — 신규 경로가 404/비JSON일 때만 1회 폴백 */
const LEGACY_API_BASE = 'https://apis.data.go.kr/1613000/BusLcInfoInqireService';
const LEGACY_BUS_LIST_OP = 'getRouteAcctoBusLcList';

interface RouteConfig {
  route: string;
  cityCode: string;
  /** 인천광역시 버스위치정보 노선 ID (숫자 9자리) */
  routeId: string;
  /** TAGO 노선 ID (ICB + 인천 routeId, 폴백용) */
  tagoRouteId: string;
}

/** 마니버스 4개 노선 매핑표 (2027-01-01 실호출 확인) */
const ROUTE_TABLE: Record<string, RouteConfig> = {
  '9500': { route: '9500', cityCode: '23', routeId: '165000163', tagoRouteId: 'ICB165000163' },
  '1000': { route: '1000', cityCode: '23', routeId: '165000145', tagoRouteId: 'ICB165000145' },
  '1400': { route: '1400', cityCode: '23', routeId: '165000151', tagoRouteId: 'ICB165000151' },
  '1500': { route: '1500', cityCode: '23', routeId: '165000152', tagoRouteId: 'ICB165000152' },
};

interface RelayBus {
  vehicleNo: string;
  nodeId: string;
  nodeOrd: number;
  nodeName: string;
  lat: number | null;
  lon: number | null;
  remainSeatCnt: number | null;
  congestion: number | null;
  dir: string;
  plateNo: string;
  lastBusYn: string;
  lowFloor: boolean | null;
  busId: string;
  pathSeq: number | null;
}

type BusLocationSource = 'incheon_bis' | 'tago';

interface BusLocationsPayload {
  ok: true;
  source: BusLocationSource;
  route: string;
  routeId: string;
  fetchedAt: string;
  count: number;
  totalCount: number;
  buses: RelayBus[];
  cached?: boolean;
  fallbackFrom?: { source: 'incheon_bis'; status: string; message: string };
}

interface CacheEntry {
  expiresAt: number;
  payload: BusLocationsPayload;
}

const locationCache = new Map<string, CacheEntry>();
let incheonCooldownUntil = 0;

/* ─────────────────────────────────────────────────────────────
 * CORS · 응답 도우미
 * ───────────────────────────────────────────────────────────── */

function allowedOrigins(): Set<string> {
  const extra = (Deno.env.get('ALLOWED_ORIGIN') ?? '').trim();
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
 * 공통 응답 파서 도우미
 * ───────────────────────────────────────────────────────────── */

type ParseResult =
  | { ok: true; buses: RelayBus[]; totalCount: number }
  | {
      ok: false;
      status: 'upstream_auth_error' | 'upstream_error' | 'invalid_response' | 'upstream_timeout';
      message: string;
      code?: string;
    };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/** response.body.items.item 은 0건이면 없거나 빈 문자열, 1건이면 객체, 여러 건이면 배열로 온다. */
function extractItems(items: unknown): unknown[] {
  if (items === null || items === undefined) return [];
  if (Array.isArray(items)) return items;
  const rec = asRecord(items);
  if (rec) {
    const item = rec.item;
    if (item === null || item === undefined) return [];
    return Array.isArray(item) ? item : [item];
  }
  return [];
}

const SEAT_FIELD_CANDIDATES = ['remainseatcnt', 'remainseat', 'remainseatcount', 'remain_seat_cnt', 'seatcnt'];

function pickRemainSeatCnt(rec: Record<string, unknown>): number | null {
  const keys = Object.keys(rec);
  for (const name of SEAT_FIELD_CANDIDATES) {
    const found = keys.find((k) => k.toLowerCase() === name);
    if (!found) continue;
    const n = toNumber(rec[found]);
    if (n !== null && Number.isInteger(n) && n >= 0) return n;
  }
  return null;
}

/* ─────────────────────────────────────────────────────────────
 * 인천광역시 버스위치정보(15059206) XML 파서
 *   GET https://apis.data.go.kr/6280000/busLocationService/getBusRouteLocation
 *       ?serviceKey=...&pageNo=1&numOfRows=50&routeId=165000163
 *   - 위경도 항목이 없다. 위치는 정류소 순번(LATEST_STOPSEQ)·이름·방향(DIRCD)으로 판정한다.
 *   - REMAIND_SEAT / CONGESTION 의 255 는 '사용안함' → null (255석 표시 금지).
 *   - 결과 없음은 resultCode 4 "결과가 없습니다." → 빈 목록 성공.
 * ───────────────────────────────────────────────────────────── */

function decodeXmlEntities(value: string): string {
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
    .replace(/&amp;/g, '&');
}

function xmlTagText(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  let value = m[1].trim();
  const cdata = value.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) value = cdata[1].trim();
  return decodeXmlEntities(value);
}

function xmlTagBlocks(block: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) out.push(m[1]);
  return out;
}

/** 인천 BIS 잔여좌석: 255(사용안함)·음수·비정수·과대값은 null, 그 밖의 0 이상 정수만 인정 */
function parseIncheonSeat(raw: unknown): number | null {
  const n = toNumber(raw);
  if (n === null || !Number.isInteger(n)) return null;
  if (n < 0 || n === INCHEON_UNUSED_SENTINEL || n > 200) return null;
  return n;
}

/** 인천 BIS 혼잡도: 1 여유 · 2 보통 · 3 혼잡, 그 외(0·255 등) null */
function parseIncheonCongestion(raw: unknown): number | null {
  const n = toNumber(raw);
  if (n === 1 || n === 2 || n === 3) return n;
  return null;
}

/** 진행방향코드 DIRCD: '0' 상행 · '1' 하행 · '2' 순환, 그 외 '' */
function parseIncheonDir(raw: unknown): string {
  const v = toText(raw);
  return v === '0' || v === '1' || v === '2' ? v : '';
}

function parseIncheonLowFloor(raw: unknown): boolean | null {
  const v = toText(raw);
  if (v === '1') return true;
  if (v === '0') return false;
  return null;
}

function parseIncheonLastBus(raw: unknown): string {
  const v = toText(raw);
  return v === '0' || v === '1' ? v : '';
}

function normalizeIncheonBusItem(itemXml: string): RelayBus | null {
  const busId = xmlTagText(itemXml, 'BUSID');
  const plateNo = xmlTagText(itemXml, 'BUS_NUM_PLATE');
  const vehicleNo = plateNo || (busId ? `버스${busId}` : '');
  if (!vehicleNo) return null;
  const stopSeq = toNumber(xmlTagText(itemXml, 'LATEST_STOPSEQ'));
  const pathSeq = toNumber(xmlTagText(itemXml, 'PATHSEQ'));
  const nodeOrdRaw = stopSeq !== null ? stopSeq : pathSeq;
  const nodeOrd = nodeOrdRaw !== null && Number.isFinite(nodeOrdRaw) ? Math.max(0, Math.round(nodeOrdRaw)) : 0;
  return {
    vehicleNo,
    nodeId: xmlTagText(itemXml, 'LATEST_STOP_ID'),
    nodeOrd,
    nodeName: xmlTagText(itemXml, 'LATEST_STOP_NAME'),
    lat: null,
    lon: null,
    remainSeatCnt: parseIncheonSeat(xmlTagText(itemXml, 'REMAIND_SEAT')),
    congestion: parseIncheonCongestion(xmlTagText(itemXml, 'CONGESTION')),
    dir: parseIncheonDir(xmlTagText(itemXml, 'DIRCD')),
    plateNo: plateNo || vehicleNo,
    lastBusYn: parseIncheonLastBus(xmlTagText(itemXml, 'LASTBUSYN')),
    lowFloor: parseIncheonLowFloor(xmlTagText(itemXml, 'LOW_TP_CD')),
    busId,
    pathSeq: pathSeq !== null && Number.isInteger(pathSeq) ? pathSeq : null,
  };
}

function sortBuses(buses: RelayBus[]): RelayBus[] {
  return buses.sort((a, b) => {
    const dirA = a.dir || '9';
    const dirB = b.dir || '9';
    if (dirA !== dirB) return dirA.localeCompare(dirB);
    return a.nodeOrd - b.nodeOrd || a.vehicleNo.localeCompare(b.vehicleNo);
  });
}

function parseIncheonBusLocationXml(input: unknown): ParseResult {
  const raw = toText(input);
  if (!raw) return { ok: false, status: 'invalid_response', message: 'Incheon BIS returned an empty body' };

  if (/OpenAPI_ServiceResponse/i.test(raw)) {
    let code = xmlTagText(raw, 'returnReasonCode');
    const authMsg = xmlTagText(raw, 'returnAuthMsg') || xmlTagText(raw, 'returnReasonMsg');
    const errMsg = xmlTagText(raw, 'errMsg');
    let msg = [authMsg, errMsg].filter(Boolean).join(' / ');
    if (!code) {
      try {
        const j = asRecord(JSON.parse(raw));
        const svc = j ? asRecord(j.OpenAPI_ServiceResponse) : null;
        const hdr = svc ? asRecord(svc.cmmMsgHeader) : null;
        if (hdr) {
          code = toText(hdr.returnReasonCode);
          msg = [toText(hdr.returnAuthMsg) || toText(hdr.returnReasonMsg), toText(hdr.errMsg)]
            .filter(Boolean)
            .join(' / ');
        }
      } catch {
        // JSON 이 아니면 위 XML 추출값을 그대로 쓴다
      }
    }
    const authCodes = new Set(['20', '30', '31', '32']);
    const status = authCodes.has(code) ? 'upstream_auth_error' : 'upstream_error';
    return {
      ok: false,
      status,
      code: code || undefined,
      message: `Incheon BIS error ${code || '?'}${msg ? `: ${msg}` : ''}`.trim(),
    };
  }

  if (!/<ServiceResult[\s>]/i.test(raw)) {
    return { ok: false, status: 'invalid_response', message: 'Incheon BIS returned an unexpected response' };
  }

  const header = xmlTagBlocks(raw, 'msgHeader')[0] ?? raw;
  const resultCode = xmlTagText(header, 'resultCode');
  const resultMsg = xmlTagText(header, 'resultMsg');
  const totalCountRaw = toNumber(xmlTagText(header, 'totalCount'));

  // 4 = "결과가 없습니다." (운행 중 차량 없음), 03 = NODATA
  if (resultCode === '4' || resultCode === '03') {
    return { ok: true, buses: [], totalCount: totalCountRaw ?? 0 };
  }
  if (resultCode && resultCode !== '0' && resultCode !== '00' && resultCode !== '1') {
    return {
      ok: false,
      status: 'upstream_error',
      code: resultCode,
      message: `Incheon BIS result ${resultCode}${resultMsg ? `: ${resultMsg}` : ''}`.trim(),
    };
  }

  const msgBody = xmlTagBlocks(raw, 'msgBody')[0] ?? '';
  const items = xmlTagBlocks(msgBody, 'itemList');
  const buses: RelayBus[] = [];
  for (const item of items) {
    const bus = normalizeIncheonBusItem(item);
    if (bus) buses.push(bus);
  }
  sortBuses(buses);
  return { ok: true, buses, totalCount: totalCountRaw ?? buses.length };
}

/* ─────────────────────────────────────────────────────────────
 * TAGO 응답 파서 (폴백 — JSON)
 * ───────────────────────────────────────────────────────────── */

function normalizeBusItem(raw: unknown): RelayBus | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const vehicleNo = toText(rec.vehicleno);
  if (!vehicleNo) return null;
  const nodeId = toText(rec.nodeid);
  const nodeName = toText(rec.nodenm);
  const nodeOrd = toNumber(rec.nodeord);
  const lat = toNumber(rec.gpslati);
  const lon = toNumber(rec.gpslong);
  if (nodeOrd === null || lat === null || lon === null) return null;
  if (lat === 0 && lon === 0) return null;
  return {
    vehicleNo,
    nodeId,
    nodeOrd: Math.round(nodeOrd),
    nodeName,
    lat,
    lon,
    remainSeatCnt: pickRemainSeatCnt(rec),
    congestion: null,
    dir: '',
    plateNo: vehicleNo,
    lastBusYn: '',
    lowFloor: null,
    busId: '',
    pathSeq: null,
  };
}

function parseBusLocationResponse(input: unknown): ParseResult {
  const root = asRecord(input);
  if (!root) {
    return { ok: false, status: 'invalid_response', message: 'response is not a JSON object' };
  }

  const serviceError = asRecord(root.OpenAPI_ServiceResponse);
  const errorHeader = serviceError ? asRecord(serviceError.cmmMsgHeader) : null;
  if (errorHeader) {
    const code = toText(errorHeader.returnReasonCode);
    const msg = toText(errorHeader.returnAuthMsg) || toText(errorHeader.returnReasonMsg);
    return {
      ok: false,
      status: 'upstream_auth_error',
      code: code || undefined,
      message: `TAGO error ${code}${msg ? `: ${msg}` : ''}`.trim(),
    };
  }

  const response = asRecord(root.response);
  if (!response) {
    return { ok: false, status: 'invalid_response', message: 'response node is missing' };
  }
  const header = asRecord(response.header);
  const resultCode = header ? toText(header.resultCode) : '';
  const resultMsg = header ? toText(header.resultMsg) : '';
  if (resultCode === '03') {
    return { ok: true, buses: [], totalCount: 0 };
  }
  if (resultCode && resultCode !== '00' && resultCode !== '0') {
    return {
      ok: false,
      status: 'upstream_error',
      code: resultCode,
      message: `TAGO result ${resultCode}${resultMsg ? `: ${resultMsg}` : ''}`.trim(),
    };
  }

  const body = asRecord(response.body);
  const items = body ? extractItems(body.items) : [];
  const buses: RelayBus[] = [];
  for (const item of items) {
    const bus = normalizeBusItem(item);
    if (bus) buses.push(bus);
  }
  sortBuses(buses);
  const totalCount = body ? toNumber(body.totalCount) : null;
  return { ok: true, buses, totalCount: totalCount ?? buses.length };
}

/* ─────────────────────────────────────────────────────────────
 * 업스트림 호출
 * ───────────────────────────────────────────────────────────── */

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function normalizeServiceKey(raw: string | undefined): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  // 이미 URL 인코딩된 키(% 포함)가 들어 있어도 한 번 풀어서 URLSearchParams 가 다시 인코딩하게 한다.
  if (value.includes('%')) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return value;
}

interface UpstreamCall {
  status: number;
  text: string;
  json: unknown;
  parsedJson: boolean;
}

class UpstreamTimeoutError extends Error {
  constructor() {
    super('upstream timeout');
    this.name = 'UpstreamTimeoutError';
  }
}

async function fetchWithTimeout(
  url: string,
  accept: string,
  timeoutMs: number,
): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: accept },
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, text };
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new UpstreamTimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function callTago(
  route: RouteConfig,
  key: string,
  base: string,
  op: string,
): Promise<UpstreamCall> {
  const url = new URL(`${trimSlash(base)}/${op}`);
  url.searchParams.set('serviceKey', key);
  url.searchParams.set('_type', 'json');
  url.searchParams.set('cityCode', route.cityCode);
  url.searchParams.set('routeId', route.tagoRouteId || route.routeId);
  url.searchParams.set('numOfRows', '100');
  url.searchParams.set('pageNo', '1');

  const { status, text } = await fetchWithTimeout(url.toString(), 'application/json', UPSTREAM_TIMEOUT_MS);
  let json: unknown = null;
  let parsedJson = false;
  try {
    json = JSON.parse(text);
    parsedJson = true;
  } catch {
    parsedJson = false;
  }
  return { status, text, json, parsedJson };
}

async function callIncheon(route: RouteConfig, key: string): Promise<UpstreamCall> {
  const base = (Deno.env.get('INCHEON_BIS_API_BASE') ?? '').trim() || DEFAULT_INCHEON_API_BASE;
  const url = new URL(`${trimSlash(base)}/${INCHEON_BUS_LOCATION_OP}`);
  url.searchParams.set('serviceKey', key);
  url.searchParams.set('pageNo', '1');
  url.searchParams.set('numOfRows', '50');
  url.searchParams.set('routeId', route.routeId);

  const { status, text } = await fetchWithTimeout(url.toString(), INCHEON_ACCEPT, UPSTREAM_TIMEOUT_MS);
  let json: unknown = null;
  let parsedJson = false;
  try {
    json = JSON.parse(text);
    parsedJson = true;
  } catch {
    parsedJson = false;
  }
  return { status, text, json, parsedJson };
}

interface UpstreamResult {
  ok: true;
  source: BusLocationSource;
  buses: RelayBus[];
  routeId: string;
  totalCount: number;
  endpoint: string;
  fallbackFrom?: { source: 'incheon_bis'; status: string; message: string };
}

type UpstreamFailure = {
  ok: false;
  status: string;
  message: string;
  upstream?: BusLocationSource;
  upstreamCode?: string;
  fallback?: { source: 'tago'; status: string; message: string };
};

async function fetchBusLocationsFromIncheon(
  route: RouteConfig,
  key: string,
): Promise<UpstreamResult | UpstreamFailure> {
  let call: UpstreamCall;
  try {
    call = await callIncheon(route, key);
  } catch (error) {
    if (error instanceof UpstreamTimeoutError) {
      return {
        ok: false,
        status: 'upstream_timeout',
        message: 'Incheon BIS API request timed out',
        upstream: 'incheon_bis',
      };
    }
    return { ok: false, status: 'upstream_error', message: 'Incheon BIS API request failed', upstream: 'incheon_bis' };
  }

  if (call.status < 200 || call.status >= 300) {
    const parsedBody = parseIncheonBusLocationXml(call.text);
    if (!parsedBody.ok) {
      return {
        ok: false,
        status: parsedBody.status,
        message: parsedBody.message,
        upstream: 'incheon_bis',
        upstreamCode: parsedBody.code,
      };
    }
    const status = call.status === 401 || call.status === 403 ? 'upstream_auth_error' : 'upstream_error';
    return {
      ok: false,
      status,
      message: `Incheon BIS API HTTP ${call.status}`,
      upstream: 'incheon_bis',
    };
  }

  const parsed = parseIncheonBusLocationXml(call.text);
  if (!parsed.ok) {
    return {
      ok: false,
      status: parsed.status,
      message: parsed.message,
      upstream: 'incheon_bis',
      upstreamCode: parsed.code,
    };
  }
  if (parsed.buses.length === 0 && parsed.totalCount > 0) {
    return {
      ok: false,
      status: 'invalid_response',
      message: 'Incheon BIS items could not be parsed',
      upstream: 'incheon_bis',
    };
  }
  return {
    ok: true,
    source: 'incheon_bis',
    buses: parsed.buses,
    routeId: route.routeId,
    totalCount: parsed.totalCount,
    endpoint: 'incheon_busLocation',
  };
}

async function fetchBusLocationsFromTago(route: RouteConfig, key: string): Promise<UpstreamResult | UpstreamFailure> {
  const baseOverride = (Deno.env.get('BIS_API_BASE') ?? '').trim();
  const candidates: { base: string; op: string; endpoint: string }[] = [
    { base: baseOverride || DEFAULT_API_BASE, op: BUS_LIST_OP, endpoint: 'BusLcInfo' },
  ];
  if (!baseOverride) {
    candidates.push({ base: LEGACY_API_BASE, op: LEGACY_BUS_LIST_OP, endpoint: 'BusLcInfoInqireService' });
  }

  let lastFailure: UpstreamFailure = {
    ok: false,
    status: 'upstream_error',
    message: 'no endpoint tried',
    upstream: 'tago',
  };
  for (let i = 0; i < candidates.length; i += 1) {
    const cand = candidates[i];
    const hasFallback = i < candidates.length - 1;
    let call: UpstreamCall;
    try {
      call = await callTago(route, key, cand.base, cand.op);
    } catch (error) {
      if (error instanceof UpstreamTimeoutError) {
        return { ok: false, status: 'upstream_timeout', message: 'TAGO API request timed out', upstream: 'tago' };
      }
      return { ok: false, status: 'upstream_error', message: 'TAGO API request failed', upstream: 'tago' };
    }

    const looksLikeHtml = !call.parsedJson && /<\s*(?:!doctype|html|head|body)/i.test(call.text.slice(0, 200));
    const pathMissing =
      call.status === 404 || (call.status === 400 && looksLikeHtml) || (call.status === 200 && looksLikeHtml);
    if (pathMissing && hasFallback) {
      lastFailure = { ok: false, status: 'upstream_error', message: 'BusLcInfo endpoint not found', upstream: 'tago' };
      continue;
    }
    if (!call.parsedJson) {
      if (call.status < 200 || call.status >= 300) {
        return { ok: false, status: 'upstream_error', message: `TAGO API HTTP ${call.status}`, upstream: 'tago' };
      }
      return {
        ok: false,
        status: 'invalid_response',
        message: 'TAGO API returned non-JSON response',
        upstream: 'tago',
      };
    }
    const parsed = parseBusLocationResponse(call.json);
    if (!parsed.ok) {
      return { ok: false, status: parsed.status, message: parsed.message, upstream: 'tago', upstreamCode: parsed.code };
    }
    if (call.status < 200 || call.status >= 300) {
      return { ok: false, status: 'upstream_error', message: `TAGO API HTTP ${call.status}`, upstream: 'tago' };
    }
    return {
      ok: true,
      source: 'tago',
      buses: parsed.buses,
      routeId: route.tagoRouteId || route.routeId,
      totalCount: parsed.totalCount,
      endpoint: cand.endpoint,
    };
  }
  return lastFailure;
}

async function fetchBusLocations(
  route: RouteConfig,
  key: string,
): Promise<UpstreamResult | UpstreamFailure> {
  const now = Date.now();
  if (now < incheonCooldownUntil) {
    const tago = await fetchBusLocationsFromTago(route, key);
    if (tago.ok) {
      return {
        ...tago,
        fallbackFrom: {
          source: 'incheon_bis',
          status: 'cooldown',
          message: 'Incheon BIS skipped during cooldown after a recent failure',
        },
      };
    }
    return {
      ok: false,
      status: tago.status,
      message: `Incheon BIS skipped during cooldown (TAGO fallback: ${tago.message})`,
      upstream: 'tago',
      fallback: { source: 'tago', status: tago.status, message: tago.message },
    };
  }

  const incheon = await fetchBusLocationsFromIncheon(route, key);
  if (incheon.ok) {
    incheonCooldownUntil = 0;
    return incheon;
  }
  incheonCooldownUntil = Date.now() + INCHEON_FAIL_COOLDOWN_MS;

  const tago = await fetchBusLocationsFromTago(route, key);
  if (tago.ok) {
    return {
      ...tago,
      fallbackFrom: { source: 'incheon_bis', status: incheon.status, message: incheon.message },
    };
  }
  return {
    ok: false,
    status: incheon.status,
    message: `${incheon.message} (TAGO fallback: ${tago.message})`,
    upstream: 'incheon_bis',
    upstreamCode: incheon.upstreamCode,
    fallback: { source: 'tago', status: tago.status, message: tago.message },
  };
}

/* ─────────────────────────────────────────────────────────────
 * 핸들러
 * ───────────────────────────────────────────────────────────── */

async function handleBusLocations(request: Request, url: URL): Promise<Response> {
  const rawRoute = (url.searchParams.get('route') ?? '').trim().replace(/번$/, '');
  const routeConfig = ROUTE_TABLE[rawRoute];
  if (!routeConfig) {
    return jsonResponse(
      { ok: false, status: 'invalid_route', message: 'route must be one of 9500, 1000, 1400, 1500' },
      400,
      request,
    );
  }

  const key = normalizeServiceKey(Deno.env.get('DATA_GO_KR_BIS_KEY'));
  if (!key) {
    return jsonResponse(
      { ok: false, status: 'not_configured', message: 'BIS API key is not configured on the server' },
      503,
      request,
    );
  }

  const now = Date.now();
  const cached = locationCache.get(routeConfig.route);
  if (cached && cached.expiresAt > now) {
    return jsonResponse({ ...cached.payload, cached: true }, 200, request);
  }

  const result = await fetchBusLocations(routeConfig, key);
  if (!result.ok) {
    return jsonResponse(
      {
        ok: false,
        status: result.status,
        message: result.message,
        upstream: result.upstream ?? 'incheon_bis',
        upstreamCode: result.upstreamCode,
        fallback: result.fallback,
      },
      502,
      request,
    );
  }

  const payload: BusLocationsPayload = {
    ok: true,
    source: result.source,
    route: routeConfig.route,
    routeId: result.routeId,
    fetchedAt: new Date().toISOString(),
    count: result.buses.length,
    totalCount: result.totalCount,
    buses: result.buses,
    ...(result.fallbackFrom ? { fallbackFrom: result.fallbackFrom } : {}),
  };
  locationCache.set(routeConfig.route, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
  return jsonResponse(payload, 200, request);
}

Deno.serve(async (request: Request): Promise<Response> => {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return jsonResponse({ ok: false, status: 'bad_request', message: 'invalid request url' }, 400, request);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, status: 'method_not_allowed', message: 'GET only' }, 405, request);
  }

  const path = url.pathname.replace(/\/+$/, '');
  // Supabase 경로(/functions/v1/bis-location)와 로컬 경로(/) 둘 다 허용
  if (path === '/' || path.endsWith('/bis-location')) {
    if (url.searchParams.get('health') === '1') {
      return jsonResponse(
        {
          ok: true,
          service: SERVICE_NAME,
          configured: Boolean(normalizeServiceKey(Deno.env.get('DATA_GO_KR_BIS_KEY'))),
          bisSource: 'incheon_bis',
          bisFallback: 'tago',
        },
        200,
        request,
      );
    }
    return await handleBusLocations(request, url);
  }
  return jsonResponse({ ok: false, status: 'not_found', message: 'unknown endpoint' }, 404, request);
});
