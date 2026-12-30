import { useState } from 'react';
import { MonthCalendar } from '../../components/MonthCalendar';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { parseDateKey, todayKey } from '../../lib/date';

const SUB_KEY = 'manibus.admin.approvalsub';

export function ApprovalsPage() {
  const { profile, snapshot, store, refresh, notify } = useApp();
  const [sub, setSub] = useState<'list' | 'calendar'>(() => {
    try {
      return sessionStorage.getItem(SUB_KEY) === 'calendar' ? 'calendar' : 'list';
    } catch {
      return 'list';
    }
  });

  const today = todayKey();
  const { year: todayYear, month: todayMonth } = parseDateKey(today);
  const [calYear, setCalYear] = useState(todayYear);
  const [calMonth, setCalMonth] = useState(todayMonth);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingDate, setTogglingDate] = useState<string | null>(null);

  if (!profile || !snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  const changeSub = (next: 'list' | 'calendar') => {
    setSub(next);
    try {
      sessionStorage.setItem(SUB_KEY, next);
    } catch {
      // 무시
    }
  };

  const pendingCount = snapshot.leaves.filter((item) => item.status === '대기').length;

  const decide = async (id: string, status: '승인' | '반려', driverName: string) => {
    setBusyId(id);
    try {
      await store.updateLeaveStatus(id, status);
      await refresh();
      notify(`${driverName}님 신청을 ${status === '승인' ? '승인' : '반려'}했어요.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '처리에 실패했어요.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleClosed = async (dateKey: string) => {
    const isClosed = Boolean(snapshot.closedDates[dateKey]);
    setTogglingDate(dateKey);
    try {
      await store.setClosedDate(dateKey, !isClosed, profile.id);
      await refresh();
      notify(`${dateKey} 휴무 신청을 ${isClosed ? '열었어요' : '마감했어요'}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '변경에 실패했어요.');
    } finally {
      setTogglingDate(null);
    }
  };

  return (
    <>
      <div className="chip-row">
        <button
          type="button"
          className={`chip${sub === 'list' ? ' active' : ''}`}
          onClick={() => changeSub('list')}
        >
          승인 목록{pendingCount > 0 ? ` (${pendingCount})` : ''}
        </button>
        <button
          type="button"
          className={`chip${sub === 'calendar' ? ' active' : ''}`}
          onClick={() => changeSub('calendar')}
        >
          날짜 마감 관리
        </button>
      </div>

      {sub === 'list' ? (
        <>
          <section className="card">
            <div className="section-head">
              <h2>연차·휴무 승인 관리</h2>
              <span className={`tag ${pendingCount ? 'tag-amber' : 'tag-green'}`}>
                {pendingCount ? `대기 ${pendingCount}건` : '모두 처리됨'}
              </span>
            </div>
            <p className="caption" style={{ margin: 0 }}>
              승인·반려 결과는 기사님 화면의 신청 내역에 바로 반영됩니다.
            </p>
          </section>

          {snapshot.leaves.length === 0 ? (
            <section className="card">
              <p className="empty-msg">신청 내역이 없어요.</p>
            </section>
          ) : (
            snapshot.leaves.map((item) => (
              <section className="card" key={item.id}>
                <div className="list-row" style={{ paddingTop: 0 }}>
                  <div className="row-main">
                    <div className="row-title">
                      {item.driver_name} · {item.route}
                    </div>
                    <div className="row-sub">
                      {item.date} · {item.kind} · {item.reason}
                    </div>
                  </div>
                  <div className="row-right">
                    <StatusTag status={item.status} />
                  </div>
                </div>
                {item.status === '대기' && (
                  <div className="action-pair">
                    <button
                      type="button"
                      className="btn btn-red btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => void decide(item.id, '반려', item.driver_name)}
                    >
                      반려
                    </button>
                    <button
                      type="button"
                      className="btn btn-green btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => void decide(item.id, '승인', item.driver_name)}
                    >
                      승인
                    </button>
                  </div>
                )}
              </section>
            ))
          )}
        </>
      ) : (
        <section className="card">
          <div className="section-head">
            <h2>휴무·연차 날짜 열기 / 마감</h2>
            <span className="count">누르면 즉시 변경</span>
          </div>
          <MonthCalendar
            mode="admin"
            today={today}
            closedDates={snapshot.closedDates}
            year={calYear}
            month={calMonth}
            onToggleClosed={(ds) => {
              if (togglingDate === ds) return;
              void toggleClosed(ds);
            }}
            onChangeMonth={(year, month) => {
              setCalYear(year);
              setCalMonth(month);
            }}
          />
          <p className="caption">
            여기서 마감으로 바꾼 날짜는 기사님 달력에서 빨간 취소선 + ‘마감’ 배지로 표시되며 클릭
            자체가 막힙니다. 다시 누르면 열립니다.
          </p>
        </section>
      )}
    </>
  );
}
