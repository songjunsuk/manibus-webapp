/**
 * 배차표 저장 시 '도미노 변동' 감지 — 순수 모듈 (DB·네트워크 호출 없음 · 2027-01-02 · sw v44)
 *
 * 관리자가 새 배차표를 저장하면, 현재 유효 편성(기본 `dispatchForecast.ts` + 관리자 오버라이드)이
 * 그 날짜에 예상하는 '자리(노선·차량·오전/오후)'와 실제 배차표를 비교해 달라진 점을 모은다.
 *
 * 감지 항목
 *  - replace      : 편성이 고정으로 예상한 자리를 미등록 신규 이름(또는 예비)이 채움
 *                   → 한 건으로 묶어 [원래 주인 고정→예비 + 새 이름 고정] 을 함께 제안한다.
 *  - car          : 고정 기사가 다른 차량으로 이동 (기사↔차량 변동)
 *  - route        : 고정 기사가 다른 노선으로 이동
 *  - shift        : 같은 차량·노선인데 이 날짜의 오전/오후가 예상과 다름 → 첫 근무(오전/오후) 역산
 *  - fixed_to_sp  : 근무 예정이던 고정 기사가 빠지고 다른 고정 기사가 그 자리를 채움 → 예비 후보
 *
 * 노이즈 방지
 *  - 그날 휴무·연차로 빠진 기사(offDuty 명단)의 자리는 정상 SP 대체이므로 건드리지 않는다.
 *  - 편성이 아예 예상하지 않는 자리(휴무 조 차량 등)에 미등록 이름이 근무하는 것은 정상 SP 대체이므로
 *    감지하지 않는다(관리자가 필요하면 '기사 추가'로 직접 등록).
 */
import type { DispatchDay } from '../types';
import {
  CYCLE_ANCHOR_DATE,
  FORECAST_ROUTE_CONFIGS,
  FORECAST_ROUTES,
  getDispatchForecast,
  listEffectiveRoster,
  type DispatchForecast,
  type EffectiveRosterEntry,
  type ForecastRoute,
  type ForecastShift,
} from './dispatchForecast';
import { dateKeyToUtcDay } from './offCycle';
import { carWithUnit, normalizeCar, normalizeRouteName } from './dispatchDay';
import type {
  RosterOverrideInput,
  RosterOverrideMap,
  RosterShift,
} from './rosterOverrides';

export type RosterChangeKind = 'replace' | 'car' | 'route' | 'shift' | 'fixed_to_sp';

export interface RosterChangeItem {
  id: string;
  kind: RosterChangeKind;
  /** 화면에 크게 보여 줄 기사 이름 (새 이름이면 새 이름) */
  driverName: string;
  /** 짧은 종류 배지: 미등록 신규 · 예비→고정 · 차량 · 노선 · 첫 근무 · 고정→예비 */
  label: string;
  summary: string;
  detail: string;
  /** 반영 시 저장할 편성 행들 (replace 는 2건: 원래 주인 예비 + 새 이름 고정) */
  entries: RosterOverrideInput[];
  defaultChecked: boolean;
}

export interface RosterDiffRow {
  route: string;
  shift: string;
  order: string;
  driverName: string;
  car: string;
}

export interface DetectRosterInput {
  /** YYYY-MM-DD */
  date: string;
  /** 그 날짜에 저장된 배차표 행 */
  rows: RosterDiffRow[];
  overrides?: RosterOverrideMap;
  /** 그날 휴무·연차로 빠진 기사 이름 (고정 근무자 휴무 · SP 휴무 · 휴무 행) */
  offDutyNames?: string[];
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function oppositeShift(shift: ForecastShift): ForecastShift {
  return shift === '오전' ? '오후' : '오전';
}

function isForecastRoute(value: string): value is ForecastRoute {
  return (FORECAST_ROUTES as readonly string[]).includes(value);
}

interface WorkingRow {
  routeName: ForecastRoute;
  shift: string;
  driverName: string;
  car: string;
  order: string;
}

/** 노선의 휴무 조별 차량에서 그 차량의 조(0~3)를 찾는다 (기본 편성 기준). 없으면 null */
export function groupOfCar(route: ForecastRoute, car: string): number | null {
  const cfg = FORECAST_ROUTE_CONFIGS[route];
  const norm = normalizeCar(car);
  if (!norm || norm === '-') return null;
  for (const key of Object.keys(cfg.offGroups)) {
    const group = Number(key);
    if (cfg.offGroups[group].includes(norm)) return group;
  }
  return null;
}

/**
 * 그 날짜 · 그 조 · 그 근무로 3근 1휴 8일 주기의 '첫 근무(오전/오후)'를 역산한다.
 * (그날이 그 조의 휴무일이면 역산 불가 → null)
 */
export function deriveFirstShift(
  dateKey: string,
  group: number | null,
  shift: string,
): RosterShift | null {
  if (group === null || !Number.isInteger(group) || group < 0 || group > 3) return null;
  if (shift !== '오전' && shift !== '오후') return null;
  const day = dateKeyToUtcDay(dateKey);
  const anchor = dateKeyToUtcDay(CYCLE_ANCHOR_DATE);
  if (day === null || anchor === null) return null;
  const cycle = mod(day - anchor - group, 8);
  if (cycle === 1 || cycle === 2 || cycle === 3) return shift;
  if (cycle === 5 || cycle === 6 || cycle === 7) return oppositeShift(shift);
  return null;
}

/** 저장된 배차표(DispatchDay)를 감지 입력 행으로 펼친다 */
export function rowsFromDispatchDay(day: DispatchDay | undefined): RosterDiffRow[] {
  if (!day || !day.routes) return [];
  const rows: RosterDiffRow[] = [];
  Object.entries(day.routes).forEach(([route, rd]) => {
    (['오전', '오후'] as const).forEach((shift) => {
      (rd.shifts?.[shift]?.rows ?? []).forEach((r) => {
        rows.push({ route, shift, order: String(r.seq ?? ''), driverName: r.driver, car: r.car });
      });
    });
  });
  return rows;
}

/** 그날 휴무·연차로 빠진 이름들 (SP 휴무 + 노선별 고정 근무자 휴무) */
export function offDutyNamesFromDispatchDay(day: DispatchDay | undefined): string[] {
  if (!day) return [];
  const names: string[] = [];
  (day.spOffDuty ?? []).forEach((name) => names.push(name));
  Object.values(day.routes ?? {}).forEach((rd) => {
    (rd.offDuty ?? []).forEach((name) => names.push(name));
  });
  return [...new Set(names.map((name) => String(name ?? '').trim()).filter(Boolean))];
}

/** 배차표 행 중 휴무 행의 이름들 */
export function offDutyNamesFromRows(rows: RosterDiffRow[]): string[] {
  return [
    ...new Set(
      rows
        .filter((row) => row.shift === '휴무')
        .map((row) => String(row.driverName ?? '').trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * 배차표와 현재 편성을 비교해 편성표에 반영할 변동 후보를 돌려준다.
 * 같은 변동이 두 번 들어가도 id 로 한 번만 남는다.
 */
export function detectRosterChanges(input: DetectRosterInput): RosterChangeItem[] {
  const { date, rows } = input;
  const overrides = input.overrides;
  const offSet = new Set(
    (input.offDutyNames ?? []).map((name) => String(name ?? '').trim()).filter(Boolean),
  );
  const roster = listEffectiveRoster(overrides);
  const rosterByName = new Map<string, EffectiveRosterEntry>(roster.map((entry) => [entry.name, entry]));

  const working: WorkingRow[] = [];
  rows.forEach((row) => {
    const routeName = normalizeRouteName(row.route);
    const shift = String(row.shift ?? '').trim();
    const driverName = String(row.driverName ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    const car = normalizeCar(row.car);
    if (
      (shift !== '오전' && shift !== '오후') ||
      driverName === '' ||
      car === '' ||
      car === '-' ||
      !isForecastRoute(routeName)
    ) {
      return;
    }
    working.push({ routeName, shift, driverName, car, order: String(row.order ?? '').trim() });
  });

  const items: RosterChangeItem[] = [];
  const seen = new Set<string>();
  const push = (item: RosterChangeItem): void => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };

  // 1) 현재 편성(고정)이 이 날짜에 근무한다고 예상하는 자리 (route|car|shift) → 기사명
  const expectedSlot = new Map<string, string>();
  const expectedForecast = new Map<string, DispatchForecast>();
  roster.forEach((entry) => {
    if (entry.status !== '고정' || !entry.route || !entry.car || entry.group === null || !entry.firstShift) {
      return;
    }
    const fc = getDispatchForecast(entry.name, date, entry.route, overrides);
    if (!fc || fc.off || !fc.shift) return;
    expectedForecast.set(entry.name, fc);
    expectedSlot.set(`${entry.route}|${fc.car}|${fc.shift}`, entry.name);
  });

  const workingNames = new Set(working.map((row) => row.driverName));
  const slotKey = (route: string, car: string, shift: string): string => `${route}|${car}|${shift}`;
  const actualBySlot = new Map<string, WorkingRow>();
  working.forEach((row) => {
    actualBySlot.set(slotKey(row.routeName, row.car, row.shift), row);
  });

  // 2) 배차표에 실제로 근무하는 고정 기사: 노선 · 차량 · 첫 근무 변동
  working.forEach((row) => {
    const entry = rosterByName.get(row.driverName);
    if (!entry || entry.status !== '고정') return;
    if (entry.route !== row.routeName) {
      const group = groupOfCar(row.routeName, row.car);
      const firstShift = deriveFirstShift(date, group, row.shift) ?? entry.firstShift;
      push({
        id: `route:${row.driverName}`,
        kind: 'route',
        driverName: row.driverName,
        label: '노선',
        summary: `${entry.route ?? '-'} → ${row.routeName} · ${carWithUnit(row.car)}`,
        detail: `기존 ${entry.route ?? '-'} ${carWithUnit(entry.car ?? '-')} · 조${entry.group ?? '-'} ${entry.firstShift ?? '-'}`,
        entries: [
          {
            driverName: row.driverName,
            status: '고정',
            route: row.routeName,
            car: row.car,
            groupIdx: group,
            firstShift,
          },
        ],
        defaultChecked: group !== null,
      });
      return;
    }
    if (entry.car !== row.car) {
      const group = groupOfCar(row.routeName, row.car) ?? entry.group;
      const firstShift = deriveFirstShift(date, group, row.shift) ?? entry.firstShift;
      const parts = [`차량 ${carWithUnit(entry.car ?? '-')} → ${carWithUnit(row.car)}`];
      if (group !== null && entry.group !== null && group !== entry.group) {
        parts.push(`조 ${entry.group} → ${group}`);
      }
      if (firstShift && entry.firstShift && firstShift !== entry.firstShift) {
        parts.push(`첫 근무 ${entry.firstShift} → ${firstShift}`);
      }
      push({
        id: `car:${row.driverName}`,
        kind: 'car',
        driverName: row.driverName,
        label: '차량',
        summary: parts.join(' · '),
        detail: `${row.routeName} ${row.shift} ${row.order}번 배차`,
        entries: [
          {
            driverName: row.driverName,
            status: '고정',
            route: row.routeName,
            car: row.car,
            groupIdx: group,
            firstShift,
          },
        ],
        defaultChecked: true,
      });
      return;
    }
    const fc = expectedForecast.get(row.driverName);
    if (fc && fc.shift && fc.shift !== row.shift) {
      const firstShift = deriveFirstShift(date, entry.group, row.shift);
      if (firstShift && firstShift !== entry.firstShift) {
        push({
          id: `shift:${row.driverName}`,
          kind: 'shift',
          driverName: row.driverName,
          label: '첫 근무',
          summary: `첫 근무 ${entry.firstShift ?? '-'} → ${firstShift}`,
          detail: `${row.routeName} ${carWithUnit(row.car)} · 예상 ${fc.shift} → 배차표 ${row.shift}`,
          entries: [
            {
              driverName: row.driverName,
              status: '고정',
              route: row.routeName,
              car: row.car,
              groupIdx: entry.group,
              firstShift,
            },
          ],
          defaultChecked: true,
        });
      }
    }
  });

  // 3) 편성이 그 날 근무한다고 예상한 자리를 다른 사람이 채웠을 때
  expectedSlot.forEach((expectedName, key) => {
    const actual = actualBySlot.get(key);
    if (!actual || actual.driverName === expectedName) return;
    const expected = rosterByName.get(expectedName);
    if (!expected || expected.status !== '고정' || !expected.route || !expected.car) return;
    if (offSet.has(expectedName)) return; // 휴무·연차 → 정상 SP 대체
    if (workingNames.has(expectedName)) return; // 다른 자리에서 근무 중 → 2)에서 이동으로 감지

    const actualEntry = rosterByName.get(actual.driverName);
    if (actualEntry && actualEntry.status === '고정') {
      push({
        id: `fixed_to_sp:${expectedName}`,
        kind: 'fixed_to_sp',
        driverName: expectedName,
        label: '고정→예비',
        summary: `고정 → 예비 · ${carWithUnit(expected.car)} 자리를 ${actual.driverName}님이 근무`,
        detail: `${expected.route} ${carWithUnit(expected.car)} · 예상 ${key.split('|')[2]}`,
        entries: [
          {
            driverName: expectedName,
            status: '예비',
            route: expected.route,
            car: expected.car,
            groupIdx: expected.group,
            firstShift: expected.firstShift,
          },
        ],
        defaultChecked: false,
      });
      return;
    }
    if (actualEntry && actualEntry.status === '퇴사') return;
    const group = groupOfCar(actual.routeName, actual.car);
    if (group === null) return;
    const firstShift = deriveFirstShift(date, group, actual.shift);
    if (!firstShift) return;
    const isSp = Boolean(actualEntry && actualEntry.status === '예비');
    push({
      id: `replace:${actual.driverName}`,
      kind: 'replace',
      driverName: actual.driverName,
      label: isSp ? '예비→고정' : '미등록 신규',
      summary: `${actual.routeName} ${carWithUnit(actual.car)} · 조${group} · ${firstShift}`,
      detail: `${expectedName} 고정 → 예비 · ${actual.driverName} ${isSp ? '예비 → 고정' : '미등록 → 고정'}`,
      entries: [
        {
          driverName: expectedName,
          status: '예비',
          route: expected.route,
          car: expected.car,
          groupIdx: expected.group,
          firstShift: expected.firstShift,
        },
        {
          driverName: actual.driverName,
          status: '고정',
          route: actual.routeName,
          car: actual.car,
          groupIdx: group,
          firstShift,
        },
      ],
      defaultChecked: true,
    });
  });

  return items;
}
