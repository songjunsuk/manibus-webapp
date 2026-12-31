import { useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';

export function LoginPage() {
  const { signIn, storeMode } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const doLogin = async (name: string, pw: string) => {
    setError(null);
    setBusy(true);
    const result = await signIn(name, pw);
    setBusy(false);
    if (result) setError(result);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!identifier.trim()) {
      setError('이름을 입력해 주세요. 예: 송준석, 관리자');
      return;
    }
    if (!password) {
      setError('비밀번호를 입력해 주세요. (초기 비밀번호: 0000)');
      return;
    }
    await doLogin(identifier.trim(), password);
  };

  return (
    <div className="login-wrap">
      <div className="login-brand">
        <div className="brand-bus brand-bus-lg" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="30" height="30">
            <rect x="7.6" y="15.6" width="1.7" height="3" rx="0.85" fill="#fff" />
            <rect x="14.7" y="15.6" width="1.7" height="3" rx="0.85" fill="#fff" />
            <rect x="6" y="4.6" width="12" height="11.6" rx="2.25" fill="#fff" />
            <rect x="7.6" y="6.9" width="8.8" height="3.8" rx="0.8" fill="#C62828" />
            <circle cx="9" cy="13.1" r="0.9" fill="#C62828" />
            <circle cx="15" cy="13.1" r="0.9" fill="#C62828" />
          </svg>
        </div>
        <div>
          <h1>마니버스 배차</h1>
          <p>직원용 통합 배차 · 휴무 · 정비 · 노선 안내</p>
        </div>
      </div>

      <section className="card login-card">
        <h2>직원 로그인</h2>
        <p className="login-sub">아이디는 각자 이름, 초기 비밀번호는 0000 입니다.</p>
        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <label className="field-label" htmlFor="driver-name">
              이름 (예: 송준석, 관리자)
            </label>
            {/* iOS Safari/WebKit은 같은 form 안에 type="password" 입력칸이 있으면 바로 위 이름 칸을
                Keychain 아이디 칸으로 판정해 영문(ASCII) 전용 키보드로 고정한다.
                그래서 ① 이름 칸은 autoCapitalize/autoCorrect/spellCheck 없이 일반 이름 입력칸(autoComplete="name" · lang="ko")으로 두고
                ② 비밀번호 칸은 type="password" 대신 type="text" + CSS -webkit-text-security: disc(.pw-masked)로 가린다.
                id/name 에는 user·login·email·id 단어를 쓰지 않는다. */}
            <input
              id="driver-name"
              className="field"
              type="text"
              name="driver_full_name"
              inputMode="text"
              lang="ko"
              autoComplete="name"
              enterKeyHint="next"
              placeholder="예: 송준석, 관리자"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label className="field-label" htmlFor="driver-pin">
              비밀번호 (초기 0000)
            </label>
            <input
              id="driver-pin"
              className="field pw-masked"
              type="text"
              name="pin_code"
              autoComplete="off"
              enterKeyHint="go"
              data-1p-ignore="true"
              data-lpignore="true"
              placeholder="초기 비밀번호 0000"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-key btn-block" disabled={busy}>
            {busy ? '로그인 중…' : '로그인'}
          </button>
        </form>
      </section>

      {storeMode === 'local' ? (
        <section className="card demo-box">
          <div className="section-head">
            <h2>테스트 로그인</h2>
            <span className="tag tag-neutral">로컬 저장 모드</span>
          </div>
          <p className="caption" style={{ marginTop: 0 }}>
            아래 버튼을 누르면 바로 로그인됩니다. 직접 입력할 때도 <strong>송준석 / 0000</strong>,{' '}
            <strong>관리자 / 0000</strong> 으로 로그인할 수 있어요. (관리자는{' '}
            <strong>배차관리자</strong>도 가능) 배차표에 있는 <strong>모든 기사님 실명</strong>이
            초기 비밀번호 <strong>0000</strong>으로 로그인할 수 있습니다.
          </p>
          <div className="demo-accounts">
            <button
              type="button"
              className="btn btn-fill btn-sm"
              disabled={busy}
              onClick={() => {
                setIdentifier('송준석');
                setPassword('0000');
                void doLogin('송준석', '0000');
              }}
            >
              송준석 / 0000 · 기사님
            </button>
            <button
              type="button"
              className="btn btn-fill btn-sm"
              disabled={busy}
              onClick={() => {
                setIdentifier('관리자');
                setPassword('0000');
                void doLogin('관리자', '0000');
              }}
            >
              관리자 / 0000 · 관리자
            </button>
          </div>
        </section>
      ) : (
        <section className="card demo-box">
          <div className="section-head">
            <h2>Supabase 연결됨</h2>
            <span className="tag tag-green">실서비스 모드</span>
          </div>
          <p className="caption" style={{ marginTop: 0 }}>
            이름과 비밀번호로 로그인합니다. 초기 비밀번호는 0000이며, 첫 로그인 후 내 정보에서
            비밀번호를 변경하세요.
          </p>
        </section>
      )}

      <p className="caption login-foot">
        기사님은 본인 배차·신청·정비만 보고, 관리자는 승인·마감·정비·공지 전체를 관리합니다. 배차표는
        2026-12-29~31 · 2027-01-01~04 밴드 승무지시서 원본 기준이며, 로그인한 기사의 노선이 맨 앞에 기본
        선택되고 본인 이름이 굵게 강조됩니다.
      </p>
    </div>
  );
}
