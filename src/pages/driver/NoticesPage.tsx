import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { ddayLabel, todayKey } from '../../lib/date';
import { noticeContent, noticeMeta } from '../../lib/notice';

export function NoticesPage() {
  const { snapshot, checks, toggleCheck } = useApp();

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
          snapshot.deadlines.map((dl) => {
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
      </section>

      <section className="card">
        <div className="section-head">
          <h2>배차 공지</h2>
          <span className="count">{snapshot.notices.length}건</span>
        </div>
        {snapshot.notices.length === 0 ? (
          <p className="empty-msg">등록된 공지가 없어요.</p>
        ) : (
          snapshot.notices.map((notice) => (
            <div className="list-row" key={notice.id}>
              <div className="row-main">
                <div className="row-title notice-content">{noticeContent(notice)}</div>
                <div className="row-sub">{noticeMeta(notice)}</div>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
