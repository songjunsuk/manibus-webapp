import { useState } from 'react';
import { DispatchBoard } from '../../components/DispatchBoard';
import { useApp } from '../../context/AppContext';
import { dateKeyToDow, shortLabel, toDateKey } from '../../lib/date';
import { ROUTE_NAMES } from '../../types';

const DATE_KEY = 'manibus.allDispatch.date';

/**
 * 기사 · 전체 배차 탭
 * - 전 노선 전 기사 배차표(날짜 4칸 + 노선 칸 + 노선별 오전|오후 1장 카드)
 * - 기사 홈(`배차`) 하단에 있던 '노선별 배차표'를 이 탭으로 분리했습니다.
 */
export function AllDispatchPage() {
  const { profile, snapshot } = useApp();
  const [now] = useState(() => new Date());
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
  const cur = myDates.find((d) => d.key === curKey);
  const dayBoard = snapshot.dispatch.dates?.find((d) => d.key === curKey);
  const routeOrder =
    snapshot.dispatch.routeOrder && snapshot.dispatch.routeOrder.length > 0
      ? snapshot.dispatch.routeOrder
      : [...ROUTE_NAMES];
  // 로그인 기사의 노선을 맨 앞으로 정렬 (없으면 기본 순서 9500·1000·1400·1500)
  const driverRouteOrder = [myRoute, ...routeOrder.filter((name) => name !== myRoute)];

  const selectDate = (key: string) => {
    setManualDate(key);
    try {
      sessionStorage.setItem(DATE_KEY, key);
    } catch {
      // 무시
    }
  };

  return (
    <section className="card card-dispatch">
      <div className="section-head">
        <h2>전체 노선 배차표{cur ? ` (${cur.label})` : ''}</h2>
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
        {driverRouteOrder.map((name) => (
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
          routeOrder={driverRouteOrder}
          routeFilter={routeFilter}
          query=""
          highlightName={profile.name}
        />
      )}
    </section>
  );
}
