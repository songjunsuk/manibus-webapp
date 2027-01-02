import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, hhmmToMinutes, pad2, shortLabel, todayKey } from '../../lib/date';
import {
  complaintDiffText,
  lookupComplaintCandidates,
  searchComplaintStops,
  type ComplaintRouteFilter,
  type ComplaintStopOption,
} from '../../lib/complaintLookup';
import { ROUTE_DISPLAY_ORDER } from '../../types';

/**
 * 관리자 · 배차 탭 '민원 조회' (무정차 민원) — sw v56
 * - 배차표에 등록된 날짜 · 노선(전체/1000/1400/1500/9500) · 정류장 검색(부분 일치, 방향별) · 민원 시각(HH:MM)을 고르면
 *   그 정류장을 그 시각 무렵 지날 예정인 회차를 가까운 순으로 보여 준다.
 * - 실제 snapshot.dispatch.dates · ROUTES · snapshot.maintenance(그 날짜 대차)만 사용한다.
 */
const ROUTE_FILTERS: ComplaintRouteFilter[] = [
  '전체',
  ...(ROUTE_DISPLAY_ORDER.map((rn) => rn.replace('번', '')) as ComplaintRouteFilter[]),
];

function nowHHMM(): string {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

function stopOptionKey(option: ComplaintStopOption): string {
  return `${option.routeNumber}|${option.direction}|${option.stopIndex}|${option.stopId}`;
}

export function ComplaintLookupCard() {
  const { snapshot } = useApp();
  const dates = snapshot?.dispatch.dates ?? [];
  const todayStr = todayKey();
  const [dateKey, setDateKey] = useState<string>(() =>
    dates.some((d) => d.key === todayStr) ? todayStr : dates[0]?.key ?? todayStr,
  );
  const [routeFilter, setRouteFilter] = useState<ComplaintRouteFilter>('전체');
  const [stopQuery, setStopQuery] = useState('');
  const [selectedStop, setSelectedStop] = useState<ComplaintStopOption | null>(null);
  const [time, setTime] = useState<string>(() => nowHHMM());

  // 배차표 날짜가 나중에 들어오거나 고른 날짜가 사라지면 오늘(없으면 첫 유효일)로 맞춘다.
  useEffect(() => {
    if (dates.length === 0) return;
    if (dates.some((d) => d.key === dateKey)) return;
    setDateKey(dates.some((d) => d.key === todayStr) ? todayStr : dates[0].key);
  }, [dates, dateKey, todayStr]);

  const matches = useMemo(
    () => searchComplaintStops(routeFilter, stopQuery),
    [routeFilter, stopQuery],
  );

  const changeRouteFilter = (next: ComplaintRouteFilter) => {
    setRouteFilter(next);
    if (selectedStop && next !== '전체' && selectedStop.routeNumber !== next) {
      setSelectedStop(null);
    }
  };

  const day = dates.find((d) => d.key === dateKey);
  const lookup = useMemo(() => {
    if (!selectedStop || !snapshot || !day || !time) return null;
    return lookupComplaintCandidates({
      day,
      route: selectedStop.route,
      direction: selectedStop.direction,
      stopIndex: selectedStop.stopIndex,
      targetMinutes: hhmmToMinutes(time),
      maintenance: snapshot.maintenance,
      dateKey,
    });
  }, [selectedStop, snapshot, day, time, dateKey]);

  if (!snapshot) {
    return <p className="empty-msg">불러오는 중…</p>;
  }

  return (
    <section className="card card-complaint">
      <div className="section-head">
        <h2>민원 조회</h2>
        <span className="count">무정차 민원 · 정류장과 시각으로 유력 차량 찾기</span>
      </div>

      {dates.length === 0 ? (
        <p className="empty-msg">등록된 배차표가 없어요.</p>
      ) : (
        <>
          <div className="form-row">
            <label className="field-label" htmlFor="complaint-date">
              날짜
            </label>
            <select
              id="complaint-date"
              className="field"
              value={dateKey}
              onChange={(event) => setDateKey(event.target.value)}
            >
              {dates.map((d) => (
                <option key={d.key} value={d.key}>
                  {shortLabel(d.key)}({dateKeyToDow(d.key)})
                </option>
              ))}
            </select>
          </div>

          <div className="form-row">
            <span className="field-label">노선</span>
            <div className="chip-row complaint-route-row" role="group" aria-label="노선 선택">
              {ROUTE_FILTERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`chip${routeFilter === option ? ' active' : ''}`}
                  aria-pressed={routeFilter === option}
                  onClick={() => changeRouteFilter(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="form-row">
            <label className="field-label" htmlFor="complaint-stop-query">
              정류장 검색
            </label>
            <input
              id="complaint-stop-query"
              className="field"
              type="search"
              autoComplete="off"
              value={stopQuery}
              onChange={(event) => setStopQuery(event.target.value)}
            />
            {stopQuery.trim() !== '' &&
              (matches.length > 0 ? (
                <div className="complaint-stop-list" role="listbox" aria-label="검색된 정류장">
                  {matches.map((option) => {
                    const selected =
                      selectedStop !== null && stopOptionKey(selectedStop) === stopOptionKey(option);
                    return (
                      <button
                        key={stopOptionKey(option)}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`complaint-stop-option${selected ? ' selected' : ''}`}
                        onClick={() => setSelectedStop(option)}
                      >
                        <span className="complaint-stop-route">{option.routeNumber}번</span>
                        <span
                          className={`tag ${option.direction === 'up' ? 'tag-blue' : 'tag-amber'}`}
                        >
                          {option.directionLabel}
                        </span>
                        <span className="complaint-stop-name">{option.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="empty-msg">검색된 정류장이 없어요.</p>
              ))}
            {selectedStop && (
              <div className="complaint-selected">
                <span className="complaint-selected-label">선택한 정류장</span>
                <strong>{selectedStop.label}</strong>
                <button type="button" className="link-btn" onClick={() => setSelectedStop(null)}>
                  다시 선택
                </button>
              </div>
            )}
          </div>

          <div className="form-row">
            <label className="field-label" htmlFor="complaint-time">
              민원 시각
            </label>
            <input
              id="complaint-time"
              className="field date-pick-input"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>

          {selectedStop && lookup && (
            <div className="complaint-results" aria-live="polite">
              {lookup.candidates.length === 0 ? (
                <p className="empty-msg">
                  {shortLabel(dateKey)} 배차표에는 {selectedStop.route} 운행 회차가 없어요.
                </p>
              ) : (
                <>
                  {lookup.mode === 'within60' && (
                    <p className="complaint-window-note">
                      ±30분 이내 후보가 없어 ±60분까지 보여 드려요.
                    </p>
                  )}
                  {lookup.mode === 'nearest' && (
                    <p className="complaint-window-note">
                      ±60분 이내 후보가 없어 가장 가까운 후보만 보여 드려요 (약{' '}
                      {lookup.windowMin}분 차이).
                    </p>
                  )}
                  {lookup.candidates.map((c, index) => (
                    <div
                      className={`complaint-result${index === 0 ? ' is-best' : ''}`}
                      key={`${c.route}|${c.direction}|${c.seq}|${c.tripLabel}|${c.car}`}
                    >
                      <div className="complaint-result-head">
                        <strong className="complaint-result-who">
                          {c.driver} 기사님 · {c.car}
                        </strong>
                        <span className={`tag ${index === 0 ? 'tag-red' : 'tag-neutral'}`}>
                          {complaintDiffText(c.diffMin)}
                        </span>
                      </div>
                      <div className="complaint-result-sub">
                        {c.route} {c.directionLabel} · {c.shift} {c.seq}번 · {c.tripLabel}
                      </div>
                      <div className="complaint-result-meta">
                        출발~종점 {c.departLabel}~{c.arriveLabel} · 예상 통과 {c.estLabel}
                      </div>
                      {c.swap && (
                        <div className="complaint-result-swap">
                          <span className="tag tag-amber">대차 적용</span>
                          <span>
                            {c.swap.appliedAs === 'replace'
                              ? `대차 ${c.swap.replaceCar} (원차 ${c.swap.origCar})`
                              : `원차 ${c.swap.origCar} → 대차 ${c.swap.replaceCar}`}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </>
      )}

      <p className="complaint-notice">
        배차 시간표 기준 추정치예요 (교통 상황에 따라 ±10~15분 오차 가능).
      </p>
    </section>
  );
}
