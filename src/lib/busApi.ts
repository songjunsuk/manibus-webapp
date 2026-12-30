import { ROUTES, ROUTE_RESERVES } from '../data/routes';
import type { RouteData, RouteLiveStatus, RouteName } from '../types';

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
  };
}

/** 현재 앱이 쓰는 어댑터. 2단계에서 `createRealBusApi({...})` 로 교체합니다. */
export const busApi: BusApiAdapter = createStaticBusApi();

/* ─────────────────────────────────────────────────────────────
 * 네이버 지도 링크 (단일 기준: 네이버 지도 버스 노선표·지도)
 * - 노선 버튼: https://map.naver.com/p/bus/bus-route/-/bus-route/{naverBusId}
 *   (naverBusId 가 없으면 검색 URL 로 대체)
 * - 정류장 클릭: https://map.naver.com/p/search/{정류장명}
 * ───────────────────────────────────────────────────────────── */

export function normalizeRouteLabel(route: RouteName | string): string {
  return route.endsWith('번') ? route : `${route}번`;
}

/** 네이버 지도에서 해당 노선의 실시간 버스 노선도 페이지를 바로 연다 */
export function buildNaverRouteUrl(route: RouteName | string): string {
  const label = normalizeRouteLabel(route);
  const data = (ROUTES as Record<string, RouteData | undefined>)[label];
  if (data?.naverBusId) {
    return `https://map.naver.com/p/bus/bus-route/-/bus-route/${encodeURIComponent(data.naverBusId)}`;
  }
  return `https://map.naver.com/p/search/${encodeURIComponent(`${label}버스`)}`;
}

/** 정류장 기준 네이버 지도 위치/길찾기 검색을 연다 */
export function buildNaverStopUrl(stop: { name: string }): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(stop.name)}`;
}
