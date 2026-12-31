import { useEffect, useRef, useState } from 'react';
import { AmendedDispatchModal } from '../../components/AmendedDispatchModal';
import { DispatchBoard, countDayRows, countMatchedRows } from '../../components/DispatchBoard';
import { DispatchHistoryList } from '../../components/DispatchHistoryList';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, formatShortDateTime, shortLabel, toDateKey, todayKey } from '../../lib/date';
import { searchDispatchHistory } from '../../lib/dispatchSearch';
import { compressImageFile, compressImageForParse } from '../../lib/image';
import {
  carWithUnit,
  diffDispatcherDay,
  sanitizeDayRows,
  tripNumber,
  type DiffItem,
  type RemovedRowItem,
} from '../../lib/dispatchDay';
import { ROUTE_NAMES, type AmendedDispatch, type DayRowInput } from '../../types';

interface ParsePreview {
  date: string;
  items: DiffItem[];
  removed: RemovedRowItem[];
  counts: { same: number; changed: number; added: number; removed: number };
  model?: string;
  warnings: string[];
}

/**
 * 관리자 · 배차 탭
 * - 전 노선 배차 현황(어제·오늘·내일·모레 + 달력 + 통합 검색)
 * - 수정 배차표 이미지 업로드·목록
 */
export function DispatchAdminPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  // 배차 현황 날짜: 어제·오늘·내일·모레 4칸 + '다른 날짜' 달력 선택 (기본 = 오늘)
  const [selectedDate, setSelectedDate] = useState<string>(() => todayKey());
  const [dateTouched, setDateTouched] = useState(false);
  const [routeFilter, setRouteFilter] = useState('전체');
  const [query, setQuery] = useState('');
  // 검색어가 있을 때 전체 날짜 이력 검색을 강제로 켜는 토글 (기본: 날짜를 고르지 않았으면 전체 날짜 자동 검색)
  const [searchAllDates, setSearchAllDates] = useState(false);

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
  // 사진 자동 판독 미리보기 (검토·수정 후 확정 반영)
  const [parseBusy, setParseBusy] = useState(false);
  const [preview, setPreview] = useState<ParsePreview | null>(null);
  const [parseConfirm, setParseConfirm] = useState(false);

  const dates = snapshot ? Object.keys(snapshot.dispatch.byDate).sort() : [];
  // 목록이 끝없이 쌓이지 않게 앞 5건만 보여 주고 '더보기/접기'
  const amendedShow = useShowMore(snapshot?.amendedDispatches.length ?? 0);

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

  // 날짜를 바꾸면 이전 날짜의 판독 미리보기는 닫는다.
  useEffect(() => {
    setPreview(null);
    setParseConfirm(false);
  }, [sheetDate]);

  const handleAnalyzeSheet = async () => {
    if (sheetFiles.length === 0) {
      notify('분석할 배차표 사진을 선택해 주세요.');
      return;
    }
    if (sheetFiles.length > 2) {
      notify('사진은 최대 2장까지 분석할 수 있어요.');
      return;
    }
    setParseBusy(true);
    setParseConfirm(false);
    try {
      const images = [];
      for (const file of sheetFiles) {
        images.push(await compressImageForParse(file));
      }
      const result = await store.parseDispatchImage({ date: sheetDate, images });
      const baseDay = snapshot?.dispatch.dates?.find((day) => day.key === sheetDate);
      const diff = diffDispatcherDay(baseDay, result.rows);
      setPreview({
        date: sheetDate,
        items: diff.items,
        removed: diff.removed,
        counts: diff.counts,
        model: result.model,
        warnings: result.warnings,
      });
      notify(
        `사진 판독 완료 · 변경 ${diff.counts.changed}건 · 신규 ${diff.counts.added}건`,
      );
    } catch (error) {
      setPreview(null);
      notify(
        error instanceof Error
          ? error.message
          : '사진 분석에 실패했어요. 기존 배차표는 그대로 유지됩니다.',
      );
    } finally {
      setParseBusy(false);
    }
  };

  const updatePreviewRow = (index: number, patch: Partial<DayRowInput>) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((item, i) =>
              i === index ? { ...item, row: { ...item.row, ...patch } } : item,
            ),
          }
        : prev,
    );
  };

  const updatePreviewTrip = (
    index: number,
    tripIndex: number,
    field: 'start' | 'end',
    value: string,
  ) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((item, i) =>
              i === index
                ? {
                    ...item,
                    row: {
                      ...item.row,
                      trips: item.row.trips.map((trip, ti) =>
                        ti === tripIndex ? { ...trip, [field]: value } : trip,
                      ),
                    },
                  }
                : item,
            ),
          }
        : prev,
    );
  };

  const togglePreviewExclude = (index: number) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((item, i) =>
              i === index ? { ...item, excluded: !item.excluded } : item,
            ),
          }
        : prev,
    );
    setParseConfirm(false);
  };

  const handleApplyPreview = async () => {
    if (!preview) return;
    if (!parseConfirm) {
      setParseConfirm(true);
      return;
    }
    const rows = preview.items.filter((item) => !item.excluded).map((item) => item.row);
    const { rows: clean } = sanitizeDayRows(rows);
    if (clean.length === 0) {
      notify('반영할 배차 행이 없어요. 기존 배차표는 그대로 유지됩니다.');
      return;
    }
    setParseBusy(true);
    try {
      await store.replaceDispatchDay(preview.date, clean);
      await refresh();
      notify(`${shortLabel(preview.date)} 배차표를 전 기사님 화면에 반영했어요.`);
      setPreview(null);
      setParseConfirm(false);
      setSheetFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : '배차표 반영에 실패했어요. 기존 배차표는 그대로 유지됩니다.',
      );
    } finally {
      setParseBusy(false);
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

  const routeOrder =
    snapshot.dispatch.routeOrder && snapshot.dispatch.routeOrder.length > 0
      ? snapshot.dispatch.routeOrder
      : [...ROUTE_NAMES];
  const dayBoard = selectedDate
    ? snapshot.dispatch.dates?.find((d) => d.key === selectedDate)
    : undefined;
  const totalRows = countDayRows(dayBoard, routeOrder);
  const matchedRows = countMatchedRows(dayBoard, routeOrder, routeFilter, query);
  const previewGroups = preview && preview.date === sheetDate ? groupPreviewItems(preview.items) : [];
  // 검색 모드: 검색어가 있으면 (전체 날짜 토글 ON 또는 날짜를 지정하지 않은 경우) 저장된 전 날짜 이력에서 찾는다.
  const trimmedQuery = query.trim();
  const searchAllActive = trimmedQuery !== '' && (searchAllDates || !dateTouched);
  const historyHits = searchAllActive
    ? searchDispatchHistory(snapshot.dispatch, trimmedQuery, {
        route: routeFilter !== '전체' ? routeFilter : undefined,
      })
    : [];

  return (
    <>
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
            placeholder="이름 · 차량번호 · 순번 · 날짜"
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
            <div className="search-count">
              전체 날짜 검색 {historyHits.length}건
              {routeFilter !== '전체' ? ` · ${routeFilter}` : ''} · 최신순
            </div>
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
        <div className="date-pick-row">
          <label className="field-label date-pick-label" htmlFor="amended-sheet-date">
            다른 날짜
          </label>
          <input
            id="amended-sheet-date"
            className="field date-pick-input"
            type="date"
            aria-label="수정 배차표 적용 날짜"
            value={sheetDate}
            onChange={(event) => {
              if (event.target.value) setSheetDate(event.target.value);
            }}
          />
          <span className="date-pick-hint">
            {sheetDate ? `${shortLabel(sheetDate)} (${dateKeyToDow(sheetDate)})` : ''}
          </span>
        </div>
        <div className="form-row">
          <label className="field-label" htmlFor="amended-memo">
            한 줄 메모 (선택)
          </label>
          <input
            id="amended-memo"
            className="field"
            type="text"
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
          disabled={parseBusy || sheetBusy}
          onClick={() => void handleAnalyzeSheet()}
        >
          {parseBusy ? '사진 분석 중…' : '사진 자동 분석'}
        </button>
        <button
          type="button"
          className="btn btn-fill btn-block"
          disabled={sheetBusy || parseBusy}
          onClick={() => void handleSheetUpload()}
        >
          {sheetBusy ? '업로드 중…' : '수정 배차표 업로드'}
        </button>

        {preview && preview.date === sheetDate && (
          <div className="parse-preview" aria-live="polite">
            <div className="parse-preview-head">
              <strong>{shortLabel(preview.date)} 사진 판독 미리보기</strong>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setPreview(null);
                  setParseConfirm(false);
                }}
              >
                닫기
              </button>
            </div>
            <div className="parse-preview-counts">
              변경 {preview.counts.changed} · 신규 {preview.counts.added} · 그대로{' '}
              {preview.counts.same}
              {preview.counts.removed > 0 ? ` · 빠질 행 ${preview.counts.removed}` : ''}
            </div>
            {preview.warnings.length > 0 && (
              <div className="parse-warning">{preview.warnings.join(' ')}</div>
            )}
            {preview.counts.changed + preview.counts.added + preview.counts.removed === 0 && (
              <div className="parse-same-note">기존 배차표와 같은 내용이에요.</div>
            )}

            {previewGroups.map((group) => (
              <div className="parse-group" key={group.key}>
                <div className="parse-group-head">
                  <b>{group.route}</b>
                  <span className={`tag ${group.shift === '오전' ? 'tag-blue' : 'tag-amber'}`}>
                    {group.shift} 근무
                  </span>
                </div>
                {group.entries.map(({ item, index }) => (
                  <div
                    className={`parse-row${item.status !== 'same' ? ' is-changed' : ''}${
                      item.excluded ? ' is-excluded' : ''
                    }`}
                    key={index}
                  >
                    <div className="parse-row-main">
                      <span className="parse-seq">{item.row.order}</span>
                      <input
                        className="field parse-input parse-input-car"
                        aria-label={`${item.row.route} ${item.row.shift} ${item.row.order} 차량번호`}
                        value={item.row.car}
                        onChange={(event) =>
                          updatePreviewRow(index, { car: event.target.value })
                        }
                      />
                      <input
                        className="field parse-input parse-input-name"
                        aria-label={`${item.row.route} ${item.row.shift} ${item.row.order} 기사명`}
                        value={item.row.driverName}
                        onChange={(event) =>
                          updatePreviewRow(index, { driverName: event.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-fill btn-sm"
                        onClick={() => togglePreviewExclude(index)}
                      >
                        {item.excluded ? '되돌리기' : '제외'}
                      </button>
                    </div>
                    {item.row.trips.length > 0 && (
                      <div className="parse-trips">
                        {item.row.trips.map((trip, tripIndex) => (
                          <span className="parse-trip" key={`${trip.label}-${tripIndex}`}>
                            <span className="parse-trip-label">{trip.label}</span>
                            <input
                              className="field parse-time"
                              aria-label={`${item.row.driverName} ${trip.label} 출발`}
                              value={trip.start}
                              onChange={(event) =>
                                updatePreviewTrip(index, tripIndex, 'start', event.target.value)
                              }
                            />
                            <span>~</span>
                            <input
                              className="field parse-time"
                              aria-label={`${item.row.driverName} ${trip.label} 도착`}
                              value={trip.end}
                              onChange={(event) =>
                                updatePreviewTrip(index, tripIndex, 'end', event.target.value)
                              }
                            />
                          </span>
                        ))}
                      </div>
                    )}
                    {(item.status === 'new' || item.changes.length > 0) && !item.excluded && (
                      <div className="parse-changes">
                        {item.status === 'new' ? '신규 행' : ''}
                        {item.status === 'new' && item.changes.length > 0 ? ' · ' : ''}
                        {item.changes.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}

            {preview.removed.length > 0 && (
              <div className="parse-removed">
                빠지는 기존 행: {preview.removed
                  .map(
                    (row) =>
                      `${row.route} ${row.shift} ${row.order} ${row.driver}(${carWithUnit(row.car)})`,
                  )
                  .join(', ')}
              </div>
            )}

            <button
              type="button"
              className="btn btn-brand btn-block"
              disabled={parseBusy}
              onClick={() => void handleApplyPreview()}
            >
              {parseConfirm
                ? '한 번 더 누르면 전 기사님 배차표에 반영됩니다'
                : '전 기사님 배차표에 확정 반영'}
            </button>
            {parseConfirm && (
              <button
                type="button"
                className="btn btn-fill btn-block"
                disabled={parseBusy}
                onClick={() => setParseConfirm(false)}
              >
                취소
              </button>
            )}
          </div>
        )}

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

      <AmendedDispatchModal sheet={zoomSheet} onClose={() => setZoomSheet(null)} />
    </>
  );
}

function groupPreviewItems(items: DiffItem[]) {
  const groups: Array<{
    key: string;
    route: string;
    shift: string;
    entries: Array<{ item: DiffItem; index: number }>;
  }> = [];
  items.forEach((item, index) => {
    const key = `${item.row.route}|${item.row.shift}`;
    let group = groups.find((entry) => entry.key === key);
    if (!group) {
      group = { key, route: item.row.route, shift: item.row.shift, entries: [] };
      groups.push(group);
    }
    group.entries.push({ item, index });
  });
  groups.forEach((group) =>
    group.entries.sort((a, b) => tripNumber(a.item.row.order) - tripNumber(b.item.row.order)),
  );
  return groups;
}
