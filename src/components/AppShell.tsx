import { useState, type ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { useTheme } from '../hooks/useTheme';
import { useWakeLock } from '../hooks/useWakeLock';
import { Icon, type IconName } from './Icons';
import { ProfileModal } from './ProfileModal';

export interface TabDef {
  id: string;
  label: string;
  icon: IconName;
}

interface AppShellProps {
  subtitle: string;
  tabs: TabDef[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: ReactNode;
}

export function AppShell({ subtitle, tabs, activeTab, onTabChange, children }: AppShellProps) {
  const { signOut, storeMode } = useApp();
  const { theme, label: themeLabel, cycleTheme } = useTheme();
  const wakeLock = useWakeLock();
  const [profileOpen, setProfileOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // '노선 · 이름' 부제를 두 줄로 나눈다: 첫째 줄 노선(예: 9500번 광역), 둘째 줄 이름(예: 송준석 기사님)
  const subtitleParts = subtitle.split(' · ');
  const subtitleLine1 = subtitleParts[0] ?? subtitle;
  const subtitleLine2 = subtitleParts.slice(1).join(' · ');

  // 홈 화면 바로가기(PWA standalone)에는 브라우저 새로고침 버튼이 없어서 헤더에서 바로 새로고침한다.
  // 서비스워커 업데이트를 한 번 확인한 뒤 페이지를 다시 불러온다 (로그인 세션은 그대로 유지).
  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if ('serviceWorker' in navigator) {
        const registration = await Promise.race([
          navigator.serviceWorker.getRegistration(),
          new Promise<undefined>((resolve) =>
            window.setTimeout(() => resolve(undefined), 1500),
          ),
        ]);
        if (registration) {
          await Promise.race([
            registration.update().catch(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
          ]);
        }
      }
    } catch {
      // 서비스워커 갱신을 확인하지 못해도 새로고침은 계속한다.
    }
    window.location.reload();
  };

  return (
    <>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <div className="brand-bus" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22">
                <rect x="7.6" y="15.6" width="1.7" height="3" rx="0.85" fill="#fff" />
                <rect x="14.7" y="15.6" width="1.7" height="3" rx="0.85" fill="#fff" />
                <rect x="6" y="4.6" width="12" height="11.6" rx="2.25" fill="#fff" />
                <rect x="7.6" y="6.9" width="8.8" height="3.8" rx="0.8" fill="#C62828" />
                <circle cx="9" cy="13.1" r="0.9" fill="#C62828" />
                <circle cx="15" cy="13.1" r="0.9" fill="#C62828" />
              </svg>
            </div>
            <div className="brand-text">
              <h1>마니버스</h1>
              {subtitleLine2 ? (
                <div className="brand-sub-two">
                  <p className="brand-line1">{subtitleLine1}</p>
                  <p className="brand-line2">{subtitleLine2}</p>
                </div>
              ) : (
                <p>{subtitle}</p>
              )}
            </div>
          </div>

          <div className="top-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={cycleTheme}
              aria-label={`테마: ${themeLabel} · 누르면 다음 모드`}
              title={`테마: ${themeLabel} (누르면 자동 → 주간 → 야간 → 자동)`}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <button
              type="button"
              className={`icon-btn${refreshing ? ' is-refreshing' : ''}`}
              onClick={() => void handleRefresh()}
              aria-label="새로고침"
              title="새로고침"
              disabled={refreshing}
            >
              <Icon name="rotate" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setProfileOpen(true)}
              aria-label="내 정보"
              title="내 정보"
            >
              <Icon name="user" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                void signOut();
              }}
              aria-label="로그아웃"
              title="로그아웃"
            >
              <Icon name="logout" />
            </button>
          </div>
        </header>

        <div className="wakelock-row">
          <button
            type="button"
            className="wakelock-chip theme-chip"
            title={`테마: ${themeLabel} · 누르면 자동 → 주간 → 야간 → 자동\n(자동: 07:00 주간, 18:00 야간)`}
            aria-label={`테마: ${themeLabel} · 누르면 다음 모드`}
            onClick={cycleTheme}
          >
            <span aria-hidden="true">{theme === 'dark' ? '🌙' : '☀️'}</span>
            <span>테마 · {themeLabel}</span>
          </button>
          <button
            type="button"
            className={`wakelock-chip${wakeLock.enabled ? ' on' : ''}`}
            aria-pressed={wakeLock.enabled}
            title="앱 사용 중 핸드폰 화면이 꺼지지 않게 유지합니다 (Screen Wake Lock)"
            onClick={wakeLock.toggle}
          >
            <span className="wakelock-dot" aria-hidden="true" />
            <span>
              화면 켜짐 유지
              {!wakeLock.supported
                ? ' · 미지원'
                : wakeLock.enabled && !wakeLock.active
                  ? ' · 대기'
                  : ''}
            </span>
          </button>
        </div>

        <main className="app-content">
          {children}

          <p className="caption app-caption">
            마니버스 직원용 배차 앱 ·{' '}
            {storeMode === 'local' ? '로컬 저장 모드(localStorage)' : 'Supabase 연결됨'} ·
            데이터 기준 <span>매일 오후 2시 배차표 갱신</span>
          </p>
        </main>
      </div>

      <nav className="tabbar" aria-label="하단 메뉴">
        <div className={`tabbar-inner${tabs.length === 3 ? ' cols-3' : tabs.length === 5 ? ' cols-5' : ''}`}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tab-btn${activeTab === tab.id ? ' active' : ''}`}
              onClick={() => onTabChange(tab.id)}
              aria-current={activeTab === tab.id ? 'page' : undefined}
            >
              <Icon name={tab.icon} size={20} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}
