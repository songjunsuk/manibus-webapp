import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 앱 사용 중 핸드폰 화면 꺼짐 방지 (Screen Wake Lock API)
 * - 앱이 보이는 동안 자동으로 `navigator.wakeLock.request('screen')` 요청
 * - 백그라운드 → 포그라운드 복귀(visibilitychange) 시 자동 재요청
 * - 미지원 브라우저·절전 모드 거부(NotAllowedError 등)는 콘솔 에러 없이 조용히 무시
 * - 기본 ON, 헤더의 "화면 켜짐 유지" 칩으로 켜고 끌 수 있음 (localStorage에 설정 저장)
 */

const PREF_KEY = 'manibus.wakelock';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

type WakeLockNavigator = Navigator & {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
};

export interface WakeLockState {
  /** 사용자 설정 (기본 true) */
  enabled: boolean;
  /** 지금 실제로 화면 꺼짐 방지가 걸려 있는지 */
  active: boolean;
  /** 이 브라우저가 Wake Lock API를 지원하는지 */
  supported: boolean;
  toggle: () => void;
}

function getWakeNavigator(): WakeLockNavigator | null {
  if (typeof navigator === 'undefined') return null;
  return navigator as WakeLockNavigator;
}

export function useWakeLock(): WakeLockState {
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PREF_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const supported = Boolean(getWakeNavigator()?.wakeLock);

  const requestLock = useCallback(async () => {
    if (!enabled) return;
    const nav = getWakeNavigator();
    if (!nav?.wakeLock) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (sentinelRef.current && !sentinelRef.current.released) {
      setActive(true);
      return;
    }
    try {
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(!sentinel.released);
      sentinel.addEventListener?.('release', () => {
        if (sentinelRef.current === sentinel) sentinelRef.current = null;
        setActive(false);
      });
    } catch {
      // 미지원 브라우저·절전 모드 거부(NotAllowedError 등)는 조용히 무시
      setActive(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      setActive(false);
      if (current && !current.released) void current.release().catch(() => undefined);
      return undefined;
    }
    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, requestLock]);

  useEffect(
    () => () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) void current.release().catch(() => undefined);
    },
    [],
  );

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PREF_KEY, next ? '1' : '0');
      } catch {
        // 무시
      }
      return next;
    });
  }, []);

  return { enabled, active, supported, toggle };
}
