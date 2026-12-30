import { useEffect, useState, type FormEvent } from 'react';
import { DispatchBoard, countDayRows, countMatchedRows } from '../../components/DispatchBoard';
import { useApp } from '../../context/AppContext';
import { ROUTE_NAMES, type Notice } from '../../types';

export function DispatchAdminPage() {
  const { snapshot, store, refresh, notify } = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [routeFilter, setRouteFilter] = useState('전체');
  const [query, setQuery] = useState('');
  // 최근 공지 인라인 수정/삭제 (window.confirm 금지: 인라인 확인 버튼 사용)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [noticeBusy, setNoticeBusy] = useState(false);

  const dates = snapshot ? Object.keys(snapshot.dispatch.byDate).sort() : [];

  useEffect(() => {
    if (dates.length === 0) return;
    if (selectedDate && dates.includes(selectedDate)) return;
    setSelectedDate(dates[dates.length - 1]);
  }, [dates, selectedDate]);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  const handleNoticeSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      notify('공지 제목을 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await store.createNotice({
        title: title.trim(),
        body: body.trim() || '기사님 확인 부탁드립니다.',
      });
      await refresh();
      notify('공지가 등록됐어요. 기사님 공지 탭에 바로 보입니다.');
      setTitle('');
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
    setEditTitle(notice.title);
    setEditBody(notice.body);
  };

  const cancelEditNotice = () => {
    setEditingId(null);
    setEditTitle('');
    setEditBody('');
  };

  const saveEditNotice = async (id: string) => {
    if (!editTitle.trim()) {
      notify('공지 제목을 입력해 주세요.');
      return;
    }
    setNoticeBusy(true);
    try {
      await store.updateNotice(id, {
        title: editTitle.trim(),
        body: editBody.trim() || '기사님 확인 부탁드립니다.',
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

  const routeOrder =
    snapshot.dispatch.routeOrder && snapshot.dispatch.routeOrder.length > 0
      ? snapshot.dispatch.routeOrder
      : [...ROUTE_NAMES];
  const dayBoard = selectedDate
    ? snapshot.dispatch.dates?.find((d) => d.key === selectedDate)
    : undefined;
  const totalRows = countDayRows(dayBoard, routeOrder);
  const matchedRows = countMatchedRows(dayBoard, routeOrder, routeFilter, query);

  return (
    <>
      <section className="card">
        <div className="section-head">
          <h2>새 공지·배차 알림 올리기</h2>
        </div>
        <form onSubmit={handleNoticeSubmit}>
          <div className="form-row">
            <label className="field-label" htmlFor="notice-title">
              공지 제목
            </label>
            <input
              id="notice-title"
              className="field"
              type="text"
              placeholder="예: 1/1(금) 배차표 업로드 완료"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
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
          snapshot.notices.map((notice) => {
            const isEditing = editingId === notice.id;
            const isDeleting = deletingId === notice.id;
            if (isEditing) {
              return (
                <div className="list-row notice-row editing" key={notice.id}>
                  <div className="notice-edit">
                    <input
                      className="field"
                      type="text"
                      aria-label="공지 제목 수정"
                      placeholder="공지 제목"
                      value={editTitle}
                      onChange={(event) => setEditTitle(event.target.value)}
                    />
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
                  <div className="row-title">{notice.title}</div>
                  <div className="row-sub">
                    {notice.date} · {notice.body}
                  </div>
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
      </section>

      <section className="card card-dispatch">
        <div className="section-head">
          <h2>전 노선 배차 현황</h2>
          <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
        </div>

        <div className="reserve-grid" aria-label="노선별 예비차">
          {ROUTE_NAMES.map((name) => (
            <div className="reserve-tile" key={name}>
              <span className="r-route">{name}</span>
              <span className="r-car">예비차 {snapshot.dispatch.reserves[name] ?? '-'}</span>
            </div>
          ))}
        </div>

        <div className="chip-row">
          {dates.map((dateKey) => (
            <button
              key={dateKey}
              type="button"
              className={`chip${selectedDate === dateKey ? ' active' : ''}`}
              onClick={() => setSelectedDate(dateKey)}
            >
              {dateKey.slice(5).replace('-', '/')}
            </button>
          ))}
        </div>

        <div className="chip-row">
          {['전체', ...ROUTE_NAMES].map((name) => (
            <button
              key={name}
              type="button"
              className={`chip${routeFilter === name ? ' active' : ''}`}
              onClick={() => setRouteFilter(name)}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="search-wrap">
          <input
            className="search-input"
            type="search"
            aria-label="배차표 검색"
            placeholder="이름·차량·순번 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            style={{ paddingLeft: 14 }}
          />
        </div>

        <div className="search-count">
          {matchedRows}건 / 전체 {totalRows}건 · 출처: {snapshot.dispatch.source}
        </div>

        {!dayBoard ? (
          <p className="empty-msg">이 날짜의 배차표가 없어요.</p>
        ) : matchedRows === 0 && query.trim() !== '' ? (
          <p className="empty-msg">검색 결과가 없어요.</p>
        ) : (
          <DispatchBoard
            day={dayBoard}
            routeOrder={routeOrder}
            routeFilter={routeFilter}
            query={query}
          />
        )}
      </section>
    </>
  );
}
