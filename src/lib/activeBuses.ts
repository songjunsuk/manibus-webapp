import type { DispatchDay, RouteStop } from '../types';
import { OFFICIAL_9500_TURNAROUND_MIN } from '../data/official9500';
import { haversineMeters } from './geo';
import { hhmmToMinutes } from './date';

/**
 * 배차표에서 꺼낸 회차 하나 (자정 기준 분, 24:30 = 1470 / 25:40 = 1540).
 * - start: 부평 출발
 * - upArrive: 양재 도착 (원본에 없으면 양재 출발 20분 전으로 추정)
 * - downStart: 양재 출발
 * - end: 부평 도착 (회차 최종 종료 시각)
 */
export interface RouteTrip {
  seq: string;
  car: string;
  driver: string;
  shift: string;
  label: string;
  start: number;
  upArrive: number;
  downStart: number;
  end: number;
  /** 양재 도착이 원본에 없어 추정값인지 */
  upArriveEstimated?: boolean;
}

/** 현재 시각에 운행 중인 차량 한 대와 정류장 위치 추정 */
export interface ActiveBus extends RouteTrip {
  /** 회차 진행률 0~1 */
  progress: number;
  /** 상행(부평→양재) / 하행(양재→부평) */
  direction: 'up' | 'down';
  /** 해당 방향 구간 안에서의 진행률 0~1 */
  legFrac: number;
  /** 실정차(stops: true) 정류장 목록에서의 인덱스 (GPS 내비·실정차 기준) */
  stopIndex: number;
  /** 전체 노드(실정차 + 미정차·경유) 목록에서의 인덱스 — 정류장 목록의 차량 배지 위치 */
  nodeIndex: number;
}

export const BUS_SOURCE_NOTICE = '배차 시간표 기준 운행 위치 추정 · 실시간 BIS 연동 전';

export function formatCarLabel(car: string): string {
  if (!car) return '-';
  return car.endsWith('호') ? car : `${car}호`;
}

function minutesOf(value: string): number {
  return hhmmToMinutes(value);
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
        const start = minutesOf(trip.start);
        const yangjaeDepart = minutesOf(trip.end);
        const downStartAbs = yangjaeDepart <= start ? yangjaeDepart + 1440 : yangjaeDepart;

        if (trip.returnArrive) {
          // 9500번 공식 평일 시간표: 부평 출발 → 양재 도착 → 양재 출발 → 부평 도착
          let end = minutesOf(trip.returnArrive);
          if (end <= start) end += 1440;
          let upArrive: number;
          let upArriveEstimated = false;
          if (trip.upArrive) {
            upArrive = minutesOf(trip.upArrive);
            if (upArrive <= start) upArrive += 1440;
          } else {
            // 원본에 양재 도착이 '-' 이면: 양재 출발 20분 전(원본 턴어라운드 20분)을 도착으로 추정
            upArrive = downStartAbs - OFFICIAL_9500_TURNAROUND_MIN;
            if (upArrive <= start) upArrive = start + Math.max(5, Math.round((downStartAbs - start) / 2));
            upArriveEstimated = true;
          }
          if (upArrive > downStartAbs) upArrive = downStartAbs;
          if (end <= downStartAbs) end = downStartAbs + 1;
          out.push({
            seq: row.seq,
            car: formatCarLabel(row.car),
            driver: row.driver,
            shift,
            label: trip.label,
            start,
            upArrive,
            downStart: downStartAbs,
            end,
            upArriveEstimated,
          });
          return;
        }

        // 공식 시간표가 없는 회차(타 노선·주말 등): 기존처럼 회차 시간의 앞 절반을 상행, 뒤 절반을 하행으로 추정
        const end = downStartAbs;
        const mid = start + Math.round((end - start) / 2);
        out.push({
          seq: row.seq,
          car: formatCarLabel(row.car),
          driver: row.driver,
          shift,
          label: trip.label,
          start,
          upArrive: mid,
          downStart: mid,
          end,
          upArriveEstimated: true,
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
 * 방향 구간 진행률(0~1)을 주어진 노드 목록의 인덱스로 매핑한다.
 * 노드 사이 누적 직선거리 기준으로 가장 가까운 노드에 배치한다.
 */
function indexForLegFrac(list: RouteStop[], frac: number): number {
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
 * 방향 구간 진행률(0~1)을 실정차 정류장 인덱스로 매핑한다.
 * 정류장 사이 누적 직선거리 기준으로 가장 가까운 정류장에 배치한다.
 */
export function stopIndexForLegFrac(stops: RouteStop[], frac: number): number {
  return indexForLegFrac(actualStops(stops), frac);
}

/**
 * 방향 구간 진행률(0~1)을 전체 노드(실정차 + 미정차·경유) 인덱스로 매핑한다.
 * 미정차 구간에서도 차량이 어느 칸에 있는지 보여 주기 위한 위치다.
 */
export function nodeIndexForLegFrac(stops: RouteStop[], frac: number): number {
  return indexForLegFrac(stops, frac);
}

/**
 * 현재 시각에 운행 중인 차량을 모두 골라 정류장 위치를 추정한다.
 * - 당일 배차표 회차: start <= 현재분 < end (부평 출발 ~ 부평 도착)
 * - 전날 배차표의 24:xx~25:xx 회차(자정 이후 운행): 현재분 + 1440 이 start~end 안이면 포함
 * - 부평 출발 ~ 양재 도착: 상행 / 양재 도착 ~ 양재 출발: 양재 정류소 대기(하행 시작점)
 *   양재 출발 ~ 부평 도착: 하행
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
    const progress = (effectiveNow - trip.start) / Math.max(1, trip.end - trip.start);
    const upSpan = Math.max(1, trip.upArrive - trip.start);
    const downSpan = Math.max(1, trip.end - trip.downStart);
    let direction: 'up' | 'down';
    let legFrac: number;
    if (effectiveNow < trip.upArrive) {
      direction = 'up';
      legFrac = (effectiveNow - trip.start) / upSpan;
    } else if (effectiveNow < trip.downStart) {
      // 양재 도착 후 출발 전 (턴어라운드): 양재 정류소에 있는 것으로 본다.
      direction = 'down';
      legFrac = 0;
    } else {
      direction = 'down';
      legFrac = (effectiveNow - trip.downStart) / downSpan;
    }
    legFrac = Math.max(0, Math.min(1, legFrac));
    const stops = direction === 'up' ? upStops : downStops;
    out.push({
      ...trip,
      progress,
      direction,
      legFrac,
      stopIndex: stopIndexForLegFrac(stops, legFrac),
      nodeIndex: nodeIndexForLegFrac(stops, legFrac),
    });
  };
  todayTrips.forEach((trip) => evaluate(trip, nowMinutes));
  prevDayTrips.forEach((trip) => evaluate(trip, nowMinutes + 1440));
  out.sort((a, b) => b.progress - a.progress);
  return out;
}
