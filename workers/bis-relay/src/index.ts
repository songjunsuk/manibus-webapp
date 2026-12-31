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
 *   GET /api/health                              → { ok, service, configured, signalsConfigured }
 *   GET /api/bus-locations?route=9500|1000|1400|1500
 *                                                → { ok, source: "TAGO", route, routeId, fetchedAt, count, buses[] }
 *   GET /api/signals?lat=&lon=&heading=          → 교통안전 신호등 실시간 잔여시간(15157604, KLID RTI)
 *   GET /api/signals?itstId=&heading=            → 교차로 ID 직접 조회 (itstId = crsrdId)
 */

export interface Env {
  /** 공공데이터포털 TAGO 버스위치정보 인증키 (wrangler secret put DATA_GO_KR_BIS_KEY) */
  DATA_GO_KR_BIS_KEY?: string;
  /** (선택) 교통안전 신호등 전용 인증키 — 없으면 DATA_GO_KR_BIS_KEY 를 그대로 쓴다 */
  DATA_GO_KR_SIGNAL_KEY?: string;
  /** (선택) 신호등 API 기본 주소 재정의 — 테스트/장애 대비용 */
  SIGNAL_API_BASE?: string;
  /** (선택) 잔여시간 단위 강제 지정: ms(기본·실측) | cs(공식 문서 표기 '센티초') | s(초) */
  SIGNAL_TIME_UNIT?: string;
  /** (선택) 워커가 하루에 쓸 수 있는 신호등 업스트림 호출 상한 재정의 — 기본 3000 (5,000건 보호) */
  SIGNAL_DAILY_UPSTREAM_LIMIT?: string;
  /** (선택) 현재 위치에서 신호등 교차로로 인정할 최대 거리(m) 재정의 — 기본 150m */
  SIGNAL_NEAREST_MAX_M?: string;
  /** (선택) 신호등 업스트림 타임아웃(ms) 재정의 — 기본 8초 */
  SIGNAL_UPSTREAM_TIMEOUT_MS?: string;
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
  /** 잔여좌석 수 — 업스트림 응답에 실제 좌석 필드가 있을 때만 숫자, 없으면 null */
  remainSeatCnt: number | null;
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

/**
 * 잔여좌석 수 필드 후보 이름(소문자 비교).
 * TAGO 버스위치정보(BusLcInfo/GetRouteAcctoBusLcList) 응답에는 좌석 필드가 없어 보통 null 이 된다.
 * 상위/인천 BIS 등 좌석을 주는 스키마가 붙으면 그대로 통과시킨다.
 */
const SEAT_FIELD_CANDIDATES = ['remainseatcnt', 'remainseat', 'remainseatcount', 'remain_seat_cnt', 'seatcnt'];

/** 잔여좌석 수: 0 이상의 정수(숫자·숫자 문자열)만 인정, 없거나 잘못된 값이면 null (추정값 금지) */
export function pickRemainSeatCnt(rec: Record<string, unknown>): number | null {
  const keys = Object.keys(rec);
  for (const name of SEAT_FIELD_CANDIDATES) {
    const found = keys.find((k) => k.toLowerCase() === name);
    if (!found) continue;
    const n = toNumber(rec[found]);
    if (n !== null && Number.isInteger(n) && n >= 0) return n;
  }
  return null;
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
  return { vehicleNo, nodeId, nodeOrd, nodeName, lat, lon, remainSeatCnt: pickRemainSeatCnt(rec) };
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
 * 교통안전 신호등 실시간 정보 (행정안전부 한국지역정보개발원, data.go.kr 15157604)
 *
 *   End Point : https://apis.data.go.kr/B551982/rti
 *   오퍼레이션 : GET /crsrd_map_info  (교차로 맵 정보)
 *                GET /tl_drct_info    (신호제어기 신호잔여시간 정보)
 *   공통 파라미터 : serviceKey(필수), pageNo, numOfRows(최대 1000), type=json,
 *                  stdgCd(법정동코드 10자리 — 시도 단위만 데이터 있음, 선택)
 *   응답 모양 : { header: { resultCode: "K0"(정상) | "K3"(NODATA) | "K01".., resultMsg },
 *                body: { totalCount, pageNo, numOfRows, items: { item: [...] } } }
 *
 *   crsrd_map_info 항목 : stdgCd, lclgvNm, crsrdId, crsrdNm, mapCtptIntLat, mapCtptIntLot,
 *                        laneWdth, lmtSpdTypeNm, lmtSpd, crsrdEngNm, regId, regDt, totDt
 *   tl_drct_info 항목 : stdgCd, lclgvNm, crsrdId, regId, regDt + 방향 8개(nt et st wt ne se sw nw) ×
 *     신호 6종(St 직진, Lt 좌회전, Bs 버스, Pd 보행, Bc 자전거, Ut 유턴)마다
 *     `{방향}{종류}sgSttsNm`(점등상태명, SAE J2735) · `{방향}{종류}sgRmndCs`(잔여시간, 문자열)
 *     예) stStsgSttsNm="protected-Movement-Allowed", stStsgRmndCs="18000"
 *
 *   ※ 공식 문서에는 잔여시간 단위가 '센티초'로 적혀 있지만, 실측 응답(울산)은 1초에 1000씩 줄어
 *     밀리초였다. 기본은 실측 기준 ms 로 변환하고, SIGNAL_TIME_UNIT 환경변수(cs|s|ms)로 바꿀 수 있다.
 *   ※ 교차로 위치·반경 검색 파라미터가 없어, 워커가 교차로 목록(24시간 캐시)에서 현재 위치·진행 방향에
 *     가장 가까운 교차로를 고른 뒤 그 stdgCd 의 실시간 잔여시간(2.5초 캐시)에서 해당 교차로 행을 꺼낸다.
 *   ※ 방향 코드는 경찰청 신호제어기 규격상 '진입 방향'(차가 어디서 들어오는가)이다.
 *     북쪽으로 진행(heading 0) = 남쪽에서 진입(st), 동쪽으로 진행(90) = 서쪽에서 진입(wt).
 */

export const SIGNAL_API_BASE = 'https://apis.data.go.kr/B551982/rti';
export const SIGNAL_MAP_OP = 'crsrd_map_info';
export const SIGNAL_LIVE_OP = 'tl_drct_info';
export const SIGNAL_SOURCE = 'KLID_RTI';
export const SIGNAL_DISCLAIMER = '참고용 — 실제 신호등을 반드시 확인하세요';
/** 교차로 목록 캐시 24시간 */
export const SIGNAL_MAP_TTL_MS = 24 * 60 * 60 * 1000;
/** 실시간 잔여시간 캐시 2.5초 — 3초 주기 폴링에서 과호출 방지 */
export const SIGNAL_LIVE_TTL_MS = 2500;
/** 교차로 목록 한 페이지 크기(API 최대 1000) · 최대 페이지 수 */
export const SIGNAL_MAP_PAGE_SIZE = 1000;
export const SIGNAL_MAP_MAX_PAGES = 8;
export const SIGNAL_LIVE_PAGE_SIZE = 1000;
export const SIGNAL_LIVE_MAX_PAGES = 2;
/** 개발계정 일일 5,000건 보호 — 워커가 하루에 쓸 수 있는 업스트림 호출 상한(보수적) */
export const SIGNAL_DAILY_UPSTREAM_LIMIT = 3000;
/** 현재 위치에서 교차로까지 허용 최대 거리 (m) */
export const SIGNAL_NEAREST_MAX_M = 150;
/** 진행 방향 기준 앞쪽 허용각 (도) — 이보다 옆·뒤에 있는 교차로는 건너뛴다 */
export const SIGNAL_AHEAD_CONE_DEG = 60;
/** 업스트림 타임아웃 기본값(ms) */
export const SIGNAL_UPSTREAM_TIMEOUT_MS = 8000;
/** 잔여시간 최대 유효값(초). 255000 같은 무신호 센티널(≈255초)을 걸러낸다 */
export const SIGNAL_MAX_REMAINING_SEC = 250;

export type SignalTimeUnit = 'ms' | 'cs' | 's';
export type SignalColor = 'green' | 'yellow' | 'red' | 'unknown';
export type SignalDirectionCode = 'nt' | 'ne' | 'et' | 'se' | 'st' | 'sw' | 'wt' | 'nw';
export type SignalKindKey = 'straight' | 'left' | 'bus';

/** 8방위 — 경찰청 신호제어기 규격(방위각 0=북, 시계방향 45도 간격) */
export const SIGNAL_DIRECTIONS: { code: SignalDirectionCode; centerDeg: number; label: string }[] = [
  { code: 'nt', centerDeg: 0, label: '북쪽 진입' },
  { code: 'ne', centerDeg: 45, label: '북동쪽 진입' },
  { code: 'et', centerDeg: 90, label: '동쪽 진입' },
  { code: 'se', centerDeg: 135, label: '남동쪽 진입' },
  { code: 'st', centerDeg: 180, label: '남쪽 진입' },
  { code: 'sw', centerDeg: 225, label: '남서쪽 진입' },
  { code: 'wt', centerDeg: 270, label: '서쪽 진입' },
  { code: 'nw', centerDeg: 315, label: '북서쪽 진입' },
];

export interface SignalIntersection {
  crsrdId: string;
  name: string;
  lat: number;
  lon: number;
  stdgCd: string;
  lclgvNm: string;
}

export interface RelaySignalEntry {
  state: SignalColor;
  rawState: string;
  remainingSec: number | null;
}

export interface SignalEntries {
  straight?: RelaySignalEntry;
  left?: RelaySignalEntry;
  bus?: RelaySignalEntry;
}

export interface SignalsPayload {
  ok: true;
  source: typeof SIGNAL_SOURCE;
  fetchedAt: string;
  cached?: boolean;
  intersection: {
    crsrdId: string;
    name: string;
    lat: number;
    lon: number;
    stdgCd: string;
    lclgvNm: string;
    distanceM: number | null;
  };
  direction: { code: SignalDirectionCode; label: string; headingDeg: number | null };
  signals: SignalEntries;
  disclaimer: string;
}

/* ── 방위 · 거리 계산 ───────────────────────────────────────── */

export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/** 방위각(0=북, 시계방향) → 가장 가까운 8방위 코드 */
export function octantForBearing(bearingDeg: number): SignalDirectionCode {
  if (!Number.isFinite(bearingDeg)) return 'nt';
  const idx = Math.round(normalizeDeg(bearingDeg) / 45) % 8;
  return SIGNAL_DIRECTIONS[idx].code;
}

/**
 * 진행 방향(heading, 0=북, 시계방향)으로 접근 중일 때 '들어오는 쪽' 8방위(진입 방향).
 * 예) 북쪽으로 진행(heading 0) = 남쪽에서 진입(st), 동쪽으로 진행(90) = 서쪽에서 진입(wt).
 */
export function entryDirectionFromHeading(headingDeg: number): SignalDirectionCode {
  return octantForBearing(normalizeDeg(headingDeg) + 180);
}

export function isDirectionCode(value: string): value is SignalDirectionCode {
  return SIGNAL_DIRECTIONS.some((d) => d.code === value);
}

export function directionLabel(code: string): string {
  return SIGNAL_DIRECTIONS.find((d) => d.code === code)?.label ?? '';
}

/** 두 좌표 사이 거리(m, 하버사인) */
export function signalDistanceMeters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusM = 6371000;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** a 지점에서 b 지점을 바라보는 방위각(0=북, 시계방향, 도) */
export function bearingDegBetween(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const y = Math.sin(toRad(bLon - aLon)) * Math.cos(toRad(bLat));
  const x =
    Math.cos(toRad(aLat)) * Math.sin(toRad(bLat)) -
    Math.sin(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.cos(toRad(bLon - aLon));
  return normalizeDeg((Math.atan2(y, x) * 180) / Math.PI);
}

/** 두 방위각의 최소 차이(0~180도) */
export function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(normalizeDeg(a) - normalizeDeg(b)) % 360;
  return d > 180 ? 360 - d : d;
}

/* ── 잔여시간 단위 변환 · 점등 상태 정규화 ───────────────────── */

export function resolveSignalTimeUnit(env: Env): SignalTimeUnit {
  const v = String(env.SIGNAL_TIME_UNIT ?? '').trim().toLowerCase();
  if (v === 'cs' || v === 'centisec' || v === 'centisecond') return 'cs';
  if (v === 's' || v === 'sec' || v === 'second') return 's';
  return 'ms';
}

/**
 * 잔여시간 문자열 → 남은 초(정수).
 * - 단위: 기본 ms(실측 근거) · cs(공식 문서 표기 '센티초') · s(초)
 * - 빈 문자열·숫자 아님·음수·250초 초과(무신호 센티널 255000 등)는 null('모름')
 */
export function convertRemainingSec(raw: unknown, unit: SignalTimeUnit = 'ms'): number | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return null;
  const sec = unit === 'ms' ? n / 1000 : unit === 'cs' ? n / 100 : n;
  if (!Number.isFinite(sec) || sec > SIGNAL_MAX_REMAINING_SEC) return null;
  return Math.max(0, Math.round(sec));
}

/** SAE J2735 점등상태명 → 색상(적/녹/황) 정규화 */
export function normalizeSignalState(raw: unknown): SignalColor {
  const v = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
  if (!v) return 'unknown';
  if (v.includes('movement-allowed') || v === 'green' || v === 'allowed') return 'green';
  if (v.includes('clearance') || v.includes('then-proceed') || v === 'yellow' || v === 'amber' || v === 'caution')
    return 'yellow';
  if (v.includes('stop-and-remain') || v === 'red' || v === 'stop') return 'red';
  return 'unknown';
}

/* ── RTI 응답 파서 (방어적) ─────────────────────────────────── */

type RtiParseResult =
  | { ok: true; resultCode: string; items: Record<string, unknown>[]; totalCount: number | null }
  | { ok: false; status: 'upstream_auth_error' | 'upstream_error' | 'invalid_response'; message: string };

const RTI_SUCCESS_CODES = new Set(['00', '0', 'k0', 'normal_service']);
const RTI_NODATA_CODES = new Set(['03', 'k3', 'nodata_error']);
const RTI_AUTH_CODES = new Set([
  '20', '21', '30', '31', '32', '33',
  'k20', 'k21', 'k30', 'k31', 'k32', 'k33',
]);

export function resultCodeStatus(code: string): 'ok' | 'nodata' | 'auth' | 'error' {
  const c = code.trim().toLowerCase();
  if (RTI_SUCCESS_CODES.has(c)) return 'ok';
  if (RTI_NODATA_CODES.has(c)) return 'nodata';
  if (RTI_AUTH_CODES.has(c)) return 'auth';
  return 'error';
}

function toRecordList(items: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const raw of extractItems(items)) {
    const rec = asRecord(raw);
    if (rec) out.push(rec);
  }
  return out;
}

/**
 * KLID RTI JSON 응답 정제 — `{ header, body }` 와 `{ response: { header, body } }` 둘 다 지원.
 * 정상 K0 / 데이터 없음 K3 → 빈 목록 성공 · 인증 오류(K20·K21·K30..)·OpenAPI_ServiceResponse → upstream_auth_error.
 */
export function parseRtiEnvelope(input: unknown): RtiParseResult {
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
      message: `RTI error ${code}${msg ? `: ${msg}` : ''}`.trim(),
    };
  }

  const envelope = asRecord(root.response) ?? root;
  const header = asRecord(envelope.header);
  const resultCode = header ? toText(header.resultCode) : '';
  const resultMsg = header ? toText(header.resultMsg) : '';
  const body = asRecord(envelope.body);
  if (!header && !body) {
    return { ok: false, status: 'invalid_response', message: 'header/body node is missing' };
  }

  const kind = resultCode ? resultCodeStatus(resultCode) : 'ok';
  if (kind === 'nodata') {
    return { ok: true, resultCode, items: [], totalCount: 0 };
  }
  if (kind !== 'ok') {
    return {
      ok: false,
      status: kind === 'auth' ? 'upstream_auth_error' : 'upstream_error',
      message: `RTI result ${resultCode}${resultMsg ? `: ${resultMsg}` : ''}`.trim(),
    };
  }

  const items = body ? toRecordList(body.items) : [];
  const totalCount = body ? toNumber(body.totalCount) : null;
  return { ok: true, resultCode, items, totalCount };
}

/** 항목의 필드값을 대소문자 무시로 찾는다 (응답 스키마가 조금 달라도 견디게) */
function pickField(rec: Record<string, unknown>, name: string): unknown {
  if (Object.prototype.hasOwnProperty.call(rec, name)) return rec[name];
  const lower = name.toLowerCase();
  const found = Object.keys(rec).find((key) => key.toLowerCase() === lower);
  return found ? rec[found] : undefined;
}

/** crsrd_map_info 항목들 → 교차로 목록 (좌표 없는 행·(0,0)·범위 밖은 버림) */
export function parseIntersectionRecords(records: Record<string, unknown>[]): SignalIntersection[] {
  const out: SignalIntersection[] = [];
  for (const rec of records) {
    const crsrdId = toText(pickField(rec, 'crsrdId'));
    const lat = toNumber(pickField(rec, 'mapCtptIntLat'));
    const lon = toNumber(pickField(rec, 'mapCtptIntLot'));
    if (!crsrdId || lat === null || lon === null) continue;
    if (lat === 0 && lon === 0) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    out.push({
      crsrdId,
      name: toText(pickField(rec, 'crsrdNm')),
      lat,
      lon,
      stdgCd: toText(pickField(rec, 'stdgCd')),
      lclgvNm: toText(pickField(rec, 'lclgvNm')),
    });
  }
  return out;
}

/* ── 교차로 선택 · 신호 추출 ─────────────────────────────────── */

export interface SignalCandidate {
  intersection: SignalIntersection;
  distanceM: number;
  bearingFromDriverDeg: number;
}

/** 현재 위치에서 가장 가까운 교차로 — 최대 거리 이내 + (heading 있으면) 진행 방향 앞쪽만 */
export function findNearestIntersection(
  items: SignalIntersection[],
  lat: number,
  lon: number,
  headingDeg: number | null,
  maxDistanceM: number = SIGNAL_NEAREST_MAX_M,
  aheadConeDeg: number = SIGNAL_AHEAD_CONE_DEG,
): SignalCandidate | null {
  let best: SignalCandidate | null = null;
  for (const it of items) {
    const distanceM = signalDistanceMeters(lat, lon, it.lat, it.lon);
    if (distanceM > maxDistanceM) continue;
    const bearing = bearingDegBetween(lat, lon, it.lat, it.lon);
    if (headingDeg !== null && angleDiffDeg(bearing, headingDeg) > aheadConeDeg) continue;
    if (!best || distanceM < best.distanceM) {
      best = { intersection: it, distanceM, bearingFromDriverDeg: bearing };
    }
  }
  return best;
}

const SIGNAL_KINDS: { key: SignalKindKey; suffix: string }[] = [
  { key: 'straight', suffix: 'St' },
  { key: 'left', suffix: 'Lt' },
  { key: 'bus', suffix: 'Bs' },
];

/** 한 교차로 행에서 선택한 진입 방향의 직진·좌회전·버스 신호를 꺼낸다 */
export function extractSignalsForDirection(
  row: Record<string, unknown>,
  dir: SignalDirectionCode,
  unit: SignalTimeUnit = 'ms',
): SignalEntries {
  const signals: SignalEntries = {};
  for (const { key, suffix } of SIGNAL_KINDS) {
    const rawState = toText(pickField(row, `${dir}${suffix}sgSttsNm`));
    const rawRemaining = pickField(row, `${dir}${suffix}sgRmndCs`);
    const state = normalizeSignalState(rawState);
    const remainingSec = convertRemainingSec(rawRemaining, unit);
    if (state === 'unknown' && remainingSec === null) continue;
    signals[key] = { state, rawState, remainingSec };
  }
  return signals;
}

function signalRowTime(row: Record<string, unknown>): number {
  const raw = toText(pickField(row, 'regDt')) || toText(pickField(row, 'totDt'));
  const digits = raw.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

/** tl_drct_info 행들 중 해당 교차로 행 (여러 행이면 가장 최근 기준) */
export function selectSignalRow(rows: Record<string, unknown>[], crsrdId: string): Record<string, unknown> | null {
  const matches = rows.filter((r) => toText(pickField(r, 'crsrdId')) === crsrdId);
  if (matches.length === 0) return null;
  return matches.reduce((best, cur) => (signalRowTime(cur) >= signalRowTime(best) ? cur : best));
}

/* ── 캐시 · 일일 호출 예산 ───────────────────────────────────── */

interface SignalMapCacheEntry {
  expiresAt: number;
  items: SignalIntersection[];
}

const signalMapCache: { entry: SignalMapCacheEntry | null } = { entry: null };
const signalLiveCache = new Map<string, { expiresAt: number; rows: Record<string, unknown>[] }>();
const signalBudget = { day: '', used: 0 };

function kstDayKey(now: number = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 테스트용: 신호등 캐시·호출 예산 초기화 */
export function clearSignalCaches(): void {
  signalMapCache.entry = null;
  signalLiveCache.clear();
  signalBudget.day = '';
  signalBudget.used = 0;
}

/** 테스트용: 캐시·예산 상태 확인 */
export function peekSignalCaches(): {
  map: SignalMapCacheEntry | null;
  live: Map<string, { expiresAt: number; rows: Record<string, unknown>[] }>;
  budget: { day: string; used: number };
} {
  return { map: signalMapCache.entry, live: new Map(signalLiveCache), budget: { ...signalBudget } };
}

function signalDailyLimit(env: Env): number {
  const override = toNumber(env.SIGNAL_DAILY_UPSTREAM_LIMIT);
  return override !== null && override >= 0 ? Math.floor(override) : SIGNAL_DAILY_UPSTREAM_LIMIT;
}

function ensureBudgetDay(now: number = Date.now()): void {
  const day = kstDayKey(now);
  if (signalBudget.day !== day) {
    signalBudget.day = day;
    signalBudget.used = 0;
  }
}

function remainingSignalBudget(env: Env): number {
  ensureBudgetDay();
  return Math.max(0, signalDailyLimit(env) - signalBudget.used);
}

function spendSignalBudget(): void {
  ensureBudgetDay();
  signalBudget.used += 1;
}

/* ── 업스트림 호출 ───────────────────────────────────────────── */

interface RtiCall {
  status: number;
  text: string;
  json: unknown;
  parsedJson: boolean;
}

async function callRti(env: Env, key: string, op: string, params: Record<string, string>): Promise<RtiCall> {
  const base = env.SIGNAL_API_BASE?.trim() || SIGNAL_API_BASE;
  const url = new URL(`${trimSlash(base)}/${op}`);
  url.searchParams.set('serviceKey', key);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') url.searchParams.set(k, String(v));
  }
  if (!url.searchParams.has('type')) url.searchParams.set('type', 'json');

  const timeoutOverride = toNumber(env.SIGNAL_UPSTREAM_TIMEOUT_MS) ?? toNumber(env.BIS_UPSTREAM_TIMEOUT_MS);
  const timeoutMs = timeoutOverride !== null && timeoutOverride > 0 ? timeoutOverride : SIGNAL_UPSTREAM_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    spendSignalBudget();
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

type RtiPageFailure = {
  ok: false;
  status: 'upstream_auth_error' | 'upstream_error' | 'invalid_response' | 'upstream_timeout';
  message: string;
};

type RtiPageResult = { ok: true; items: Record<string, unknown>[]; totalCount: number | null } | RtiPageFailure;

/** RTI 한 페이지 호출 + 봉투 파싱. 오류 메시지에는 키·요청 URL 을 넣지 않는다. */
async function fetchRtiPage(env: Env, key: string, op: string, params: Record<string, string>): Promise<RtiPageResult> {
  let call: RtiCall;
  try {
    call = await callRti(env, key, op, params);
  } catch (error) {
    if (error instanceof UpstreamTimeoutError) {
      return { ok: false, status: 'upstream_timeout', message: 'RTI API request timed out' };
    }
    return { ok: false, status: 'upstream_error', message: 'RTI API request failed' };
  }
  const looksLikeHtml = !call.parsedJson && /<\s*(?:!doctype|html|head|body)/i.test(call.text.slice(0, 200));
  if (call.status < 200 || call.status >= 300) {
    return { ok: false, status: 'upstream_error', message: `RTI API HTTP ${call.status}` };
  }
  if (!call.parsedJson || looksLikeHtml) {
    return { ok: false, status: 'invalid_response', message: 'RTI API returned non-JSON response' };
  }
  const envl = parseRtiEnvelope(call.json);
  if (!envl.ok) return envl;
  return { ok: true, items: envl.items, totalCount: envl.totalCount };
}

type SignalFailure = { ok: false; status: string; message: string };

/** 교차로 목록 — 24시간 캐시. 실패 시 만료된 이전 캐시(스테일)라도 있으면 쓴다. */
async function loadSignalMap(
  env: Env,
  key: string,
): Promise<{ ok: true; items: SignalIntersection[]; cached: boolean } | SignalFailure> {
  const now = Date.now();
  if (signalMapCache.entry && signalMapCache.entry.expiresAt > now) {
    return { ok: true, items: signalMapCache.entry.items, cached: true };
  }
  const stale = signalMapCache.entry?.items ?? null;
  if (remainingSignalBudget(env) < 1) {
    if (stale) return { ok: true, items: stale, cached: true };
    return { ok: false, status: 'rate_limited', message: 'daily signal upstream budget reached' };
  }
  const first = await fetchRtiPage(env, key, SIGNAL_MAP_OP, {
    pageNo: '1',
    numOfRows: String(SIGNAL_MAP_PAGE_SIZE),
  });
  if (!first.ok) {
    if (stale) return { ok: true, items: stale, cached: true };
    return first;
  }
  const firstItems = parseIntersectionRecords(first.items);
  const total = first.totalCount ?? firstItems.length;
  const pagesNeeded = Math.max(1, Math.min(SIGNAL_MAP_MAX_PAGES, Math.ceil(total / SIGNAL_MAP_PAGE_SIZE)));
  if (pagesNeeded - 1 > remainingSignalBudget(env)) {
    if (stale) return { ok: true, items: stale, cached: true };
    return { ok: false, status: 'rate_limited', message: 'daily signal upstream budget reached' };
  }
  const all = [...firstItems];
  for (let pageNo = 2; pageNo <= pagesNeeded; pageNo += 1) {
    const page = await fetchRtiPage(env, key, SIGNAL_MAP_OP, {
      pageNo: String(pageNo),
      numOfRows: String(SIGNAL_MAP_PAGE_SIZE),
    });
    if (!page.ok) {
      if (stale) return { ok: true, items: stale, cached: true };
      return page;
    }
    all.push(...parseIntersectionRecords(page.items));
    if (page.items.length === 0) break;
  }
  const seen = new Set<string>();
  const deduped = all.filter((it) => {
    if (seen.has(it.crsrdId)) return false;
    seen.add(it.crsrdId);
    return true;
  });
  if (deduped.length === 0) {
    if (stale) return { ok: true, items: stale, cached: true };
    return { ok: false, status: 'invalid_response', message: 'intersection map is empty' };
  }
  signalMapCache.entry = { expiresAt: Date.now() + SIGNAL_MAP_TTL_MS, items: deduped };
  return { ok: true, items: deduped, cached: false };
}

/** 실시간 신호잔여시간 행 — stdgCd 별 2.5초 캐시 */
async function loadSignalLiveRows(
  env: Env,
  key: string,
  stdgCd: string,
): Promise<{ ok: true; rows: Record<string, unknown>[]; cached: boolean } | SignalFailure> {
  const cacheKey = stdgCd || '*';
  const now = Date.now();
  const hit = signalLiveCache.get(cacheKey);
  if (hit && hit.expiresAt > now) return { ok: true, rows: hit.rows, cached: true };
  if (remainingSignalBudget(env) < 1) {
    return { ok: false, status: 'rate_limited', message: 'daily signal upstream budget reached' };
  }
  const params: Record<string, string> = { pageNo: '1', numOfRows: String(SIGNAL_LIVE_PAGE_SIZE) };
  if (stdgCd) params.stdgCd = stdgCd;
  const first = await fetchRtiPage(env, key, SIGNAL_LIVE_OP, params);
  if (!first.ok) return first;
  const rows = [...first.items];
  const total = first.totalCount ?? rows.length;
  const pagesNeeded = Math.max(1, Math.min(SIGNAL_LIVE_MAX_PAGES, Math.ceil(total / SIGNAL_LIVE_PAGE_SIZE)));
  for (let pageNo = 2; pageNo <= pagesNeeded; pageNo += 1) {
    if (remainingSignalBudget(env) < 1) break;
    const page = await fetchRtiPage(env, key, SIGNAL_LIVE_OP, { ...params, pageNo: String(pageNo) });
    if (!page.ok) break;
    rows.push(...page.items);
    if (page.items.length === 0) break;
  }
  signalLiveCache.set(cacheKey, { expiresAt: Date.now() + SIGNAL_LIVE_TTL_MS, rows });
  return { ok: true, rows, cached: false };
}

/* ─────────────────────────────────────────────────────────────
 * 핸들러
 * ───────────────────────────────────────────────────────────── */

function handleHealth(request: Request, env: Env): Response {
  const configured = Boolean(normalizeServiceKey(env.DATA_GO_KR_BIS_KEY));
  const signalsConfigured = Boolean(
    normalizeServiceKey(env.DATA_GO_KR_SIGNAL_KEY) || normalizeServiceKey(env.DATA_GO_KR_BIS_KEY),
  );
  return jsonResponse({ ok: true, service: SERVICE_NAME, configured, signalsConfigured }, 200, request, env);
}

function signalKey(env: Env): string {
  return normalizeServiceKey(env.DATA_GO_KR_SIGNAL_KEY) || normalizeServiceKey(env.DATA_GO_KR_BIS_KEY);
}

async function handleSignals(request: Request, env: Env, url: URL): Promise<Response> {
  const key = signalKey(env);
  if (!key) {
    return jsonResponse(
      { ok: false, status: 'not_configured', message: 'signal API key is not configured on the relay server' },
      503,
      request,
      env,
    );
  }

  const rawItst = (url.searchParams.get('itstId') ?? url.searchParams.get('crsrdId') ?? '').trim();
  const rawLat = (url.searchParams.get('lat') ?? '').trim();
  const rawLon = (url.searchParams.get('lon') ?? '').trim();
  const rawHeading = (url.searchParams.get('heading') ?? '').trim();
  const rawDir = (url.searchParams.get('dir') ?? '').trim().toLowerCase();

  let lat: number | null = null;
  let lon: number | null = null;
  let heading: number | null = null;

  if (rawDir && !isDirectionCode(rawDir)) {
    return jsonResponse(
      { ok: false, status: 'invalid_params', message: 'dir must be one of nt, ne, et, se, st, sw, wt, nw' },
      400,
      request,
      env,
    );
  }
  if (rawHeading !== '') {
    const h = toNumber(rawHeading);
    if (h === null || h < -360 || h > 360) {
      return jsonResponse(
        { ok: false, status: 'invalid_params', message: 'heading must be a number (degrees, 0-360)' },
        400,
        request,
        env,
      );
    }
    heading = normalizeDeg(h);
  }
  if (rawItst !== '') {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(rawItst)) {
      return jsonResponse(
        { ok: false, status: 'invalid_params', message: 'itstId has an invalid format' },
        400,
        request,
        env,
      );
    }
  } else {
    if (rawLat === '' || rawLon === '') {
      return jsonResponse(
        { ok: false, status: 'invalid_params', message: 'lat and lon (or itstId) are required' },
        400,
        request,
        env,
      );
    }
    const latN = toNumber(rawLat);
    const lonN = toNumber(rawLon);
    if (latN === null || lonN === null || latN < -90 || latN > 90 || lonN < -180 || lonN > 180) {
      return jsonResponse(
        { ok: false, status: 'invalid_params', message: 'lat/lon must be valid WGS84 coordinates' },
        400,
        request,
        env,
      );
    }
    lat = latN;
    lon = lonN;
  }

  const map = await loadSignalMap(env, key);
  if (!map.ok) {
    const status = map.status === 'rate_limited' ? 429 : 502;
    return jsonResponse({ ok: false, status: map.status, message: map.message }, status, request, env);
  }

  let target: SignalIntersection | null = null;
  let distanceM: number | null = null;

  if (rawItst !== '') {
    target = map.items.find((it) => it.crsrdId === rawItst) ?? null;
    if (!target) {
      return jsonResponse(
        { ok: false, status: 'intersection_not_found', message: 'intersection id not found in the national map' },
        404,
        request,
        env,
      );
    }
    if (lat !== null && lon !== null) {
      distanceM = Math.round(signalDistanceMeters(lat, lon, target.lat, target.lon));
    }
  } else if (lat !== null && lon !== null) {
    const maxDistOverride = toNumber(env.SIGNAL_NEAREST_MAX_M);
    const maxDist = maxDistOverride !== null && maxDistOverride > 0 ? maxDistOverride : SIGNAL_NEAREST_MAX_M;
    const found = findNearestIntersection(map.items, lat, lon, heading, maxDist);
    if (!found) {
      return jsonResponse(
        { ok: false, status: 'no_intersection', message: 'no supported intersection nearby' },
        200,
        request,
        env,
      );
    }
    target = found.intersection;
    distanceM = Math.round(found.distanceM);
  }
  if (!target) {
    return jsonResponse(
      { ok: false, status: 'no_intersection', message: 'no supported intersection nearby' },
      200,
      request,
      env,
    );
  }

  // 진입 방향(8방위): 명시 dir → 진행 방향 heading → 교차로에서 본 내 위치(기하) 순
  let dirCode: SignalDirectionCode | null = null;
  let headingUsed: number | null = heading;
  if (rawDir && isDirectionCode(rawDir)) {
    dirCode = rawDir;
  } else if (heading !== null) {
    dirCode = entryDirectionFromHeading(heading);
  } else if (lat !== null && lon !== null) {
    const fromIntersection = bearingDegBetween(target.lat, target.lon, lat, lon);
    dirCode = octantForBearing(fromIntersection);
    headingUsed = normalizeDeg(fromIntersection + 180);
  }
  if (!dirCode) {
    return jsonResponse(
      {
        ok: false,
        status: 'direction_required',
        message: 'heading, dir, or lat/lon is required to choose an approach direction',
      },
      400,
      request,
      env,
    );
  }

  const live = await loadSignalLiveRows(env, key, target.stdgCd);
  if (!live.ok) {
    const status = live.status === 'rate_limited' ? 429 : 502;
    return jsonResponse({ ok: false, status: live.status, message: live.message }, status, request, env);
  }
  const row = selectSignalRow(live.rows, target.crsrdId);
  if (!row) {
    return jsonResponse(
      {
        ok: false,
        status: 'no_signal_data',
        message: 'no live signal data for this intersection',
        intersection: { crsrdId: target.crsrdId, name: target.name },
      },
      200,
      request,
      env,
    );
  }

  const signals = extractSignalsForDirection(row, dirCode, resolveSignalTimeUnit(env));
  if (!signals.straight && !signals.left && !signals.bus) {
    return jsonResponse(
      {
        ok: false,
        status: 'no_signal_data',
        message: 'no straight/left/bus signal values for this direction',
        intersection: { crsrdId: target.crsrdId, name: target.name },
        direction: { code: dirCode, label: directionLabel(dirCode), headingDeg: headingUsed },
      },
      200,
      request,
      env,
    );
  }

  const payload: SignalsPayload = {
    ok: true,
    source: SIGNAL_SOURCE,
    fetchedAt: new Date().toISOString(),
    cached: live.cached,
    intersection: {
      crsrdId: target.crsrdId,
      name: target.name,
      lat: target.lat,
      lon: target.lon,
      stdgCd: target.stdgCd,
      lclgvNm: target.lclgvNm,
      distanceM,
    },
    direction: { code: dirCode, label: directionLabel(dirCode), headingDeg: headingUsed },
    signals,
    disclaimer: SIGNAL_DISCLAIMER,
  };
  return jsonResponse(payload, 200, request, env);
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
        return handleSignals(request, env, url);
      default:
        return jsonResponse({ ok: false, status: 'not_found', message: 'unknown endpoint' }, 404, request, env);
    }
  },
};

export default worker;
