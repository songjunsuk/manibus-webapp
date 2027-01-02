import { useState } from 'react';
import { Icon } from './Icons';
import type {
  OrderSwapMode,
  SwapCandidate,
} from '../lib/personalOrderSwap';

/**
 * 기사모드 '내 화면·내 알람만 임시 순번 변경' 시트 (2027-01-02 · sw v41)
 * - 상대 기사 선택 + 방식 토글(순번·시간만 / 차량까지 같이)
 * - 적용·되돌리기는 부모(DispatchPage)가 처리한다. DB 쓰기 없음(localStorage 전용).
 */
export function OrderSwapSheet({
  dateLabel,
  candidates,
  currentPartnerName,
  currentMode,
  onApply,
  onClear,
  onClose,
}: {
  /** 예: '1/3' */
  dateLabel: string;
  candidates: SwapCandidate[];
  currentPartnerName?: string;
  currentMode?: OrderSwapMode;
  onApply: (partner: SwapCandidate, mode: OrderSwapMode) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<OrderSwapMode>(currentMode ?? 'time_only');
  const [selectedName, setSelectedName] = useState<string>(() =>
    currentPartnerName && candidates.some((c) => c.name === currentPartnerName)
      ? currentPartnerName
      : '',
  );
  const selected = candidates.find((c) => c.name === selectedName) ?? null;
  const shifts: Array<'오전' | '오후'> = ['오전', '오후'];

  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-label={`순번 임시 변경 ${dateLabel}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet swap-sheet">
        <div className="sheet-head">
          <h3>순번 임시 변경 ({dateLabel})</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>

        <div className="swap-mode-row" role="group" aria-label="변경 방식">
          <button
            type="button"
            className={`swap-mode-btn${mode === 'time_only' ? ' on' : ''}`}
            aria-pressed={mode === 'time_only'}
            onClick={() => setMode('time_only')}
          >
            순번·시간만
          </button>
          <button
            type="button"
            className={`swap-mode-btn${mode === 'with_car' ? ' on' : ''}`}
            aria-pressed={mode === 'with_car'}
            onClick={() => setMode('with_car')}
          >
            차량까지 같이
          </button>
        </div>

        {candidates.length === 0 ? (
          <p className="empty-msg">같은 노선에 바꿀 기사님이 없어요.</p>
        ) : (
          <div className="swap-list" role="listbox" aria-label="같은 노선 기사 목록">
            {shifts.map((shift) => {
              const rows = candidates.filter((c) => c.shift === shift);
              if (rows.length === 0) return null;
              return (
                <div key={shift} className="swap-shift-group">
                  <div className="swap-shift-label">{shift}</div>
                  {rows.map((c) => {
                    const on = c.name === selectedName;
                    return (
                      <button
                        key={`${c.shift}-${c.order}-${c.name}`}
                        type="button"
                        role="option"
                        aria-selected={on}
                        className={`swap-row${on ? ' on' : ''}`}
                        onClick={() => setSelectedName(c.name)}
                      >
                        <span className="swap-row-order">{c.order}</span>
                        <span className="swap-row-main">
                          <span className="swap-row-name">{c.name}</span>
                          <span className="swap-row-time">{c.timeRange || '시간 미기재'}</span>
                        </span>
                        <span className="swap-row-car">{c.car}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        <p className="swap-note">
          내 화면과 출발 전 알람(앱 꺼져 있을 때 푸시 포함)만 바뀌어요.
        </p>

        <div className="swap-actions">
          <button type="button" className="btn btn-fill swap-action-btn" onClick={onClose}>
            취소
          </button>
          {currentPartnerName && (
            <button type="button" className="btn btn-red swap-action-btn" onClick={onClear}>
              원래대로
            </button>
          )}
          <button
            type="button"
            className="btn btn-brand swap-action-btn"
            disabled={!selected}
            onClick={() => {
              if (selected) onApply(selected, mode);
            }}
          >
            적용
          </button>
        </div>
      </div>
    </div>
  );
}
