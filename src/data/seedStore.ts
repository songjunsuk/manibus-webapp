import type {
  Deadline,
  DispatchDay,
  DispatchDetailRow,
  LeaveRequest,
  MaintenanceRequest,
  MyDay,
  Notice,
  Profile,
  RouteName,
  ShiftType,
} from '../types';
import { ROUTE_NAMES } from '../types';
import { SEED_DISPATCH } from './seedDispatch';

/**
 * 로컬(데모) 모드에서 처음 열었을 때 채워지는 기본 데이터.
 * - 로그인: 아이디는 각자 이름, 초기 비밀번호는 모두 0000
 *   · 배차표(2026-12-29~31 밴드 승무지시서)에 있는 모든 기사님 실명으로 로그인할 수 있습니다.
 *   · 송준석 / 0000  (9500번 기사님, 고정차 4559호)
 *   · 관리자 / 0000  (배차·정비 관리자 · '배차관리자'로도 로그인 가능)
 * - 각 기사님의 소속 노선은 오늘(12/30) 배차 → 12/31 → 12/29 순으로 가장 최근 배차 노선을 자동 배정합니다.
 *   소속 노선이 없으면 첫 노선(9500번)을 기본으로 씁니다.
 * - 2026-12-30 사용자 승인으로 배차표 전 기사님 실명을 그대로 표시합니다. (마스킹 없음)
 * - 정비 담당자 개인 전화번호 등 민감 정보는 넣지 않습니다.
 * - 2026-12-30 초기 운영 리셋: 마감일·연차/휴무·정비/대차·공지·마감 일정은 모두 비워 둡니다.
 *   (실제 운영하면서 관리자/기사님이 화면에서 등록·신청한 내용만 쌓입니다.)
 */
export const INITIAL_PASSWORD = '0000';

interface DriverSeedRow {
  route: string;
  order: string;
  driver: string;
  car: string;
  shift: string;
  time: string;
}

function isRouteName(value: string): value is RouteName {
  return (ROUTE_NAMES as string[]).includes(value);
}

/** 날짜별 배차표에서 기사님 이름 목록(등장 순)과 최근 배차(노선·차량)를 뽑는다. */
function buildDriverProfiles(): Profile[] {
  const routeOrder =
    SEED_DISPATCH.routeOrder && SEED_DISPATCH.routeOrder.length > 0
      ? SEED_DISPATCH.routeOrder
      : [...ROUTE_NAMES];
  const dates = SEED_DISPATCH.dates ?? [];
  // 오늘(12/30) 기준 → 내일(12/31) → 어제(12/29) 순으로 우선
  const priority = ['2026-12-30', '2026-12-31', '2026-12-29'];
  const orderedDays = [...dates].sort((a, b) => {
    const ia = priority.indexOf(a.key);
    const ib = priority.indexOf(b.key);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const names: string[] = [];
  const latest = new Map<string, { route: RouteName; car: string }>();

  orderedDays.forEach((day) => {
    routeOrder.forEach((route) => {
      const rd = day.routes[route];
      if (!rd) return;
      (['오전', '오후'] as const).forEach((shift) => {
        rd.shifts[shift]?.rows.forEach((row) => {
          if (!names.includes(row.driver)) names.push(row.driver);
          if (!latest.has(row.driver)) {
            latest.set(row.driver, {
              route: isRouteName(route) ? route : '9500번',
              car: row.car.endsWith('호') ? row.car : `${row.car}호`,
            });
          }
        });
      });
    });
  });
  // 고정 근무자 휴무에만 있는 기사님도 계정을 만든다.
  orderedDays.forEach((day) => {
    routeOrder.forEach((route) => {
      const rd = day.routes[route];
      if (!rd) return;
      rd.offDuty.forEach((name) => {
        if (!names.includes(name)) names.push(name);
        if (!latest.has(name)) {
          latest.set(name, { route: isRouteName(route) ? route : '9500번', car: '' });
        }
      });
    });
    day.spOffDuty.forEach((name) => {
      if (!names.includes(name)) names.push(name);
      if (!latest.has(name)) latest.set(name, { route: '9500번', car: '' });
    });
  });

  // 송준석 기사님을 항상 맨 앞에 둔다.
  if (names.includes('송준석')) {
    names.splice(names.indexOf('송준석'), 1);
    names.unshift('송준석');
  }

  return names.map((name, index) => {
    const info = latest.get(name) ?? { route: '9500번' as RouteName, car: '' };
    const isSong = name === '송준석';
    return {
      id: isSong ? 'u-driver-song' : `u-driver-${name}`,
      name,
      employee_no: isSong ? 'M-09503' : `D-${String(index + 1).padStart(3, '0')}`,
      phone: isSong ? '010-****-8415' : undefined,
      role: 'driver',
      route: info.route,
      fixed_car: isSong ? '4559호' : info.car || undefined,
      password_changed: false,
    };
  });
}

/** 기사님 계정 목록 (배차표 전 기사 실명 + 송준석) + 관리자 계정 */
export const DEMO_PROFILES: Profile[] = [
  ...buildDriverProfiles(),
  {
    id: 'u-admin-dispatch',
    name: '관리자',
    employee_no: 'M-00001',
    role: 'admin',
    password_changed: false,
  },
];

/** 로그인 화면 테스트 버튼에 쓸 대표 다른 노선 기사님 (1000번) */
export const SAMPLE_OTHER_DRIVER: Profile | undefined = DEMO_PROFILES.find(
  (p) => p.role === 'driver' && p.name !== '송준석' && p.route === '1000번',
);

export type { DriverSeedRow };

/** 관리자 로그인 시 함께 허용하는 이름 */
export const ADMIN_LOGIN_ALIASES = ['배차관리자'];

/** 기본 마감일: 없음 (전 날짜 열림) */
export const SEED_CLOSED_DATES: Record<string, boolean> = {};

/** 기본 휴무·연차 신청: 없음 */
export const SEED_LEAVES: LeaveRequest[] = [];

/** 기본 정비·대차 신청: 없음 (가짜 대차·완료 알림 없음) */
export const SEED_MAINTENANCE: MaintenanceRequest[] = [];

/** 기본 마감 일정: 없음 (관리자/운영에서 등록) */
export const SEED_DEADLINES: Deadline[] = [];

/** 기본 공지: 없음 */
export const SEED_NOTICES: Notice[] = [];

/**
 * 밴드 승무지시서 상세(`dates`)에서 특정 기사님의 날짜별 배차를 만들어 준다 (송준석 외 기사님 계정용).
 * - 근무일: 노선·순번·차량·회차 시간을 그대로 옮긴다.
 * - 고정 근무자 휴무일: 휴무 카드로 표시한다.
 * - 모든 150명 기사 계정이 본인 배차·회차 종료 시각을 기준으로 동작하도록 한다.
 */
export function buildMyDatesForDriver(name: string, datesOverride?: DispatchDay[]): MyDay[] {
  const result: MyDay[] = [];
  const routeOrder =
    SEED_DISPATCH.routeOrder && SEED_DISPATCH.routeOrder.length > 0
      ? SEED_DISPATCH.routeOrder
      : ['9500번', '1000번', '1400번', '1500번'];
  (datesOverride ?? SEED_DISPATCH.dates ?? []).forEach((day) => {
    let found: { route: string; shift: ShiftType; row: DispatchDetailRow } | null = null;
    let offRoute = '';
    routeOrder.forEach((route) => {
      const rd = day.routes[route];
      if (!rd) return;
      (['오전', '오후'] as const).forEach((shift) => {
        const row = rd.shifts[shift]?.rows.find((r) => r.driver === name);
        if (row) found = { route, shift, row };
      });
      if (rd.offDuty.includes(name) && !offRoute) offRoute = route;
    });
    if (found) {
      const f: { route: string; shift: ShiftType; row: DispatchDetailRow } = found;
      const rd = day.routes[f.route];
      const row = f.row;
      const trips = (rd?.shifts[f.shift]?.tripLabels ?? []).map((label, index) => {
        const trip = row.trips[index];
        if (!trip || !trip.start) return `${label} 없음`;
        // 9500번 공식 평일 시간표가 있으면 회차 종료 시각을 부평 도착(returnArrive)으로 쓴다.
        const end = trip.returnArrive || trip.end;
        return `${label} ${trip.start}${end ? `~${end}` : ''}`;
      });
      result.push({
        key: day.key,
        label: day.label,
        dow: day.dow,
        type: f.shift,
        route: f.route,
        order: row.seq,
        car: row.car.endsWith('호') ? row.car : `${row.car}호`,
        firstStart: row.trips[0]?.start || undefined,
        trips,
        note: '밴드 승무지시서 기준',
      });
    } else if (offRoute || day.spOffDuty.includes(name)) {
      result.push({
        key: day.key,
        label: day.label,
        dow: day.dow,
        type: '휴무',
        route: offRoute || '9500번',
        order: '-',
        car: '-',
        trips: [],
        note: '고정 근무자 휴무',
      });
    }
  });
  return result;
}
