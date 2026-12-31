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
 * - naverBusId 가 없으면 검색 URL 로 대체
 * - 정류장 클릭: https://map.naver.com/p/search/{정류장명}
 ───────────────────────────────────────────────────────────── */

export const NAVER_MAP_PC_ROUTE_BASE = 'https://map.naver.com/p/bus/bus-route/-/bus-route';
export const NAVER_MAP_MOBILE_ROUTE_BASE = 'https://m.map.naver.com/bus/lane';

export function normalizeRouteLabel(route: RouteName | string): string {
  return route.endsWith('번') ? route : `${route}번`;
}

/** 모바일 기기(안드로이드·아이폰·태블릿 등) 브라우저인가 */
export function isMobileMapUserAgent(ua?: string | null): boolean {
  const value = String(ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  return /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(value);
}

/**
 * 네이버 지도에서 해당 노선의 실시간 버스 노선도 페이지를 바로 연다.
 * - 모바일 기기에서는 `m.map.naver.com/bus/lane?busID=…` (노선도가 바로 열림)
 * - PC 에서는 `map.naver.com/p/bus/bus-route/-/bus-route/…`
 * - `opts.mobile` 로 기기 판별을 덮어쓸 수 있다(테스트용).
 */
export function buildNaverRouteUrl(route: RouteName | string, opts: { mobile?: boolean } = {}): string {
  const label = normalizeRouteLabel(route);
  const data = (ROUTES as Record<string, RouteData | undefined>)[label];
  if (data?.naverBusId) {
    const id = encodeURIComponent(data.naverBusId);
    const mobile = opts.mobile ?? isMobileMapUserAgent();
    return mobile ? `${NAVER_MAP_MOBILE_ROUTE_BASE}?busID=${id}` : `${NAVER_MAP_PC_ROUTE_BASE}/${id}`;
  }
  return `https://map.naver.com/p/search/${encodeURIComponent(`${label}버스`)}`;
}

/** 정류장 기준 네이버 지도 위치/길찾기 검색을 연다 */
export function buildNaverStopUrl(stop: { name: string }): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(stop.name)}`;
}

/* ─────────────────────────────────────────────────────────────
 * 네이버 지도 CCTV 레이어 바로가기
 * - 2027-01-01 브라우저에서 실제 열어 확인한 형식:
 *   https://map.naver.com/p?c={경도},{위도},{줌},0,0,0,cdh
 *   · 좌표는 경도·위도(소수점 WGS84) 순서, 줌 16에서 카메라 아이콘이 보임
 *   · 마지막 레이어 플래그의 `c` 가 CCTV 레이어 ON (cdh 에서 교통정보·CCTV 표시,
 *     하단에 서울시설공단·국토교통부·경기도교통정보센터 출처가 뜸). `dh` 만 넣으면 CCTV OFF.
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
export function buildNaverCctvUrl(lat: number, lon: number): string | null {
  if (!isValidMapCoord(lat, lon)) return null;
  return `${NAVER_MAP_CCTV_BASE}?c=${lon.toFixed(6)},${lat.toFixed(6)},${NAVER_MAP_CCTV_ZOOM},0,0,0,${NAVER_MAP_CCTV_LAYERS}`;
}
