import type {
  DispatchData,
  DispatchDay,
  DispatchDetailRow,
  DispatchRouteDay,
  DispatchRow,
  DispatchShiftDetail,
  DispatchTrip,
  DayRowInput,
  DayRowTrip,
  MyDay,
  ShiftType,
} from '../types';
import { dateKeyToDow, lastTurnaroundDepOf, parseTrip, shortLabel } from './date';

/** 사진 판독·DB dispatches 에서 다루는 노선 (순서 고정) */
export const DAY_ROUTES = ['1000번', '1400번', '1500번', '9500번'] as const;

const ROUTE_ALIASES: Record<string, string> = {
  '9500': '9500번',
  '9500번': '9500번',
  '1000': '1000번',
  '1000번': '1000번',
  '1400': '1400번',
  '1400번': '1400번',
  '1500': '1500번',
  '1500번': '1500번',
};

export function normalizeRouteName(value: unknown): string {
  const key = String(value ?? '').replace(/\s+/g, '').trim();
  return ROUTE_ALIASES[key] ?? '';
}

/** '5:00' → '05:00' · '24:10' 유지 · 빈 값은 '' */
export function normalizeHHMM(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  if (!match) return '';
  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59 || hour > 30) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** 차량번호 표시 형식: '4566' / '4566호' → '4566호' */
export function carWithUnit(car: string): string {
  const raw = String(car ?? '').trim();
  if (!raw || raw === '-') return '-';
  return raw.endsWith('호') ? raw : `${raw}호`;
}

/** 저장·비교용 차량번호: '4566호' → '4566' (숫자만) */
export function normalizeCar(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-') return '-';
  const digits = raw.replace(/[^0-9]/g, '');
  return digits || raw.replace(/\s+/g, '');
}

export function normalizeOrder(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '–') return '-';
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return raw;
  return digits.length === 1 ? `0${digits}` : digits;
}

export function tripNumber(label: string): number {
  const match = String(label ?? '').match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 99;
}

function tripText(trip: DayRowTrip | undefined): string {
  if (!trip || !trip.start) return '';
  return trip.end ? `${trip.start}~${trip.end}` : trip.start;
}

/** 회차 배열 → time_range (첫 출발~마지막 종료) */
export function tripRangeLabel(trips: DayRowTrip[]): string {
  const valid = trips.filter((trip) => Boolean(trip.start));
  if (valid.length === 0) return '';
  const first = valid[0].start;
  const last = valid[valid.length - 1];
  const end = last.end || last.start;
  return `${first}~${end}`;
}

/** 회차 배열 → DB trips 문자열 (예: ['1회차 05:00~06:50', ...]) */
export function tripStrings(trips: DayRowTrip[]): string[] {
  return trips
    .filter((trip) => Boolean(trip.start || trip.end))
    .map((trip) => {
      const range = trip.start && trip.end ? `${trip.start}~${trip.end}` : trip.start || trip.end;
      return `${trip.label} ${range}`.trim();
    });
}

/** DB trips 문자열 → 회차 배열 */
export function parseTripStrings(values: unknown, firstStart?: string | null): DayRowTrip[] {
  const list = Array.isArray(values) ? values : [];
  const trips: DayRowTrip[] = [];
  list.forEach((value, index) => {
    const text = String(value ?? '').trim();
    if (!text) return;
    const { round, time } = parseTrip(text);
    const [rawStart = '', rawEnd = ''] = time.split('~');
    const start = normalizeHHMM(rawStart);
    const end = normalizeHHMM(rawEnd);
    if (!start && !end) return;
    trips.push({ label: round || `${index + 1}회차`, start, end });
  });
  if (trips.length === 0 && firstStart) {
    const start = normalizeHHMM(firstStart);
    if (start) trips.push({ label: '1회차', start, end: '' });
  }
  return trips;
}

function cleanTrips(raw: unknown): DayRowTrip[] {
  const list = Array.isArray(raw) ? raw : [];
  const trips: DayRowTrip[] = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const start = normalizeHHMM(obj.start);
    const end = normalizeHHMM(obj.end);
    if (!start && !end) return;
    const rawLabel = String(obj.label ?? '').trim();
    const label = rawLabel || `${index + 1}회차`;
    trips.push({ label, start, end });
  });
  // 같은 회차가 두 번 오면 첫 번째만 유지
  const seen = new Set<string>();
  const unique = trips.filter((trip) => {
    if (seen.has(trip.label)) return false;
    seen.add(trip.label);
    return true;
  });
  return unique.sort((a, b) => tripNumber(a.label) - tripNumber(b.label));
}

export interface SanitizedRows {
  rows: DayRowInput[];
  dropped: number;
}

/**
 * AI 응답·외부 입력을 배차 행 배열로 정리한다.
 * - 노선·오전/오후 이외의 값, 기사명이 빈 행은 버린다. (안전 가드)
 * - 같은 노선·근무·순번 행이 두 번 오면 하나만 남긴다.
 */
export function sanitizeDayRows(raw: unknown): SanitizedRows {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { rows?: unknown }).rows)
      ? ((raw as { rows: unknown[] }).rows)
      : [];
  const byKey = new Map<string, DayRowInput>();
  let dropped = 0;
  source.forEach((item) => {
    if (!item || typeof item !== 'object') {
      dropped += 1;
      return;
    }
    const obj = item as Record<string, unknown>;
    const route = normalizeRouteName(obj.route);
    const shiftRaw = String(obj.shift ?? '').trim();
    const shift: DayRowInput['shift'] | '' =
      shiftRaw === '오전' || shiftRaw === '오후' || shiftRaw === '휴무' || shiftRaw === '대기'
        ? (shiftRaw as DayRowInput['shift'])
        : '';
    const driverName = String(obj.driverName ?? obj.driver ?? obj.driver_name ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!route || !shift || !driverName) {
      dropped += 1;
      return;
    }
    const car = normalizeCar(obj.car);
    const order = normalizeOrder(obj.order ?? obj.order_no ?? obj.seq);
    const trips = cleanTrips(obj.trips);
    const note = String(obj.note ?? '').trim();
    const key = `${route}|${shift}|${order}`;
    if (byKey.has(key)) {
      dropped += 1;
      return;
    }
    byKey.set(key, { route, shift, order, driverName, car, trips, note });
  });
  const rows = Array.from(byKey.values()).sort(
    (a, b) =>
      DAY_ROUTES.indexOf(a.route as (typeof DAY_ROUTES)[number]) -
        DAY_ROUTES.indexOf(b.route as (typeof DAY_ROUTES)[number]) ||
      (a.shift === b.shift ? 0 : a.shift === '오전' ? -1 : 1) ||
      a.order.localeCompare(b.order, 'en', { numeric: true }),
  );
  return { rows, dropped };
}

function collectTripLabels(rows: DayRowInput[]): string[] {
  const labels = new Set<string>();
  rows.forEach((row) => row.trips.forEach((trip) => labels.add(trip.label)));
  return Array.from(labels).sort((a, b) => tripNumber(a) - tripNumber(b));
}

function buildShiftDetail(rows: DayRowInput[]): DispatchShiftDetail {
  const labels = collectTripLabels(rows);
  const detailRows: DispatchDetailRow[] = rows.map((row) => {
    const trips: DispatchTrip[] = labels.map((label) => {
      const found = row.trips.find((trip) => trip.label === label);
      return {
        label,
        start: found?.start ?? '',
        end: found?.end ?? '',
      };
    });
    const texts = trips.map((trip) => tripText(trip));
    return {
      seq: row.order,
      car: normalizeCar(row.car),
      driver: row.driverName,
      t1: texts[0] ?? '',
      t2: texts[1] ?? '',
      t3: texts[2] ?? '',
      trips,
    };
  });
  return { tripLabels: labels, rows: detailRows };
}

/**
 * 사진 판독 행으로 그 날짜의 DispatchDay 를 만든다.
 * - 파싱에 등장한 노선·근무(오전/오후)만 새 행으로 교체한다.
 * - 파싱에 없는 노선·근무는 base(기존 시드/DB) 그대로 둔다.
 * - base 에 있던 고정 근무자 휴무·메모·예비차는 유지한다.
 */
export function buildDispatchDay(
  dateKey: string,
  rows: DayRowInput[],
  base?: DispatchDay,
): DispatchDay {
  const routes: Record<string, DispatchRouteDay> = {};
  if (base?.routes) {
    Object.entries(base.routes).forEach(([route, rd]) => {
      routes[route] = {
        ...rd,
        offDuty: [...(rd.offDuty ?? [])],
        notes: [...(rd.notes ?? [])],
        shifts: { ...(rd.shifts ?? {}) },
      };
    });
  }
  const routeNames = Array.from(new Set(rows.map((row) => row.route)));
  routeNames.forEach((route) => {
    const baseRd = routes[route];
    const rd: DispatchRouteDay = baseRd
      ? { ...baseRd, shifts: { ...(baseRd.shifts ?? {}) } }
      : { route, reserve: '', offDuty: [], notes: [], shifts: {} };
    (['오전', '오후'] as const).forEach((shift) => {
      const shiftRows = rows.filter((row) => row.route === route && row.shift === shift);
      if (shiftRows.length === 0) return;
      const detail = buildShiftDetail(shiftRows);
      // 승무지시서 사진만 있어 회차 시각이 비어 있으면 기존(base) 시각을 그 행 순번에 맞춰 유지한다.
      const baseDetail = baseRd?.shifts?.[shift];
      const parsedHasTrips = shiftRows.some((row) => row.trips.length > 0);
      if (!parsedHasTrips && baseDetail) {
        detail.tripLabels = [...baseDetail.tripLabels];
        detail.rows = detail.rows.map((row) => {
          const baseRow = baseDetail.rows.find(
            (item) => normalizeOrder(item.seq) === normalizeOrder(row.seq),
          );
          if (!baseRow) return row;
          return {
            ...row,
            trips: baseRow.trips.map((trip) => ({ ...trip })),
            t1: baseRow.t1,
            t2: baseRow.t2,
            t3: baseRow.t3 ?? '',
          };
        });
      }
      rd.shifts[shift] = detail;
    });
    // 휴무·대기 행은 고정 근무자 휴무 목록에 이름을 더한다 (기존 목록은 유지)
    const offRows = rows.filter((row) => row.route === route && row.shift === '휴무');
    offRows.forEach((row) => {
      if (!rd.offDuty.includes(row.driverName)) rd.offDuty.push(row.driverName);
    });
    routes[route] = rd;
  });
  return {
    key: dateKey,
    label: shortLabel(dateKey),
    dow: dateKeyToDow(dateKey),
    reserves: { ...(base?.reserves ?? {}) },
    spOffDuty: [...(base?.spOffDuty ?? [])],
    routes,
  };
}

function myDayFromRows(
  dateKey: string,
  rows: DayRowInput[],
  driverName: string,
  day: DispatchDay,
): MyDay | null {
  const working = rows.find(
    (row) => row.driverName === driverName && (row.shift === '오전' || row.shift === '오후'),
  );
  if (working) {
    const shift = working.shift as ShiftType;
    const labels = collectTripLabels(rows.filter((r) => r.route === working.route && r.shift === shift));
    const trips = labels.map((label) => {
      const trip = working.trips.find((item) => item.label === label);
      if (!trip || !trip.start) return `${label} 없음`;
      return `${label} ${trip.start}${trip.end ? `~${trip.end}` : ''}`;
    });
    // 다음 일정 자동 전환 기준: 마지막 회차의 회차지(양재) 출발 시각(trip.end)
    const lastTurnaroundDep = lastTurnaroundDepOf(working.trips);
    return {
      key: dateKey,
      label: shortLabel(dateKey),
      dow: dateKeyToDow(dateKey),
      type: shift,
      route: working.route,
      order: working.order,
      car: carWithUnit(working.car),
      firstStart: working.trips.find((trip) => Boolean(trip.start))?.start || undefined,
      trips,
      ...(lastTurnaroundDep ? { lastTurnaroundDep } : {}),
      note: working.note || '사진 판독 배차표',
    };
  }
  const off = rows.find((row) => row.driverName === driverName && row.shift === '휴무');
  if (off) {
    return {
      key: dateKey,
      label: shortLabel(dateKey),
      dow: dateKeyToDow(dateKey),
      type: '휴무',
      route: off.route,
      order: '-',
      car: '-',
      trips: [],
      note: '고정 근무자 휴무',
    };
  }
  // 이 날짜 배차표에 운행 행이 없고 기존 휴무 명단에 있으면 휴무로 표시
  const offRoute = Object.values(day.routes).find((rd) => rd.offDuty.includes(driverName));
  if (offRoute) {
    return {
      key: dateKey,
      label: shortLabel(dateKey),
      dow: dateKeyToDow(dateKey),
      type: '휴무',
      route: offRoute.route,
      order: '-',
      car: '-',
      trips: [],
      note: '고정 근무자 휴무',
    };
  }
  return null;
}

/**
 * 날짜별 배차 행(overrides)을 DispatchData 에 반영한다.
 * - 해당 날짜의 dates·byDate·myDates 를 새 행으로 교체한다.
 * - overrides 에 없는 날짜는 기존(시드) 그대로 둔다.
 */
export function applyDayRowOverrides(
  data: DispatchData,
  overrides: Record<string, DayRowInput[]>,
  highlightName?: string,
): DispatchData {
  const dates = [...(data.dates ?? [])];
  const byDate: Record<string, DispatchRow[]> = { ...data.byDate };
  let myDates = [...data.myDates];

  Object.entries(overrides).forEach(([dateKey, rows]) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    const index = dates.findIndex((day) => day.key === dateKey);
    const base = index >= 0 ? dates[index] : undefined;
    const day = buildDispatchDay(dateKey, rows, base);
    if (index >= 0) dates[index] = day;
    else dates.push(day);

    byDate[dateKey] = rows
      .filter((row) => row.shift === '오전' || row.shift === '오후')
      .map((row) => ({
        route: row.route,
        order: row.order,
        driver: row.driverName,
        car: normalizeCar(row.car),
        shift: row.shift as ShiftType,
        time: tripRangeLabel(row.trips),
      }));

    if (highlightName) {
      myDates = myDates.filter((item) => item.key !== dateKey);
      const mine = myDayFromRows(dateKey, rows, highlightName, day);
      if (mine) myDates.push(mine);
    }
  });

  dates.sort((a, b) => a.key.localeCompare(b.key));
  myDates = myDates.sort((a, b) => a.key.localeCompare(b.key));
  return { ...data, dates, byDate, myDates };
}

export interface RemovedRowItem {
  route: string;
  shift: ShiftType;
  order: string;
  driver: string;
  car: string;
}

function findBoardRow(day: DispatchDay | undefined, route: string, shift: ShiftType, order: string) {
  const rd = day?.routes?.[route];
  const detail = rd?.shifts?.[shift];
  if (!detail) return null;
  return detail.rows.find((row) => normalizeOrder(row.seq) === normalizeOrder(order)) ?? null;
}

function boardTripsOf(
  day: DispatchDay | undefined,
  route: string,
  shift: ShiftType,
  row: DispatchDetailRow,
): DayRowTrip[] {
  const labels = day?.routes?.[route]?.shifts?.[shift]?.tripLabels ?? row.trips.map((trip) => trip.label);
  return labels
    .map((label, index) => {
      const trip = row.trips[index];
      if (!trip || !trip.start) return null;
      return { label, start: normalizeHHMM(trip.start), end: normalizeHHMM(trip.end) };
    })
    .filter((trip): trip is DayRowTrip => Boolean(trip));
}

export interface DiffItem {
  row: DayRowInput;
  status: 'same' | 'changed' | 'new';
  changes: string[];
  excluded: boolean;
}

export interface DiffResult {
  items: DiffItem[];
  removed: RemovedRowItem[];
  counts: { same: number; changed: number; added: number; removed: number };
}

/**
 * 사진 판독 행과 기존 그 날짜 배차표를 비교한다.
 * 바뀐 차량·기사명·회차 시각을 사람이 읽는 문장으로 돌려준다. (예: '차량 4585호 → 4516호')
 */
export function diffDispatcherDay(baseDay: DispatchDay | undefined, rows: DayRowInput[]): DiffResult {
  // 회차 시각까지 읽은 노선·근무 칸만 시각을 비교한다 (승무지시서 1장만 올린 경우 기존 시각 유지).
  const parsedTripsScopes = new Set(
    rows
      .filter((row) => row.trips.some((trip) => Boolean(trip.start || trip.end)))
      .map((row) => `${row.route}|${row.shift}`),
  );
  const items: DiffItem[] = rows.map((row) => {
    if (row.shift !== '오전' && row.shift !== '오후') {
      return { row, status: baseDay ? 'same' : 'new', changes: [], excluded: false };
    }
    const shift = row.shift;
    const baseRow = findBoardRow(baseDay, row.route, shift, row.order);
    if (!baseDay || !baseRow) {
      return { row, status: 'new', changes: [], excluded: false };
    }
    const changes: string[] = [];
    const baseCar = normalizeCar(baseRow.car);
    const newCar = normalizeCar(row.car);
    if (baseCar !== newCar) changes.push(`차량 ${carWithUnit(baseCar)} → ${carWithUnit(newCar)}`);
    if (baseRow.driver.trim() !== row.driverName.trim()) {
      changes.push(`기사 ${baseRow.driver} → ${row.driverName}`);
    }
    const hasParsedTrips = parsedTripsScopes.has(`${row.route}|${shift}`);
    const oldTrips = hasParsedTrips ? boardTripsOf(baseDay, row.route, shift, baseRow) : [];
    const oldByLabel = new Map(oldTrips.map((trip) => [trip.label, trip]));
    const newByLabel = new Map((hasParsedTrips ? row.trips : []).map((trip) => [trip.label, trip]));
    const labels = Array.from(new Set([...oldByLabel.keys(), ...newByLabel.keys()])).sort(
      (a, b) => tripNumber(a) - tripNumber(b),
    );
    labels.forEach((label) => {
      const oldTrip = oldByLabel.get(label);
      const newTrip = newByLabel.get(label);
      const oldText = tripText(oldTrip);
      const newText = tripText(newTrip);
      if (oldText === newText) return;
      if (!oldTrip) changes.push(`${label} 추가 ${newText || '-'}`);
      else if (!newTrip) changes.push(`${label} 삭제`);
      else changes.push(`${label} ${oldText || '-'} → ${newText || '-'}`);
    });
    return { row, status: changes.length > 0 ? 'changed' : 'same', changes, excluded: false };
  });

  // 판독에 등장한 노선·근무 칸에서만 빠진 기존 행을 찾는다 (판독 못 한 노선은 건드리지 않음)
  const parsedScopes = new Set(items.map((item) => `${item.row.route}|${item.row.shift}`));
  const parsedKeys = new Set(
    rows.map((row) => `${row.route}|${row.shift}|${normalizeOrder(row.order)}`),
  );
  const removed: RemovedRowItem[] = [];
  parsedScopes.forEach((scope) => {
    const [route, shift] = scope.split('|');
    if (shift !== '오전' && shift !== '오후') return;
    const detail = baseDay?.routes?.[route]?.shifts?.[shift as ShiftType];
    if (!detail) return;
    detail.rows.forEach((baseRow) => {
      const key = `${route}|${shift}|${normalizeOrder(baseRow.seq)}`;
      if (parsedKeys.has(key)) return;
      removed.push({
        route,
        shift: shift as ShiftType,
        order: normalizeOrder(baseRow.seq),
        driver: baseRow.driver,
        car: normalizeCar(baseRow.car),
      });
    });
  });

  const counts = {
    same: items.filter((item) => item.status === 'same').length,
    changed: items.filter((item) => item.status === 'changed').length,
    added: items.filter((item) => item.status === 'new').length,
    removed: removed.length,
  };
  return { items, removed, counts };
}
