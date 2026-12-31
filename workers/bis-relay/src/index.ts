/**
 * manibus-bis-relay — 마니버스 9500·1000·1400·1500번 실시간 버스 위치(BIS) 중계 Worker
 *
 * - Cloudflare Workers 무료 플랜(하루 10만 요청)에서 동작하는 제로 의존성(TypeScript + Web Fetch API) 중계 서버입니다.
 * - 공공데이터포털 키(DATA_GO_KR_BIS_KEY)는 오직 이 Worker의 Secret(env)에서만 읽습니다.
 *   코드·wrangler.toml·README 어디에도 키 값을 적지 않습니다.
 * - 같은 노선에 대한 요청은 워커 인메모리(엣지 아이솔레이트)에 15초 캐시해 공공데이터포털 일일 트래픽(10,000건)을 보호합니다.
 * - 정류장·좌표는 정제만 하고, 노선별 정류장 매핑·추정 폴백은 웹앱(bisClient.ts)이 담당합니다.
 *
 * 엔드포인트:
 *   GET /api/health                              → { ok, service, configured }
 *   GET /api/bus-locations?route=9500|1000|1400|1500
 *                                                → { ok, source: "TAGO", route, routeId, fetchedAt, count, buses[] }
 *   GET /api/signals                             → 확장 슬롯(교통안전 신호등 API 미연결 안내)
 */

export interface Env {
  /** 공공데이터포털 TAGO 버스위치정보 인증키 (wrangler secret put DATA_GO_KR_BIS_KEY) */
  DATA_GO_KR_BIS_KEY?: string;
  /** 웹앱 공개 출처(예: https://songjunsuk.github.io). 로컬 개발 출처는 항상 함께 허용 */
  ALLOWED_ORIGIN?: string;
  /** (선택) 신규 BusLcInfo 기본 주소 재정의 — 테스트/장애 대비용 */
  BIS_API_BASE?: string;
  /** (선택) 업스트림 타임아웃(ms) 재정의 — 기본 10초 */
  BIS_UPSTREAM_TIMEOUT_MS?: string;
}

export const SERVICE_NAME = 'manibus-bis-relay';
/** 실시간 위치 캐시 유지 시간 — 공공데이터 일일 트래픽 보호용 */
export const CACHE_TTL_MS = 15000;
/** 업스트림(공공데이터포털) 호출 타임아웃 */
export const UPSTREAM_TIMEOUT_MS = 10000;

const DEFAULT_ALLOWED_ORIGIN = 'https://songjunsuk.github.io';
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

/** 2026년 공공데이터포털 화면 기준 신규 버스위치정보 서비스 주소 */
const DEFAULT_API_BASE = 'https://apis.data.go.kr/1613000/BusLcInfo';
const BUS_LIST_OP = 'GetRouteAcctoBusLcList';
/** 구형(기존 문서·예제) 주소 — 신규 경로가 404/비JSON일 때만 1회 폴백 */
const LEGACY_API_BASE = 'https://apis.data.go.kr/1613000/BusLcInfoInqireService';
const LEGACY_BUS_LIST_OP = 'getRouteAcctoBusLcList';

export interface RouteConfig {
  /** 노선 번호 (끝의 '번' 제외) */
  route: string;
  /** TAGO 도시코드 (23 = 인천광역시) */
  cityCode: string;
  /** TAGO/인천 BIS 노선 ID */
  routeId: string;
}

/** 마니버스 4개 노선 매핑표 — 웹앱 src/data/routes.ts 의 tagoRouteId 와 동일합니다. */
export const ROUTE_TABLE: Record<string, RouteConfig> = {
  '9500': { route: '9500', cityCode: '23', routeId: 'ICB165000163' },
  '1000': { route: '1000', cityCode: '23', routeId: 'ICB165000145' },
  '1400': { route: '1400', cityCode: '23', routeId: 'ICB165000151' },
  '1500': { route: '1500', cityCode: '23', routeId: 'ICB165000152' },
};

/** 정제된 버스 위치 한 대 */
export interface RelayBus {
  vehicleNo: string;
  nodeId: string;
  nodeOrd: number;
  nodeName: string;
  lat: number;
  lon: number;
}

export interface BusLocationsPayload {
  ok: true;
  source: 'TAGO';
  route: string;
  routeId: string;
  fetchedAt: string;
  count: number;
  buses: RelayBus[];
  cached?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  payload: BusLocationsPayload;
}

const locationCache = new Map<string, CacheEntry>();

/** 테스트용: 캐시 비우기 */
export function clearRelayCache(): void {
  locationCache.clear();
}

/** 테스트용: 캐시 항목 확인(만료 시각을 앞당겨 만료 동작을 시험할 수 있음) */
export function peekRelayCache(route: string): CacheEntry | undefined {
  return locationCache.get(route);
}

/* ─────────────────────────────────────────────────────────────
 * CORS · 응답 도우미
 * ───────────────────────────────────────────────────────────── */

function allowedOrigins(env: Env): Set<string> {
  const list = [env.ALLOWED_ORIGIN?.trim() || DEFAULT_ALLOWED_ORIGIN, ...DEV_ORIGINS];
  return new Set(list.filter(Boolean));
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = (request.headers.get('Origin') ?? '').trim();
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  // 허용 출처일 때만 Access-Control-Allow-Origin 을 붙인다 (그 외 출처는 브라우저가 응답을 읽지 못함)
  if (origin && allowedOrigins(env).has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Env,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

/* ─────────────────────────────────────────────────────────────
 * TAGO 응답 파서 (방어적: 스키마가 달라도 예외 없이 결과를 돌려준다)
 * ───────────────────────────────────────────────────────────── */

type ParseResult =
  | { ok: true; buses: RelayBus[] }
  | { ok: false; status: 'upstream_auth_error' | 'upstream_error' | 'invalid_response'; message: string };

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
  // 0,0 같은 비정상 좌표는 버린다
  if (lat === 0 && lon === 0) return null;
  return { vehicleNo, nodeId, nodeOrd, nodeName, lat, lon };
}

/**
 * TAGO BusLcInfo(GetRouteAcctoBusLcList) JSON 응답을 정제한다.
 * - 성공: response.header.resultCode === '00' (또는 '0'), 데이터 없음 '03' → 빈 목록
 * - 인증 실패 등: OpenAPI_ServiceResponse.cmmMsgHeader
 */
export function parseBusLocationResponse(input: unknown): ParseResult {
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
    // NODATA — 운행 중 차량 없음
    return { ok: true, buses: [] };
  }
  if (resultCode && resultCode !== '00' && resultCode !== '0') {
    return {
      ok: false,
      status: 'upstream_error',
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
  buses.sort((a, b) => a.nodeOrd - b.nodeOrd || a.vehicleNo.localeCompare(b.vehicleNo));
  return { ok: true, buses };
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
  // 이미 URL 인코딩된 키(% 포함)가 Secret 에 들어 있어도 한 번 풀어서 URLSearchParams 가 다시 인코딩하게 한다.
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

async function callTago(env: Env, route: RouteConfig, key: string, base: string, op: string): Promise<UpstreamCall> {
  const url = new URL(`${trimSlash(base)}/${op}`);
  url.searchParams.set('serviceKey', key);
  url.searchParams.set('_type', 'json');
  url.searchParams.set('cityCode', route.cityCode);
  url.searchParams.set('routeId', route.routeId);
  url.searchParams.set('numOfRows', '100');
  url.searchParams.set('pageNo', '1');

  const timeoutOverride = toNumber(env.BIS_UPSTREAM_TIMEOUT_MS);
  const timeoutMs = timeoutOverride !== null && timeoutOverride > 0 ? timeoutOverride : UPSTREAM_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = null;
    let parsedJson = false;
    try {
      json = JSON.parse(text);
      parsedJson = true;
    } catch {
      parsedJson = false;
    }
    return { status: res.status, text, json, parsedJson };
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new UpstreamTimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

interface UpstreamResult {
  ok: true;
  buses: RelayBus[];
  endpoint: 'BusLcInfo' | 'BusLcInfoInqireService';
}
type UpstreamFailure = { ok: false; status: string; message: string };

/**
 * 신규 `BusLcInfo/GetRouteAcctoBusLcList` 우선 호출.
 * 404 이거나 JSON 이 아닌 응답(예: HTML 오류 페이지)이면 구 `BusLcInfoInqireService/getRouteAcctoBusLcList` 로 1회 폴백.
 * 오류 메시지에는 키·요청 URL 을 넣지 않는다.
 */
async function fetchBusLocationsFromTago(env: Env, route: RouteConfig, key: string): Promise<UpstreamResult | UpstreamFailure> {
  const candidates: { base: string; op: string; endpoint: UpstreamResult['endpoint'] }[] = [
    { base: env.BIS_API_BASE?.trim() || DEFAULT_API_BASE, op: BUS_LIST_OP, endpoint: 'BusLcInfo' },
  ];
  if (!env.BIS_API_BASE?.trim()) {
    candidates.push({ base: LEGACY_API_BASE, op: LEGACY_BUS_LIST_OP, endpoint: 'BusLcInfoInqireService' });
  }

  let lastFailure: UpstreamFailure = { ok: false, status: 'upstream_error', message: 'no endpoint tried' };
  for (let i = 0; i < candidates.length; i += 1) {
    const cand = candidates[i];
    const hasFallback = i < candidates.length - 1;
    let call: UpstreamCall;
    try {
      call = await callTago(env, route, key, cand.base, cand.op);
    } catch (error) {
      if (error instanceof UpstreamTimeoutError) {
        return { ok: false, status: 'upstream_timeout', message: 'TAGO API request timed out' };
      }
      return { ok: false, status: 'upstream_error', message: 'TAGO API request failed' };
    }

    const looksLikeHtml = !call.parsedJson && /<\s*(?:!doctype|html|head|body)/i.test(call.text.slice(0, 200));
    const pathMissing = call.status === 404 || (call.status === 400 && looksLikeHtml) || (call.status === 200 && looksLikeHtml);
    if (pathMissing && hasFallback) {
      lastFailure = { ok: false, status: 'upstream_error', message: 'BusLcInfo endpoint not found' };
      continue;
    }
    if (call.status < 200 || call.status >= 300) {
      return { ok: false, status: 'upstream_error', message: `TAGO API HTTP ${call.status}` };
    }
    if (!call.parsedJson) {
      return { ok: false, status: 'invalid_response', message: 'TAGO API returned non-JSON response' };
    }
    const parsed = parseBusLocationResponse(call.json);
    if (!parsed.ok) {
      return { ok: false, status: parsed.status, message: parsed.message };
    }
    return { ok: true, buses: parsed.buses, endpoint: cand.endpoint };
  }
  return lastFailure;
}

/* ─────────────────────────────────────────────────────────────
 * 핸들러
 * ───────────────────────────────────────────────────────────── */

function handleHealth(request: Request, env: Env): Response {
  const configured = Boolean(normalizeServiceKey(env.DATA_GO_KR_BIS_KEY));
  return jsonResponse({ ok: true, service: SERVICE_NAME, configured }, 200, request, env);
}

function handleSignals(request: Request, env: Env): Response {
  // 확장 슬롯: 전국 교통안전 신호등 실시간 정보(15157604)는 아직 연결하지 않았다.
  return jsonResponse(
    { ok: false, status: 'not_configured', message: 'traffic signal API not yet enabled' },
    200,
    request,
    env,
  );
}

async function handleBusLocations(request: Request, env: Env, url: URL): Promise<Response> {
  const rawRoute = (url.searchParams.get('route') ?? '').trim().replace(/번$/, '');
  const routeConfig = ROUTE_TABLE[rawRoute];
  if (!routeConfig) {
    return jsonResponse(
      { ok: false, status: 'invalid_route', message: 'route must be one of 9500, 1000, 1400, 1500' },
      400,
      request,
      env,
    );
  }

  const key = normalizeServiceKey(env.DATA_GO_KR_BIS_KEY);
  if (!key) {
    return jsonResponse(
      { ok: false, status: 'not_configured', message: 'BIS API key is not configured on the relay server' },
      503,
      request,
      env,
    );
  }

  const now = Date.now();
  const cached = locationCache.get(routeConfig.route);
  if (cached && cached.expiresAt > now) {
    return jsonResponse({ ...cached.payload, cached: true }, 200, request, env);
  }

  const result = await fetchBusLocationsFromTago(env, routeConfig, key);
  if (!result.ok) {
    return jsonResponse({ ok: false, status: result.status, message: result.message }, 502, request, env);
  }

  const payload: BusLocationsPayload = {
    ok: true,
    source: 'TAGO',
    route: routeConfig.route,
    routeId: routeConfig.routeId,
    fetchedAt: new Date().toISOString(),
    count: result.buses.length,
    buses: result.buses,
  };
  locationCache.set(routeConfig.route, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
  return jsonResponse(payload, 200, request, env);
}

const worker = {
  async fetch(request: Request, env: Env = {}): Promise<Response> {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return jsonResponse({ ok: false, status: 'bad_request', message: 'invalid request url' }, 400, request, env);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, status: 'method_not_allowed', message: 'GET only' }, 405, request, env);
    }

    switch (url.pathname.replace(/\/+$/, '') || '/') {
      case '/api/health':
        return handleHealth(request, env);
      case '/api/bus-locations':
        return handleBusLocations(request, env, url);
      case '/api/signals':
        return handleSignals(request, env);
      default:
        return jsonResponse({ ok: false, status: 'not_found', message: 'unknown endpoint' }, 404, request, env);
    }
  },
};

export default worker;
