import { useState } from 'react';
import { MonthCalendar } from '../../components/MonthCalendar';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { parseDateKey, todayKey } from '../../lib/date';
import { MAX_LEAVE_PER_DAY } from '../../types';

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
  // 승인 목록이 끝없이 쌓이지 않게 앞 5건 + 더보기/접기
  const leaveShow = useShowMore(snapshot?.leaves.length ?? 0);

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
  // 날짜별 유효 신청 인원 (승인 + 대기, 반려 제외) — 10명 도달 시 자동 마감
  const leaveCounts: Record<string, number> = {};
  snapshot.leaves.forEach((item) => {
    if (item.status === '반려') return;
    leaveCounts[item.date] = (leaveCounts[item.date] ?? 0) + 1;
  });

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
    const count = leaveCounts[dateKey] ?? 0;
    if (!isClosed && count >= MAX_LEAVE_PER_DAY) {
      notify(
        `${dateKey}는 ${count}/${MAX_LEAVE_PER_DAY}명으로 자동 마감 상태예요. 반려로 자리가 나기 전엔 열 수 없어요.`,
      );
      return;
    }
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
            snapshot.leaves.slice(0, leaveShow.shown).map((item) => (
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
          <ShowMoreButton
            open={leaveShow.open}
            hidden={leaveShow.hidden}
            hasMore={leaveShow.hasMore}
            onToggle={leaveShow.toggle}
          />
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
            leaveCounts={leaveCounts}
            maxPerDay={MAX_LEAVE_PER_DAY}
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
            날짜별 <strong>N/10명</strong>(승인 + 대기, 반려 제외)이 표시됩니다. 10명에 도달한 날짜는
            <strong> 자동 마감 (10명)</strong>으로 표시되며, 반려로 자리가 나기 전엔 수동으로 열 수
            없습니다. 10명 미만일 때만 누르면 수동 마감↔열림이 전환됩니다.
          </p>
        </section>
      )}
    </>
  );
}
