import { useEffect, useState, type FormEvent } from 'react';
import { DispatchBoard, countDayRows, countMatchedRows } from '../../components/DispatchBoard';
import { useApp } from '../../context/AppContext';
import { ROUTE_NAMES } from '../../types';

export function DispatchAdminPage() {
  const { snapshot, store, refresh, notify } = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [routeFilter, setRouteFilter] = useState('전체');
  const [query, setQuery] = useState('');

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
          snapshot.notices.slice(0, 4).map((notice) => (
            <div className="list-row" key={notice.id}>
              <div className="row-main">
                <div className="row-title">{notice.title}</div>
                <div className="row-sub">
                  {notice.date} · {notice.body}
                </div>
              </div>
            </div>
          ))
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
