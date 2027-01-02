import { useState } from 'react';
import { DispatchBoard } from '../../components/DispatchBoard';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, shortLabel, toDateKey } from '../../lib/date';
import { estimateDayNote, findMyDayForDate, summarizeMyDay } from '../../lib/dayLookup';
import { readStoredOffAnchor, resolveOffAnchor } from '../../lib/offCycle';
import { buildSpareDriverChecker } from '../../lib/rosterView';
import { ROUTE_NAMES } from '../../types';

const DATE_KEY = 'manibus.allDispatch.date';

/**
 * 기사 · 전체 배차 탭
 * - 맨 위: 날짜로 내 배차 조회(본인 기록만) — 원래 `배차` 탭 첫 칸에 있던 것을 이 탭 맨 위로 옮겼다.
 * - 그 아래: 전 노선 전 기사 배차표(날짜 4칸 + 노선 칸 + 노선별 오전|오후 1장 카드)
 * - 기사 홈(`배차`) 하단에 있던 '노선별 배차표'를 이 탭으로 분리했습니다.
 */
export function AllDispatchPage() {
  const { profile, snapshot } = useApp();
  const [now] = useState(() => new Date());
  // 날짜로 내 배차 조회 (YYYY-MM-DD · 비우면 조회 박스 없음)
  const [lookupDate, setLookupDate] = useState('');
  const [manualDate, setManualDate] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DATE_KEY) || '';
    } catch {
      return '';
    }
  });
  const myRoute: string =
    profile?.route && (ROUTE_NAMES as string[]).includes(profile.route)
      ? profile.route
      : '9500번';
  const [routeFilter, setRouteFilter] = useState<string>(myRoute);

  if (!profile || !snapshot) {
    return <p className="empty-msg">배차 정보를 불러오는 중…</p>;
  }

  const myDates = snapshot.dispatch.myDates ?? [];
  const today = toDateKey(now);
  // 날짜 선택 칸: 기기 로컬 날짜 기준 정확히 4개(어제 · 오늘 · 내일 · 모레)
  const dayChips = [
    { delta: -1, rel: '어제' },
    { delta: 0, rel: '오늘' },
    { delta: 1, rel: '내일' },
    { delta: 2, rel: '모레' },
  ].map(({ delta, rel }) => {
    const key = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta));
    const day = myDates.find((d) => d.key === key);
    return { key, label: shortLabel(key), dow: dateKeyToDow(key), rel, type: day?.type ?? '' };
  });
  const curKey = dayChips.some((c) => c.key === manualDate) ? manualDate : today;
  const dayBoard = snapshot.dispatch.dates?.find((d) => d.key === curKey);
  // 노선 순서는 공용 순서 그대로: 1000 → 1400 → 1500 → 9500 (2027-01-02 sw v47)
  const routeOrder =
    snapshot.dispatch.routeOrder && snapshot.dispatch.routeOrder.length > 0
      ? snapshot.dispatch.routeOrder
      : [...ROUTE_NAMES];
  // SP(예비) 기사 이름 칸 연초록 강조 — 유효 편성(고정 114명 + driver_roster_overrides) 기준 (sw v49)
  const isSpareName = buildSpareDriverChecker(snapshot.rosterOverrides);

  const selectDate = (key: string) => {
    setManualDate(key);
    // 날짜 칩을 누르면 날짜 조회 박스는 접는다
    setLookupDate('');
    try {
      sessionStorage.setItem(DATE_KEY, key);
    } catch {
      // 무시
    }
  };

  // 날짜로 내 배차 조회 — 본인 기록만 한 장의 요약 박스로
  const lookupDay = lookupDate
    ? findMyDayForDate(snapshot.dispatch, profile.name, lookupDate, profile.name)
    : null;
  const lookupSummary = lookupDay ? summarizeMyDay(lookupDay) : null;
  const lookupEstimate = lookupDate && !lookupDay
    ? estimateDayNote({
        dateKey: lookupDate,
        anchor: resolveOffAnchor(
          profile.name,
          snapshot.dispatch.dates,
          readStoredOffAnchor(profile.name),
        ).anchor,
        myLeaves: snapshot.leaves.filter(
          (item) => item.driver_id === profile.id || item.driver_name === profile.name,
        ),
        dates: snapshot.dispatch.dates,
      })
    : '';

  return (
    <>
      <div className="day-lookup-row">
        <label className="day-lookup-label" htmlFor="driver-day-lookup">
          날짜로 내 배차 조회
        </label>
        <input
          id="driver-day-lookup"
          className="field day-lookup-input"
          type="date"
          aria-label="날짜로 내 배차 조회"
          value={lookupDate}
          onChange={(event) => setLookupDate(event.target.value)}
        />
        {lookupDate && (
          <button type="button" className="btn btn-fill btn-sm" onClick={() => setLookupDate('')}>
            지우기
          </button>
        )}
      </div>

      {lookupDate && (
        <section className="card day-lookup-result" aria-live="polite">
          {lookupSummary ? (
            <>
              <div className={`day-lookup-main${lookupSummary.isOff ? ' off' : ''}`}>
                {lookupSummary.line}
              </div>
              {lookupSummary.detail && (
                <div className="day-lookup-detail">{lookupSummary.detail}</div>
              )}
            </>
          ) : (
            <>
              <div className="day-lookup-empty">해당 날짜 배차표가 없어요.</div>
              {lookupEstimate && <div className="day-lookup-estimate">{lookupEstimate}</div>}
            </>
          )}
        </section>
      )}

    <section className="card card-dispatch">
      <div className="section-head">
        <h2>전체 노선 배차표</h2>
        <span className="count">{snapshot.dispatch.updatedAt} 기준</span>
      </div>

      <div className="date-strip">
        {dayChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className={`date-chip${chip.key === curKey ? ' active' : ''}`}
            aria-label={`${chip.label} (${chip.dow}) ${chip.rel}${chip.type ? ` ${chip.type}` : ''}`}
            onClick={() => selectDate(chip.key)}
          >
            <span className="d-day">{chip.dow}</span>
            <span className="d-num">{chip.label}</span>
            <span className="d-tag">{chip.type ? `${chip.rel} · ${chip.type}` : chip.rel}</span>
          </button>
        ))}
      </div>

      <div className="chip-row" role="tablist" aria-label="노선 선택">
        {routeOrder.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={routeFilter === name}
            className={`chip${routeFilter === name ? ' active' : ''}`}
            onClick={() => setRouteFilter(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {!dayBoard ? (
        <p className="empty-msg">등록된 배차표가 아직 없어요. 배차표가 올라오면 날짜별로 여기에 표시됩니다.</p>
      ) : (
        <DispatchBoard
          day={dayBoard}
          routeOrder={routeOrder}
          routeFilter={routeFilter}
          query=""
          highlightName={profile.name}
          isSpareName={isSpareName}
        />
      )}
    </section>
    </>
  );
}
