import type { MyDay } from '../types';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const [y, m, d] = key.split('-').map((v) => parseInt(v, 10));
  return { year: y, month: m, day: d };
}

export const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export function dateKeyToDow(key: string): string {
  const { year, month, day } = parseDateKey(key);
  return DOW_KO[new Date(year, month - 1, day).getDay()];
}

export function shortLabel(key: string): string {
  const { month, day } = parseDateKey(key);
  return `${month}/${day}`;
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  let m = month + delta;
  let y = year;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return { year: y, month: m };
}

/** 'HH:MM' 문자열을 자정 기준 분으로 변환 */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((v) => parseInt(v, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/** 'HH:MM' 에서 분을 뺀 시각 (음수면 24시간제로 감쌈) */
export function subtractMinutes(hhmm: string, minutes: number): string {
  let total = hhmmToMinutes(hhmm) - minutes;
  total = ((total % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/** '1회차 05:30~07:40' → { round: '1회차', time: '05:30~07:40' } */
export function parseTrip(trip: string): { round: string; time: string } {
  const idx = trip.indexOf(' ');
  if (idx === -1) return { round: '', time: trip };
  return { round: trip.slice(0, idx), time: trip.slice(idx + 1) };
}

/**
 * '1회차 05:30~07:40' 같은 회차 문자열에서 출발·종료 시각을 자정 기준 분으로 꺼낸다.
 * 24:30처럼 24시를 넘는 표기는 다음 날 00:30(1470분)으로 그대로 계산한다.
 * '2회차 없음'처럼 운행 시간이 없으면 null.
 */
export function parseTripRange(trip: string): { start: number; end: number } | null {
  const { time } = parseTrip(trip);
  const match = time.match(/^(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  let end = Number(match[3]) * 60 + Number(match[4]);
  if (end <= start) end += 1440;
  return { start, end };
}

/** 내 배차 하루치의 마지막 회차 종료 시각(분, trips 문자열 끝 기준). 없으면 null */
export function lastTripEndMinutes(
  day: Pick<MyDay, 'trips' | 'type'> | undefined,
): number | null {
  if (!day || day.trips.length === 0) return null;
  let last: number | null = null;
  day.trips.forEach((trip) => {
    const range = parseTripRange(trip);
    if (range && (last === null || range.end > last)) last = range.end;
  });
  return last;
}

// ── 다음 일정 자동 전환 기준 (마지막 회차 양재 출발 + 2시간) ─────────────────

/** 마지막 회차가 회차지(9500번은 양재)를 출발한 뒤 이 시간이 지나면 다음 일정으로 자동 전환한다. */
export const AUTO_ADVANCE_AFTER_LAST_DEP_MINUTES = 120;
/** 자동 전환은 자정(24:00)을 넘기지 않는다 — 자정이 지나면 배차와 상관없이 실제 시계(날짜)를 따른다. */
export const AUTO_ADVANCE_DAY_END_MINUTES = 1440;

/** 'HH:MM' 시각(24:30 같은 자정 넘김 표기 포함) → 자정 기준 분. 형식이 아니면 null */
export function parseClockMinutes(hhmm: string | undefined | null): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * 회차지(양재) 출발 시각(분) — 밴드 회차표의 두 번째 시각(trip.end).
 * 회차 출발(trip.start)보다 이르게 적혀 있으면 자정 넘김으로 보고 +1440 한다 (예: 22:35 출발 → 00:10 양재 출발 = 24:10).
 */
export function tripTurnaroundDepMinutes(end: string, start?: string): number | null {
  const dep = parseClockMinutes(end);
  if (dep === null) return null;
  const st = parseClockMinutes(start);
  if (st !== null && dep <= st) return dep + 1440;
  return dep;
}

/**
 * 회차 목록(DispatchTrip 의 start·end)에서 마지막 회차의 회차지(양재) 출발 시각 HH:MM 을 뽑는다.
 * 자정 넘김은 '24:30' 처럼 그대로 적는다. 운행 회차가 없으면 undefined.
 * (9500번 평일 공식 시간표 회차도 trip.end 가 양재 출발 시각이므로 returnArrive 와 무관하게 이 값을 쓴다.)
 */
export function lastTurnaroundDepOf(
  trips: Array<{ start?: string; end?: string }> | undefined,
): string | undefined {
  let last: number | null = null;
  (trips ?? []).forEach((trip) => {
    if (!trip || !trip.start || !trip.end) return;
    const dep = tripTurnaroundDepMinutes(trip.end, trip.start);
    if (dep !== null && (last === null || dep > last)) last = dep;
  });
  return last === null ? undefined : formatClockMinutes(last);
}

/**
 * 하루 배차의 '마지막 회차 회차지(양재) 출발 시각'(분).
 * - lastTurnaroundDep(마지막 회차 trip.end)가 있으면 그 값을 쓴다.
 *   (9500번 평일 공식 시간표가 적용된 날은 trips 문자열 끝이 부평 도착(returnArrive)이라 이 값이 꼭 필요하다.)
 * - 없으면(예전 데이터·직접 만든 MyDay) trips 문자열의 마지막 끝 시각으로 대신한다.
 */
export function lastTripTurnaroundDepMinutes(
  day: Pick<MyDay, 'trips' | 'type' | 'lastTurnaroundDep'> | undefined,
): number | null {
  if (!day || day.trips.length === 0) return null;
  const dep = parseClockMinutes(day.lastTurnaroundDep);
  if (dep !== null) return dep;
  return lastTripEndMinutes(day);
}

/**
 * 오늘 배차를 다음 일정으로 자동 전환하는 시각(분).
 * = min(마지막 회차 양재 출발 + 2시간, 24:00)
 * - 같은 날 안에서는 양재 출발 + 2시간까지 오늘 배차를 유지한다 (예: 양재 출발 09:20 → 11:20 전환).
 * - 양재 출발이 늦어 + 2시간이 자정을 넘기면(예: 23:30 → 01:30) 24:00(=1440)에서 끊는다.
 *   하루 안(0~1439분)에서는 1440에 닿지 않으므로, 자정이 지나면 실제 시계 날짜를 따라 자연스럽게 새 날짜로 넘어간다.
 * - 회차 출발 시각이 없으면(휴무·대기·시간 미기재) null → 자동 전환하지 않는다.
 */
export function autoAdvanceAtMinutes(
  day: Pick<MyDay, 'trips' | 'type' | 'lastTurnaroundDep'> | undefined,
): number | null {
  const dep = lastTripTurnaroundDepMinutes(day);
  if (dep === null) return null;
  return Math.min(dep + AUTO_ADVANCE_AFTER_LAST_DEP_MINUTES, AUTO_ADVANCE_DAY_END_MINUTES);
}

export interface AutoDisplayResult {
  /** 기본 표시할 날짜 key (오늘 또는 자동 전환된 다음 날) */
  key: string;
  /** 오늘 배차의 자동 전환 시각(양재 출발 + 2시간)이 지나 다음 날로 자동 전환했는지 */
  autoAdvanced: boolean;
  /** 기준이 된 오늘 날짜 key */
  today: string;
  /** 오늘 마지막 회차 종료 시각(분, trips 문자열 기준 · 24:30 = 1470) */
  lastEndMinutes: number | null;
  /** 오늘 배차를 다음 일정으로 자동 전환하는 시각(분) = min(마지막 회차 양재 출발 + 2시간, 24:00). 없으면 null */
  advanceAtMinutes: number | null;
}

/**
 * 메인 일정 카드의 기본 표시 날짜를 정한다 (기기 로컬 시각 기준).
 * - 오늘 배차의 자동 전환 시각(min(마지막 회차 양재 출발 + 2시간, 24:00))이 지났고 다음 날 배차가 있으면 → 다음 날로 자동 전환
 *   · 예: 1/1 마지막 회차 양재 출발 09:20 → 11:20까지 1/1 유지, 11:20부터 1/2 일정
 *   · 마지막 회차 양재 출발이 23:30 이면 전환 시각은 24:00 → 자정이 지나 실제 날짜가 바뀌며 새 날짜로 넘어간다
 * - 오늘이 휴무·대기이거나 회차 출발 시각이 없으면 → 오늘 유지
 * - 오늘 배차 데이터가 없으면 → 다음 배차일, 그것도 없으면 마지막 날짜
 */
export function resolveAutoDisplayDate(
  myDays: Pick<MyDay, 'key' | 'type' | 'trips' | 'lastTurnaroundDep'>[],
  now: Date = new Date(),
): AutoDisplayResult {
  const today = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...myDays].sort((a, b) => a.key.localeCompare(b.key));
  const todayDay = sorted.find((d) => d.key === today);
  const nextDay = sorted.find((d) => d.key > today);
  const lastEnd = lastTripEndMinutes(todayDay);
  const advanceAt = autoAdvanceAtMinutes(todayDay);

  if (
    todayDay &&
    todayDay.type !== '휴무' &&
    advanceAt !== null &&
    nowMinutes >= advanceAt &&
    nextDay
  ) {
    return { key: nextDay.key, autoAdvanced: true, today, lastEndMinutes: lastEnd, advanceAtMinutes: advanceAt };
  }
  if (todayDay) return { key: today, autoAdvanced: false, today, lastEndMinutes: lastEnd, advanceAtMinutes: advanceAt };
  if (nextDay) return { key: nextDay.key, autoAdvanced: false, today, lastEndMinutes: lastEnd, advanceAtMinutes: null };
  const lastDay = sorted[sorted.length - 1];
  return {
    key: lastDay ? lastDay.key : today,
    autoAdvanced: false,
    today,
    lastEndMinutes: lastEnd,
    advanceAtMinutes: null,
  };
}

/** 자정 기준 분을 'HH:MM'으로 (24:30 = 1470 → '24:30') */
export function formatClockMinutes(minutes: number): string {
  const value = Math.max(0, Math.round(minutes));
  return `${pad2(Math.floor(value / 60))}:${pad2(value % 60)}`;
}

/** 마감일까지 남은 일수 라벨 (D-day) */
export function ddayLabel(due: string, today: string = todayKey()): string {
  const diff = Math.round(
    (Date.parse(`${due}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86_400_000,
  );
  if (diff === 0) return 'D-DAY';
  if (diff > 0) return `D-${diff}`;
  return `D+${Math.abs(diff)}`;
}

export function isPastDate(key: string, today: string = todayKey()): boolean {
  return key < today;
}

/** 연차·휴무 신청 취소 가능 최소 잔여일 (신청 대상일 - 오늘 >= 5일) */
export const LEAVE_CANCEL_MIN_DAYS = 5;

/** 신청 대상일까지 남은 일수 (오늘 기준, 자정 단위) */
export function daysUntilKey(dateKey: string, today: string = todayKey()): number {
  return Math.round(
    (Date.parse(`${dateKey}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86_400_000,
  );
}

/** ISO/타임스탬프 문자열을 'M/D HH:MM' 로 짧게 표시 */
export function formatShortDateTime(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
