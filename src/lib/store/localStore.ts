import { SEED_DISPATCH } from '../../data/seedDispatch';
import { applyOfficial9500ToDispatch } from '../../data/official9500';
import {
  ADMIN_LOGIN_ALIASES,
  buildMyDatesForDriver,
  DEMO_PROFILES,
  INITIAL_PASSWORD,
  SEED_CLOSED_DATES,
  SEED_DEADLINES,
  SEED_LEAVES,
  SEED_MAINTENANCE,
  SEED_NOTICES,
  SEED_NOTICES_REVISION,
} from '../../data/seedStore';
import { daysUntilKey, LEAVE_CANCEL_MIN_DAYS, shortLabel, todayKey } from '../date';
import { newId } from '../id';
import type {
  AmendedDispatch,
  DayRowInput,
  LeaveRequest,
  ParseDispatchImageInput,
  ParseDispatchImageResult,
  MaintenanceRequest,
  Notice,
  PersonalNotice,
  Profile,
  PushSubscriptionPayload,
} from '../../types';
import type { AppSnapshot, CreateLeaveInput, CreateMaintenanceInput, CreateNoticeInput, CreatePersonalNoticeInput, MaintenancePatch, ManibusStore } from './types';
import type { PersonalOrderSwap } from '../personalOrderSwap';
import {
  buildRosterOverrideRow,
  isResignedDriver,
  normalizeRosterOverride,
  RESIGNED_LOGIN_MESSAGE,
  rosterOverrideFromRow,
  type RosterOverrideInput,
  type RosterOverrideMap,
} from '../rosterOverrides';
import { normalizePersonalCategory, visiblePersonalNotices } from '../personalNotice';
import { applyDayRowOverrides, sanitizeDayRows } from '../dispatchDay';

const K = {
  closedDates: 'manibus.v1.closed_dates',
  leaveLimits: 'manibus.v1.leave_limits',
  leaves: 'manibus.v1.leaves',
  maintenance: 'manibus.v1.maintenance',
  notices: 'manibus.v1.notices',
  personalNotices: 'manibus.v1.personal_notices',
  amendedDispatches: 'manibus.v1.amended_dispatches',
  dispatchOverrides: 'manibus.v1.dispatch_overrides',
  legacyDeadlines: 'manibus.v1.deadlines',
  cleanSeed: 'manibus.v2.clean_seed',
  seedNoticesRev: 'manibus.v1.seed_notices_rev',
  passwords: 'manibus.v1.passwords',
  session: 'manibus.v1.session',
  push: 'manibus.v1.push_subscriptions',
  rosterOverrides: 'manibus.v1.roster_overrides',
} as const;

/**
 * 초기 운영 리셋(2026-12-30) 1회성 마이그레이션.
 * - 예전에 열어 본 기기에 남아 있던 가짜 마감일·연차/휴무·정비/대차·공지·마감 일정을 비웁니다.
 * - 이미 바꾼 비밀번호(manibus.v1.passwords)와 로그인 세션(manibus.v1.session)은 그대로 유지합니다.
 * - 새로고침 한 번이면 바로 깨끗한 운영 상태가 보입니다.
 */
function runCleanSeedReset(): void {
  try {
    if (localStorage.getItem(K.cleanSeed)) return;
    localStorage.setItem(K.closedDates, '{}');
    localStorage.setItem(K.leaves, '[]');
    localStorage.setItem(K.maintenance, '[]');
    localStorage.setItem(K.notices, '[]');
    if (localStorage.getItem(K.legacyDeadlines) !== null) {
      localStorage.setItem(K.legacyDeadlines, '[]');
    }
    localStorage.setItem(K.cleanSeed, '2026-12-30');
  } catch {
    // 저장이 막힌 환경에서는 조용히 무시
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 시드 공지 병합 (2026-12-31~)
 * - 앱 업데이트로 SEED_NOTICES 에 새 공지(안전 공지·밴드 월간 근무예정 등)가 추가돼도
 *   이미 기기에 저장된 목록(manibus.v1.notices)이 있으면 새 시드가 보이지 않는다.
 * - 버전 키가 바뀌면 저장된 공지(기사·관리자가 올린 공지)는 그대로 두고,
 *   같은 id·같은 본문이 없는 시드 공지만 맨 앞에 합쳐 넣는다.
 */
function mergeSeedNotices(): void {
  try {
    if (localStorage.getItem(K.seedNoticesRev) === SEED_NOTICES_REVISION) return;
    const raw = localStorage.getItem(K.notices);
    if (raw !== null) {
      const stored = JSON.parse(raw) as Notice[];
      if (Array.isArray(stored)) {
        const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
        const missing = SEED_NOTICES.filter(
          (seed) =>
            !stored.some(
              (item) =>
                item.id === seed.id ||
                (norm(item.body) !== '' && norm(item.body) === norm(seed.body)),
            ),
        );
        // 이미 저장된 시드 공지에도 새 summary(요점)가 있으면 채워 넣는다.
        let summaryBackfilled = false;
        const backfilled = stored.map((item) => {
          const seed = SEED_NOTICES.find((s) => s.id === item.id);
          if (seed && seed.summary && !item.summary) {
            summaryBackfilled = true;
            return { ...item, summary: seed.summary };
          }
          return item;
        });
        if (missing.length > 0) {
          writeJSON(K.notices, [...missing, ...backfilled]);
        } else if (summaryBackfilled) {
          writeJSON(K.notices, backfilled);
        }
      }
    }
    localStorage.setItem(K.seedNoticesRev, SEED_NOTICES_REVISION);
  } catch {
    // 저장이 막힌 환경·이상한 값이면 조용히 무시 (다음에 열 때 다시 시도)
  }
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return clone(fallback);
    return JSON.parse(raw) as T;
  } catch {
    return clone(fallback);
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 사파리 프라이빗 모드 등 저장이 막힌 환경에서는 조용히 무시
  }
}

function readPasswords(): Record<string, string> {
  return readJSON<Record<string, string>>(K.passwords, {});
}

function decorateProfile(profile: Profile): Profile {
  const passwords = readPasswords();
  const current = passwords[profile.id] ?? INITIAL_PASSWORD;
  return { ...profile, password_changed: current !== INITIAL_PASSWORD };
}

/** 날짜별 유효 신청 인원 (승인 + 대기 합계, 반려 제외) */
export function countLeavesForDate(leaves: LeaveRequest[], date: string): number {
  return leaves.filter((item) => item.date === date && item.status !== '반려').length;
}

export function createLocalStore(): ManibusStore {
  if (typeof window !== 'undefined') {
    runCleanSeedReset();
    mergeSeedNotices();
  }

  const listeners = new Set<() => void>();
  const emit = () => {
    listeners.forEach((listener) => listener());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key && event.key.startsWith('manibus.')) emit();
    });
  }

  return {
    mode: 'local',

    async signIn(identifier: string, password: string): Promise<Profile> {
      const key = identifier.trim();
      let target = DEMO_PROFILES.find((p) => p.name === key);
      if (!target && ADMIN_LOGIN_ALIASES.includes(key)) {
        target = DEMO_PROFILES.find((p) => p.role === 'admin');
      }
      if (!target) {
        target = DEMO_PROFILES.find(
          (p) => p.employee_no.toLowerCase() === key.toLowerCase(),
        );
      }
      if (!target) {
        throw new Error('등록되지 않은 이름이에요. 예: 송준석, 관리자');
      }
      const passwords = readPasswords();
      const expected = passwords[target.id] ?? INITIAL_PASSWORD;
      if (expected !== password) {
        throw new Error('비밀번호가 일치하지 않아요. (초기 비밀번호: 0000)');
      }
      // 퇴사 처리된 계정은 로그인할 수 없다 (과거 배차·정비·연차 기록은 그대로 보존)
      if (isResignedDriver(target.name, readJSON<RosterOverrideMap>(K.rosterOverrides, {}))) {
        throw new Error(RESIGNED_LOGIN_MESSAGE);
      }
      // 세션은 만료 없이 localStorage에 영구 보관한다. (직접 '로그아웃' 버튼을 눌렀을 때만 삭제)
      try {
        localStorage.setItem(K.session, target.id);
      } catch {
        // 무시
      }
      return decorateProfile(target);
    },

    async signOut(): Promise<void> {
      try {
        localStorage.removeItem(K.session);
      } catch {
        // 무시
      }
    },

    async restoreSession(): Promise<Profile | null> {
      let id: string | null = null;
      try {
        id = localStorage.getItem(K.session);
      } catch {
        id = null;
      }
      if (!id) return null;
      const found = DEMO_PROFILES.find((p) => p.id === id);
      if (!found) return null;
      // 퇴사 처리된 계정의 남은 세션은 로그아웃시킨다
      if (isResignedDriver(found.name, readJSON<RosterOverrideMap>(K.rosterOverrides, {}))) return null;
      return decorateProfile(found);
    },

    async changePassword(
      profile: Profile,
      currentPassword: string,
      nextPassword: string,
    ): Promise<Profile> {
      const passwords = readPasswords();
      const expected = passwords[profile.id] ?? INITIAL_PASSWORD;
      if (expected !== currentPassword) {
        throw new Error('현재 비밀번호가 일치하지 않아요.');
      }
      passwords[profile.id] = nextPassword;
      writeJSON(K.passwords, passwords);
      return decorateProfile(profile);
    },

    async fetchSnapshot(profile: Profile): Promise<AppSnapshot> {
      // 9500번 평일 배차는 공식 시간표(양재 도착·부평 도착)까지 채워서 보여 준다.
      const dispatch = applyOfficial9500ToDispatch(clone(SEED_DISPATCH), profile.role === 'driver' ? profile.name : undefined);
      if (profile.role === 'driver' && profile.name !== '송준석') {
        dispatch.myDates = buildMyDatesForDriver(profile.name, dispatch.dates);
      }
      // 관리자 사진 판독으로 반영한 날짜별 배차 행(localStorage)을 시드 위에 덮어쓴다.
      const overrides = readJSON<Record<string, DayRowInput[]>>(K.dispatchOverrides, {});
      const merged = applyDayRowOverrides(
        dispatch,
        overrides,
        profile.role === 'driver' ? profile.name : undefined,
      );
      return {
        dispatch: merged,
        closedDates: readJSON<Record<string, boolean>>(K.closedDates, SEED_CLOSED_DATES),
        leaveLimits: readJSON<Record<string, number>>(K.leaveLimits, {}),
        leaves: readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES),
        maintenance: readJSON<MaintenanceRequest[]>(K.maintenance, SEED_MAINTENANCE),
        notices: readJSON<Notice[]>(K.notices, SEED_NOTICES),
        personalNotices: visiblePersonalNotices(
          readJSON<PersonalNotice[]>(K.personalNotices, []),
          profile,
        ),
        deadlines: clone(SEED_DEADLINES),
        amendedDispatches: readJSON<AmendedDispatch[]>(K.amendedDispatches, []),
        rosterOverrides: readJSON<RosterOverrideMap>(K.rosterOverrides, {}),
      };
    },

    async setClosedDate(date: string, closed: boolean, closedBy: string): Promise<void> {
      void closedBy;
      const closedDates = readJSON<Record<string, boolean>>(K.closedDates, SEED_CLOSED_DATES);
      if (closed) {
        closedDates[date] = true;
      } else {
        delete closedDates[date];
      }
      writeJSON(K.closedDates, closedDates);
      emit();
    },

    async setLeaveLimit(date: string, maxLeave: number | null, closedBy: string): Promise<void> {
      void closedBy;
      const limits = readJSON<Record<string, number>>(K.leaveLimits, {});
      if (maxLeave === null || Number.isNaN(maxLeave)) {
        delete limits[date];
      } else {
        limits[date] = Math.max(0, Math.floor(Number(maxLeave)));
      }
      writeJSON(K.leaveLimits, limits);
      emit();
    },

    async createLeaveRequest(input: CreateLeaveInput): Promise<void> {
      const leaves = readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES);
      const closedDates = readJSON<Record<string, boolean>>(K.closedDates, SEED_CLOSED_DATES);
      if (closedDates[input.date]) {
        throw new Error(`${input.date}는 관리자가 마감한 날짜예요.`);
      }
      // 날짜별 관리자 설정 인원이 있을 때만 제한한다 (없으면 제한 없음)
      const limits = readJSON<Record<string, number>>(K.leaveLimits, {});
      const limit = typeof limits[input.date] === 'number' ? limits[input.date] : null;
      if (limit !== null && countLeavesForDate(leaves, input.date) >= limit) {
        throw new Error(
          limit === 0
            ? `${input.date}는 신청을 받지 않는 날짜예요.`
            : `${input.date}는 ${limit}명 정원이 마감되었어요. (반려로 자리가 나면 다시 열립니다)`,
        );
      }
      const duplicate = leaves.some(
        (item) =>
          item.date === input.date &&
          item.status !== '반려' &&
          (item.driver_id === input.driver_id || item.driver_name === input.driver_name),
      );
      if (duplicate) {
        throw new Error(`${input.date}에는 이미 신청한 내역이 있어요.`);
      }
      const now = new Date().toISOString();
      const item: LeaveRequest = {
        id: newId('lv'),
        driver_id: input.driver_id,
        driver_name: input.driver_name,
        route: input.route,
        date: input.date,
        kind: input.kind,
        reason: input.reason,
        status: '대기',
        admin_note: null,
        created_at: now,
        updated_at: now,
      };
      leaves.unshift(item);
      writeJSON(K.leaves, leaves);
      emit();
    },

    async updateLeaveStatus(id, status, adminNote): Promise<void> {
      const leaves = readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES);
      const next = leaves.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              admin_note: adminNote ?? item.admin_note ?? null,
              updated_at: new Date().toISOString(),
            }
          : item,
      );
      writeJSON(K.leaves, next);
      emit();
    },

    async cancelLeaveRequest(id: string, requester: { id: string; name: string }): Promise<void> {
      const leaves = readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES);
      const target = leaves.find((item) => item.id === id);
      if (!target) throw new Error('신청 내역을 찾을 수 없어요.');
      if (target.driver_id !== requester.id && target.driver_name !== requester.name) {
        throw new Error('본인 신청만 취소할 수 있어요.');
      }
      if (target.status !== '대기' && target.status !== '승인') {
        throw new Error('대기·승인 상태의 신청만 취소할 수 있어요.');
      }
      const remaining = daysUntilKey(target.date);
      if (remaining < LEAVE_CANCEL_MIN_DAYS) {
        throw new Error(
          `취소 불가 (5일 전 마감) · ${target.date}까지 ${Math.max(0, remaining)}일 남았어요.`,
        );
      }
      writeJSON(
        K.leaves,
        leaves.filter((item) => item.id !== id),
      );
      emit();
    },

    async createMaintenanceRequest(input: CreateMaintenanceInput): Promise<void> {
      const maintenance = readJSON<MaintenanceRequest[]>(K.maintenance, SEED_MAINTENANCE);
      const now = new Date().toISOString();
      const item: MaintenanceRequest = {
        id: newId('mt'),
        driver_id: input.driver_id,
        driver_name: input.driver_name,
        car: input.car,
        category: input.category,
        note: input.note,
        date: input.date,
        status: input.status ?? '접수',
        replace_car: input.replace_car ?? '',
        admin_note: input.admin_note ?? '',
        unread_for_driver: input.unread_for_driver ?? false,
        updated_at: now,
        created_at: now,
        photos: input.photos ?? [],
        direct: input.direct ?? false,
      };
      maintenance.unshift(item);
      try {
        localStorage.setItem(K.maintenance, JSON.stringify(maintenance));
      } catch {
        throw new Error('저장 공간이 부족해요. 사진을 줄이거나 기존 정비 요청을 정리해 주세요.');
      }
      emit();
    },

    async updateMaintenance(id: string, patch: MaintenancePatch): Promise<void> {
      const maintenance = readJSON<MaintenanceRequest[]>(K.maintenance, SEED_MAINTENANCE);
      const next = maintenance.map((item) =>
        item.id === id
          ? { ...item, ...patch, updated_at: new Date().toISOString() }
          : item,
      );
      writeJSON(K.maintenance, next);
      emit();
    },

    async markMaintenanceRead(id: string): Promise<void> {
      const maintenance = readJSON<MaintenanceRequest[]>(K.maintenance, SEED_MAINTENANCE);
      const next = maintenance.map((item) =>
        item.id === id ? { ...item, unread_for_driver: false } : item,
      );
      writeJSON(K.maintenance, next);
      emit();
    },

    async createNotice(input: CreateNoticeInput): Promise<void> {
      const notices = readJSON<Notice[]>(K.notices, SEED_NOTICES);
      const item: Notice = {
        id: newId('nt'),
        date: shortLabel(todayKey()),
        title: input.title,
        body: input.body,
        created_at: new Date().toISOString(),
      };
      notices.unshift(item);
      writeJSON(K.notices, notices);
      emit();
    },

    async updateNotice(id: string, input: CreateNoticeInput): Promise<void> {
      const notices = readJSON<Notice[]>(K.notices, SEED_NOTICES);
      const next = notices.map((item) =>
        item.id === id ? { ...item, title: input.title, body: input.body } : item,
      );
      writeJSON(K.notices, next);
      emit();
    },

    async deleteNotice(id: string): Promise<void> {
      const notices = readJSON<Notice[]>(K.notices, SEED_NOTICES);
      writeJSON(
        K.notices,
        notices.filter((item) => item.id !== id),
      );
      emit();
    },

    async createPersonalNotice(input: CreatePersonalNoticeInput): Promise<void> {
      const list = readJSON<PersonalNotice[]>(K.personalNotices, []);
      const item: PersonalNotice = {
        id: newId('pn'),
        driver_id: input.driver_id,
        driver_name: input.driver_name,
        category: normalizePersonalCategory(input.category),
        title: input.title.trim(),
        body: input.body.trim(),
        created_by: input.created_by?.trim() || '관리자',
        created_at: new Date().toISOString(),
        read_at: null,
      };
      list.unshift(item);
      writeJSON(K.personalNotices, list);
      emit();
    },

    async deletePersonalNotice(id: string): Promise<void> {
      const list = readJSON<PersonalNotice[]>(K.personalNotices, []);
      writeJSON(
        K.personalNotices,
        list.filter((item) => item.id !== id),
      );
      emit();
    },

    async markPersonalNoticeRead(id: string): Promise<void> {
      const list = readJSON<PersonalNotice[]>(K.personalNotices, []);
      const now = new Date().toISOString();
      const next = list.map((item) =>
        item.id === id && !item.read_at ? { ...item, read_at: now } : item,
      );
      writeJSON(K.personalNotices, next);
      emit();
    },

    async listDriverProfiles(): Promise<Profile[]> {
      return DEMO_PROFILES.filter((p) => p.role === 'driver').map((p) => decorateProfile(p));
    },

    async addAmendedDispatch(input: {
      date: string;
      memo: string;
      images: string[];
      created_by?: string;
    }): Promise<void> {
      const list = readJSON<AmendedDispatch[]>(K.amendedDispatches, []);
      const item: AmendedDispatch = {
        id: newId('ad'),
        date: input.date,
        memo: input.memo,
        images: input.images,
        created_at: new Date().toISOString(),
        created_by: input.created_by,
      };
      try {
        localStorage.setItem(K.amendedDispatches, JSON.stringify([item, ...list]));
      } catch {
        throw new Error(
          '저장 공간이 부족해요. 이미지를 더 작게 올리거나 기존 수정 배차표를 삭제해 주세요.',
        );
      }
      emit();
    },

    async deleteAmendedDispatch(id: string): Promise<void> {
      const list = readJSON<AmendedDispatch[]>(K.amendedDispatches, []);
      writeJSON(
        K.amendedDispatches,
        list.filter((item) => item.id !== id),
      );
      emit();
    },

    async parseDispatchImage(input: ParseDispatchImageInput): Promise<ParseDispatchImageResult> {
      void input;
      throw new Error('사진 자동 분석은 Supabase 연결 모드에서만 사용할 수 있어요.');
    },

    async replaceDispatchDay(date: string, rows: DayRowInput[]): Promise<void> {
      const { rows: clean } = sanitizeDayRows(rows);
      if (clean.length === 0) {
        throw new Error('반영할 배차 행이 없어요. 기존 배차표는 그대로 유지됩니다.');
      }
      const overrides = readJSON<Record<string, DayRowInput[]>>(K.dispatchOverrides, {});
      overrides[date] = clean;
      writeJSON(K.dispatchOverrides, overrides);
      emit();
    },

    async savePushSubscription(userId: string, sub: PushSubscriptionPayload): Promise<void> {
      type Stored = PushSubscriptionPayload & { id: string; user_id: string; created_at: string };
      const list = readJSON<Stored[]>(K.push, []);
      const existing = list.find((item) => item.endpoint === sub.endpoint);
      if (existing) {
        existing.user_id = userId;
        existing.p256dh = sub.p256dh;
        existing.auth = sub.auth;
        existing.alarm_enabled = sub.alarm_enabled;
        existing.lead_minutes = sub.lead_minutes;
      } else {
        list.push({ ...sub, id: newId('ps'), user_id: userId, created_at: new Date().toISOString() });
      }
      writeJSON(K.push, list);
    },

    // 로컬(데모) 모드: 순번 임시 변경은 localStorage(manibus.personalOrderSwap.v1)에만 저장된다.
    async savePersonalOrderSwap(userId: string, swap: PersonalOrderSwap, ownCar: string): Promise<void> {
      void userId;
      void swap;
      void ownCar;
    },

    async deletePersonalOrderSwap(userId: string, date: string): Promise<void> {
      void userId;
      void date;
    },

    // 로컬(데모) 모드: 기사별 편성 오버라이드는 localStorage 에만 저장한다.
    async saveRosterOverrides(
      inputs: RosterOverrideInput[],
      updatedBy: string,
      refDate: string,
    ): Promise<void> {
      const map = readJSON<RosterOverrideMap>(K.rosterOverrides, {});
      (Array.isArray(inputs) ? inputs : []).forEach((input) => {
        if (!input || !String(input.driverName ?? '').trim()) return;
        const row = buildRosterOverrideRow(input, updatedBy, refDate);
        const ov = rosterOverrideFromRow(row);
        if (!ov) return;
        map[ov.driverName] = { ...normalizeRosterOverride(ov, { refDate, updatedBy }), updatedAt: row.updated_at, updatedBy: row.updated_by };
      });
      writeJSON(K.rosterOverrides, map);
      emit();
    },

    async deleteRosterOverride(driverName: string): Promise<void> {
      const map = readJSON<RosterOverrideMap>(K.rosterOverrides, {});
      delete map[driverName];
      writeJSON(K.rosterOverrides, map);
      emit();
    },

    subscribe(profile: Profile, onChange: () => void): () => void {
      void profile;
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}
