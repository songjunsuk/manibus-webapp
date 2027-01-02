/**
 * 기사별 편성(인사·편성 관리) 오버라이드 — 순수 모듈 (DB·네트워크 호출 없음 · 2027-01-02 · sw v44)
 *
 * 관리자가 `기사별 편성 관리`에서 기사 1명의 상태(고정/예비/퇴사) · 노선 · 고정 차량 ·
 * 휴무조(0~3) · 첫 근무(오전/오후)를 바꾼 값을 담는다.
 * - 행이 없으면 `dispatchForecast.ts` 의 기본 편성(4개 노선 102명)을 그대로 쓴다.
 * - 퇴사: 과거 배차·정비·연차 기록은 지우지 않고, 예상 근무·로그인·출발 알람에서만 뺀다.
 * - DB 표: public.driver_roster_overrides (driver_name 이 PK)
 */

export type RosterStatus = '고정' | '예비' | '퇴사';
export type RosterShift = '오전' | '오후';

export const ROSTER_STATUSES: readonly RosterStatus[] = ['고정', '예비', '퇴사'];
export const ROSTER_SHIFTS: readonly RosterShift[] = ['오전', '오후'];
export const ROSTER_GROUPS: readonly number[] = [0, 1, 2, 3];
/** 표시·선택 순서는 숫자 오름차순 + 9500번 마지막 (1000 → 1400 → 1500 → 9500 · 2027-01-02 sw v47) */
export const ROSTER_ROUTES: readonly string[] = ['1000번', '1400번', '1500번', '9500번'];

/** 퇴사 처리된 계정으로 로그인했을 때의 안내 문구 */
export const RESIGNED_LOGIN_MESSAGE = '퇴사 처리된 계정이에요.';

export interface RosterOverride {
  driverName: string;
  status: RosterStatus;
  route: string | null;
  car: string | null;
  groupIdx: number | null;
  firstShift: RosterShift | null;
  refDate: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

/** 저장(편집 시트·변동 감지 반영)에 넘기는 입력 */
export interface RosterOverrideInput {
  driverName: string;
  status: RosterStatus;
  route: string | null;
  car: string | null;
  groupIdx: number | null;
  firstShift: RosterShift | null;
}

/** 기사 이름 → 오버라이드 */
export type RosterOverrideMap = Record<string, RosterOverride>;

export interface RosterOverrideDbRow {
  driver_name: string;
  status: string | null;
  route: string | null;
  car: string | null;
  group_idx: number | null;
  first_shift: string | null;
  ref_date: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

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

export function normalizeRosterStatus(value: unknown): RosterStatus {
  const raw = String(value ?? '').trim();
  return raw === '예비' || raw === '퇴사' ? raw : '고정';
}

export function normalizeRosterShift(value: unknown): RosterShift | null {
  const raw = String(value ?? '').trim();
  return raw === '오전' || raw === '오후' ? raw : null;
}

export function normalizeRosterRoute(value: unknown): string | null {
  const key = String(value ?? '').replace(/\s+/g, '').trim();
  return ROUTE_ALIASES[key] ?? null;
}

/** '4559호' · '4559' → '4559' (숫자만). 비면 null */
export function normalizeRosterCar(value: unknown): string | null {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  return digits ? digits : null;
}

export function normalizeRosterGroup(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(n) || n < 0 || n > 3) return null;
  return n;
}

export function normalizeDriverName(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeRosterOverride(
  input: RosterOverrideInput,
  meta?: { refDate?: string | null; updatedBy?: string | null },
): RosterOverride {
  return {
    driverName: normalizeDriverName(input.driverName),
    status: normalizeRosterStatus(input.status),
    route: normalizeRosterRoute(input.route),
    car: normalizeRosterCar(input.car),
    groupIdx: normalizeRosterGroup(input.groupIdx),
    firstShift: normalizeRosterShift(input.firstShift),
    refDate: meta?.refDate ? String(meta.refDate).slice(0, 10) : null,
    updatedBy: meta?.updatedBy ?? null,
  };
}

/** DB 행 → 오버라이드 (이름이 비면 null) */
export function rosterOverrideFromRow(
  row: RosterOverrideDbRow | null | undefined,
): RosterOverride | null {
  if (!row) return null;
  const driverName = normalizeDriverName(row.driver_name);
  if (!driverName) return null;
  return {
    driverName,
    status: normalizeRosterStatus(row.status),
    route: normalizeRosterRoute(row.route),
    car: normalizeRosterCar(row.car),
    groupIdx: normalizeRosterGroup(row.group_idx),
    firstShift: normalizeRosterShift(row.first_shift),
    refDate: row.ref_date ? String(row.ref_date).slice(0, 10) : null,
    updatedAt: row.updated_at ?? null,
    updatedBy: row.updated_by ?? null,
  };
}

/** DB 행 배열 → 이름 맵 */
export function rosterOverridesFromRows(rows: unknown): RosterOverrideMap {
  const map: RosterOverrideMap = {};
  if (!Array.isArray(rows)) return map;
  rows.forEach((row) => {
    const ov = rosterOverrideFromRow(row as RosterOverrideDbRow);
    if (ov) map[ov.driverName] = ov;
  });
  return map;
}

/** 저장용 DB 행 (upsert onConflict: driver_name) */
export function buildRosterOverrideRow(
  input: RosterOverrideInput,
  updatedBy: string,
  refDate: string,
): RosterOverrideDbRow {
  const ov = normalizeRosterOverride(input, { refDate, updatedBy });
  return {
    driver_name: ov.driverName,
    status: ov.status,
    route: ov.route,
    car: ov.car,
    group_idx: ov.groupIdx,
    first_shift: ov.firstShift,
    ref_date: refDate ? String(refDate).slice(0, 10) : null,
    updated_at: new Date().toISOString(),
    updated_by: String(updatedBy ?? '').trim() || '관리자',
  };
}

export function isResignedDriver(
  driverName: string,
  overrides?: RosterOverrideMap | null,
): boolean {
  if (!driverName || !overrides) return false;
  return overrides[driverName]?.status === '퇴사';
}

/** 퇴사 처리된 기사 이름 목록 */
export function resignedDriverNames(overrides?: RosterOverrideMap | null): string[] {
  if (!overrides) return [];
  return Object.values(overrides)
    .filter((ov) => ov && ov.status === '퇴사')
    .map((ov) => ov.driverName);
}

/** 두 맵을 합친다 (뒤에 온 값이 이김) */
export function mergeRosterOverrideMaps(
  base: RosterOverrideMap | undefined,
  incoming: RosterOverrideMap | undefined,
): RosterOverrideMap {
  return { ...(base ?? {}), ...(incoming ?? {}) };
}
