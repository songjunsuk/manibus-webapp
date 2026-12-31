import { useState } from 'react';

/**
 * 목록이 끝없이 쌓이지 않도록 최근 순 앞 N건만 먼저 보여 주고
 * '더보기 (N건 더)' / '접기' 버튼으로 펼치고 접는 공용 도우미.
 * (날짜 칩은 어제·오늘·내일·모레 4칸 + 달력 선택으로, 기록 목록은 이 방식으로 정리)
 */
export const LIST_PREVIEW_COUNT = 5;

export function useShowMore(total: number, initial: number = LIST_PREVIEW_COUNT) {
  const [open, setOpen] = useState(false);
  const shown = open ? total : Math.min(total, initial);
  const hidden = Math.max(0, total - shown);
  return {
    open,
    shown,
    hidden,
    hasMore: total > initial,
    toggle: () => setOpen((value) => !value),
    reset: () => setOpen(false),
  };
}

export function ShowMoreButton({
  open,
  hidden,
  hasMore,
  onToggle,
}: {
  open: boolean;
  hidden: number;
  hasMore: boolean;
  onToggle: () => void;
}) {
  if (!hasMore) return null;
  return (
    <button type="button" className="link-btn show-more-btn" onClick={onToggle}>
      {open ? '접기' : `더보기 (${hidden}건 더)`}
    </button>
  );
}
