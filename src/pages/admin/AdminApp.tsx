import { useState } from 'react';
import { AppShell, type TabDef } from '../../components/AppShell';
import { useApp } from '../../context/AppContext';
import { ApprovalsPage } from './ApprovalsPage';
import { DispatchAdminPage } from './DispatchAdminPage';
import { MaintenancePage } from './MaintenancePage';

const TABS: TabDef[] = [
  { id: 'approvals', label: '승인·마감', icon: 'check-circle' },
  { id: 'maintenance', label: '정비 관리', icon: 'wrench' },
  { id: 'dispatch', label: '배차·공지', icon: 'megaphone' },
];

const TAB_KEY = 'manibus.tab.admin';

export function AdminApp() {
  const { profile } = useApp();
  const [tab, setTab] = useState<string>(() => {
    try {
      return sessionStorage.getItem(TAB_KEY) || 'approvals';
    } catch {
      return 'approvals';
    }
  });

  const changeTab = (id: string) => {
    setTab(id);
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
      {tab === 'approvals' && <ApprovalsPage />}
      {tab === 'maintenance' && <MaintenancePage />}
      {tab === 'dispatch' && <DispatchAdminPage />}
    </AppShell>
  );
}
