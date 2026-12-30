import type { DispatchDay, RouteStop } from '../types';
import { haversineMeters } from './geo';
import { hhmmToMinutes } from './date';

/** 배차표에서 꺼낸 회차 하나 (출발~종료 시각을 자정 기준 분, 24:30 = 1470으로 보관) */
export interface RouteTrip {
  seq: string;
  car: string;
  driver: string;
  shift: string;
  label: string;
  start: number;
  end: number;
}

/** 현재 시각에 운행 중인 차량 한 대와 정류장 위치 추정 */
export interface ActiveBus extends RouteTrip {
  /** 회차 진행률 0~1 */
  progress: number;
  /** 0~50%는 상행, 50~100%는 하행 */
  direction: 'up' | 'down';
  /** 해당 방향 구간 안에서의 진행률 0~1 */
  legFrac: number;
  /** 실정차(stops: true) 정류장 목록에서의 인덱스 */
  stopIndex: number;
}

export const BUS_SOURCE_NOTICE = '배차 시간표 기준 운행 위치 추정 · 실시간 BIS 연동 전';

export function formatCarLabel(car: string): string {
  if (!car) return '-';
  return car.endsWith('호') ? car : `${car}호`;
}

/** 하루 배차표에서 특정 노선의 모든 회차(출발~종료 시각)를 모은다. */
export function collectRouteTrips(day: DispatchDay | undefined, route: string): RouteTrip[] {
  const rd = day?.routes?.[route];
  if (!rd) return [];
  const out: RouteTrip[] = [];
  (['오전', '오후'] as const).forEach((shift) => {
    const detail = rd.shifts[shift];
    if (!detail) return;
    detail.rows.forEach((row) => {
      row.trips.forEach((trip) => {
        if (!trip.start || !trip.end) return;
        const start = hhmmToMinutes(trip.start);
        let end = hhmmToMinutes(trip.end);
        if (end <= start) end += 1440;
        out.push({
          seq: row.seq,
          car: formatCarLabel(row.car),
          driver: row.driver,
          shift,
          label: trip.label,
          start,
          end,
        });
      });
    });
  });
  return out;
}

function actualStops(stops: RouteStop[]): RouteStop[] {
  return stops.filter((stop) => stop.stops);
}

/**
 * 방향 구간 진행률(0~1)을 실정차 정류장 인덱스로 매핑한다.
 * 정류장 사이 누적 직선거리 기준으로 가장 가까운 정류장에 배치한다.
 */
export function stopIndexForLegFrac(stops: RouteStop[], frac: number): number {
  const list = actualStops(stops);
  if (list.length === 0) return 0;
  if (list.length === 1) return 0;
  const clamped = Math.max(0, Math.min(1, frac));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return list.length - 1;
  const cumulative: number[] = [0];
  for (let i = 1; i < list.length; i += 1) {
    cumulative.push(cumulative[i - 1] + haversineMeters(list[i - 1], list[i]));
  }
  const total = cumulative[cumulative.length - 1];
  if (total <= 0) return Math.round(clamped * (list.length - 1));
  const target = clamped * total;
  let best = 0;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 0; i < cumulative.length; i += 1) {
    const diff = Math.abs(cumulative[i] - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

/**
 * 현재 시각에 운행 중인 차량을 모두 골라 정류장 위치를 추정한다.
 * - 당일 배차표 회차: start <= 현재분 < end
 * - 전날 배차표의 24:xx 회차(자정 이후 운행): 현재분 + 1440 이 start~end 안이면 포함
 * - 진행률 0~50%는 상행, 50~100%는 하행으로 보고 각 방향 정류장 목록에 매핑
 */
export function collectActiveBuses(
  todayTrips: RouteTrip[],
  nowMinutes: number,
  upStops: RouteStop[],
  downStops: RouteStop[],
  prevDayTrips: RouteTrip[] = [],
): ActiveBus[] {
  const out: ActiveBus[] = [];
  const evaluate = (trip: RouteTrip, effectiveNow: number) => {
    if (effectiveNow < trip.start || effectiveNow >= trip.end) return;
    const progress = (effectiveNow - trip.start) / (trip.end - trip.start);
    const direction: 'up' | 'down' = progress < 0.5 ? 'up' : 'down';
    const legFrac = direction === 'up' ? progress * 2 : (progress - 0.5) * 2;
    const stops = direction === 'up' ? upStops : downStops;
    out.push({
      ...trip,
      progress,
      direction,
      legFrac,
      stopIndex: stopIndexForLegFrac(stops, legFrac),
    });
  };
  todayTrips.forEach((trip) => evaluate(trip, nowMinutes));
  prevDayTrips.forEach((trip) => evaluate(trip, nowMinutes + 1440));
  out.sort((a, b) => b.progress - a.progress);
  return out;
}

/** 회차들의 가장 이른 출발 ~ 가장 늦은 종료 시각 */
export function tripMinuteRange(trips: RouteTrip[]): { min: number; max: number } | null {
  if (trips.length === 0) return null;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  trips.forEach((trip) => {
    if (trip.start < min) min = trip.start;
    if (trip.end > max) max = trip.end;
  });
  return { min, max };
}

/** 시간표 미리보기: 분을 step만큼 진행시키고 마지막 종료 시각을 넘으면 처음으로 되돌린다 */
export function advancePreviewMinute(
  minute: number,
  trips: RouteTrip[],
  step = 4,
): number {
  const range = tripMinuteRange(trips);
  if (!range) return minute;
  const next = minute + step;
  return next > range.max ? range.min : next;
}
