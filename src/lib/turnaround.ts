import type { DispatchDay, GeoPoint, MyDay } from '../types';
import { hhmmToMinutes, toDateKey } from './date';
import { haversineMeters } from './geo';

/**
 * 9500번 양재꽃시장 회차(턴어라운드) 감지 · 표시 전환.
 *
 * - 홈 배차 카드: 회차지에 도착해 양재 출발(하행) 구간이 되면 큰 시각을 `양재 출발 HH:MM`으로 바꾼다.
 *   · 시간 기준: 그 회차의 양재 도착(upArrive) 이상 ~ 부평 도착(returnArrive) 미만.
 *     양재 도착이 원본 '-' 로 비어 있으면 부평 출발~양재 출발의 중간 이후를 양재 도착으로 본다.
 *   · GPS 기준: 실시간 GPS 내비 중 회차지(매헌시민의숲·양재꽃시장) 반경 350m 안에 들어오면
 *     그 날짜·회차의 회차 완료 플래그를 localStorage 에 저장한다. GPS 가 끊기거나 앱을 다시 열어도
 *     그 회차의 부평 도착 시각 전까지는 양재 출발 표시를 유지한다.
 * - 공휴일·주말 배차표처럼 양재 도착이 없는 날은 양재 출발(trip.end)이 있을 때만
 *   중간 시각 이후 ~ 그 회차 종료 시각까지 양재 출발로 전환한다 (없으면 전환하지 않는다).
 */

export const TURNAROUND_ROUTE = '9500번';
export const TURNAROUND_RADIUS_M = 350;
export const TURNAROUND_STORAGE_KEY = 'manibus.turnaround.v1';
/** 회차 완료 플래그 보관 기간 (밀리초) */
export const TURNAROUND_FLAG_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 매헌시민의숲·양재꽃시장 회차지 기준점 (9500번 상행 종착 31002 · 하행 출발 31003 + 양재꽃시장 일대) */
export const YANGJAE_TURNAROUND_POINTS: Array<{ id: string; name: string } & GeoPoint> = [
  { id: '31002', name: '매헌시민의숲.양재꽃시장 (상행 종착)', lat: 37.4708, lng: 127.038491 },
  { id: '31003', name: '매헌시민의숲.양재꽃시장 (하행 출발)', lat: 37.471481, lng: 127.039004 },
  { id: 'yangjae-flower', name: '양재꽃시장 회차지 일대', lat: 37.4671, lng: 127.0417 },
];

/** GPS 위치가 양재꽃시장 회차지 반경 안인지 */
export function isAtYangjaeTurnaround(
  point: GeoPoint | null | undefined,
  radiusM: number = TURNAROUND_RADIUS_M,
): boolean {
  if (!point) return false;
  return YANGJAE_TURNAROUND_POINTS.some((p) => haversineMeters(point, p) <= radiusM);
}

/** GPS 위치에서 회차지 기준점까지 가장 가까운 거리(m). 위치가 없으면 null */
export function distanceToYangjaeTurnaround(point: GeoPoint | null | undefined): number | null {
  if (!point) return null;
  let best = Number.POSITIVE_INFINITY;
  YANGJAE_TURNAROUND_POINTS.forEach((p) => {
    const d = haversineMeters(point, p);
    if (d < best) best = d;
  });
  return best;
}

/** 기사님 한 회차의 회차 전환 판단에 필요한 시각 정보 (자정 기준 분, 24:30 = 1470) */
export interface DriverTurnaroundTrip {
  /** 그 날짜 안에서 회차를 구분하는 키 (예: "오전|1회차|08:30") */
  key: string;
  shift: string;
  label: string;
  /** 부평 출발 HH:MM */
  bupyeongDep: string;
  /** 양재 출발 HH:MM */
  yangjaeDep: string;
  /** 양재 도착 HH:MM (원본에 없으면 "") */
  yangjaeArr: string;
  /** 부평 도착 HH:MM (원본에 없으면 "") */
  bupyeongArr: string;
  startMin: number;
  /** 양재 도착 기준 시각(분): 양재 도착이 있으면 그 시각, 없으면 부평출발~양재출발 중간 */
  yangjaeArrMin: number;
  yangjaeDepMin: number;
  /** 회차 종료 시각(분): 부평 도착이 있으면 그 시각, 없으면 양재 출발 시각 */
  endMin: number;
  /** 9500번 공식 평일 시간표(양재 도착·부평 도착)가 있는 회차인지 */
  hasOfficial: boolean;
}

function isShiftKey(shift: string | undefined): shift is '오전' | '오후' {
  return shift === '오전' || shift === '오후';
}

/** 배차표에서 로그인 기사님의 9500번 회차 목록을 꺼낸다 (다른 노선·휴무는 빈 목록). */
export function getDriverTurnaroundTrips(
  day: DispatchDay | undefined,
  route: string,
  shift: string | undefined,
  driverName: string,
): DriverTurnaroundTrip[] {
  if (route !== TURNAROUND_ROUTE || !day || !driverName || !isShiftKey(shift)) return [];
  const rd = day.routes?.[TURNAROUND_ROUTE];
  const detail = rd?.shifts?.[shift];
  if (!detail) return [];
  const row = detail.rows.find((r) => r.driver === driverName);
  if (!row) return [];

  const out: DriverTurnaroundTrip[] = [];
  row.trips.forEach((trip) => {
    if (!trip || !trip.start || !trip.end) return;
    const start = hhmmToMinutes(trip.start);
    let down = hhmmToMinutes(trip.end);
    if (down <= start) down += 1440;

    let end = down;
    let hasOfficial = false;
    if (trip.returnArrive) {
      hasOfficial = true;
      end = hhmmToMinutes(trip.returnArrive);
      if (end <= start) end += 1440;
      if (end <= down) end = down + 1;
    }

    let arrMin: number;
    if (trip.upArrive) {
      arrMin = hhmmToMinutes(trip.upArrive);
      if (arrMin <= start) arrMin += 1440;
      if (arrMin > down) arrMin = down;
    } else {
      // 양재 도착이 원본에 없으면 부평 출발~양재 출발의 중간 이후를 양재 도착으로 본다.
      arrMin = start + Math.round((down - start) / 2);
    }

    out.push({
      key: `${shift}|${trip.label}|${trip.start}`,
      shift,
      label: trip.label,
      bupyeongDep: trip.start,
      yangjaeDep: trip.end,
      yangjaeArr: trip.upArrive || '',
      bupyeongArr: trip.returnArrive || '',
      startMin: start,
      yangjaeArrMin: arrMin,
      yangjaeDepMin: down,
      endMin: end,
      hasOfficial,
    });
  });
  return out;
}

export interface TurnaroundEvaluation {
  active: boolean;
  reason: 'time' | 'gps' | null;
  /** 지금 기준이 되는 회차 (끝나지 않은 첫 회차). 다 끝났으면 null */
  trip: DriverTurnaroundTrip | null;
}

/**
 * 회차 목록과 현재 시각(분)으로 양재 출발 모드인지 판단한다.
 * - GPS 회차 완료 플래그가 있는 회차는 그 회차의 부평 도착 시각 전까지 우선 적용.
 * - 시간 기준: 양재 도착(추정 포함) 이상 ~ 부평 도착(없으면 양재 출발) 미만.
 */
export function evaluateTurnaroundTrips(
  trips: DriverTurnaroundTrip[],
  nowMinutes: number,
  isPassed?: (tripKey: string) => boolean,
): TurnaroundEvaluation {
  const pending = trips
    .filter((t) => nowMinutes < t.endMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const trip = pending[0] ?? null;
  if (!trip) return { active: false, reason: null, trip: null };
  if (isPassed && isPassed(trip.key)) return { active: true, reason: 'gps', trip };
  if (nowMinutes >= trip.yangjaeArrMin && nowMinutes < trip.endMin) {
    return { active: true, reason: 'time', trip };
  }
  return { active: false, reason: null, trip };
}

// ── 회차 완료 플래그 저장 (localStorage) ─────────────────────────────

export interface TurnaroundStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): TurnaroundStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function turnaroundFlagKey(dateKey: string, tripKey: string): string {
  return `${dateKey}|${tripKey}`;
}

/** 저장된 회차 완료 플래그(키 → 저장 시각 ms)를 읽는다. 깨진 값이면 빈 객체. */
export function loadTurnaroundFlags(storage?: TurnaroundStorage | null): Record<string, number> {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return {};
  try {
    const raw = s.getItem(TURNAROUND_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    Object.keys(parsed as Record<string, unknown>).forEach((k) => {
      const v = (parsed as Record<string, unknown>)[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    });
    return out;
  } catch {
    return {};
  }
}

function saveTurnaroundFlags(
  flags: Record<string, number>,
  storage?: TurnaroundStorage | null,
): void {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return;
  try {
    s.setItem(TURNAROUND_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // 저장 공간 부족·차단 시 무시 (시간 기준 전환은 계속 동작)
  }
}

/** 그 날짜·회차의 회차 완료 플래그가 있는지 */
export function isTurnaroundPassed(
  flags: Record<string, number>,
  dateKey: string,
  tripKey: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(flags, turnaroundFlagKey(dateKey, tripKey));
}

/** 회차지 통과를 기록한다 (오래된 기록은 정리). 갱신된 플래그를 돌려준다. */
export function markTurnaroundPassed(
  dateKey: string,
  tripKey: string,
  at: number = Date.now(),
  storage?: TurnaroundStorage | null,
): Record<string, number> {
  const flags = loadTurnaroundFlags(storage);
  flags[turnaroundFlagKey(dateKey, tripKey)] = at;
  const cutoff = at - TURNAROUND_FLAG_TTL_MS;
  Object.keys(flags).forEach((k) => {
    if (flags[k] < cutoff) delete flags[k];
  });
  saveTurnaroundFlags(flags, storage);
  return flags;
}

/** 회차 완료 플래그를 지운다 (테스트·초기화용) */
export function clearTurnaroundPassed(
  dateKey: string,
  tripKey: string,
  storage?: TurnaroundStorage | null,
): Record<string, number> {
  const flags = loadTurnaroundFlags(storage);
  delete flags[turnaroundFlagKey(dateKey, tripKey)];
  saveTurnaroundFlags(flags, storage);
  return flags;
}

export interface TurnaroundResolution {
  trips: DriverTurnaroundTrip[];
  /** 지금 양재 출발(하행) 모드로 크게 보여 줄지 */
  active: boolean;
  reason: 'time' | 'gps' | null;
  trip: DriverTurnaroundTrip | null;
  /** 크게 표시할 시각 HH:MM (전환 전: 부평 출발 / 전환 후: 양재 출발) */
  mainTime: string;
  /** 큰 시각 위 작은 라벨 ('부평 출발' | '양재 출발') */
  mainLabel: string;
  /** 보조 문구 (전환 전: "양재 출발 10:50 · 부평 도착 12:20" / 전환 후: "부평 출발 08:30 → 부평 도착 12:20") */
  subText: string;
  /** 전환 후 배지 문구 */
  badgeText: string;
}

export const TURNAROUND_BADGE_TEXT = '🔄 회차 완료 · 양재 출발';

const EMPTY_RESOLUTION: TurnaroundResolution = {
  trips: [],
  active: false,
  reason: null,
  trip: null,
  mainTime: '',
  mainLabel: '',
  subText: '',
  badgeText: '',
};

/**
 * 홈 배차 카드용 회차 전환 판단.
 * - 오늘 날짜를 보고 있을 때만, 9500번 오전/오후 근무 기사님의 회차 데이터가 있을 때만 계산한다.
 * - 다른 날짜(다음 일정 자동 전환 포함)·타 노선·휴무는 빈 결과(기존 표시 유지).
 */
export function resolveDriverTurnaround(
  myDay: Pick<MyDay, 'key' | 'type' | 'route'> | undefined,
  day: DispatchDay | undefined,
  driverName: string,
  now: Date = new Date(),
  flags: Record<string, number> = {},
): TurnaroundResolution {
  if (!myDay || !day) return EMPTY_RESOLUTION;
  if (myDay.key !== toDateKey(now) || day.key !== myDay.key) return EMPTY_RESOLUTION;
  if (myDay.type !== '오전' && myDay.type !== '오후') return EMPTY_RESOLUTION;
  const trips = getDriverTurnaroundTrips(day, myDay.route, myDay.type, driverName);
  if (trips.length === 0) return EMPTY_RESOLUTION;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const ev = evaluateTurnaroundTrips(trips, nowMinutes, (tripKey) =>
    isTurnaroundPassed(flags, myDay.key, tripKey),
  );
  const trip = ev.trip;
  if (!trip) return { ...EMPTY_RESOLUTION, trips };

  if (ev.active) {
    const sub = `부평 출발 ${trip.bupyeongDep}${trip.bupyeongArr ? ` → 부평 도착 ${trip.bupyeongArr}` : ''}`;
    return {
      trips,
      active: true,
      reason: ev.reason,
      trip,
      mainTime: trip.yangjaeDep,
      mainLabel: '양재 출발',
      subText: sub,
      badgeText: TURNAROUND_BADGE_TEXT,
    };
  }

  const sub = `양재 출발 ${trip.yangjaeDep}${trip.bupyeongArr ? ` · 부평 도착 ${trip.bupyeongArr}` : ''}`;
  return {
    trips,
    active: false,
    reason: null,
    trip,
    mainTime: trip.bupyeongDep,
    mainLabel: '부평 출발',
    subText: sub,
    badgeText: '',
  };
}

/**
 * GPS 로 회차지 통과를 기록할 회차를 고른다.
 * - 지금 운행 중(출발~종료)인 회차 → 없으면 가장 최근에 출발한 회차 → 없으면 첫 회차.
 */
export function activeTurnaroundTrip(
  trips: DriverTurnaroundTrip[],
  nowMinutes: number,
): DriverTurnaroundTrip | null {
  if (trips.length === 0) return null;
  const sorted = [...trips].sort((a, b) => a.startMin - b.startMin);
  const current = sorted.find((t) => nowMinutes >= t.startMin && nowMinutes < t.endMin);
  if (current) return current;
  const started = sorted.filter((t) => t.startMin <= nowMinutes);
  if (started.length > 0) return started[started.length - 1];
  return sorted[0];
}
