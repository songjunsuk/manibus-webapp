// 자동 다음 날 전환 · 정류장별 운행 차량 배치 경계값 단위 테스트
// 실행: npm run test:auto  (node scripts/test-auto-advance.mjs)
// 규칙: 오늘 배차의 자동 전환 시각 = min(마지막 회차 양재(회차지) 출발 + 2시간, 24:00)
//       → 같은 날 안에서는 양재 출발 + 2시간까지 오늘 유지, 자정을 넘기면 실제 시계 날짜를 따른다.
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/date.ts')}';`,
    `export * from '${join('src/lib/activeBuses.ts')}';`,
    `export * from '${join('src/lib/voice.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { buildMyDatesForDriver } from '${join('src/data/seedStore.ts')}';`,
    `export { applyOfficial9500ToDispatch } from '${join('src/data/official9500.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
    `export { createLocalStore, countLeavesForDate } from '${join('src/lib/store/localStore.ts')}';`,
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
  resolveAutoDisplayDate,
  lastTripEndMinutes,
  lastTripTurnaroundDepMinutes,
  lastTurnaroundDepOf,
  autoAdvanceAtMinutes,
  AUTO_ADVANCE_AFTER_LAST_DEP_MINUTES,
  AUTO_ADVANCE_DAY_END_MINUTES,
  parseTripRange,
  formatClockMinutes,
  collectRouteTrips,
  collectActiveBuses,
  stageForDistance,
  stageForTurnDistance,
  stageAnnouncement,
  cleanVoiceName,
  SEED_DISPATCH,
  buildMyDatesForDriver,
  applyOfficial9500ToDispatch,
  ROUTES,
  createLocalStore,
  countLeavesForDate,
  daysUntilKey,
  LEAVE_CANCEL_MIN_DAYS,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const pad = (n) => String(n).padStart(2, '0');
const dt = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi, 0, 0);

// ── 1. 송준석 12/30 (오전 3번 · 1회차 05:30~07:40 양재출발 · 부평 09:10 / 2회차 09:50~12:10 양재출발 · 부평 13:40) ──
//    실제 앱과 같은 경로: 9500번 평일 공식 시간표(양재 도착·부평 도착) 보강본
const song = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석').myDates;
const songAt = (h, mi) => resolveAutoDisplayDate(song, dt(2026, 12, 30, h, mi));
check('1-1 12:09 → 12/30 유지', songAt(12, 9).key === '2026-12-30' && songAt(12, 9).autoAdvanced === false, JSON.stringify(songAt(12, 9)));
check('1-2 12:10 (2회차 양재 출발) → 아직 12/30 유지', songAt(12, 10).key === '2026-12-30' && songAt(12, 10).autoAdvanced === false, JSON.stringify(songAt(12, 10)));
check('1-2b 13:39 → 12/30 유지', songAt(13, 39).key === '2026-12-30' && songAt(13, 39).autoAdvanced === false, JSON.stringify(songAt(13, 39)));
check(
  '1-2c 13:40 (부평 도착) → 새 규칙에서는 아직 12/30 유지 (양재 출발 12:10 + 2시간 = 14:10 전환)',
  songAt(13, 40).key === '2026-12-30' && songAt(13, 40).autoAdvanced === false && songAt(13, 40).advanceAtMinutes === 14 * 60 + 10,
  JSON.stringify(songAt(13, 40)),
);
check('1-2d 14:09 (양재 출발 + 2시간 1분 전) → 12/30 유지', songAt(14, 9).key === '2026-12-30' && songAt(14, 9).autoAdvanced === false, JSON.stringify(songAt(14, 9)));
check('1-2e 14:10 (마지막 회차 양재 출발 12:10 + 2시간) → 12/31 자동 전환', songAt(14, 10).key === '2026-12-31' && songAt(14, 10).autoAdvanced === true, JSON.stringify(songAt(14, 10)));
check('1-3 23:29 → 12/31 자동 전환', songAt(23, 29).key === '2026-12-31' && songAt(23, 29).autoAdvanced === true, JSON.stringify(songAt(23, 29)));
check('1-4 05:30 (1회차 출발) → 12/30', songAt(5, 30).key === '2026-12-30', JSON.stringify(songAt(5, 30)));
check('1-5 09:09 (1회차 종료 후·2회차 전) → 12/30', songAt(9, 9).key === '2026-12-30', JSON.stringify(songAt(9, 9)));
check('1-6 마지막 종료 시각 13:40 = 820분 (trips 문자열 끝 = 부평 도착)', lastTripEndMinutes(song.find((d) => d.key === '2026-12-30')) === 13 * 60 + 40);
check(
  '1-6b 자동 전환 기준은 trips 끝(부평 도착 13:40)이 아니라 마지막 회차 양재 출발 12:10 = 730분 (+2시간 = 850분)',
  lastTripTurnaroundDepMinutes(song.find((d) => d.key === '2026-12-30')) === 12 * 60 + 10 &&
    autoAdvanceAtMinutes(song.find((d) => d.key === '2026-12-30')) === 14 * 60 + 10 &&
    AUTO_ADVANCE_AFTER_LAST_DEP_MINUTES === 120 && AUTO_ADVANCE_DAY_END_MINUTES === 1440,
  JSON.stringify({ dep: song.find((d) => d.key === '2026-12-30')?.lastTurnaroundDep, advanceAt: autoAdvanceAtMinutes(song.find((d) => d.key === '2026-12-30')) }),
);
check('1-7 송준석 12/30 trips = 1회차 05:30~09:10, 2회차 09:50~13:40', JSON.stringify(song.find((d) => d.key === '2026-12-30')?.trips) === JSON.stringify(['1회차 05:30~09:10', '2회차 09:50~13:40']), JSON.stringify(song.find((d) => d.key === '2026-12-30')?.trips));
check('1-8 송준석 12/31 trips = 1회차 08:30~12:20, 2회차 없음', JSON.stringify(song.find((d) => d.key === '2026-12-31')?.trips) === JSON.stringify(['1회차 08:30~12:20', '2회차 없음']), JSON.stringify(song.find((d) => d.key === '2026-12-31')?.trips));
check('1-9 12/31 12:19 → 12/31 유지', resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 19)).key === '2026-12-31', JSON.stringify(resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 19))));
check(
  '1-9b 송준석 12/31: 양재 출발 10:50 + 2시간 = 12:50 전환 (12:49까지 12/31 유지)',
  resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 49)).key === '2026-12-31' &&
    resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 49)).autoAdvanced === false &&
    resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 50)).key === '2027-01-01' &&
    resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 50)).autoAdvanced === true &&
    autoAdvanceAtMinutes(song.find((d) => d.key === '2026-12-31')) === 12 * 60 + 50,
  JSON.stringify(resolveAutoDisplayDate(song, dt(2026, 12, 31, 12, 50))),
);
// 1/1(신정 휴일 배차표): 06번 오전 1회차 07:05~09:20(양재 출발 09:20) → 11:20 전환 (사용자 요청 예시)
check(
  '1-10 송준석 1/1: 양재 출발 09:20 → 11:19까지 1/1 유지 · 11:20부터 1/2(휴무) 자동 전환',
  lastTripTurnaroundDepMinutes(song.find((d) => d.key === '2027-01-01')) === 9 * 60 + 20 &&
    autoAdvanceAtMinutes(song.find((d) => d.key === '2027-01-01')) === 11 * 60 + 20 &&
    resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 19)).key === '2027-01-01' &&
    resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 19)).autoAdvanced === false &&
    resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 20)).key === '2027-01-02' &&
    resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 20)).autoAdvanced === true,
  JSON.stringify({ at1119: resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 19)), at1120: resolveAutoDisplayDate(song, dt(2027, 1, 1, 11, 20)) }),
);

// ── 2. 24:30 야간 회차 기사 (예: 4회차 22:40~24:30) ──────────────
const nightDays = [
  { key: '2026-12-30', label: '12/30', dow: '수', type: '오후', route: '9500번', order: '07', car: '4541호', trips: ['1회차 10:00~12:10', '2회차 14:00~16:00', '3회차 18:00~20:00', '4회차 22:40~24:30'] },
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오후', route: '9500번', order: '05', car: '4541호', trips: ['4회차 22:40~24:30'] },
];
const nightAt = (h, mi) => resolveAutoDisplayDate(nightDays, dt(2026, 12, 30, h, mi));
check('2-1 24:30 표기 → 1470분 계산', parseTripRange('4회차 22:40~24:30')?.end === 24 * 60 + 30, String(parseTripRange('4회차 22:40~24:30')?.end));
check('2-2 23:29 야간 근무 중 → 12/30 당일 유지', nightAt(23, 29).key === '2026-12-30' && nightAt(23, 29).autoAdvanced === false, JSON.stringify(nightAt(23, 29)));
check('2-3 23:59 야간 근무 중 → 12/30 당일 유지', nightAt(23, 59).key === '2026-12-30' && nightAt(23, 59).autoAdvanced === false, JSON.stringify(nightAt(23, 59)));
check('2-4 22:39 (4회차 출발 전) → 12/30', nightAt(22, 39).key === '2026-12-30', JSON.stringify(nightAt(22, 39)));
check(
  '2-5 양재 출발 24:30 + 2시간(26:30)은 자정 24:00(1440분)에서 끊음 → 23:59까지 당일 유지',
  autoAdvanceAtMinutes(nightDays[0]) === 1440 && nightAt(23, 59).advanceAtMinutes === 1440,
  String(autoAdvanceAtMinutes(nightDays[0])),
);
check(
  '2-6 자정 후 00:10 → 어제(12/30) 배차를 끌고 오지 않고 실제 시계 날짜 12/31로 자연 전환',
  resolveAutoDisplayDate(nightDays, dt(2026, 12, 31, 0, 10)).key === '2026-12-31' &&
    resolveAutoDisplayDate(nightDays, dt(2026, 12, 31, 0, 10)).autoAdvanced === false &&
    resolveAutoDisplayDate(nightDays, dt(2026, 12, 31, 0, 10)).today === '2026-12-31',
  JSON.stringify(resolveAutoDisplayDate(nightDays, dt(2026, 12, 31, 0, 10))),
);
// 마지막 회차 양재 출발 23:30 → 01:30(+2시간)이지만 24:00 자정 전환
const dep2330Days = [
  { key: '2026-12-30', label: '12/30', dow: '수', type: '오후', route: '9500번', order: '09', car: '4559호', trips: ['3회차 17:50~20:10', '4회차 21:50~23:30'], lastTurnaroundDep: '23:30' },
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오전', route: '9500번', order: '01', car: '4559호', trips: ['1회차 05:00~06:50'] },
];
check(
  '2-7 양재 출발 23:30 → 전환 시각은 24:00(1440분) · 23:59까지 당일 유지 · 다음 날 00:01은 새 날짜',
  autoAdvanceAtMinutes(dep2330Days[0]) === 1440 &&
    resolveAutoDisplayDate(dep2330Days, dt(2026, 12, 30, 23, 59)).key === '2026-12-30' &&
    resolveAutoDisplayDate(dep2330Days, dt(2026, 12, 30, 23, 59)).autoAdvanced === false &&
    resolveAutoDisplayDate(dep2330Days, dt(2026, 12, 31, 0, 1)).key === '2026-12-31' &&
    resolveAutoDisplayDate(dep2330Days, dt(2026, 12, 31, 0, 1)).autoAdvanced === false,
  JSON.stringify({ adv: autoAdvanceAtMinutes(dep2330Days[0]), after: resolveAutoDisplayDate(dep2330Days, dt(2026, 12, 31, 0, 1)) }),
);
// 자정을 넘겨 적힌 양재 출발(00:10 = 24:10) → 02:10이지만 24:00 자정 전환
const dep0010Days = [
  { key: '2026-12-30', label: '12/30', dow: '수', type: '오후', route: '9500번', order: '09', car: '4559호', trips: ['4회차 22:35~24:10'], lastTurnaroundDep: '24:10' },
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오전', route: '9500번', order: '01', car: '4559호', trips: ['1회차 05:00~06:50'] },
];
check(
  '2-8 양재 출발 00:10(자정 넘김 = 24:10) → 전환 시각 24:00 · 23:59 당일 유지 · 00:01 새 날짜 · lastTurnaroundDepOf 가 24:10 으로 보정',
  lastTurnaroundDepOf([{ start: '22:35', end: '00:10' }]) === '24:10' &&
    lastTurnaroundDepOf([{ start: '22:35', end: '24:10' }]) === '24:10' &&
    autoAdvanceAtMinutes(dep0010Days[0]) === 1440 &&
    resolveAutoDisplayDate(dep0010Days, dt(2026, 12, 30, 23, 59)).key === '2026-12-30' &&
    resolveAutoDisplayDate(dep0010Days, dt(2026, 12, 31, 0, 1)).key === '2026-12-31',
  JSON.stringify({ dep: lastTurnaroundDepOf([{ start: '22:35', end: '00:10' }]), adv: autoAdvanceAtMinutes(dep0010Days[0]) }),
);
// 가장 흔한 경우: 양재 출발 09:20 → 11:20 전환
const dep0920Days = [
  { key: '2027-01-01', label: '1/1', dow: '금', type: '오전', route: '9500번', order: '06', car: '4559호', trips: ['1회차 07:05~09:20', '2회차 없음'], lastTurnaroundDep: '09:20' },
  { key: '2027-01-02', label: '1/2', dow: '토', type: '휴무', route: '9500번', order: '-', car: '-', trips: [] },
];
check(
  '2-9 양재 출발 09:20 → 11:19까지 1/1 유지 · 11:20부터 1/2 자동 전환',
  autoAdvanceAtMinutes(dep0920Days[0]) === 11 * 60 + 20 &&
    resolveAutoDisplayDate(dep0920Days, dt(2027, 1, 1, 11, 19)).key === '2027-01-01' &&
    resolveAutoDisplayDate(dep0920Days, dt(2027, 1, 1, 11, 20)).key === '2027-01-02' &&
    resolveAutoDisplayDate(dep0920Days, dt(2027, 1, 1, 11, 20)).autoAdvanced === true,
  JSON.stringify(resolveAutoDisplayDate(dep0920Days, dt(2027, 1, 1, 11, 20))),
);

// ── 3. 휴무 / 종료 시각 없음 → 오늘 유지 ─────────────────────────
const offDays = [
  { key: '2026-12-30', label: '12/30', dow: '수', type: '휴무', route: '9500번', order: '-', car: '-', trips: [] },
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오전', route: '9500번', order: '01', car: '4559호', trips: ['1회차 05:00~07:10'] },
];
check('3-1 오늘 휴무 → 23:59에도 12/30 유지', resolveAutoDisplayDate(offDays, dt(2026, 12, 30, 23, 59)).key === '2026-12-30');
const noEndDays = [
  { key: '2026-12-30', label: '12/30', dow: '수', type: '오전', route: '9500번', order: '01', car: '4559호', trips: ['1회차 08:30', '2회차 없음'] },
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오전', route: '9500번', order: '01', car: '4559호', trips: ['1회차 05:00~07:10'] },
];
check('3-2 회차 종료 시각 없음 → 23:59에도 12/30 유지', resolveAutoDisplayDate(noEndDays, dt(2026, 12, 30, 23, 59)).key === '2026-12-30' && lastTripEndMinutes(noEndDays[0]) === null && autoAdvanceAtMinutes(noEndDays[0]) === null);
check('3-3 오늘 배차 없음 → 다음 배차일', resolveAutoDisplayDate(song, dt(2026, 12, 28, 12, 0)).key === '2026-12-29');
check('3-4 휴무 → 자동 전환 시각 없음(null) · 23:59까지 당일 유지', autoAdvanceAtMinutes(offDays[0]) === null && resolveAutoDisplayDate(offDays, dt(2026, 12, 30, 23, 59)).autoAdvanced === false);

// ── 4. 150명 전 기사 계정: 각자 본인 trips 마지막 회차 end 기준 ──
const driverNames = new Set();
SEED_DISPATCH.dates.forEach((day) => {
  SEED_DISPATCH.routeOrder.forEach((route) => {
    const rd = day.routes[route];
    if (!rd) return;
    ['오전', '오후'].forEach((shift) => (rd.shifts[shift]?.rows ?? []).forEach((row) => driverNames.add(row.driver)));
    rd.offDuty.forEach((n) => driverNames.add(n));
  });
  day.spOffDuty.forEach((n) => driverNames.add(n));
});
let perDriverOk = 0;
let perDriverFail = [];
let midnightDriversKept = 0;
let dayDriversAdvanced = 0;
let offDriversKept = 0;
driverNames.forEach((name) => {
  const myDates = name === '송준석' ? song : buildMyDatesForDriver(name);
  const todayDay = myDates.find((d) => d.key === '2026-12-30');
  const nextDay = myDates.find((d) => d.key > '2026-12-30');
  const advanceAt = autoAdvanceAtMinutes(todayDay);
  if (!todayDay) {
    perDriverFail.push(`${name}:12/30 없음`);
    return;
  }
  let ok = true;
  if (todayDay.type === '휴무' || advanceAt === null) {
    // 휴무·회차 시각 없음 → 23:59에도 오늘 유지
    const r = resolveAutoDisplayDate(myDates, dt(2026, 12, 30, 23, 59));
    ok = r.key === '2026-12-30' && r.autoAdvanced === false;
    if (ok) offDriversKept += 1;
  } else if (advanceAt >= 1440) {
    // 양재 출발 + 2시간이 자정을 넘김 → 24:00 자정 전환: 23:59까지는 당일 유지
    const r = resolveAutoDisplayDate(myDates, dt(2026, 12, 30, 23, 59));
    ok = r.key === '2026-12-30' && r.autoAdvanced === false;
    if (ok) midnightDriversKept += 1;
  } else if (nextDay) {
    const before = resolveAutoDisplayDate(myDates, new Date(2026, 11, 30, Math.floor((advanceAt - 1) / 60), (advanceAt - 1) % 60));
    const atEnd = resolveAutoDisplayDate(myDates, new Date(2026, 11, 30, Math.floor(advanceAt / 60), advanceAt % 60));
    ok = before.key === '2026-12-30' && atEnd.key === nextDay.key && atEnd.autoAdvanced === true;
    if (ok) dayDriversAdvanced += 1;
  } else {
    // 다음 날 배차 데이터가 없으면 당일 유지
    const r = resolveAutoDisplayDate(myDates, dt(2026, 12, 30, 23, 59));
    ok = r.key === '2026-12-30' && r.autoAdvanced === false;
  }
  if (ok) perDriverOk += 1;
  else perDriverFail.push(name);
});
check(
  '4-1 150명 전 기사 계정 각자 마지막 회차 양재 출발 + 2시간(자정 상한) 기준 동작',
  driverNames.size === 150 && perDriverOk === 150,
  `accounts=${driverNames.size} ok=${perDriverOk} midnightKept=${midnightDriversKept} dayAdvanced=${dayDriversAdvanced} offKept=${offDriversKept} fail=${perDriverFail.slice(0, 8).join(',')}`,
);
const leeCheolBeom = buildMyDatesForDriver('이철범');
check(
  '4-2 이철범(9500번 오후 4회차 23:00~24:30 · 양재 출발 24:30 → +2시간은 자정 상한 24:00) 23:29 → 당일 유지',
  autoAdvanceAtMinutes(leeCheolBeom.find((d) => d.key === '2026-12-30')) === 1440 &&
    resolveAutoDisplayDate(leeCheolBeom, dt(2026, 12, 30, 23, 29)).key === '2026-12-30',
  JSON.stringify(leeCheolBeom.find((d) => d.key === '2026-12-30')?.trips),
);
const leeSooDong = buildMyDatesForDriver('이수동');
check(
  '4-3 다른 기사(이수동 9500번 오전 1회차 05:00~08:25, 2회차 09:10~13:00 · 양재 출발 11:30) 본인 회차로 생성·13:30 전환',
  JSON.stringify(leeSooDong.find((d) => d.key === '2026-12-30')?.trips) === JSON.stringify(['1회차 05:00~08:25', '2회차 09:10~13:00']) &&
    autoAdvanceAtMinutes(leeSooDong.find((d) => d.key === '2026-12-30')) === 13 * 60 + 30 &&
    resolveAutoDisplayDate(leeSooDong, dt(2026, 12, 30, 13, 29)).key === '2026-12-30' &&
    resolveAutoDisplayDate(leeSooDong, dt(2026, 12, 30, 13, 30)).key === '2026-12-31',
  JSON.stringify({ trips: leeSooDong.find((d) => d.key === '2026-12-30')?.trips, dep: leeSooDong.find((d) => d.key === '2026-12-30')?.lastTurnaroundDep }),
);
// 1500·1400·1000번(9500 공식 시간표 없는 노선)도 trip.end(회차지 출발) + 2시간으로 같은 규칙
const otherRouteDep = buildMyDatesForDriver('이창수').find((d) => d.key === '2026-12-30');
check(
  '4-4 타 노선(1000번 이창수 5회차 23:20~24:30): lastTurnaroundDep 24:30 → 전환 시각 자정 상한 24:00',
  otherRouteDep?.route === '1000번' && otherRouteDep?.lastTurnaroundDep === '24:30' && autoAdvanceAtMinutes(otherRouteDep) === 1440,
  JSON.stringify({ route: otherRouteDep?.route, trips: otherRouteDep?.trips, dep: otherRouteDep?.lastTurnaroundDep }),
);

// ── 5. 정류장별 운행 차량 배치 (2026-12-30 23:30 기준) ────────────
const day30 = SEED_DISPATCH.dates.find((d) => d.key === '2026-12-30');
check('5-0 formatClockMinutes(1470)=24:30', formatClockMinutes(1470) === '24:30', formatClockMinutes(1470));
let totalActive = 0;
const byRoute = {};
SEED_DISPATCH.routeOrder.forEach((route) => {
  const trips = collectRouteTrips(day30, route);
  const data = ROUTES[route];
  const buses = collectActiveBuses(trips, 23 * 60 + 30, data.upStops, data.downStops, []);
  byRoute[route] = buses.map((b) => `${b.car}·${b.seq}번·${b.direction}·stop${b.stopIndex}·node${b.nodeIndex}`);
  totalActive += buses.length;
  check(
    `5-1 ${route} 23:30 운행 차량 위치 매핑 (실정차 stopIndex·전체 노드 nodeIndex) · 미정차 칸 포함`,
    buses.length > 0 &&
      buses.every(
        (b) =>
          b.stopIndex >= 0 &&
          b.stopIndex < (b.direction === 'up' ? data.upStops : data.downStops).filter((s) => s.stops).length &&
          b.nodeIndex >= 0 &&
          b.nodeIndex < (b.direction === 'up' ? data.upStops : data.downStops).length,
      ),
    `${buses.length}대 ${byRoute[route].join(' | ')}`,
  );
});
check('5-2 4개 노선 합계 17대 (23:30) — 9500번 오후 2회차 7대가 23:50~25:40까지 부평 복귀 중', totalActive === 17, String(totalActive));
const b9500 = collectActiveBuses(collectRouteTrips(day30, '9500번'), 23 * 60 + 30, ROUTES['9500번'].upStops, ROUTES['9500번'].downStops, []);
check(
  '5-3 9500번 23:30 = 7대 (01~03 하행 복귀, 04·05번 양재 정류소 대기, 06·07번 상행)',
  b9500.length === 7 &&
    ['01','02','03'].every((seq) => b9500.some((b) => b.seq === seq && b.direction === 'down' && b.legFrac > 0 && b.legFrac < 1)) &&
    b9500.some((b) => b.seq === '04' && b.direction === 'down' && b.legFrac === 0 && b.stopIndex === 0) &&
    b9500.some((b) => b.car === '4590호' && b.seq === '05' && b.direction === 'down' && b.legFrac === 0 && b.stopIndex === 0) &&
    b9500.some((b) => b.car === '4721호' && b.seq === '06' && b.direction === 'up') &&
    b9500.some((b) => b.car === '4541호' && b.seq === '07' && b.direction === 'up'),
  JSON.stringify(b9500.map((b) => ({ car: b.car, seq: b.seq, dir: b.direction, p: Number(b.progress.toFixed(3)), leg: Number(b.legFrac.toFixed(2)), stop: b.stopIndex }))),
);

// ── 6. 시간표 기준 06:00 운행 차량 ────────────────────────────────
const up9500 = ROUTES['9500번'].upStops;
const down9500 = ROUTES['9500번'].downStops;
const b1030 = collectActiveBuses(collectRouteTrips(day30, '9500번'), 10 * 60 + 30, up9500, down9500, []);
const onNonStop = b1030.filter((b) => !(b.direction === 'up' ? up9500 : down9500)[b.nodeIndex].stops);
check(
  '5-4 9500번 10:30 미정차 노드(고촌IC~반포대교남단)에 차량 배지가 개별 매핑됨',
  onNonStop.length > 0 &&
    onNonStop.every((b) => (b.direction === 'up' ? up9500 : down9500)[b.nodeIndex].kind === 'nonStop') &&
    new Set(onNonStop.map((b) => `${b.direction}:${b.nodeIndex}`)).size === onNonStop.length,
  `${onNonStop.length}대 ` + onNonStop.map((b) => `${b.car}:${b.direction}:node${b.nodeIndex}:${(b.direction === 'up' ? up9500 : down9500)[b.nodeIndex].name}`).join(' | '),
);
check(
  '5-5 음성 2단계 거리 구간: 단속카메라 300m(180~380m) → 잠시 후(≤120m) / 회전·갈림길 500m(300m 초과~650m) → 잠시 후(≤300m)',
  stageForDistance(380) === '300' &&
    stageForDistance(300) === '300' &&
    stageForDistance(180) === '300' &&
    stageForDistance(179) === null &&
    stageForDistance(120) === 'soon' &&
    stageForDistance(0) === 'soon' &&
    stageForDistance(121) === null &&
    stageForDistance(500) === null &&
    stageForDistance(550) === null &&
    stageForTurnDistance(650) === '500' &&
    stageForTurnDistance(500) === '500' &&
    stageForTurnDistance(301) === '500' &&
    stageForTurnDistance(300) === 'soon' &&
    stageForTurnDistance(120) === 'soon' &&
    stageForTurnDistance(0) === 'soon' &&
    stageForTurnDistance(651) === null &&
    stageForTurnDistance(1100) === null,
  `cam ${[380, 300, 180, 179, 120, 121, 500].map((d) => `${d}:${stageForDistance(d)}`).join(' ')} | turn ${[650, 500, 301, 300, 120, 0, 651, 1100].map((d) => `${d}:${stageForTurnDistance(d)}`).join(' ')}`,
);
const allLines = [
  stageAnnouncement('계산역', 'stop', '300'),
  stageAnnouncement('계산역', 'stop', 'soon'),
  stageAnnouncement('고촌IC', 'waypoint', '300'),
  stageAnnouncement('고촌IC', 'waypoint', 'soon'),
];
check(
  '5-6 음성 멘트: 실정차 정류장 2단계 짧은 문구 / 미정차 구간 통과, 좌·우회전 추측 없음',
  allLines[0] === '300미터 후, 계산역입니다.' &&
    allLines[1] === '잠시 후, 계산역입니다.' &&
    allLines[2] === '300미터 후, 고촌IC입니다.' &&
    allLines[3] === '잠시 후, 고촌IC 구간을 통과합니다.' &&
    !/좌회전|우회전/.test(allLines.join(' ')) &&
    cleanVoiceName('고촌IC(미정차)') === '고촌IC',
  allLines.join(' / '),
);
const sixOClockBuses = collectActiveBuses(collectRouteTrips(day30, '9500번'), 6 * 60, ROUTES['9500번'].upStops, ROUTES['9500번'].downStops, []);
check('6-1 06:00 시각에 운행 차량 존재', sixOClockBuses.length > 0, `${sixOClockBuses.length}대`);

// ── 7. 자정 넘김(전날 24:xx 회차) 보조 계산 ──────────────────────
const prevBuses = collectActiveBuses(collectRouteTrips(day30, '9500번'), 10, ROUTES['9500번'].upStops, ROUTES['9500번'].downStops, collectRouteTrips(day30, '9500번'));
check('7-1 전날 24:xx 회차가 00:10에도 잡히는지(보조)', prevBuses.some((b) => b.car === '4541호' && b.seq === '07' && b.direction === 'down'), JSON.stringify(prevBuses.map((b) => `${b.car}:${b.direction}`)));

// ── 8. 연차·휴무 취소 경계: D-5 가능, D-4 불가, 10명 카운트·자동 마감 해제 ──
const todayD = new Date();
todayD.setHours(0, 0, 0, 0);
const pad2 = (n) => String(n).padStart(2, '0');
const keyOffset = (days) => {
  const d = new Date(todayD.getFullYear(), todayD.getMonth(), todayD.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const d5 = keyOffset(5);
const d4 = keyOffset(4);
const todayStr = keyOffset(0);
check('8-1 D-5 = 5일 남음, D-4 = 4일 남음', daysUntilKey(d5, todayStr) === 5 && daysUntilKey(d4, todayStr) === 4 && LEAVE_CANCEL_MIN_DAYS === 5, `${d5}:${daysUntilKey(d5, todayStr)} ${d4}:${daysUntilKey(d4, todayStr)}`);

const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; },
};
const makeLeaves = (date) =>
  Array.from({ length: 10 }, (_, i) => ({
    id: `lv_${date}_${i}`,
    driver_id: i === 0 ? 'u-driver-song' : `u-driver-${i}`,
    driver_name: i === 0 ? '송준석' : `기사${i}`,
    route: '9500번',
    date,
    kind: '연차',
    reason: '취소 경계 테스트',
    status: i === 0 ? '승인' : '대기',
    admin_note: null,
    created_at: new Date().toISOString(),
  }));
const seeded = [...makeLeaves(d5), ...makeLeaves(d4)];
memStore['manibus.v1.leaves'] = JSON.stringify(seeded);
const localStore = createLocalStore();
let cancelD5Error = null;
try {
  await localStore.cancelLeaveRequest(`lv_${d5}_0`, { id: 'u-driver-song', name: '송준석' });
} catch (e) { cancelD5Error = e; }
const afterD5 = JSON.parse(memStore['manibus.v1.leaves']);
check('8-2 D-5 본인 신청 취소 성공', cancelD5Error === null && afterD5.length === 19 && !afterD5.some((x) => x.id === `lv_${d5}_0`), cancelD5Error ? cancelD5Error.message : `left=${afterD5.length}`);
check('8-3 취소 후 10명 카운트 9명으로 감소·자동 마감 해제', countLeavesForDate(afterD5, d5) === 9 && countLeavesForDate(seeded, d5) === 10, `before=10 after=${countLeavesForDate(afterD5, d5)}`);
let cancelD4Error = null;
try {
  await localStore.cancelLeaveRequest(`lv_${d4}_0`, { id: 'u-driver-song', name: '송준석' });
} catch (e) { cancelD4Error = e; }
const afterD4 = JSON.parse(memStore['manibus.v1.leaves']);
check('8-4 D-4 취소 불가 (Store 레벨 재검증)', cancelD4Error !== null && String(cancelD4Error.message).includes('5일 전 마감') && afterD4.length === 19 && countLeavesForDate(afterD4, d4) === 10, cancelD4Error ? cancelD4Error.message : 'no error');
let otherUserError = null;
try {
  await localStore.cancelLeaveRequest(`lv_${d5}_1`, { id: 'u-driver-song', name: '송준석' });
} catch (e) { otherUserError = e; }
check('8-5 남의 신청은 취소 불가', otherUserError !== null && String(otherUserError.message).includes('본인 신청만'), otherUserError ? otherUserError.message : 'no error');

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
