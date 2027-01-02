import { useState } from 'react';
import { MonthCalendar } from '../../components/MonthCalendar';
import { ShowMoreButton, useShowMore } from '../../components/ShowMore';
import { StatusTag } from '../../components/StatusTag';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, parseDateKey, shortLabel, todayKey } from '../../lib/date';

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
  // 승인된 건을 '반려로 변경'할 때 한 번 더 확인 (잘못 누름 방지)
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [togglingDate, setTogglingDate] = useState<string | null>(null);
  // 날짜 마감 관리: 선택한 날짜의 허용 인원(빈 값 = 제한 없음)
  const [selectedDate, setSelectedDate] = useState(today);
  const [limitInput, setLimitInput] = useState<string>(() => {
    const value = snapshot?.leaveLimits[today];
    return typeof value === 'number' ? String(value) : '';
  });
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
      setConfirmRejectId(null);
    }
  };

  const pickAdminDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const value = snapshot.leaveLimits[dateKey];
    setLimitInput(typeof value === 'number' ? String(value) : '');
  };

  const toggleClosed = async (dateKey: string) => {
    const isClosed = Boolean(snapshot.closedDates[dateKey]);
    const count = leaveCounts[dateKey] ?? 0;
    const limit = snapshot.leaveLimits[dateKey];
    if (!isClosed && typeof limit === 'number' && count >= limit) {
      notify(
        `${shortLabel(dateKey)}는 허용 인원(${limit}명)에 도달해 열어도 자동 마감돼요. 허용 인원을 늘려 주세요.`,
      );
      return;
    }
    setTogglingDate(dateKey);
    try {
      await store.setClosedDate(dateKey, !isClosed, profile.id);
      await refresh();
      notify(`${shortLabel(dateKey)} 휴무 신청을 ${isClosed ? '열었어요' : '마감했어요'}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '변경에 실패했어요.');
    } finally {
      setTogglingDate(null);
    }
  };

  const saveLimit = async (dateKey: string) => {
    const raw = limitInput.trim();
    let value: number | null = null;
    if (raw !== '') {
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 999) {
        notify('허용 인원은 0 이상의 숫자로 입력해 주세요.');
        return;
      }
      value = parsed;
    }
    setTogglingDate(dateKey);
    try {
      await store.setLeaveLimit(dateKey, value, profile.id);
      await refresh();
      notify(
        value === null
          ? `${shortLabel(dateKey)} 인원 제한을 없앴어요.`
          : value === 0
            ? `${shortLabel(dateKey)}는 0명 — 신청을 받지 않아요.`
            : `${shortLabel(dateKey)} 허용 인원을 ${value}명으로 저장했어요.`,
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : '허용 인원 저장에 실패했어요.');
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
                {item.status === '승인' && (
                  <div className="action-pair">
                    {confirmRejectId === item.id ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-fill btn-sm"
                          disabled={busyId === item.id}
                          onClick={() => setConfirmRejectId(null)}
                        >
                          돌아가기
                        </button>
                        <button
                          type="button"
                          className="btn btn-red btn-sm"
                          disabled={busyId === item.id}
                          onClick={() => void decide(item.id, '반려', item.driver_name)}
                        >
                          반려 확인
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-red btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => setConfirmRejectId(item.id)}
                      >
                        반려로 변경
                      </button>
                    )}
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
          </div>
          <MonthCalendar
            mode="admin"
            today={today}
            closedDates={snapshot.closedDates}
            leaveCounts={leaveCounts}
            leaveLimits={snapshot.leaveLimits}
            hideLegend
            year={calYear}
            month={calMonth}
            selectedDate={selectedDate}
            onSelectDate={pickAdminDate}
            onChangeMonth={(year, month) => {
              setCalYear(year);
              setCalMonth(month);
            }}
          />
          <div className="date-limit-row">
            <div className="date-limit-head">
              <strong>
                {shortLabel(selectedDate)} ({dateKeyToDow(selectedDate)})
              </strong>
              <span className="count">신청 {leaveCounts[selectedDate] ?? 0}명</span>
            </div>
            <div className="date-limit-controls">
              <button
                type="button"
                className={`btn btn-sm ${snapshot.closedDates[selectedDate] ? 'btn-fill' : 'btn-red'}`}
                disabled={togglingDate === selectedDate}
                onClick={() => {
                  if (togglingDate === selectedDate) return;
                  void toggleClosed(selectedDate);
                }}
              >
                {snapshot.closedDates[selectedDate] ? '마감 해제' : '마감'}
              </button>
              <label className="field-label" htmlFor="leave-limit-input">
                허용 인원 (비우면 제한 없음)
              </label>
              <input
                id="leave-limit-input"
                className="field date-limit-input"
                type="number"
                min={0}
                max={999}
                inputMode="numeric"
                aria-label="날짜별 허용 인원"
                value={limitInput}
                onChange={(event) => setLimitInput(event.target.value)}
              />
              <button
                type="button"
                className="btn btn-brand btn-sm"
                disabled={togglingDate === selectedDate}
                onClick={() => void saveLimit(selectedDate)}
              >
                저장
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
