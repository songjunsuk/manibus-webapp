/**
 * 관리자 기사 검색 선택(자동완성)용 순수 매칭 함수
 *
 * - 이름 부분 일치(예: '준석' → 송준석)
 * - 이름 초성 일치(예: 'ㅅㅈㅅ' → 송준석)
 * - 노선(예: '9500' → 9500번) · 차량번호(예: '4559' → 4559호)
 * React·브라우저 API 없이 동작하도록 두어 scripts/test-driver-search.mjs 에서 그대로 검증한다.
 */

export interface DriverSearchEntry {
  id: string;
  name: string;
  route?: string;
  fixed_car?: string;
}

const CHOSEONG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const CHOSEONG_SET = new Set(CHOSEONG);

/** 한글 문자열을 초성 문자열로 바꾼다. 한글이 아닌 글자는 그대로 둔다. */
export function toChoseong(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSEONG[Math.floor((code - 0xac00) / 588)];
    } else {
      out += ch;
    }
  }
  return out;
}

/** 검색 비교용 정규화: 소문자 + 공백 제거 */
export function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function digitsOnly(value: string): string {
  return value.replace(/[^\d]/g, '');
}

export function isChoseongQuery(query: string): boolean {
  return query.length > 0 && [...query].every((ch) => CHOSEONG_SET.has(ch));
}

/**
 * 검색어와 기사가 맞으면 0에 가까운 점수(작을수록 우선), 맞지 않으면 -1.
 * 우선순위: 이름이 검색어로 시작 → 이름 포함 → 초성 시작/포함 → 노선·차량번호 → 전체 나열에 포함
 */
export function driverSearchScore(driver: DriverSearchEntry, rawQuery: string): number {
  const q = normalizeSearchText(rawQuery);
  if (!q) return -1;

  const name = normalizeSearchText(driver.name);
  const route = normalizeSearchText(driver.route ?? '');
  const car = normalizeSearchText(driver.fixed_car ?? '');
  const digits = digitsOnly(q);

  if (name.startsWith(q)) return 0;
  if (name.includes(q)) return 1;

  if (isChoseongQuery(q)) {
    const nameChoseong = toChoseong(name);
    if (nameChoseong.startsWith(q)) return 2;
    if (nameChoseong.includes(q)) return 3;
  }

  if (route && route.includes(q)) return 4;
  if (car && car.includes(q)) return 4;
  if (digits.length >= 2) {
    if (route && digitsOnly(route).includes(digits)) return 4;
    if (car && digitsOnly(car).includes(digits)) return 4;
  }

  const combined = `${name}${route}${car}`;
  if (combined.includes(q)) return 5;
  if (digits.length >= 2 && digitsOnly(combined).includes(digits)) return 5;

  return -1;
}

export interface DriverSearchResult<T extends DriverSearchEntry> {
  /** 화면에 보여 줄 상위 matches (최대 limit명) */
  matches: T[];
  /** 조건에 맞는 전체 인원 */
  total: number;
}

/** 검색어로 기사 목록을 거른다. id 가 없는 항목(선택 불가)은 뺀다. */
export function searchDrivers<T extends DriverSearchEntry>(
  drivers: T[],
  rawQuery: string,
  limit = 8,
): DriverSearchResult<T> {
  if (!normalizeSearchText(rawQuery)) return { matches: [], total: 0 };
  const scored: { driver: T; score: number; index: number }[] = [];
  drivers.forEach((driver, index) => {
    if (!driver.id) return;
    const score = driverSearchScore(driver, rawQuery);
    if (score >= 0) scored.push({ driver, score, index });
  });
  scored.sort((a, b) => a.score - b.score || a.index - b.index);
  return {
    matches: scored.slice(0, Math.max(0, limit)).map((s) => s.driver),
    total: scored.length,
  };
}

/** '송준석 · 9500번 · 4559호' 형태의 선택 표시 문구 */
export function formatDriverLabel(driver: Pick<DriverSearchEntry, 'name' | 'route' | 'fixed_car'>): string {
  return [driver.name, driver.route, driver.fixed_car]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' · ');
}
