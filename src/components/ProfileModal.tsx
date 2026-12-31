import { useApp } from '../context/AppContext';
import { Icon } from './Icons';

/** 내 정보 모달 — 계정 요약 + 🔔 휴대폰 알림 켜기 */
export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, push, pushBusy, enablePush } = useApp();

  if (!open || !profile) return null;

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
          <h3 id="profile-modal-title">내 정보</h3>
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
      </div>
    </div>
  );
}
