// 9500번 예상 근무·순번·휴무(배차표가 아직 없는 날짜) 단위 테스트 — sw v42
// 실행: node scripts/test-dispatch-forecast.mjs  (npm run test:forecast)
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-forecast');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/dispatchForecast.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { getHoliday } from '${join('src/lib/holidays.ts')}';`,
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

const mod = await import(pathToFileURL(outFile).href);
const {
  FORECAST_ROUTE,
  RING_ANCHOR_DATE,
  CYCLE_ANCHOR_DATE,
  BASE_RING_9500,
  OFF_GROUP_CARS_9500,
  WEEKEND_CUT_CARS_9500,
  FIXED_9500_DRIVERS,
  ring9500ForDate,
  forecastDayType,
  offGroupForDate,
  getDispatchForecast,
  hasConfirmedDispatchDate,
  getActiveForecast,
  formatForecastDetail,
  formatForecastBadge,
  SEED_DISPATCH,
  getHoliday,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(
    `${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`,
  );
}

// ── 1. 기준 상수 · 13대 순환링 ──────────────────────────────────────────
const EXPECTED_BASE = ['4602', '4536', '4566', '4603', '4516', '4574', '4591', '4585', '4559', '4707', '4590', '4721', '4541'];
check('1-1 순환링 기준일 2027-01-04', RING_ANCHOR_DATE === '2027-01-04' && CYCLE_ANCHOR_DATE === '2026-11-01');
check('1-2 기준 링 13대 = 실측 1/4 순서 그대로', JSON.stringify(BASE_RING_9500) === JSON.stringify(EXPECTED_BASE));
check('1-3 2027-01-04(기준일) 링 = BASE', JSON.stringify(ring9500ForDate('2027-01-04')) === JSON.stringify(EXPECTED_BASE));
check(
  '1-4 2027-01-03 링 = 하루 전(4칸 뒤) 순서 (4707 4590 4721 …)',
  JSON.stringify(ring9500ForDate('2027-01-03').slice(0, 4)) === JSON.stringify(['4707', '4590', '4721', '4541']),
  ring9500ForDate('2027-01-03').slice(0, 4).join(' '),
);
check(
  '1-5 2027-01-09 링 = 리포트 1/9 표 (4585 4559 4707 4590 4721 4541 4602 4536 4566 4603 4516 4574 4591)',
  JSON.stringify(ring9500ForDate('2027-01-09')) ===
    JSON.stringify(['4585', '4559', '4707', '4590', '4721', '4541', '4602', '4536', '4566', '4603', '4516', '4574', '4591']),
  ring9500ForDate('2027-01-09').join(' '),
);
check('1-6 매일 4칸 상승: 1/4→1/5 4559 가상순번 9→5', ring9500ForDate('2027-01-04').indexOf('4559') + 1 === 9 && ring9500ForDate('2027-01-05').indexOf('4559') + 1 === 5);
check('1-7 날짜 형식 오류 → null', ring9500ForDate('2027-13-40') === null && ring9500ForDate('') === null);
check('1-8 9500번 노선명', FORECAST_ROUTE === '9500번');

// ── 2. 휴무 조 · 요일/공휴일 판별 ────────────────────────────────────────
check('2-1 휴무 조 4개 · 차량 수 3/3/4/3', [0, 1, 2, 3].map((g) => OFF_GROUP_CARS_9500[g].length).join(',') === '3,3,4,3');
check('2-2 조 2 = 4559·4566·4574·4721', JSON.stringify(OFF_GROUP_CARS_9500[2]) === JSON.stringify(['4559', '4566', '4574', '4721']));
check('2-3 주말 감차 조 2 = 4559·4566·4574 (4721 운행)', JSON.stringify(WEEKEND_CUT_CARS_9500[2]) === JSON.stringify(['4559', '4566', '4574']));
check('2-4 조 0·1·3 감차 = 그 조 3대 전부', [0, 1, 3].every((g) => JSON.stringify(WEEKEND_CUT_CARS_9500[g]) === JSON.stringify(OFF_GROUP_CARS_9500[g])));
check('2-5 2026-11-01 = 조 0 휴무일', offGroupForDate('2026-11-01') === 0);
check('2-6 2027-01-02(토) = 조 2 휴무일', offGroupForDate('2027-01-02') === 2);
check('2-7 2027-01-06(수) = 조 2 휴무일', offGroupForDate('2027-01-06') === 2);
check('2-8 2027-01-04(월) = 조 0 휴무일', offGroupForDate('2027-01-04') === 0);
check('2-9 날짜 종류: 1/5 평일 · 1/9 주말 · 12/25 공휴일 · 1/1 공휴일', forecastDayType('2027-01-05') === 'weekday' && forecastDayType('2027-01-09') === 'weekend' && forecastDayType('2026-12-25') === 'holiday' && forecastDayType('2027-01-01') === 'holiday');
check('2-10 평일 공휴일(2027-05-05 어린이날) = holiday', forecastDayType('2027-05-05') === 'holiday' && Boolean(getHoliday('2027-05-05')));
check('2-11 토요일 공휴일(2027-05-01 근로자의 날) = weekend', forecastDayType('2027-05-01') === 'weekend');
check('2-12 26명 고정 기사 · 차량 13대 전부', Object.keys(FIXED_9500_DRIVERS).length === 26 && new Set(Object.values(FIXED_9500_DRIVERS).map((d) => d.car)).size === 13);
check(
  '2-13 26명 모두 자기 차량의 휴무 조와 같은 조',
  Object.entries(FIXED_9500_DRIVERS).every(([, d]) => OFF_GROUP_CARS_9500[d.group].includes(d.car)),
);
check(
  '2-14 차량별 오전/오후 기사 1명씩 (firstShift 서로 반대)',
  Object.values(
    Object.values(FIXED_9500_DRIVERS).reduce((acc, d) => {
      acc[`${d.car}`] = acc[`${d.car}`] || { 오전: 0, 오후: 0 };
      acc[`${d.car}`][d.firstShift] += 1;
      return acc;
    }, {}),
  ).every((c) => c.오전 === 1 && c.오후 === 1),
);

// ── 3. 실측 65일 데이터 대조 (work/dispatch-pattern-2m/dataset.json) ─────
const datasetPath = path.resolve(root, '..', 'work', 'dispatch-pattern-2m', 'dataset.json');
const dataset = existsSync(datasetPath) ? JSON.parse(readFileSync(datasetPath, 'utf8')) : null;
check('3-1 실측 dataset.json 로드 (65일)', Boolean(dataset) && Object.keys(dataset).length === 65, datasetPath);

const RESERVE_CARS = new Set(['4613', '4577', '4588']);
const HOLIDAY_KEYS = new Set(['2026-12-25', '2027-01-01']);

if (dataset) {
  const keys = Object.keys(dataset).sort();
  const isReduced = (key) => {
    const dow = new Date(`${key}T00:00:00Z`).getUTCDay();
    return dow === 0 || dow === 6 || HOLIDAY_KEYS.has(key);
  };

  // 3-2 평일 44/44 = 100% (정비로 예비차가 같은 자리에 들어온 11일은 그 자리만 와일드카드)
  let weekdayDays = 0;
  let weekdayMatch = 0;
  let reserveSubDays = 0;
  const weekdayMisses = [];
  keys.forEach((key) => {
    if (isReduced(key)) return;
    weekdayDays += 1;
    const ring = ring9500ForDate(key);
    const actual = dataset[key].am;
    const hasReserve = actual.some((car) => RESERVE_CARS.has(car));
    if (hasReserve) reserveSubDays += 1;
    const ok = actual.length === 13 && actual.every((car, i) => car === ring[i] || RESERVE_CARS.has(car));
    if (ok) weekdayMatch += 1;
    else weekdayMisses.push(key);
  });
  check('3-2 평일 44일 · 순환링 44/44 = 100% 일치', weekdayDays === 44 && weekdayMatch === 44, `${weekdayMatch}/${weekdayDays} ${weekdayMisses.join(',')}`);
  check('3-3 예비차 대체 11일도 같은 순번 자리 유지', reserveSubDays === 11, String(reserveSubDays));

  // 3-4 주말·공휴일 21일 감차 압축 백테스트: 정확 160/195 (82.1%) · ±1칸 195/195 (100%)
  let weekendDays = 0;
  let commonPairs = 0;
  let exactPairs = 0;
  let pm1Pairs = 0;
  keys.forEach((key) => {
    if (!isReduced(key)) return;
    weekendDays += 1;
    const ring = ring9500ForDate(key);
    const cut = WEEKEND_CUT_CARS_9500[offGroupForDate(key)];
    const predicted = ring.filter((car) => !cut.includes(car));
    const actual = dataset[key].am;
    predicted.forEach((car) => {
      const ai = actual.indexOf(car);
      if (ai < 0) return;
      commonPairs += 1;
      const diff = predicted.indexOf(car) - ai;
      if (diff === 0) exactPairs += 1;
      if (Math.abs(diff) <= 1) pm1Pairs += 1;
    });
  });
  check('3-4 주말·공휴일 21일 · 압축 10대 정확 160/195 = 82.1%', weekendDays === 21 && commonPairs === 195 && exactPairs === 160, `${exactPairs}/${commonPairs}`);
  check('3-5 주말·공휴일 ±1칸 195/195 = 100%', pm1Pairs === 195, `${pm1Pairs}/${commonPairs}`);
}

// ── 4. 송준석(4559호) 2027년 1월 검증 ─────────────────────────────────────
const song = (day) => getDispatchForecast('송준석', `2027-01-${String(day).padStart(2, '0')}`);
const expectSong = (day, shift, order, off, dayType) => {
  const f = song(day);
  return Boolean(f) && f.off === off && f.shift === shift && f.order === order && f.dayType === dayType && f.car === '4559';
};
check('4-1 송준석 = 4559호 · 조 2 · 첫 근무 오전', FIXED_9500_DRIVERS['송준석'].car === '4559' && FIXED_9500_DRIVERS['송준석'].group === 2 && FIXED_9500_DRIVERS['송준석'].firstShift === '오전');
check('4-2 1/2(토) 정기 휴무', expectSong(2, null, null, true, 'weekend'));
check('4-3 1/3(일) 오후 10번 (주말 ±1칸)', expectSong(3, '오후', 10, false, 'weekend'));
check('4-4 1/4(월) 오후 9번 (평일 확정)', expectSong(4, '오후', 9, false, 'weekday'));
check('4-5 1/5(화) 오후 5번 (평일 확정)', expectSong(5, '오후', 5, false, 'weekday'));
check('4-6 1/6(수) 정기 휴무', expectSong(6, null, null, true, 'weekday'));
check('4-7 1/7(목) 오전 10번 · 1/8(금) 오전 6번', expectSong(7, '오전', 10, false, 'weekday') && expectSong(8, '오전', 6, false, 'weekday'));
check('4-8 1/9(토) 오전 2번 (주말 ±1칸)', expectSong(9, '오전', 2, false, 'weekend'));
check('4-9 1/10(일) 정기 휴무', expectSong(10, null, null, true, 'weekend'));
check('4-10 1/11(월) 오후 7번 · 1/12(화) 오후 3번 · 1/13(수) 오후 12번', expectSong(11, '오후', 7, false, 'weekday') && expectSong(12, '오후', 3, false, 'weekday') && expectSong(13, '오후', 12, false, 'weekday'));
check('4-11 1/14(목) 정기 휴무', expectSong(14, null, null, true, 'weekday'));
check('4-12 1/16(토) 오전 10번 (주말 ±1칸)', expectSong(16, '오전', 10, false, 'weekend'));
check('4-13 1/17(일) 오전 7번 (주말 ±1칸)', expectSong(17, '오전', 7, false, 'weekend'));
check('4-14 1/30(토) 정기 휴무', expectSong(30, null, null, true, 'weekend'));
check('4-15 1/31(일) 오전 4번 (주말 ±1칸)', expectSong(31, '오전', 4, false, 'weekend'));
check('4-16 1/29(금) 오후 13번 (13대 전부 운행)', expectSong(29, '오후', 13, false, 'weekday'));

// 1월 전체: 평일 13대 · 주말 10대 · 휴무 8일(1/2·6·10·14·18·22·26·30)
let janWork = 0;
let janOff = 0;
let janWeekdayOrders = new Set();
let janWeekendMax = 0;
let janBad = [];
for (let day = 5; day <= 31; day += 1) {
  const f = song(day);
  if (!f) janBad.push(`1/${day} null`);
  else if (f.off) janOff += 1;
  else {
    janWork += 1;
    if (f.dayType === 'weekday') {
      janWeekdayOrders.add(f.order);
      if (f.order < 1 || f.order > 13) janBad.push(`1/${day} ${f.order}`);
    } else {
      janWeekendMax = Math.max(janWeekendMax, f.order);
      if (f.order < 1 || f.order > 10) janBad.push(`1/${day} ${f.order}`);
    }
  }
}
check('4-17 1/5~1/31: 근무 20일 · 휴무 7일', janWork === 20 && janOff === 7, `근무 ${janWork} · 휴무 ${janOff}`);
check('4-18 1/5~1/31: 주말 순번은 1~10 안', janWeekendMax > 0 && janWeekendMax <= 10 && janBad.length === 0, janBad.join(','));

// ── 5. 실측 1/1~1/4 배차와 기사별 대조 ──────────────────────────────────
if (dataset) {
  const compareDay = (key) => {
    const rec = dataset[key];
    const misses = [];
    Object.entries(FIXED_9500_DRIVERS).forEach(([name, d]) => {
      const f = getDispatchForecast(name, key);
      const amIdx = rec.amdrv.indexOf(name);
      const pmIdx = rec.pmdrv.indexOf(name);
      const actual = amIdx >= 0 ? { shift: '오전', order: amIdx + 1, car: rec.am[amIdx] } : pmIdx >= 0 ? { shift: '오후', order: pmIdx + 1, car: rec.pm[pmIdx] } : null;
      if (f.off) {
        if (actual && actual.car === d.car) misses.push(`${name}(휴무 예상·실제 ${actual.shift})`);
        return;
      }
      if (!actual || actual.shift !== f.shift || actual.order !== f.order || actual.car !== d.car) {
        misses.push(`${name}(예상 ${f.shift}${f.order}·실제 ${actual ? `${actual.shift}${actual.order}` : '미운행'})`);
      }
    });
    return misses;
  };
  check('5-1 1/1(신정) 26명 전원 일치', compareDay('2027-01-01').length === 0, compareDay('2027-01-01').join(', '));
  check('5-2 1/2(토) 25/26 (김성화만 개인 휴무로 미운행)', JSON.stringify(compareDay('2027-01-02')) === JSON.stringify(['김성화(예상 오전1·실제 미운행)']), compareDay('2027-01-02').join(', '));
  check('5-3 1/3(일) 25/26 (김대행만 개인 휴무로 미운행)', JSON.stringify(compareDay('2027-01-03')) === JSON.stringify(['김대행(예상 오전3·실제 미운행)']), compareDay('2027-01-03').join(', '));
  check('5-4 1/4(월) 25/26 (고해창만 개인 휴무로 미운행)', JSON.stringify(compareDay('2027-01-04')) === JSON.stringify(['고해창(예상 오전7·실제 미운행)']), compareDay('2027-01-04').join(', '));

  // 송준석 1/1~1/4 실측 그대로
  const s1 = getDispatchForecast('송준석', '2027-01-01');
  const s3 = getDispatchForecast('송준석', '2027-01-03');
  const s4 = getDispatchForecast('송준석', '2027-01-04');
  check('5-5 송준석 실측 4일: 1/1 오전 6 · 1/2 휴무 · 1/3 오후 10 · 1/4 오후 9', s1.shift === '오전' && s1.order === 6 && s1.dayType === 'holiday' && song(2).off && s3.shift === '오후' && s3.order === 10 && s4.shift === '오후' && s4.order === 9);
}

// ── 6. 4721호 기사(김석봉·나경채) 주말·공휴일 조 2 휴무일 처리 ─────────────
const kimWeekend = getDispatchForecast('김석봉', '2027-01-30'); // 토 · 조 2
const naWeekend = getDispatchForecast('나경채', '2027-01-30');
const kimWeekday = getDispatchForecast('김석봉', '2027-01-06'); // 수 · 조 2
const kimWork = getDispatchForecast('김석봉', '2027-01-31'); // 일 · 조 3 휴무 → 김석봉은 근무
check('6-1 김석봉 1/30(토·조2): 정기 휴무 + 운행 가능', kimWeekend.off && kimWeekend.operable === true && kimWeekend.car === '4721');
check('6-2 나경채 1/30(토·조2): 정기 휴무 + 운행 가능', naWeekend.off && naWeekend.operable === true);
check('6-3 평일 조 2 휴무일(1/6)은 운행 가능 표시 없음', kimWeekday.off && kimWeekday.operable === false);
check('6-4 상세 문구: 예상 · 정기 휴무 (운행 가능)', formatForecastDetail(kimWeekend) === '예상 · 정기 휴무 (운행 가능)', formatForecastDetail(kimWeekend));
check('6-5 배지: 휴 + 운행가능 (점선 off)', JSON.stringify(formatForecastBadge(kimWeekend)) === JSON.stringify({ main: '휴', sub: '운행가능', tone: 'off' }));
check('6-6 같은 날 4559 송준석은 4721이 아니라 자기 차가 감차돼 운행 가능 표시 없음', song(30).off && song(30).operable === false);
check('6-7 4721 김석봉 1/31(일·조3)은 근무 (오후 6번)', kimWork.off === false && kimWork.shift === '오후' && kimWork.order === 6, `${kimWork.shift}${kimWork.order}`);
check('6-8 1/30(토) 김석봉은 휴무라 순번 없음 · 4721 차량 순번만 존재', kimWeekend.order === null && kimWeekend.shift === null);

// ── 7. 문구·배지 포맷 ────────────────────────────────────────────────────
check('7-1 평일 상세: 예상 · 오후 5번 (평일 확정)', formatForecastDetail(song(5)) === '예상 · 오후 5번 (평일 확정)', formatForecastDetail(song(5)));
check('7-2 주말 상세: 예상 · 오전 2번 (주말 ±1칸)', formatForecastDetail(song(9)) === '예상 · 오전 2번 (주말 ±1칸)', formatForecastDetail(song(9)));
check('7-3 휴무 상세: 예상 · 정기 휴무', formatForecastDetail(song(6)) === '예상 · 정기 휴무', formatForecastDetail(song(6)));
check('7-4 공휴일 상세: 예상 · 오전 6번 (공휴일 ±1칸)', formatForecastDetail(getDispatchForecast('송준석', '2027-01-01')) === '예상 · 오전 6번 (공휴일 ±1칸)', formatForecastDetail(getDispatchForecast('송준석', '2027-01-01')));
check('7-5 배지 평일 오후: 오후5 (pm)', JSON.stringify(formatForecastBadge(song(5))) === JSON.stringify({ main: '오후5', tone: 'pm' }));
check('7-6 배지 평일 오전: 오전10 (am)', JSON.stringify(formatForecastBadge(song(7))) === JSON.stringify({ main: '오전10', tone: 'am' }));
check('7-7 배지 휴무: 휴 (off)', JSON.stringify(formatForecastBadge(song(6))) === JSON.stringify({ main: '휴', tone: 'off' }));
check('7-8 배지 최대 길이: 오후13 → 4글자', formatForecastBadge(song(29)).main.length <= 4);

// ── 8. 확정 배차표 우선 · 비고정/타 노선 null ─────────────────────────────
check('8-1 시드 배차표(12/29~1/4) 있는 날짜 = 확정', SEED_DISPATCH.dates && hasConfirmedDispatchDate(SEED_DISPATCH.dates, '2027-01-04') && hasConfirmedDispatchDate(SEED_DISPATCH.dates, '2026-12-29'));
check('8-2 시드에 없는 1/5 이후 = 확정 아님', !hasConfirmedDispatchDate(SEED_DISPATCH.dates, '2027-01-05') && !hasConfirmedDispatchDate(SEED_DISPATCH.dates, '2027-01-31'));
check('8-3 확정 날짜는 예상 null (확정 우선)', getActiveForecast('송준석', '2027-01-04', SEED_DISPATCH.dates, '2027-01-02') === null && getActiveForecast('송준석', '2027-01-02', SEED_DISPATCH.dates, '2027-01-02') === null);
check('8-4 미래·미게시 날짜는 예상 반환', getActiveForecast('송준석', '2027-01-06', SEED_DISPATCH.dates, '2027-01-02')?.off === true);
check('8-5 오늘(1/5)도 예상 표시', getActiveForecast('송준석', '2027-01-05', SEED_DISPATCH.dates, '2027-01-05')?.order === 5);
check('8-6 지난 날짜(1/4 이전·미게시)는 예상 없음', getActiveForecast('송준석', '2026-12-28', SEED_DISPATCH.dates, '2027-01-02') === null && getActiveForecast('송준석', '2026-11-03', [], '2027-01-02') === null);
check('8-7 dates 가 없거나 비어도 예상 계산', getActiveForecast('송준석', '2027-01-05', undefined, '2027-01-02')?.order === 5 && getActiveForecast('송준석', '2027-01-05', [], '2027-01-02')?.order === 5);
check('8-8 9500번 외 노선만 있는 날짜는 확정으로 보지 않음', hasConfirmedDispatchDate([{ key: '2027-01-05', routes: { '1000번': { route: '1000번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-05') === false);
check('8-9 data-dispatches 로 9500 이 아닌 날짜를 덮어도(9500 없음) 예상 유지', getActiveForecast('송준석', '2027-01-05', [{ key: '2027-01-05', routes: { '1400번': { route: '1400번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-02')?.order === 5);

const nonFixed = ['강신원', '허원', '이세주', '이철범', '한수홍', '김기세', '김종식', '홍길동', '', '관리자'];
check(
  '8-10 비고정·예비 기사 10명 → 예상 null (기존 동작 유지)',
  nonFixed.every((name) => getDispatchForecast(name, '2027-01-06') === null && getActiveForecast(name, '2027-01-06', SEED_DISPATCH.dates, '2027-01-02') === null),
);
check('8-11 타 노선 기사(예: 1000번)도 null', getDispatchForecast('김현', '2027-01-06') === null);
check('8-12 날짜 형식 오류 → null', getDispatchForecast('송준석', 'bad') === null && getDispatchForecast('송준석', '') === null);

// 26명 전원: 1/5~1/31 매일 예상이 나오고, 근무일 순번은 평일 1~13 / 주말 1~10
let allOk = true;
let detail = '';
Object.keys(FIXED_9500_DRIVERS).forEach((name) => {
  for (let day = 5; day <= 31; day += 1) {
    const key = `2027-01-${String(day).padStart(2, '0')}`;
    const f = getDispatchForecast(name, key);
    if (!f) {
      allOk = false;
      detail = `${name} ${key} null`;
      return;
    }
    if (f.off) continue;
    const max = f.dayType === 'weekday' ? 13 : 10;
    if (!f.order || f.order < 1 || f.order > max || !f.shift) {
      allOk = false;
      detail = `${name} ${key} ${f.shift} ${f.order}`;
    }
  }
});
check('8-13 26명 × 1/5~1/31 전부 예상 계산 · 순번 평일 1~13 / 주말·공휴일 1~10', allOk, detail);

// 같은 날 근무하는 기사들의 순번은 겹치지 않는다 (휴무 조 3~4대 제외)
let dupOk = true;
let dupDetail = '';
for (let day = 5; day <= 31; day += 1) {
  const key = `2027-01-${String(day).padStart(2, '0')}`;
  const seen = new Map();
  Object.keys(FIXED_9500_DRIVERS).forEach((name) => {
    const f = getDispatchForecast(name, key);
    if (!f || f.off) return;
    const slot = `${f.shift}|${f.order}|${f.car}`;
    if (seen.has(slot)) {
      dupOk = false;
      dupDetail = `${key} ${slot} ${seen.get(slot)}·${name}`;
    }
    seen.set(slot, name);
  });
  const working = [...seen.keys()].length;
  // 그날 휴무 조 차량의 기사는 휴무(평일은 대체 기사가 13대 전부 운행) → 조0·1·3은 26−6=20칸, 조2(4대)는 26−8=18칸
  const expected = offGroupForDate(key) === 2 ? 18 : 20;
  if (working !== expected) {
    dupOk = false;
    dupDetail = `${key} 근무칸 ${working} (기대 ${expected})`;
  }
}
check('8-14 날짜별 근무 칸 = 20칸(조2 휴무일 18칸) · 순번·차량 중복 없음', dupOk, dupDetail);

// ── 9. 소스 가드 (DB 쓰기 0건 · 화면 연결 · sw v42) ──────────────────────
const forecastSrc = readFileSync(path.join(root, 'src/lib/dispatchForecast.ts'), 'utf8');
check('9-1 순수 모듈: supabase/store/fetch/DB 접근 전혀 없음', !/supabase|\.from\(|fetch\(|XMLHttpRequest|localStorage|import .*store/i.test(forecastSrc), (forecastSrc.match(/supabase|\.from\(|fetch\(|localStorage/i) || [''])[0]);
const cardSrc = readFileSync(path.join(root, 'src/components/MyOffCalendarCard.tsx'), 'utf8');
check('9-2 캘린더 카드: getActiveForecast 로 예상 표시 (확정 배차표 있는 날짜는 null 처리)', cardSrc.includes("from '../lib/dispatchForecast'") && cardSrc.includes('getActiveForecast(driverName') && cardSrc.includes('formatForecastDetail(') && cardSrc.includes('formatForecastBadge('));
check('9-3 캘린더 카드: 확정 배지(정기·휴무)는 예상 없는 날에만 그대로 유지', cardSrc.includes('if (forecast) {') && cardSrc.includes("} else if (info.regular) {") && cardSrc.includes("} else if (info.dispatchOff) {"));
check('9-4 캘린더 카드: 예상 배지는 점선 클래스(off-badge forecast) · 범례 예상(점선)', cardSrc.includes('off-badge forecast ${fb.tone}') && cardSrc.includes('예상(점선)') && cardSrc.includes('forecast-dot'));
check('9-5 캘린더 카드: DB·스토어 직접 호출 없음', !/supabase|store\.|fetch\(|\.from\(/i.test(cardSrc));
check('9-6 캘린더 카드: 확정 휴무(3근1휴 정기)는 예상 날짜에 중복 표시하지 않음', cardSrc.includes('forecast ? { ...info, regular: false } : info') && cardSrc.includes('selForecast ? { ...selInfo, regular: false } : selInfo'));
const cssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
check('9-7 CSS: 예상 배지 점선 테두리 + 오전·오후·휴 색 + 범례 점선', cssSrc.includes('.off-badge.forecast {') && cssSrc.includes('border: 1px dashed currentColor') && cssSrc.includes('.off-badge.forecast.am') && cssSrc.includes('.off-badge.forecast.pm') && cssSrc.includes('.off-badge.forecast.off') && cssSrc.includes('.legend-dot.forecast-dot'));
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('9-8 sw.js 캐시 manibus-shell-v42', swSrc.includes("const CACHE_NAME = 'manibus-shell-v42'"));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
check('9-9 package.json test:forecast 스크립트', pkg.scripts && pkg.scripts['test:forecast'] === 'node scripts/test-dispatch-forecast.mjs');

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
