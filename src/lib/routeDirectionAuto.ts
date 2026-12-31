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
