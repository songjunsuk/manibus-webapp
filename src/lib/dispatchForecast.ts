import type { DispatchDay } from '../types';
import { getHoliday } from './holidays';
import { dateKeyToUtcDay } from './offCycle';

/**
 * 9500번 `예상 근무·순번·휴무` — 아직 배차표가 올라오지 않은 날짜용 순수 계산 모듈.
 * (2027-01-02 추가 · sw v42 · DB 쓰기 0건 · 순수 함수만)
 *
 * 규칙은 `work/dispatch-pattern-2m/` 65일 실측(2026-11-01~2027-01-04)에서 검증한 값이다.
 *
 * 1) 평일(정상 운행일) 13대 순환링 — 실측 44/44 = 100%
 *    기준일 2027-01-04(월) 링을 날짜가 하루 지날 때마다 4칸씩 왼쪽으로 굴린다.
 *    V(D)[i] = BASE[(i + 4 × (D − 2027-01-04)) mod 13]
 *    정비·검사로 차가 빠지면 예비차가 같은 순번 자리에 들어올 뿐 순번 번호는 변하지 않는다.
 *
 * 2) 3근 1휴 4일 주기 휴무 조 — 기준일 2026-11-01(일)
 *    (D − 2026-11-01) % 4 === 조 번호 인 날이 그 조의 휴무일.
 *    9500번은 고정 기사 26명이 차량 13대 × 오전/오후로 붙어 있고, 휴무일에는 대체 기사가 같은 차·같은 순번에 들어간다.
 *
 * 3) 주말·공휴일 감차 압축 — 과거 21일 백테스트: 차량·자리 정확 160/195 = 82.1%, ±1칸 195/195 = 100.0%
 *    그날 휴무 조의 차량 3대를 빼고 나머지 10대를 순환링 순서 그대로 1~10번으로 압축한다.
 *    조 2는 4대라서 4559·4566·4574 3대만 감차하고 4721은 운행한다(최근 12/25·1/2 동일).
 *    → 조 2 소속 4721호 기사는 주말·공휴일 조 2 휴무일에 정기 휴무이지만 차는 운행하므로 `운행 가능`으로 표시한다.
 *
 * 4) 개인별 오전/오후 8일 주기 — `3일 근무 → 1일 휴무 → 3일 근무 → 1일 휴무`
 *    휴무 다음 날부터 3일은 firstShift, 그 다음 휴무 뒤 3일은 반대 근무.
 *    26명 각자의 위상은 65일 실측 배차의 오전/오후/휴무와 맞춘 값이다.
 *
 * 9500번 고정 기사 26명이 아니면(타 노선 1000/1400/1500 · 예비/비고정 기사) null 을 돌려주어 기존 동작을 유지한다.
 */

export type ForecastShift = '오전' | '오후';
export type ForecastDayType = 'weekday' | 'weekend' | 'holiday';
export type ForecastCertainty = 'exact' | 'pm1';

export const FORECAST_ROUTE = '9500번';

/** 평일 13대 순환링 기준일 (이 날 13대가 가상순번 1~13 자리에 그대로 들어간다) */
export const RING_ANCHOR_DATE = '2027-01-04';

/** 3근 1휴 4일 주기 기준일 */
export const CYCLE_ANCHOR_DATE = '2026-11-01';

/** 2027-01-04(월) 기준 13대 순환링 (가상순번 1~13) */
export const BASE_RING_9500: readonly string[] = [
  '4602', '4536', '4566', '4603', '4516', '4574', '4591', '4585', '4559', '4707', '4590', '4721', '4541',
];

/** 휴무 조별 차량 (그 날 (D − 2026-11-01) % 4 === 조 번호 인 날이 휴무) */
export const OFF_GROUP_CARS_9500: Record<number, readonly string[]> = {
  0: ['4585', '4602', '4603'],
  1: ['4516', '4536', '4590'],
  2: ['4559', '4566', '4574', '4721'],
  3: ['4541', '4591', '4707'],
};

/**
 * 주말·공휴일 감차 3대. 조 2만 4대라 4559·4566·4574 3대를 감차하고 4721호는 계속 운행한다.
 * (12/25 성탄절·1/2 토요일 실측 동일)
 */
export const WEEKEND_CUT_CARS_9500: Record<number, readonly string[]> = {
  0: ['4585', '4602', '4603'],
  1: ['4516', '4536', '4590'],
  2: ['4559', '4566', '4574'],
  3: ['4541', '4591', '4707'],
};

export interface Fixed9500Driver {
  car: string;
  /** 휴무 조 (0~3). (D − 2026-11-01) % 4 === group 인 날이 휴무 */
  group: number;
  /** 휴무 다음 날부터 3일 동안의 근무(오전/오후) */
  firstShift: ForecastShift;
}

/** 9500번 고정 기사 26명 (차량 13대 × 오전/오후) */
export const FIXED_9500_DRIVERS: Record<string, Fixed9500Driver> = {
  // 조 0 — 4585(석성근·권현태) · 4602(최영현·김대행) · 4603(이수용·배정민)
  석성근: { car: '4585', group: 0, firstShift: '오전' },
  권현태: { car: '4585', group: 0, firstShift: '오후' },
  최영현: { car: '4602', group: 0, firstShift: '오전' },
  김대행: { car: '4602', group: 0, firstShift: '오후' },
  이수용: { car: '4603', group: 0, firstShift: '오전' },
  배정민: { car: '4603', group: 0, firstShift: '오후' },
  // 조 1 — 4516(최준영·조큰빛) · 4536(정진승·신윤환) · 4590(이성은·오경화)
  최준영: { car: '4516', group: 1, firstShift: '오후' },
  조큰빛: { car: '4516', group: 1, firstShift: '오전' },
  정진승: { car: '4536', group: 1, firstShift: '오후' },
  신윤환: { car: '4536', group: 1, firstShift: '오전' },
  이성은: { car: '4590', group: 1, firstShift: '오후' },
  오경화: { car: '4590', group: 1, firstShift: '오전' },
  // 조 2 — 4559(송준석·전진호) · 4566(김철·박국관) · 4574(최남규·김승범) · 4721(김석봉·나경채)
  송준석: { car: '4559', group: 2, firstShift: '오전' },
  전진호: { car: '4559', group: 2, firstShift: '오후' },
  김철: { car: '4566', group: 2, firstShift: '오후' },
  박국관: { car: '4566', group: 2, firstShift: '오전' },
  최남규: { car: '4574', group: 2, firstShift: '오후' },
  김승범: { car: '4574', group: 2, firstShift: '오전' },
  김석봉: { car: '4721', group: 2, firstShift: '오후' },
  나경채: { car: '4721', group: 2, firstShift: '오전' },
  // 조 3 — 4541(유희도·오현준) · 4591(고해창·김성화) · 4707(정기만·신원호)
  유희도: { car: '4541', group: 3, firstShift: '오후' },
  오현준: { car: '4541', group: 3, firstShift: '오전' },
  고해창: { car: '4591', group: 3, firstShift: '오후' },
  김성화: { car: '4591', group: 3, firstShift: '오전' },
  정기만: { car: '4707', group: 3, firstShift: '오후' },
  신원호: { car: '4707', group: 3, firstShift: '오전' },
};

export interface DispatchForecast {
  /** YYYY-MM-DD */
  date: string;
  dayType: ForecastDayType;
  /** 그 날 휴무 조 (0~3) */
  offGroup: number;
  car: string;
  /** 정기 휴무(3근 1휴) */
  off: boolean;
  /** 근무할 때 오전/오후, 휴무면 null */
  shift: ForecastShift | null;
  /** 예상 순번 (평일 1~13 · 주말·공휴일 1~10), 휴무면 null */
  order: number | null;
  /** 조 2 주말·공휴일 휴무일이지만 4721호는 운행 — 기사는 정기 휴무·운행 가능 */
  operable: boolean;
  /** weekday = 실측 100% 일치 / 주말·공휴일 = ±1칸 보정 가능 */
  certainty: ForecastCertainty;
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

/** 그 날 9500번 13대 순환링 (가상순번 1~13 순서). 날짜가 틀리면 null */
export function ring9500ForDate(dateKey: string): string[] | null {
  const day = dateKeyToUtcDay(dateKey);
  const anchor = dateKeyToUtcDay(RING_ANCHOR_DATE);
  if (day === null || anchor === null) return null;
  const shift = mod(4 * (day - anchor), BASE_RING_9500.length);
  const ring: string[] = [];
  for (let i = 0; i < BASE_RING_9500.length; i += 1) {
    ring.push(BASE_RING_9500[(i + shift) % BASE_RING_9500.length]);
  }
  return ring;
}

/** 그 날 종류: 평일(정상 운행) / 주말 / 공휴일 */
export function forecastDayType(dateKey: string): ForecastDayType | null {
  const day = dateKeyToUtcDay(dateKey);
  if (day === null) return null;
  const dow = new Date(day * 86_400_000).getUTCDay();
  if (dow === 0 || dow === 6) return 'weekend';
  if (getHoliday(dateKey)) return 'holiday';
  return 'weekday';
}

/** 그 날 휴무 조 번호 (0~3) */
export function offGroupForDate(dateKey: string): number | null {
  const day = dateKeyToUtcDay(dateKey);
  const anchor = dateKeyToUtcDay(CYCLE_ANCHOR_DATE);
  if (day === null || anchor === null) return null;
  return mod(day - anchor, 4);
}

/**
 * 기사 1명 · 날짜 1개의 9500번 예상 배차.
 * 9500번 고정 기사 26명이 아니면 null.
 */
export function getDispatchForecast(driverName: string, dateKey: string): DispatchForecast | null {
  const fixed = FIXED_9500_DRIVERS[driverName];
  if (!fixed) return null;
  const day = dateKeyToUtcDay(dateKey);
  const cycleAnchor = dateKeyToUtcDay(CYCLE_ANCHOR_DATE);
  const dayType = forecastDayType(dateKey);
  const ring = ring9500ForDate(dateKey);
  const offGroup = offGroupForDate(dateKey);
  if (day === null || cycleAnchor === null || dayType === null || ring === null || offGroup === null) {
    return null;
  }

  const reduced = dayType !== 'weekday';
  const cut = reduced ? WEEKEND_CUT_CARS_9500[offGroup] : [];
  const cycle = mod(day - cycleAnchor - fixed.group, 8);
  const certainty: ForecastCertainty = reduced ? 'pm1' : 'exact';

  // 3근 1휴: 휴무 다음 날을 0으로 본 8일 주기에서 0·4가 휴무
  if (cycle === 0 || cycle === 4) {
    return {
      date: dateKey,
      dayType,
      offGroup,
      car: fixed.car,
      off: true,
      shift: null,
      order: null,
      operable: reduced && !cut.includes(fixed.car),
      certainty,
    };
  }

  const firstBlock = cycle === 1 || cycle === 2 || cycle === 3;
  const shift: ForecastShift = firstBlock
    ? fixed.firstShift
    : fixed.firstShift === '오전'
      ? '오후'
      : '오전';
  const roster = reduced ? ring.filter((car) => !cut.includes(car)) : ring;
  const index = roster.indexOf(fixed.car);
  if (index < 0) {
    // 이론상 없음(감차 차량의 기사는 그날 휴무 조). 안전하게 휴무로 처리한다.
    return {
      date: dateKey,
      dayType,
      offGroup,
      car: fixed.car,
      off: true,
      shift: null,
      order: null,
      operable: false,
      certainty,
    };
  }
  return {
    date: dateKey,
    dayType,
    offGroup,
    car: fixed.car,
    off: false,
    shift,
    order: index + 1,
    operable: false,
    certainty,
  };
}

/**
 * 그 날짜에 9500번 확정 배차표가 이미 있는지 (snapshot.dispatch.dates 기준).
 * 확정 배차표가 있는 날짜는 예상을 겹쳐 보여주지 않고 기존 확정 표시만 쓴다.
 */
export function hasConfirmedDispatchDate(
  dates: DispatchDay[] | undefined,
  dateKey: string,
): boolean {
  if (!dates || dates.length === 0) return false;
  const day = dates.find((item) => item.key === dateKey);
  if (!day) return false;
  const routes = day.routes ?? {};
  if (Object.keys(routes).length === 0) return false;
  return Boolean(routes[FORECAST_ROUTE]);
}

/**
 * 캘린더에 실제로 표시할 예상 배차.
 * - 지난 날짜(dateKey < today)에는 표시하지 않는다.
 * - 확정 배차표(dispatches)가 있는 날짜는 확정 우선 → null.
 * - 9500번 고정 기사 26명이 아니면 null (기존 동작 유지).
 */
export function getActiveForecast(
  driverName: string,
  dateKey: string,
  dates: DispatchDay[] | undefined,
  today: string,
): DispatchForecast | null {
  if (!driverName || !dateKey || dateKey < today) return null;
  if (hasConfirmedDispatchDate(dates, dateKey)) return null;
  return getDispatchForecast(driverName, dateKey);
}

/** 달력 아래 상세 한 줄 문구 */
export function formatForecastDetail(forecast: DispatchForecast): string {
  if (forecast.off) {
    return forecast.operable ? '예상 · 정기 휴무 (운행 가능)' : '예상 · 정기 휴무';
  }
  const note =
    forecast.dayType === 'weekday'
      ? '평일 확정'
      : forecast.dayType === 'weekend'
        ? '주말 ±1칸'
        : '공휴일 ±1칸';
  return `예상 · ${forecast.shift} ${forecast.order}번 (${note})`;
}

export interface ForecastBadge {
  main: string;
  sub?: string;
  tone: 'am' | 'pm' | 'off';
}

/** 달력 칸 안의 짧은 예상 배지 (오전2 · 오후5 · 휴) */
export function formatForecastBadge(forecast: DispatchForecast): ForecastBadge {
  if (forecast.off) {
    return forecast.operable
      ? { main: '휴', sub: '운행가능', tone: 'off' }
      : { main: '휴', tone: 'off' };
  }
  return {
    main: `${forecast.shift === '오전' ? '오전' : '오후'}${forecast.order}`,
    tone: forecast.shift === '오전' ? 'am' : 'pm',
  };
}
