import { ROUTE_LIVE_BASE } from '../data/routes';
import type { RouteLiveStatus, RouteName } from '../types';

/**
 * 노선·앞뒤차·내비 데이터 어댑터.
 *
 * 1단계(현재): `createMockBusApi()` — 예시(모의) 데이터로 화면·내비 동작.
 * 2단계(예정): `createRealBusApi({ bisServiceKey, kakaoRestKey, tmapAppKey })` —
 *   - 공공데이터포털 TAGO 버스위치정보(BIS): 노선별 실시간 버스 위치·도착 정보
 *   - 카카오모빌리티 / 티맵 API: 정밀 노선 형상·구간별 교통 소요시간
 *   - 네이버 지도: 공식 버스 노선 API 는 없으므로 "노선표·지도 열기" 딥링크 용도로만 사용
 * 키가 없거나 실패하면 자동으로 예시 데이터로 대체합니다.
 */
export interface BusApiAdapter {
  readonly name: string;
  getRouteStatus(route: RouteName): Promise<RouteLiveStatus>;
}

export function createMockBusApi(): BusApiAdapter {
  let tick = 0;
  return {
    name: 'mock',
    async getRouteStatus(route: RouteName): Promise<RouteLiveStatus> {
      const base = ROUTE_LIVE_BASE[route];
      const frontGapMin = Math.max(2, base.frontGap + (tick % 3) - 1);
      const backGapMin = Math.max(3, base.backGap + ((tick + 1) % 3) - 1);
      tick += 1;
      return {
        route,
        updatedAt: new Date().toISOString(),
        frontGapMin,
        backGapMin,
        myCarLabel: base.myCarLabel,
        congestion: base.congestion,
        stops: base.stops.map((stop) => ({ ...stop })),
        source: 'mock',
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
  const fallback = createMockBusApi();
  return {
    name: 'bis',
    async getRouteStatus(route: RouteName): Promise<RouteLiveStatus> {
      if (!config.bisServiceKey) {
        return fallback.getRouteStatus(route);
      }
      try {
        // TODO(2단계): BIS 실시간 버스위치 + 지도 API 교통 정보로 stops / 앞뒤차 간격을 채웁니다.
        // 예) https://apis.data.go.kr/1613000/BusLcInfoInqireService/getRouteAcctoBusLcInfo
        //     ?serviceKey=...&cityCode=...&routeId=...&_type=json
        throw new Error('2단계 BIS 실연동 전');
      } catch (error) {
        console.warn('[busApi] 실시간 버스 API 호출 실패 — 예시 데이터로 대체합니다.', error);
        return fallback.getRouteStatus(route);
      }
    },
  };
}

/** 현재 앱이 쓰는 어댑터. 2단계에서 `createRealBusApi({...})` 로 교체합니다. */
export const busApi: BusApiAdapter = createMockBusApi();

/* ─────────────────────────────────────────────────────────────
 * 네이버 지도 링크 (단일 기준: 네이버 지도 버스 노선표·지도)
 * - 노선 버튼: https://map.naver.com/p/search/9500번버스
 * - 정류장 클릭: https://map.naver.com/p/search/{정류장명}
 * ───────────────────────────────────────────────────────────── */

export function normalizeRouteLabel(route: RouteName | string): string {
  return route.endsWith('번') ? route : `${route}번`;
}

/** 네이버 지도에서 해당 노선의 버스 노선표·지도를 바로 연다 */
export function buildNaverRouteUrl(route: RouteName | string): string {
  const label = normalizeRouteLabel(route);
  return `https://map.naver.com/p/search/${encodeURIComponent(`${label}버스`)}`;
}

/** 정류장 기준 네이버 지도 위치/길찾기 검색을 연다 */
export function buildNaverStopUrl(stop: { name: string }): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(stop.name)}`;
}
