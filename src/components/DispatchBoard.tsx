import { useState, type CSSProperties } from 'react';
import type { DispatchDay, DispatchDetailRow, DispatchRouteDay } from '../types';
import {
  OFFICIAL_9500_NOTES,
  OFFICIAL_9500_SHORT_TITLE,
} from '../data/official9500';
import { OfficialTimetableModal } from './OfficialTimetableModal';
import { dispatchFieldMatches } from '../lib/dispatchSearch';

/** 차량번호 표시: 원본은 "4591", 화면에는 "4591호" */
export function formatCar(car: string): string {
  if (!car) return '-';
  return car.endsWith('호') ? car : `${car}호`;
}

/**
 * 밴드 원본 메모에서 배차표 화면에 표시하지 않는 문구(충전 %, 예비차, 정비휴차·카톡 공지방 안내)를 솎아낸다.
 * 예) "예비차 4613호 · 정비휴차 카톡 공지방 확인" → "" (남는 메모가 없으면 메모 줄도 숨김)
 */
export function visibleNoteText(note: string | undefined): string {
  if (!note) return '';
  return note
    .split('·')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/충전|%|예비차|정비휴차|카톡\s*공지방|카톡/.test(part))
    .join(' · ');
}

function rowMatches(row: DispatchDetailRow, shift: string, route: string, q: string): boolean {
  const query = q.trim();
  if (!query) return true;
  const time = [row.t1, row.t2, row.t3 ?? '']
    .flatMap((text) => (text || '').split('~'))
    .join(' ');
  const fields = {
    driver: row.driver,
    route,
    shift,
    time: `${time} ${row.trips.map((trip) => `${trip.start} ${trip.end}`).join(' ')}`,
    order: row.seq,
    car: row.car,
  };
  // 공백으로 나눈 검색어를 모두 만족해야 한다 (날짜 칸·노선 칩과 AND 조합)
  return query.split(/\s+/).every((term) => dispatchFieldMatches(term, fields));
}

export function countDayRows(day: DispatchDay | undefined, routeOrder: string[]): number {
  if (!day) return 0;
  let total = 0;
  routeOrder.forEach((route) => {
    const rd = day.routes[route];
    if (!rd) return;
    total += (rd.shifts['오전']?.rows.length ?? 0) + (rd.shifts['오후']?.rows.length ?? 0);
  });
  return total;
}

export function countMatchedRows(
  day: DispatchDay | undefined,
  routeOrder: string[],
  routeFilter: string,
  query: string,
): number {
  if (!day) return 0;
  const q = query.trim().toLowerCase();
  let total = 0;
  routeOrder.forEach((route) => {
    if (routeFilter !== '전체' && route !== routeFilter) return;
    const rd = day.routes[route];
    if (!rd) return;
    (['오전', '오후'] as const).forEach((shift) => {
      const rows = rd.shifts[shift]?.rows ?? [];
      rows.forEach((row) => {
        if (rowMatches(row, shift, route, q)) total += 1;
      });
    });
  });
  return total;
}

function TripCell({ row, index }: { row: DispatchDetailRow; index: number }) {
  const trip = row.trips[index];
  if (!trip || !trip.start) {
    return (
      <span className="dt-trip dt-trip-empty" aria-label="운행 없음">
        –
      </span>
    );
  }
  if (trip.returnArrive) {
    // 9500번 공식 평일 시간표: [부평출발/양재도착 | 양재출발/부평도착]
    return (
      <span className="dt-trip dt-trip-official" aria-label={`부평 출발 ${trip.start} · 양재 도착 ${trip.upArrive || '-'} · 양재 출발 ${trip.end} · 부평 도착 ${trip.returnArrive}`}>
        <span className="dt-leg">
          <b>{trip.start}</b>
          <i>{trip.upArrive || '-'}</i>
        </span>
        <span className="dt-leg dt-leg-down">
          <b>{trip.end}</b>
          <i className="dt-ret">{trip.returnArrive}</i>
        </span>
      </span>
    );
  }
  return (
    <span className="dt-trip">
      <b>{trip.start}</b>
      {trip.end ? <i>{trip.end}</i> : null}
    </span>
  );
}

function ShiftBlock({
  route,
  shift,
  detail,
  q,
  highlightName,
  isSpareName,
}: {
  route: string;
  shift: '오전' | '오후';
  detail: { tripLabels: string[]; rows: DispatchDetailRow[] };
  q: string;
  highlightName?: string;
  isSpareName?: (name: string) => boolean;
}) {
  const rows = detail.rows.filter((row) => rowMatches(row, shift, route, q));
  if (rows.length === 0) return null;
  const tc = detail.tripLabels.length;
  const hasOfficial = rows.some((row) => row.trips.some((trip) => Boolean(trip.returnArrive)));
  const gridStyle = {
    gridTemplateColumns: `20px 36px minmax(0, 1fr) repeat(${tc}, minmax(0, ${hasOfficial ? 58 : 44}px))`,
  } as CSSProperties;

  return (
    <div className="rb-block">
      <div className="rb-block-head">
        <span className={`tag ${shift === '오전' ? 'tag-blue' : 'tag-amber'}`}>{shift} 근무</span>
        <span className="rb-block-count">{rows.length}명</span>
      </div>
      <div className="dt" role="table" aria-label={`${route} ${shift} 근무 배차표`}>
        <div className="dt-row dt-head" style={gridStyle} role="row">
          <span role="columnheader">순번</span>
          <span role="columnheader">차량</span>
          <span role="columnheader">성함</span>
          {detail.tripLabels.map((label) => (
            <span key={label} className="dt-trip-head" role="columnheader">
              {label}
            </span>
          ))}
        </div>
        {rows.map((row) => {
          const isMe = Boolean(highlightName && row.driver === highlightName);
          const isSpare = Boolean(isSpareName && isSpareName(row.driver));
          return (
            <div
              className={`dt-row${isMe ? ' is-me' : ''}`}
              style={gridStyle}
              role="row"
              key={`${shift}-${row.seq}-${row.car}-${row.driver}`}
            >
              <span className="dt-seq" role="cell">
                {row.seq}
              </span>
              <span className="dt-car" role="cell">
                {formatCar(row.car)}
              </span>
              <span className={`dt-name${isSpare ? ' is-spare' : ''}`} role="cell">
                {row.driver}
                {isMe && <span className="me-badge">나</span>}
              </span>
              {detail.tripLabels.map((label, index) => (
                <TripCell key={label} row={row} index={index} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RouteBoard({
  rd,
  q,
  highlightName,
  isSpareName,
  onOpenOfficial,
}: {
  rd: DispatchRouteDay;
  q: string;
  highlightName?: string;
  isSpareName?: (name: string) => boolean;
  onOpenOfficial?: () => void;
}) {
  const am = rd.shifts['오전'];
  const pm = rd.shifts['오후'];
  const amMatched = am ? am.rows.filter((r) => rowMatches(r, '오전', rd.route, q)).length : 0;
  const pmMatched = pm ? pm.rows.filter((r) => rowMatches(r, '오후', rd.route, q)).length : 0;
  const offMatch = rd.offDuty.some((n) => n.toLowerCase().includes(q));
  if (q && amMatched + pmMatched === 0 && !offMatch) return null;
  const notes = rd.notes.map(visibleNoteText).filter((note) => note.length > 0);
  const is9500 = rd.route === '9500번';
  const hasOfficial =
    is9500 &&
    [am, pm].some((detail) =>
      Boolean(detail && detail.rows.some((row) => row.trips.some((trip) => Boolean(trip.returnArrive)))),
    );

  return (
    <article className="route-board" aria-label={`${rd.route} 배차표`}>
      <header className="rb-head">
        <div className="rb-title">
          <span className="rb-route">{rd.route}</span>
          <span className="rb-total">
            오전 {am?.rows.length ?? 0} · 오후 {pm?.rows.length ?? 0}
          </span>
        </div>
      </header>

      {is9500 && (
        <div className="official-reference">
          <button
            type="button"
            className="official-badge"
            onClick={() => onOpenOfficial?.()}
            aria-label={`${OFFICIAL_9500_SHORT_TITLE} 크게 보기`}
          >
            📋 {OFFICIAL_9500_SHORT_TITLE} 크게 보기
          </button>
          <p className="official-notes">
            {OFFICIAL_9500_NOTES.map((note, index) => (
              <span key={note}>
                {index > 0 ? ' · ' : ''}
                {note}
              </span>
            ))}
          </p>
          {hasOfficial && (
            <p className="official-legend">
              회차 칸 = <b>왼쪽</b> 부평출발/양재도착 · <b>오른쪽</b> 양재출발/부평도착 (위→아래)
            </p>
          )}
        </div>
      )}

      <div className="rb-shifts">
        {am && <ShiftBlock route={rd.route} shift="오전" detail={am} q={q} highlightName={highlightName} isSpareName={isSpareName} />}
        {pm && <ShiftBlock route={rd.route} shift="오후" detail={pm} q={q} highlightName={highlightName} isSpareName={isSpareName} />}
      </div>

      <div className="rb-block">
        <div className="rb-block-head">
          <span className="rb-block-label">고정 근무자 휴무</span>
          <span className="rb-block-count">{rd.offDuty.length}명</span>
        </div>
        <div className="off-chips">
          {rd.offDuty.length === 0 ? (
            <span className="off-empty">없음</span>
          ) : (
            rd.offDuty.map((name) => {
              const isMe = Boolean(highlightName && name === highlightName);
              return (
                <span className={`off-chip${isMe ? ' is-me' : ''}`} key={name}>
                  {name}
                  {isMe && <span className="me-badge">나</span>}
                </span>
              );
            })
          )}
        </div>
      </div>

      {notes.length > 0 && (
        <ul className="rb-notes" aria-label="운행 참고">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

export interface DispatchBoardProps {
  day: DispatchDay;
  routeOrder: string[];
  routeFilter: string;
  query: string;
  /** 로그인한 사용자 이름 — 일치하는 운행 행과 휴무자 칩을 진하게 강조합니다. */
  highlightName?: string;
  /** SP(예비) 기사 판정 — true 인 기사의 이름 칸을 연초록으로 강조합니다 (2027-01-02 · sw v49) */
  isSpareName?: (name: string) => boolean;
}

/**
 * 밴드 원본 승무지시서·회차 시간표를 그대로 옮긴 전 노선 배차표.
 * - 노선별 섹션 카드(1000 → 1400 → 1500 → 9500 · routeOrder 순서)
 * - 각 카드 안: 오전 근무 · 오후 근무 · 고정 근무자 휴무
 * - 로그인 사용자 이름은 굵게·진한 색·연한 빨간 배경·좌측 빨간 강조선·`나` 배지로 표시
 */
export function DispatchBoard({ day, routeOrder, routeFilter, query, highlightName, isSpareName }: DispatchBoardProps) {
  const [officialOpen, setOfficialOpen] = useState(false);
  const q = query.trim().toLowerCase();
  const routes = routeOrder
    .filter((name) => routeFilter === '전체' || routeFilter === name)
    .map((name) => day.routes[name])
    .filter((rd): rd is DispatchRouteDay => Boolean(rd));

  return (
    <div className="dispatch-board">
      {routes.map((rd) => (
        <RouteBoard
          key={rd.route}
          rd={rd}
          q={q}
          highlightName={highlightName}
          isSpareName={isSpareName}
          onOpenOfficial={() => setOfficialOpen(true)}
        />
      ))}

      {day.spOffDuty.length > 0 && (
        <div className="sp-off-block">
          <div className="rb-block-head">
            <span className="rb-block-label">SP 근무자 휴무</span>
            <span className="rb-block-count">{day.spOffDuty.length}명</span>
          </div>
          <div className="off-chips">
            {day.spOffDuty.map((name) => {
              const isMe = Boolean(highlightName && name === highlightName);
              return (
                <span className={`off-chip is-spare${isMe ? ' is-me' : ''}`} key={name}>
                  {name}
                  {isMe && <span className="me-badge">나</span>}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <OfficialTimetableModal open={officialOpen} onClose={() => setOfficialOpen(false)} />
    </div>
  );
}
