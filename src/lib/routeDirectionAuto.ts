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

/** 실제 주행 방향 판정 상태 */
export interface HeadingDirectionState {
  /** 반대 방향(폴리라인 뒤로 이동) 증거가 이어진 횟수 */
  wrongCount: number;
  /** 반대 방향 증거가 처음 시작된 시각(ms) */
  wrongSinceMs: number | null;
  /** 반대 방향으로 이동한 누적 거리(m) */
  wrongMoveM: number;
  /** 직전 routeDistanceM(m) */
  lastDistanceM: number | null;
}

export const INITIAL_HEADING_DIRECTION_STATE: HeadingDirectionState = {
  wrongCount: 0,
  wrongSinceMs: null,
  wrongMoveM: 0,
  lastDistanceM: null,
};

/** 반대 방향 전환에 필요한 연속 관측 횟수 · 시간(ms) · 누적 이동 거리(m) — 정지·회전 직전 튐 방지 히스테리시스 */
export const WRONG_DIRECTION_MIN_COUNT = 5;
export const WRONG_DIRECTION_MIN_MS = 12000;
export const WRONG_DIRECTION_MIN_MOVE_M = 120;
/** 관측 1회당 의미 있는 이동으로 보는 최소 거리(m) */
export const WRONG_DIRECTION_STEP_M = 3;

export interface HeadingDirectionDecision {
  switchTo: Direction | null;
  state: HeadingDirectionState;
}

/**
 * GPS 내비의 경로 진행 거리(routeDistanceM — 현재 방향 폴리라인 스냅 위치)로 실제 주행 방향을 판정한다.
 * - 현재 방향 폴리라인에서 routeDistanceM 이 줄어들면 = 실제로 반대 방향으로 주행 중.
 * - 연속 5회 · 12초 이상 · 120m 이상 반대 방향으로 이동했을 때만 전환한다(정지·노이즈·회전 직전 튐 방지).
 * - 수동으로 방향을 골라 둔 상태여도 실제 주행이 반대 방향으로 확인되면 전환한다.
 */
export function decideHeadingDirectionSwitch(input: {
  direction: Direction;
  isNavigating: boolean;
  routeDistanceM: number | null;
  nowMs: number;
  state: HeadingDirectionState;
  minCount?: number;
  minMs?: number;
  minMoveM?: number;
}): HeadingDirectionDecision {
  const { direction, isNavigating, routeDistanceM, nowMs, state } = input;
  const minCount = input.minCount ?? WRONG_DIRECTION_MIN_COUNT;
  const minMs = input.minMs ?? WRONG_DIRECTION_MIN_MS;
  const minMoveM = input.minMoveM ?? WRONG_DIRECTION_MIN_MOVE_M;
  if (!isNavigating || routeDistanceM === null || !Number.isFinite(routeDistanceM)) {
    return { switchTo: null, state: { ...INITIAL_HEADING_DIRECTION_STATE } };
  }
  if (state.lastDistanceM === null) {
    return { switchTo: null, state: { ...state, lastDistanceM: routeDistanceM } };
  }
  const delta = routeDistanceM - state.lastDistanceM;
  if (delta >= WRONG_DIRECTION_STEP_M) {
    // 현재 방향대로 전진 → 반대 방향 증거 초기화
    return {
      switchTo: null,
      state: { wrongCount: 0, wrongSinceMs: null, wrongMoveM: 0, lastDistanceM: routeDistanceM },
    };
  }
  if (delta > -WRONG_DIRECTION_STEP_M) {
    // 정지·GPS 노이즈: 기록만 갱신
    return { switchTo: null, state: { ...state, lastDistanceM: routeDistanceM } };
  }
  const next: HeadingDirectionState = {
    wrongCount: state.wrongCount + 1,
    wrongSinceMs: state.wrongSinceMs ?? nowMs,
    wrongMoveM: state.wrongMoveM + Math.abs(delta),
    lastDistanceM: routeDistanceM,
  };
  if (
    next.wrongCount >= minCount &&
    next.wrongSinceMs !== null &&
    nowMs - next.wrongSinceMs >= minMs &&
    next.wrongMoveM >= minMoveM
  ) {
    return {
      switchTo: direction === 'up' ? 'down' : 'up',
      state: { ...INITIAL_HEADING_DIRECTION_STATE },
    };
  }
  return { switchTo: null, state: next };
}
