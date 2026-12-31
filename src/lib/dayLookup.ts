import { buildMyDatesForDriver } from '../data/seedStore';
import { dateKeyToDow, parseTrip, shortLabel } from './date';
import { isOffCycleDate } from './offCycle';
import type { DispatchData, DispatchDay, LeaveRequest, MyDay } from '../types';

/**
 * 기사님 홈 '날짜로 내 배차 조회' 공용 로직.
 * - 선택한 날짜의 '본인' 기록만 찾아 한 장의 요약 문자열로 만든다 (다른 기사 정보는 다루지 않음).
 * - 배차표에 없으면 3근 1휴 주기·신청 내역으로 '추정' 참고 문구만 만든다.
 */

/**
 * 선택한 날짜의 본인 하루 배차.
 * - selfName(로그인 본인 이름)이 같으면 myDates 를 우선 사용(그 기사 전용 캐시).
 * - 그다음 밴드 원본 dates 에서 그 기사 기록을 유도하고, 마지막에 평탄 byDate 에서 찾는다.
 * - 다른 기사 이름으로 부를 때는 myDates 를 쓰지 않아 남의 기록이 섞이지 않는다.
 */
export function findMyDayForDate(
  dispatch: DispatchData | null | undefined,
  driverName: string,
  dateKey: string,
  selfName?: string,
): MyDay | null {
  if (!dispatch || !driverName || !dateKey) return null;
  if (selfName && driverName === selfName) {
    const mine = (dispatch.myDates ?? []).find((day) => day.key === dateKey);
    if (mine) return mine;
  }
  if (dispatch.dates && dispatch.dates.length > 0) {
    const derived = buildMyDatesForDriver(driverName, dispatch.dates).find(
      (day) => day.key === dateKey,
    );
    if (derived) return derived;
  }
  const row = (dispatch.byDate?.[dateKey] ?? []).find((item) => item.driver === driverName);
  if (row) {
    return {
      key: dateKey,
      label: shortLabel(dateKey),
      dow: dateKeyToDow(dateKey),
      type: row.shift,
      route: row.route,
      order: row.order,
      car: row.car,
      trips: [],
      note: row.time ? `${row.shift} ${row.time}` : '',
    };
  }
  return null;
}

export interface OwnDaySummary {
  dateKey: string;
  /** 예: 12/29(화) · 9500번 · 오전 순번 06 · 차량 4559호 · 07:05~09:20 */
  line: string;
  /** 회차 상세 (예: 1회차 07:05~09:20 / 2회차 14:10~16:30) 또는 메모 */
  detail: string;
  /** 오전 · 오후 · 휴무 · 대기 등 */
  type: string;
  isOff: boolean;
}

/** 본인 하루 배차 MyDay → 한 줄 요약 + 회차 상세 */
export function summarizeMyDay(day: MyDay): OwnDaySummary {
  const label = `${shortLabel(day.key)}(${day.dow || dateKeyToDow(day.key)})`;
  if (day.type === '휴무' || day.type === '대기') {
    return {
      dateKey: day.key,
      line: `${label} · ${day.type}`,
      detail: day.note && day.note !== '고정 근무자 휴무' ? day.note : '',
      type: day.type,
      isOff: true,
    };
  }
  const orderPart = day.order && day.order !== '-' ? ` 순번 ${day.order}` : '';
  const shiftPart = `${day.type}${orderPart}`.trim();
  const carPart = day.car && day.car !== '-' ? `차량 ${day.car}` : '';
  const firstTrip = day.trips && day.trips.length > 0 ? parseTrip(day.trips[0]).time : '';
  const timePart =
    firstTrip && firstTrip !== '없음' ? firstTrip : day.firstStart ? day.firstStart : '';
  const line = [label, day.route, shiftPart, carPart, timePart].filter(Boolean).join(' · ');
  const tripLines = (day.trips ?? []).filter((trip) => !trip.includes('없음'));
  const detail =
    tripLines.length > 0
      ? `${tripLines.join(' / ')}`
      : day.note && day.note !== '밴드 승무지시서 기준'
        ? day.note
        : '';
  return { dateKey: day.key, line, detail, type: day.type, isOff: false };
}

/**
 * 배차표에 없는 날짜용 참고 문구 (추정임을 명시).
 * - 3근 1휴 주기 + 본인 휴무·연차 신청(승인/대기) 반영
 * 예: '추정: 휴무 (3근 1휴 주기) · 연차 승인됨'
 */
export function estimateDayNote(args: {
  dateKey: string;
  anchor: string | null;
  myLeaves: LeaveRequest[];
  dates?: DispatchDay[];
}): string {
  const { dateKey, anchor } = args;
  const dayLeaves = (args.myLeaves ?? []).filter((item) => item.date === dateKey);
  const approved = dayLeaves.filter((item) => item.status === '승인');
  const pending = dayLeaves.filter((item) => item.status === '대기');
  const parts: string[] = [];
  if (anchor) {
    parts.push(isOffCycleDate(anchor, dateKey) ? '휴무 (3근 1휴 주기)' : '근무 (3근 1휴 주기)');
  }
  approved.forEach((item) => parts.push(`${item.kind} 승인됨`));
  pending.forEach((item) => parts.push(`${item.kind} 승인 대기`));
  if (parts.length === 0) return '';
  return `추정: ${parts.join(' · ')}`;
}
