import { useState } from 'react';
import { AppShell, type TabDef } from '../../components/AppShell';
import { useApp } from '../../context/AppContext';
import { scrollAppToTop } from '../../lib/scrollTop';
import { AdminNoticesPage } from './AdminNoticesPage';
import { ApprovalsPage } from './ApprovalsPage';
import { DispatchAdminPage } from './DispatchAdminPage';
import { MaintenancePage } from './MaintenancePage';

const TABS: TabDef[] = [
  { id: 'dispatch', label: '배차', icon: 'calendar' },
  { id: 'approvals', label: '승인·마감', icon: 'check-circle' },
  { id: 'maintenance', label: '정비', icon: 'wrench' },
  { id: 'notices', label: '공지', icon: 'megaphone' },
];

const TAB_KEY = 'manibus.tab.admin';

export function AdminApp() {
  const { profile } = useApp();
  const [tab, setTab] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem(TAB_KEY);
      return saved && TABS.some((item) => item.id === saved) ? saved : 'dispatch';
    } catch {
      return 'dispatch';
    }
  });

  const changeTab = (id: string) => {
    setTab(id);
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
      subtitle={`배차·정비 관리자 · ${profile.name}`}
      tabs={TABS}
      activeTab={tab}
      onTabChange={changeTab}
    >
      {tab === 'dispatch' && <DispatchAdminPage />}
      {tab === 'approvals' && <ApprovalsPage />}
      {tab === 'maintenance' && <MaintenancePage />}
      {tab === 'notices' && <AdminNoticesPage />}
    </AppShell>
  );
}
