// 공휴일(법정공휴일 · 근로자의 날 · 대체공휴일) 자동 생성 + 공식 확인값 단위 테스트
// 실행: node scripts/test-holidays.mjs  (npm run test:holidays)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-holidays');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/holidays.ts')}';`,
  ].join('\n'),
);

await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  logLevel: 'silent',
});

const {
  getHoliday,
  countHolidaysInMonth,
  holidaysForYear,
  hasOfficialTable,
  FIXED_SOLAR_HOLIDAYS,
  LUNAR_AND_SUBSTITUTE_BY_YEAR,
} = await import(pathToFileURL(outFile).href);

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) {
    pass += 1;
    console.log(`PASS ${name}${detail ? ' :: ' + detail : ''}`);
  } else {
    fail += 1;
    console.log(`FAIL ${name}${detail ? ' :: ' + detail : ''}`);
  }
}

// 1) 2027년 공식 월력요항: 관공서 공휴일(대체공휴일 포함) 24일
const y2027 = holidaysForYear(2027);
check('1-1 2027년 공휴일 24일', y2027.length === 24, String(y2027.length));
check('1-2 2027-01-01 신정', getHoliday('2027-01-01')?.name === '신정');
check('1-3 2027-02-06~09 설날 연휴 + 대체', ['2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09']
  .every((d) => !!getHoliday(d)) && getHoliday('2027-02-09')?.kind === 'substitute');
check('1-4 2027-03-01 삼일절', getHoliday('2027-03-01')?.name === '삼일절');
check('1-5 2027-05-01 근로자의 날', getHoliday('2027-05-01')?.kind === 'labor');
check('1-6 2027-05-03 대체공휴일(노동절)', getHoliday('2027-05-03')?.name === '대체공휴일 (노동절)');
check('1-7 2027-05-05 어린이날 / 05-13 부처님오신날', !!getHoliday('2027-05-05') && !!getHoliday('2027-05-13'));
check('1-8 2027-06-06 현충일 (대체 없음 → 06-07 없음)', !!getHoliday('2027-06-06') && !getHoliday('2027-06-07'));
check('1-9 2027-07-17 제헌절 / 07-19 대체', !!getHoliday('2027-07-17') && getHoliday('2027-07-19')?.kind === 'substitute');
check('1-10 2027-08-15 광복절 / 08-16 대체', !!getHoliday('2027-08-15') && getHoliday('2027-08-16')?.kind === 'substitute');
check('1-11 2027-09-14~16 추석 연휴', ['2027-09-14', '2027-09-15', '2027-09-16'].every((d) => !!getHoliday(d)));
check('1-12 2027-10-03 개천절 / 10-04 대체, 10-09 한글날 / 10-11 대체',
  !!getHoliday('2027-10-03') && !!getHoliday('2027-10-04') && !!getHoliday('2027-10-09') && !!getHoliday('2027-10-11'));
check('1-13 2027-12-25 성탄절 / 12-27 대체', !!getHoliday('2027-12-25') && getHoliday('2027-12-27')?.kind === 'substitute');
check('1-14 2027년 월별 공휴일 수', JSON.stringify([1, 2, 3, 5, 6, 7, 8, 9, 10, 12].map((m) => countHolidaysInMonth(2027, m))) === '[1,4,1,4,1,2,2,3,4,2]',
  JSON.stringify([1, 2, 3, 5, 6, 7, 8, 9, 10, 12].map((m) => countHolidaysInMonth(2027, m))));
check('1-15 2027년 공휴일 날짜 중복 없음', new Set(y2027.map((h) => h.date)).size === y2027.length);

// 2) 2026년 12월
check('2-1 2026-12-25 성탄절', getHoliday('2026-12-25')?.name === '성탄절');
check('2-2 2026년 12월 공휴일 1일', countHolidaysInMonth(2026, 12) === 1);
check('2-3 2027-01-01(금)은 신정만, 01-02~03 없음', !!getHoliday('2027-01-01') && !getHoliday('2027-01-02'));

// 3) 2028년 이후: 양력 고정 공휴일은 연도와 상관없이 자동 생성
[2028, 2029, 2030, 2035].forEach((y) => {
  const list = holidaysForYear(y);
  check(`3-${y} 양력 고정 공휴일 ${FIXED_SOLAR_HOLIDAYS.length}일 자동 생성`,
    list.length === FIXED_SOLAR_HOLIDAYS.length && FIXED_SOLAR_HOLIDAYS.every((f) => getHoliday(`${y}-${String(f.month).padStart(2, '0')}-${String(f.day).padStart(2, '0')}`)),
    list.map((h) => h.date.slice(5)).join(','));
});
check('3-5 2028년에는 아직 공식 표 없음(음력·대체 없음)', hasOfficialTable(2028) === false && holidaysForYear(2028).every((h) => h.source === 'solar'));
check('3-6 2027-05-01은 근로자의 날(절수당 대표 날짜)', getHoliday('2027-05-01')?.short === '근로자');

// 4) 공식 확인값 표 구조 점검 (연도별 이어 붙이기용)
check('4-1 표는 연도 키 숫자 + 공식 확인값', Object.keys(LUNAR_AND_SUBSTITUTE_BY_YEAR).every((k) => /^\d{4}$/.test(k)));
check('4-2 2027 표 14줄(음력 7 + 대체 7)', LUNAR_AND_SUBSTITUTE_BY_YEAR[2027].length === 14, String(LUNAR_AND_SUBSTITUTE_BY_YEAR[2027].length));
check('4-3 표의 모든 날짜가 그 해로 시작', Object.entries(LUNAR_AND_SUBSTITUTE_BY_YEAR).every(([y, rows]) => rows.every((r) => r.date.startsWith(`${y}-`))));

rmSync(tempDir, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fail} passed`);
if (fail > 0) process.exit(1);
