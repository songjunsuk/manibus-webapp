import { ROUTES, ROUTE_RESERVES } from '../data/routes';
import { estimateMinutes, haversineMeters } from './geo';
import type { GeoPoint, RouteData, RouteLiveStatus, RouteName } from '../types';

/**
 * 노선 실시간 정보 어댑터.
 *
 * 1단계(현재): `createStaticBusApi()` — 정적 기준 데이터(ROUTES: 실제 정류장·좌표, 예비차).
 *   실시간 앞뒤차 위치는 아직 연동 전이며, 화면에는 "실시간 앞뒤차 위치는 BIS API 연동(2단계) 전"
 *   으로 안내합니다.
 * 2단계(예정): `createRealBusApi({ bisServiceKey, kakaoRestKey, tmapAppKey })` —
 *   - 공공데이터포털 TAGO 버스위치정보(BIS): 노선별 실시간 버스 위치·도착 정보
 *   - 카카오모빌리티 / 티맵 API: 정밀 노선 형상·구간별 교통 소요시간
 *   - 네이버 지도: 공식 버스 노선 API 는 없으므로 "노선표·지도 열기" 딥링크 용도로만 사용
 * 키가 없거나 실패하면 자동으로 정적 기준 데이터로 대체합니다.
 */
export interface BusApiAdapter {
  readonly name: string;
  getRouteStatus(route: RouteName): Promise<RouteLiveStatus>;
  /** 앞차·뒤차 간격 정보. BIS 미연결이면 공식 배차간격만 담긴 static 상태를 돌려줍니다. */
  getRouteGapStatus(route: RouteName): Promise<RouteGapStatus>;
}

/* ─────────────────────────────────────────────────────────────
 * 앞차 · 내차 · 뒤차 간격 (BIS API 연동용 인터페이스)
 * ───────────────────────────────────────────────────────────── */

/** 앞차 또는 뒤차 한 대의 간격 정보 */
export interface BusGapInfo {
  /** bis = 공공데이터 BIS 실시간 위치 기반, demo = 데모 이동 재생의 모의 값 */
  source: 'bis' | 'demo';
  /** 사이 정거장 수 (실정차 기준) */
  stopCount: number;
  /** 약 N분 */
  minutes: number;
  /** 기준이 되는 정류장 이름 (앞차·뒤차가 지난 마지막 정류장) */
  stopName?: string;
  /** 노선 밖(기점 출발 전 / 종점 통과)이면 true */
  outOfRange?: boolean;
}

/** 노선의 앞뒤차 간격 상태. static 이면 ahead/behind 는 null 이고 공식 배차간격만 제공합니다. */
export interface RouteGapStatus {
  route: RouteName;
  source: 'bis' | 'static';
  updatedAt: string;
  /** 공식 배차간격 문자열 (예: "평일 18~28분 / 토·공휴일 25~35분") */
  interval: string;
  /** 평일 [최소, 최대] 분 */
  weekday: [number, number];
  /** 토·공휴일 [최소, 최대] 분 */
  weekend: [number, number];
  /** BIS 실연동 시 채워짐. 미연결(static)이면 null */
  ahead: BusGapInfo | null;
  behind: BusGapInfo | null;
  note: string;
}

export const BIS_GAP_NOTICE =
  '실시간 앞뒤차 위치는 공공데이터 BIS API 연동 후 자동 표시됩니다';

/** "평일 18~28분 / 토·공휴일 25~35분" 같은 공식 배차간격 문자열을 분 단위로 분해 */
export function parseIntervalMinutes(interval: string): {
  weekday: [number, number];
  weekend: [number, number];
} {
  const weekdayMatch = interval.match(/평일\s*(\d+)\s*~\s*(\d+)\s*분/);
  const weekendMatch = interval.match(/(?:토[·\s]?공휴일|주말)\s*(\d+)\s*~\s*(\d+)\s*분/);
  const weekday: [number, number] = weekdayMatch
    ? [Number(weekdayMatch[1]), Number(weekdayMatch[2])]
    : [10, 20];
  const weekend: [number, number] = weekendMatch
    ? [Number(weekendMatch[1]), Number(weekendMatch[2])]
    : weekday;
  return { weekday, weekend };
}

/** 공식 배차간격 기준의 static 간격 상태 (BIS 미연결 상태) */
export function getOfficialGapStatus(route: RouteName): RouteGapStatus {
  const data = ROUTES[route];
  const { weekday, weekend } = parseIntervalMinutes(data?.interval ?? '');
  return {
    route,
    source: 'static',
    updatedAt: new Date().toISOString(),
    interval: data?.interval ?? '-',
    weekday,
    weekend,
    ahead: null,
    behind: null,
    note: BIS_GAP_NOTICE,
  };
}

/** 공식 배차간격의 평일 평균값(분) — 데모 모의 앞뒤차 간격 계산 기준 */
export function officialHeadwayMinutes(route: RouteName): number {
  const { weekday } = parseIntervalMinutes(ROUTES[route]?.interval ?? '');
  return (weekday[0] + weekday[1]) / 2;
}

/** 데모·BIS 공통 속도 가정(km/h, 정차·신호 미반영) */
export const GAP_SPEED_KMH = 28;

export interface DemoGapResult {
  ahead: BusGapInfo | null;
  behind: BusGapInfo | null;
  /** 앞차가 지난 마지막 실정차 정류장 인덱스 (정류장 목록 배지용) */
  aheadStopIndex: number | null;
  /** 뒤차가 지난 마지막 실정차 정류장 인덱스 */
  behindStopIndex: number | null;
  /** 내 차가 경로를 따라 진행한 거리(m) */
  myAlongM: number;
  /** 편도 전체 경로 길이(m) */
  totalM: number;
  /** 앞뒤차 간격 계산에 쓴 배차간격 기준(분) */
  headwayMinutes: number;
}

/** 정류장 배열의 누적 거리(m) */
export function cumulativeDistances(stops: GeoPoint[]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < stops.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(stops[i - 1], stops[i]));
  }
  return cum;
}

/** 현재 좌표를 실정차 정류장 폴리라인에 투영해 경로상 진행 거리(m)를 구한다 */
export function alongPathMeters(stops: GeoPoint[], cum: number[], pos: GeoPoint): number {
  if (stops.length === 0) return 0;
  if (stops.length === 1) return 0;
  const latScale = Math.cos((pos.lat * Math.PI) / 180);
  let bestDist = Number.POSITIVE_INFINITY;
  let bestAlong = 0;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    const ax = a.lng * latScale;
    const ay = a.lat;
    const bx = b.lng * latScale;
    const by = b.lat;
    const px = pos.lng * latScale;
    const py = pos.lat;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + dx * t;
    const qy = ay + dy * t;
    const d = Math.hypot(px - qx, py - qy);
    if (d < bestDist) {
      bestDist = d;
      bestAlong = cum[i] + (cum[i + 1] - cum[i]) * t;
    }
  }
  return bestAlong;
}

/** along 위치가 지난 마지막 정류장 인덱스 (없으면 null) */
function stopIndexAt(cum: number[], along: number): number | null {
  if (cum.length === 0 || along < 0) return null;
  let idx = 0;
  for (let i = 0; i < cum.length; i += 1) {
    if (cum[i] <= along) idx = i;
    else break;
  }
  return idx;
}

/**
 * 데모 이동 재생용 앞차·뒤차 간격 계산.
 * - 내 차 위치(myAlongM)에서 공식 배차간격(평일 평균)만큼 28km/h로 달린 거리만큼
 *   앞차·뒤차가 같은 노선 위에 있다고 보고 정거장 수·약 N분을 계산합니다. (실제 차량 위치 아님)
 */
export function computeDemoGaps(
  route: RouteName,
  stops: (GeoPoint & { name: string })[],
  myAlongM: number,
): DemoGapResult {
  const cum = cumulativeDistances(stops);
  const totalM = cum.length ? cum[cum.length - 1] : 0;
  const headwayMinutes = officialHeadwayMinutes(route);
  const gapM = (headwayMinutes / 60) * GAP_SPEED_KMH * 1000;
  const curIdx = stopIndexAt(cum, myAlongM) ?? 0;
  const lastIdx = stops.length - 1;

  let ahead: BusGapInfo | null = null;
  let aheadStopIndex: number | null = null;
  const aheadAlong = myAlongM + gapM;
  if (stops.length > 0 && aheadAlong <= totalM) {
    aheadStopIndex = stopIndexAt(cum, aheadAlong);
    const stopCount = Math.max(0, (aheadStopIndex ?? curIdx) - curIdx);
    ahead = {
      source: 'demo',
      stopCount,
      minutes: estimateMinutes(aheadAlong - myAlongM, GAP_SPEED_KMH),
      stopName: aheadStopIndex !== null ? stops[aheadStopIndex].name : undefined,
    };
  } else if (stops.length > 0) {
    ahead = {
      source: 'demo',
      stopCount: Math.max(0, lastIdx - curIdx),
      minutes: estimateMinutes(Math.max(0, totalM - myAlongM), GAP_SPEED_KMH),
      stopName: stops[lastIdx].name,
      outOfRange: true,
    };
  }

  let behind: BusGapInfo | null = null;
  let behindStopIndex: number | null = null;
  const behindAlong = myAlongM - gapM;
  if (stops.length > 0 && behindAlong >= 0) {
    behindStopIndex = stopIndexAt(cum, behindAlong);
    const stopCount = Math.max(0, curIdx - (behindStopIndex ?? curIdx));
    behind = {
      source: 'demo',
      stopCount,
      minutes: estimateMinutes(myAlongM - behindAlong, GAP_SPEED_KMH),
      stopName: behindStopIndex !== null ? stops[behindStopIndex].name : undefined,
    };
  } else if (stops.length > 0) {
    behind = {
      source: 'demo',
      stopCount: curIdx,
      minutes: estimateMinutes(myAlongM, GAP_SPEED_KMH),
      stopName: stops[0].name,
      outOfRange: true,
    };
  }

  return { ahead, behind, aheadStopIndex, behindStopIndex, myAlongM, totalM, headwayMinutes };
}

export function createStaticBusApi(): BusApiAdapter {
  return {
    name: 'static',
    async getRouteStatus(route: RouteName): Promise<RouteLiveStatus> {
      return {
        route,
        updatedAt: new Date().toISOString(),
        reserveCar: ROUTE_RESERVES[route],
        source: 'static',
      };
    },
    async getRouteGapStatus(route: RouteName): Promise<RouteGapStatus> {
      return getOfficialGapStatus(route);
    },
  };
}

export interface RealBusApiConfig {
  /** 공공데이터포털(data.go.kr) TAGO 버스위치정보 서비스키 */
  bisServiceKey?: string;
  /** 카카오모빌리티/카카오내비 REST 키 (2단계 경로·교통) */
  kakaoRestKey?: string;
  /** Tmap API 앱키 (2단계 경로·교통) */
  tmapAppKey?: string;
}

export function createRealBusApi(config: RealBusApiConfig): BusApiAdapter {
  const fallback = createStaticBusApi();
  return {
    name: 'bis',
    async getRouteStatus(route: RouteName): Promise<RouteLiveStatus> {
      if (!config.bisServiceKey) {
        return fallback.getRouteStatus(route);
      }
      try {
        // TODO(2단계): BIS 실시간 버스위치 + 지도 API 교통 정보로 앞뒤차 간격을 채웁니다.
        // 예) https://apis.data.go.kr/1613000/BusLcInfoInqireService/getRouteAcctoBusLcInfo
        //     ?serviceKey=...&cityCode=...&routeId=...&_type=json
        throw new Error('2단계 BIS 실연동 전');
      } catch (error) {
        console.warn('[busApi] 실시간 버스 API 호출 실패 — 정적 기준 데이터로 대체합니다.', error);
        return fallback.getRouteStatus(route);
      }
    },
    async getRouteGapStatus(route: RouteName): Promise<RouteGapStatus> {
      if (!config.bisServiceKey) {
        return fallback.getRouteGapStatus(route);
      }
      try {
        // TODO(2단계): 같은 노선의 BIS 버스 위치 목록에서 내 앞뒤 차량을 골라
        //   stops(정류장 순서) 기준 stopCount·minutes를 채웁니다.
        throw new Error('2단계 BIS 실연동 전');
      } catch (error) {
        console.warn('[busApi] 실시간 앞뒤차 간격 호출 실패 — 공식 배차간격으로 대체합니다.', error);
        return fallback.getRouteGapStatus(route);
      }
    },
  };
}

/** 현재 앱이 쓰는 어댑터. 2단계에서 `createRealBusApi({...})` 로 교체합니다. */
export const busApi: BusApiAdapter = createStaticBusApi();

/* ─────────────────────────────────────────────────────────────
 * 네이버 지도 링크 (단일 기준: 네이버 지도 버스 노선표·지도)
 * - PC: https://map.naver.com/p/bus/bus-route/-/bus-route/{naverBusId}
 * - 모바일: https://m.map.naver.com/bus/lane?busID={naverBusId}
 *   (모바일에서 위 PC 주소는 m.map.naver.com/appLink.naver 로 리다이렉트되어 앱 설치·지도 홈만
 *    열리고 노선표가 바로 뜨지 않는다 → 모바일 기기에서는 모바일 노선도 주소를 바로 연다)
 * - 정류장 검색도 모바일에서는 m.map.naver.com/search?query=… 로 바로 연다
 *   (PC 주소 map.naver.com/p/… 는 모바일에서 appLink.naver 로 튕긴다)
 * - naverBusId 가 없으면 검색 URL 로 대체
 ───────────────────────────────────────────────────────────── */

export const NAVER_MAP_PC_ROUTE_BASE = 'https://map.naver.com/p/bus/bus-route/-/bus-route';
export const NAVER_MAP_MOBILE_ROUTE_BASE = 'https://m.map.naver.com/bus/lane';
export const NAVER_MAP_MOBILE_SEARCH_BASE = 'https://m.map.naver.com/search';
/** 모바일 버스 노선 페이지에서 지도를 펼쳐 전체 노선을 한 화면에 보여주는 해시 */
export const NAVER_MAP_MOBILE_ROUTE_MAP_HASH = '#mapExtend';

/* ─────────────────────────────────────────────────────────────
 * 안드로이드 네이버지도 앱 직행 (intent:// · scheme=nmap)
 * - 2026-12-24 빌드 m.map.naver.com 모바일웹 번들에서 확인한 네이버 공식 앱 열기 형식:
 *   `intent://bus?appname=…&bus_id={busID}#Intent;scheme=nmap;action=android.intent.action.VIEW;`
 *   `category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end`
 *   (ncloud URL Scheme 문서: nmap://actionPath?parameter=value&appname=…, 모바일 웹은 intent:// 사용,
 *    앱 미설치 시 자동 스토어 이동)
 * - 버스 노선 액션은 `bus_id` 만 사용하며, 지도 펼침(mapExtend 등) 파라미터는 번들·공식 문서에 없다.
 *   그래서 앱 직행은 노선 화면까지만 보장한다.
 * - `S.browser_fallback_url` 에 모바일 웹 주소(m.map.naver.com/bus/lane?busID=…)를 넣어
 *   앱이 없는 기기에서는 자동으로 모바일 웹이 열리게 한다.
 ───────────────────────────────────────────────────────────── */

export const NAVER_MAP_APP_ANDROID_PACKAGE = 'com.nhn.android.nmap';
/** URL Scheme 을 쓰는 주체 식별값 — 공식 문서상 모바일 웹은 웹 페이지 URL */
export const NAVER_MAP_APP_NAME = 'https://songjunsuk.github.io/manibus-webapp/';

/** 안드로이드 기기인가(UA 기준 · ua 를 넘기면 그 문자열만으로 판별) */
export function isAndroidMapUserAgent(ua?: string | null): boolean {
  const value = String(ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  return /Android/i.test(value);
}

/** 안드로이드 `intent://actionPath?…` URL 을 만든다(앱 없으면 fallbackUrl 로 자동 이동) */
export function buildNaverAndroidAppIntent(
  actionPath: string,
  params: Record<string, string>,
  fallbackUrl: string,
): string {
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return (
    `intent://${actionPath}${query ? `?${query}` : ''}#Intent;scheme=nmap;` +
    'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;' +
    `package=${NAVER_MAP_APP_ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`
  );
}

/** 네이버지도 앱 버스 노선 액션(intent://bus?…&bus_id=…) — 앱 없으면 fallbackUrl */
export function buildNaverBusAppIntent(busId: string, fallbackUrl: string): string {
  return buildNaverAndroidAppIntent(
    'bus',
    { appname: NAVER_MAP_APP_NAME, bus_id: busId },
    fallbackUrl,
  );
}

export function normalizeRouteLabel(route: RouteName | string): string {
  return route.endsWith('번') ? route : `${route}번`;
}

/** 모바일 판별에 쓰는 브라우저 힌트 */
export interface MobileHints {
  /** navigator.userAgentData.mobile (Chromium Client Hints) */
  uaDataMobile?: boolean;
  /** matchMedia('(pointer: coarse)') */
  coarse?: boolean;
  /** matchMedia('(hover: none)') */
  noHover?: boolean;
  /** navigator.maxTouchPoints > 0 */
  touch?: boolean;
  /** window.innerWidth */
  width?: number;
}

/**
 * UA 가 데스크톱으로 위장된 인앱 브라우저·PWA 웹뷰에서도 모바일을 알아낸다.
 * - Client Hints 모바일이면 모바일
 * - 좁은 화면(≤900px) + (거친 포인터 | 호버 없음 | 터치) 이면 모바일
 * - 화면 크기와 무관하게 (거친 포인터 + 호버 없음 + 터치) 이면 모바일(태블릿)
 * - 데스크톱(마우스 포인터, 넓은 화면)은 false
 */
export function isMobileMapHints(h: MobileHints): boolean {
  if (h.uaDataMobile === true) return true;
  const width = h.width ?? 0;
  const narrow = width > 0 && width <= 900;
  if (narrow && (h.coarse === true || h.noHover === true || h.touch === true)) return true;
  if (h.coarse === true && h.noHover === true && h.touch === true) return true;
  return false;
}

/**
 * 모바일 기기(안드로이드·아이폰·태블릿 등) 브라우저인가.
 * - `ua` 를 넘기면 그 UA 문자열만으로 판별한다(테스트·고정 UA 용).
 * - UA 에 모바일 표시가 없어도(인앱 웹뷰·PWA) Client Hints·pointer coarse·hover none·
 *   maxTouchPoints·좁은 화면(≤900px)으로 보강 판별한다.
 */
export function isMobileMapUserAgent(ua?: string | null): boolean {
  const value = String(ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(value)) return true;
  if (ua !== undefined && ua !== null) return false;
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  try {
    const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
    const mm = typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null;
    return isMobileMapHints({
      uaDataMobile: uaData?.mobile === true,
      coarse: mm ? mm('(pointer: coarse)').matches : false,
      noHover: mm ? mm('(hover: none)').matches : false,
      touch: (navigator.maxTouchPoints ?? 0) > 0,
      width: window.innerWidth || 0,
    });
  } catch {
    // 판별 실패 시 UA 결과(PC) 유지
    return false;
  }
}

/**
 * 네이버 지도에서 해당 노선의 실시간 버스 노선도 페이지를 바로 연다.
 * - 모바일 기기에서는 `m.map.naver.com/bus/lane?busID=…` (노선도가 바로 열림)
 * - PC 에서는 `map.naver.com/p/bus/bus-route/-/bus-route/…`
 * - `opts.mobile` 로 기기 판별을 덮어쓸 수 있다(테스트용).
 */
export function buildNaverRouteUrl(
  route: RouteName | string,
  opts: { mobile?: boolean; android?: boolean } = {},
): string {
  const label = normalizeRouteLabel(route);
  const data = (ROUTES as Record<string, RouteData | undefined>)[label];
  const mobile = opts.mobile ?? isMobileMapUserAgent();
  if (data?.naverBusId) {
    const id = encodeURIComponent(data.naverBusId);
    if (!mobile) return `${NAVER_MAP_PC_ROUTE_BASE}/${id}`;
    const webUrl = `${NAVER_MAP_MOBILE_ROUTE_BASE}?busID=${id}`;
    const android = opts.android ?? isAndroidMapUserAgent();
    // 안드로이드는 네이버지도 앱 노선 화면으로 바로 연다(앱 없으면 모바일 웹 폴백)
    return android ? buildNaverBusAppIntent(data.naverBusId, webUrl) : webUrl;
  }
  const query = encodeURIComponent(`${label}버스`);
  return mobile ? `${NAVER_MAP_MOBILE_SEARCH_BASE}?query=${query}` : `https://map.naver.com/p/search/${query}`;
}

/** 정류장 기준 네이버 지도 위치/길찾기 검색을 연다(모바일은 모바일 지도 검색으로 바로) */
export function buildNaverStopUrl(stop: { name: string }, opts: { mobile?: boolean } = {}): string {
  const mobile = opts.mobile ?? isMobileMapUserAgent();
  const query = encodeURIComponent(stop.name);
  return mobile ? `${NAVER_MAP_MOBILE_SEARCH_BASE}?query=${query}` : `https://map.naver.com/p/search/${query}`;
}

/* ─────────────────────────────────────────────────────────────
 * 네이버 지도 CCTV 레이어 바로가기
 * - 2027-01-01 브라우저에서 실제 열어 확인한 PC 형식:
 *   https://map.naver.com/p?c={경도},{위도},{줌},0,0,0,cdh
 *   · 좌표는 경도·위도(소수점 WGS84) 순서
 *   · 마지막 레이어 플래그의 `c` 가 CCTV 레이어 ON (cdh 에서 교통정보·CCTV 표시).
 *     `dh` 만 넣으면 CCTV OFF. CCTV 레이어는 줌 5~22 에서 표시된다(WMTS 메타데이터 확인).
 * - 모바일 웹(m.map.naver.com)은 이 `c=…,cdh` CCTV 레이어 플래그를 지원하지 않고,
 *   map.naver.com/p 주소는 모바일에서 appLink.naver(앱 열기 안내)로 튕긴다.
 *   → 모바일에서는 `m.map.naver.com/bus/lane?busID={id}#mapExtend` 로 전체 노선 지도를
 *     펼쳐 보여주고, 페이지의 '앱 열기'로 네이버 지도 앱에서 CCTV 레이어를 켜 볼 수 있게 한다.
 * - 좌표가 유효한(대한민국 범위) 경우에만 URL 을 만들고, 아니면 null → 버튼 숨김
 ───────────────────────────────────────────────────────────── */

export const NAVER_MAP_CCTV_BASE = 'https://map.naver.com/p';
export const NAVER_MAP_CCTV_ZOOM = 16;
export const NAVER_MAP_CCTV_LAYERS = 'cdh';

/** 위도·경도가 대한민국 범위의 유효한 좌표인가 */
export function isValidMapCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= 33 &&
    lat <= 39 &&
    lon >= 124 &&
    lon <= 132
  );
}

/** 네이버 지도 CCTV 레이어를 해당 좌표 중심으로 연다(좌표가 유효하지 않으면 null) */
export function buildNaverCctvUrl(lat: number, lon: number, opts: { zoom?: number } = {}): string | null {
  if (!isValidMapCoord(lat, lon)) return null;
  const zoom = opts.zoom ?? NAVER_MAP_CCTV_ZOOM;
  return `${NAVER_MAP_CCTV_BASE}?c=${lon.toFixed(6)},${lat.toFixed(6)},${zoom},0,0,0,${NAVER_MAP_CCTV_LAYERS}`;
}

/** 노선의 모든 정류장(상·하행)을 감싸는 좌표 범위 */
export interface NaverRouteBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
}

export function getNaverRouteBounds(route: RouteName | string): NaverRouteBounds | null {
  const label = normalizeRouteLabel(route);
  const data = (ROUTES as Record<string, RouteData | undefined>)[label];
  if (!data) return null;
  const stops = [...data.upStops, ...data.downStops].filter(
    (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng),
  );
  if (stops.length === 0) return null;
  const lats = stops.map((s) => s.lat);
  const lngs = stops.map((s) => s.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    minLat,
    maxLat,
    minLng,
    maxLng,
    centerLat: (minLat + maxLat) / 2,
    centerLng: (minLng + maxLng) / 2,
  };
}

/**
 * PC 네이버 지도(map.naver.com/p?c=…)에서 노선 전체가 한 화면에 들어오는 정수 줌 레벨(7~16).
 * - 줌 z 에서 1px = 156543.03·cos(위도)/2^z m (256px 타일 기준)
 * - 왼쪽 검색 패널(넓은 화면에서 약 360px)을 뺀 지도 영역과 가장자리 여백(0.82·0.78 배율)을 고려한다.
 */
export function naverRouteMapZoom(
  bounds: NaverRouteBounds,
  opts: { viewportWidth?: number; viewportHeight?: number } = {},
): number {
  const vw = opts.viewportWidth ?? (typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1440);
  const vh = opts.viewportHeight ?? (typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 900);
  const panel = vw >= 900 ? 360 : 0;
  const usableW = Math.max(240, (vw - panel) * 0.82);
  const usableH = Math.max(240, vh * 0.78);
  const cosLat = Math.cos((bounds.centerLat * Math.PI) / 180);
  const widthM = (bounds.maxLng - bounds.minLng) * 111320 * cosLat * 1.08;
  const heightM = (bounds.maxLat - bounds.minLat) * 110574 * 1.08;
  const minMppNeeded = Math.max(widthM / usableW, heightM / usableH);
  for (let z = 16; z >= 7; z--) {
    const mpp = (156543.03 * cosLat) / Math.pow(2, z);
    if (mpp >= minMppNeeded) return z;
  }
  return 7;
}

/**
 * 노선 전체가 한 화면에 보이는 네이버 지도 CCTV 링크.
 * - PC: `https://map.naver.com/p?c={centerLng},{centerLat},{zoom},0,0,0,cdh`
 *   → 노선 전체가 들어오는 줌 + CCTV 레이어(c) ON
 * - 모바일: `https://m.map.naver.com/bus/lane?busID={id}#mapExtend`
 *   → 모바일 네이버 지도에서 지도를 펼쳐 전체 노선을 한 번에 표시
 * - 노선 데이터가 없으면 null
 */
export function buildNaverRouteCctvUrl(
  route: RouteName | string,
  opts: { mobile?: boolean; android?: boolean; viewportWidth?: number; viewportHeight?: number } = {},
): string | null {
  const label = normalizeRouteLabel(route);
  const data = (ROUTES as Record<string, RouteData | undefined>)[label];
  if (!data) return null;
  const mobile = opts.mobile ?? isMobileMapUserAgent();
  if (mobile) {
    if (!data.naverBusId) return null;
    const id = encodeURIComponent(data.naverBusId);
    const webUrl = `${NAVER_MAP_MOBILE_ROUTE_BASE}?busID=${id}${NAVER_MAP_MOBILE_ROUTE_MAP_HASH}`;
    const android = opts.android ?? isAndroidMapUserAgent();
    // 안드로이드도 노선표 버튼과 똑같이 네이버지도 앱으로 바로 연다(앱 없으면 지도 펼침 모바일 웹 폴백)
    return android ? buildNaverBusAppIntent(data.naverBusId, webUrl) : webUrl;
  }
  const bounds = getNaverRouteBounds(label);
  if (!bounds) return null;
  const zoom = naverRouteMapZoom(bounds, opts);
  return `${NAVER_MAP_CCTV_BASE}?c=${bounds.centerLng.toFixed(6)},${bounds.centerLat.toFixed(6)},${zoom},0,0,0,${NAVER_MAP_CCTV_LAYERS}`;
}
