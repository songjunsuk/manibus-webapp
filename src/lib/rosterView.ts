/**
 * 관리자 `기사별 편성 관리` 목록 보기 — 순수 모듈 (2027-01-02 · sw v47 → v48)
 *
 * - 노선 필터 칩: 1000 | 1400 | 1500 | 9500 | SP (`전체` 없음 · 기본 1000 · SP 맨 끝)
 * - 고정 명부 = 4개 노선 114명 (v48 · 2027-01-01~04 밴드 승무지시서 흰색 칸 = 고정)
 *   1000 28 · 1400 30 · 1500 30 · 9500 26 (2명 × 차량수와 일치)
 * - SP 칩: 고정 명부 114명에 없는 profiles 기사 = 진짜 SP(연초록 칸) 36명만 나온다.
 *   (이름 중복 없음 · 퇴사 제외 · 노선에 묶이지 않은 퇴사자는 SP 칩에서 퇴사 표시로 확인·복원 가능)
 * - 정렬: 휴무조 조0 → 조1 → 조2 → 조3 → 휴무조 없음, 그 안에서 차량번호 오름차순 →
 *   오전 먼저(오후 다음) → 이름 가나다순.
 */
import type { EffectiveRosterEntry } from './dispatchForecast';
import { normalizeDriverName, ROSTER_ROUTES } from './rosterOverrides';

export const ROSTER_SP_FILTER = 'SP';
export const ROSTER_FILTERS: readonly string[] = [...ROSTER_ROUTES, ROSTER_SP_FILTER];
export const DEFAULT_ROSTER_FILTER = ROSTER_ROUTES[0];

/** 프로필(기사) 이름들을 편성 목록에 합친다. 이미 고정 명부·편성에 있는 이름은 그대로 둔다(중복 없음).
 *  고정 명부(114명)에 없는 profiles 기사 = SP(예비) 풀 36명. */
export function buildRosterView(
  roster: readonly EffectiveRosterEntry[],
  profileNames: readonly string[],
): EffectiveRosterEntry[] {
  const seen = new Set(roster.map((entry) => entry.name));
  const spPool: EffectiveRosterEntry[] = [];
  profileNames.forEach((raw) => {
    const name = normalizeDriverName(raw);
    if (!name || seen.has(name)) return;
    seen.add(name);
    spPool.push({
      name,
      status: '예비',
      route: null,
      car: null,
      group: null,
      firstShift: null,
      overridden: false,
      isNew: false,
    });
  });
  return [...roster, ...spPool];
}

/** 노선 칩이면 그 노선의 고정(·퇴사) 기사, SP 칩이면 예비·SP 기사 전원(퇴사 제외). */
export function filterRosterEntries(
  entries: readonly EffectiveRosterEntry[],
  filter: string,
): EffectiveRosterEntry[] {
  if (filter === ROSTER_SP_FILTER) {
    return entries.filter(
      (entry) => entry.status === '예비' || (entry.status === '퇴사' && !entry.route),
    );
  }
  return entries.filter((entry) => entry.route === filter && entry.status !== '예비');
}

function groupRank(group: number | null): number {
  return group === null ? Number.MAX_SAFE_INTEGER : group;
}

function carRank(car: string | null): number {
  const digits = String(car ?? '').replace(/[^0-9]/g, '');
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
}

function shiftRank(shift: string | null): number {
  return shift === '오전' ? 0 : shift === '오후' ? 1 : 2;
}

/** 휴무조(0→3, 없음은 맨 뒤) → 차량번호 오름차순 → 오전/오후 → 이름 가나다순 */
export function sortRosterEntries(
  entries: readonly EffectiveRosterEntry[],
): EffectiveRosterEntry[] {
  return [...entries].sort(
    (a, b) =>
      groupRank(a.group) - groupRank(b.group) ||
      carRank(a.car) - carRank(b.car) ||
      shiftRank(a.firstShift) - shiftRank(b.firstShift) ||
      a.name.localeCompare(b.name, 'ko'),
  );
}

/** 필터 → 합치기(SP 풀) → 정렬을 한 번에 */
export function visibleRosterEntries(
  roster: readonly EffectiveRosterEntry[],
  profileNames: readonly string[],
  filter: string,
): EffectiveRosterEntry[] {
  return sortRosterEntries(filterRosterEntries(buildRosterView(roster, profileNames), filter));
}
