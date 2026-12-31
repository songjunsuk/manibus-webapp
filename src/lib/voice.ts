/**
 * 실시간 GPS 내비 음성 안내 (Web Speech API · ko-KR).
 * - 팝업·토스트·브라우저 Notification·진동·도착 배너는 쓰지 않고 음성만 재생한다.
 * - window.speechSynthesis 를 지원하지 않는 환경에서는 오류 없이 조용히 건너뛴다.
 */

import { haversineMeters } from './geo';
import type { GeoPoint, StopLane } from '../types';

const VOICE_STORAGE_KEY = 'manibus.navVoice';

export type VoiceStage = '1km' | '500' | '300' | 'soon';

/** 갈림길·IC·분기점·진출입 램프 1km 전 안내 상한 거리 (m) */
export const FORK_ANNOUNCE_MAX_M = 1100;

/** 정류장 차로 낱말 (음성용) — null 이면 차로 안내 없음 */
export function stopLaneWord(lane: StopLane | null | undefined): string | null {
  if (lane === 'center') return '중앙차선';
  if (lane === 'curb') return '가변차선';
  return null;
}

/**
 * 거리 구간 (직선거리, m)
 * - 500m 전: 350m < d <= 550m
 * - 300m 전: 160m < d <= 350m
 * - 잠시 후 : d <= 150m
 * - fork=true(갈림길·IC·분기점·진출입 램프)만 1km 전 추가: 550m < d <= 1,100m
 * ※ 일반 교차로 회전은 500m부터, 갈림길·램프는 1km → 500m → 300m → 잠시 후 4단계.
 */
export function stageForDistance(distanceM: number, fork = false): VoiceStage | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM <= 150) return 'soon';
  if (distanceM > 160 && distanceM <= 350) return '300';
  if (distanceM > 350 && distanceM <= 550) return '500';
  if (fork && distanceM > 550 && distanceM <= FORK_ANNOUNCE_MAX_M) return '1km';
  return null;
}

/**
 * 3단계 안내 멘트.
 * - 실정차 정류장: "{이름} 500미터 전입니다." / "300미터 전입니다." / "잠시 후 {이름} 정류장입니다."
 *   lane 이 center/curb 이면 차로를 덧붙인다:
 *   "{이름}, 중앙차선 500미터 전입니다." / "잠시 후 {이름}, 가변차선 정류장입니다."
 * - 미정차·경유 지점용 waypoint 문구는 과거 문자열 호환용으로만 남겨 둔다.
 *   실시간 내비(planStopVoice)는 미정차·경유 구간을 아예 안내하지 않는다.
 */
export function stageAnnouncement(
  name: string,
  kind: 'stop' | 'waypoint',
  stage: VoiceStage,
  lane?: StopLane | null,
): string {
  const laneWord = kind === 'stop' ? stopLaneWord(lane) : null;
  if (stage === '500') {
    return laneWord ? `${name}, ${laneWord} 500미터 전입니다.` : `${name} 500미터 전입니다.`;
  }
  if (stage === '300') {
    return laneWord ? `${name}, ${laneWord} 300미터 전입니다.` : `${name} 300미터 전입니다.`;
  }
  if (kind === 'stop') {
    return laneWord
      ? `잠시 후 ${name}, ${laneWord} 정류장입니다.`
      : `잠시 후 ${name} 정류장입니다.`;
  }
  return `잠시 후 ${name} 구간을 통과합니다.`;
}

/** 다음 정류장 안내 멘트 — 차로가 확인된 정류장이면 차로를 덧붙인다 */
export function nextStopAnnouncement(
  name: string,
  lane?: StopLane | null,
): string {
  const base = cleanStopName(name);
  const laneWord = stopLaneWord(lane);
  return laneWord
    ? `다음 정류장은 ${base}, ${laneWord}입니다.`
    : `다음 정류장은 ${base}입니다.`;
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
  /** 마지막으로 "다음 정류장은 …"을 읽은 실정차 정류장 인덱스 */
  nextAnnouncedActual: number | null;
  /** 노드별로 이미 읽은 단계 (500 / 300 / soon) */
  stages: Map<number, Set<VoiceStage>>;
  /** 노드별 직전 직선거리(m) — 가까워질 때만 발화하기 위한 기록 */
  lastDist: Map<number, number>;
  /** '잠시 후'/도착을 안내한 실정차 정류장 인덱스 */
  arrived: Set<number>;
}

export function createStopVoiceLog(): StopVoiceLog {
  return {
    nextAnnouncedActual: null,
    stages: new Map<number, Set<VoiceStage>>(),
    lastDist: new Map<number, number>(),
    arrived: new Set<number>(),
  };
}

export interface StopVoicePlanInput {
  position: GeoPoint;
  /** 현재 기준 실정차 정류장 인덱스 (실정차 목록 기준) */
  anchorActual: number;
  /** 다음 실정차 정류장 인덱스 (실정차 목록 기준). 없으면 null */
  nextIndex: number | null;
}

export interface StopVoicePlan {
  /** 3단계 거리 안내 멘트 — 실정차 정류장만 */
  stageMessages: string[];
  /** "다음 정류장은 …" 멘트 — 실정차 정류장 기준 */
  nextMessage: string | null;
  /** 이번 틱에 '잠시 후' 단계로 도착 처리된 실정차 정류장이 있는지 */
  arrivedNow: boolean;
}

/**
 * 실시간 내비 정류장 음성 안내 한 틱 계산 (순수 함수).
 * - 미정차(경유)·가상 노드(`isPassThrough === true` 또는 `isStop === false`)는
 *   500m · 300m · 잠시 후 안내를 모두 건너뛴다(거리 기록도 하지 않는다).
 * - "다음 정류장" 안내 타깃은 실정차 정류장 목록에서만 고른다.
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
    if (actualIndex < input.anchorActual) return;
    if (log.arrived.has(actualIndex)) return;
    const nodeIndex = actualIndexes[actualIndex];
    const distance = haversineMeters(input.position, stop);
    const prev = log.lastDist.get(nodeIndex);
    log.lastDist.set(nodeIndex, distance);
    // 멀어지는 중이면(역주행·이미 지나침) 발화하지 않음
    if (prev !== undefined && distance > prev + 10) return;

    const stage = stageForDistance(distance);
    if (!stage) return;
    const done = log.stages.get(nodeIndex) ?? new Set<VoiceStage>();
    if (done.has(stage)) return;
    done.add(stage);
    log.stages.set(nodeIndex, done);

    if (stage === 'soon') {
      log.arrived.add(actualIndex);
      arrivedNow = true;
    }
    stageMessages.push(
      stageAnnouncement(cleanStopName(stop.name), 'stop', stage, stop.lane ?? null),
    );
  });

  let nextMessage: string | null = null;
  const nextIndex = input.nextIndex;
  if (
    nextIndex !== null &&
    nextIndex >= 0 &&
    nextIndex < actualStops.length &&
    log.nextAnnouncedActual !== nextIndex &&
    !log.arrived.has(nextIndex)
  ) {
    log.nextAnnouncedActual = nextIndex;
    const nextStop = actualStops[nextIndex];
    nextMessage = nextStopAnnouncement(nextStop.name, nextStop.lane ?? null);
  }

  return { stageMessages, nextMessage, arrivedNow };
}

/** 정류장·지점 이름에서 "(미정차)"·"(가상)" 꼬리말을 뗀 표시 이름 */
export function cleanVoiceName(name: string): string {
  return name.replace(/\s*\((?:미정차|가상)\)\s*$/, '');
}

/** 음성 안내용 정류장 이름 — "(미정차)"·"(가상)"에 더해 중앙차로 꼬리말 "(중)"도 뗀다 */
export function cleanStopName(name: string): string {
  return cleanVoiceName(name).replace(/\s*\(중\)\s*$/, '');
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
 * 지원하지 않는 환경이면 아무것도 하지 않고 false 를 돌려준다.
 */
export function speakKorean(text: string, interrupt = true): boolean {
  if (!isSpeechSupported()) return false;
  try {
    const synth = window.speechSynthesis;
    if (interrupt) synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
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
