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

/** ISO/타임스탬프 문자열을 'M/D HH:MM' 로 짧게 표시 */
export function formatShortDateTime(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
