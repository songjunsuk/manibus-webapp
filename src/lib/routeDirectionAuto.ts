/**
 * 9500번 양재꽃시장 회차 완료 → 정류장 안내 방향 자동 전환(상행 → 하행) 규칙.
 *
 * - 회차 완료 이벤트(양재 회차지 350m 진입·통과 또는 시간 기준 복귀 구간)가 새로 생기면
 *   방향을 자동으로 하행으로 바꾼다.
 * - 사용자가 직접 상행/하행 버튼을 누른 수동 선택(manualEvent)은 같은 회차 이벤트에서는 존중한다.
 *   새 회차 이벤트가 생기면 다시 자동 전환할 수 있다.
 * - 회차 전(이벤트 없음)이고 현재 방향이 자동 전환으로 하행이 된 상태라면 기본 상행으로 되돌린다.
 *   (사용자가 직접 고른 방향이면 그대로 둔다.)
 */

import { haversineMeters } from './geo';
import { snapToPolyline } from './turnGuidance';
import type { GeoPoint } from '../types';


export type Direction = 'up' | 'down';

export interface DirectionAutoState {
  direction: Direction;
  /** 현재 방향이 자동 전환에 의한 것인지('auto') 사용자가 직접 고른 것인지('manual') */
  mode: 'auto' | 'manual';
  /** 마지막으로 자동 전환한 회차 이벤트 키 */
  autoEvent: string | null;
  /** 사용자가 직접 방향을 고른 시점의 회차 이벤트 키 */
  manualEvent: string | null;
}

export const INITIAL_DIRECTION_AUTO_STATE: DirectionAutoState = {
  direction: 'up',
  mode: 'auto',
  autoEvent: null,
  manualEvent: null,
};

export const MANUAL_BEFORE_EVENT = '__manual-before-event__';

export interface DirectionAutoDecision {
  /** 바꿀 방향 (null 이면 그대로) */
  nextDirection: Direction | null;
  state: DirectionAutoState;
  /** GPS 내비를 쓰고 있었다면 새 방향으로 이어서 다시 시작해야 하는지 */
  restartGps: boolean;
  /** 자동 전환으로 하행이 되었는지 (안내 토스트용) */
  autoSwitchedToDown: boolean;
}

export function decideTurnaroundAutoDirection(input: {
  state: DirectionAutoState;
  eventKey: string | null;
  isTurnaroundRoute: boolean;
  isNavigating: boolean;
}): DirectionAutoDecision {
  const { state, eventKey, isTurnaroundRoute, isNavigating } = input;
  const unchanged: DirectionAutoDecision = {
    nextDirection: null,
    state: { ...state },
    restartGps: false,
    autoSwitchedToDown: false,
  };
  if (!isTurnaroundRoute) return unchanged;

  if (eventKey) {
    // 이미 자동 전환한 이벤트이거나 사용자가 직접 방향을 고른 이벤트면 건드리지 않는다.
    if (eventKey === state.manualEvent || eventKey === state.autoEvent) return unchanged;
    const marked: DirectionAutoState = { ...state, autoEvent: eventKey, mode: 'auto' };
    if (state.direction !== 'down') {
      return {
        nextDirection: 'down',
        state: { ...marked, direction: 'down' },
        restartGps: isNavigating,
        autoSwitchedToDown: true,
      };
    }
    // 이미 하행이면 방향은 그대로 두고 이벤트만 기록한다.
    // (사용자가 직접 골라 둔 하행이었다면 그 수동 표시를 유지한다.)
    return {
      nextDirection: null,
      state: { ...state, autoEvent: eventKey },
      restartGps: false,
      autoSwitchedToDown: false,
    };
  }

  // 회차 전: 자동으로 하행이 된 상태라면 기본 상행으로 복귀 (수동 선택은 유지)
  if (state.direction === 'down' && state.mode === 'auto') {
    return {
      nextDirection: 'up',
      state: { ...state, direction: 'up', mode: 'auto' },
      restartGps: isNavigating,
      autoSwitchedToDown: false,
    };
  }
  return unchanged;
}

/** 사용자가 상행/하행 버튼을 직접 눌렀을 때의 다음 상태 */
export function manualDirectionState(
  state: DirectionAutoState,
  next: Direction,
  eventKey: string | null,
): DirectionAutoState {
  return {
    direction: next,
    mode: 'manual',
    autoEvent: state.autoEvent,
    manualEvent: eventKey ?? MANUAL_BEFORE_EVENT,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 부평역 기점 복귀 → 상행 자동 전환 · 실제 주행 방향(폴리라인 진행) 보정
 * ───────────────────────────────────────────────────────────── */

/** 부평역 기점(9500번 상행 첫 정류장 40209) 좌표 — 실패 시 상행 자동 전환 기준점 */
export const BUPYEONG_ORIGIN: GeoPoint = { lat: 37.491183, lng: 126.725309 };
/** 부평역 기점 감지 반경 (m) */
export const BUPYEONG_RADIUS_M = 350;

/** GPS 위치가 부평역 기점 반경 안인지 */
export function isAtBupyeongOrigin(
  point: GeoPoint | null | undefined,
  radiusM: number = BUPYEONG_RADIUS_M,
): boolean {
  if (!point) return false;
  return haversineMeters(point, BUPYEONG_ORIGIN) <= radiusM;
}

export interface BupyeongAutoDecision {
  /** 'up' 이면 상행으로 자동 전환 */
  switchTo: 'up' | null;
  /** 다음 틱 판정을 위한 반경 안 상태 */
  inside: boolean;
}

/**
 * 부평역 기점 반경 350m 안으로 새로 들어오는 순간(밖→안) 하행 안내 중이면 상행으로 자동 전환.
 * - 반경 안에 머무는 동안에는 반복 전환하지 않는다(진입 이벤트 1회).
 * - 9500번 · GPS 내비 중일 때만 판정한다.
 */
export function decideBupyeongAutoUp(input: {
  route: string;
  direction: Direction;
  isNavigating: boolean;
  atBupyeong: boolean;
  wasInside: boolean;
}): BupyeongAutoDecision {
  const { route, direction, isNavigating, atBupyeong, wasInside } = input;
  if (route !== '9500번' || !isNavigating) return { switchTo: null, inside: false };
  const entered = atBupyeong && !wasInside;
  if (entered && direction === 'down') return { switchTo: 'up', inside: true };
  return { switchTo: null, inside: atBupyeong };
}

/** 실제 주행 방향 판정 상태 (GPS 이동 벡터 vs 상·하행 폴리라인 진행 방향) */
export interface TravelDirectionState {
  /** 현재 쌓이고 있는 주행 방향 증거 */
  candidate: Direction | null;
  /** 같은 증거가 이어진 GPS 관측 횟수 */
  count: number;
  /** 증거가 시작된 시각(ms) */
  sinceMs: number | null;
  /** 같은 증거로 이동한 누적 거리(m) */
  movedM: number;
}

export const INITIAL_TRAVEL_DIRECTION_STATE: TravelDirectionState = {
  candidate: null,
  count: 0,
  sinceMs: null,
  movedM: 0,
};

/** 방향 판정에 쓰는 최소 GPS 이동 거리(m) — 정지·미세 노이즈 무시 */
export const TRAVEL_MIN_STEP_M = 8;
/** 반대 방향 전환에 필요한 연속 관측 횟수 · 시간(ms) · 누적 이동 거리(m) — 회전 직전 튐 방지 히스테리시스 */
export const TRAVEL_SWITCH_MIN_COUNT = 4;
export const TRAVEL_SWITCH_MIN_MS = 10000;
export const TRAVEL_SWITCH_MIN_MOVE_M = 150;
/** 폴리라인 스냅 허용 거리(m) — 도로에서 이보다 멀면 그 폴리라인은 판정에 쓰지 않는다 */
export const TRAVEL_SNAP_MAX_OFFSET_M = 120;

function travelSnapDelta(
  polyline: number[][] | null | undefined,
  prev: GeoPoint,
  curr: GeoPoint,
): number | null {
  if (!polyline || polyline.length < 2) return null;
  const a = snapToPolyline(polyline, prev);
  const b = snapToPolyline(polyline, curr);
  if (!a || !b) return null;
  if (a.offsetM > TRAVEL_SNAP_MAX_OFFSET_M || b.offsetM > TRAVEL_SNAP_MAX_OFFSET_M) return null;
  return b.distanceM - a.distanceM;
}

export interface TravelDirectionInference {
  /** 실제 주행 방향 추정 — 'up' | 'down' | null(정지·판정 불가) */
  direction: Direction | null;
  /** 직전 관측에서 이동한 거리(m) */
  movedM: number;
}

/**
 * 직전·현재 GPS 위치 사이의 이동을 상행·하행 폴리라인 진행 방향과 대조해 실제 주행 방향을 추정한다.
 * - 상행 폴리라인 진행 거리가 늘면 상행, 줄면 하행.
 * - 하행 폴리라인 진행 거리가 늘면 하행, 줄면 상행.
 * - 두 폴리라인의 투표를 합산하고, 어느 쪽도 확실하지 않거나 이동이 8m 미만(정지)이면 null.
 */
export function inferTravelDirection(input: {
  prev: GeoPoint | null;
  curr: GeoPoint | null;
  upPolyline: number[][] | null | undefined;
  downPolyline: number[][] | null | undefined;
}): TravelDirectionInference {
  const { prev, curr, upPolyline, downPolyline } = input;
  if (!prev || !curr) return { direction: null, movedM: 0 };
  const movedM = haversineMeters(prev, curr);
  if (movedM < TRAVEL_MIN_STEP_M) return { direction: null, movedM };
  let score = 0;
  const upDelta = travelSnapDelta(upPolyline, prev, curr);
  if (upDelta !== null && Math.abs(upDelta) >= 4) score += upDelta > 0 ? 1 : -1;
  const downDelta = travelSnapDelta(downPolyline, prev, curr);
  if (downDelta !== null && Math.abs(downDelta) >= 4) score += downDelta > 0 ? -1 : 1;
  if (score > 0) return { direction: 'up', movedM };
  if (score < 0) return { direction: 'down', movedM };
  return { direction: null, movedM };
}

export interface TravelDirectionDecision {
  /** 바꿀 방향 (null 이면 그대로) */
  switchTo: Direction | null;
  state: TravelDirectionState;
  evidence: Direction | null;
}

/**
 * 실제 주행 방향이 현재 안내 방향과 다르다는 증거가 연속 4회 · 10초 · 150m 이상 이어지면
 * 그 방향으로 자동 전환한다.
 * - 수동 선택(manualEvent) 여부와 무관하게 실제 주행이 우선한다.
 * - 정지·회전 직전의 짧은 튐(이동 < 8m, 한두 번의 반대 관측)으로는 전환하지 않는다.
 * - 현재 안내 방향대로 주행 중이면 반대 증거를 초기화한다.
 */
export function decideTravelDirectionSwitch(input: {
  current: Direction;
  isNavigating: boolean;
  prev: GeoPoint | null;
  curr: GeoPoint | null;
  upPolyline: number[][] | null | undefined;
  downPolyline: number[][] | null | undefined;
  nowMs: number;
  state: TravelDirectionState;
  minCount?: number;
  minMs?: number;
  minMoveM?: number;
}): TravelDirectionDecision {
  const { current, isNavigating, prev, curr, upPolyline, downPolyline, nowMs, state } = input;
  if (!isNavigating || !curr) {
    return { switchTo: null, state: { ...INITIAL_TRAVEL_DIRECTION_STATE }, evidence: null };
  }
  const { direction: evidence, movedM } = inferTravelDirection({
    prev,
    curr,
    upPolyline,
    downPolyline,
  });
  if (!evidence) {
    // 정지·노이즈: 쌓인 증거는 그대로 둔다(신호 대기 중 사라지지 않게)
    return { switchTo: null, state, evidence: null };
  }
  if (evidence === current) {
    return { switchTo: null, state: { ...INITIAL_TRAVEL_DIRECTION_STATE }, evidence };
  }
  const sameCandidate = state.candidate === evidence;
  const next: TravelDirectionState = sameCandidate
    ? {
        candidate: evidence,
        count: state.count + 1,
        sinceMs: state.sinceMs ?? nowMs,
        movedM: state.movedM + movedM,
      }
    : { candidate: evidence, count: 1, sinceMs: nowMs, movedM };
  const minCount = input.minCount ?? TRAVEL_SWITCH_MIN_COUNT;
  const minMs = input.minMs ?? TRAVEL_SWITCH_MIN_MS;
  const minMoveM = input.minMoveM ?? TRAVEL_SWITCH_MIN_MOVE_M;
  if (
    next.count >= minCount &&
    next.sinceMs !== null &&
    nowMs - next.sinceMs >= minMs &&
    next.movedM >= minMoveM
  ) {
    return {
      switchTo: evidence,
      state: { ...INITIAL_TRAVEL_DIRECTION_STATE },
      evidence,
    };
  }
  return { switchTo: null, state: next, evidence };
}
