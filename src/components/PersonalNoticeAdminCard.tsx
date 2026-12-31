import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { DriverSearchSelect } from './DriverSearchSelect';
import { ShowMoreButton, useShowMore } from './ShowMore';
import { DEMO_PROFILES } from '../data/seedStore';
import { formatShortDateTime } from '../lib/date';
import {
  PERSONAL_NOTICE_DEFAULT_CATEGORY,
  personalNoticeReadLabel,
  validatePersonalNoticeInput,
} from '../lib/personalNotice';
import type { Profile } from '../types';

/**
 * 관리자 · 개별 공지 발송 카드 (배차·공지 탭 상단)
 * - 기사 검색 선택(이름·초성·노선·차량번호) · 제목 · 내용 → 개별 공지 발송 (구분 칩 제거)
 * - 아래에 보낸 개별 공지 목록: 미확인(빨강) / 확인 완료 · 12/31 21:50(초록) 배지 + 삭제
 * - Supabase 모드에서는 profiles 의 실제 UUID 로 발송한다 (listDriverProfiles).
 */
function fallbackDrivers(): Profile[] {
  return DEMO_PROFILES.filter((p) => p.role === 'driver');
}

export function PersonalNoticeAdminCard() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [drivers, setDrivers] = useState<Profile[]>(() => fallbackDrivers());
  const [driverId, setDriverId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // 보낸 개별 공지 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const personalShow = useShowMore(snapshot?.personalNotices.length ?? 0);

  // 관리자 화면: Supabase 모드면 실제 profiles(UUID) 목록을 불러온다. 실패하면 데모 목록 유지.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await store.listDriverProfiles();
        if (!cancelled && list.length > 0) setDrivers(list);
      } catch {
        // 데모 목록 유지 (supabaseStore 가 이름으로 UUID 보정)
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const selected = drivers.find((d) => d.id === driverId);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const picked = drivers.find((d) => d.id === driverId);
    const error = validatePersonalNoticeInput({
      driver_id: picked?.id,
      driver_name: picked?.name,
      title,
      body,
    });
    if (error) {
      notify(error);
      return;
    }
    if (!picked) return;
    setBusy(true);
    try {
      await store.createPersonalNotice({
        driver_id: picked.id,
        driver_name: picked.name,
        category: PERSONAL_NOTICE_DEFAULT_CATEGORY,
        title: title.trim(),
        body: body.trim(),
        created_by:
          profile?.name && profile.name !== '관리자' ? `관리자 ${profile.name}` : '관리자',
      });
      await refresh();
      notify(
        `${picked.name}님에게 개별 공지를 보냈어요. 기사님 화면에 바로 뜨고, 알림을 켠 휴대폰으로 푸시도 발송돼요.`,
      );
      setTitle('');
      setBody('');
    } catch (err) {
      notify(err instanceof Error ? err.message : '개별 공지 발송에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async (id: string) => {
    setBusy(true);
    try {
      await store.deletePersonalNotice(id);
      await refresh();
      notify('개별 공지를 삭제했어요. 기사님 화면에서도 바로 사라집니다.');
      setDeletingId(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : '개별 공지 삭제에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  if (!snapshot) return null;
  const list = snapshot.personalNotices ?? [];

  return (
    <section className="card card-personal-admin">
      <div className="section-head">
        <h2>개별 공지 발송</h2>
        <span className="count">1명에게만 · 읽음 확인</span>
      </div>
      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <label className="field-label" htmlFor="personal-notice-driver">
            받을 기사
          </label>
          <DriverSearchSelect
            id="personal-notice-driver"
            drivers={drivers}
            value={driverId}
            onChange={setDriverId}
          />
        </div>

        <div className="form-row">
          <label className="field-label" htmlFor="personal-notice-title">
            제목
          </label>
          <input
            id="personal-notice-title"
            className="field"
            type="text"
            placeholder="예: 블랙박스 영상 제출해 주세요"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="form-row">
          <label className="field-label" htmlFor="personal-notice-body">
            내용
          </label>
          <textarea
            id="personal-notice-body"
            className="field"
            placeholder="예: 12/31 18시까지 사무실로 영상 파일 제출 부탁드립니다."
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>

        <button type="submit" className="btn btn-brand btn-block" disabled={busy || !selected}>
          {busy ? '발송 중…' : selected ? `${selected.name}님에게 개별 공지 발송` : '개별 공지 발송'}
        </button>
      </form>

      <div className="personal-admin-list">
        <div className="amended-list-head">보낸 개별 공지 {list.length}건</div>
        {list.length === 0 ? (
          <p className="empty-msg">보낸 개별 공지가 없어요.</p>
        ) : (
          list.slice(0, personalShow.shown).map((notice) => {
            const isDeleting = deletingId === notice.id;
            const read = Boolean(notice.read_at);
            return (
              <div className={`personal-admin-row${read ? ' read' : ''}`} key={notice.id}>
                <div className="personal-admin-row-head">
                  <div className="row-main">
                    <div className="row-title">
                      <span className="personal-admin-name">{notice.driver_name}</span>
                      {notice.title}
                    </div>
                    <div className="row-sub">{notice.body}</div>
                    <div className="row-sub personal-admin-meta">
                      {formatShortDateTime(notice.created_at)} · {notice.created_by}
                    </div>
                  </div>
                  <div className="personal-admin-side">
                    <span className={`tag ${read ? 'tag-green' : 'tag-red'} personal-read-tag`}>
                      {personalNoticeReadLabel(notice)}
                    </span>
                    {isDeleting ? (
                      <div className="notice-actions">
                        <button
                          type="button"
                          className="btn btn-fill btn-sm"
                          disabled={busy}
                          onClick={() => setDeletingId(null)}
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          className="btn btn-red btn-sm"
                          disabled={busy}
                          onClick={() => void confirmDelete(notice.id)}
                        >
                          삭제 확인
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-red btn-sm"
                        onClick={() => setDeletingId(notice.id)}
                      >
                        삭제
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <ShowMoreButton
          open={personalShow.open}
          hidden={personalShow.hidden}
          hasMore={personalShow.hasMore}
          onToggle={personalShow.toggle}
        />
      </div>
    </section>
  );
}
