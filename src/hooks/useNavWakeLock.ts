import { useEffect, useRef } from 'react';

/**
 * GPS 내비가 켜져 있는 동안 화면이 자동으로 꺼지지 않게 잡아 두는 Screen Wake Lock.
 * - 내비 시작과 동시에 `navigator.wakeLock.request('screen')` 요청
 * - 화면이 꺼졌다가 다시 보이면(visibilitychange) 자동으로 다시 획득
 * - 내비 종료·언마운트 시 sentinel 해제
 * - 미지원 브라우저·절전 모드 거부는 조용히 무시
 */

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

export function useNavWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;

    const requestLock = async () => {
      if (cancelled) return;
      const nav =
        typeof navigator !== 'undefined' ? (navigator as WakeLockNavigator) : null;
      if (!nav?.wakeLock) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const current = sentinelRef.current;
      if (current && !current.released) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
        });
      } catch {
        // 미지원 환경·절전 모드 거부 등은 조용히 무시
      }
    };

    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) void current.release().catch(() => undefined);
    };
  }, [active]);
}
