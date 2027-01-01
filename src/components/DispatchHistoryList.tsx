import { formatHistoryRow, type DispatchHistoryRow } from '../lib/dispatchSearch';
import { ShowMoreButton, useShowMore } from './ShowMore';

/**
 * 관리자 기간 검색 결과 — 한 줄에 한 건씩, 최신순.
 * 결과가 많으면 앞 10건만 보여 주고 '더보기/접기'.
 * `showDate={false}` 는 날짜 머리글이 따로 있는 날짜별 묶음에서 쓴다.
 */
export function DispatchHistoryList({
  rows,
  showDate = true,
}: {
  rows: DispatchHistoryRow[];
  showDate?: boolean;
}) {
  const show = useShowMore(rows.length, 10);
  if (rows.length === 0) {
    return <p className="empty-msg">검색 결과가 없어요.</p>;
  }
  return (
    <div className="history-list">
      {rows.slice(0, show.shown).map((row) => (
        <div
          className={`history-row${row.shift === '휴무' ? ' off' : ''}`}
          key={`${row.dateKey}|${row.driver}|${row.route}|${row.shift}|${row.order}`}
        >
          {formatHistoryRow(row, { showDate })}
        </div>
      ))}
      <ShowMoreButton
        open={show.open}
        hidden={show.hidden}
        hasMore={show.hasMore}
        onToggle={show.toggle}
      />
    </div>
  );
}
