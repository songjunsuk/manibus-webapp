import type {
  DispatchDay,
  DispatchDetailRow,
  DispatchShiftDetail,
  DispatchTrip,
  MyDay,
  ShiftType,
} from '../types';
import { carWithUnit, normalizeCar, normalizeOrder, parseTripStrings } from './dispatchDay';
import { lastTurnaroundDepOf } from './date';

/**
 * 기사모드 '내 화면·내 알람만 임시 순번 변경' (2027-01-02 추가 · sw v41)
 *
 * - 기사끼리 합의로 그날 하루 순번(시간·회차)을 서로 바꿔 운행할 때, 본인 화면에 보이는
 *   배차 카드와 앱 안 출발 알람만 상대 순번으로 바꿔 보여 준다.
 * - DB(dispatches)·다른 기사 화면·관리자 화면은 건드리지 않는다. localStorage 전용.
 * - 두 가지 방식:
 *   · time_only ('순번·시간만'): 차량번호는 본인 원래 차 유지, 순번·시간·회차·교대조만 상대 것
 *   · with_car  ('차량까지 같이'): 차량번호까지 상대 것으로 교체
 * - 앱이 꺼졌을 때 오는 서버 푸시(dispatch-alarm)는 원래 배차 기준이므로, 화면·로컬 알람에만 적용한다.
 */

export const PERSONAL_ORDER_SWAP_STORAGE_KEY = 'manibus.personalOrderSwap.v1';

export type OrderSwapMode = 'time_only' | 'with_car';

/** 이 날짜·이 기사에게 적용할 임시 순번 변경 한 건 (localStorage 레코드 값) */
export interface PersonalOrderSwap {
  /** YYYY-MM-DD */
  date: string;
  driverName: string;
  partnerName: string;
  /** 같은 노선명 (예: '9500번') */
  partnerRoute: string;
  partnerShift: ShiftType;
  partnerOrder: string;
  /** 표시용 차량번호 (예: '4585호') */
  partnerCar: string;
  /** 상대 순번의 첫 출발~끝 (예: '14:00~21:15') */
  partnerTimeRange: string;
  /** 상대 순번의 첫 출발 시각 HH:MM */
  partnerFirstStart: string;
  partnerTrips: DispatchTrip[];
  mode: OrderSwapMode;
  savedAt: string;
}

/** 임시 변경이 적용된 배차 객체에 함께 붙는 표시용 메타 */
export interface PersonalSwapMeta {
  originalOrder: string;
  originalCar: string;
  swappedWith: string;
  swapMode: OrderSwapMode;
  /** 상대 순번의 첫 출발~끝 (참고용) */
  timeRange?: string;
}

/** 임시 변경을 적용할 수 있는 배차 항목(MyDay 와 같은 모양) */
export interface SwapableEntry {
  type: string;
  order: string;
  car: string;
  firstStart?: string;
  trips: string[];
  route?: string;
  lastTurnaroundDep?: string;
}

/** 순번 변경 시트에 보여 줄 같은 노선 기사 한 명 */
export interface SwapCandidate {
  name: string;
  route: string;
  shift: ShiftType;
  order: string;
  car: string;
  firstStart: string;
  timeRange: string;
  trips: DispatchTrip[];
}

export type PersonalSwapMap = Record<string, PersonalOrderSwap>;

export interface SwapStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function personalSwapKey(driverName: string, date: string): string {
  return `${driverName}::${date}`;
}

function defaultStorage(): SwapStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function normalizeTrip(raw: unknown): DispatchTrip | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const label = String(obj.label ?? '').trim();
  const start = String(obj.start ?? '').trim();
  const end = String(obj.end ?? '').trim();
  if (!label && !start && !end) return null;
  const trip: DispatchTrip = { label: label || '1회차', start, end };
  if (typeof obj.upArrive === 'string' && obj.upArrive.trim()) trip.upArrive = obj.upArrive.trim();
  if (typeof obj.returnArrive === 'string' && obj.returnArrive.trim()) {
    trip.returnArrive = obj.returnArrive.trim();
  }
  if (typeof obj.officialRound === 'string' && obj.officialRound.trim()) {
    trip.officialRound = obj.officialRound.trim();
  }
  if (typeof obj.officialNo === 'number' && Number.isFinite(obj.officialNo)) {
    trip.officialNo = obj.officialNo;
  }
  return trip;
}

function normalizeHhmm(value: unknown): string {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  if (!match) return '';
  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59 || hour > 30) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** 저장·복원 시 레코드 한 건을 안전하게 정리한다. 필수 값이 빠지면 null. */
export function sanitizePersonalSwap(raw: unknown): PersonalOrderSwap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const date = String(obj.date ?? '').trim();
  const driverName = String(obj.driverName ?? '').trim();
  const partnerName = String(obj.partnerName ?? '').trim();
  const partnerRoute = String(obj.partnerRoute ?? '').trim();
  const partnerShift: ShiftType | null =
    obj.partnerShift === '오전' || obj.partnerShift === '오후' ? obj.partnerShift : null;
  const partnerOrder = normalizeOrder(obj.partnerOrder ?? '');
  if (!date || !driverName || !partnerName || !partnerRoute || !partnerShift) return null;
  if (partnerName === driverName) return null;
  if (!partnerOrder || partnerOrder === '-') return null;
  const tripsRaw = Array.isArray(obj.partnerTrips) ? obj.partnerTrips : [];
  const partnerTrips = tripsRaw.map(normalizeTrip).filter((t): t is DispatchTrip => Boolean(t));
  if (partnerTrips.length === 0) return null;
  const partnerCar = carWithUnit(String(obj.partnerCar ?? ''));
  if (!partnerCar || partnerCar === '-') return null;
  const mode: OrderSwapMode = obj.mode === 'with_car' ? 'with_car' : 'time_only';
  const firstFromTrips = partnerTrips.find((t) => Boolean(t.start))?.start ?? '';
  const partnerFirstStart = normalizeHhmm(obj.partnerFirstStart) || firstFromTrips;
  const partnerTimeRange = String(obj.partnerTimeRange ?? '').trim();
  const savedAt = String(obj.savedAt ?? '').trim();
  return {
    date,
    driverName,
    partnerName,
    partnerRoute,
    partnerShift,
    partnerOrder,
    partnerCar,
    partnerTimeRange,
    partnerFirstStart,
    partnerTrips,
    mode,
    savedAt,
  };
}

/** localStorage 에서 모든 기사의 임시 순번 변경을 읽는다. 깨진 값은 버린다. */
export function loadPersonalSwaps(storage?: SwapStorage | null): PersonalSwapMap {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return {};
  try {
    const raw = s.getItem(PERSONAL_ORDER_SWAP_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: PersonalSwapMap = {};
    Object.values(parsed as Record<string, unknown>).forEach((value) => {
      const swap = sanitizePersonalSwap(value);
      if (swap) out[personalSwapKey(swap.driverName, swap.date)] = swap;
    });
    return out;
  } catch {
    return {};
  }
}

function writeSwaps(map: PersonalSwapMap, s: SwapStorage | null): void {
  if (!s) return;
  try {
    s.setItem(PERSONAL_ORDER_SWAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 저장 공간 부족·차단 시 무시
  }
}

/** 전체 맵을 localStorage 에 그대로 저장한다(서버 병합 결과 반영용). */
export function savePersonalSwaps(map: PersonalSwapMap, storage?: SwapStorage | null): void {
  const s = storage === undefined ? defaultStorage() : storage;
  writeSwaps(map, s);
}

/** 임시 순번 변경 한 건을 저장하고 전체 맵을 돌려준다. */
export function savePersonalSwap(
  swap: PersonalOrderSwap,
  storage?: SwapStorage | null,
): PersonalSwapMap {
  const s = storage === undefined ? defaultStorage() : storage;
  const clean = sanitizePersonalSwap(swap);
  const current = loadPersonalSwaps(s);
  if (!clean) return current;
  const next: PersonalSwapMap = {
    ...current,
    [personalSwapKey(clean.driverName, clean.date)]: clean,
  };
  writeSwaps(next, s);
  return next;
}

/** 이 기사·날짜의 임시 순번 변경을 지우고(원래 배차로 복원) 전체 맵을 돌려준다. */
export function removePersonalSwap(
  driverName: string,
  date: string,
  storage?: SwapStorage | null,
): PersonalSwapMap {
  const s = storage === undefined ? defaultStorage() : storage;
  const next = { ...loadPersonalSwaps(s) };
  delete next[personalSwapKey(driverName, date)];
  writeSwaps(next, s);
  return next;
}

export function getPersonalSwap(
  swaps: PersonalSwapMap | undefined,
  driverName: string,
  date: string,
): PersonalOrderSwap | undefined {
  if (!swaps || !driverName) return undefined;
  return swaps[personalSwapKey(driverName, date)];
}

/**
 * 로그인·스냅샷 새로고침 시 서버(personal_order_swaps)의 내 행을 localStorage 와 병합한다.
 * - 이 기사님(driverName)의 로컬 항목은 서버 상태로 교체한다(다른 기기에서 되돌린 것도 반영).
 * - 같은 기기를 쓰는 다른 기사님 항목은 그대로 둔다.
 */
export function mergePersonalSwaps(
  local: PersonalSwapMap,
  driverName: string,
  dbRecords: PersonalOrderSwap[],
): PersonalSwapMap {
  const next: PersonalSwapMap = {};
  Object.entries(local ?? {}).forEach(([key, swap]) => {
    if (swap && swap.driverName !== driverName) next[key] = swap;
  });
  (dbRecords ?? []).forEach((rec) => {
    if (!rec || rec.driverName !== driverName) return;
    next[personalSwapKey(rec.driverName, rec.date)] = rec;
  });
  return next;
}

/**
 * 백그라운드 푸시(dispatch-alarm)가 읽는 trips 문자열 배열.
 * dispatches.trips 와 같은 형식('2회차 14:30~16:55')으로, 출발 시각이 있는 회차만 담는다.
 */
export function swapAlarmTrips(partnerTrips: DispatchTrip[]): string[] {
  return (partnerTrips ?? [])
    .filter((trip) => Boolean(trip && trip.start))
    .map((trip, index) => {
      const label = trip.label || `${index + 1}회차`;
      return `${label} ${trip.start}${trip.end ? `~${trip.end}` : ''}`;
    });
}

/** public.personal_order_swaps 한 행 (본인 전용 · 원본 dispatches 는 건드리지 않는다) */
export interface PersonalOrderSwapRow {
  user_id: string;
  service_date: string;
  route: string;
  order_no: number;
  shift: string;
  car: string;
  time_range: string;
  first_start: string;
  trips: string[];
  partner_name: string;
  mode: OrderSwapMode;
}

/** DB 조회 결과 행(updated_at 포함) */
export interface PersonalOrderSwapDbRow {
  user_id?: string;
  service_date: string;
  route: string;
  order_no: number | string | null;
  shift: string | null;
  car: string | null;
  time_range: string | null;
  first_start: string | null;
  trips: string[] | null;
  partner_name: string | null;
  mode: string | null;
  updated_at?: string | null;
}

/**
 * 저장 레코드 → personal_order_swaps 행.
 * car 는 "그날 내가 실제로 타는 차" — '차량까지 같이'면 상대 차, '순번·시간만'이면 본인 원래 차.
 */
export function buildPersonalOrderSwapRow(
  swap: PersonalOrderSwap,
  ownCar: string,
  userId: string,
): PersonalOrderSwapRow {
  const digits = String(swap.partnerOrder ?? '').replace(/[^0-9]/g, '');
  const orderNum = digits ? parseInt(digits, 10) : Number.NaN;
  const ownDisplay = carWithUnit(ownCar);
  const effectiveCar = swap.mode === 'with_car' ? swap.partnerCar : ownDisplay !== '-' ? ownDisplay : swap.partnerCar;
  return {
    user_id: userId,
    service_date: swap.date,
    route: swap.partnerRoute,
    order_no: Number.isFinite(orderNum) ? orderNum : 0,
    shift: swap.partnerShift,
    car: effectiveCar,
    time_range: swap.partnerTimeRange,
    first_start: swap.partnerFirstStart,
    trips: swapAlarmTrips(swap.partnerTrips),
    partner_name: swap.partnerName,
    mode: swap.mode,
  };
}

/**
 * personal_order_swaps 행 → 저장 레코드 (다른 기기에서도 같은 화면·알람이 되도록 복원).
 * - trips 문자열은 parseTripStrings 로 회차(DispatchTrip[])로 되돌린다.
 */
export function personalOrderSwapFromRow(
  row: PersonalOrderSwapDbRow,
  driverName: string,
): PersonalOrderSwap | null {
  if (!row || !driverName) return null;
  const shift: ShiftType | null = row.shift === '오전' || row.shift === '오후' ? row.shift : null;
  if (!shift) return null;
  const date = String(row.service_date ?? '').slice(0, 10);
  const partnerName = String(row.partner_name ?? '').trim();
  const partnerRoute = String(row.route ?? '').trim();
  if (!date || !partnerName || !partnerRoute) return null;
  const tripTexts = Array.isArray(row.trips)
    ? row.trips.map((value) => String(value ?? '').trim()).filter(Boolean)
    : [];
  const partnerTrips: DispatchTrip[] = parseTripStrings(tripTexts, row.first_start ?? undefined).map(
    (trip) => ({ label: trip.label, start: trip.start, end: trip.end }),
  );
  return sanitizePersonalSwap({
    date,
    driverName,
    partnerName,
    partnerRoute,
    partnerShift: shift,
    partnerOrder: row.order_no ?? '-',
    partnerCar: row.car ?? '',
    partnerTimeRange: row.time_range ?? '',
    partnerFirstStart: row.first_start ?? '',
    partnerTrips,
    mode: row.mode === 'with_car' ? 'with_car' : 'time_only',
    savedAt: String(row.updated_at ?? ''),
  });
}

/** 상대 순번의 회차(DispatchTrip[]) → 내 화면 회차 문자열(예: '2회차 14:00~20:30') */
export function partnerTripsToMyDayTrips(partnerTrips: DispatchTrip[]): string[] {
  return (partnerTrips ?? [])
    .map((trip, index) => ({ trip, index }))
    .filter(({ trip }) => Boolean(trip && (trip.start || trip.end)))
    .map(({ trip, index }) => {
      const label = trip.label || `${index + 1}회차`;
      if (!trip.start) return `${label} 없음`;
      // 9500번 공식 시간표가 있으면 trips 끝 시각은 부평 도착(returnArrive)으로 맞춘다(myDates 와 동일).
      const end = trip.returnArrive || trip.end;
      return `${label} ${trip.start}${end ? `~${end}` : ''}`;
    });
}

/**
 * 본인 배차 항목(MyDay)에 임시 순번 변경을 적용한 새 객체를 돌려준다.
 * - 원본 entry 는 mutate 하지 않는다.
 * - 공통 교체: type(교대조) · order · firstStart · trips · lastTurnaroundDep · route
 * - mode === 'time_only': 차량(car)은 본인 원래 차 유지
 * - mode === 'with_car' : 차량까지 상대 차로 교체
 */
export function applyPersonalSwapToEntry<T extends SwapableEntry>(
  entry: T,
  swap: PersonalOrderSwap,
): T & PersonalSwapMeta {
  const trips = partnerTripsToMyDayTrips(swap.partnerTrips);
  const firstStart =
    swap.partnerFirstStart || swap.partnerTrips.find((t) => Boolean(t.start))?.start || undefined;
  const lastTurnaroundDep = lastTurnaroundDepOf(swap.partnerTrips);
  const next = { ...entry } as unknown as Record<string, unknown>;
  delete next.lastTurnaroundDep;
  Object.assign(next, {
    route: swap.partnerRoute || entry.route,
    type: swap.partnerShift,
    order: swap.partnerOrder,
    car: swap.mode === 'with_car' ? swap.partnerCar : entry.car,
    firstStart,
    trips,
    timeRange: swap.partnerTimeRange,
    originalOrder: entry.order,
    originalCar: entry.car,
    swappedWith: swap.partnerName,
    swapMode: swap.mode,
  });
  if (lastTurnaroundDep) next.lastTurnaroundDep = lastTurnaroundDep;
  return next as unknown as T & PersonalSwapMeta;
}

/**
 * 같은 날짜·같은 노선의 오전/오후 운행 기사 목록(본인 제외 · 오전→오후 · 순번순).
 * 순번 변경 시트에서 상대를 고르는 데 쓴다.
 */
export function getSwapCandidates(
  dispatchDay: DispatchDay | undefined,
  route: string,
  driverName: string,
): SwapCandidate[] {
  if (!dispatchDay || !route) return [];
  const rd = dispatchDay.routes?.[route];
  if (!rd) return [];
  const out: SwapCandidate[] = [];
  (['오전', '오후'] as const).forEach((shift) => {
    const detail = rd.shifts?.[shift];
    if (!detail) return;
    detail.rows.forEach((row) => {
      const name = String(row.driver ?? '').trim();
      if (!name || name === driverName) return;
      const trips = row.trips.map((trip) => ({ ...trip }));
      const valid = trips.filter((trip) => Boolean(trip.start));
      const first = valid[0];
      const last = valid[valid.length - 1];
      const firstStart = first?.start ?? '';
      const lastEnd = last ? last.returnArrive || last.end || last.start : '';
      const timeRange = firstStart
        ? `${firstStart}${lastEnd && lastEnd !== firstStart ? `~${lastEnd}` : ''}`
        : '';
      out.push({
        name,
        route,
        shift,
        order: normalizeOrder(row.seq),
        car: carWithUnit(row.car),
        firstStart,
        timeRange,
        trips,
      });
    });
  });
  out.sort(
    (a, b) =>
      (a.shift === b.shift ? 0 : a.shift === '오전' ? -1 : 1) ||
      a.order.localeCompare(b.order, 'en', { numeric: true }) ||
      a.name.localeCompare(b.name, 'ko'),
  );
  return out;
}

/** 시트에서 고른 상대·방식으로 저장용 레코드를 만든다. */
export function createPersonalOrderSwap(
  date: string,
  driverName: string,
  partner: SwapCandidate,
  mode: OrderSwapMode,
  savedAt: string = new Date().toISOString(),
): PersonalOrderSwap {
  return {
    date,
    driverName,
    partnerName: partner.name,
    partnerRoute: partner.route,
    partnerShift: partner.shift,
    partnerOrder: partner.order,
    partnerCar: partner.car,
    partnerTimeRange: partner.timeRange,
    partnerFirstStart: partner.firstStart,
    partnerTrips: partner.trips.map((trip) => ({ ...trip })),
    mode,
    savedAt,
  };
}

/**
 * 로컬 출발 알람 계산용: 임시 변경된 날짜의 배차표(DispatchDay)에
 * 내 이름으로 상대 순번의 회차를 가진 행을 넣어 준다.
 * (buildDayAlarms 의 driverTrips 가 내 이름으로 상대 회차를 찾도록)
 * - 원본 dispatchDay 는 mutate 하지 않는다.
 */
export function applyPersonalSwapToDispatchDay(
  dispatchDay: DispatchDay,
  driverName: string,
  swap: PersonalOrderSwap,
): DispatchDay {
  const rd = dispatchDay.routes?.[swap.partnerRoute];
  const shiftDetail = rd?.shifts?.[swap.partnerShift];
  if (!rd || !shiftDetail) return dispatchDay;
  const trips = swap.partnerTrips.map((trip) => ({ ...trip }));
  const texts = trips.map((trip) =>
    trip.start ? (trip.end ? `${trip.start}~${trip.end}` : trip.start) : '',
  );
  const row: DispatchDetailRow = {
    seq: swap.partnerOrder,
    car: normalizeCar(swap.partnerCar),
    driver: driverName,
    t1: texts[0] ?? '',
    t2: texts[1] ?? '',
    t3: texts[2] ?? '',
    trips,
  };
  const hasMine = shiftDetail.rows.some((r) => r.driver === driverName);
  const rows = hasMine
    ? shiftDetail.rows.map((r) => (r.driver === driverName ? row : r))
    : [...shiftDetail.rows, row];
  const nextShift: DispatchShiftDetail = { ...shiftDetail, rows };
  const nextRoute = { ...rd, shifts: { ...rd.shifts, [swap.partnerShift]: nextShift } };
  return {
    ...dispatchDay,
    routes: { ...dispatchDay.routes, [swap.partnerRoute]: nextRoute },
  };
}

/** 내 배차 요약(myDates)에 임시 변경을 적용한 새 배열(원본 유지) */
export function applyPersonalSwapsToMyDates(
  myDates: MyDay[] | undefined,
  driverName: string,
  swaps: PersonalSwapMap | undefined,
): MyDay[] {
  const list = myDates ?? [];
  if (!swaps || !driverName) return list;
  return list.map((day) => {
    if (day.type !== '오전' && day.type !== '오후') return day;
    const swap = getPersonalSwap(swaps, driverName, day.key);
    if (!swap) return day;
    return applyPersonalSwapToEntry(day, swap);
  });
}

/**
 * 로컬 출발 알람(앱이 열려 있을 때) 계산 입력에 임시 변경을 반영한다.
 * - myDates: 본인 배차 항목 교체
 * - dates : 그 날짜 배차표에 내 이름으로 상대 회차 행 추가/교체
 * 원본 스냅샷 객체는 mutate 하지 않는다.
 */
export function applyPersonalSwapsToAlarmInputs(
  myDates: MyDay[] | undefined,
  dispatchDays: DispatchDay[] | undefined,
  driverName: string,
  swaps: PersonalSwapMap | undefined,
): { myDates: MyDay[]; dates: DispatchDay[] } {
  const dates = dispatchDays ?? [];
  if (!swaps || !driverName) return { myDates: myDates ?? [], dates };
  const swappedDates = dates.map((day) => {
    const swap = getPersonalSwap(swaps, driverName, day.key);
    return swap ? applyPersonalSwapToDispatchDay(day, driverName, swap) : day;
  });
  return {
    myDates: applyPersonalSwapsToMyDates(myDates, driverName, swaps),
    dates: swappedDates,
  };
}
