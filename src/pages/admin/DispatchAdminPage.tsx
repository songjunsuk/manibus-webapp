import { useEffect, useRef, useState } from 'react';
import { AmendedDispatchModal } from '../../components/AmendedDispatchModal';
import { DispatchBoard, countMatchedRows } from '../../components/DispatchBoard';
import { DispatchHistoryList } from '../../components/DispatchHistoryList';
import { RosterAdminCard } from '../../components/RosterAdminCard';
import { RosterChangeSheet } from '../../components/RosterChangeSheet';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { DirectSwapCard } from './MaintenancePage';
import { ComplaintLookupCard } from './ComplaintLookupCard';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, formatShortDateTime, shortLabel, toDateKey, todayKey } from '../../lib/date';
import { searchDispatchHistory } from '../../lib/dispatchSearch';
import { compressImageFile, compressImageForParse } from '../../lib/image';
import { scrollAppToTop } from '../../lib/scrollTop';
import { buildSpareDriverChecker } from '../../lib/rosterView';
import {
  buildDispatchDay,
  carWithUnit,
  diffDispatcherDay,
  sanitizeDayRows,
  tripNumber,
  type DiffItem,
  type RemovedRowItem,
} from '../../lib/dispatchDay';
import {
  autoCompleteToast,
  buildAutoCompleteAdminNote,
  findAutoCompleteCandidates,
} from '../../lib/autoCompleteMaintenance';
import {
  detectRosterChanges,
  offDutyNamesFromDispatchDay,
  offDutyNamesFromRows,
  type RosterChangeItem,
} from '../../lib/rosterDiff';
import { ROUTE_NAMES, type AmendedDispatch, type DayRowInput } from '../../types';
import type { DispatchHistoryRow } from '../../lib/dispatchSearch';

/** 기간 검색 결과를 날짜별로 묶는다 (최신 날짜 먼저 — searchDispatchHistory 정렬 순서 유지) */
function groupHistoryByDate(rows: DispatchHistoryRow[]): Array<[string, DispatchHistoryRow[]]> {
  const groups: Array<[string, DispatchHistoryRow[]]> = [];
  const index = new Map<string, number>();
  rows.forEach((row) => {
    const at = index.get(row.dateKey);
    if (at === undefined) {
      index.set(row.dateKey, groups.length);
      groups.push([row.dateKey, [row]]);
    } else {
      groups[at][1].push(row);
    }
  });
  return groups;
}

interface ParsePreview {
  date: string;
  items: DiffItem[];
  removed: RemovedRowItem[];
  counts: { same: number; changed: number; added: number; removed: number };
  model?: string;
  warnings: string[];
}

/**
 * 관리자 · 배차 탭 (하단 탭과 별개로 안에서 4칸 서브탭: 전 노선 배차 | 배차 수정 | 편성 관리 | 민원 조회)
 * - 전 노선 배차: 전 노선 배차 현황(시작일~종료일 기간 + 통합 검색)
 *   · 하루만 선택(시작일 = 종료일): 노선별 1장 카드 안에 오전 | 오후를 나란히
 *   · 여러 날 기간(시작일 < 종료일): 기간 안의 기록을 날짜별 목록으로
 * - 배차 수정: 수정 배차표 이미지 업로드·목록 + 직접 대차 등록(DirectSwapCard)
 * - 편성 관리: 기사별 편성 관리(RosterAdminCard · 변동 감지 · + 기사 추가)
 * - 민원 조회: 무정차 민원 정류장·시각으로 유력 기사·차량 찾기(ComplaintLookupCard · sw v56)
 */
type AdminDispatchSub = 'dispatch' | 'edit' | 'roster' | 'complaint';
const ADMIN_DISPATCH_SUB_KEY = 'manibus.admin.dispatchsub';

export function DispatchAdminPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [sub, setSub] = useState<AdminDispatchSub>(() => {
    try {
      const saved = sessionStorage.getItem(ADMIN_DISPATCH_SUB_KEY);
      return saved === 'edit' || saved === 'roster' || saved === 'complaint' ? saved : 'dispatch';
    } catch {
      return 'dispatch';
    }
  });
  const changeSub = (next: AdminDispatchSub) => {
    setSub(next);
    // 서브탭을 바꾸면(같은 칸을 다시 눌러도) 화면 맨 위로
    scrollAppToTop();
    try {
      sessionStorage.setItem(ADMIN_DISPATCH_SUB_KEY, next);
    } catch {
      // 무시
    }
  };
  // 배차 현황 기간: 시작일 · 종료일 두 칸 (기본 = 둘 다 오늘 → 하루만 보기)
  const [startDate, setStartDate] = useState<string>(() => todayKey());
  const [endDate, setEndDate] = useState<string>(() => todayKey());
  const [query, setQuery] = useState('');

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
  // 배차표 저장 직후 또는 '변동 감지'로 뜨는 도미노 변동 시트
  const [rosterChanges, setRosterChanges] = useState<{
    date: string;
    items: RosterChangeItem[];
  } | null>(null);
  const [rosterBusy, setRosterBusy] = useState(false);

  // 목록이 끝없이 쌓이지 않게 앞 5건만 보여 주고 '더보기/접기'
  const amendedShow = useShowMore(snapshot?.amendedDispatches.length ?? 0);

  // 시작일 > 종료일이 되면 자동으로 자리를 바꾸고, 종료일을 지우면 시작일 하루만 본다.
  const rawFrom = startDate || todayKey();
  const rawTo = endDate || rawFrom;
  const rangeFrom = rawFrom <= rawTo ? rawFrom : rawTo;
  const rangeTo = rawFrom <= rawTo ? rawTo : rawFrom;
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
      // 익일 정상 배차 확인 → 정비 자동 완료.
      // 오발송 방지: 오직 지금 저장한 배차표(targetDate = preview.date)를 기준으로만 검사한다.
      let autoDone = 0;
      let autoError = '';
      try {
        const baseDay = snapshot?.dispatch.dates?.find((day) => day.key === preview.date);
        const savedDay = buildDispatchDay(preview.date, clean, baseDay);
        const candidates = findAutoCompleteCandidates(
          snapshot?.maintenance ?? [],
          savedDay,
          preview.date,
          { rows: clean },
        );
        for (const item of candidates) {
          // 기존 '정비 완료 알림 보내기' 버튼과 같은 경로(완료 + 미확인 알림)로 저장
          await store.updateMaintenance(item.id, {
            status: '완료',
            replace_car: '',
            admin_note: buildAutoCompleteAdminNote(item.admin_note, preview.date),
            unread_for_driver: true,
          });
          autoDone += 1;
        }
        if (autoDone > 0) await refresh();
      } catch (error) {
        autoError = error instanceof Error ? error.message : '자동 완료 처리에 실패했어요.';
      }
      if (autoDone > 0 && autoError) {
        notify(`${autoCompleteToast(preview.date, autoDone)} 일부는 처리하지 못했어요: ${autoError}`);
      } else if (autoDone > 0) {
        notify(autoCompleteToast(preview.date, autoDone));
      } else if (autoError) {
        notify(`${shortLabel(preview.date)} 배차표는 반영됐지만 정비 자동 완료 처리에 실패했어요: ${autoError}`);
      } else {
        notify(`${shortLabel(preview.date)} 배차표를 전 기사님 화면에 반영했어요.`);
      }
      setPreview(null);
      setParseConfirm(false);
      setSheetFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      // 배차표 저장 → 현재 편성(기본 + 오버라이드)과 비교해 도미노 변동을 모은다
      try {
        const detectBaseDay = snapshot?.dispatch.dates?.find((day) => day.key === preview.date);
        const detected = detectRosterChanges({
          date: preview.date,
          rows: clean,
          overrides: snapshot?.rosterOverrides,
          offDutyNames: [
            ...offDutyNamesFromDispatchDay(detectBaseDay),
            ...offDutyNamesFromRows(clean),
          ],
        });
        if (detected.length > 0) {
          setRosterChanges({ date: preview.date, items: detected });
        }
      } catch (detectError) {
        console.warn('[manibus] 편성 변동 감지 실패:', detectError);
      }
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

  /** 도미노 변동 시트에서 선택한 항목을 편성 오버라이드에 한 번에 저장 */
  const handleApplyRosterChanges = async (selected: RosterChangeItem[]) => {
    if (!rosterChanges) return;
    setRosterBusy(true);
    try {
      const inputs = selected.flatMap((item) => item.entries);
      await store.saveRosterOverrides(inputs, profile?.name ?? '관리자', rosterChanges.date);
      await refresh();
      notify(`편성표에 ${selected.length}건 반영했어요. 기사 캘린더에 바로 적용됩니다.`);
      setRosterChanges(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : '편성표 반영에 실패했어요.');
    } finally {
      setRosterBusy(false);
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
  const isSingleDay = rangeFrom === rangeTo;
  const dayBoard = snapshot.dispatch.dates?.find((d) => d.key === rangeFrom);
  // SP(예비) 기사 이름 칸 연초록 강조 — 유효 편성(고정 114명 + driver_roster_overrides) 기준 (sw v49)
  const isSpareName = buildSpareDriverChecker(snapshot.rosterOverrides);
  const matchedRows = countMatchedRows(dayBoard, routeOrder, '전체', query);
  const previewGroups = preview && preview.date === sheetDate ? groupPreviewItems(preview.items) : [];
  const trimmedQuery = query.trim();
  // 검색어는 언제나 선택한 기간(시작일~종료일) 안에서만 찾는다. 기간이 여러 날이면 날짜별 목록으로.
  const rangeHits = isSingleDay
    ? []
    : searchDispatchHistory(snapshot.dispatch, trimmedQuery, {
        dateFrom: rangeFrom,
        dateTo: rangeTo,
      });
  const rangeGroups = groupHistoryByDate(rangeHits);

  return (
    <>
      <div className="chip-row sub-tabs cols-4" role="group" aria-label="배차 구분">
        <button
          type="button"
          className={`chip${sub === 'dispatch' ? ' active' : ''}`}
          aria-pressed={sub === 'dispatch'}
          onClick={() => changeSub('dispatch')}
        >
          전 노선 배차
        </button>
        <button
          type="button"
          className={`chip${sub === 'edit' ? ' active' : ''}`}
          aria-pressed={sub === 'edit'}
          onClick={() => changeSub('edit')}
        >
          배차 수정
        </button>
        <button
          type="button"
          className={`chip${sub === 'roster' ? ' active' : ''}`}
          aria-pressed={sub === 'roster'}
          onClick={() => changeSub('roster')}
        >
          편성 관리
        </button>
        <button
          type="button"
          className={`chip${sub === 'complaint' ? ' active' : ''}`}
          aria-pressed={sub === 'complaint'}
          onClick={() => changeSub('complaint')}
        >
          민원 조회
        </button>
      </div>

      {sub === 'dispatch' && (
      <section className="card card-dispatch">
        <div className="section-head">
          <h2>전 노선 배차 현황</h2>
        </div>

        <div className="form-row date-range-row">
          <input
            id="admin-dispatch-date-from"
            className="field date-pick-input"
            type="date"
            aria-label="시작일"
            value={startDate}
            max={endDate || undefined}
            onChange={(event) => {
              const value = event.target.value;
              if (value) setStartDate(value);
            }}
          />
          <span className="date-range-sep" aria-hidden="true">~</span>
          <input
            id="admin-dispatch-date-to"
            className="field date-pick-input"
            type="date"
            aria-label="종료일"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
          />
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

        {isSingleDay ? (
          !dayBoard ? (
            <p className="empty-msg">해당 날짜 배차표가 없어요.</p>
          ) : matchedRows === 0 && trimmedQuery !== '' ? (
            <p className="empty-msg">검색 결과가 없어요.</p>
          ) : (
            <DispatchBoard
              day={dayBoard}
              routeOrder={routeOrder}
              routeFilter="전체"
              query={query}
              highlightName={profile?.name}
              isSpareName={isSpareName}
            />
          )
        ) : rangeHits.length === 0 ? (
          <p className="empty-msg">
            {trimmedQuery !== '' ? '검색 결과가 없어요.' : '해당 기간 배차 기록이 없어요.'}
          </p>
        ) : (
          <div className="history-range">
            {rangeGroups.map(([dateKey, rows]) => (
              <div className="history-date-group" key={dateKey}>
                <div className="history-date-head">
                  <span>
                    {shortLabel(dateKey)}({dateKeyToDow(dateKey)})
                  </span>
                  <span className="history-date-count">{rows.length}건</span>
                </div>
                <DispatchHistoryList rows={rows} showDate={false} />
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {sub === 'edit' && (
      <>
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
      <DirectSwapCard />
      </>
      )}

      <AmendedDispatchModal sheet={zoomSheet} onClose={() => setZoomSheet(null)} />

      {sub === 'roster' && (
      <RosterAdminCard
        date={rangeFrom}
        onChanges={(date, items) => setRosterChanges({ date, items })}
      />
      )}

      {sub === 'complaint' && <ComplaintLookupCard />}

      {rosterChanges && (
        <RosterChangeSheet
          items={rosterChanges.items}
          dateLabel={shortLabel(rosterChanges.date)}
          busy={rosterBusy}
          onApply={(selected) => void handleApplyRosterChanges(selected)}
          onClose={() => setRosterChanges(null)}
        />
      )}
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
