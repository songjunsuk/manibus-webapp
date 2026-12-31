import type { ReactNode } from 'react';
import { addMonths, pad2, parseDateKey } from '../lib/date';
import { getHoliday } from '../lib/holidays';
import { Icon } from './Icons';

interface MonthCalendarProps {
  /** driver: 열린 날만 선택 가능(마감·지난 날·10명 정원 비활성) / admin: 10명 미만일 때만 열림↔마감 토글 */
  mode: 'driver' | 'admin';
  today: string;
  closedDates: Record<string, boolean>;
  /** 날짜별 유효 신청 인원 (승인 + 대기, 반려 제외) */
  leaveCounts?: Record<string, number>;
  /** 날짜별 관리자 설정 허용 인원 (없는 날짜는 제한 없음 · 0이면 마감과 동일) */
  leaveLimits?: Record<string, number>;
  /** 달력 하단 범례 숨김 */
  hideLegend?: boolean;
  year: number;
  month: number;
  selectedDate?: string;
  onSelectDate?: (dateKey: string) => void;
  onToggleClosed?: (dateKey: string) => void;
  onChangeMonth: (year: number, month: number) => void;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function MonthCalendar({
  mode,
  today,
  closedDates,
  leaveCounts,
  leaveLimits,
  hideLegend = false,
  year,
  month,
  selectedDate,
  onSelectDate,
  onToggleClosed,
  onChangeMonth,
}: MonthCalendarProps) {
  const { year: todayYear, month: todayMonth } = parseDateKey(today);
  const min = addMonths(todayYear, todayMonth, -2);
  const max = addMonths(todayYear, todayMonth, 12);
  const prevDisabled = year < min.year || (year === min.year && month <= min.month);
  const nextDisabled = year > max.year || (year === max.year && month >= max.month);

  const firstDow = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const cells: ReactNode[] = [];
  for (let i = 0; i < firstDow; i += 1) {
    cells.push(<div key={`blank-${i}`} className="cal-cell blank" aria-hidden="true" />);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const ds = `${year}-${pad2(month)}-${pad2(day)}`;
    const dow = (firstDow + day - 1) % 7;
    const isPast = ds < today;
    const isClosed = Boolean(closedDates[ds]);
    const count = leaveCounts?.[ds] ?? 0;
    const limit = typeof leaveLimits?.[ds] === 'number' ? leaveLimits[ds] : null;
    const hasLimit = limit !== null;
    const isFull = hasLimit && count >= (limit as number); // 허용 인원 도달 → 자동 마감
    const countText = hasLimit ? `${count}/${limit}` : `${count}명`;
    const holiday = getHoliday(ds);

    let cls = 'cal-cell';
    if (dow === 0) cls += ' sun';
    if (dow === 6) cls += ' sat';
    if (holiday) cls += ' holiday';
    if (mode === 'driver') cls += ' cal-cell-leave';

    let statusText = '';
    let disabled = false;
    let ariaState = '';

    if (isPast) {
      cls += ' disabled';
      statusText = '지난날';
      disabled = true;
      ariaState = '지난날';
    } else if (mode === 'driver') {
      if (isClosed) {
        cls += ' closed-driver';
        statusText = '마감';
        disabled = true;
        ariaState = `수동 마감 ${countText}`;
      } else if (isFull) {
        cls += ' closed-driver auto-closed';
        statusText = `${countText} 마감`;
        disabled = true;
        ariaState = `자동 마감 ${countText}`;
      } else if (selectedDate === ds) {
        cls += ' selected';
        statusText = '선택됨';
        ariaState = `${countText} 선택됨`;
      } else {
        cls += ' open';
        statusText = '가능';
        ariaState = `${countText} 신청 가능`;
      }
    } else if (isFull) {
      cls += ' admin-closed auto-closed';
      statusText = '정원 마감';
      ariaState = `정원 마감 ${countText} · 허용 인원을 늘려야 열림`;
    } else if (isClosed) {
      cls += ' admin-closed';
      statusText = '수동 마감';
      ariaState = `수동 마감 ${countText} · 누르면 열림`;
    } else {
      cls += ' admin-open';
      statusText = '열림';
      ariaState = `열림 ${countText} · 누르면 마감`;
    }

    cells.push(
      <button
        key={ds}
        type="button"
        className={cls}
        disabled={disabled}
        aria-disabled={disabled || undefined}
        aria-label={`${month}월 ${day}일 ${holiday ? `${holiday.name} 공휴일 ` : ''}${ariaState}`}
        onClick={() => {
          if (disabled) return;
          if (mode === 'driver' || onSelectDate) onSelectDate?.(ds);
          else onToggleClosed?.(ds);
        }}
      >
        <span className="c-num">{day}</span>
        {holiday && (
          <span className="c-holiday" title={`${holiday.name} (공휴일 · 절수당 참고)`}>
            {holiday.short}
          </span>
        )}
        {!isPast && <span className="c-count">{countText}</span>}
        <span className="c-status">{statusText}</span>
      </button>,
    );
  }

  const shift = (delta: number) => {
    const next = addMonths(year, month, delta);
    onChangeMonth(next.year, next.month);
  };

  return (
    <div className="calendar">
      <div className="cal-head">
        <button
          type="button"
          className="cal-nav-btn"
          aria-label="이전 달"
          disabled={prevDisabled}
          onClick={() => shift(-1)}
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
          onClick={() => shift(1)}
        >
          <Icon name="chevron-right" size={18} />
        </button>
      </div>

      <div className="cal-weekdays">
        {WEEKDAYS.map((label, index) => (
          <div
            key={label}
            className={index === 0 ? 'sun' : index === 6 ? 'sat' : undefined}
          >
            {label}
          </div>
        ))}
      </div>

      <div className="cal-grid">{cells}</div>

      {!hideLegend && (
        <div className="cal-legend">
          {mode === 'driver' ? (
            <>
              <span>
                <i className="legend-dot" style={{ background: 'var(--green)' }} />
                신청 가능
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--red)' }} />
                마감(클릭 불가)
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--bus-red)' }} />
                선택한 날짜
              </span>
            </>
          ) : (
            <>
              <span>
                <i className="legend-dot" style={{ background: 'var(--green)' }} />
                열림(누르면 마감)
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--red)' }} />
                마감(누르면 열림)
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--amber)' }} />
                정원 마감
              </span>
            </>
          )}
          <span>
            <i className="legend-dot holiday-dot" />
            공휴일(빨간 날 · 절수당 참고)
          </span>
        </div>
      )}
    </div>
  );
}
