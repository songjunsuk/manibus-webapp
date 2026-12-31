import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AmendedDispatchModal } from '../../components/AmendedDispatchModal';
import { DispatchBoard, countDayRows, countMatchedRows } from '../../components/DispatchBoard';
import { useApp } from '../../context/AppContext';
import { formatShortDateTime, shortLabel, toDateKey } from '../../lib/date';
import { compressImageFile } from '../../lib/image';
import { noticeContent, noticeMeta } from '../../lib/notice';
import { ROUTE_NAMES, type AmendedDispatch, type Notice } from '../../types';

export function DispatchAdminPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [routeFilter, setRouteFilter] = useState('전체');
  const [query, setQuery] = useState('');
  // 최근 공지 인라인 수정/삭제 (window.confirm 금지: 인라인 확인 버튼 사용)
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

  return (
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
            snapshot.amendedDispatches.map((sheet) => {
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
          snapshot.notices.map((notice) => {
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
      </section>

      <section className="card card-dispatch">
        <div className="section-head">
          <h2>전 노선 배차 현황</h2>
          <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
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

      <AmendedDispatchModal sheet={zoomSheet} onClose={() => setZoomSheet(null)} />
    </>
  );
}
