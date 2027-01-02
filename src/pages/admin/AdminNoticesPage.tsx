import { useState, type FormEvent } from 'react';
import { PersonalNoticeAdminCard } from '../../components/PersonalNoticeAdminCard';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { useApp } from '../../context/AppContext';
import { noticeContent, noticeMeta } from '../../lib/notice';
import { scrollAppToTop } from '../../lib/scrollTop';
import type { Notice } from '../../types';

/**
 * 관리자 · 공지 탭 (안에서 2칸 서브탭: 전체 공지 | 개별 공지)
 * - 전체 공지: 전체 직원 공지 작성(새 공지) + 최근 공지 인라인 수정·삭제
 * - 개별 공지: 기사별 개별 공지 발송(PersonalNoticeAdminCard · 인디고)
 */
const NOTICE_SUB_KEY = 'manibus.admin.noticesub';

export function AdminNoticesPage() {
  const { snapshot, store, refresh, notify } = useApp();
  const [sub, setSub] = useState<'all' | 'personal'>(() => {
    try {
      return sessionStorage.getItem(NOTICE_SUB_KEY) === 'personal' ? 'personal' : 'all';
    } catch {
      return 'all';
    }
  });
  const changeSub = (next: 'all' | 'personal') => {
    setSub(next);
    // 서브탭을 바꾸면(같은 칸을 다시 눌러도) 화면 맨 위로
    scrollAppToTop();
    try {
      sessionStorage.setItem(NOTICE_SUB_KEY, next);
    } catch {
      // 무시
    }
  };
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  // 최근 공지 인라인 수정/삭제 (window.confirm 금지: 인라인 저장 버튼 사용)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [noticeBusy, setNoticeBusy] = useState(false);
  const noticeAdminShow = useShowMore(snapshot?.notices.length ?? 0);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  const handleNoticeSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) {
      notify('공지 내용을 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await store.createNotice({
        title: '',
        body: body.trim(),
      });
      await refresh();
      notify('공지가 등록됐어요. 기사님 공지 탭에 바로 보입니다.');
      setBody('');
    } catch (error) {
      notify(error instanceof Error ? error.message : '공지 등록에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const startEditNotice = (notice: Notice) => {
    setDeletingId(null);
    setEditingId(notice.id);
    setEditBody(noticeContent(notice));
  };

  const cancelEditNotice = () => {
    setEditingId(null);
    setEditBody('');
  };

  const saveEditNotice = async (id: string) => {
    if (!editBody.trim()) {
      notify('공지 내용을 입력해 주세요.');
      return;
    }
    setNoticeBusy(true);
    try {
      const original = snapshot.notices.find((notice) => notice.id === id);
      await store.updateNotice(id, {
        // 기존 공지의 제목이 있으면 버리지 않고 그대로 보존합니다.
        title: original?.title ?? '',
        body: editBody.trim(),
      });
      await refresh();
      notify('공지를 수정했어요. 기사님 화면에도 바로 반영됩니다.');
      cancelEditNotice();
    } catch (error) {
      notify(error instanceof Error ? error.message : '공지 수정에 실패했어요.');
    } finally {
      setNoticeBusy(false);
    }
  };

  const confirmDeleteNotice = async (id: string) => {
    setNoticeBusy(true);
    try {
      await store.deleteNotice(id);
      await refresh();
      notify('공지를 삭제했어요. 기사님 화면에서도 바로 사라집니다.');
      setDeletingId(null);
      if (editingId === id) cancelEditNotice();
    } catch (error) {
      notify(error instanceof Error ? error.message : '공지 삭제에 실패했어요.');
    } finally {
      setNoticeBusy(false);
    }
  };

  return (
    <>
      <div className="chip-row sub-tabs cols-2" role="group" aria-label="공지 구분">
        <button
          type="button"
          className={`chip${sub === 'all' ? ' active' : ''}`}
          aria-pressed={sub === 'all'}
          onClick={() => changeSub('all')}
        >
          전체 공지
        </button>
        <button
          type="button"
          className={`chip${sub === 'personal' ? ' active' : ''}`}
          aria-pressed={sub === 'personal'}
          onClick={() => changeSub('personal')}
        >
          개별 공지
        </button>
      </div>

      {sub === 'personal' ? (
        <PersonalNoticeAdminCard />
      ) : (
      <>
      <section className="card">
        <div className="section-head">
          <h2>새 공지</h2>
        </div>
        <form onSubmit={handleNoticeSubmit}>
          <div className="form-row">
            <label className="field-label" htmlFor="notice-body">
              내용
            </label>
            <textarea
              id="notice-body"
              className="field"
              placeholder="공지 내용을 입력하세요"
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-brand btn-block" disabled={busy}>
            {busy ? '등록 중…' : '전체 직원 공지 등록'}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>최근 공지</h2>
          <span className="count">{snapshot.notices.length}건</span>
        </div>
        {snapshot.notices.length === 0 ? (
          <p className="empty-msg">등록된 공지가 없어요.</p>
        ) : (
          snapshot.notices.slice(0, noticeAdminShow.shown).map((notice) => {
            const isEditing = editingId === notice.id;
            const isDeleting = deletingId === notice.id;
            if (isEditing) {
              return (
                <div className="list-row notice-row editing" key={notice.id}>
                  <div className="notice-edit">
                    <textarea
                      className="field"
                      aria-label="공지 내용 수정"
                      placeholder="공지 내용"
                      value={editBody}
                      onChange={(event) => setEditBody(event.target.value)}
                    />
                    <div className="notice-actions">
                      <button
                        type="button"
                        className="btn btn-fill btn-sm"
                        disabled={noticeBusy}
                        onClick={cancelEditNotice}
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        className="btn btn-green btn-sm"
                        disabled={noticeBusy}
                        onClick={() => void saveEditNotice(notice.id)}
                      >
                        저장
                      </button>
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div className="list-row notice-row" key={notice.id}>
                <div className="row-main">
                  <div className="row-title notice-content">{noticeContent(notice)}</div>
                  <div className="row-sub">{noticeMeta(notice)}</div>
                </div>
                <div className="notice-actions">
                  {isDeleting ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-fill btn-sm"
                        disabled={noticeBusy}
                        onClick={() => setDeletingId(null)}
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        className="btn btn-red btn-sm"
                        disabled={noticeBusy}
                        onClick={() => void confirmDeleteNotice(notice.id)}
                      >
                        삭제 확인
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-fill btn-sm"
                        onClick={() => startEditNotice(notice)}
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        className="btn btn-red btn-sm"
                        onClick={() => {
                          if (editingId) cancelEditNotice();
                          setDeletingId(notice.id);
                        }}
                      >
                        삭제
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
        <ShowMoreButton
          open={noticeAdminShow.open}
          hidden={noticeAdminShow.hidden}
          hasMore={noticeAdminShow.hasMore}
          onToggle={noticeAdminShow.toggle}
        />
      </section>
      </>
      )}
    </>
  );
}
