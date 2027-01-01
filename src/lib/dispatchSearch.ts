import { dateKeyToDow, parseTrip, shortLabel } from './date';
import { isChoseongQuery, toChoseong } from './driverSearch';
import type { DispatchData, DispatchRow } from '../types';

/**
 * 관리자 '전 노선 배차 현황' 통합 검색 (이름 · 차량번호 · 순번 · 노선 · 날짜).
 * - 저장된 전 날짜(byDate + 밴드 원본 dates 의 상세 행·휴무)를 한 번에 훑어
 *   일치하는 배차 이력을 최신순으로 돌려준다.
 * - 날짜 토큰: '2026-12-29' · '2026.12.29' · '12/29' · '12-29' (연도 없으면 월/일로 매칭)
 * - 차량 토큰: '4559' · '4559호' (4자리 = 정확히), '59' (2자리 = 끝번호)
 */

export interface DispatchHistoryRow {
  dateKey: string;
  route: string;
  order: string;
  driver: string;
  car: string;
  shift: string;
  time: string;
}

export interface ParsedDispatchQuery {
  /** YYYY-MM-DD 정확 날짜 토큰 */
  exactDates: string[];
  /** 연도 없는 M/D 토큰 */
  monthDays: Array<{ month: number; day: number }>;
  /** 날짜가 아닌 검색어 (이름·차량·순번·노선 등) */
  terms: string[];
  isEmpty: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function parseDispatchQuery(query: string): ParsedDispatchQuery {
  const tokens = (query ?? '')
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const exactDates: string[] = [];
  const monthDays: Array<{ month: number; day: number }> = [];
  const terms: string[] = [];
  tokens.forEach((token) => {
    const exact = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(token);
    if (exact) {
      const month = Number(exact[2]);
      const day = Number(exact[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        exactDates.push(`${exact[1]}-${pad2(month)}-${pad2(day)}`);
        return;
      }
    }
    const md = /^(\d{1,2})[-./](\d{1,2})$/.exec(token);
    if (md) {
      const month = Number(md[1]);
      const day = Number(md[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        monthDays.push({ month, day });
        return;
      }
    }
    terms.push(token.toLowerCase());
  });
  return {
    exactDates,
    monthDays,
    terms,
    isEmpty: exactDates.length === 0 && monthDays.length === 0 && terms.length === 0,
  };
}

function digitsOf(value: string): string {
  return (value ?? '').replace(/\D/g, '');
}

export interface DispatchMatchFields {
  driver: string;
  route: string;
  shift: string;
  time: string;
  order: string;
  car: string;
}

/** 한 검색어가 배차 한 줄(기사·차량·순번·노선·교대·시간·초성)과 맞는지 */
export function dispatchFieldMatches(term: string, fields: DispatchMatchFields): boolean {
  const t = term.toLowerCase().trim();
  if (!t) return true;
  const driver = (fields.driver ?? '').toLowerCase();
  const route = (fields.route ?? '').toLowerCase();
  const shift = (fields.shift ?? '').toLowerCase();
  const time = (fields.time ?? '').toLowerCase();
  const order = fields.order ?? '';
  const car = fields.car ?? '';
  if (driver.includes(t)) return true;
  // 기사 이름 초성 ('ㅅㅈㅅ' → 송준석)
  if (isChoseongQuery(t) && toChoseong(driver).includes(t)) return true;
  if (route.includes(t)) return true;
  if (shift.includes(t)) return true;
  if (time.includes(t)) return true;
  if (order.toLowerCase() === t) return true;
  // 순번 숫자 비교 ('6' → '06')
  if (/^\d{1,2}$/.test(t) && /^\d{1,2}$/.test(order) && Number(order) === Number(t)) {
    return true;
  }
  // 차량번호: '4559' · '4559호' · '59'(끝 2자리)
  const termDigits = digitsOf(t);
  const remainder = t.replace(/[\d]/g, '').replace(/호/g, '').trim();
  if (termDigits.length >= 2 && remainder === '') {
    const carDigits = digitsOf(car);
    if (termDigits.length >= 4) return carDigits === termDigits;
    return carDigits.endsWith(termDigits);
  }
  if (t.includes('호') && `${car} ${car}호`.toLowerCase().includes(t)) return true;
  return false;
}

/** 검색어 한 덩어리가 배차 이력 행과 맞는지 */
export function rowMatchesTerm(row: DispatchHistoryRow, term: string): boolean {
  return dispatchFieldMatches(term, row);
}

export function rowMatchesParsed(row: DispatchHistoryRow, parsed: ParsedDispatchQuery): boolean {
  if (parsed.exactDates.length === 0 && parsed.monthDays.length === 0 && parsed.terms.length === 0) {
    return false;
  }
  const dateOk =
    parsed.exactDates.length === 0 && parsed.monthDays.length === 0
      ? true
      : parsed.exactDates.includes(row.dateKey) ||
        parsed.monthDays.some(({ month, day }) => {
          const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(row.dateKey);
          return Boolean(match) && Number(match![2]) === month && Number(match![3]) === day;
        });
  if (!dateOk) return false;
  return parsed.terms.every((term) => rowMatchesTerm(row, term));
}

/** byDate(평탄 행) + dates(밴드 원본 상세 행·휴무)에서 전 날짜 배차 이력을 모은다 */
export function collectHistoryRows(dispatch: DispatchData | null | undefined): DispatchHistoryRow[] {
  if (!dispatch) return [];
  const map = new Map<string, DispatchHistoryRow>();
  const add = (row: DispatchHistoryRow) => {
    const key = `${row.dateKey}|${row.driver}|${row.route}|${row.shift}|${row.order}`;
    if (!map.has(key)) map.set(key, row);
  };

  Object.entries(dispatch.byDate ?? {}).forEach(([dateKey, rows]) => {
    (rows ?? []).forEach((row: DispatchRow) => {
      add({
        dateKey,
        route: row.route,
        order: row.order || '-',
        driver: row.driver,
        car: row.car || '-',
        shift: row.shift,
        time: row.time || '',
      });
    });
  });

  (dispatch.dates ?? []).forEach((day) => {
    Object.entries(day.routes ?? {}).forEach(([route, routeDay]) => {
      if (!routeDay) return;
      (['오전', '오후'] as const).forEach((shift) => {
        routeDay.shifts?.[shift]?.rows.forEach((row) => {
          const first = row.trips?.[0];
          const time = first?.start
            ? `${first.start}${first.end ? `~${first.end}` : ''}`
            : row.t1 && !row.t1.includes('없음')
              ? parseTrip(`1회차 ${row.t1}`).time
              : '';
          add({
            dateKey: day.key,
            route,
            order: row.seq || '-',
            driver: row.driver,
            car: row.car ? (row.car.endsWith('호') ? row.car : `${row.car}호`) : '-',
            shift,
            time,
          });
        });
      });
      (routeDay.offDuty ?? []).forEach((name) => {
        add({
          dateKey: day.key,
          route,
          order: '-',
          driver: name,
          car: '-',
          shift: '휴무',
          time: '',
        });
      });
    });
    (day.spOffDuty ?? []).forEach((name) => {
      add({
        dateKey: day.key,
        route: 'SP',
        order: '-',
        driver: name,
        car: '-',
        shift: '휴무',
        time: '',
      });
    });
  });

  return Array.from(map.values());
}

export interface DispatchSearchOptions {
  /** 이 날짜에만 한정 (날짜 칩/달력으로 고른 날 + 검색어 조합) */
  dateKey?: string;
  /** 시작일(YYYY-MM-DD, 포함) — 검색어가 없으면 이 범위의 전체 배차 기록 */
  dateFrom?: string;
  /** 종료일(YYYY-MM-DD, 포함) */
  dateTo?: string;
  /** 이 노선에만 한정 (노선 칩 + 검색어 조합 · 'SP' 같은 값 제외) */
  route?: string;
}

/**
 * 검색어(이름·차량·순번·날짜)에 맞는 배차 이력을 최신순으로.
 * - `dateFrom`/`dateTo` 를 주면 그 기간 안의 기록만 돌려준다.
 * - 검색어가 비어 있어도 기간(dateFrom/dateTo)이 있으면 그 기간의 전체 기록을 돌려준다.
 * - 검색어도 기간도 없으면 빈 결과.
 */
export function searchDispatchHistory(
  dispatch: DispatchData | null | undefined,
  query: string,
  options?: DispatchSearchOptions,
): DispatchHistoryRow[] {
  const parsed = parseDispatchQuery(query);
  const hasRange = Boolean(options?.dateFrom || options?.dateTo);
  if (parsed.isEmpty && !hasRange) return [];
  const rows = collectHistoryRows(dispatch);
  return rows
    .filter((row) => (options?.dateKey ? row.dateKey === options.dateKey : true))
    .filter((row) => (options?.dateFrom ? row.dateKey >= options.dateFrom : true))
    .filter((row) => (options?.dateTo ? row.dateKey <= options.dateTo : true))
    .filter((row) => (options?.route ? row.route === options.route : true))
    .filter((row) => (parsed.isEmpty ? true : rowMatchesParsed(row, parsed)))
    .sort((a, b) => {
      const byDate = b.dateKey.localeCompare(a.dateKey);
      if (byDate !== 0) return byDate;
      const byRoute = a.route.localeCompare(b.route);
      if (byRoute !== 0) return byRoute;
      const byShift = a.shift.localeCompare(b.shift);
      if (byShift !== 0) return byShift;
      return (a.order || '').localeCompare(b.order || '');
    });
}

/** 이력 한 줄 표시: '1/4(월) · 9500번 · 오후 순번 09 · 4559호 · 송준석' (휴무면 '1/2(토) · 9500번 · 휴무 · 송준석') */
export function formatHistoryRow(row: DispatchHistoryRow, opts: { showDate?: boolean } = {}): string {
  const dateLabel = `${shortLabel(row.dateKey)}(${dateKeyToDow(row.dateKey)})`;
  const showDate = opts.showDate !== false;
  if (row.shift === '휴무' || row.shift === '대기') {
    return `${showDate ? `${dateLabel} · ` : ''}${row.route} · ${row.shift} · ${row.driver}`;
  }
  const orderPart = row.order && row.order !== '-' ? ` 순번 ${row.order}` : '';
  const carPart = row.car && row.car !== '-' ? row.car : '';
  return [
    ...(showDate ? [dateLabel] : []),
    row.route,
    `${row.shift}${orderPart}`.trim(),
    carPart,
    row.time,
    row.driver,
  ]
    .filter(Boolean)
    .join(' · ');
}
