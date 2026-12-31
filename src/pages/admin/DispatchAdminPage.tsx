import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AmendedDispatchModal } from '../../components/AmendedDispatchModal';
import { DispatchBoard, countDayRows, countMatchedRows } from '../../components/DispatchBoard';
import { DispatchHistoryList } from '../../components/DispatchHistoryList';
import { PersonalNoticeAdminCard } from '../../components/PersonalNoticeAdminCard';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, formatShortDateTime, shortLabel, toDateKey, todayKey } from '../../lib/date';
import { searchDispatchHistory } from '../../lib/dispatchSearch';
import { compressImageFile } from '../../lib/image';
import { noticeContent, noticeMeta } from '../../lib/notice';
import { ROUTE_NAMES, type AmendedDispatch, type Notice } from '../../types';

export function DispatchAdminPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  // 배차 현황 날짜: 어제·오늘·내일·모레 4칸 + '다른 날짜' 달력 선택 (기본 = 오늘)
  const [selectedDate, setSelectedDate] = useState<string>(() => todayKey());
  const [dateTouched, setDateTouched] = useState(false);
  const [routeFilter, setRouteFilter] = useState('전체');
  const [query, setQuery] = useState('');
  // 검색어가 있을 때 전체 날짜 이력 검색을 강제로 켜는 토글 (기본: 날짜를 고르지 않았으면 전체 날짜 자동 검색)
  const [searchAllDates, setSearchAllDates] = useState(false);
  // 최근 공지 인라인 수정/삭제 (window.confirm 금지: 인라인 저장 버튼 사용)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [noticeBusy, setNoticeBusy] = useState(false);

  // 수정 배차표 이미지 업로드
  const nowDate = new Date();
  const todayStr = toDateKey(nowDate);
  const tomorrowStr = toDateKey(
    new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1),
  );
  const [sheetDate, setSheetDate] = useState(todayStr);
  const [sheetMemo, setSheetMemo] = useState('');
  const [sheetFiles, setSheetFiles] = useState<File[]>([]);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [deletingSheetId, setDeletingSheetId] = useState<string | null>(null);
  const [zoomSheet, setZoomSheet] = useState<AmendedDispatch | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dates = snapshot ? Object.keys(snapshot.dispatch.byDate).sort() : [];
  // 목록이 끝없이 쌓이지 않게 앞 5건만 보여 주고 '더보기/접기'
  const amendedShow = useShowMore(snapshot?.amendedDispatches.length ?? 0);
  const noticeAdminShow = useShowMore(snapshot?.notices.length ?? 0);

  // 처음 한 번만: 오늘 배차가 없으면 오늘과 가장 가까운 배차 날짜를 기본으로
  useEffect(() => {
    if (dateTouched || dates.length === 0) return;
    if (dates.includes(selectedDate)) return;
    const todayMs = Date.parse(`${todayKey()}T00:00:00`);
    let best = dates[0];
    let bestDiff = Number.POSITIVE_INFINITY;
    for (const key of dates) {
      const diff = Math.abs(Date.parse(`${key}T00:00:00`) - todayMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = key;
      }
    }
    setSelectedDate(best);
  }, [dates, dateTouched, selectedDate]);

  // 어제·오늘·내일·모레 4칸 (byDate 에 없는 날짜도 선택 가능 — 선택 시 빈 안내)
  const nowDateObj = new Date();
  const dayChips = [
    { delta: -1, rel: '어제' },
    { delta: 0, rel: '오늘' },
    { delta: 1, rel: '내일' },
    { delta: 2, rel: '모레' },
  ].map(({ delta, rel }) => {
    const key = toDateKey(
      new Date(nowDateObj.getFullYear(), nowDateObj.getMonth(), nowDateObj.getDate() + delta),
    );
    return {
      key,
      rel,
      label: `${rel} ${shortLabel(key)}`,
      hasBoard: dates.includes(key),
    };
  });
  const pickDate = (key: string) => {
    if (!key) return;
    setDateTouched(true);
    setSelectedDate(key);
  };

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

  const handleSheetFiles = (files: FileList | null) => {
    const next = files ? Array.from(files).filter((file) => file.type.startsWith('image/')) : [];
    setSheetFiles(next);
  };

  const handleSheetUpload = async () => {
    if (sheetFiles.length === 0) {
      notify('업로드할 이미지를 선택해 주세요.');
      return;
    }
    setSheetBusy(true);
    try {
      const images: string[] = [];
      for (const file of sheetFiles) {
        images.push(await compressImageFile(file));
      }
      await store.addAmendedDispatch({
        date: sheetDate,
        memo: sheetMemo.trim(),
        images,
        created_by: profile?.name,
      });
      await refresh();
      notify('수정 배차표가 등록됐어요. 기사님 배차 탭에 바로 표시됩니다.');
      setSheetMemo('');
      setSheetFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (error) {
      notify(error instanceof Error ? error.message : '수정 배차표 업로드에 실패했어요.');
    } finally {
      setSheetBusy(false);
    }
  };

  const confirmDeleteSheet = async (id: string) => {
    setSheetBusy(true);
    try {
      await store.deleteAmendedDispatch(id);
      await refresh();
      notify('수정 배차표를 삭제했어요.');
      setDeletingSheetId(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : '수정 배차표 삭제에 실패했어요.');
    } finally {
      setSheetBusy(false);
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
  // 검색 모드: 검색어가 있으면 (전체 날짜 토글 ON 또는 날짜를 지정하지 않은 경우) 저장된 전 날짜 이력에서 찾는다.
  const trimmedQuery = query.trim();
  const searchAllActive = trimmedQuery !== '' && (searchAllDates || !dateTouched);
  const historyHits = searchAllActive
    ? searchDispatchHistory(snapshot.dispatch, trimmedQuery)
    : [];

  return (
    <>
      <PersonalNoticeAdminCard />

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

      <section className="card card-amended-admin">
        <div className="section-head">
          <h2>수정 배차표</h2>
          <span className="count">이미지 업로드 · 최대 폭 1280px JPEG 압축</span>
        </div>
        <div className="chip-row" role="group" aria-label="적용 날짜">
          {[
            { key: todayStr, label: '오늘' },
            { key: tomorrowStr, label: '내일' },
          ].map((option) => (
            <button
              key={option.key}
              type="button"
              className={`chip${sheetDate === option.key ? ' active' : ''}`}
              onClick={() => setSheetDate(option.key)}
            >
              {option.label} {shortLabel(option.key)}
            </button>
          ))}
        </div>
        <div className="form-row">
          <label className="field-label" htmlFor="amended-memo">
            한 줄 메모 (선택)
          </label>
          <input
            id="amended-memo"
            className="field"
            type="text"
            placeholder="예: 12/31 오전조 05번 차량 변경"
            value={sheetMemo}
            onChange={(event) => setSheetMemo(event.target.value)}
          />
        </div>
        <div className="form-row">
          <label className="field-label" htmlFor="amended-files">
            수정 배차표 이미지 (여러 장 선택 가능)
          </label>
          <input
            id="amended-files"
            ref={fileInputRef}
            className="field amended-file-input"
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => handleSheetFiles(event.target.files)}
          />
          <p className="caption amended-file-info">
            {sheetFiles.length > 0
              ? `${sheetFiles.length}장 선택됨 · ${sheetFiles.map((f) => f.name).join(', ')}`
              : '이미지를 선택하면 자동으로 리사이즈·압축해 저장합니다.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-brand btn-block"
          disabled={sheetBusy}
          onClick={() => void handleSheetUpload()}
        >
          {sheetBusy ? '업로드 중…' : '수정 배차표 업로드'}
        </button>

        <div className="amended-admin-list">
          <div className="amended-list-head">
            등록된 수정 배차표 {snapshot.amendedDispatches.length}건
          </div>
          {snapshot.amendedDispatches.length === 0 ? (
            <p className="empty-msg">등록된 수정 배차표가 없어요.</p>
          ) : (
            snapshot.amendedDispatches.slice(0, amendedShow.shown).map((sheet) => {
              const isDeleting = deletingSheetId === sheet.id;
              return (
                <div className="amended-row" key={sheet.id}>
                  <div className="amended-row-head">
                    <div className="row-main">
                      <div className="row-title">
                        {shortLabel(sheet.date)} 수정 배차표
                        {sheet.memo ? ` · ${sheet.memo}` : ''}
                      </div>
                      <div className="row-sub">
                        {formatShortDateTime(sheet.created_at)}
                        {sheet.created_by ? ` · ${sheet.created_by}` : ''}
                      </div>
                    </div>
                    <div className="notice-actions">
                      {isDeleting ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-fill btn-sm"
                            disabled={sheetBusy}
                            onClick={() => setDeletingSheetId(null)}
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            className="btn btn-red btn-sm"
                            disabled={sheetBusy}
                            onClick={() => void confirmDeleteSheet(sheet.id)}
                          >
                            삭제 확인
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-red btn-sm"
                          onClick={() => setDeletingSheetId(sheet.id)}
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="amended-thumbs">
                    {sheet.images.map((src, index) => (
                      <button
                        key={`${sheet.id}-${index}`}
                        type="button"
                        className="amended-thumb-btn"
                        onClick={() => setZoomSheet(sheet)}
                        aria-label={`${shortLabel(sheet.date)} 수정 배차표 ${index + 1} 크게 보기`}
                      >
                        <img src={src} alt={`${shortLabel(sheet.date)} 수정 배차표 ${index + 1}`} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
          <ShowMoreButton
            open={amendedShow.open}
            hidden={amendedShow.hidden}
            hasMore={amendedShow.hasMore}
            onToggle={amendedShow.toggle}
          />
        </div>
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

      <section className="card card-dispatch">
        <div className="section-head">
          <h2>전 노선 배차 현황</h2>
          <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
        </div>

        <div className="form-row">
          <span className="field-label">날짜</span>
          <div className="chip-row" role="group" aria-label="배차 날짜">
            {dayChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className={`chip${selectedDate === chip.key ? ' active' : ''}${chip.hasBoard ? '' : ' chip-empty'}`}
                onClick={() => pickDate(chip.key)}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div className="date-pick-row">
            <label className="field-label date-pick-label" htmlFor="admin-dispatch-other-date">
              다른 날짜
            </label>
            <input
              id="admin-dispatch-other-date"
              className="field date-pick-input"
              type="date"
              aria-label="다른 날짜 배차표 보기"
              value={selectedDate}
              onChange={(event) => pickDate(event.target.value)}
            />
            <span className="date-pick-hint">
              {selectedDate ? `${shortLabel(selectedDate)} (${dateKeyToDow(selectedDate)}) 배차표` : ''}
            </span>
          </div>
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
            placeholder="이름 · 차량번호 · 순번 · 날짜(12/29)"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            style={{ paddingLeft: 14 }}
          />
        </div>

        <div className="search-scope-row">
          <button
            type="button"
            className={`chip${searchAllActive ? ' active' : ''}`}
            aria-pressed={searchAllActive}
            onClick={() => {
              if (searchAllActive) {
                setSearchAllDates(false);
                setDateTouched(true);
              } else {
                setSearchAllDates(true);
              }
            }}
          >
            전체 날짜에서 검색
          </button>
        </div>

        {searchAllActive ? (
          <>
            <div className="search-count">전체 날짜 검색 {historyHits.length}건 · 최신순</div>
            <DispatchHistoryList rows={historyHits} />
          </>
        ) : (
          <>
            <div className="search-count">
              {matchedRows}건 / 전체 {totalRows}건 · 출처: {snapshot.dispatch.source}
            </div>
            {!dayBoard ? (
              <p className="empty-msg">해당 날짜 배차표가 없어요.</p>
            ) : matchedRows === 0 && trimmedQuery !== '' ? (
              <p className="empty-msg">검색 결과가 없어요.</p>
            ) : (
              <DispatchBoard
                day={dayBoard}
                routeOrder={routeOrder}
                routeFilter={routeFilter}
                query={query}
              />
            )}
          </>
        )}
      </section>

      <AmendedDispatchModal sheet={zoomSheet} onClose={() => setZoomSheet(null)} />
    </>
  );
}
