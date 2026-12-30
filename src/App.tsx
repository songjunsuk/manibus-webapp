import { AppProvider, useApp } from './context/AppContext';
import { AdminApp } from './pages/admin/AdminApp';
import { DriverApp } from './pages/driver/DriverApp';
import { LoginPage } from './pages/LoginPage';

function Root() {
  const { profile, ready } = useApp();

  if (!ready) {
    return (
      <div className="splash" role="status" aria-live="polite">
        <p>마니버스 배차 불러오는 중…</p>
      </div>
    );
  }
  if (!profile) return <LoginPage />;
  return profile.role === 'admin' ? <AdminApp /> : <DriverApp />;
}

export default function App() {
  return (
    <AppProvider>
      <Root />
    </AppProvider>
  );
}
