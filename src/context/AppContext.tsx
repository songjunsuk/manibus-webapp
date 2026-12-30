import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  computeAlarmTime,
  ensureNotificationPermission,
  getVapidPublicKey,
  showLocalNotification,
  subscribeWebPush,
} from '../lib/notifications';
import { getStore, storeMode } from '../lib/store';
import type { AppSnapshot, ManibusStore, StoreMode } from '../lib/store/types';
import type { Profile } from '../types';

export interface AlarmPrefs {
  enabled: boolean;
  leadMinutes: number;
}

interface AppContextValue {
  store: ManibusStore;
  storeMode: StoreMode;
  profile: Profile | null;
  snapshot: AppSnapshot | null;
  ready: boolean;
  refresh: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  changePassword: (currentPassword: string, nextPassword: string) => Promise<string | null>;
  checks: Record<string, boolean>;
  toggleCheck: (deadlineId: string) => void;
  alarm: AlarmPrefs;
  setAlarmEnabled: (enabled: boolean) => Promise<void>;
  notify: (message: string) => void;
}

const DEFAULT_ALARM: AlarmPrefs = { enabled: false, leadMinutes: 10 };

const AppContext = createContext<AppContextValue | null>(null);

function loadAlarmPrefs(profileId: string): AlarmPrefs {
  try {
    const raw = localStorage.getItem(`manibus.alarm.v1.${profileId}`);
    if (!raw) return { ...DEFAULT_ALARM };
    const parsed = JSON.parse(raw) as Partial<AlarmPrefs>;
    return {
      enabled: Boolean(parsed.enabled),
      leadMinutes:
        typeof parsed.leadMinutes === 'number' && parsed.leadMinutes > 0
          ? parsed.leadMinutes
          : 10,
    };
  } catch {
    return { ...DEFAULT_ALARM };
  }
}

function saveAlarmPrefs(profileId: string, prefs: AlarmPrefs): void {
  try {
    localStorage.setItem(`manibus.alarm.v1.${profileId}`, JSON.stringify(prefs));
  } catch {
    // 무시
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const store = useMemo<ManibusStore>(() => getStore(), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [alarm, setAlarm] = useState<AlarmPrefs>(DEFAULT_ALARM);
  const [toastMessage, setToastMessage] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(''), 2800);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  // 세션 복원 (로컬: localStorage / Supabase: auth 세션)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const restored = await store.restoreSession();
        if (restored) {
          const snap = await store.fetchSnapshot(restored);
          if (!cancelled) {
            setProfile(restored);
            setSnapshot(snap);
          }
        }
      } catch (error) {
        console.warn('[manibus] 세션 복원 실패:', error);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const refresh = useCallback(async () => {
    if (!profile) return;
    try {
      const snap = await store.fetchSnapshot(profile);
      setSnapshot(snap);
    } catch (error) {
      notify(error instanceof Error ? error.message : '데이터를 새로 불러오지 못했어요.');
    }
  }, [profile, store, notify]);

  // 다른 탭/상대방(관리자↔기사님)의 변경을 즉시 반영
  useEffect(() => {
    if (!profile) return undefined;
    const unsubscribe = store.subscribe(profile, () => {
      void store
        .fetchSnapshot(profile)
        .then((snap) => setSnapshot(snap))
        .catch(() => undefined);
    });
    return unsubscribe;
  }, [profile, store]);

  // 기기별 마감 체크 상태
  useEffect(() => {
    if (!profile) {
      setChecks({});
      return;
    }
    try {
      const raw = localStorage.getItem(`manibus.checks.${profile.id}`);
      setChecks(raw ? (JSON.parse(raw) as Record<string, boolean>) : {});
    } catch {
      setChecks({});
    }
    setAlarm(loadAlarmPrefs(profile.id));
  }, [profile]);

  const toggleCheck = useCallback(
    (deadlineId: string) => {
      setChecks((prev) => {
        const next = { ...prev, [deadlineId]: !prev[deadlineId] };
        if (profile) {
          try {
            localStorage.setItem(`manibus.checks.${profile.id}`, JSON.stringify(next));
          } catch {
            // 무시
          }
        }
        return next;
      });
    },
    [profile],
  );

  const signIn = useCallback(
    async (identifier: string, password: string): Promise<string | null> => {
      try {
        const nextProfile = await store.signIn(identifier, password);
        const snap = await store.fetchSnapshot(nextProfile);
        setProfile(nextProfile);
        setSnapshot(snap);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : '로그인에 실패했어요.';
      }
    },
    [store],
  );

  const signOut = useCallback(async () => {
    try {
      await store.signOut();
    } catch (error) {
      console.warn('[manibus] 로그아웃 실패:', error);
    }
    setProfile(null);
    setSnapshot(null);
    notify('로그아웃되었어요.');
  }, [store, notify]);

  const changePassword = useCallback(
    async (currentPassword: string, nextPassword: string): Promise<string | null> => {
      if (!profile) return '로그인이 필요해요.';
      try {
        const updated = await store.changePassword(profile, currentPassword, nextPassword);
        setProfile(updated);
        notify('비밀번호가 변경되었어요.');
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : '비밀번호 변경에 실패했어요.';
      }
    },
    [profile, store, notify],
  );

  const setAlarmEnabled = useCallback(
    async (enabled: boolean) => {
      if (!profile) return;
      if (!enabled) {
        const off: AlarmPrefs = { ...alarm, enabled: false };
        setAlarm(off);
        saveAlarmPrefs(profile.id, off);
        notify('출발 10분 전 알람을 껐어요.');
        return;
      }

      const permission = await ensureNotificationPermission();
      if (permission === 'unsupported') {
        notify('이 브라우저는 알림을 지원하지 않아요.');
        return;
      }
      if (permission === 'denied') {
        notify(
          '브라우저 알림 권한이 차단되어 있어요. 주소창의 사이트 설정에서 알림을 허용해 주세요.',
        );
        return;
      }

      const on: AlarmPrefs = { ...alarm, enabled: true };
      setAlarm(on);
      saveAlarmPrefs(profile.id, on);

      const vapidKey = getVapidPublicKey();
      if (vapidKey) {
        const payload = await subscribeWebPush(vapidKey);
        if (payload) {
          try {
            await store.savePushSubscription(profile.id, {
              ...payload,
              alarm_enabled: true,
              lead_minutes: on.leadMinutes,
            });
            notify('출발 10분 전 알람이 켜졌어요. 앱을 닫아도 백그라운드 푸시로 알려드려요.');
            return;
          } catch (error) {
            console.warn('[manibus] 푸시 구독 저장 실패:', error);
          }
        }
        notify('출발 10분 전 알람이 켜졌어요. (푸시 구독은 앱을 홈 화면에 설치한 배포 환경에서 동작해요)');
      } else {
        notify('출발 10분 전 알람이 켜졌어요. 지금은 앱이 열려 있을 때 알려드려요.');
      }
    },
    [alarm, notify, profile, store],
  );

  // 앱이 열려 있는 동안 출발 10분 전 로컬 알림 예약 (7일 이내 배차)
  useEffect(() => {
    if (!profile || profile.role !== 'driver' || !alarm.enabled || !snapshot) return undefined;
    const timers: number[] = [];
    const now = Date.now();
    const horizon = now + 7 * 24 * 60 * 60 * 1000;
    snapshot.dispatch.myDates.forEach((day) => {
      if (!day.firstStart) return;
      const alarmAt = computeAlarmTime(day.key, day.firstStart, alarm.leadMinutes);
      if (!alarmAt) return;
      const triggerAt = alarmAt.getTime();
      if (triggerAt <= now || triggerAt > horizon) return;
      const timerId = window.setTimeout(() => {
        const title = `${day.route} ${day.firstStart} 출발 ${alarm.leadMinutes}분 전`;
        const body = `${day.label}(${day.dow}) 순번 ${day.order} · ${day.car} · 1회차 ${day.firstStart}`;
        void showLocalNotification(title, body, `dispatch-alarm-${day.key}`).then((shown) => {
          notify(
            shown
              ? `${day.label} ${day.firstStart} 출발 ${alarm.leadMinutes}분 전 알림을 보냈어요.`
              : `${day.label} ${day.firstStart} 출발까지 ${alarm.leadMinutes}분 남았어요.`,
          );
        });
      }, triggerAt - now);
      timers.push(timerId);
    });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [profile, snapshot, alarm.enabled, alarm.leadMinutes, notify]);

  const value = useMemo<AppContextValue>(
    () => ({
      store,
      storeMode,
      profile,
      snapshot,
      ready,
      refresh,
      signIn,
      signOut,
      changePassword,
      checks,
      toggleCheck,
      alarm,
      setAlarmEnabled,
      notify,
    }),
    [
      store,
      profile,
      snapshot,
      ready,
      refresh,
      signIn,
      signOut,
      changePassword,
      checks,
      toggleCheck,
      alarm,
      setAlarmEnabled,
      notify,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className={toastMessage ? 'toast show' : 'toast'} role="status" aria-live="polite">
        {toastMessage}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp 은 AppProvider 안에서 사용해야 합니다.');
  return ctx;
}
