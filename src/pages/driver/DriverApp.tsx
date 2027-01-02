import { useState } from 'react';
import { AppShell, type TabDef } from '../../components/AppShell';
import { useApp } from '../../context/AppContext';
import { scrollAppToTop } from '../../lib/scrollTop';
import { clearSubTabKeys, DRIVER_SUB_TAB_KEYS } from '../../lib/subTabReset';
import { AllDispatchPage } from './AllDispatchPage';
import { DispatchPage } from './DispatchPage';
import { NoticesPage } from './NoticesPage';
import { RequestsPage } from './RequestsPage';
import { RoutePage } from './RoutePage';

const TABS: TabDef[] = [
  { id: 'dispatch', label: '배차', icon: 'calendar' },
  { id: 'route', label: '노선·내비', icon: 'map-pin' },
  { id: 'allDispatch', label: '전체 배차', icon: 'bus' },
  { id: 'requests', label: '신청', icon: 'list' },
  { id: 'notices', label: '마감·공지', icon: 'bell' },
];

const TAB_KEY = 'manibus.tab.driver';

export function DriverApp() {
  const { profile } = useApp();
  const [tab, setTab] = useState<string>(() => {
    try {
      return sessionStorage.getItem(TAB_KEY) || 'dispatch';
    } catch {
      return 'dispatch';
    }
  });

  // 하단 탭을 누를 때마다 올려 재탭 시에도 이미 마운트된 화면의 서브탭 상태를 첫 칸으로 되돌린다
  const [resetSeq, setResetSeq] = useState(0);

  const changeTab = (id: string) => {
    setTab(id);
    // 하단 탭을 누르면 상단 서브탭도 항상 첫 칸으로 (새로고침만 하면 기존 서브탭 유지)
    clearSubTabKeys(DRIVER_SUB_TAB_KEYS);
    setResetSeq((n) => n + 1);
    // 다른 탭을 누르거나 이미 열린 탭을 다시 눌러도 화면 맨 위로
    scrollAppToTop();
    try {
      sessionStorage.setItem(TAB_KEY, id);
    } catch {
      // 무시
    }
  };

  if (!profile) return null;

  return (
    <AppShell
      subtitle={`${profile.route ?? '9500번'} 광역 · ${profile.name} 기사님`}
      tabs={TABS}
      activeTab={tab}
      onTabChange={changeTab}
    >
      {tab === 'dispatch' && <DispatchPage onOpenNotices={() => changeTab('notices')} />}
      {tab === 'allDispatch' && <AllDispatchPage />}
      {tab === 'route' && <RoutePage />}
      {tab === 'requests' && <RequestsPage key={`requests-${resetSeq}`} />}
      {tab === 'notices' && <NoticesPage />}
    </AppShell>
  );
}
