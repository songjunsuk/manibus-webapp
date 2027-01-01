/**
 * 하행 종점 도착 → 종점 안내 음성이 끝난 뒤 내비게이션 자동 종료 규칙.
 *
 * - 하행(`direction === 'down'`)에서 종점 정류장 도착(`progress.isAtLastStop`) 전환 **엣지**
 *   (도착 전 false → true)일 때만 1회 발동한다.
 * - 상행(`direction === 'up'`)은 종점(9500번 양재 회차지)에 닿아도 자동 종료하지 않는다.
 *   (기존 회차 완료 → 하행 자동 전환을 그대로 유지)
 * - 종점 근처에서 내비를 수동으로 다시 시작한 경우에는 이번 세션에서 종점이 아닌 위치를
 *   아직 확인하지 못했으므로(`sawNonTerminus === false`) 발동하지 않는다 → 즉시 다시 종료되는
 *   무한 루프 방지.
 */

export type TerminusDirection = 'up' | 'down';

export interface TerminusAutoStopState {
  /** 이번 내비 세션에서 종점이 아닌 위치(주행 중)를 한 번이라도 확인했는지 */
  sawNonTerminus: boolean;
  /** 이번 세션에서 종점 도착 엣지를 이미 잡아 자동 종료를 예약했는지 */
  arrived: boolean;
}

export const INITIAL_TERMINUS_AUTO_STOP_STATE: TerminusAutoStopState = {
  sawNonTerminus: false,
  arrived: false,
};

/** 종점 안내 음성이 없을 때(음성 OFF·미지원·발화 실패) 자동 종료까지 여유 (ms) */
export const TERMINUS_STOP_GRACE_MS = 3000;
/** 종점 안내 음성 onend 뒤 내비 종료까지 짧은 여유 (ms) */
export const TERMINUS_SPEECH_TAIL_MS = 500;
/** speech onend 가 오지 않을 때를 위한 안전 타임아웃 (ms) — 이 시각에는 무조건 종료 */
export const TERMINUS_SPEECH_SAFETY_MS = 8000;
/** 하행 종점 자동 종료 토스트 문구 */
export const TERMINUS_STOP_TOAST = '종점에 도착해 내비게이션을 종료했습니다.';

export interface TerminusAutoStopDecision {
  state: TerminusAutoStopState;
  /** 이번 틱에서 종점 도착 전환 엣지가 잡혔는지 — true 이면 자동 종료를 예약한다 */
  trigger: boolean;
  /** 자동 종료 대상 방향(하행)인지 */
  eligible: boolean;
}

/**
 * 종점 자동 종료 판정 (순수 함수).
 * - 내비 중이 아니거나 위치가 없으면 상태를 바꾸지 않는다.
 * - 하행 + 내비 중 + 위치 있음일 때:
 *   · 종점이 아니면 `sawNonTerminus = true` 로 기록만 한다.
 *   · 종점이면 도착 전환 엣지(`sawNonTerminus && !arrived`)일 때만 `trigger = true`,
 *     같은 세션에서 두 번 다시 발동하지 않는다(`arrived = true`).
 * - 상행은 종점이어도 절대 발동하지 않는다.
 */
export function decideTerminusAutoStop(input: {
  direction: TerminusDirection;
  isNavigating: boolean;
  hasPosition: boolean;
  isAtLastStop: boolean;
  state: TerminusAutoStopState;
}): TerminusAutoStopDecision {
  const { direction, isNavigating, hasPosition, isAtLastStop, state } = input;
  const eligible = direction === 'down';
  if (!isNavigating || !hasPosition) {
    return { state: { ...state }, trigger: false, eligible };
  }
  if (isAtLastStop) {
    if (!eligible || state.arrived || !state.sawNonTerminus) {
      return { state: { ...state }, trigger: false, eligible };
    }
    return { state: { ...state, arrived: true }, trigger: true, eligible };
  }
  if (state.sawNonTerminus) {
    return { state: { ...state }, trigger: false, eligible };
  }
  return { state: { ...state, sawNonTerminus: true }, trigger: false, eligible };
}
