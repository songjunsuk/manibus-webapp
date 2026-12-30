import { pad2 } from './date';

/**
 * 대한민국 법정공휴일(관공서의 공휴일에 관한 규정 제2조·제3조)과 근로자의 날(노동절) 목록.
 *
 * 두 갈래로 나눠 둔다.
 *  1) FIXED_SOLAR_HOLIDAYS — 양력 날짜가 해마다 같은 공휴일. 연도와 상관없이 자동으로 만들기 때문에
 *     2028년 이후로도 새해가 되면 그대로 표시된다. (2026년부터 노동절 5/1 · 제헌절 7/17도 공휴일)
 *  2) LUNAR_AND_SUBSTITUTE_BY_YEAR — 음력 명절(설날 연휴·부처님오신날·추석 연휴)과 그 해의 대체공휴일
 *     (필요하면 임시공휴일·선거일)을 우주항공청 「월력요항」 공식 확인값으로 적어 둔 연도별 표.
 *     월력요항은 매년 6~7월에 다음 해 분이 발표되므로, 연도가 바뀔 때마다 이 표에 한 해씩 이어 붙이면 된다.
 *
 * 출처: 우주항공청 「2027년 월력요항」(2026-06-29 발표) · 한국천문연구원 2027년 달력자료
 *  - 절수당 지급 대상은 회사 취업규칙·단체협약마다 다를 수 있어 참고용으로만 표시한다.
 *  - 공식 표가 아직 없는 연도(2028년~)는 양력 고정 공휴일만 표시한다.
 */
export type HolidayKind = 'public' | 'labor' | 'substitute';
export type HolidaySource = 'solar' | 'official';

export interface KoreanHoliday {
  /** YYYY-MM-DD */
  date: string;
  /** 상세 표기용 이름 (예: '대체공휴일 (설날)') */
  name: string;
  /** 달력 칸 라벨 (3글자 이내) */
  short: string;
  kind: HolidayKind;
  /** 'solar': 양력 고정 자동 생성 / 'official': 월력요항 공식 확인값 */
  source: HolidaySource;
}

export interface FixedSolarHoliday {
  month: number;
  day: number;
  name: string;
  short: string;
  kind: HolidayKind;
  /** 토·일요일(또는 다른 공휴일)과 겹치면 대체공휴일 대상인지 (규정 제3조) */
  substitute: boolean;
}

/** 연도별 공식 확인값 한 줄 */
export interface OfficialHoliday {
  /** YYYY-MM-DD */
  date: string;
  name: string;
  short: string;
  kind: HolidayKind;
}

/** 화면 아래 작게 붙이는 안내 문구 */
export const HOLIDAY_NOTE = '법정공휴일 · 근로자의 날 기준 (절수당 대상 참고 · 회사 단체협약 확인)';

/** 양력 고정 공휴일 — 어느 해든 자동으로 표시된다. */
export const FIXED_SOLAR_HOLIDAYS: readonly FixedSolarHoliday[] = [
  { month: 1, day: 1, name: '신정', short: '신정', kind: 'public', substitute: false },
  { month: 3, day: 1, name: '삼일절', short: '삼일절', kind: 'public', substitute: true },
  { month: 5, day: 1, name: '근로자의 날 (노동절)', short: '근로자', kind: 'labor', substitute: true },
  { month: 5, day: 5, name: '어린이날', short: '어린이', kind: 'public', substitute: true },
  { month: 6, day: 6, name: '현충일', short: '현충일', kind: 'public', substitute: false },
  { month: 7, day: 17, name: '제헌절', short: '제헌절', kind: 'public', substitute: true },
  { month: 8, day: 15, name: '광복절', short: '광복절', kind: 'public', substitute: true },
  { month: 10, day: 3, name: '개천절', short: '개천절', kind: 'public', substitute: true },
  { month: 10, day: 9, name: '한글날', short: '한글날', kind: 'public', substitute: true },
  { month: 12, day: 25, name: '성탄절', short: '성탄절', kind: 'public', substitute: true },
];

/**
 * 음력 명절 · 대체공휴일 공식 확인값 (우주항공청 월력요항).
 * 양력 고정 공휴일은 FIXED_SOLAR_HOLIDAYS가 자동 생성하므로 여기에는 다시 적지 않는다.
 * 새 해를 이어 붙일 때: `2028: [ ... ]` 처럼 그 해 월력요항의 음력 명절·대체공휴일만 추가하면 된다.
 */
export const LUNAR_AND_SUBSTITUTE_BY_YEAR: Record<number, readonly OfficialHoliday[]> = {
  2026: [
    // 2026년은 달력 표시 범위(2026년 12월~) 안에 음력 명절·대체공휴일이 없다.
    // (12/25 성탄절은 양력 고정 공휴일로 자동 생성)
  ],
  2027: [
    // 설날: 2/7(일) 설날 당일이 일요일과 겹쳐 2/9(화) 대체공휴일
    { date: '2027-02-06', name: '설날 연휴', short: '설날', kind: 'public' },
    { date: '2027-02-07', name: '설날', short: '설날', kind: 'public' },
    { date: '2027-02-08', name: '설날 연휴', short: '설날', kind: 'public' },
    { date: '2027-02-09', name: '대체공휴일 (설날)', short: '대체', kind: 'substitute' },
    { date: '2027-05-13', name: '부처님오신날', short: '부처님', kind: 'public' },
    // 추석: 9/14(화)~9/16(목), 주말과 겹치지 않아 대체공휴일 없음
    { date: '2027-09-14', name: '추석 연휴', short: '추석', kind: 'public' },
    { date: '2027-09-15', name: '추석', short: '추석', kind: 'public' },
    { date: '2027-09-16', name: '추석 연휴', short: '추석', kind: 'public' },
    // 대체공휴일: 노동절(5/1 토)→5/3, 제헌절(7/17 토)→7/19, 광복절(8/15 일)→8/16,
    //             개천절(10/3 일)→10/4, 한글날(10/9 토)→10/11, 성탄절(12/25 토)→12/27
    { date: '2027-05-03', name: '대체공휴일 (노동절)', short: '대체', kind: 'substitute' },
    { date: '2027-07-19', name: '대체공휴일 (제헌절)', short: '대체', kind: 'substitute' },
    { date: '2027-08-16', name: '대체공휴일 (광복절)', short: '대체', kind: 'substitute' },
    { date: '2027-10-04', name: '대체공휴일 (개천절)', short: '대체', kind: 'substitute' },
    { date: '2027-10-11', name: '대체공휴일 (한글날)', short: '대체', kind: 'substitute' },
    { date: '2027-12-27', name: '대체공휴일 (성탄절)', short: '대체', kind: 'substitute' },
  ],
};

const YEAR_CACHE = new Map<number, KoreanHoliday[]>();

/** 그 해 전체 공휴일 (양력 고정 자동 생성 + 공식 확인값), 날짜순 */
export function holidaysForYear(year: number): KoreanHoliday[] {
  const cached = YEAR_CACHE.get(year);
  if (cached) return cached;
  const list: KoreanHoliday[] = FIXED_SOLAR_HOLIDAYS.map((fixed) => ({
    date: `${year}-${pad2(fixed.month)}-${pad2(fixed.day)}`,
    name: fixed.name,
    short: fixed.short,
    kind: fixed.kind,
    source: 'solar' as const,
  }));
  (LUNAR_AND_SUBSTITUTE_BY_YEAR[year] ?? []).forEach((official) => {
    if (!list.some((item) => item.date === official.date)) {
      list.push({
        date: official.date,
        name: official.name,
        short: official.short,
        kind: official.kind,
        source: 'official',
      });
    }
  });
  list.sort((a, b) => a.date.localeCompare(b.date));
  YEAR_CACHE.set(year, list);
  return list;
}

/** 그 해의 공식 확인값(음력 명절·대체공휴일) 표가 있는지 */
export function hasOfficialTable(year: number): boolean {
  const table = LUNAR_AND_SUBSTITUTE_BY_YEAR[year];
  return Array.isArray(table) && table.length > 0;
}

/** 해당 날짜(YYYY-MM-DD)가 공휴일이면 그 정보를, 아니면 undefined */
export function getHoliday(dateKey: string | null | undefined): KoreanHoliday | undefined {
  if (!dateKey) return undefined;
  const key = String(dateKey).trim();
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(key);
  if (!match) return undefined;
  return holidaysForYear(Number(match[1])).find((holiday) => holiday.date === key);
}

/** 날짜 상세 줄 문구: '신정 (공휴일 · 절수당 참고)' */
export function holidayDetailText(holiday: KoreanHoliday): string {
  return `${holiday.name} (공휴일 · 절수당 참고)`;
}

/** 해당 월의 공휴일 수 (대체공휴일 · 근로자의 날 포함) */
export function countHolidaysInMonth(year: number, month: number): number {
  const prefix = `${year}-${pad2(month)}-`;
  return holidaysForYear(year).filter((holiday) => holiday.date.startsWith(prefix)).length;
}
