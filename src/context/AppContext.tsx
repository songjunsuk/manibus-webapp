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
  claimAlarmKey,
  buildDepartureAlarmsForLeads,
  departureAlarmTitle,
  loadSentAlarmKeys,
  normalizeAlarmPrefs,
  normalizeLeadMinutesList,
  primaryLeadMinutes,
  type AlarmPrefsData,
} from '../lib/alarmSchedule';
import {
  ensureNotificationPermission,
  getVapidPublicKey,
  notificationSupport,
  showLocalNotification,
  subscribeWebPush,
  type NotificationPermissionState,
} from '../lib/notifications';
import {
  applyPersonalSwapsToAlarmInputs,
  loadPersonalSwaps,
  mergePersonalSwaps,
  removePersonalSwap,
  savePersonalSwap,
  savePersonalSwaps,
  type PersonalOrderSwap,
  type PersonalSwapMap,
} from '../lib/personalOrderSwap';
import { getStore, storeMode } from '../lib/store';
import type { AppSnapshot, ManibusStore, StoreMode } from '../lib/store/types';
import type { Profile } from '../types';

export type AlarmPrefs = AlarmPrefsData;

/** 휴대폰 푸시 알림(Web Push 구독) 상태 — 내 정보 모달의 '🔔 휴대폰 알림 켜기' 버튼용 */
export interface PushState {
  supported: boolean;
  permission: NotificationPermissionState;
  subscribed: boolean;
}

function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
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
  /** 알람 시점 목록(10·5분 전)을 직접 지정 */
  setAlarmLeadMinutes: (leadMinutesList: number[]) => Promise<void>;
  /** 알람 시점 칩 하나를 켜거나 끈다 (마지막 한 개는 남긴다) */
  toggleAlarmLeadMinute: (minutes: number) => Promise<void>;
  /** 휴대폰 푸시 알림(Web Push) 상태와 원탭 켜기 */
  push: PushState;
  pushBusy: boolean;
  refreshPushState: () => Promise<void>;
  enablePush: () => Promise<void>;
  notify: (message: string) => void;
  /** 기사모드 '내 화면·내 알람만 임시 순번 변경' (localStorage 전용 · DB 쓰기 없음) */
  personalSwaps: PersonalSwapMap;
  applyOrderSwap: (swap: PersonalOrderSwap) => void;
  clearOrderSwap: (date: string) => void;
}

const DEFAULT_ALARM: AlarmPrefs = { enabled: false, leadMinutes: 10, leadMinutesList: [10] };

const AppContext = createContext<AppContextValue | null>(null);

function loadAlarmPrefs(profileId: string): AlarmPrefs {
  try {
    const raw = localStorage.getItem(`manibus.alarm.v1.${profileId}`);
    if (!raw) return { ...DEFAULT_ALARM, leadMinutesList: [...DEFAULT_ALARM.leadMinutesList] };
    return normalizeAlarmPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ALARM, leadMinutesList: [...DEFAULT_ALARM.leadMinutesList] };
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
  const [push, setPush] = useState<PushState>({
    supported: false,
    permission: 'default',
    subscribed: false,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  // 내 화면·내 알람만 바꾸는 임시 순번 변경 (기기 localStorage 전용, DB 쓰기 없음)
  const [personalSwaps, setPersonalSwaps] = useState<PersonalSwapMap>(() => loadPersonalSwaps());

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
  // 로그인·스냅샷 새로고침 시 서버(personal_order_swaps)의 내 행을 localStorage 와 병합한다.
  const mergeSnapshotSwaps = useCallback((snap: AppSnapshot | null, driverName: string) => {
    const dbSwaps = snap?.personalOrderSwaps;
    if (!dbSwaps || !driverName) return;
    const current = loadPersonalSwaps();
    const next = mergePersonalSwaps(current, driverName, dbSwaps);
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    savePersonalSwaps(next);
    setPersonalSwaps(next);
  }, []);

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
            mergeSnapshotSwaps(snap, restored.name);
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
  }, [store, mergeSnapshotSwaps]);

  const refresh = useCallback(async () => {
    if (!profile) return;
    try {
      const snap = await store.fetchSnapshot(profile);
      setSnapshot(snap);
      mergeSnapshotSwaps(snap, profile.name);
    } catch (error) {
      notify(error instanceof Error ? error.message : '데이터를 새로 불러오지 못했어요.');
    }
  }, [profile, store, notify, mergeSnapshotSwaps]);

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
        mergeSnapshotSwaps(snap, nextProfile.name);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : '로그인에 실패했어요.';
      }
    },
    [store, mergeSnapshotSwaps],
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
        notify(`${departureAlarmTitle(profile.route ?? '9500번', off.leadMinutesList)}을 껐어요.`);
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
      const alarmTitle = departureAlarmTitle(profile.route ?? '9500번', on.leadMinutesList);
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
              lead_minutes_list: on.leadMinutesList,
            });
            setPush({ supported: true, permission: 'granted', subscribed: true });
            notify(
              `${alarmTitle}이 켜졌어요. 앱을 닫아도 백그라운드 푸시로 알려드려요.`,
            );
            return;
          } catch (error) {
            console.warn('[manibus] 푸시 구독 저장 실패:', error);
          }
        }
        notify(
          `${alarmTitle}이 켜졌어요. (푸시 구독은 앱을 홈 화면에 설치한 배포 환경에서 동작해요)`,
        );
      } else {
        notify(`${alarmTitle}이 켜졌어요. 지금은 앱이 열려 있을 때 알려드려요.`);
      }
    },
    [alarm, notify, profile, store],
  );

  /** 이미 켜 둔 Web Push 구독의 lead_minutes 를 대표 값(10 또는 5)으로 갱신 저장 */
  const syncPushLeadMinutes = useCallback(
    async (prefs: AlarmPrefs) => {
      if (!profile || !prefs.enabled) return;
      if (!pushSupported()) return;
      const vapidKey = getVapidPublicKey();
      if (!vapidKey) return;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const existing = reg ? await reg.pushManager.getSubscription() : null;
        if (!existing) return;
        const payload = await subscribeWebPush(vapidKey);
        if (!payload) return;
        await store.savePushSubscription(profile.id, {
          ...payload,
          alarm_enabled: true,
          lead_minutes: prefs.leadMinutes,
          lead_minutes_list: prefs.leadMinutesList,
        });
      } catch (error) {
        console.warn('[manibus] 알람 시점 갱신 저장 실패:', error);
      }
    },
    [profile, store],
  );

  const setAlarmLeadMinutes = useCallback(
    async (leadMinutesList: number[]) => {
      if (!profile) return;
      const normalized = normalizeLeadMinutesList(leadMinutesList);
      const next: AlarmPrefs = {
        enabled: alarm.enabled,
        leadMinutes: primaryLeadMinutes(normalized),
        leadMinutesList: normalized,
      };
      setAlarm(next);
      saveAlarmPrefs(profile.id, next);
      if (alarm.enabled) await syncPushLeadMinutes(next);
    },
    [alarm.enabled, profile, syncPushLeadMinutes],
  );

  const toggleAlarmLeadMinute = useCallback(
    async (minutes: number) => {
      if (!profile) return;
      const current = normalizeLeadMinutesList(alarm.leadMinutesList);
      const has = current.includes(minutes);
      // 마지막 남은 칩은 끌 수 없다 — 알람 전체는 스위치로 끈다.
      if (has && current.length <= 1) return;
      const nextList = has
        ? current.filter((n) => n !== minutes)
        : normalizeLeadMinutesList([...current, minutes]);
      await setAlarmLeadMinutes(nextList);
    },
    [alarm.leadMinutesList, profile, setAlarmLeadMinutes],
  );

  // 휴대폰 푸시 알림(Web Push) 구독 상태 확인
  const refreshPushState = useCallback(async () => {
    const permission = notificationSupport();
    if (!pushSupported()) {
      setPush({ supported: false, permission, subscribed: false });
      return;
    }
    let subscribed = false;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      subscribed = Boolean(sub);
    } catch {
      subscribed = false;
    }
    setPush({ supported: true, permission, subscribed });
  }, []);

  useEffect(() => {
    if (profile) void refreshPushState();
  }, [profile, refreshPushState]);

  // '🔔 휴대폰 알림 켜기' 원탭: 권한 허용 → pushManager.subscribe → push_subscriptions 저장
  const enablePush = useCallback(async () => {
    if (!profile) return;
    if (!pushSupported()) {
      notify('이 브라우저는 휴대폰 알림을 지원하지 않아요.');
      return;
    }
    const vapidKey = getVapidPublicKey();
    if (!vapidKey) {
      notify('푸시 알림 설정이 아직 준비되지 않았어요.');
      return;
    }
    setPushBusy(true);
    try {
      const permission = await ensureNotificationPermission();
      if (permission === 'denied') {
        notify(
          '알림 권한이 차단되어 있어요. 주소창의 사이트 설정에서 알림을 허용해 주세요.',
        );
        await refreshPushState();
        return;
      }
      if (permission !== 'granted') {
        notify('알림 권한을 허용해야 휴대폰 알림이 와요.');
        return;
      }
      const payload = await subscribeWebPush(vapidKey);
      if (!payload) {
        notify('푸시 구독에 실패했어요. 잠시 후 다시 시도해 주세요.');
        await refreshPushState();
        return;
      }
      await store.savePushSubscription(profile.id, {
        ...payload,
        alarm_enabled: true,
        lead_minutes: alarm.leadMinutes,
        lead_minutes_list: alarm.leadMinutesList,
      });
      setPush({ supported: true, permission: 'granted', subscribed: true });
      notify(
        profile.role === 'admin'
          ? '휴대폰 알림이 켜졌어요. 앱을 닫아도 연차·정비 신청·개별 공지가 와요.'
          : '휴대폰 알림이 켜졌어요. 앱을 닫아도 개별 공지·출발 알림이 와요.',
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : '휴대폰 알림을 켜지 못했어요.');
    } finally {
      setPushBusy(false);
    }
  }, [alarm.leadMinutes, alarm.leadMinutesList, notify, profile, refreshPushState, store]);

  const applyOrderSwap = useCallback(
    (swap: PersonalOrderSwap) => {
      const next = savePersonalSwap(swap);
      setPersonalSwaps(next);
      notify(`${swap.partnerName}님과 순번을 바꿨어요. 내 화면과 알람에만 적용돼요.`);
      if (!profile) return;
      // 백그라운드 푸시(앱이 꺼졌을 때)도 바뀐 순번 기준으로 오도록 본인 전용 테이블에 저장.
      // 오프라인·오류 시에도 로컬 화면은 그대로 유지하고 콘솔 경고만 남긴다.
      const ownCar = snapshot?.dispatch.myDates?.find((day) => day.key === swap.date)?.car ?? '';
      void store.savePersonalOrderSwap(profile.id, swap, ownCar).catch((error) => {
        console.warn('[manibus] 순번 변경 서버 저장 실패(로컬 화면은 유지):', error);
      });
    },
    [notify, profile, snapshot, store],
  );

  const clearOrderSwap = useCallback(
    (date: string) => {
      if (!profile) return;
      const next = removePersonalSwap(profile.name, date);
      setPersonalSwaps(next);
      notify('원래 배차로 되돌렸어요.');
      void store.deletePersonalOrderSwap(profile.id, date).catch((error) => {
        console.warn('[manibus] 순번 변경 서버 삭제 실패(로컬 화면은 유지):', error);
      });
    },
    [notify, profile, store],
  );

  // 내 배차 임시 순번 변경을 반영한 로컬 알람 입력 (원본 스냅샷은 그대로 둔다)
  const alarmInputs = useMemo(() => {
    if (!profile) return null;
    return applyPersonalSwapsToAlarmInputs(
      snapshot?.dispatch.myDates,
      snapshot?.dispatch.dates,
      profile.name,
      personalSwaps,
    );
  }, [profile, snapshot, personalSwaps]);

  // 앱이 열려 있는 동안 회차별 출발 전 로컬 알림 예약 (7일 이내 배차)
  // 선택한 모든 시점(10분 전·5분 전)의 기점(부평) 출발 + 회차지(양재) 출발 알람을 예약하고,
  // 같은 알람(키에 시점 포함)은 한 번만 보낸다.
  useEffect(() => {
    if (!profile || profile.role !== 'driver' || !alarm.enabled || !snapshot) return undefined;
    const timers: number[] = [];
    const now = Date.now();
    const sentKeys = loadSentAlarmKeys(profile.id, now);
    if (!alarmInputs) return undefined;
    const alarms = buildDepartureAlarmsForLeads(
      alarmInputs.myDates,
      alarmInputs.dates,
      profile.name,
      alarm.leadMinutesList,
      now,
      undefined,
      sentKeys,
    );
    alarms.forEach((alarm) => {
      const timerId = window.setTimeout(() => {
        // 여러 탭·재예약에서 같은 알람이 두 번 울리지 않도록 보낸 기록을 먼저 확인한다.
        if (!claimAlarmKey(profile.id, alarm.key, Date.now())) return;
        void showLocalNotification(alarm.title, alarm.body, `dispatch-alarm-${alarm.key}`).then(
          (shown) => {
            notify(shown ? alarm.toastShown : alarm.toastFallback);
          },
        );
      }, Math.max(0, alarm.triggerAt - now));
      timers.push(timerId);
    });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [profile, snapshot, alarmInputs, alarm.enabled, alarm.leadMinutesList, notify]);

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
      setAlarmLeadMinutes,
      toggleAlarmLeadMinute,
      push,
      pushBusy,
      refreshPushState,
      enablePush,
      notify,
      personalSwaps,
      applyOrderSwap,
      clearOrderSwap,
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
      setAlarmLeadMinutes,
      toggleAlarmLeadMinute,
      push,
      pushBusy,
      refreshPushState,
      enablePush,
      notify,
      personalSwaps,
      applyOrderSwap,
      clearOrderSwap,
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
