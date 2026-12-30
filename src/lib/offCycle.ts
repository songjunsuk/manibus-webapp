import type { DispatchDay, LeaveRequest } from '../types';
import { pad2 } from './date';

/**
 * 기사별 3근 1휴(4일 주기) 정기휴무 계산 + 내 휴무·연차 신청/승인 반영 로직.
 * - 기준 휴무일(anchor)로부터 4일마다 정기휴무.
 * - 날짜 차이는 UTC 자정 기준 일수로 계산해 타임존·DST 오차를 없앤다.
 * - 배차표(고정근무자 휴무 / SP 근무자 휴무)에 기록이 있으면 가장 최근 휴무일을
 *   기본 기준일로 자동 추정한다 (송준석은 기본값 2026-12-29).
 */
export const OFF_CYCLE_DAYS = 4;
export const OFF_ANCHOR_STORAGE_PREFIX = 'manibus.offcycle.';

/** 기사별 기본 3근 1휴 기준 휴무일 (배차표 기록과 별개로 아는 값) */
export const DEFAULT_OFF_ANCHORS: Record<string, string> = {
  송준석: '2026-12-29',
};

export type OffAnchorSource = 'saved' | 'default' | 'dispatch' | 'none';

export interface OffAnchorResolution {
  anchor: string | null;
  source: OffAnchorSource;
}

export function offAnchorStorageKey(driverName: string): string {
  return `${OFF_ANCHOR_STORAGE_PREFIX}${driverName}`;
}

/** 저장된 기준일 읽기: null 없음(미설정), '' 해제, 'YYYY-MM-DD' 지정 */
export function readStoredOffAnchor(driverName: string): string | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const raw = localStorage.getItem(offAnchorStorageKey(driverName));
    return raw === null ? undefined : raw;
  } catch {
    return undefined;
  }
}

export function writeStoredOffAnchor(driverName: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(offAnchorStorageKey(driverName), value);
  } catch {
    // 저장이 막힌 환경에서는 조용히 무시
  }
}

/** 'YYYY-MM-DD' → 1970-01-01부터의 UTC 일수. 형식이나 날짜가 틀리면 null. */
export function dateKeyToUtcDay(key: string | null | undefined): number | null {
  if (!key) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.round(ms / 86_400_000);
}

/** 3근 1휴 판정: (대상일 - 기준일) % 4 === 0. 과거·미래 날짜 모두 정확. */
export function isOffCycleDate(anchorKey: string | null | undefined, targetKey: string): boolean {
  const anchor = dateKeyToUtcDay(anchorKey);
  const target = dateKeyToUtcDay(targetKey);
  if (anchor === null || target === null) return false;
  const diff = target - anchor;
  return ((diff % OFF_CYCLE_DAYS) + OFF_CYCLE_DAYS) % OFF_CYCLE_DAYS === 0;
}

/** 배차표의 고정근무자 휴무·SP 근무자 휴무 기록 중 가장 최근(늦은) 휴무일 */
export function inferAnchorFromDispatch(
  driverName: string,
  dates: DispatchDay[] | undefined,
): string | null {
  if (!driverName || !dates || dates.length === 0) return null;
  let latest: string | null = null;
  dates.forEach((day) => {
    let off = (day.spOffDuty ?? []).includes(driverName);
    if (!off) {
      const routes = day.routes ?? {};
      off = Object.keys(routes).some((route) =>
        (routes[route]?.offDuty ?? []).includes(driverName),
      );
    }
    if (off && (!latest || day.key > latest)) latest = day.key;
  });
  return latest;
}

/** 특정 날짜가 배차표에 본인 휴무로 확정되어 있는지 */
export function isDispatchConfirmedOff(
  driverName: string,
  dates: DispatchDay[] | undefined,
  dateKey: string,
): boolean {
  if (!driverName || !dates) return false;
  const day = dates.find((item) => item.key === dateKey);
  if (!day) return false;
  if ((day.spOffDuty ?? []).includes(driverName)) return true;
  const routes = day.routes ?? {};
  return Object.keys(routes).some((route) => (routes[route]?.offDuty ?? []).includes(driverName));
}

/**
 * 기준일 해석:
 * - 저장값 undefined: 저장한 적 없음 → 송준석 기본값 → 배차표 최근 휴무일 → 없음
 * - 저장값 '': 사용자가 해제 → 정기휴무 없음
 * - 저장값 'YYYY-MM-DD': 사용자가 지정한 기준일
 */
export function resolveOffAnchor(
  driverName: string,
  dates: DispatchDay[] | undefined,
  stored: string | null | undefined,
): OffAnchorResolution {
  if (typeof stored === 'string') {
    if (stored.trim() === '') return { anchor: null, source: 'none' };
    if (dateKeyToUtcDay(stored) !== null) return { anchor: stored.trim(), source: 'saved' };
  }
  const fallback = DEFAULT_OFF_ANCHORS[driverName];
  if (fallback) return { anchor: fallback, source: 'default' };
  const inferred = inferAnchorFromDispatch(driverName, dates);
  if (inferred) return { anchor: inferred, source: 'dispatch' };
  return { anchor: null, source: 'none' };
}

export interface OffDayOptions {
  anchor: string | null;
  driverName: string;
  dates?: DispatchDay[];
  /** 로그인 본인의 휴무·연차 신청 내역 */
  myLeaves: LeaveRequest[];
}

export interface OffDayInfo {
  key: string;
  /** 3근 1휴 주기 정기휴무 */
  regular: boolean;
  /** 배차표에 확정된 본인 휴무 */
  dispatchOff: boolean;
  /** 승인된 본인 휴무·연차 */
  approved: LeaveRequest[];
  /** 승인 대기 중인 본인 휴무·연차 */
  pending: LeaveRequest[];
}

export function getOffDayInfo(dateKey: string, opts: OffDayOptions): OffDayInfo {
  const dayLeaves = opts.myLeaves.filter((item) => item.date === dateKey);
  return {
    key: dateKey,
    regular: isOffCycleDate(opts.anchor, dateKey),
    dispatchOff: isDispatchConfirmedOff(opts.driverName, opts.dates, dateKey),
    approved: dayLeaves.filter((item) => item.status === '승인'),
    pending: dayLeaves.filter((item) => item.status === '대기'),
  };
}

export interface OffMonthSummary {
  /** 정기휴무(3근 1휴 주기 + 배차표 확정 휴무) 일수 */
  regularDays: number;
  /** 승인된 휴무·연차가 있는 날 */
  approvedDays: number;
  /** 승인 대기 중인 휴무·연차가 있는 날 */
  pendingDays: number;
}

export function summarizeOffMonth(year: number, month: number, opts: OffDayOptions): OffMonthSummary {
  const daysInMonth = new Date(year, month, 0).getDate();
  let regularDays = 0;
  let approvedDays = 0;
  let pendingDays = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${pad2(month)}-${pad2(day)}`;
    const info = getOffDayInfo(key, opts);
    if (info.regular || info.dispatchOff) regularDays += 1;
    if (info.approved.length > 0) approvedDays += 1;
    if (info.pending.length > 0) pendingDays += 1;
  }
  return { regularDays, approvedDays, pendingDays };
}

/** 달력 배지용 짧은 구분 이름 */
export function shortLeaveKind(kind: string): string {
  if (kind === '대체휴무') return '대체';
  return kind;
}

/** 날짜 상세 한 줄에 들어갈 문구들 (예: ['3근1휴 정기휴무', '연차 승인됨']) */
export function offDayDetailLines(info: OffDayInfo): string[] {
  const lines: string[] = [];
  if (info.regular && info.dispatchOff) lines.push('3근1휴 정기휴무 (배차표 확정)');
  else if (info.regular) lines.push('3근1휴 정기휴무');
  else if (info.dispatchOff) lines.push('배차표 확정 휴무');
  info.approved.forEach((item) => lines.push(`${item.kind} 승인됨`));
  info.pending.forEach((item) => lines.push(`${item.kind} 승인 대기`));
  return lines;
}
