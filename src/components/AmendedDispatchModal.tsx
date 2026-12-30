import type { AmendedDispatch } from '../types';
import { shortLabel } from '../lib/date';
import { Icon } from './Icons';

/** 수정 배차표 크게 보기 모달 (닫기 버튼·바깥 탭으로 닫기) */
export function AmendedDispatchModal({
  sheet,
  onClose,
}: {
  sheet: AmendedDispatch | null;
  onClose: () => void;
}) {
  if (!sheet) return null;
  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-label="수정 배차표 크게 보기"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet amended-sheet">
        <div className="sheet-head">
          <h3>수정 배차표 · {shortLabel(sheet.date)}</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        {sheet.memo && <p className="amended-modal-memo">{sheet.memo}</p>}
        <div className="amended-zoom-list">
          {sheet.images.map((src, index) => (
            <img
              key={`${sheet.id}-${index}`}
              src={src}
              alt={`${shortLabel(sheet.date)} 수정 배차표 ${index + 1}`}
              className="amended-zoom-img"
            />
          ))}
        </div>
        <button type="button" className="btn btn-fill btn-block amended-close-btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
