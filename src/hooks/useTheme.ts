import { useCallback, useEffect, useState } from 'react';
import {
  nextThemeMode,
  readThemeMode,
  resolveTheme,
  saveThemeMode,
  themeModeLabel,
  type Theme,
  type ThemeMode,
} from '../lib/theme';

const TICK_MS = 30 * 1000;

/**
 * 라이트/다크 테마: 기본은 자동(auto)
 *  - 07:00 ~ 17:59 주간(light), 18:00 ~ 06:59 야간(dark) (기기 로컬 시각)
 *  - 30초마다 + 탭 복귀 시 재계산해 열어 둔 채로도 경계 시각에 자동 전환
 *  - 수동 전환은 자동 → 주간 → 야간 → 자동 순환, localStorage 에 저장
 */
export function useTheme(): {
  theme: Theme;
  mode: ThemeMode;
  label: string;
  cycleTheme: () => void;
} {
  const [mode, setMode] = useState<ThemeMode>(() => readThemeMode());
  const [now, setNow] = useState<Date>(() => new Date());

  const theme = resolveTheme(mode, now);
  const label = themeModeLabel(mode, now);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const cycleTheme = useCallback(() => {
    setMode((prev) => {
      const next = nextThemeMode(prev);
      saveThemeMode(next);
      return next;
    });
    setNow(new Date());
  }, []);

  return { theme, mode, label, cycleTheme };
}
