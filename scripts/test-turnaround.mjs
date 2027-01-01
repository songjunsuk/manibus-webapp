// 9500번 양재꽃시장 회차(턴어라운드) → 양재 출발 시각 자동 전환 단위 테스트
// 실행: npm run test:turnaround  (node scripts/test-turnaround.mjs)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-turnaround');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/turnaround.ts')}';`,
    `export * from '${join('src/lib/date.ts')}';`,
    `export * from '${join('src/lib/routeDirectionAuto.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { applyOfficial9500ToDispatch } from '${join('src/data/official9500.ts')}';`,
    `export { buildMyDatesForDriver } from '${join('src/data/seedStore.ts')}';`,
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
  resolveDriverTurnaround,
  evaluateTurnaroundTrips,
  getDriverTurnaroundTrips,
  isAtYangjaeTurnaround,
  distanceToYangjaeTurnaround,
  loadTurnaroundFlags,
  markTurnaroundPassed,
  isTurnaroundPassed,
  clearTurnaroundPassed,
  activeTurnaroundTrip,
  TURNAROUND_STORAGE_KEY,
  TURNAROUND_RADIUS_M,
  TURNAROUND_BADGE_TEXT,
  YANGJAE_TURNAROUND_POINTS,
  toDateKey,
  SEED_DISPATCH,
  applyOfficial9500ToDispatch,
  buildMyDatesForDriver,
  resolveAutoDisplayDate,
  decideBupyeongAutoUp,
  isAtBupyeongOrigin,
  BUPYEONG_RADIUS_M,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const dt = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi, 0, 0);
const fmt = (r) => JSON.stringify({
  active: r.active,
  reason: r.reason,
  mainTime: r.mainTime,
  mainLabel: r.mainLabel,
  subText: r.subText,
  badgeText: r.badgeText,
  tripKey: r.trip ? r.trip.key : null,
});

// 공식 평일 시간표(양재 도착·부평 도착)가 채워진 배차 데이터
const DATA = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석');
const dayOf = (key) => DATA.dates.find((d) => d.key === key);
const songDay = (key) => DATA.myDates.find((d) => d.key === key);
const flags0 = {};

// ── 1. 송준석 12/31 (오전 12번: 부평 08:30 · 양재도착 '-' · 양재 10:50 · 부평 12:20) ──
const r1231 = (h, mi, flags = flags0) => resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', dt(2026, 12, 31, h, mi), flags);
const early = r1231(8, 29);
check('1-1 08:29 (출발 전) → 부평 출발 08:30 (전환 전)', early.active === false && early.mainTime === '08:30' && early.mainLabel === '부평 출발' && early.subText === '양재 출발 10:50 · 부평 도착 12:20' && early.badgeText === '', fmt(early));
const beforeMid = r1231(9, 39);
check('1-2 09:39 (중간 09:40 전) → 부평 출발 08:30 유지', beforeMid.active === false && beforeMid.mainTime === '08:30', fmt(beforeMid));
const atMid = r1231(9, 40);
check(
  '1-3 09:40 (부평출발~양재출발 중간) → 양재 출발 10:50 자동 전환',
  atMid.active === true && atMid.reason === 'time' && atMid.mainTime === '10:50' && atMid.mainLabel === '양재 출발' &&
    atMid.badgeText === '🔄 회차 완료 · 양재 출발' && atMid.subText === '부평 출발 08:30 → 부평 도착 12:20',
  fmt(atMid),
);
const now1020 = r1231(10, 20);
check('1-4 10:20 (지금) → 양재 출발 10:50 · 회차 완료 배지', now1020.active === true && now1020.mainTime === '10:50' && now1020.badgeText === TURNAROUND_BADGE_TEXT, fmt(now1020));
const at1219 = r1231(12, 19);
check('1-5 12:19 (부평 도착 1분 전) → 아직 양재 출발 10:50', at1219.active === true && at1219.mainTime === '10:50', fmt(at1219));
const at1220 = r1231(12, 20);
check('1-6 12:20 (부평 도착) → 회차 종료(양재 출발 표시 해제, 기존 자동 다음 일정 규칙에 맡김)', at1220.active === false && at1220.trip === null && at1220.mainTime === '', fmt(at1220));
check('1-7 12:20 자동 다음 일정 전환은 양재 출발 10:50 + 2시간 = 12:50 기준 (12:49까지 12/31 유지 · 12:50 1/1 전환)', resolveAutoDisplayDate(DATA.myDates, dt(2026, 12, 31, 12, 49)).key === '2026-12-31' && resolveAutoDisplayDate(DATA.myDates, dt(2026, 12, 31, 12, 49)).autoAdvanced === false && resolveAutoDisplayDate(DATA.myDates, dt(2026, 12, 31, 12, 50)).key === '2027-01-01' && resolveAutoDisplayDate(DATA.myDates, dt(2026, 12, 31, 12, 50)).autoAdvanced === true);

// ── 2. 송준석 12/30 (오전 03번: 1회차 05:30~07:40·부평 09:10 / 2회차 09:50~12:10·양재도착 11:50·부평 13:40) ──
const r1230 = (h, mi) => resolveDriverTurnaround(songDay('2026-12-30'), dayOf('2026-12-30'), '송준석', dt(2026, 12, 30, h, mi), flags0);
const t1Before = r1230(6, 34);
check('2-1 12/30 06:34 (1회차 중간 06:35 전) → 부평 출발 05:30', t1Before.active === false && t1Before.mainTime === '05:30' && t1Before.trip.key === '오전|1회차|05:30', fmt(t1Before));
const t1Active = r1230(6, 35);
check('2-2 12/30 06:35 (1회차 중간) → 양재 출발 07:40', t1Active.active === true && t1Active.mainTime === '07:40' && t1Active.subText === '부평 출발 05:30 → 부평 도착 09:10', fmt(t1Active));
const t1End = r1230(9, 9);
check('2-3 12/30 09:09 (1회차 부평 도착 1분 전) → 양재 출발 07:40 유지', t1End.active === true && t1End.mainTime === '07:40', fmt(t1End));
const gap = r1230(9, 10);
check('2-4 12/30 09:10 (1회차 종료·2회차 전) → 다음 회차 부평 출발 09:50 (전환 전)', gap.active === false && gap.mainTime === '09:50' && gap.subText === '양재 출발 12:10 · 부평 도착 13:40' && gap.trip.key === '오전|2회차|09:50', fmt(gap));
const t2Before = r1230(11, 49);
check('2-5 12/30 11:49 (2회차 양재 도착 11:50 전) → 부평 출발 09:50', t2Before.active === false && t2Before.mainTime === '09:50', fmt(t2Before));
const t2Active = r1230(11, 50);
check('2-6 12/30 11:50 (2회차 양재 도착) → 양재 출발 12:10 전환', t2Active.active === true && t2Active.reason === 'time' && t2Active.mainTime === '12:10' && t2Active.subText === '부평 출발 09:50 → 부평 도착 13:40', fmt(t2Active));
const t2End = r1230(13, 39);
check('2-7 12/30 13:39 (2회차 부평 도착 1분 전) → 양재 출발 12:10', t2End.active === true && t2End.mainTime === '12:10', fmt(t2End));

// ── 3. 다른 기사(공식 양재 도착이 있는 오전 2회차 1번: 09:10 · 11:10 · 11:30 · 13:00) ──
const leeDays = buildMyDatesForDriver('이수동');
const lee1230 = leeDays.find((d) => d.key === '2026-12-30');
const leeAt = (h, mi) => resolveDriverTurnaround(lee1230, dayOf('2026-12-30'), '이수동', dt(2026, 12, 30, h, mi), flags0);
check('3-1 이수동 12/30 1회차(05:00~08:25 · 양재 도착 없음) 05:54 전환 전 · 05:55(중간 이후) 양재 출발 06:50', (() => {
  // 1회차: 공식 오전 1회차 1번 upStart 05:00 · downStart 06:50 · returnArrive 08:25 · 중간 = 05:00 + 55분 = 05:55
  const at = leeAt(5, 54);
  const after = leeAt(5, 55);
  const beforeEnd = leeAt(8, 24);
  return at.active === false && at.mainTime === '05:00' && after.active === true && after.mainTime === '06:50' &&
    beforeEnd.active === true && beforeEnd.mainTime === '06:50';
})(), fmt(leeAt(5, 55)));
const lee2 = leeAt(11, 10);
check('3-2 이수동 12/30 11:10 (2회차 양재 도착 11:10) → 양재 출발 11:30', lee2.active === true && lee2.mainTime === '11:30' && lee2.reason === 'time', fmt(lee2));

// ── 4. GPS 회차지 통과 플래그 ───────────────────────────────────────
const tripKey1231 = '오전|1회차|08:30';
const flagsGps = { [toDateKey(dt(2026, 12, 31, 0, 0)) + '|' + tripKey1231]: dt(2026, 12, 31, 10, 15).getTime() };
const gpsEarly = resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', dt(2026, 12, 31, 8, 45), flagsGps);
check('4-1 GPS 통과 플래그(12/31 1회차) → 시간 기준(09:40) 전 08:45에도 양재 출발 10:50', gpsEarly.active === true && gpsEarly.reason === 'gps' && gpsEarly.mainTime === '10:50', fmt(gpsEarly));
const gpsDone = resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', dt(2026, 12, 31, 12, 25), flagsGps);
check('4-2 부평 도착(12:20) 이후엔 GPS 플래그가 있어도 해제', gpsDone.active === false && gpsDone.trip === null, fmt(gpsDone));
const gpsOtherTrip = { ['2026-12-31|오전|2회차|09:50']: Date.now() };
const gpsWrong = resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', dt(2026, 12, 31, 8, 45), gpsOtherTrip);
check('4-3 다른 회차 키의 플래그는 적용되지 않음', gpsWrong.active === false && gpsWrong.mainTime === '08:30', fmt(gpsWrong));
const gpsTimeWindow = resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', dt(2026, 12, 31, 10, 20), flagsGps);
check('4-4 시간 전환 구간에서도 플래그가 있으면 reason=gps 유지', gpsTimeWindow.active === true && gpsTimeWindow.reason === 'gps', fmt(gpsTimeWindow));

// ── 5. 플래그 저장소 (localStorage 대체 in-memory) ─────────────────
const mem = {};
const storage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
};
check('5-1 초기 저장소 → 빈 플래그', Object.keys(loadTurnaroundFlags(storage)).length === 0);
const at1 = dt(2026, 12, 31, 10, 20).getTime();
let flags = markTurnaroundPassed('2026-12-31', tripKey1231, at1, storage);
check('5-2 markTurnaroundPassed → 키 "날짜|회차" 저장', isTurnaroundPassed(flags, '2026-12-31', tripKey1231) === true && typeof flags[`2026-12-31|${tripKey1231}`] === 'number', mem[TURNAROUND_STORAGE_KEY]);
check('5-3 저장된 JSON 재읽기 일치', loadTurnaroundFlags(storage)[`2026-12-31|${tripKey1231}`] === at1);
check('5-4 다른 날짜·회차는 미통과', isTurnaroundPassed(flags, '2026-12-30', tripKey1231) === false && isTurnaroundPassed(flags, '2026-12-31', '오전|2회차|09:50') === false);
const at2 = at1 + 8 * 24 * 60 * 60 * 1000;
flags = markTurnaroundPassed('2027-01-04', '오후|2회차|13:10', at2, storage);
check('5-5 7일 지난 옛 플래그는 새로 저장할 때 정리', isTurnaroundPassed(flags, '2026-12-31', tripKey1231) === false && isTurnaroundPassed(flags, '2027-01-04', '오후|2회차|13:10') === true, JSON.stringify(flags));
flags = clearTurnaroundPassed('2027-01-04', '오후|2회차|13:10', storage);
check('5-6 clearTurnaroundPassed → 제거', Object.keys(loadTurnaroundFlags(storage)).length === 0);
mem[TURNAROUND_STORAGE_KEY] = '{broken json';
check('5-7 깨진 저장값 → 빈 객체로 안전 처리', Object.keys(loadTurnaroundFlags(storage)).length === 0);
check('5-8 storage 없음(null) → 빈 플래그·저장 무해', Object.keys(loadTurnaroundFlags(null)).length === 0 && (markTurnaroundPassed('2026-12-31', tripKey1231, at1, null), true));

// ── 6. GPS 회차지 판정 (반경 350m) ────────────────────────────────
check('6-1 회차지 기준점 3곳 · 반경 350m', TURNAROUND_RADIUS_M === 350 && YANGJAE_TURNAROUND_POINTS.length === 3);
check('6-2 상행 종착 31002 좌표 → 회차지', isAtYangjaeTurnaround({ lat: 37.4708, lng: 127.038491 }) === true);
check('6-3 하행 출발 31003 좌표 → 회차지', isAtYangjaeTurnaround({ lat: 37.471481, lng: 127.039004 }) === true);
check('6-4 양재꽃시장 일대 기준점(37.4671,127.0417) → 회차지', isAtYangjaeTurnaround({ lat: 37.4671, lng: 127.0417 }) === true);
check('6-5 부평역(37.491183,126.725309) → 회차지 아님', isAtYangjaeTurnaround({ lat: 37.491183, lng: 126.725309 }) === false);
check('6-6 양재역(37.482991,127.035287) → 회차지 아님', isAtYangjaeTurnaround({ lat: 37.482991, lng: 127.035287 }) === false);
check('6-7 위치 없음(null) → false', isAtYangjaeTurnaround(null) === false && distanceToYangjaeTurnaround(null) === null);
const near = { lat: 37.4708 - 0.0003, lng: 127.038491 }; // 31002에서 남쪽 약 33m
const far = { lat: 37.4708 - 0.0006, lng: 127.038491 }; // 약 67m
check(
  '6-8 반경 경계: 31002에서 33m(반경 50m 안) true · 67m(반경 50m 밖) false',
  isAtYangjaeTurnaround(near, 50) === true && isAtYangjaeTurnaround(far, 50) === false,
  `dNear=${distanceToYangjaeTurnaround(near)?.toFixed(1)} dFar=${distanceToYangjaeTurnaround(far)?.toFixed(1)}`,
);

// ── 7. 공휴일·주말(양재 도착 없는 배차표) 안전 전환 ─────────────────
const day101 = dayOf('2027-01-01');
const song101 = songDay('2027-01-01');
const r101 = (h, mi) => resolveDriverTurnaround(song101, day101, '송준석', dt(2027, 1, 1, h, mi), flags0);
check('7-1 1/1(신정) 송준석 회차: 양재도착·부평도착 없음(공식 미적용)', (() => { const rd = day101.routes['9500번'].shifts['오전']; const row = rd.rows.find((r) => r.driver === '송준석'); return row.trips[0].start === '07:05' && row.trips[0].end === '09:20' && !row.trips[0].returnArrive && !row.trips[0].upArrive; })());
const h101Before = r101(8, 12);
check('7-2 1/1 08:12 (07:05~09:20 중간 08:13 전) → 부평 출발 07:05', h101Before.active === false && h101Before.mainTime === '07:05' && h101Before.subText === '양재 출발 09:20' && h101Before.trip.hasOfficial === false, fmt(h101Before));
const h101At = r101(8, 13);
check('7-3 1/1 08:13 (중간) → 양재 출발 09:20 (부평 도착 없음 안전 표시)', h101At.active === true && h101At.mainTime === '09:20' && h101At.subText === '부평 출발 07:05' && h101At.badgeText === TURNAROUND_BADGE_TEXT, fmt(h101At));
const h101End = r101(9, 20);
check('7-4 1/1 09:20 (회차 종료=양재 출발) → 전환 해제', h101End.active === false && h101End.trip === null, fmt(h101End));

// ── 8. 안전 가드: 타 노선·휴무·다른 날짜·데이터 없음 ─────────────────
const otherDriver = buildMyDatesForDriver('김준영'); // 1000번
const otherDay = otherDriver.find((d) => d.key === '2026-12-30') ?? otherDriver[0];
const otherBoard = dayOf(otherDay.key);
const other = resolveDriverTurnaround(otherDay, otherBoard, '김준영', dt(2026, 12, 30, otherDay.firstStart ? Number(otherDay.firstStart.slice(0, 2)) : 12, Number(otherDay.firstStart ? otherDay.firstStart.slice(3) : 0) + 30), flags0);
check('8-1 9500번 외 노선 기사 → 전환 없음(빈 결과)', otherDay.route !== '9500번' && other.active === false && other.trip === null && other.mainTime === '', `${otherDay.route} ${fmt(other)}`);
const offDay = songDay('2026-12-29'); // 휴무
const offRes = resolveDriverTurnaround(offDay, dayOf('2026-12-29'), '송준석', dt(2026, 12, 29, 12, 0), flags0);
check('8-2 휴무일 → 전환 없음', offRes.active === false && offRes.trip === null && offRes.mainTime === '', fmt(offRes));
const nextDayRes = resolveDriverTurnaround(songDay('2027-01-01'), dayOf('2027-01-01'), '송준석', dt(2026, 12, 31, 12, 30), flags0);
check('8-3 다음 날 일정(자동 전환 화면)은 오늘이 아니면 전환 없음', nextDayRes.active === false && nextDayRes.trip === null, fmt(nextDayRes));
const noDay = resolveDriverTurnaround(songDay('2026-12-31'), undefined, '송준석', dt(2026, 12, 31, 10, 20), flags0);
const noDriver = resolveDriverTurnaround(songDay('2026-12-31'), dayOf('2026-12-31'), '없는기사', dt(2026, 12, 31, 10, 20), flags0);
check('8-4 배차표 없음·배차표에 없는 이름 → 전환 없음', noDay.active === false && noDay.trip === null && noDriver.active === false && noDriver.trip === null);
const allDayTrips = getDriverTurnaroundTrips(dayOf('2026-12-31'), '9500번', '오전', '송준석');
check('8-5 getDriverTurnaroundTrips: 12/31 송준석 1개 회차(오전|1회차|08:30)', allDayTrips.length === 1 && allDayTrips[0].key === '오전|1회차|08:30' && allDayTrips[0].yangjaeArrMin === 9 * 60 + 40 && allDayTrips[0].endMin === 12 * 60 + 20, JSON.stringify(allDayTrips));
check('8-6 evaluateTurnaroundTrips: 모두 끝난 뒤 → trip null', evaluateTurnaroundTrips(allDayTrips, 12 * 60 + 20).trip === null);
const markTrip = activeTurnaroundTrip(allDayTrips, 10 * 60 + 20);
check('8-7 activeTurnaroundTrip: 10:20 → 12/31 1회차', markTrip && markTrip.key === '오전|1회차|08:30');
const multiTrips = getDriverTurnaroundTrips(dayOf('2026-12-30'), '9500번', '오전', '송준석');
check('8-8 activeTurnaroundTrip: 12/30 09:20(회차 사이) → 1회차, 10:20 → 2회차', activeTurnaroundTrip(multiTrips, 9 * 60 + 20)?.key === '오전|1회차|05:30' && activeTurnaroundTrip(multiTrips, 10 * 60 + 20)?.key === '오전|2회차|09:50');

// ── 9. 전체 기사(9500번 평일) 안전성: 전환 시각이 항상 양재 출발 ~ 부평 도착 안 ──
let officialTrips = 0;
let badTx = [];
let checkedDrivers = new Set();
DATA.dates.forEach((day) => {
  ['오전', '오후'].forEach((shift) => {
    const det = day.routes['9500번']?.shifts?.[shift];
    if (!det) return;
    det.rows.forEach((row) => {
      checkedDrivers.add(row.driver);
      const trips = getDriverTurnaroundTrips(day, '9500번', shift, row.driver);
      trips.forEach((t) => {
        officialTrips += 1;
        if (!(t.yangjaeArrMin <= t.yangjaeDepMin && t.yangjaeDepMin <= t.endMin)) badTx.push(`${day.key}:${t.key}`);
        if (t.hasOfficial && t.yangjaeArrMin > t.yangjaeDepMin) badTx.push(`${day.key}:${t.key}:arr`);
      });
    });
  });
});
check('9-1 공식 회차 전환 구간(양재도착 ≤ 양재출발 ≤ 부평도착) 모두 성립', officialTrips > 100 && badTx.length === 0, `trips=${officialTrips} drivers=${checkedDrivers.size} bad=${badTx.slice(0, 5).join(',')}`);

let gpsFlagEverywhere = true;
const day31 = dayOf('2026-12-31');
['오전', '오후'].forEach((shift) => {
  const det = day31.routes['9500번']?.shifts?.[shift];
  if (!det) return;
  det.rows.forEach((row) => {
    const trips = getDriverTurnaroundTrips(day31, '9500번', shift, row.driver);
    const t = trips[0];
    if (!t) return;
    const md = { key: '2026-12-31', type: shift, route: '9500번' };
    const minutes = Math.max(0, t.yangjaeArrMin - 5);
    const at = dt(2026, 12, 31, Math.floor(minutes / 60), minutes % 60);
    const fl = { [`2026-12-31|${t.key}`]: at.getTime() };
    const r = resolveDriverTurnaround(md, day31, row.driver, at, fl);
    if (!(r.active === true && r.reason === 'gps' && r.mainTime === t.yangjaeDep)) {
      gpsFlagEverywhere = false;
    }
  });
});
check('9-2 12/31 9500번 전 기사: 양재 도착 5분 전 GPS 통과 플래그로 양재 출발 시각 전환', gpsFlagEverywhere);

// ── 10. 부평역 기점 복귀 → 상행 자동 전환(9500번) ──
check('10-1 부평역 기점(37.491183,126.725309) 반경 350m → 양재 회차지와 반대 방향 기준점', BUPYEONG_RADIUS_M === 350 && isAtBupyeongOrigin({ lat: 37.491183, lng: 126.725309 }) === true && isAtYangjaeTurnaround({ lat: 37.491183, lng: 126.725309 }) === false);
check('10-2 하행(양재→부평) 안내 중 부평역 반경 진입 → 상행 자동 전환 · 반경 안 반복 전환 없음 · 상행 중엔 그대로',
  decideBupyeongAutoUp({ route: '9500번', direction: 'down', isNavigating: true, atBupyeong: true, wasInside: false }).switchTo === 'up' &&
    decideBupyeongAutoUp({ route: '9500번', direction: 'down', isNavigating: true, atBupyeong: true, wasInside: true }).switchTo === null &&
    decideBupyeongAutoUp({ route: '9500번', direction: 'up', isNavigating: true, atBupyeong: true, wasInside: false }).switchTo === null &&
    decideBupyeongAutoUp({ route: '9500번', direction: 'down', isNavigating: false, atBupyeong: true, wasInside: false }).switchTo === null);

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
