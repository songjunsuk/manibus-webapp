import { SEED_DISPATCH } from '../../data/seedDispatch';
import {
  ADMIN_LOGIN_ALIASES,
  DEMO_PROFILES,
  INITIAL_PASSWORD,
  SEED_CLOSED_DATES,
  SEED_DEADLINES,
  SEED_LEAVES,
  SEED_MAINTENANCE,
  SEED_NOTICES,
} from '../../data/seedStore';
import {
  dateKeyToDow,
  shortLabel,
  todayKey,
} from '../date';
import { newId } from '../id';
import type {
  DispatchRow,
  LeaveRequest,
  MaintenanceRequest,
  MyDay,
  Notice,
  Profile,
  PushSubscriptionPayload,
} from '../../types';
import type { AppSnapshot, CreateLeaveInput, CreateMaintenanceInput, CreateNoticeInput, MaintenancePatch, ManibusStore } from './types';

const K = {
  closedDates: 'manibus.v1.closed_dates',
  leaves: 'manibus.v1.leaves',
  maintenance: 'manibus.v1.maintenance',
  notices: 'manibus.v1.notices',
  legacyDeadlines: 'manibus.v1.deadlines',
  cleanSeed: 'manibus.v2.clean_seed',
  passwords: 'manibus.v1.passwords',
  session: 'manibus.v1.session',
  push: 'manibus.v1.push_subscriptions',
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

/** 시드 `byDate` 에서 특정 기사님의 날짜별 배차를 만들어 준다 (송준석 외 데모 계정용) */
function buildMyDatesForDriver(name: string, byDate: Record<string, DispatchRow[]>): MyDay[] {
  const result: MyDay[] = [];
  Object.keys(byDate)
    .sort()
    .forEach((dateKey) => {
      byDate[dateKey]
        .filter((row) => row.driver === name)
        .forEach((row) => {
          const start = row.time.split('~')[0] || row.time;
          result.push({
            key: dateKey,
            label: shortLabel(dateKey),
            dow: dateKeyToDow(dateKey),
            type: row.shift,
            route: row.route,
            order: row.order,
            car: row.car,
            firstStart: start,
            trips: [`1회차 ${row.time}`],
            note: `순번 ${row.order} · ${row.shift} 근무`,
          });
        });
    });
  return result;
}

export function createLocalStore(): ManibusStore {
  if (typeof window !== 'undefined') {
    runCleanSeedReset();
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
      return found ? decorateProfile(found) : null;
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
      const myDates =
        profile.role === 'driver'
          ? profile.name === '송준석'
            ? clone(SEED_DISPATCH.myDates)
            : buildMyDatesForDriver(profile.name, SEED_DISPATCH.byDate)
          : [];
      return {
        dispatch: {
          ...clone(SEED_DISPATCH),
          myDates,
        },
        closedDates: readJSON<Record<string, boolean>>(K.closedDates, SEED_CLOSED_DATES),
        leaves: readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES),
        maintenance: readJSON<MaintenanceRequest[]>(K.maintenance, SEED_MAINTENANCE),
        notices: readJSON<Notice[]>(K.notices, SEED_NOTICES),
        deadlines: clone(SEED_DEADLINES),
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

    async createLeaveRequest(input: CreateLeaveInput): Promise<void> {
      const leaves = readJSON<LeaveRequest[]>(K.leaves, SEED_LEAVES);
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
        status: '접수',
        replace_car: '',
        admin_note: '',
        unread_for_driver: false,
        updated_at: now,
        created_at: now,
      };
      maintenance.unshift(item);
      writeJSON(K.maintenance, maintenance);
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

    subscribe(profile: Profile, onChange: () => void): () => void {
      void profile;
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}
