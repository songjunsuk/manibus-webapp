// 9500·1000·1500·1400번 예상 근무·순번·휴무(배차표가 아직 없는 날짜) 단위 테스트 — sw v44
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
  FORECAST_ROUTES,
  FORECAST_ROUTE_CONFIGS,
  BASE_RING_1000,
  BASE_RING_1500,
  BASE_RING_1400,
  RING_1000_LEGACY_BEFORE,
  OFF_GROUP_CARS_1000,
  WEEKEND_CUT_CARS_1000,
  OFF_GROUP_CARS_1500,
  WEEKEND_CUT_CARS_1500,
  OFF_GROUP_CARS_1400,
  WEEKEND_CUT_CARS_1400,
  FIXED_1000_DRIVERS,
  FIXED_1500_DRIVERS,
  FIXED_1400_DRIVERS,
  ringForRoute,
  ring1000ForDate,
  ring1500ForDate,
  ring1400ForDate,
  forecastRouteForDriver,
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

// ── 9. 소스 가드 (DB 쓰기 0건 · 화면 연결 · sw v44) ──────────────────────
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
check('9-8 sw.js 캐시 manibus-shell-v55', swSrc.includes("const CACHE_NAME = 'manibus-shell-v55'"));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
check('9-9 package.json test:forecast 스크립트', pkg.scripts && pkg.scripts['test:forecast'] === 'node scripts/test-dispatch-forecast.mjs');

// ── 10. 1000·1500·1400번 노선 설정 · 고정 기사 명단 ───────────────────────
const otherPath = path.resolve(root, '..', 'work', 'dispatch-pattern-other-routes', 'raw', 'dataset.json');
const otherDataset = existsSync(otherPath) ? JSON.parse(readFileSync(otherPath, 'utf8')) : null;
check('10-1 1000·1500·1400 실측 dataset.json 로드 (65일)', Boolean(otherDataset) && Object.keys(otherDataset).length === 65, otherPath);

check('10-2 기준 링 1000번 14대 = 실측 1/4 순서', JSON.stringify(BASE_RING_1000) === JSON.stringify(['4595', '4601', '4548', '1439', '4515', '4589', '4784', '4587', '4609', '4569', '4527', '4579', '4502', '4578']) && BASE_RING_1000.length === 14);
check('10-3 기준 링 1500번 15대 = 실측 1/4 순서', JSON.stringify(BASE_RING_1500) === JSON.stringify(['4575', '4558', '4709', '4518', '4517', '4614', '4708', '4565', '1674', '1673', '4586', '4570', '4599', '4540', '4576']) && BASE_RING_1500.length === 15);
check('10-4 기준 링 1400번 15대 = 실측 1/4 순서', JSON.stringify(BASE_RING_1400) === JSON.stringify(['4719', '4758', '4740', '4547', '4738', '4561', '4744', '4726', '4759', '4742', '1677', '4743', '4732', '1694', '4718']) && BASE_RING_1400.length === 15);
check(
  '10-5 노선별 평일/주말 대수: 9500 13/10 · 1000 14/12 · 1500 15/12 · 1400 15/11',
  [['9500번', 13, 10], ['1000번', 14, 12], ['1500번', 15, 12], ['1400번', 15, 11]].every(([route, wd, we]) => {
    const cfg = FORECAST_ROUTE_CONFIGS[route];
    return cfg.weekdayCars === wd && cfg.weekendCars === we && cfg.baseRing.length === wd;
  }),
);
check(
  '10-6 하루 회전 칸: 9500 +4 · 1000 +9 · 1500 +11 · 1400 +11 (기준일 공통 2027-01-04)',
  FORECAST_ROUTE_CONFIGS['9500번'].ringStep === 4 && FORECAST_ROUTE_CONFIGS['1000번'].ringStep === 9 && FORECAST_ROUTE_CONFIGS['1500번'].ringStep === 11 && FORECAST_ROUTE_CONFIGS['1400번'].ringStep === 11 && FORECAST_ROUTES.every((r) => FORECAST_ROUTE_CONFIGS[r].baseRing.length > 0),
);
const r1000Before = ring1000ForDate('2026-12-23');
const r1000After = ring1000ForDate('2026-12-24');
const shift23 = BASE_RING_1000.indexOf(r1000Before[0]);
const shift24 = BASE_RING_1000.indexOf(r1000After[0]);
check(
  '10-7 1000번 12/23→12/24 하루만 +10칸 회전 (그 뒤 1/4→1/5은 +9칸)',
  RING_1000_LEGACY_BEFORE === '2026-12-24' && (shift24 - shift23 + 14) % 14 === 10 && (BASE_RING_1000.indexOf(ring1000ForDate('2027-01-05')[0]) - BASE_RING_1000.indexOf(ring1000ForDate('2027-01-04')[0]) + 14) % 14 === 9,
  `${shift23}→${shift24}`,
);
const otherGroupTables = {
  '9500번': OFF_GROUP_CARS_9500,
  '1000번': OFF_GROUP_CARS_1000,
  '1500번': OFF_GROUP_CARS_1500,
  '1400번': OFF_GROUP_CARS_1400,
};
const otherCutTables = {
  '9500번': WEEKEND_CUT_CARS_9500,
  '1000번': WEEKEND_CUT_CARS_1000,
  '1500번': WEEKEND_CUT_CARS_1500,
  '1400번': WEEKEND_CUT_CARS_1400,
};
check(
  '10-8 휴무 조 4개 노선 모두 조 0~3 · 차량 중복 없음 · 합계 = 차량 수 (1000 4/4/3/3 · 1500 4/3/4/4 · 1400 4/4/4/3)',
  [['1000번', '4,4,3,3'], ['1500번', '4,3,4,4'], ['1400번', '4,4,4,3']].every(([route, sizes]) => {
    const groups = otherGroupTables[route];
    const all = [0, 1, 2, 3].flatMap((g) => [...groups[g]]);
    const base = route === '1000번' ? BASE_RING_1000 : route === '1400번' ? BASE_RING_1400 : BASE_RING_1500;
    return [0, 1, 2, 3].map((g) => groups[g].length).join(',') === sizes && new Set(all).size === all.length && all.length === base.length && all.every((car) => base.includes(car));
  }),
);
check(
  '10-9 주말 감차 목록: 모두 그 조 차량 안 · 1000 2대 · 1500 3대(조1은 전부) · 1400 4대(조3은 3대)',
  ['1000번', '1500번', '1400번'].every((route) => {
    const groups = otherGroupTables[route];
    const cuts = otherCutTables[route];
    return [0, 1, 2, 3].every((g) => cuts[g].every((car) => groups[g].includes(car)));
  }) &&
    [0, 1, 2, 3].every((g) => WEEKEND_CUT_CARS_1000[g].length === 2 && WEEKEND_CUT_CARS_1500[g].length === (g === 1 ? 3 : 3) && WEEKEND_CUT_CARS_1400[g].length === (g === 3 ? 3 : 4)),
);
const otherDriverTables = {
  '9500번': FIXED_9500_DRIVERS,
  '1000번': FIXED_1000_DRIVERS,
  '1500번': FIXED_1500_DRIVERS,
  '1400번': FIXED_1400_DRIVERS,
};
const perCar = (drivers) =>
  Object.values(drivers).reduce((acc, d) => {
    acc[d.car] = acc[d.car] || { 오전: 0, 오후: 0 };
    acc[d.car][d.firstShift] += 1;
    return acc;
  }, {});
check(
  '10-10 반영 기사 수: 9500 26명 · 1000 28명(14대×2) · 1500 29명(박세영 제외) · 1400 19명',
  Object.keys(FIXED_9500_DRIVERS).length === 26 && Object.keys(FIXED_1000_DRIVERS).length === 28 && Object.keys(FIXED_1500_DRIVERS).length === 29 && Object.keys(FIXED_1400_DRIVERS).length === 19,
);
check(
  '10-11 1000·1500·1400 모든 기사가 자기 차량의 휴무 조와 같은 조',
  ['1000번', '1500번', '1400번'].every((route) => Object.entries(otherDriverTables[route]).every(([, d]) => otherGroupTables[route][d.group].includes(d.car))),
);
check(
  '10-12 1000 14대·1500 14대는 차량별 오전/오후 1명씩(1500 4599는 이창원 1명), 1400 포함 차량도 최대 2명',
  Object.values(perCar(FIXED_1000_DRIVERS)).length === 14 && Object.values(perCar(FIXED_1000_DRIVERS)).every((c) => c.오전 === 1 && c.오후 === 1) && Object.values(perCar(FIXED_1500_DRIVERS)).every((c) => c.오전 <= 1 && c.오후 <= 1 && c.오전 + c.오후 >= 1) && Object.values(perCar(FIXED_1500_DRIVERS)).filter((c) => c.오전 + c.오후 === 1).length === 1 && Object.values(perCar(FIXED_1400_DRIVERS)).every((c) => c.오전 <= 1 && c.오후 <= 1 && c.오전 + c.오후 >= 1),
);
const allDriverNames = Object.keys(otherDriverTables).flatMap((r) => Object.keys(otherDriverTables[r]));
check('10-13 네 노선 고정 기사 이름 중복 없음 (' + allDriverNames.length + '명)', new Set(allDriverNames).size === allDriverNames.length);

// ── 11. 1000·1500·1400 실측 65일 대조 (평일 100% + 주말 ±1칸) ─────────────
const OTHER_ROUTE_KEY = { '1000번': '1000', '1400번': '1400', '1500번': '1500' };
const OTHER_NAME_FIX = { 이광현: '이광헌', 김윤: '김운', 이종윤: '이종운', 김지헌: '김지현', 홍순현: '홍순헌', 이홍희: '이흥희', 백승렬: '백승련' };
const normOtherName = (name) => OTHER_NAME_FIX[name] ?? name;
const OTHER_HOLIDAYS = new Set(['2026-12-25', '2027-01-01']);
const OTHER_RESERVE = { '1000번': new Set(['4588', '4577']), '1400번': new Set(['4577', '4613']), '1500번': new Set(['4577', '4588']) };
const otherDayKeys = otherDataset ? Object.keys(otherDataset).sort() : [];
function otherSlots(route, dateKey, shift) {
  const rows = otherDataset[dateKey][OTHER_ROUTE_KEY[route]].rows;
  const prefix = shift === '오전' ? 'am' : 'pm';
  return Object.keys(rows)
    .filter((k) => k.startsWith(prefix))
    .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
    .map((k) => {
      const rawCar = rows[k].car;
      const car = route === '1400번' && rawCar === '4752' ? '4732' : rawCar;
      return { car, driver: normOtherName(rows[k].driver) };
    });
}
const otherIsReduced = (key) => {
  const dow = new Date(`${key}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6 || OTHER_HOLIDAYS.has(key);
};
function otherWeekdayBacktest(route, windowStart) {
  let days = 0, dayOk = 0, slots = 0, slotOk = 0, subDays = 0;
  otherDayKeys.forEach((key) => {
    if (otherIsReduced(key)) return;
    if (windowStart && key < windowStart) return;
    days += 1;
    const ring = ringForRoute(route, key);
    const actual = otherSlots(route, key, '오전').map((s) => s.car);
    if (actual.some((car) => OTHER_RESERVE[route].has(car))) subDays += 1;
    let dayGood = actual.length === ring.length;
    ring.forEach((car, i) => {
      slots += 1;
      const ok = i < actual.length && (actual[i] === car || OTHER_RESERVE[route].has(actual[i]));
      if (ok) slotOk += 1;
      else dayGood = false;
    });
    if (dayGood) dayOk += 1;
  });
  return { days, dayOk, slots, slotOk, subDays };
}
function otherWeekendBacktest(route, windowStart) {
  let days = 0, rows = 0, exact = 0, pm1 = 0, dayExact = 0, dayPm1 = 0;
  otherDayKeys.forEach((key) => {
    if (!otherIsReduced(key)) return;
    if (windowStart && key < windowStart) return;
    days += 1;
    const ring = ringForRoute(route, key);
    const offGroup = offGroupForDate(key);
    const cut = otherCutTables[route][offGroup];
    const roster = ring.filter((car) => !cut.includes(car));
    const actual = otherSlots(route, key, '오전').map((s) => s.car);
    let dr = 0, de = 0, dp = 0;
    roster.forEach((car, pi) => {
      const ai = actual.indexOf(car);
      if (ai < 0) return;
      const diff = pi - ai;
      dr += 1; rows += 1;
      if (diff === 0) { de += 1; exact += 1; }
      if (Math.abs(diff) <= 1) { dp += 1; pm1 += 1; }
    });
    if (dr > 0 && de === dr) dayExact += 1;
    if (dr > 0 && dp === dr) dayPm1 += 1;
  });
  return { days, rows, exact, pm1, dayExact, dayPm1 };
}
if (otherDataset) {
  const wd1000 = otherWeekdayBacktest('1000번');
  check('11-1 1000번 평일 44일 · 순환링 616/616 = 100% (예비차 대체 16칸 포함)', wd1000.days === 44 && wd1000.slots === 616 && wd1000.slotOk === 616 && wd1000.dayOk === 44, `${wd1000.slotOk}/${wd1000.slots} · ${wd1000.dayOk}/${wd1000.days}`);
  const we1000 = otherWeekendBacktest('1000번');
  check(
    '11-2 1000번 주말·공휴일 21일 · 감차 압축 정확 210/237 = 88.6% · ±1칸 234/237 = 98.7%',
    we1000.days === 21 && we1000.rows === 237 && we1000.exact === 210 && we1000.pm1 === 234 && we1000.dayExact === 12 && we1000.dayPm1 === 19,
    `${we1000.exact}/${we1000.rows} (${((we1000.exact / we1000.rows) * 100).toFixed(1)}%) · ±1 ${we1000.pm1}/${we1000.rows} (${((we1000.pm1 / we1000.rows) * 100).toFixed(1)}%)`,
  );
  const wd1500 = otherWeekdayBacktest('1500번');
  check('11-3 1500번 평일 44일 · 순환링 660/660 = 100% (예비차 대체 17칸 포함)', wd1500.days === 44 && wd1500.slots === 660 && wd1500.slotOk === 660 && wd1500.dayOk === 44, `${wd1500.slotOk}/${wd1500.slots} · ${wd1500.dayOk}/${wd1500.days}`);
  const we1500 = otherWeekendBacktest('1500번');
  check(
    '11-4 1500번 주말·공휴일 21일 · 감차 압축 정확 205/241 = 85.1% · ±1칸 241/241 = 100%',
    we1500.days === 21 && we1500.rows === 241 && we1500.exact === 205 && we1500.pm1 === 241 && we1500.dayExact === 14 && we1500.dayPm1 === 21,
    `${we1500.exact}/${we1500.rows} (${((we1500.exact / we1500.rows) * 100).toFixed(1)}%) · ±1 ${we1500.pm1}/${we1500.rows}`,
  );
  const wd1400 = otherWeekdayBacktest('1400번', '2026-11-17');
  check('11-5 1400번 (11/17~1/4) 평일 33일 · 슬롯 일치 482/495 = 97.4% (4752≡4732·예비차 대체 포함)', wd1400.days === 33 && wd1400.slots === 495 && wd1400.slotOk === 482 && wd1400.subDays === 7, `${wd1400.slotOk}/${wd1400.slots} = ${((wd1400.slotOk / wd1400.slots) * 100).toFixed(1)}%`);
  const we1400 = otherWeekendBacktest('1400번', '2026-11-17');
  check(
    '11-6 1400번 (11/17~1/4) 주말 16일 · 감차 압축 정확 141/168 = 83.9% · ±1칸 167/168 = 99.4%',
    we1400.days === 16 && we1400.rows === 168 && we1400.exact === 141 && we1400.pm1 === 167 && we1400.dayExact === 11 && we1400.dayPm1 === 15,
    `${we1400.exact}/${we1400.rows} (${((we1400.exact / we1400.rows) * 100).toFixed(1)}%) · ±1 ${we1400.pm1}/${we1400.rows} (${((we1400.pm1 / we1400.rows) * 100).toFixed(1)}%)`,
  );
  // 1/5~1/31 분석 산출물(forecast_20270105_0131.json)과 링·휴무조 차량 대조 (81일)
  const fcPath = path.resolve(root, '..', 'work', 'dispatch-pattern-other-routes', 'forecast_20270105_0131.json');
  const fc = existsSync(fcPath) ? JSON.parse(readFileSync(fcPath, 'utf8')) : null;
  let fcDays = 0, fcRingOk = 0, fcGroupOk = 0;
  if (fc) {
    ['1000번', '1400번', '1500번'].forEach((route) => {
      fc.routes[OTHER_ROUTE_KEY[route]].forEach((row) => {
        fcDays += 1;
        if (JSON.stringify(ringForRoute(route, row.date)) === JSON.stringify(row.ring)) fcRingOk += 1;
        const offGroup = offGroupForDate(row.date);
        const expected = [...otherGroupTables[route][offGroup]].filter((car) => ringForRoute(route, row.date).includes(car)).sort();
        const got = [...row.offgroup_buses].sort();
        if (JSON.stringify(expected) === JSON.stringify(got)) fcGroupOk += 1;
      });
    });
  }
  check('11-7 1/5~1/31 27일 × 3노선 = 81일 분석 산출물과 순환링·휴무조 차량 100% 일치', fcDays === 81 && fcRingOk === 81 && fcGroupOk === 81, `${fcRingOk}/81 ring · ${fcGroupOk}/81 group`);
}

// 1/5~1/31: 포함 기사 전원 예상 계산 · 순번 범위 · 슬롯 중복 없음
const OTHER_JAN_DAYS = Array.from({ length: 27 }, (_, i) => `2027-01-${String(i + 5).padStart(2, '0')}`);
['1000번', '1500번', '1400번'].forEach((route, idx) => {
  const drivers = otherDriverTables[route];
  const cfg = FORECAST_ROUTE_CONFIGS[route];
  let ok = true, detail = '', maxWeekend = 0;
  OTHER_JAN_DAYS.forEach((key) => {
    const seen = new Set();
    Object.keys(drivers).forEach((name) => {
      const f = getDispatchForecast(name, key, route);
      if (!f || f.route !== route) { ok = false; detail = `${name} ${key} null`; return; }
      if (f.off) return;
      const max = f.dayType === 'weekday' ? cfg.weekdayCars : cfg.weekendCars + (route === '1400번' ? 1 : 0);
      if (f.dayType !== 'weekday') maxWeekend = Math.max(maxWeekend, f.order);
      if (!f.order || f.order < 1 || f.order > max || !f.shift) { ok = false; detail = `${name} ${key} ${f.shift} ${f.order}`; }
      const slot = `${f.shift}|${f.order}|${f.car}`;
      if (seen.has(slot)) { ok = false; detail = `${key} 중복 ${slot} ${name}`; }
      seen.add(slot);
    });
  });
  check(
    `11-${8 + idx} ${route} 1/5~1/31 ${Object.keys(drivers).length}명 전원 예상 · 순번 범위(평일 1~${cfg.weekdayCars}, 주말 1~${cfg.weekendCars + (route === '1400번' ? 1 : 0)}) · 슬롯 중복 없음`,
    ok && maxWeekend <= cfg.weekendCars + (route === '1400번' ? 1 : 0),
    detail || `max weekend ${maxWeekend}`,
  );
});

// ── 12. 1/1~1/4 최신 배차 대조 · null 가드 · 노선 안전장치 ────────────────
function compareLatestDispatch(route, dateKey) {
  const am = otherSlots(route, dateKey, '오전');
  const pm = otherSlots(route, dateKey, '오후');
  const drivers = otherDriverTables[route];
  const stat = { exact: 0, pm1: 0, absent: 0, mismatch: 0, total: 0, detail: [] };
  Object.keys(drivers).forEach((name) => {
    const f = getDispatchForecast(name, dateKey, route);
    stat.total += 1;
    if (!f) { stat.mismatch += 1; stat.detail.push(`${name}:null`); return; }
    const ai = am.findIndex((s) => s.driver === name);
    const pi = pm.findIndex((s) => s.driver === name);
    const actual = ai >= 0 ? { shift: '오전', order: ai + 1 } : pi >= 0 ? { shift: '오후', order: pi + 1 } : null;
    if (f.off) {
      if (!actual) stat.exact += 1;
      else { stat.mismatch += 1; stat.detail.push(`${name}:휴무 예상·실제 ${actual.shift}${actual.order}`); }
      return;
    }
    if (!actual) { stat.absent += 1; stat.detail.push(`${name}:absent`); return; }
    if (actual.shift === f.shift && actual.order === f.order) stat.exact += 1;
    else if (actual.shift === f.shift && Math.abs(actual.order - f.order) <= 1) { stat.pm1 += 1; stat.detail.push(`${name}:±1`); }
    else { stat.mismatch += 1; stat.detail.push(`${name}:${f.shift}${f.order}→${actual.shift}${actual.order}`); }
  });
  return stat;
}
if (otherDataset) {
  const latestRows = [
    ['1000번', '2027-01-01', 24, 0, 4],
    ['1000번', '2027-01-02', 24, 0, 4],
    ['1000번', '2027-01-03', 25, 0, 3],
    ['1000번', '2027-01-04', 28, 0, 0],
    ['1500번', '2027-01-01', 28, 0, 1],
    ['1500번', '2027-01-02', 28, 0, 1],
    ['1500번', '2027-01-03', 20, 7, 2],
    ['1500번', '2027-01-04', 29, 0, 0],
    ['1400번', '2027-01-01', 18, 0, 1],
    ['1400번', '2027-01-02', 19, 0, 0],
    ['1400번', '2027-01-03', 7, 8, 4],
    ['1400번', '2027-01-04', 18, 0, 1],
  ];
  latestRows.forEach(([route, key, ex, pm1, absent], i) => {
    const s = compareLatestDispatch(route, key);
    check(
      `12-${i + 1} ${route} ${key} 최신 배차: 일치 ${ex} · ±1 ${pm1} · 대체(미운행) ${absent} · 불일치 0`,
      s.total === ex + pm1 + absent && s.exact === ex && s.pm1 === pm1 && s.absent === absent && s.mismatch === 0,
      `exact ${s.exact}/${s.total} · ±1 ${s.pm1} · absent ${s.absent} · mismatch ${s.mismatch} ${s.detail.filter((d) => !d.endsWith(':absent') && !d.endsWith(':±1')).join(',')}`,
    );
  });
}
check(
  '12-13 박세영(1500번, 12/17까지) → 예상 null (노선 지정/미지정 모두)',
  getDispatchForecast('박세영', '2027-01-06', '1500번') === null && getDispatchForecast('박세영', '2027-01-06') === null && forecastRouteForDriver('박세영', '1500번') === null && getActiveForecast('박세영', '2027-01-06', SEED_DISPATCH.dates, '2027-01-02', '1500번') === null,
);
const excluded1400 = ['이용석', '손혜연', '김병두', '최민혁', '이우관', '이건희', '박수성', '유송현', '조용길', '강부근', '이준표'];
check(
  '12-14 1400번 재검증 제외 11명(fit <85%) → 예상 null (추측 없음)',
  excluded1400.every((name) => getDispatchForecast(name, '2027-01-06', '1400번') === null && getDispatchForecast(name, '2027-01-06') === null),
);
const spPool = ['신채완', '김봉석', '이영호', '주정호', '정재현', '김운', '김종식', '김성태', '이태훈', '구태준', '김효철', '박동환', '박영하', '김병훈', '신범준', '이일석', '김태훈', '최현호', '이수동', '주득균', '한흥석', '배주영', '고효식', '추성호', '김제학', '박태민', '이남희', '임경환', '조현수', '김현'];
check(
  '12-15 세 노선 SP·예비 풀 기사 30명 → 예상 null (고정 기사 아님)',
  spPool.every((name) => getDispatchForecast(name, '2027-01-06') === null),
);
check(
  '12-16 노선 자동 판별: 송준석→9500 · 이창수→1000 · 박희철/박철희→1500 · 추교안→1400',
  forecastRouteForDriver('송준석') === '9500번' && forecastRouteForDriver('이창수') === '1000번' && forecastRouteForDriver('박희철') === '1500번' && forecastRouteForDriver('박철희') === '1500번' && forecastRouteForDriver('추교안') === '1400번' && forecastRouteForDriver('이창수', '1000번') === '1000번',
);
check(
  '12-17 타 노선 route 를 주면 그 노선 기사가 아니므로 null (동명이인·오지정 안전)',
  getDispatchForecast('송준석', '2027-01-05', '1000번') === null && getDispatchForecast('이창수', '2027-01-05', '9500번') === null && getDispatchForecast('이창수', '2027-01-05', '1400번') === null && getDispatchForecast('박희철', '2027-01-05', '1000번') === null && getActiveForecast('이창수', '2027-01-05', SEED_DISPATCH.dates, '2027-01-02', '9500번') === null,
);
check(
  '12-18 노선별 확정 배차표 우선: 시드 1/4(4개 노선 확정) → 새 노선 기사도 예상 null, 1/5 → 예상 반환',
  ['이창수', '박희철', '추교안'].every((name) => getActiveForecast(name, '2027-01-04', SEED_DISPATCH.dates, '2027-01-02') === null && getActiveForecast(name, '2027-01-05', SEED_DISPATCH.dates, '2027-01-02') !== null),
);
check(
  '12-19 노선별 확정 판정 독립: 1000번만 확정된 날 1000 기사는 null·9500 기사는 예상, 9500번만 확정된 날 1000 기사는 예상',
  getActiveForecast('이창수', '2027-01-05', [{ key: '2027-01-05', routes: { '1000번': { route: '1000번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-02') === null &&
    getActiveForecast('송준석', '2027-01-05', [{ key: '2027-01-05', routes: { '1000번': { route: '1000번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-02')?.order === 5 &&
    getActiveForecast('이창수', '2027-01-05', [{ key: '2027-01-05', routes: { '9500번': { route: '9500번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-02')?.route === '1000번' &&
    hasConfirmedDispatchDate([{ key: '2027-01-05', routes: { '1400번': { route: '1400번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-05', '1400번') === true &&
    hasConfirmedDispatchDate([{ key: '2027-01-05', routes: { '1400번': { route: '1400번', reserve: '', offDuty: [], notes: [], shifts: {} } } }], '2027-01-05', '1500번') === false,
);
check('12-20 새 노선도 지난 날짜 예상 없음 · 날짜 형식 오류 null', ['이창수', '박희철', '추교안'].every((name) => getActiveForecast(name, '2027-01-04', undefined, '2027-01-05') === null && getDispatchForecast(name, 'bad') === null) && ring1000ForDate('bad') === null && ring1500ForDate('') === null && ring1400ForDate('2027-13-40') === null);

// ── 13. 새 노선 문구·배지 · 캘린더 연결 ──────────────────────────────────
const f1000 = (name, date) => getDispatchForecast(name, date, '1000번');
const f1500 = (name, date) => getDispatchForecast(name, date, '1500번');
const f1400 = (name, date) => getDispatchForecast(name, date, '1400번');
check('13-1 1000번 이창수(1439·조2) 1/5 오전 9번 · 1/6 정기 휴무 · 1/7 오후 5번 · 1/8 오후 10번', f1000('이창수', '2027-01-05').shift === '오전' && f1000('이창수', '2027-01-05').order === 9 && f1000('이창수', '2027-01-06').off === true && f1000('이창수', '2027-01-07').shift === '오후' && f1000('이창수', '2027-01-07').order === 5 && f1000('이창수', '2027-01-08').shift === '오후' && f1000('이창수', '2027-01-08').order === 10);
check('13-2 1000번 상세·배지: 1/5 "예상 · 오전 9번 (평일 확정)" · 오전9(am), 1/6 "예상 · 정기 휴무" · 휴(off)', formatForecastDetail(f1000('이창수', '2027-01-05')) === '예상 · 오전 9번 (평일 확정)' && JSON.stringify(formatForecastBadge(f1000('이창수', '2027-01-05'))) === JSON.stringify({ main: '오전9', tone: 'am' }) && formatForecastDetail(f1000('이창수', '2027-01-06')) === '예상 · 정기 휴무' && JSON.stringify(formatForecastBadge(f1000('이창수', '2027-01-06'))) === JSON.stringify({ main: '휴', tone: 'off' }));
const huiOperable = f1000('이흥희', '2027-01-23');
const leeOff = f1000('이영인', '2027-01-23');
check('13-3 1000번 주말 조3(1/23): 4515 이흥희 정기 휴무 + 운행 가능 / 4502 이영인 정기 휴무(감차)', huiOperable.off && huiOperable.operable === true && huiOperable.car === '4515' && formatForecastDetail(huiOperable) === '예상 · 정기 휴무 (운행 가능)' && JSON.stringify(formatForecastBadge(huiOperable)) === JSON.stringify({ main: '휴', sub: '운행가능', tone: 'off' }) && leeOff.off && leeOff.operable === false, `${huiOperable.operable}/${leeOff.operable}`);
check('13-4 1000번 주말 상세 문구: 이창수 1/9 "예상 · 오후 1번 (주말 ±1칸)" · 공휴일 아님', formatForecastDetail(f1000('이창수', '2027-01-09')) === '예상 · 오후 1번 (주말 ±1칸)' && f1000('이창수', '2027-01-09').dayType === 'weekend' && f1000('이창수', '2027-01-09').certainty === 'pm1');
check('13-5 1500번: 박희철 1/5 정기 휴무 · 1/6 오전 3번 · 이창원 1/5 오전 2번 · 정영석 1/10 정기 휴무 + 운행 가능(4708)', f1500('박희철', '2027-01-05').off === true && f1500('박희철', '2027-01-06').shift === '오전' && f1500('박희철', '2027-01-06').order === 3 && f1500('이창원', '2027-01-05').shift === '오전' && f1500('이창원', '2027-01-05').order === 2 && f1500('정영석', '2027-01-10').off === true && f1500('정영석', '2027-01-10').operable === true && f1500('옥현우', '2027-01-16').operable === false && f1500('구재훈', '2027-01-16').operable === true);
check('13-6 1400번: 추교안 1/5 오전 15번 · 1/6 정기 휴무 · 김대환 1/5 정기 휴무 · 1/6 오후 7번 · 김영석 1/8 정기 휴무 · 이세훈 1/23(조3) 정기 휴무·운행 가능 없음', f1400('추교안', '2027-01-05').shift === '오전' && f1400('추교안', '2027-01-05').order === 15 && f1400('추교안', '2027-01-06').off === true && f1400('김대환', '2027-01-05').off === true && f1400('김대환', '2027-01-06').shift === '오후' && f1400('김대환', '2027-01-06').order === 7 && f1400('김영석', '2027-01-08').off === true && f1400('이세훈', '2027-01-23').off === true && f1400('이세훈', '2027-01-23').operable === false);
check('13-7 예상 결과에 route 포함 (9500/1000/1500/1400)', getDispatchForecast('송준석', '2027-01-05').route === '9500번' && f1000('이창수', '2027-01-05').route === '1000번' && f1500('박희철', '2027-01-05').route === '1500번' && f1400('추교안', '2027-01-05').route === '1400번');
check('13-8 캘린더 카드: 기사 프로필 노선(profile.route)과 편성 오버라이드를 getActiveForecast 에 전달', cardSrc.includes('getActiveForecast(driverName, ds, dates, today, profile.route, rosterOverrides)') && cardSrc.includes('getActiveForecast(driverName, selected, dates, today, profile.route, rosterOverrides)'));
check('13-9 노선별 예상 대상 노선 수 = 4개 · 모두 FORECAST_ROUTE_CONFIGS 에 존재', FORECAST_ROUTES.length === 4 && FORECAST_ROUTES.every((r) => Boolean(FORECAST_ROUTE_CONFIGS[r])));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
