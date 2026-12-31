import { Icon } from '../../components/Icons';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { useApp } from '../../context/AppContext';
import { ddayLabel, todayKey } from '../../lib/date';
import { noticeContent, noticeMeta } from '../../lib/notice';

export function NoticesPage() {
  const { snapshot, checks, toggleCheck } = useApp();
  // 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const deadlineShow = useShowMore(snapshot?.deadlines.length ?? 0);
  const noticeShow = useShowMore(snapshot?.notices.length ?? 0);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  const today = todayKey();

  return (
    <>
      <section className="card">
        <div className="section-head">
          <h2>교육·행정 마감 일정</h2>
          <span className="count">체크하면 저장돼요</span>
        </div>
        {snapshot.deadlines.length === 0 ? (
          <p className="empty-msg">등록된 마감 일정이 없어요.</p>
        ) : (
          snapshot.deadlines.slice(0, deadlineShow.shown).map((dl) => {
          const done = Boolean(checks[dl.id]);
          const label = ddayLabel(dl.due, today);
          const urgent = label === 'D-DAY' || label === 'D-1';
          return (
            <button
              key={dl.id}
              type="button"
              className="check-btn"
              aria-pressed={done}
              onClick={() => toggleCheck(dl.id)}
            >
              <span className={`checkbox${done ? ' checked' : ''}`}>
                {done && <Icon name="check" size={14} />}
              </span>
              <span className="row-main">
                <span className={`row-title${done ? ' done-text' : ''}`}>{dl.title}</span>
                <span className="row-sub">
                  {dl.due} 마감 · {dl.desc}
                </span>
              </span>
              <span className={`tag ${done ? 'tag-green' : urgent ? 'tag-red' : 'tag-blue'}`}>
                {done ? '완료' : label}
              </span>
            </button>
          );
        })
        )}
        <ShowMoreButton
          open={deadlineShow.open}
          hidden={deadlineShow.hidden}
          hasMore={deadlineShow.hasMore}
          onToggle={deadlineShow.toggle}
        />
      </section>

      <section className="card">
        <div className="section-head">
          <h2>배차 공지</h2>
          <span className="count">{snapshot.notices.length}건</span>
        </div>
        {snapshot.notices.length === 0 ? (
          <p className="empty-msg">등록된 공지가 없어요.</p>
        ) : (
          snapshot.notices.slice(0, noticeShow.shown).map((notice) => (
            <div className="list-row" key={notice.id}>
              <div className="row-main">
                <div className="row-title notice-content">{noticeContent(notice)}</div>
                <div className="row-sub">{noticeMeta(notice)}</div>
              </div>
            </div>
          ))
        )}
        <ShowMoreButton
          open={noticeShow.open}
          hidden={noticeShow.hidden}
          hasMore={noticeShow.hasMore}
          onToggle={noticeShow.toggle}
        />
      </section>
    </>
  );
}
