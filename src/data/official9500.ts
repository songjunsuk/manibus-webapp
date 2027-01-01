import type { DispatchData, DispatchDay, DispatchTrip, MyDay } from '../types';
import { getHoliday } from '../lib/holidays';
import { lastTurnaroundDepOf } from '../lib/date';

/**
 * 9500번 공식 평일 운행시간표 (26.11.16 ~ · 평일 13대 운행) — 사용자 제공 원본 사진 전사.
 * 출처: attachments/2026-12-31/1000021447-ad087298b75c4703beca9b185ba8fc7f.jpg
 *
 * - 각 번(1~13번)의 4회차(오전 1·2회차, 오후 1·2회차)마다
 *   부평→양재 출발/도착, 양재→부평 출발/도착 4개 시각.
 * - 원본에서 도착 칸이 '-' 인 경우(오전 1회차 · 오후 2회차의 부평→양재 도착)는 '' 로 둔다.
 * - 주의: 오후 1회차 7번(부평 18:00 · 양재 20:30 출발)과 8번(부평 17:35 · 양재 20:00 출발)은
 *   번호 순서와 시간 순서가 서로 엇갈린다(원본 주황색 강조 박스).
 * - 배차표의 회차 셀(t1/t2 = 부평 출발 ~ 양재 출발)과 (부평출발, 양재출발) 짝으로 1:1 매칭된다.
 */

export type Official9500Round = '오전 1회차' | '오전 2회차' | '오후 1회차' | '오후 2회차';

export interface Official9500Entry {
  round: Official9500Round;
  /** 번호 (1~13) */
  no: number;
  /** 부평 → 양재 출발 */
  upStart: string;
  /** 부평 → 양재 도착 (원본 '-' 은 '') */
  upArrive: string;
  /** 양재 → 부평 출발 */
  downStart: string;
  /** 양재 → 부평 도착 (부평 최종 도착 · 회차 종료 시각) */
  returnArrive: string;
}

export const OFFICIAL_9500_TITLE = '9500번 운행시간표 (평일 운행)';
export const OFFICIAL_9500_SHORT_TITLE = '9500번 공식 시간표(평일 · 26.11.16~)';
export const OFFICIAL_9500_SUBTITLE = '평일 13대 운행 (26.11.16 ~)';
export const OFFICIAL_9500_FROM = '2026-11-16';
export const OFFICIAL_9500_ROUNDS: Official9500Round[] = [
  '오전 1회차',
  '오전 2회차',
  '오후 1회차',
  '오후 2회차',
];
export const OFFICIAL_9500_NOTES = [
  '첫차·막차 출발시각 엄수!',
  '오후 7·8번 양재 출발시각 체크!',
  '도착시간 이후에 도착!',
];

type RawRow = [no: number, upStart: string, upArrive: string, downStart: string, returnArrive: string];

/** 원본 표 그대로: [번호, 부평출발, 양재도착, 양재출발, 부평도착] */
const OFFICIAL_9500_ROWS: Array<{ round: Official9500Round; rows: RawRow[] }> = [
  {
    round: '오전 1회차',
    rows: [
      [1, '05:00', '-', '06:50', '08:25'],
      [2, '05:10', '-', '07:10', '08:45'],
      [3, '05:30', '-', '07:40', '09:10'],
      [4, '05:50', '-', '08:10', '09:35'],
      [5, '06:10', '-', '08:30', '10:00'],
      [6, '06:30', '-', '08:50', '10:25'],
      [7, '06:50', '-', '09:10', '10:50'],
      [8, '07:10', '-', '09:30', '11:00'],
      [9, '07:30', '-', '09:50', '11:20'],
      [10, '07:50', '-', '10:10', '11:40'],
      [11, '08:10', '-', '10:30', '12:00'],
      [12, '08:30', '-', '10:50', '12:20'],
      [13, '08:50', '-', '11:10', '12:40'],
    ],
  },
  {
    round: '오전 2회차',
    rows: [
      [1, '09:10', '11:10', '11:30', '13:00'],
      [2, '09:30', '11:30', '11:50', '13:20'],
      [3, '09:50', '11:50', '12:10', '13:40'],
      [4, '10:10', '12:10', '12:30', '14:00'],
      [5, '10:40', '12:30', '12:50', '14:20'],
      [6, '11:15', '13:00', '13:20', '14:50'],
      [7, '11:50', '13:35', '13:55', '15:25'],
      [8, '12:30', '14:15', '14:35', '16:25'],
      [9, '13:10', '14:55', '15:15', '17:20'],
      [10, '13:45', '15:35', '15:55', '18:05'],
      [11, '14:20', '16:15', '16:35', '18:50'],
      [12, '14:45', '16:55', '17:15', '19:30'],
      [13, '15:10', '17:20', '17:40', '19:50'],
    ],
  },
  {
    round: '오후 1회차',
    rows: [
      [1, '15:30', '17:40', '18:00', '20:10'],
      [2, '15:50', '18:00', '18:20', '20:30'],
      [3, '16:10', '18:20', '18:40', '20:45'],
      [4, '16:30', '18:40', '19:00', '21:00'],
      [5, '16:50', '19:00', '19:20', '21:15'],
      [6, '17:10', '19:20', '19:40', '21:30'],
      // 주의: 7번(18:00 · 20:30 출발)과 8번(17:35 · 20:00 출발)은 시간 순서가 엇갈린다.
      [7, '18:00', '20:10', '20:30', '22:10'],
      [8, '17:35', '19:40', '20:00', '21:40'],
      [9, '18:35', '20:30', '20:50', '22:30'],
      [10, '19:10', '20:50', '21:10', '22:45'],
      [11, '19:40', '21:10', '21:30', '23:00'],
      [12, '20:10', '21:30', '21:50', '23:15'],
      [13, '20:30', '21:50', '22:10', '23:30'],
    ],
  },
  {
    round: '오후 2회차',
    rows: [
      [1, '20:50', '-', '22:30', '23:50'],
      [2, '21:10', '-', '22:50', '24:10'],
      [3, '21:30', '-', '23:10', '24:30'],
      [4, '21:50', '-', '23:30', '24:45'],
      [5, '22:10', '-', '23:50', '25:00'],
      [6, '22:35', '-', '24:10', '25:20'],
      [7, '23:00', '-', '24:30', '25:40'],
    ],
  },
];

export const OFFICIAL_9500_WEEKDAY: Official9500Entry[] = OFFICIAL_9500_ROWS.flatMap(({ round, rows }) =>
  rows.map(([no, upStart, upArrive, downStart, returnArrive]) => ({
    round,
    no,
    upStart,
    upArrive: upArrive === '-' ? '' : upArrive,
    downStart,
    returnArrive,
  })),
);

/** 원본 표(도착 '-' 포함)를 그대로 보여 줄 때 쓰는 값 */
export function official9500UpArriveText(entry: Official9500Entry): string {
  return entry.upArrive || '-';
}

/** 'H:MM' → 'HH:MM' (배차표 데이터와 같은 2자리 형식) */
function normalizeHm(value: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

const OFFICIAL_9500_LUT = new Map<string, Official9500Entry>();
OFFICIAL_9500_WEEKDAY.forEach((entry) => {
  OFFICIAL_9500_LUT.set(`${entry.upStart}~${entry.downStart}`, entry);
});

/** 배차표 회차(부평 출발 ~ 양재 출발)에 해당하는 공식 시간표 줄 */
export function lookupOfficial9500(upStart: string, downStart: string): Official9500Entry | undefined {
  const a = normalizeHm(upStart);
  const b = normalizeHm(downStart);
  if (!a || !b) return undefined;
  return OFFICIAL_9500_LUT.get(`${a}~${b}`);
}

/** 양재 도착 시각이 원본 '-' 인 회차의 추정 도착 시각 (양재 출발 20분 전 · 원본 턴어라운드 20분 기준) */
export const OFFICIAL_9500_TURNAROUND_MIN = 20;

/** 'YYYY-MM-DD' 가 평일(월~금)인지 */
export function isWeekdayDateKey(dateKey: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return false;
  const dow = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getDay();
  return dow >= 1 && dow <= 5;
}

/**
 * 공식 평일 시간표를 적용할 날짜인지 (평일이면서 법정공휴일이 아닌 날 · 26.11.16 시행 이후)
 * - 평일(월~금)이라도 신정(1/1)·설날·추석 같은 공휴일에는 휴일 배차표(운행 대수·시각이 다름)가 따로 나온다.
 * - 휴일 배차표의 (부평 출발, 양재 출발) 짝이 우연히 평일 공식 시간표와 겹치면(예: 1/1 05:00~06:50)
 *   평일 기준 양재 도착·부평 도착 시각이 잘못 덮어씌워지므로, 공휴일에는 적용하지 않는다.
 */
export function isOfficial9500Applicable(dateKey: string): boolean {
  if (dateKey < OFFICIAL_9500_FROM) return false;
  if (!isWeekdayDateKey(dateKey)) return false;
  if (getHoliday(dateKey)) return false;
  return true;
}

/**
 * 배차표 데이터(DispatchData)의 9500번 평일 회차에 공식 시간표의
 * 양재 도착(upArrive) · 부평 도착(returnArrive)을 채워 넣는다 (제자리 수정).
 * - 배차표 회차의 (부평 출발, 양재 출발) 짝이 공식 시간표와 일치할 때만 채운다.
 * - myDates(기사 본인 일정)의 회차 문자열도 부평 도착 기준 종료 시각으로 다시 만든다.
 */
export function applyOfficial9500ToDispatch(data: DispatchData, driverName?: string): DispatchData {
  const dates = data.dates ?? [];
  dates.forEach((day) => {
    if (!isOfficial9500Applicable(day.key)) return;
    const rd = day.routes?.['9500번'];
    if (!rd) return;
    (['오전', '오후'] as const).forEach((shift) => {
      const detail = rd.shifts?.[shift];
      if (!detail) return;
      detail.rows.forEach((row) => {
        row.trips.forEach((trip) => {
          enrichTrip(trip);
        });
      });
    });
  });
  if (driverName) {
    data.myDates = enrichMyDatesFor9500(data.myDates ?? [], dates, driverName);
  }
  return data;
}

export function enrichTrip(trip: DispatchTrip): boolean {
  if (!trip || !trip.start || !trip.end) return false;
  if (trip.returnArrive) return true;
  const entry = lookupOfficial9500(trip.start, trip.end);
  if (!entry) return false;
  trip.upArrive = entry.upArrive;
  trip.returnArrive = entry.returnArrive;
  trip.officialRound = entry.round;
  trip.officialNo = entry.no;
  return true;
}

/** 기사 본인 일정(myDates)의 9500번 회차 문자열을 부평 출발~부평 도착(returnArrive)으로 다시 만든다. */
export function enrichMyDatesFor9500(
  myDates: MyDay[],
  dates: DispatchDay[] | undefined,
  driverName: string,
): MyDay[] {
  if (!dates || dates.length === 0) return myDates;
  return myDates.map((day) => {
    if (day.route !== '9500번') return day;
    if (day.type !== '오전' && day.type !== '오후') return day;
    if (!isOfficial9500Applicable(day.key)) return day;
    const board = dates.find((d) => d.key === day.key);
    const detail = board?.routes?.['9500번']?.shifts?.[day.type];
    if (!detail) return day;
    const row = detail.rows.find((r) => r.driver === driverName);
    if (!row) return day;
    if (!row.trips.some((trip) => Boolean(trip.returnArrive))) return day;
    const trips = detail.tripLabels.map((label, index) => {
      const trip = row.trips[index];
      if (!trip || !trip.start) return `${label} 없음`;
      const end = trip.returnArrive || trip.end;
      return `${label} ${trip.start}${end ? `~${end}` : ''}`;
    });
    // trips 끝 시각은 부평 도착(returnArrive)이지만, 다음 일정 자동 전환 기준은 마지막 회차 양재 출발(trip.end)+2시간이다.
    const lastTurnaroundDep = lastTurnaroundDepOf(row.trips);
    return { ...day, trips, ...(lastTurnaroundDep ? { lastTurnaroundDep } : {}) };
  });
}

/** 특정 회차의 부평→양재 도착 시각(분). 원본 '-' 이면 양재 출발 20분 전으로 추정. */
export function estimateUpArriveMinutes(
  startHm: string,
  upArriveHm: string | undefined,
  downStartHm: string,
): { minutes: number; estimated: boolean } {
  const toMin = (v: string): number => {
    const [h, m] = String(v || '').split(':').map((x) => parseInt(x, 10));
    if (Number.isNaN(h) || Number.isNaN(m)) return 0;
    return h * 60 + m;
  };
  const start = toMin(startHm);
  const down = toMin(downStartHm);
  if (upArriveHm) {
    let up = toMin(upArriveHm);
    if (up <= start) up += 1440;
    return { minutes: up, estimated: false };
  }
  // 원본에 도착 시각이 없으면: 양재 출발 20분 전(턴어라운드 20분)을 양재 도착으로 본다.
  let up = down - OFFICIAL_9500_TURNAROUND_MIN;
  if (up <= start) up += 1440;
  return { minutes: up, estimated: true };
}
