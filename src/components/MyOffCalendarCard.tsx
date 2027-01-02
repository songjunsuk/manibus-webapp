import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import {
  addMonths,
  dateKeyToDow,
  pad2,
  parseDateKey,
  shortLabel,
  todayKey,
} from '../lib/date';
import {
  dateKeyToUtcDay,
  getOffDayInfo,
  offDayDetailLines,
  readStoredOffAnchor,
  resolveOffAnchor,
  shortLeaveKind,
  summarizeOffMonth,
  writeStoredOffAnchor,
  type OffDayInfo,
} from '../lib/offCycle';
import {
  HOLIDAY_NOTE,
  countHolidaysInMonth,
  getHoliday,
  hasOfficialTable,
  holidayDetailText,
} from '../lib/holidays';
import {
  formatForecastBadge,
  formatForecastDetail,
  getActiveForecast,
} from '../lib/dispatchForecast';
import { Icon } from './Icons';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const MIN_YEAR = 2026;
const MIN_MONTH = 12;
/** 달력 탐색 상한 (적어도 2027년 12월까지는 열어 둔다) */
const MIN_MAX_YEAR = 2027;
const MIN_MAX_MONTH = 12;

function compareYm(aYear: number, aMonth: number, bYear: number, bMonth: number): number {
  if (aYear !== bYear) return aYear - bYear;
  return aMonth - bMonth;
}

/**
 * 기사 본인용 `📅 내 근무·휴무 캘린더 (3근 1휴)` 카드.
 * - 3근 1휴(4일 주기) 정기휴무 자동 표시
 * - 본인 휴무·연차 신청(대기) · 승인 결과 즉시 반영 (반려·취소는 표시 안 함)
 * - 배차표에 확정된 본인 휴무 표시
 * - 예상 대상 고정 기사(9500·1000·1500·1400번): 배차표가 아직 없는 날짜는 예상 근무·순번·휴무 표시 (점선 배지 · 확정 배차표가 있으면 확정 우선)
 * - 기준 휴무일 설정(localStorage: manibus.offcycle.<기사명>) · 해제
 */
export function MyOffCalendarCard() {
  const { profile, snapshot, notify } = useApp();
  const driverName = profile?.name ?? '';
  const today = todayKey();
  const todayParts = parseDateKey(today);

  const [storedAnchor, setStoredAnchor] = useState<string | undefined>(() =>
    readStoredOffAnchor(driverName),
  );
  useEffect(() => {
    setStoredAnchor(readStoredOffAnchor(driverName));
  }, [driverName]);

  const dates = snapshot?.dispatch.dates;
  // 관리자 기사별 편성 오버라이드(퇴사·예비·차량/조/첫 근무 변경) — 없으면 기본 편성 그대로
  const rosterOverrides = snapshot?.rosterOverrides;
  const resolution = useMemo(
    () => resolveOffAnchor(driverName, dates, storedAnchor),
    [driverName, dates, storedAnchor],
  );
  const anchor = resolution.anchor;

  // 탐색 범위: 2026년 12월 ~ 2027년 12월 (오늘이 더 뒤면 오늘 + 12개월까지)
  const maxYm = useMemo(() => {
    const plus12 = addMonths(todayParts.year, todayParts.month, 12);
    if (compareYm(plus12.year, plus12.month, MIN_MAX_YEAR, MIN_MAX_MONTH) > 0) return plus12;
    return { year: MIN_MAX_YEAR, month: MIN_MAX_MONTH };
  }, [todayParts.year, todayParts.month]);

  const [year, setYear] = useState(todayParts.year);
  const [month, setMonth] = useState(todayParts.month);
  const [selected, setSelected] = useState(today);

  const [draftAnchor, setDraftAnchor] = useState(anchor ?? '');
  useEffect(() => {
    setDraftAnchor(anchor ?? '');
  }, [anchor]);

  const myLeaves = useMemo(() => {
    const leaves = snapshot?.leaves ?? [];
    if (!profile) return [];
    return leaves.filter((item) => item.driver_id === profile.id || item.driver_name === profile.name);
  }, [snapshot?.leaves, profile]);

  const dayOptions = useMemo(
    () => ({ anchor, driverName, dates, myLeaves }),
    [anchor, driverName, dates, myLeaves],
  );

  const summary = useMemo(
    () => summarizeOffMonth(year, month, dayOptions),
    [year, month, dayOptions],
  );
  const holidayDays = useMemo(() => countHolidaysInMonth(year, month), [year, month]);
  const lunarTableMissing = year >= 2028 && !hasOfficialTable(year);

  if (!profile || !snapshot) return null;

  const prevDisabled = compareYm(year, month, MIN_YEAR, MIN_MONTH) <= 0;
  const nextDisabled = compareYm(year, month, maxYm.year, maxYm.month) >= 0;

  const changeMonth = (delta: number) => {
    const next = addMonths(year, month, delta);
    if (compareYm(next.year, next.month, MIN_YEAR, MIN_MONTH) < 0) return;
    if (compareYm(next.year, next.month, maxYm.year, maxYm.month) > 0) return;
    setYear(next.year);
    setMonth(next.month);
    // 그 달에 오늘이 있으면 오늘 선택, 아니면 상세 선택 해제
    if (next.year === todayParts.year && next.month === todayParts.month) {
      setSelected(today);
    } else {
      setSelected('');
    }
  };

  const applyAnchor = () => {
    const key = draftAnchor.trim();
    if (dateKeyToUtcDay(key) === null) {
      notify('기준 휴무일을 날짜로 선택해 주세요.');
      return;
    }
    writeStoredOffAnchor(driverName, key);
    setStoredAnchor(key);
    notify(`3근 1휴 기준일을 ${key}로 적용했어요. 4일마다 정기휴무로 표시됩니다.`);
  };

  const clearAnchor = () => {
    writeStoredOffAnchor(driverName, '');
    setStoredAnchor('');
    notify('3근 1휴 정기휴무 표시를 해제했어요.');
  };

  const firstDow = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const cells: ReactNode[] = [];
  for (let i = 0; i < firstDow; i += 1) {
    cells.push(<div key={`blank-${i}`} className="off-cell blank" aria-hidden="true" />);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const ds = `${year}-${pad2(month)}-${pad2(day)}`;
    const dow = (firstDow + day - 1) % 7;
    const info = getOffDayInfo(ds, dayOptions);
    // 확정 배차표가 없는 날짜의 본인 노선 예상 배차 (있으면 정기휴무 표시 대신 예상 배지를 쓴다)
    const forecast = getActiveForecast(driverName, ds, dates, today, profile.route, rosterOverrides);
    const lines = offDayDetailLines(forecast ? { ...info, regular: false } : info);
    const detailTexts = forecast ? [...lines, formatForecastDetail(forecast)] : lines;
    const holiday = getHoliday(ds);
    const isToday = ds === today;
    const isSelected = selected === ds;

    const approvedKind = info.approved[0]?.kind ?? '';
    let tone = '';
    // 연차 = 주황색 (승인 진한 주황 · 대기 연한 주황 점선) / 휴무 = 기존 초록·호박색 유지
    if (info.approved.length > 0) tone = approvedKind === '연차' ? 'tone-orange' : 'tone-green';
    else if (forecast?.off) tone = 'tone-rose';
    else if (info.regular || info.dispatchOff) tone = 'tone-rose';
    else if (info.pending.length > 0)
      tone = info.pending.some((item) => item.kind === '연차') ? 'tone-orange-pending' : 'tone-amber';

    let cls = 'off-cell';
    if (dow === 0) cls += ' sun';
    if (dow === 6) cls += ' sat';
    if (holiday) cls += ' holiday';
    if (isToday) cls += ' today';
    if (isSelected) cls += ' selected';
    if (tone) cls += ` ${tone}`;

    const badgeNodes: ReactNode[] = [];
    info.approved.forEach((item) => {
      badgeNodes.push(
        <span
          key={`ap-${item.id}`}
          className={`off-badge approved ${item.kind === '연차' ? 'approved-leave' : 'approved-off'}`}
        >
          ✓{shortLeaveKind(item.kind)}
        </span>,
      );
    });
    info.pending.forEach((item) => {
      badgeNodes.push(
        <span
          key={`pd-${item.id}`}
          className={`off-badge pending${item.kind === '연차' ? ' pending-leave' : ''}`}
        >
          <b>{shortLeaveKind(item.kind)}</b>
          <i>대기</i>
        </span>,
      );
    });
    if (forecast) {
      const fb = formatForecastBadge(forecast);
      badgeNodes.push(
        <span
          key="fc"
          className={`off-badge forecast ${fb.tone}${fb.sub ? ' stacked' : ''}`}
        >
          {fb.sub ? (
            <>
              <b>{fb.main}</b>
              <i>{fb.sub}</i>
            </>
          ) : (
            fb.main
          )}
        </span>,
      );
    } else if (info.regular) {
      badgeNodes.push(
        <span key="rg" className="off-badge regular">
          정기
        </span>,
      );
    } else if (info.dispatchOff) {
      badgeNodes.push(
        <span key="dp" className="off-badge regular dispatch">
          휴무
        </span>,
      );
    }

    const cellAria = [
      holiday ? `${holiday.name} 공휴일` : '',
      detailTexts.length > 0 ? detailTexts.join(', ') : '휴무·연차 없음',
    ]
      .filter(Boolean)
      .join(', ');

    cells.push(
      <button
        key={ds}
        type="button"
        className={cls}
        aria-label={`${month}월 ${day}일 ${cellAria}`}
        aria-pressed={isSelected}
        onClick={() => setSelected((prev) => (prev === ds ? '' : ds))}
      >
        <span className="off-num">{day}</span>
        {holiday && (
          <span className="off-holiday-tag" title={`${holiday.name} (공휴일 · 절수당 참고)`}>
            {holiday.short}
          </span>
        )}
        {badgeNodes.length > 0 && <span className="off-badges">{badgeNodes}</span>}
      </button>,
    );
  }

  let selectedDetail: ReactNode = (
    <span className="off-detail-hint">날짜를 누르면 그날의 정기휴무·연차 내역이 표시됩니다.</span>
  );
  if (selected) {
    const selInfo: OffDayInfo = getOffDayInfo(selected, dayOptions);
    const selForecast = getActiveForecast(driverName, selected, dates, today, profile.route, rosterOverrides);
    const lines = offDayDetailLines(selForecast ? { ...selInfo, regular: false } : selInfo);
    const selHoliday = getHoliday(selected);
    const detailParts = [
      ...(selHoliday ? [holidayDetailText(selHoliday)] : []),
      ...lines,
      ...(selForecast ? [formatForecastDetail(selForecast)] : []),
    ];
    selectedDetail = (
      <>
        <strong>
          {shortLabel(selected)} ({dateKeyToDow(selected)})
        </strong>
        <span>{detailParts.length > 0 ? detailParts.join(' · ') : '휴무·연차 없음'}</span>
      </>
    );
  }

  let anchorStatus = '';
  if (resolution.source === 'saved') anchorStatus = `기준일 ${anchor} · 직접 설정`;
  else if (resolution.source === 'default') anchorStatus = `기준일 ${anchor} · 기본값`;
  else if (resolution.source === 'dispatch') anchorStatus = `기준일 ${anchor} · 배차표 휴무 기록에서 자동`;
  else if (storedAnchor === '') anchorStatus = '기준 휴무일 해제됨 — 날짜를 골라 적용하면 다시 표시됩니다.';
  else anchorStatus = '기준 휴무일 선택 — 날짜를 골라 적용하면 4일 주기 정기휴무가 표시됩니다.';

  return (
    <section className="card off-card" aria-label="내 근무·휴무 캘린더">
      <div className="section-head">
        <h2>📅 내 근무·휴무 캘린더 (3근 1휴)</h2>
        <span className="count">{profile.name} 기사님</span>
      </div>

      <div className="cal-head">
        <button
          type="button"
          className="cal-nav-btn"
          aria-label="이전 달"
          disabled={prevDisabled}
          onClick={() => changeMonth(-1)}
        >
          <Icon name="chevron-left" size={18} />
        </button>
        <div className="cal-month-title">
          {year}년 {month}월
        </div>
        <button
          type="button"
          className="cal-nav-btn"
          aria-label="다음 달"
          disabled={nextDisabled}
          onClick={() => changeMonth(1)}
        >
          <Icon name="chevron-right" size={18} />
        </button>
      </div>

      <div className="cal-weekdays">
        {WEEKDAYS.map((label, index) => (
          <div key={label} className={index === 0 ? 'sun' : index === 6 ? 'sat' : undefined}>
            {label}
          </div>
        ))}
      </div>

      <div className="cal-grid off-grid">{cells}</div>

      <div className="off-summary" aria-live="polite">
        <span>
          정기휴무 <b>{summary.regularDays}일</b>
        </span>
        <span>
          승인 휴무/연차 <b>{summary.approvedDays}일</b>
        </span>
        <span>
          대기 <b>{summary.pendingDays}일</b>
        </span>
        <span>
          공휴일 <b>{holidayDays}일</b>
        </span>
      </div>

      <div className="off-detail" role="status" aria-live="polite">
        {selectedDetail}
      </div>

      <div className="off-cal-legend">
        <span>
          <i className="legend-dot" style={{ background: 'var(--rose)' }} />
          정기휴무(3근 1휴)
        </span>
        <span>
          <i className="legend-dot" style={{ background: '#ea580c' }} />
          연차 승인
        </span>
        <span>
          <i
            className="legend-dot"
            style={{ background: '#ffedd5', border: '1.5px dashed #ea580c' }}
          />
          연차 대기
        </span>
        <span>
          <i className="legend-dot" style={{ background: 'var(--green)' }} />
          휴무 승인
        </span>
        <span>
          <i className="legend-dot" style={{ background: 'var(--amber)' }} />
          휴무 대기
        </span>
        <span>
          <i className="legend-dot holiday-dot" />
          공휴일(절수당 참고)
        </span>
        <span>
          <i className="legend-dot forecast-dot" />
          예상(점선)
        </span>
      </div>
      <p className="off-holiday-note">🎌 {HOLIDAY_NOTE}</p>
      {lunarTableMissing && (
        <p className="off-holiday-note">
          ℹ️ {year}년은 양력 고정 공휴일만 자동 표시 중 — 음력 명절·대체공휴일은 공식 월력요항 발표 후 추가됩니다.
        </p>
      )}

      <div className="off-anchor">
        <label className="field-label" htmlFor="off-anchor-date">
          3근 1휴 기준일
        </label>
        <div className="off-anchor-row">
          <input
            id="off-anchor-date"
            type="date"
            className="field off-anchor-input"
            value={draftAnchor}
            min="2025-01-01"
            max="2027-12-31"
            onChange={(event) => setDraftAnchor(event.target.value)}
          />
          <button
            type="button"
            className="btn btn-brand btn-sm off-anchor-btn"
            disabled={!draftAnchor || draftAnchor === anchor}
            onClick={applyAnchor}
          >
            적용
          </button>
          <button
            type="button"
            className="btn btn-fill btn-sm off-anchor-btn"
            disabled={resolution.source === 'none'}
            onClick={clearAnchor}
          >
            해제
          </button>
        </div>
        <p className="off-anchor-status">{anchorStatus}</p>
      </div>
    </section>
  );
}
