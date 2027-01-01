import type { DispatchDay, MyDay } from '../types';
import { formatClockMinutes, hhmmToMinutes, parseTrip } from './date';

/**
 * 배차 회차별 "출발 10분 전" 알람 스케줄.
 *
 * - 각 회차(trip)마다 두 번 알린다.
 *   1) 기점(부평) 출발 10분 전: trip.start (부평 출발 시각)
 *   2) 회차지(양재) 출발 10분 전: trip.end (양재 출발 시각 — 9500번 공식 평일 시간표의 양재 출발)
 * - 회차가 여러 개(1회차·2회차·3회차 …)면 모든 회차의 두 알람을 각각 예약한다.
 * - 중복 발송 방지 키: `YYYY-MM-DD|shift|tripIdx|bupyeong|dep` / `YYYY-MM-DD|shift|tripIdx|yangjae|dep`
 * - 노선별 기점·회차지 이름: 9500번 = 부평·양재, 1000/1400/1500번 = 석남/인천터미널/계양·홍대입구.
 */

export type DepartureAlarmKind = 'bupyeong' | 'yangjae';

export interface DepartureAlarm {
  /** 중복 발송 방지 키 (알림 tag 로도 사용) */
  key: string;
  dateKey: string;
  dateLabel: string;
  dow: string;
  route: string;
  shift: string;
  /** 회차 라벨 (예: "1회차") */
  tripLabel: string;
  /** 회차 인덱스 (0부터) */
  tripIdx: number;
  kind: DepartureAlarmKind;
  /** 출발지 이름 (부평 / 양재 …) */
  place: string;
  /** 출발 시각 HH:MM */
  dep: string;
  /** 몇 분 전 알람인지 (10 또는 5) */
  leadMinutes: number;
  /** 알림 시각 HH:MM (= 출발 - leadMinutes) */
  alarmTime: string;
  /** 알림이 울려야 하는 시각 (epoch ms) */
  triggerAt: number;
  title: string;
  body: string;
  /** 앱이 열려 있을 때 보여 줄 토스트 문구 */
  toastShown: string;
  toastFallback: string;
}

/** 노선별 기점 이름 (부평 출발 알람 문구) */
export const ROUTE_ORIGIN_NAME: Record<string, string> = {
  '9500번': '부평',
  '1000번': '석남',
  '1400번': '인천터미널',
  '1500번': '계양',
};

/** 노선별 회차지 이름 (양재 출발 알람 문구) */
export const ROUTE_TURNAROUND_NAME: Record<string, string> = {
  '9500번': '양재',
  '1000번': '홍대입구',
  '1400번': '홍대입구',
  '1500번': '홍대입구',
};

export const ALARM_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;

/** 고를 수 있는 알람 시점(분 전) — 화면 칩 순서 */
export const LEAD_MINUTE_OPTIONS = [10, 5] as const;

/** 알람 시점 목록을 허용 값(10·5)만 남기고 [10, 5] 순으로 정리한다. 비면 기본 [10]. */
export function normalizeLeadMinutesList(input: unknown): number[] {
  const values: unknown[] = Array.isArray(input) ? input : [];
  const picked = new Set<number>();
  values.forEach((v) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : Number.NaN;
    if (n === 10 || n === 5) picked.add(n);
  });
  if (picked.size === 0) return [10];
  return LEAD_MINUTE_OPTIONS.filter((n) => picked.has(n));
}

/** 서버 푸시(push_subscriptions.lead_minutes)에 저장할 대표 값 — 10분이 있으면 10, 5분만 있으면 5 */
export function primaryLeadMinutes(list: readonly number[] | undefined): number {
  return normalizeLeadMinutesList(list).includes(10) ? 10 : 5;
}

/** "10분·5분 전" 처럼 시점 목록을 사람이 읽는 문구로 */
export function leadMinutesLabel(list: number | readonly number[] | undefined): string {
  const normalized = normalizeLeadMinutesList(Array.isArray(list) ? list : [list]);
  return `${normalized.map((n) => `${n}분`).join('·')} 전`;
}

/** 저장된 알람 설정 (localStorage 하위 호환 마이그레이션 포함) */
export interface AlarmPrefsData {
  enabled: boolean;
  leadMinutes: number;
  leadMinutesList: number[];
}

export const DEFAULT_ALARM_PREFS: AlarmPrefsData = {
  enabled: false,
  leadMinutes: 10,
  leadMinutesList: [10],
};

/**
 * 저장된 알람 설정을 읽는다.
 * - 새 형식 `{ enabled, leadMinutes, leadMinutesList }`
 * - 예전 형식 `{ enabled, leadMinutes }` → leadMinutes 5면 [5], 그 외 [10]으로 마이그레이션
 */
export function normalizeAlarmPrefs(raw: unknown): AlarmPrefsData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_ALARM_PREFS, leadMinutesList: [...DEFAULT_ALARM_PREFS.leadMinutesList] };
  }
  const p = raw as Record<string, unknown>;
  let list: number[];
  if (Array.isArray(p.leadMinutesList)) {
    list = normalizeLeadMinutesList(p.leadMinutesList);
  } else if (typeof p.leadMinutes === 'number' && Number.isFinite(p.leadMinutes) && p.leadMinutes > 0) {
    list = p.leadMinutes <= 7 ? [5] : [10];
  } else {
    list = [10];
  }
  return { enabled: Boolean(p.enabled), leadMinutes: primaryLeadMinutes(list), leadMinutesList: list };
}

export function originName(route: string): string {
  return ROUTE_ORIGIN_NAME[route] ?? '부평';
}

export function turnaroundName(route: string): string {
  return ROUTE_TURNAROUND_NAME[route] ?? '양재';
}

/** 알람 스위치 옆 제목 (예: "부평·양재 출발 10분 전 알람" / "부평·양재 출발 10분·5분 전 알람") */
export function departureAlarmTitle(route: string, leadMinutes: number | readonly number[]): string {
  const label = leadMinutesLabel(leadMinutes);
  return `${originName(route)}·${turnaroundName(route)} 출발 ${label} 알람`;
}

/** 알림 제목 (예: "[마니버스] 양재 출발 10분 전") */
export function departureAlarmNotificationTitle(place: string, leadMinutes: number): string {
  return `[마니버스] ${place} 출발 ${leadMinutes}분 전`;
}

/** 알림 본문 (예: "9500번 · 4559호 · 10:50 양재 출발 준비하세요.") */
export function departureAlarmNotificationBody(
  route: string,
  car: string,
  dep: string,
  place: string,
): string {
  return `${route} · ${car} · ${dep} ${place} 출발 준비하세요.`;
}

/** YYYY-MM-DD 자정(로컬) + 분 → epoch ms (24:30 처럼 자정 넘김도 그대로 처리) */
function minuteStamp(dateKey: string, minutes: number): number {
  const [year, month, day] = dateKey.split('-').map((v) => parseInt(v, 10));
  if ([year, month, day].some((n) => Number.isNaN(n))) return Number.NaN;
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime() + minutes * 60_000;
}

/**
 * 중복 발송 방지 키.
 * - 10분 전 알람은 예전 키를 그대로 쓴다: `YYYY-MM-DD|shift|tripIdx|kind|dep`
 * - 그 외(5분 전 등)는 `|${leadMinutes}m` 접미사를 붙여 10분 전과 키가 겹치지 않게 한다.
 */
export function departureAlarmKey(
  dateKey: string,
  shift: string,
  tripIdx: number,
  kind: DepartureAlarmKind,
  dep: string,
  leadMinutes: number = 10,
): string {
  const base = `${dateKey}|${shift}|${tripIdx}|${kind}|${dep}`;
  return leadMinutes === 10 ? base : `${base}|${leadMinutes}m`;
}

interface TripTimes {
  label: string;
  start: string;
  end: string;
}

/** 그 날짜·기사님의 회차 목록 (밴드 원본 상세 → 없으면 내 배차 요약 문자열로 폴백) */
function driverTrips(
  day: MyDay,
  dispatchDay: DispatchDay | undefined,
  driverName: string,
): TripTimes[] {
  const shift = day.type;
  if (shift !== '오전' && shift !== '오후') return [];
  const row = dispatchDay?.routes?.[day.route]?.shifts?.[shift]?.rows.find(
    (r) => r.driver === driverName,
  );
  if (row && row.trips.length > 0) {
    return row.trips.map((t, i) => ({
      label: t.label || `${i + 1}회차`,
      start: t.start || '',
      end: t.end || '',
    }));
  }
  // 폴백: 내 배차 요약(trips 문자열) — 기점 출발 시각만 확실히 꺼낼 수 있다.
  const fromSummary: TripTimes[] = [];
  (day.trips ?? []).forEach((text, i) => {
    if (!text || text.includes('없음')) return;
    const { round, time } = parseTrip(text);
    const match = time.match(/^(\d{1,2}:\d{2})(?:\s*~\s*(\d{1,2}:\d{2}))?/);
    if (!match) return;
    fromSummary.push({
      label: round || `${i + 1}회차`,
      start: match[1],
      // 요약의 두 번째 시각은 9500번 공식 시간표에서는 부평 도착(returnArrive)이라
      // 양재 출발 시각으로 쓸 수 없다. 상세 데이터가 있을 때만 양재 알람을 만든다.
      end: '',
    });
  });
  if (fromSummary.length > 0) return fromSummary;
  if (day.firstStart) return [{ label: '1회차', start: day.firstStart, end: '' }];
  return [];
}

/**
 * 하루치 알람 목록 (과거·미래 상관없이 그 날짜의 모든 회차 × 기점/회차지 출발).
 * 시간 순으로 정렬한다 (같은 시각이면 기점 출발이 먼저).
 */
export function buildDayAlarms(
  day: MyDay | undefined,
  dispatchDay: DispatchDay | undefined,
  driverName: string,
  leadMinutes: number,
): DepartureAlarm[] {
  if (!day) return [];
  const shift = day.type;
  if (shift !== '오전' && shift !== '오후') return [];
  const route = day.route;
  const origin = originName(route);
  const turnaround = turnaroundName(route);
  const trips = driverTrips(day, dispatchDay, driverName);
  const out: Array<DepartureAlarm & { sortMin: number }> = [];

  trips.forEach((trip, tripIdx) => {
    if (!trip.start) return;
    const startMin = hhmmToMinutes(trip.start);
    let endMin = hhmmToMinutes(trip.end);
    let hasEnd = /^\d{1,2}:\d{2}$/.test(trip.end);
    if (hasEnd) {
      if (endMin <= startMin) endMin += 1440; // 자정 넘김
    }

    const entries: Array<{ kind: DepartureAlarmKind; depMin: number; dep: string; place: string }> = [
      { kind: 'bupyeong', depMin: startMin, dep: trip.start, place: origin },
    ];
    if (hasEnd) {
      entries.push({ kind: 'yangjae', depMin: endMin, dep: trip.end, place: turnaround });
    }

    entries.forEach(({ kind, depMin, dep, place }) => {
      const alarmMin = depMin - leadMinutes;
      const triggerAt = minuteStamp(day.key, alarmMin);
      if (Number.isNaN(triggerAt)) return;
      const key = departureAlarmKey(day.key, shift, tripIdx, kind, dep, leadMinutes);
      const title = departureAlarmNotificationTitle(place, leadMinutes);
      const body = departureAlarmNotificationBody(route, day.car, dep, place);
      out.push({
        key,
        dateKey: day.key,
        dateLabel: day.label,
        dow: day.dow,
        route,
        shift,
        tripLabel: trip.label,
        tripIdx,
        kind,
        place,
        dep,
        leadMinutes,
        alarmTime: formatClockMinutes(((alarmMin % 1440) + 1440) % 1440),
        triggerAt,
        title,
        body,
        toastShown: `${day.label} ${trip.label} ${dep} ${place} 출발 ${leadMinutes}분 전 알림을 보냈어요.`,
        toastFallback: `${day.label} ${trip.label} ${dep} ${place} 출발까지 ${leadMinutes}분 남았어요.`,
        sortMin: alarmMin,
      });
    });
  });

  out.sort(
    (a, b) =>
      a.sortMin - b.sortMin ||
      (a.kind === b.kind ? 0 : a.kind === 'bupyeong' ? -1 : 1) ||
      a.tripIdx - b.tripIdx,
  );
  return out.map(({ sortMin: _sortMin, ...alarm }) => alarm);
}

/**
 * 지금 이후(now < triggerAt <= now + horizon)에 울릴 알람을 시간 순으로 돌려준다.
 * 이미 보낸 알람(sentKeys)과 같은 키는 건너뛴다.
 */
export function buildDepartureAlarms(
  myDates: MyDay[] | undefined,
  dispatchDays: DispatchDay[] | undefined,
  driverName: string,
  leadMinutes: number,
  nowMs: number,
  horizonMs: number = ALARM_HORIZON_MS,
  sentKeys: Record<string, number> = {},
): DepartureAlarm[] {
  if (!myDates || myDates.length === 0) return [];
  const daysByKey = new Map<string, DispatchDay>();
  (dispatchDays ?? []).forEach((d) => daysByKey.set(d.key, d));

  const out: DepartureAlarm[] = [];
  myDates.forEach((day) => {
    buildDayAlarms(day, daysByKey.get(day.key), driverName, leadMinutes).forEach((alarm) => {
      if (alarm.triggerAt <= nowMs || alarm.triggerAt > nowMs + horizonMs) return;
      if (Object.prototype.hasOwnProperty.call(sentKeys, alarm.key)) return;
      out.push(alarm);
    });
  });
  out.sort((a, b) => a.triggerAt - b.triggerAt);
  return out;
}

function sortMergedAlarms(list: DepartureAlarm[]): DepartureAlarm[] {
  return list.slice().sort(
    (a, b) =>
      a.triggerAt - b.triggerAt ||
      (a.kind === b.kind ? 0 : a.kind === 'bupyeong' ? -1 : 1) ||
      a.tripIdx - b.tripIdx ||
      b.leadMinutes - a.leadMinutes,
  );
}

/**
 * 하루치 알람을 선택한 여러 시점(10분 전·5분 전)에 대해 합쳐 시간 순으로 돌려준다.
 * 같은 출발이라도 시점이 다르면 키가 달라 서로 덮어쓰지 않는다.
 */
export function buildDayAlarmsForLeads(
  day: MyDay | undefined,
  dispatchDay: DispatchDay | undefined,
  driverName: string,
  leadMinutesList: number | readonly number[] | undefined,
): DepartureAlarm[] {
  const leads = normalizeLeadMinutesList(Array.isArray(leadMinutesList) ? leadMinutesList : [leadMinutesList]);
  const merged: DepartureAlarm[] = [];
  leads.forEach((lead) => {
    merged.push(...buildDayAlarms(day, dispatchDay, driverName, lead));
  });
  return sortMergedAlarms(merged);
}

/**
 * 지금 이후에 울릴 알람을 선택한 모든 시점(10분 전·5분 전)에 대해 합쳐 시간 순으로 돌려준다.
 */
export function buildDepartureAlarmsForLeads(
  myDates: MyDay[] | undefined,
  dispatchDays: DispatchDay[] | undefined,
  driverName: string,
  leadMinutesList: number | readonly number[] | undefined,
  nowMs: number,
  horizonMs: number = ALARM_HORIZON_MS,
  sentKeys: Record<string, number> = {},
): DepartureAlarm[] {
  const leads = normalizeLeadMinutesList(Array.isArray(leadMinutesList) ? leadMinutesList : [leadMinutesList]);
  const merged: DepartureAlarm[] = [];
  leads.forEach((lead) => {
    merged.push(
      ...buildDepartureAlarms(myDates, dispatchDays, driverName, lead, nowMs, horizonMs, sentKeys),
    );
  });
  return sortMergedAlarms(merged);
}

// ── 중복 발송 방지 기록 (localStorage) ─────────────────────────────────

export const ALARM_SENT_STORAGE_KEY = 'manibus.alarmSent.v1';
export const ALARM_SENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function sentStorageKey(profileId: string): string {
  return `${ALARM_SENT_STORAGE_KEY}.${profileId}`;
}

/** 보낸 알람 키(키 → 보낸 시각 ms)를 읽는다. TTL 지난 키는 버린다. */
export function loadSentAlarmKeys(
  profileId: string,
  nowMs: number = Date.now(),
  storage?: KeyValueStorage | null,
): Record<string, number> {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return {};
  try {
    const raw = s.getItem(sentStorageKey(profileId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    const cutoff = nowMs - ALARM_SENT_TTL_MS;
    Object.keys(parsed as Record<string, unknown>).forEach((k) => {
      const v = (parsed as Record<string, unknown>)[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= cutoff) out[k] = v;
    });
    return out;
  } catch {
    return {};
  }
}

function saveSentAlarmKeys(
  profileId: string,
  keys: Record<string, number>,
  storage?: KeyValueStorage | null,
): void {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return;
  try {
    s.setItem(sentStorageKey(profileId), JSON.stringify(keys));
  } catch {
    // 저장 공간 부족·차단 시 무시 (알림 자체는 계속 울린다)
  }
}

/** 아직 안 보낸 알람이면 보냈다고 기록하고 true. 이미 보낸 키면 false. */
export function claimAlarmKey(
  profileId: string,
  key: string,
  nowMs: number = Date.now(),
  storage?: KeyValueStorage | null,
): boolean {
  const sent = loadSentAlarmKeys(profileId, nowMs, storage);
  if (Object.prototype.hasOwnProperty.call(sent, key)) {
    saveSentAlarmKeys(profileId, sent, storage);
    return false;
  }
  sent[key] = nowMs;
  saveSentAlarmKeys(profileId, sent, storage);
  return true;
}
