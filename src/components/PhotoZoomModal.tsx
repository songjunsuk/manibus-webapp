import { Icon } from './Icons';

export interface ZoomPhoto {
  src: string;
  title: string;
}

/** 사진 크게 보기 모달 (정비 요청 첨부 사진 등 · 닫기 버튼·바깥 탭으로 닫기) */
export function PhotoZoomModal({
  photo,
  onClose,
}: {
  photo: ZoomPhoto | null;
  onClose: () => void;
}) {
  if (!photo) return null;
  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-label="사진 크게 보기"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet amended-sheet">
        <div className="sheet-head">
          <h3>{photo.title}</h3>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="amended-zoom-list">
          <img src={photo.src} alt={photo.title} className="amended-zoom-img" />
        </div>
        <button type="button" className="btn btn-fill btn-block" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
