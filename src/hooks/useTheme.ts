import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

/** 라이트/다크 테마: 기본은 기기 설정(prefers-color-scheme), 수동 전환은 localStorage 에 저장 */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('manibus.theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // 무시
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('manibus.theme', next);
      } catch {
        // 무시
      }
      return next;
    });
  }, []);

  return { theme, toggleTheme };
}
