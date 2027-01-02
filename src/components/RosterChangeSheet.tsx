import { useState } from 'react';
import { Icon } from './Icons';
import type { RosterChangeItem } from '../lib/rosterDiff';

/**
 * 배차표 저장 직후 · '변동 감지' 실행 시 뜨는 도미노 변동 확인 시트 (2027-01-02 · sw v44)
 * - 한 줄 배너: `변경 N건 감지됨 · 편성표에 반영할까요?`
 * - 항목별 체크/해제 후 `선택 항목 반영` → DB 편성 오버라이드에 한 번에 저장(재배포 없이 전 기사 캘린더 반영)
 * - 별도의 승계 버튼은 두지 않는다 (실제로는 연쇄 도미노로 차·짝·조가 옮겨 다니므로)
 */
export function RosterChangeSheet({
  items,
  dateLabel,
  busy,
  onApply,
  onClose,
}: {
  items: RosterChangeItem[];
  /** 예: '1/4' */
  dateLabel: string;
  busy: boolean;
  onApply: (selected: RosterChangeItem[]) => void;
  onClose: () => void;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    items.forEach((item) => {
      initial[item.id] = item.defaultChecked;
    });
    return initial;
  });
  const selected = items.filter((item) => checked[item.id]);

  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-label="편성표 변동 반영"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet domino-sheet">
        <div className="sheet-head">
          <h3>
            변경 {items.length}건 감지됨 · 편성표에 반영할까요?
          </h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <p className="domino-date">{dateLabel} 배차표와 현재 편성을 비교했어요.</p>
        <div className="domino-list">
          {items.map((item) => {
            const on = Boolean(checked[item.id]);
            return (
              <label key={item.id} className={`domino-row${on ? ' on' : ''}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setChecked((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                />
                <span className="domino-row-main">
                  <span className="domino-row-title">
                    <b className="domino-tag">{item.label}</b> {item.driverName}
                  </span>
                  <span className="domino-row-summary">{item.summary}</span>
                  <span className="domino-row-detail">{item.detail}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="swap-actions">
          <button type="button" className="btn btn-fill swap-action-btn" disabled={busy} onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="btn btn-brand swap-action-btn"
            disabled={busy || selected.length === 0}
            onClick={() => onApply(selected)}
          >
            선택 항목 반영 ({selected.length})
          </button>
        </div>
      </div>
    </div>
  );
}
