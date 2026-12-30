import type { ReactNode } from 'react';
import { addMonths, pad2, parseDateKey } from '../lib/date';
import { Icon } from './Icons';

interface MonthCalendarProps {
  /** driver: 열린 날만 선택 가능(마감·지난 날 비활성) / admin: 누르면 즉시 열림↔마감 토글 */
  mode: 'driver' | 'admin';
  today: string;
  closedDates: Record<string, boolean>;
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

    let cls = 'cal-cell';
    if (dow === 0) cls += ' sun';
    if (dow === 6) cls += ' sat';
    let statusText = '';
    let disabled = false;

    if (isPast) {
      cls += ' disabled';
      statusText = '지난날';
      disabled = true;
    } else if (mode === 'driver') {
      if (isClosed) {
        cls += ' closed-driver';
        statusText = '마감';
        disabled = true;
      } else if (selectedDate === ds) {
        cls += ' selected';
        statusText = '선택됨';
      } else {
        cls += ' open';
        statusText = '가능';
      }
    } else if (isClosed) {
      cls += ' admin-closed';
      statusText = '마감';
    } else {
      cls += ' admin-open';
      statusText = '열림';
    }

    cells.push(
      <button
        key={ds}
        type="button"
        className={cls}
        disabled={disabled}
        aria-disabled={disabled || undefined}
        aria-label={`${month}월 ${day}일 ${statusText}`}
        onClick={() => {
          if (disabled) return;
          if (mode === 'driver') onSelectDate?.(ds);
          else onToggleClosed?.(ds);
        }}
      >
        <span className="c-num">{day}</span>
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
          </>
        )}
      </div>
    </div>
  );
}
