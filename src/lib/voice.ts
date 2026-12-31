/**
 * 실시간 GPS 내비 음성 안내 (Web Speech API · ko-KR).
 * - 팝업·토스트·브라우저 Notification·진동·도착 배너는 쓰지 않고 음성만 재생한다.
 * - window.speechSynthesis 를 지원하지 않는 환경에서는 오류 없이 조용히 건너뛴다.
 */

import type { StopLane } from '../types';

const VOICE_STORAGE_KEY = 'manibus.navVoice';

export type VoiceStage = '500' | '300' | 'soon';

/** 정류장 차로 낱말 (음성용) — null 이면 차로 안내 없음 */
export function stopLaneWord(lane: StopLane | null | undefined): string | null {
  if (lane === 'center') return '중앙차선';
  if (lane === 'curb') return '가변차선';
  return null;
}

/**
 * 3단계 거리 구간 (직선거리, m)
 * - 500m 전: 350m < d <= 550m
 * - 300m 전: 160m < d <= 350m
 * - 잠시 후 : d <= 150m
 * ※ 정류장·미정차 지점의 좌표만 있어 실제 도로 회전(좌·우회전)은 판단하지 않는다.
 */
export function stageForDistance(distanceM: number): VoiceStage | null {
  if (!Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM <= 150) return 'soon';
  if (distanceM > 160 && distanceM <= 350) return '300';
  if (distanceM > 350 && distanceM <= 550) return '500';
  return null;
}

/**
 * 3단계 안내 멘트.
 * - 실정차 정류장: "{이름} 500미터 전입니다." / "300미터 전입니다." / "잠시 후 {이름} 정류장입니다."
 *   lane 이 center/curb 이면 차로를 덧붙인다:
 *   "{이름}, 중앙차선 500미터 전입니다." / "잠시 후 {이름}, 가변차선 정류장입니다."
 * - 미정차·경유 지점: "{이름} 500미터 전입니다." / "300미터 전입니다." / "잠시 후 {이름} 구간을 통과합니다."
 *   (좌회전·우회전은 추측하지 않는다 — 실제 도로 안내 데이터 없음)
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
    utterance.rate = 1;
    utterance.pitch = 1;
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
