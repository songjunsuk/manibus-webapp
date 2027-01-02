import type { DispatchDay, MaintenanceRequest, RouteName, RouteStop } from '../types';
import { ROUTE_DISPLAY_ORDER } from '../types';
import { ROUTES } from '../data/routes';
import { collectRouteTrips, type RouteTrip } from './activeBuses';
import { haversineMeters } from './geo';
import { normalizeCar, normalizeRoute } from './directSwap';
import { pad2 } from './date';

/**
 * 관리자 '민원 조회' (무정차 민원 정류장·시각 → 유력 기사·차량 찾기) 순수 로직 (sw v56)
 *
 * - 배차표(snapshot.dispatch.dates)의 회차 출발·도착 시각(collectRouteTrips)과
 *   정류장 누적 직선거리 비율(activeBuses 의 legFrac 보간과 같은 기준)을 그대로 써서
 *   각 회차가 선택한 정류장을 지날 '예상 통과 시각'을 계산한다.
 * - 민원 시각과의 차이 diffMin = 예상 통과 시각 - 민원 시각 (음수 = 민원 시각보다 먼저 지나감).
 * - |diffMin| 오름차순 정렬, 기본 ±30분 이내 후보 → 없으면 ±60분 → 없으면 가장 가까운 후보 몇 건.
 * - 그 날짜의 대차(snapshot.maintenance)가 걸린 차량이면 원차/대차를 함께 돌려준다.
 * - React·브라우저 API 없이 동작하도록 두어 scripts/test-complaint-lookup.mjs 에서 그대로 검증한다.
 */

export type ComplaintDirection = 'up' | 'down';
export type ComplaintRouteFilter = '전체' | '1000' | '1400' | '1500' | '9500';
export type ComplaintLookupMode = 'within30' | 'within60' | 'nearest' | 'empty';

/** 정류장 검색 결과 한 건 (노선·방향별로 구분) */
export interface ComplaintStopOption {
  route: RouteName;
  routeNumber: string;
  direction: ComplaintDirection;
  directionLabel: '상행' | '하행';
  /** ROUTES[route].upStops/downStops 안의 노드 인덱스 */
  stopIndex: number;
  stopId: string;
  name: string;
  seq: number;
  /** 화면 칩 표시용: "1000번 상행 · 홍대입구역" */
  label: string;
}

/** 그 날짜 대차 정보 (원차 → 대차) */
export interface ComplaintReplacement {
  origCar: string;
  replaceCar: string;
  direct: boolean;
  /** 배차표 차량이 원차인지 대차 차량인지 */
  appliedAs: 'orig' | 'replace';
}

/** 민원 시각 기준 후보 회차 한 건 */
export interface ComplaintCandidate {
  route: string;
  routeNumber: string;
  car: string;
  driver: string;
  shift: string;
  seq: string;
  tripLabel: string;
  direction: ComplaintDirection;
  directionLabel: '상행' | '하행';
  /** 방향 구간 출발 시각(분): 상행 = 부평 출발, 하행 = 양재 출발 */
  departMin: number;
  /** 방향 구간 종점 도착 시각(분) */
  arriveMin: number;
  departLabel: string;
  arriveLabel: string;
  /** 해당 정류장 예상 통과 시각(분, 24시 넘김은 24:30 처럼 표시) */
  estMin: number;
  estLabel: string;
  /** estMin - 민원 시각(자정 넘김 보정 후). 음수 = 민원 시각보다 먼저 통과 */
  diffMin: number;
  /** 대차 적용 차량이면 원차/대차 정보 */
  swap?: ComplaintReplacement;
}

export interface ComplaintLookupResult {
  candidates: ComplaintCandidate[];
  /** 창(window)과 무관한 전체 후보(가까운 순) */
  all: ComplaintCandidate[];
  mode: ComplaintLookupMode;
  /** 적용된 범위(분): 30 · 60 · 가장 가까운 후보의 |diffMin| · 0 */
  windowMin: number;
}

export interface ComplaintLookupInput {
  day: DispatchDay | undefined;
  route: string;
  direction: ComplaintDirection;
  stopIndex: number;
  /** 민원 시각 (자정 기준 분 0~1439) */
  targetMinutes: number;
  maintenance?: MaintenanceRequest[] | null;
  dateKey?: string;
  /** 1차 범위(기본 30분) */
  windowMin?: number;
  /** 2차 범위(기본 60분) */
  widenMin?: number;
  /** 가장 가까운 후보만 보여 줄 때 최대 건수(기본 3) */
  nearestLimit?: number;
}

const DEFAULT_WINDOW_MIN = 30;
const DEFAULT_WIDEN_MIN = 60;
const DEFAULT_NEAREST_LIMIT = 3;

/** 노선 문자열에서 숫자만 뽑는다: '9500번' → '9500' */
export function complaintRouteNumber(route: string | undefined | null): string {
  return String(route ?? '').replace(/[^0-9]/g, '');
}

export function directionLabelOf(direction: ComplaintDirection): '상행' | '하행' {
  return direction === 'up' ? '상행' : '하행';
}

/** 분(24:30 = 1470 포함)을 'HH:MM' 표시용 문자열로 (자정 넘김은 24:30 처럼 그대로 표시) */
export function formatScheduleMinute(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/** 민원 시각(0~1439)을 예상 통과 시각(당일 0~자정 넘김)에 맞춰 보정 — 자정 넘는 야간 회차 대응 */
export function alignTargetToEstimate(estMin: number, targetMinutes: number): number {
  const t0 = targetMinutes;
  const t1 = targetMinutes + 1440;
  return Math.abs(estMin - t0) <= Math.abs(estMin - t1) ? t0 : t1;
}

/** 정류장 노드 인덱스의 누적 직선거리 비율(0~1) — activeBuses 의 legFrac 과 같은 기준 */
export function stopDistanceRatio(stops: RouteStop[], stopIndex: number): number | null {
  if (!stops || stops.length < 2) return null;
  if (!Number.isInteger(stopIndex) || stopIndex < 0 || stopIndex >= stops.length) return null;
  const cum: number[] = [0];
  for (let i = 1; i < stops.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(stops[i - 1], stops[i]));
  }
  const total = cum[cum.length - 1];
  if (!(total > 0)) return null;
  return Math.max(0, Math.min(1, cum[stopIndex] / total));
}

/**
 * 정류장 검색: 노선 필터('전체' | '1000' | '1400' | '1500' | '9500')와 부분 일치어로
 * 실제 정차 정류장(stops: true)을 노선 순서(1000→1400→1500→9500)·방향별로 찾는다.
 */
export function searchComplaintStops(
  routeFilter: ComplaintRouteFilter | string,
  query: string,
  limit = 40,
): ComplaintStopOption[] {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return [];
  const filterRaw = String(routeFilter ?? '전체').trim();
  const filterDigits = filterRaw === '전체' ? '' : complaintRouteNumber(filterRaw);
  const q = trimmed.toLowerCase();
  const qCompact = q.replace(/\s+/g, '');
  const out: ComplaintStopOption[] = [];
  for (const routeName of ROUTE_DISPLAY_ORDER) {
    const route = ROUTES[routeName];
    if (!route) continue;
    if (filterDigits && route.routeNumber !== filterDigits) continue;
    for (const direction of ['up', 'down'] as const) {
      const stops = direction === 'up' ? route.upStops : route.downStops;
      const dirLabel = directionLabelOf(direction);
      stops.forEach((stop, stopIndex) => {
        if (!stop.stops) return;
        const hay = `${stop.name} ${stop.naverName ?? ''}`.toLowerCase();
        const hayCompact = hay.replace(/\s+/g, '');
        if (!hay.includes(q) && !hayCompact.includes(qCompact)) return;
        out.push({
          route: routeName,
          routeNumber: route.routeNumber,
          direction,
          directionLabel: dirLabel,
          stopIndex,
          stopId: stop.id,
          name: stop.name,
          seq: stop.seq,
          label: `${route.routeNumber}번 ${dirLabel} · ${stop.name}`,
        });
      });
    }
  }
  return out.slice(0, Math.max(1, limit));
}

/** 회차 하나가 해당 방향 정류장(누적 거리 비율 ratio)을 지날 예상 시각(분) */
export function estimatePassMinutes(trip: RouteTrip, direction: ComplaintDirection, ratio: number): number | null {
  const segStart = direction === 'up' ? trip.start : trip.downStart;
  const segEnd = direction === 'up' ? trip.upArrive : trip.end;
  if (!(segEnd > segStart)) return null;
  const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return Math.round(segStart + r * (segEnd - segStart));
}

/**
 * 해당 날짜·차량에 걸린 대차(정비 중) 찾기 — directSwap.findActiveReplacement 와 같은 규칙.
 * - 관리자 직접 대차(direct): 지정한 날짜에만 원차·대차 차량 모두 적용
 * - 기사 요청 정비 대차(direct 아님): 완료 전까지 유지
 * - 날짜와 무관하게 배차표 차량이 이미 대차 차량이면 적용
 */
export function findComplaintReplacement(
  maintenance: MaintenanceRequest[] | undefined | null,
  dateKey: string | undefined,
  car: string,
): ComplaintReplacement | null {
  const cur = normalizeCar(car);
  if (!cur) return null;
  const active = (maintenance ?? []).filter(
    (m) => m.status !== '완료' && normalizeCar(m.replace_car) !== '',
  );
  const make = (m: MaintenanceRequest): ComplaintReplacement => {
    const origCar = normalizeCar(m.car);
    const replaceCar = normalizeCar(m.replace_car);
    return {
      origCar,
      replaceCar,
      direct: Boolean(m.direct),
      appliedAs: cur === replaceCar ? 'replace' : 'orig',
    };
  };
  // 1) 그 날짜에 지정된 직접 대차
  for (const m of active) {
    if (!m.direct) continue;
    if (!dateKey || m.date !== dateKey) continue;
    const orig = normalizeCar(m.car);
    const rep = normalizeCar(m.replace_car);
    if (cur === orig || cur === rep) return make(m);
  }
  // 2) 기사 요청 정비 대차(완료 전까지 유지)
  for (const m of active) {
    if (m.direct) continue;
    const orig = normalizeCar(m.car);
    const rep = normalizeCar(m.replace_car);
    if (cur === orig || cur === rep) return make(m);
  }
  // 3) 날짜와 무관하게 배차표 차량이 이미 대차 차량으로 바뀐 직접 대차
  for (const m of active) {
    if (!m.direct) continue;
    if (cur === normalizeCar(m.replace_car)) return make(m);
  }
  return null;
}

/**
 * 민원 시각 기준 후보 회차 목록 계산.
 * - |diffMin| 오름차순으로 정렬
 * - ±windowMin(30) 이내 있으면 그것만, 없으면 ±widenMin(60), 그것도 없으면 가장 가까운 nearestLimit 건
 */
export function lookupComplaintCandidates(input: ComplaintLookupInput): ComplaintLookupResult {
  const empty: ComplaintLookupResult = { candidates: [], all: [], mode: 'empty', windowMin: 0 };
  const { day, direction, stopIndex, targetMinutes } = input;
  if (!day) return empty;
  const routeName = normalizeRoute(input.route) as RouteName;
  const routeData = ROUTES[routeName];
  if (!routeData) return empty;
  const stops = direction === 'up' ? routeData.upStops : routeData.downStops;
  const ratio = stopDistanceRatio(stops, stopIndex);
  if (ratio === null) return empty;
  const trips = collectRouteTrips(day, routeName);
  if (trips.length === 0) return empty;
  const dirLabel = directionLabelOf(direction);
  const all: ComplaintCandidate[] = [];
  trips.forEach((trip) => {
    const estMin = estimatePassMinutes(trip, direction, ratio);
    if (estMin === null) return;
    const target = alignTargetToEstimate(estMin, targetMinutes);
    const diffMin = estMin - target;
    const departMin = direction === 'up' ? trip.start : trip.downStart;
    const arriveMin = direction === 'up' ? trip.upArrive : trip.end;
    const swap = findComplaintReplacement(input.maintenance, input.dateKey, trip.car);
    const candidate: ComplaintCandidate = {
      route: routeName,
      routeNumber: routeData.routeNumber,
      car: trip.car,
      driver: trip.driver,
      shift: trip.shift,
      seq: trip.seq,
      tripLabel: trip.label,
      direction,
      directionLabel: dirLabel,
      departMin,
      arriveMin,
      departLabel: formatScheduleMinute(departMin),
      arriveLabel: formatScheduleMinute(arriveMin),
      estMin,
      estLabel: formatScheduleMinute(estMin),
      diffMin,
    };
    if (swap) candidate.swap = swap;
    all.push(candidate);
  });
  if (all.length === 0) return empty;
  all.sort((a, b) => {
    const d = Math.abs(a.diffMin) - Math.abs(b.diffMin);
    if (d !== 0) return d;
    if (a.diffMin !== b.diffMin) return a.diffMin - b.diffMin;
    return `${a.route}|${a.seq}|${a.tripLabel}|${a.car}`.localeCompare(`${b.route}|${b.seq}|${b.tripLabel}|${b.car}`);
  });
  const windowMin = input.windowMin ?? DEFAULT_WINDOW_MIN;
  const widenMin = input.widenMin ?? DEFAULT_WIDEN_MIN;
  const nearestLimit = input.nearestLimit ?? DEFAULT_NEAREST_LIMIT;
  const within = all.filter((c) => Math.abs(c.diffMin) <= windowMin);
  if (within.length > 0) {
    return { candidates: within, all, mode: 'within30', windowMin };
  }
  const widened = all.filter((c) => Math.abs(c.diffMin) <= widenMin);
  if (widened.length > 0) {
    return { candidates: widened, all, mode: 'within60', windowMin: widenMin };
  }
  const nearest = all.slice(0, Math.max(1, nearestLimit));
  return { candidates: nearest, all, mode: 'nearest', windowMin: Math.abs(nearest[0].diffMin) };
}

/** 민원 시각과의 차이를 화면용 문구로: "12분 전" · "8분 후" · "정각" */
export function complaintDiffText(diffMin: number): string {
  if (diffMin === 0) return '정각';
  return diffMin < 0 ? `${Math.abs(diffMin)}분 전` : `${diffMin}분 후`;
}
