/**
 * 실시간 GPS 내비 음성 안내 (Web Speech API · ko-KR).
 * - 팝업·토스트·브라우저 Notification·진동·도착 배너는 쓰지 않고 음성만 재생한다.
 * - window.speechSynthesis 를 지원하지 않는 환경에서는 오류 없이 조용히 건너뛴다.
 * - 거리 안내는 2단계만 쓴다:
 *   · 회전·갈림길·IC·분기점·진출입 램프: 500m(≤650m) → 잠시 후(≤300m) — 정류장과 같은 2단계
 *   · 정류장(실정차만): 500m(≤650m) → 잠시 후(300m 이내) + 다음 실정차 정류장 안내
 *   · 단속카메라: 300m 전(180~380m) → 잠시 후(≤120m)
 * - 직전 발화 후 6초(MIN_VOICE_GAP_MS) 동안은 같은 우선순위 이하 안내를 건너뛰고(지연하지 않음),
 *   카메라·갈림길 '잠시 후' 같은 안전 직결 고우선순위 안내만 통과시킨다.
 */

import { haversineMeters } from './geo';
import type { GeoPoint, StopLane } from '../types';

const VOICE_STORAGE_KEY = 'manibus.navVoice';

export type VoiceStage = '1km' | '500' | '300' | 'soon';

/** 회전·갈림길 500m 전 안내 상한 거리 (m) — 정류장과 같은 '500' 단계 */
export const TURN_500_MAX_M = 650;
/** 회전·갈림길 '잠시 후' 안내 상한 거리 (m) — 300m 이내("300미터" 없이 '잠시 후') */
export const TURN_SOON_MAX_M = 300;
/** 정류장 500m 전 안내 시작 거리 (m) — 이 거리 이하이면 '500' 단계 */
export const STOP_500_MAX_M = 650;
/** 정류장 '잠시 후' 안내 거리 (m) — 300m 이내 */
export const STOP_SOON_MAX_M = 300;
/** 단속카메라 300m 전 안내 구간 (m) */
export const STAGE_300_MIN_M = 180;
export const STAGE_300_MAX_M = 380;
/** 단속카메라 '잠시 후' 안내 상한 거리 (m) */
export const SOON_MAX_M = 120;

/** 직전 발화 후 최소 음성 간격 (ms) */
export const MIN_VOICE_GAP_MS = 6000;

/** 우선순위: 높을수록 중요. 0=시작 멘트, 1=정류장·교행, 2=회전·갈림길 1km, 3=안전 직결(카메라·갈림길 잠시 후·종점 도착) */
export const VOICE_PRIORITY_START = 0;
export const VOICE_PRIORITY_NORMAL = 1;
export const VOICE_PRIORITY_HIGH = 2;
export const VOICE_PRIORITY_SAFETY = 3;

/** 음성 안내 종류 */
export type VoiceKind = 'camera' | 'fork' | 'turn' | 'stop' | 'oncoming' | 'arrival' | 'start';

/** 정류장 차로 낱말 (음성용) — null 이면 차로 안내 없음 */
export function stopLaneWord(lane: StopLane | null | undefined): string | null {
  if (lane === 'center') return '중앙차선';
  if (lane === 'curb') return '가변차선';
  return null;
}

/**
 * 단속카메라 거리 구간 (m) — 2단계.
 * - d <= 120m → 'soon' ("잠시 후")
 * - 180m <= d <= 380m → '300' ("300미터 전")
 * 그 밖의 거리는 null. (회전·갈림길은 stageForTurnDistance 를 쓴다.)
 */
export function stageForDistance(distanceM: number): VoiceStage | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM <= SOON_MAX_M) return 'soon';
  if (distanceM >= STAGE_300_MIN_M && distanceM <= STAGE_300_MAX_M) return '300';
  return null;
}

/**
 * 회전·갈림길 거리 구간 (m) — 정류장과 같은 2단계.
 * - d <= 300m → 'soon' ("잠시 후" — "300미터"라고 말하지 않는다)
 * - 300m < d <= 650m → '500' ("500미터 후")
 * 그 밖은 null.
 */
export function stageForTurnDistance(distanceM: number): VoiceStage | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM <= TURN_SOON_MAX_M) return 'soon';
  if (distanceM <= TURN_500_MAX_M) return '500';
  return null;
}

/**
 * 정류장 전용 거리 구간 (m).
 * - d <= 300m → 'soon' ("잠시 후")
 * - 300m < d <= 650m → '500' ("500미터 후")
 * - 그 밖은 null. (단속카메라는 stageForDistance, 회전·갈림길은 stageForTurnDistance 를 쓴다.)
 */
export function stageForStopDistance(distanceM: number): VoiceStage | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM <= STOP_SOON_MAX_M) return 'soon';
  if (distanceM <= STOP_500_MAX_M) return '500';
  return null;
}

/**
 * 거리 단계별 앞말 — "500미터 후" / "300미터 후" / "잠시 후" (과거 '1km' 문구 호환 유지).
 * - "N미터 후"는 거리 먼저 → 목적지 뒤 + 존댓말: "500미터 후, 계산역입니다."
 * - "N미터 전"은 목적지 먼저 → 거리 뒤 + 존댓말: "계산역, 300미터 전입니다."
 */
export function stagePrefix(stage: VoiceStage): string {
  if (stage === '1km') return '1킬로미터 후';
  if (stage === '500') return '500미터 후';
  if (stage === '300') return '300미터 후';
  return '잠시 후';
}

/**
 * 2단계 안내 멘트.
 * - 실정차 정류장: "500미터 후, 논현역 중앙차선입니다." / "잠시 후, 논현역 중앙차선입니다."
 *   차로가 확인되지 않은 정류장은 "500미터 후, 계산역입니다." / "잠시 후, 계산역입니다."
 * - "N미터 후"는 거리 먼저 → 목적지 뒤, "N미터 전"은 목적지 먼저 → 거리 뒤로 어순을 맞추고
 *   모든 안내 끝에 자연스러운 존댓말(~입니다. / ~하세요.)을 붙인다.
 * - 미정차·경유 지점용 waypoint 문구는 과거 문자열 호환용으로만 남겨 둔다.
 *   실시간 내비(planStopVoice)는 미정차·경유 구간을 아예 안내하지 않는다.
 */
export function stageAnnouncement(
  name: string,
  kind: 'stop' | 'waypoint',
  stage: VoiceStage,
  lane?: StopLane | null,
  /**
   * 다음 실정차 정류장 이름.
   * - undefined: 다음 정류장 문장 없음(기존 호환)
   * - null: 이번 정류장이 종점 → "이번 정류장은 종점입니다."
   * - 문자열: "다음 정류장은 {이름}입니다."
   */
  nextStopName?: string | null,
): string {
  if (kind === 'stop') {
    const laneWord = stopLaneWord(lane);
    const label = `${name}${laneWord ? ` ${laneWord}` : ''}`;
    const nextPart =
      nextStopName === undefined
        ? ''
        : nextStopName === null
          ? ' 이번 정류장은 종점입니다.'
          : ` 다음 정류장은 ${nextStopName}입니다.`;
    return `${stagePrefix(stage)}, ${label}입니다.${nextPart}`;
  }
  if (stage === 'soon') return `잠시 후, ${name} 구간을 통과합니다.`;
  return `${stagePrefix(stage)}, ${name}입니다.`;
}

/** 실시간 내비 음성 안내에 쓰는 노드 한 개 (실정차 + 미정차·경유 노드 포함) */
export interface NavVoiceStop extends GeoPoint {
  id: string;
  name: string;
  /** 실정차 정류장 여부 (false = 미정차·경유·가상 노드) */
  isStop: boolean;
  /** 미정차(경유) 구간 여부 — true 이면 어떤 음성도 내지 않는다 */
  isPassThrough?: boolean;
  /** 실정차 정류장의 중앙차선/가변차선 구분 */
  lane?: StopLane | null;
}

/** 음성 안내 대상인 실정차 정류장인가 — 미정차(경유) 구간은 제외 */
export function isVoiceStop(stop: NavVoiceStop): boolean {
  return stop.isPassThrough !== true && stop.isStop !== false;
}

/** 실시간 내비 정류장 음성 안내 중복 방지 기록 */
export interface StopVoiceLog {
  /** 노드별로 이미 읽은 단계 ('500' / 'soon') */
  stages: Map<number, Set<VoiceStage>>;
  /** 노드별 직전 직선거리(m) — 가까워질 때만 발화하기 위한 기록 */
  lastDist: Map<number, number>;
  /** '잠시 후'를 안내한 실정차 정류장 인덱스 */
  arrived: Set<number>;
}

/**
 * 쿨다운·틱 제한으로 실제로 읽지 못한 정류장 안내의 단계 기록을 되돌린다.
 * (다음 틱에 같은 거리 구간이면 다시 안내하도록 stages/arrived 에서 제거)
 */
export function rollbackStopVoice(log: StopVoiceLog, stops: NavVoiceStop[], texts: string[]): void {
  if (texts.length === 0) return;
  const want = new Set(texts);
  const actualIndexes: number[] = [];
  stops.forEach((stop, nodeIndex) => {
    if (isVoiceStop(stop)) actualIndexes.push(nodeIndex);
  });
  const actualStops = actualIndexes.map((nodeIndex) => stops[nodeIndex]);
  actualIndexes.forEach((nodeIndex, actualIndex) => {
    const stop = stops[nodeIndex];
    const name = cleanStopName(stop.name);
    const nextStop = actualStops[actualIndex + 1];
    const nextName = nextStop ? cleanStopName(nextStop.name) : null;
    (['500', 'soon'] as VoiceStage[]).forEach((stage) => {
      const text = stageAnnouncement(name, 'stop', stage, stop.lane ?? null, nextName);
      if (!want.has(text)) return;
      log.stages.get(nodeIndex)?.delete(stage);
      if (stage === 'soon') log.arrived.delete(actualIndex);
    });
  });
}

export function createStopVoiceLog(): StopVoiceLog {
  return {
    stages: new Map<number, Set<VoiceStage>>(),
    lastDist: new Map<number, number>(),
    arrived: new Set<number>(),
  };
}

export interface StopVoicePlanInput {
  position: GeoPoint;
  /** 현재 기준 실정차 정류장 인덱스 (실정차 목록 기준) */
  anchorActual: number;
}

export interface StopVoicePlan {
  /** 2단계 거리 안내 멘트 — 실정차 정류장만 */
  stageMessages: string[];
  /** 이번 틱에 '잠시 후' 단계(도착 처리)에 닿은 실정차 정류장이 있는지 */
  arrivedNow: boolean;
}

/**
 * 실시간 내비 정류장 음성 안내 한 틱 계산 (순수 함수).
 * - 미정차(경유)·가상 노드(`isPassThrough === true` 또는 `isStop === false`)는
 *   500m · 잠시 후 안내를 모두 건너뛴다(거리 기록도 하지 않는다).
 * - 정류장은 500m(≤650m) → 잠시 후(≤300m) 2단계이며, 각 멘트 뒤에
 *   다음 실정차 정류장(미정차·가상 노드 건너뜀)을 붙인다: "다음 정류장은 X입니다."
 *   종점이면 "이번 정류장은 종점입니다."
 */
export function planStopVoice(
  stops: NavVoiceStop[],
  input: StopVoicePlanInput,
  log: StopVoiceLog,
): StopVoicePlan {
  const actualIndexes: number[] = [];
  stops.forEach((stop, nodeIndex) => {
    if (isVoiceStop(stop)) actualIndexes.push(nodeIndex);
  });
  const actualStops = actualIndexes.map((nodeIndex) => stops[nodeIndex]);

  const stageMessages: string[] = [];
  let arrivedNow = false;

  actualStops.forEach((stop, actualIndex) => {
    // 출발 정류장(인덱스 0)은 내비를 시작하는 현재 위치이므로 "잠시 후, 출발 정류장" 안내를 하지 않는다.
    // (하행 4개 노선에서 0m 위치가 300m 이내로 잡혀 곧바로 "잠시 후"가 발화되던 문제 방지)
    if (actualIndex === 0) return;
    if (actualIndex < input.anchorActual) return;
    if (log.arrived.has(actualIndex)) return;
    const nodeIndex = actualIndexes[actualIndex];
    const distance = haversineMeters(input.position, stop);
    const prev = log.lastDist.get(nodeIndex);
    log.lastDist.set(nodeIndex, distance);
    // 멀어지는 중이면(역주행·이미 지나침) 발화하지 않음
    if (prev !== undefined && distance > prev + 10) return;

    const stage = stageForStopDistance(distance);
    if (!stage) return;
    const done = log.stages.get(nodeIndex) ?? new Set<VoiceStage>();
    if (done.has(stage)) return;
    done.add(stage);
    log.stages.set(nodeIndex, done);

    if (stage === 'soon') {
      log.arrived.add(actualIndex);
      arrivedNow = true;
    }
    const nextStop = actualStops[actualIndex + 1];
    stageMessages.push(
      stageAnnouncement(
        cleanStopName(stop.name),
        'stop',
        stage,
        stop.lane ?? null,
        nextStop ? cleanStopName(nextStop.name) : null,
      ),
    );
  });

  return { stageMessages, arrivedNow };
}

/** 정류장·지점 이름에서 "(미정차)"·"(가상)" 꼬리말을 뗀 표시 이름 */
export function cleanVoiceName(name: string): string {
  return name.replace(/\s*\((?:미정차|가상)\)\s*$/, '');
}

/** 음성 안내용 정류장 이름 — "(미정차)"·"(가상)"에 더해 중앙차로 꼬리말 "(중)"도 뗀다 */
export function cleanStopName(name: string): string {
  return cleanVoiceName(name).replace(/\s*\(중\)\s*$/, '');
}

/** 안내 종류·단계별 우선순위 — 높을수록 중요 */
export function voicePriority(kind: VoiceKind, stage?: VoiceStage | null): number {
  if (kind === 'start') return VOICE_PRIORITY_START;
  if (kind === 'camera') return VOICE_PRIORITY_SAFETY;
  if (kind === 'fork' && stage === 'soon') return VOICE_PRIORITY_SAFETY;
  if (kind === 'arrival') return VOICE_PRIORITY_SAFETY;
  if (kind === 'stop' || kind === 'oncoming') return VOICE_PRIORITY_NORMAL;
  // 일반 회전·갈림길 500m(와 회전 잠시 후)
  return VOICE_PRIORITY_HIGH;
}

/** 6초 쿨다운 중에도 통과하는 안전 직결 고우선순위 안내인가 */
export function voiceBypassesCooldown(kind: VoiceKind, stage?: VoiceStage | null): boolean {
  if (kind === 'camera') return true;
  if (kind === 'fork' && stage === 'soon') return true;
  if (kind === 'arrival') return true;
  return false;
}

/** 음성으로 읽을 후보 한 개 */
export interface VoiceUtterance {
  kind: VoiceKind;
  stage?: VoiceStage | null;
  text: string;
  priority: number;
  /** true 이면 6초 쿨다운 중에도 통과 (카메라·갈림길 잠시 후·종점 도착) */
  bypass: boolean;
  /** 회전·갈림길·카메라 안내 트리거 키 — 실제로 발화된 후보만 announced 에 등록한다 */
  key?: string;
}

/** 종류·단계에서 우선순위와 쿨다운 통과 여부를 채운 후보를 만든다 */
export function voiceUtterance(
  kind: VoiceKind,
  text: string,
  stage: VoiceStage | null = null,
): VoiceUtterance {
  return {
    kind,
    stage,
    text,
    priority: voicePriority(kind, stage),
    bypass: voiceBypassesCooldown(kind, stage),
  };
}

/** 6초 쿨다운 상태 — 마지막으로 실제 발화한 시각과 그때의 최고 우선순위 */
export interface VoiceCooldownState {
  /** 마지막 발화 시각(ms). 0 이면 아직 발화 없음 */
  lastSpokenAt: number;
  /** 마지막 발화의 최고 우선순위. 없으면 -1 */
  lastPriority: number;
}

export function createVoiceCooldownState(): VoiceCooldownState {
  return { lastSpokenAt: 0, lastPriority: -1 };
}

export interface VoiceQueueResult {
  /** 이번 틱에 실제로 읽을 후보 */
  speak: VoiceUtterance[];
  /** 쿨다운으로 건너뛴 후보(지연하지 않고 버린다) */
  skipped: VoiceUtterance[];
}

/**
 * 6초 쿨다운 필터 (순수 함수).
 * - 직전 발화 시각으로부터 MIN_VOICE_GAP_MS(6초) 이내에는:
 *   · 같은 우선순위 이하(priority <= 직전 발화 우선순위) 안내를 건너뛴다 — 쌓아 두지 않고 버린다.
 *   · 단, bypass 안내(카메라·갈림길 잠시 후·종점 도착)는 쿨다운 중에도 통과한다.
 * - 쿨다운 밖이거나 아직 발화가 없으면 첫 후보는 통과하고, 통과할 때마다 시각·우선순위를 갱신한다.
 * - 한 틱에 여러 후보가 있어도 통과한 첫 후보의 시각으로 쿨다운이 시작되므로,
 *   같은 틱의 뒤 후보는 더 높은 우선순위이거나 bypass 일 때만 함께 읽힌다.
 */
export function filterVoiceQueue(
  items: VoiceUtterance[],
  state: VoiceCooldownState,
  now: number,
): VoiceQueueResult {
  const speak: VoiceUtterance[] = [];
  const skipped: VoiceUtterance[] = [];
  let lastAt = state.lastSpokenAt;
  let lastPrio = state.lastPriority;
  items.forEach((item) => {
    const inCooldown = lastAt > 0 && now - lastAt < MIN_VOICE_GAP_MS;
    if (!inCooldown) {
      speak.push(item);
      lastAt = now;
      lastPrio = item.priority;
      return;
    }
    if (item.bypass === true || item.priority > lastPrio) {
      speak.push(item);
      lastAt = now;
      if (item.priority > lastPrio) lastPrio = item.priority;
    } else {
      skipped.push(item);
    }
  });
  return { speak, skipped };
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

/** 음성 안내 ON/OFF (기본 ON) — localStorage 에 저장 */
export function loadVoiceEnabled(): boolean {
  try {
    return localStorage.getItem(VOICE_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveVoiceEnabled(on: boolean): void {
  try {
    localStorage.setItem(VOICE_STORAGE_KEY, on ? '1' : '0');
  } catch {
    // 무시
  }
}

/**
 * 한국어 문장 하나를 읽는다.
 * interrupt=true 이면 진행 중·대기 중인 발화를 끊고 바로 읽는다.
 * onEnd 를 주면 이 발화가 끝났을 때(또는 엔진 오류로 중단됐을 때) 한 번 호출한다 —
 * 종점 안내 뒤 내비 자동 종료 같은 후속 동작용.
 * 지원하지 않는 환경이면 아무것도 하지 않고 false 를 돌려준다.
 */
export function speakKorean(text: string, interrupt = true, onEnd?: () => void): boolean {
  if (!isSpeechSupported()) return false;
  try {
    const synth = window.speechSynthesis;
    if (interrupt) synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    if (onEnd) {
      let called = false;
      const fire = () => {
        if (called) return;
        called = true;
        onEnd();
      };
      utterance.addEventListener('end', fire);
      utterance.addEventListener('error', fire);
    }
    utterance.lang = 'ko-KR';
    // 버스 소음 속에서도 또렷하게 들리도록 볼륨은 최대치, 속도·음높이는 약간 또렷한 쪽으로
    utterance.volume = 1;
    utterance.rate = 0.98;
    utterance.pitch = 1.02;
    const voices = synth.getVoices?.() ?? [];
    const koVoice =
      voices.find((voice) => (voice.lang || '').toLowerCase().startsWith('ko')) ??
      voices.find((voice) => /korean|한국/i.test(voice.name || ''));
    if (koVoice) utterance.voice = koVoice;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/** 진행 중·대기 중인 음성 안내를 모두 멈춘다. */
export function cancelSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // 무시
  }
}
