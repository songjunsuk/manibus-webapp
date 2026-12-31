import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { Icon } from './Icons';

export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, changePassword, push, pushBusy, enablePush } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrentPassword('');
      setNextPassword('');
      setConfirmPassword('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  if (!open || !profile) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!currentPassword) {
      setError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    if (nextPassword.length < 4) {
      setError('새 비밀번호는 4자 이상으로 정해 주세요.');
      return;
    }
    if (nextPassword !== confirmPassword) {
      setError('새 비밀번호와 확인 입력이 달라요.');
      return;
    }
    if (nextPassword === currentPassword) {
      setError('현재 비밀번호와 다른 비밀번호로 변경해 주세요.');
      return;
    }
    setBusy(true);
    const result = await changePassword(currentPassword, nextPassword);
    setBusy(false);
    if (result) {
      setError(result);
      return;
    }
    onClose();
  };

  const roleLabel = profile.role === 'admin' ? '배차·정비 관리자' : '기사님';
  // 아이폰 사파리 일반 탭에서는 Web Push 알림이 오지 않아 '홈 화면에 추가' 안내를 띄운다.
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isStandalone =
    (typeof window !== 'undefined' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' &&
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="sheet-head">
          <h3 id="profile-modal-title">내 정보 · 비밀번호 변경</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>

        <div className="profile-summary">
          <div className="profile-avatar" aria-hidden="true">
            <Icon name="user" size={22} />
          </div>
          <div>
            <div className="profile-name">
              {profile.name} <span className="tag tag-neutral">{roleLabel}</span>
            </div>
            <div className="row-sub">
              {profile.role === 'driver'
                ? `${profile.route ?? '9500번'} 광역 · 고정차 ${profile.fixed_car ?? '미지정'}`
                : '승인·마감·정비·공지 관리 권한'}
            </div>
          </div>
        </div>

        {profile.password_changed ? (
          <p className="pw-ok">
            <Icon name="shield" size={16} /> 본인 비밀번호로 변경되어 있습니다.
          </p>
        ) : (
          <p className="pw-warning">
            <Icon name="shield" size={16} /> 현재 초기 비밀번호(0000)를 사용 중이에요. 보안을 위해
            본인만의 비밀번호로 변경을 권장합니다.
          </p>
        )}

        <div className="push-card">
          <div className="push-card-head">
            <div className="push-card-title">🔔 휴대폰 알림</div>
            {push.subscribed ? (
              <span className="tag tag-green push-on-tag">켜짐</span>
            ) : (
              <button
                type="button"
                className="btn btn-brand btn-sm"
                disabled={pushBusy || !push.supported}
                onClick={() => void enablePush()}
              >
                {pushBusy ? '켜는 중…' : '휴대폰 알림 켜기'}
              </button>
            )}
          </div>
          <p className="caption push-card-note">
            {push.subscribed
              ? '앱을 닫아도 개별 공지와 출발 알림이 휴대폰으로 와요.'
              : push.supported
                ? '한 번만 눌러 두면 앱을 닫아도 개별 공지·출발 알림이 휴대폰으로 와요.'
                : '이 브라우저는 휴대폰 알림을 지원하지 않아요.'}
          </p>
          {isIOS && !isStandalone && (
            <p className="push-card-ios">
              아이폰은 사파리에서 &apos;홈 화면에 추가&apos;한 아이콘으로 열어야 알림이 와요.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="pw-form">
          <div className="form-row">
            <label className="field-label" htmlFor="pw-current">
              현재 비밀번호
            </label>
            <input
              id="pw-current"
              className="field"
              type="password"
              autoComplete="current-password"
              placeholder="현재 비밀번호 (초기 0000)"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label className="field-label" htmlFor="pw-next">
              새 비밀번호
            </label>
            <input
              id="pw-next"
              className="field"
              type="password"
              autoComplete="new-password"
              placeholder="4자 이상"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label className="field-label" htmlFor="pw-confirm">
              새 비밀번호 확인
            </label>
            <input
              id="pw-confirm"
              className="field"
              type="password"
              autoComplete="new-password"
              placeholder="새 비밀번호를 한 번 더 입력"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-key btn-block" disabled={busy}>
            {busy ? '변경 중…' : '비밀번호 변경'}
          </button>
          <p className="caption">
            아이디(이름)는 그대로이고 비밀번호만 바뀝니다. 비밀번호를 잊으면 관리자에게 초기화를
            요청하세요.
          </p>
        </form>
      </div>
    </div>
  );
}
