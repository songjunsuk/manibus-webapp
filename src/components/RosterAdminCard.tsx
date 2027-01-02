import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  listEffectiveRoster,
  type EffectiveRosterEntry,
} from '../lib/dispatchForecast';
import { carWithUnit } from '../lib/dispatchDay';
import { shortLabel } from '../lib/date';
import {
  detectRosterChanges,
  offDutyNamesFromDispatchDay,
  rowsFromDispatchDay,
  type RosterChangeItem,
} from '../lib/rosterDiff';
import {
  DEFAULT_ROSTER_FILTER,
  ROSTER_FILTERS,
  ROSTER_SP_FILTER,
  visibleRosterEntries,
} from '../lib/rosterView';
import {
  type RosterOverrideInput,
} from '../lib/rosterOverrides';
import type { Profile } from '../types';
import { RosterEditSheet, type RosterEditDraft } from './RosterEditSheet';

const ROSTER_PREVIEW = 12;

function entrySummary(entry: EffectiveRosterEntry): string {
  if (entry.status === '퇴사') return `퇴사${entry.route ? ` · ${entry.route}` : ''}`;
  if (entry.status === '예비') return `예비${entry.route ? ` · ${entry.route}` : ''}`;
  return `${entry.route ?? '-'} · ${carWithUnit(entry.car ?? '-')} · 조${entry.group ?? '-'} · ${entry.firstShift ?? '-'}`;
}

function draftOfEntry(entry: EffectiveRosterEntry): RosterEditDraft {
  return {
    driverName: entry.name,
    isNew: false,
    overridden: entry.overridden,
    status: entry.status,
    route: entry.route,
    car: entry.car,
    groupIdx: entry.group,
    firstShift: entry.firstShift,
  };
}

/**
 * 관리자 · 기사별 편성 관리 카드 (2027-01-02 · sw v44 → v48 · `배차` 탭 안)
 * - 고정 명부(4개 노선 114명 = 예상 102 + 명부 전용 12 · 승무지시서 흰색 칸 기준) + 관리자 오버라이드를 한 목록으로 보여 준다.
 * - SP 칩은 고정 명부에 없는 profiles 기사 = 진짜 SP(연초록 칸) 36명만 보인다. (v48)
 * - 행을 누르면 편집 시트: 상태(고정/예비/퇴사) · 노선 · 고정 차번호 · 휴무조 · 첫 근무
 * - `변동 감지`: 선택한 날짜의 저장된 배차표와 현재 편성을 비교해 도미노 변동 후보를 띄운다.
 * - DB 원본 dispatches·정비·연차 기록은 건드리지 않는다(편성 오버라이드 표만 저장).
 */
export function RosterAdminCard({
  date,
  onChanges,
}: {
  /** 변동 감지 기준 날짜 YYYY-MM-DD */
  date: string;
  onChanges: (date: string, items: RosterChangeItem[]) => void;
}) {
  const { profile, snapshot, store, refresh, notify } = useApp();
  // 기본 선택은 1000 (전체 칩 없음 · 1000 | 1400 | 1500 | 9500 | SP)
  const [routeFilter, setRouteFilter] = useState<string>(DEFAULT_ROSTER_FILTER);
  const [driverProfiles, setDriverProfiles] = useState<Profile[]>([]);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<RosterEditDraft | null>(null);

  useEffect(() => {
    setExpanded(false);
  }, [routeFilter, query]);

  const roster = useMemo(
    () => listEffectiveRoster(snapshot?.rosterOverrides),
    [snapshot?.rosterOverrides],
  );

  // SP 칩: profiles 기준 기사(role === 'driver') 150명 중 고정 명부 114명에 없는 36명만 SP(예비)로 보인다 (v48)
  useEffect(() => {
    let alive = true;
    store
      .listDriverProfiles()
      .then((list) => {
        if (alive) setDriverProfiles(list);
      })
      .catch(() => {
        // 명단을 못 불러오면 기본 편성 + 오버라이드만 보여 준다
      });
    return () => {
      alive = false;
    };
  }, [store]);

  const profileNames = useMemo(
    () => driverProfiles.filter((item) => item.role === 'driver').map((item) => item.name),
    [driverProfiles],
  );

  // 노선·SP 필터 → 휴무조 순서(조0→조3, 없음은 맨 뒤) → 차량번호 → 오전/오후 → 이름
  const viewEntries = useMemo(
    () => visibleRosterEntries(roster, profileNames, routeFilter),
    [roster, profileNames, routeFilter],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/[^0-9]/g, '');
    return viewEntries.filter((entry) => {
      if (!q) return true;
      if (entry.name.toLowerCase().includes(q)) return true;
      if (entry.route && entry.route.includes(q)) return true;
      if (digits && (entry.car ?? '').includes(digits)) return true;
      return false;
    });
  }, [viewEntries, query]);

  const shown = expanded ? filtered : filtered.slice(0, ROSTER_PREVIEW);

  const runDetect = () => {
    const day = snapshot?.dispatch.dates?.find((item) => item.key === date);
    const rows = rowsFromDispatchDay(day);
    if (rows.length === 0) {
      notify(`${shortLabel(date)} 저장된 배차표가 없어요.`);
      return;
    }
    const items = detectRosterChanges({
      date,
      rows,
      overrides: snapshot?.rosterOverrides,
      offDutyNames: offDutyNamesFromDispatchDay(day),
    });
    if (items.length === 0) {
      notify('편성표와 배차표가 일치해요. 변경 없음');
      return;
    }
    onChanges(date, items);
  };

  const handleSave = async (input: RosterOverrideInput): Promise<string | null> => {
    try {
      await store.saveRosterOverrides([input], profile?.name ?? '관리자', date);
      await refresh();
      notify(`${input.driverName}님 편성을 저장했어요.`);
      setEditing(null);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '편성 저장에 실패했어요.';
    }
  };

  const handleReset = async (driverName: string): Promise<string | null> => {
    try {
      await store.deleteRosterOverride(driverName);
      await refresh();
      notify(`${driverName}님을 기본 편성으로 되돌렸어요.`);
      setEditing(null);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '기본 편성 되돌리기에 실패했어요.';
    }
  };

  const openNew = () => {
    const isSp = routeFilter === ROSTER_SP_FILTER;
    setEditing({
      driverName: '',
      isNew: true,
      overridden: false,
      status: isSp ? '예비' : '고정',
      route: isSp ? null : routeFilter,
      car: null,
      groupIdx: null,
      firstShift: null,
    });
  };

  return (
    <section className="card roster-admin-card">
      <div className="section-head">
        <h2>기사별 편성 관리</h2>
        <span className="count">{filtered.length}명</span>
      </div>

      <div className="chip-row" role="group" aria-label="노선 필터">
        {ROSTER_FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            className={`chip${routeFilter === option ? ' active' : ''}`}
            aria-pressed={routeFilter === option}
            onClick={() => setRouteFilter(option)}
          >
            {option === ROSTER_SP_FILTER ? ROSTER_SP_FILTER : option.replace('번', '')}
          </button>
        ))}
      </div>

      <div className="search-wrap">
        <input
          className="search-input roster-search"
          type="search"
          aria-label="기사 편성 검색"
          placeholder="이름 · 차량번호"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          style={{ paddingLeft: 14 }}
        />
      </div>

      <div className="roster-toolbar">
        <button type="button" className="btn btn-fill btn-sm" onClick={runDetect}>
          변동 감지
        </button>
        <button type="button" className="btn btn-fill btn-sm" onClick={openNew}>
          + 기사 추가
        </button>
      </div>

      {filtered.length === 0 ? (
        <p className="empty-msg">검색 결과가 없어요.</p>
      ) : (
        <div className="roster-list">
          {shown.map((entry) => (
            <button
              key={entry.name}
              type="button"
              className={`roster-row${entry.status === '고정' ? '' : ' is-dim'}`}
              onClick={() => setEditing(draftOfEntry(entry))}
            >
              <span className="roster-row-main">
                <span className="roster-row-name">
                  {entry.name}
                  {entry.overridden ? <i className="roster-dot" aria-hidden="true" /> : null}
                </span>
                <span className="roster-row-sub">{entrySummary(entry)}</span>
              </span>
              {entry.status !== '고정' ? (
                <span className={`roster-status ${entry.status === '퇴사' ? 'out' : 'sp'}`}>
                  {entry.status}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {filtered.length > ROSTER_PREVIEW ? (
        <button type="button" className="link-btn show-more-btn" onClick={() => setExpanded((v) => !v)}>
          {expanded ? '접기' : `더보기 (${filtered.length - ROSTER_PREVIEW}명 더)`}
        </button>
      ) : null}

      {editing ? (
        <RosterEditSheet
          draft={editing}
          onSave={handleSave}
          onReset={handleReset}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}
