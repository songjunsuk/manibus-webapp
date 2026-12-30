export type Theme = 'light' | 'dark';
export type ThemeMode = 'auto' | 'light' | 'dark';

/** 새 자동 테마 모드 저장 키 (기존 수동 키 manibus.theme 는 1회 마이그레이션 후 제거) */
export const THEME_MODE_KEY = 'manibus.themeMode';
export const LEGACY_THEME_KEY = 'manibus.theme';

/** 07:00 ~ 17:59 → 주간(light), 18:00 ~ 06:59 → 야간(dark) */
export const DAY_START_HOUR = 7;
export const NIGHT_START_HOUR = 18;

/** 기기 로컬 시각 기준 주간/야간 판정 */
export function themeForTime(date: Date = new Date()): Theme {
  const h = date.getHours();
  return h >= DAY_START_HOUR && h < NIGHT_START_HOUR ? 'light' : 'dark';
}

export function resolveTheme(mode: ThemeMode, date: Date = new Date()): Theme {
  if (mode === 'light' || mode === 'dark') return mode;
  return themeForTime(date);
}

/** 자동 → 주간 → 야간 → 자동 */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  if (mode === 'auto') return 'light';
  if (mode === 'light') return 'dark';
  return 'auto';
}

/** 자동(주간) / 자동(야간) / 주간 / 야간 */
export function themeModeLabel(mode: ThemeMode, date: Date = new Date()): string {
  if (mode === 'auto') return themeForTime(date) === 'dark' ? '자동(야간)' : '자동(주간)';
  return mode === 'dark' ? '야간' : '주간';
}

export function readThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_MODE_KEY);
    if (raw === 'auto' || raw === 'light' || raw === 'dark') return raw;
    // 옛 수동 테마 키가 남아 있으면 이번 1회 제거하고 새 기본값 auto 로 전환
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // 무시
  }
  return 'auto';
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_MODE_KEY, mode);
  } catch {
    // 무시
  }
}
