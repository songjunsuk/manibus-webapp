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

/** 내 배차 하루치의 마지막 회차 종료 시각(분). 없으면 null */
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

export interface AutoDisplayResult {
  /** 기본 표시할 날짜 key (오늘 또는 자동 전환된 다음 날) */
  key: string;
  /** 오늘 마지막 회차 종료 시각이 지나 다음 날로 자동 전환했는지 */
  autoAdvanced: boolean;
  /** 기준이 된 오늘 날짜 key */
  today: string;
  /** 오늘 마지막 회차 종료 시각(분, 24:30 = 1470) */
  lastEndMinutes: number | null;
}

/**
 * 메인 일정 카드의 기본 표시 날짜를 정한다 (기기 로컬 시각 기준).
 * - 오늘 내 배차의 마지막 회차 종료 시각 이후이고 다음 날 배차가 있으면 → 다음 날로 자동 전환
 * - 오늘이 휴무·대기이거나 회차 종료 시각이 없으면 → 오늘 유지
 * - 오늘 배차 데이터가 없으면 → 다음 배차일, 그것도 없으면 마지막 날짜
 */
export function resolveAutoDisplayDate(
  myDays: Pick<MyDay, 'key' | 'type' | 'trips'>[],
  now: Date = new Date(),
): AutoDisplayResult {
  const today = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...myDays].sort((a, b) => a.key.localeCompare(b.key));
  const todayDay = sorted.find((d) => d.key === today);
  const nextDay = sorted.find((d) => d.key > today);
  const lastEnd = lastTripEndMinutes(todayDay);

  if (
    todayDay &&
    todayDay.type !== '휴무' &&
    lastEnd !== null &&
    nowMinutes >= lastEnd &&
    nextDay
  ) {
    return { key: nextDay.key, autoAdvanced: true, today, lastEndMinutes: lastEnd };
  }
  if (todayDay) return { key: today, autoAdvanced: false, today, lastEndMinutes: lastEnd };
  if (nextDay) return { key: nextDay.key, autoAdvanced: false, today, lastEndMinutes: lastEnd };
  const lastDay = sorted[sorted.length - 1];
  return {
    key: lastDay ? lastDay.key : today,
    autoAdvanced: false,
    today,
    lastEndMinutes: lastEnd,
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
