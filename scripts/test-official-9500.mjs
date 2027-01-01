// 9500번 공식 평일 운행시간표(26.11.16~) 전사·반영·운행위치 추정 단위 테스트
// 실행: node scripts/test-official-9500.mjs  (npm run test:official)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-9500');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/data/official9500.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { buildMyDatesForDriver } from '${join('src/data/seedStore.ts')}';`,
    `export { collectRouteTrips, collectActiveBuses } from '${join('src/lib/activeBuses.ts')}';`,
    `export { resolveAutoDisplayDate, lastTripEndMinutes } from '${join('src/lib/date.ts')}';`,
    `export { createLocalStore } from '${join('src/lib/store/localStore.ts')}';`,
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

const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => {
    memStore[k] = String(v);
  },
  removeItem: (k) => {
    delete memStore[k];
  },
};

const mod = await import(pathToFileURL(outFile).href);
const {
  OFFICIAL_9500_WEEKDAY,
  OFFICIAL_9500_ROUNDS,
  OFFICIAL_9500_NOTES,
  lookupOfficial9500,
  isWeekdayDateKey,
  isOfficial9500Applicable,
  applyOfficial9500ToDispatch,
  enrichTrip,
  enrichMyDatesFor9500,
  estimateUpArriveMinutes,
  SEED_DISPATCH,
  buildMyDatesForDriver,
  collectRouteTrips,
  collectActiveBuses,
  resolveAutoDisplayDate,
  lastTripEndMinutes,
  createLocalStore,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const find = (round, no) => OFFICIAL_9500_WEEKDAY.find((e) => e.round === round && e.no === no);

// ── 1. 공식 시간표 전사 확인 ─────────────────────────────────────
check('1-1 총 46개 (13+13+13+7)', OFFICIAL_9500_WEEKDAY.length === 46 && OFFICIAL_9500_ROUNDS.length === 4, String(OFFICIAL_9500_WEEKDAY.length));
check('1-2 오전 1회차 13개 · 오전 2회차 13개 · 오후 1회차 13개 · 오후 2회차 7개',
  OFFICIAL_9500_ROUNDS.map((r) => OFFICIAL_9500_WEEKDAY.filter((e) => e.round === r).length).join(',') === '13,13,13,7');
check('1-3 번호 중복 없음 (회차별 1..N)', OFFICIAL_9500_ROUNDS.every((r) => {
  const nos = OFFICIAL_9500_WEEKDAY.filter((e) => e.round === r).map((e) => e.no);
  return nos.every((n, i) => n === i + 1);
}));
// 오전 1회차
check('1-4 오전 1회차 1번: 부평 05:00 · 양재도착 - · 양재 06:50 · 부평 08:25', (() => { const e = find('오전 1회차', 1); return e.upStart === '05:00' && e.upArrive === '' && e.downStart === '06:50' && e.returnArrive === '08:25'; })());
check('1-5 오전 1회차 12번(송준석 12/31): 부평 08:30 · - · 양재 10:50 · 부평 12:20', (() => { const e = find('오전 1회차', 12); return e.upStart === '08:30' && e.upArrive === '' && e.downStart === '10:50' && e.returnArrive === '12:20'; })(), JSON.stringify(find('오전 1회차', 12)));
check('1-6 오전 1회차 13번: 08:50 · - · 11:10 · 12:40', (() => { const e = find('오전 1회차', 13); return e.upStart === '08:50' && e.downStart === '11:10' && e.returnArrive === '12:40'; })());
check('1-7 오전 1회차 부평→양재 도착은 모두 - (미기재)', OFFICIAL_9500_WEEKDAY.filter((e) => e.round === '오전 1회차').every((e) => e.upArrive === ''));
// 오전 2회차
check('1-8 오전 2회차 1번: 09:10 · 11:10 · 11:30 · 13:00', (() => { const e = find('오전 2회차', 1); return e.upStart === '09:10' && e.upArrive === '11:10' && e.downStart === '11:30' && e.returnArrive === '13:00'; })());
check('1-9 오전 2회차 3번(송준석 12/30): 09:50 · 11:50 · 12:10 · 13:40', (() => { const e = find('오전 2회차', 3); return e.upStart === '09:50' && e.upArrive === '11:50' && e.downStart === '12:10' && e.returnArrive === '13:40'; })());
check('1-10 오전 2회차 8번: 12:30 · 14:15 · 14:35 · 16:25', (() => { const e = find('오전 2회차', 8); return e.upStart === '12:30' && e.upArrive === '14:15' && e.downStart === '14:35' && e.returnArrive === '16:25'; })());
check('1-11 오전 2회차 13번: 15:10 · 17:20 · 17:40 · 19:50', (() => { const e = find('오전 2회차', 13); return e.upStart === '15:10' && e.upArrive === '17:20' && e.downStart === '17:40' && e.returnArrive === '19:50'; })());
// 오후 1회차 (7·8번 크로스)
check('1-12 오후 1회차 7번: 부평 18:00 · 양재도착 20:10 · 양재 20:30 · 부평 22:10', (() => { const e = find('오후 1회차', 7); return e.upStart === '18:00' && e.upArrive === '20:10' && e.downStart === '20:30' && e.returnArrive === '22:10'; })(), JSON.stringify(find('오후 1회차', 7)));
check('1-13 오후 1회차 8번: 부평 17:35 · 양재도착 19:40 · 양재 20:00 · 부평 21:40', (() => { const e = find('오후 1회차', 8); return e.upStart === '17:35' && e.upArrive === '19:40' && e.downStart === '20:00' && e.returnArrive === '21:40'; })(), JSON.stringify(find('오후 1회차', 8)));
check('1-14 7·8번 양재 출발시각 크로스 (7번 20:30 > 8번 20:00)', find('오후 1회차', 7).downStart === '20:30' && find('오후 1회차', 8).downStart === '20:00');
check('1-15 오후 1회차 13번: 20:30 · 21:50 · 22:10 · 23:30', (() => { const e = find('오후 1회차', 13); return e.upStart === '20:30' && e.upArrive === '21:50' && e.downStart === '22:10' && e.returnArrive === '23:30'; })());
// 오후 2회차 (자정 넘김 포함)
check('1-16 오후 2회차 1번: 20:50 · - · 22:30 · 23:50', (() => { const e = find('오후 2회차', 1); return e.upStart === '20:50' && e.upArrive === '' && e.downStart === '22:30' && e.returnArrive === '23:50'; })());
check('1-17 오후 2회차 6번: 22:35 · - · 24:10 · 25:20', (() => { const e = find('오후 2회차', 6); return e.upStart === '22:35' && e.downStart === '24:10' && e.returnArrive === '25:20'; })());
check('1-18 오후 2회차 7번: 23:00 · - · 24:30 · 25:40', (() => { const e = find('오후 2회차', 7); return e.upStart === '23:00' && e.upArrive === '' && e.downStart === '24:30' && e.returnArrive === '25:40'; })());
check('1-19 주의 메모 3줄', OFFICIAL_9500_NOTES.length === 3 && OFFICIAL_9500_NOTES[1].includes('7·8번'), OFFICIAL_9500_NOTES.join(' / '));
check('1-20 (출발, 양재출발) 짝 전부 고유', new Set(OFFICIAL_9500_WEEKDAY.map((e) => `${e.upStart}~${e.downStart}`)).size === 46);

// ── 2. 시드 배차표 반영 확인 ─────────────────────────────────────
const d29 = SEED_DISPATCH.dates.find((d) => d.key === '2026-12-29');
const d30 = SEED_DISPATCH.dates.find((d) => d.key === '2026-12-30');
const d31 = SEED_DISPATCH.dates.find((d) => d.key === '2026-12-31');
check('2-1 12/29(화)·12/30(수)·12/31(목) 모두 평일·적용 대상', ['2026-12-29', '2026-12-30', '2026-12-31'].every((k) => isWeekdayDateKey(k) && isOfficial9500Applicable(k)));
check('2-2 주말(2027-01-02 토)·시행 전(2026-11-15) 미적용', !isOfficial9500Applicable('2027-01-02') && !isOfficial9500Applicable('2026-11-15') && isOfficial9500Applicable('2026-11-16'));
let totalTrips = 0;
let enrichedTrips = 0;
let badTrips = [];
let nonApplicableOfficialTrips = 0;
SEED_DISPATCH.dates.forEach((day) => {
  const rd = day.routes['9500번'];
  const applicable = isOfficial9500Applicable(day.key);
  ['오전', '오후'].forEach((sh) => {
    rd.shifts[sh].rows.forEach((row) => {
      row.trips.forEach((trip) => {
        if (!trip.start) return;
        totalTrips += 1;
        const e = lookupOfficial9500(trip.start, trip.end);
        if (applicable) {
          if (e && trip.upArrive === e.upArrive && trip.returnArrive === e.returnArrive && trip.officialRound === e.round && trip.officialNo === e.no) enrichedTrips += 1;
          else badTrips.push(`${day.key} ${sh} ${row.seq} ${row.driver} ${trip.label} ${trip.start}~${trip.end}`);
        } else if (trip.upArrive !== undefined || trip.returnArrive !== undefined || trip.officialRound !== undefined || trip.officialNo !== undefined) {
          nonApplicableOfficialTrips += 1;
        }
      });
    });
  });
});
check('2-3 공식 적용 4일(12/29~31·1/4) 9500번 회차 184개 모두 공식 시간표와 일치', totalTrips === 289 && enrichedTrips === 184 && badTrips.length === 0, `total=${totalTrips} enriched=${enrichedTrips} bad=${badTrips.slice(0, 3).join(' | ')}`);
check('2-3b 신정(2027-01-01 금)·주말(1/2·1/3) 휴일 배차표는 평일 공식 시간표 미적용', !isOfficial9500Applicable('2027-01-01') && !isOfficial9500Applicable('2027-01-02') && !isOfficial9500Applicable('2027-01-03') && isOfficial9500Applicable('2027-01-04') && nonApplicableOfficialTrips === 0, `nonApplicableOfficialTrips=${nonApplicableOfficialTrips}`);
// 1/1 신정 배차표의 (부평 출발, 양재 출발) 짝 6개는 평일 공식 시간표와 우연히 겹치지만(예: 05:00~06:50), 휴일 배차라 덮어쓰면 안 된다.
const holidayOverlap = (() => {
  const d = SEED_DISPATCH.dates.find((x) => x.key === '2027-01-01');
  let n = 0;
  ['오전', '오후'].forEach((sh) => d.routes['9500번'].shifts[sh].rows.forEach((row) => row.trips.forEach((t) => { if (t.start && t.end && lookupOfficial9500(t.start, t.end)) n += 1; })));
  return n;
})();
check('2-3c 1/1 신정 회차 중 평일 조회표와 겹치는 6개도 공식 값(양재 도착·부평 도착)으로 덮어쓰지 않음', holidayOverlap === 6 && (() => { const d = SEED_DISPATCH.dates.find((x) => x.key === '2027-01-01'); const r = d.routes['9500번'].shifts['오전'].rows[0]; return r.driver === '박국관' && r.trips[0].start === '05:00' && r.trips[0].end === '06:50' && r.trips[0].returnArrive === undefined; })(), String(holidayOverlap));
// 1/4(월) 송준석: 오후 09번 4559호 — 2회차 13:10~15:15(오전 2회차 9번 → 부평 17:20), 3회차 18:35~20:50(오후 1회차 9번 → 부평 22:30)
const d04 = SEED_DISPATCH.dates.find((x) => x.key === '2027-01-04');
const song04 = d04.routes['9500번'].shifts['오후'].rows.find((r) => r.driver === '송준석');
check('2-3d 1/4(월) 송준석 오후 09번 4559호: 2회차 13:10~17:20 · 3회차 18:35~22:30', Boolean(song04) && song04.seq === '09' && song04.car === '4559' && song04.trips[0].start === '13:10' && song04.trips[0].returnArrive === '17:20' && song04.trips[1].start === '18:35' && song04.trips[1].returnArrive === '22:30' && song04.trips[1].upArrive === '20:30', song04 ? JSON.stringify(song04.trips.map((t) => `${t.label}:${t.start}~${t.returnArrive}`)) : 'missing');
check('2-4 타 노선(1000번)은 공식 9500 시간표 미적용', !Object.values(d30.routes['1000번'].shifts).some((det) => det.rows.some((r) => r.trips.some((t) => t.returnArrive))));
const song31Row = d31.routes['9500번'].shifts['오전'].rows.find((r) => r.driver === '송준석');
check('2-5 12/31 송준석 순번 12: 1회차 08:30 · 양재도착 - · 양재 10:50 · 부평 12:20',
  song31Row.seq === '12' && song31Row.trips[0].start === '08:30' && song31Row.trips[0].upArrive === '' && song31Row.trips[0].end === '10:50' && song31Row.trips[0].returnArrive === '12:20' && !song31Row.trips[1].start,
  JSON.stringify(song31Row.trips));
const song30Row = d30.routes['9500번'].shifts['오전'].rows.find((r) => r.driver === '송준석');
check('2-6 12/30 송준석 순번 03: 1회차 05:30~09:10, 2회차 09:50~13:40',
  song30Row.trips[0].returnArrive === '09:10' && song30Row.trips[1].returnArrive === '13:40' && song30Row.trips[1].upArrive === '11:50',
  JSON.stringify(song30Row.trips));
const pm07 = d31.routes['9500번'].shifts['오후'].rows.find((r) => r.seq === '07');
check('2-7 12/31 오후 07번 3회차(18:00~20:30)=오후1회차 7번 → 부평 22:10 / 4회차(23:00~24:30)=오후2회차 7번 → 부평 25:40',
  pm07.trips[1].returnArrive === '22:10' && pm07.trips[2].returnArrive === '25:40' && pm07.trips[2].upArrive === '',
  JSON.stringify(pm07.trips.map((t) => `${t.label}:${t.start}~${t.returnArrive}`)));

// ── 3. 송준석 myDates · 자동 전환 ─────────────────────────────────
check('3-1 송준석 12/30 trips 부평 도착 기준', JSON.stringify(SEED_DISPATCH.myDates.find((d) => d.key === '2026-12-30').trips) === JSON.stringify(['1회차 05:30~09:10', '2회차 09:50~13:40']), JSON.stringify(SEED_DISPATCH.myDates.find((d) => d.key === '2026-12-30').trips));
check('3-2 송준석 12/31 trips = 1회차 08:30~12:20, 2회차 없음', JSON.stringify(SEED_DISPATCH.myDates.find((d) => d.key === '2026-12-31').trips) === JSON.stringify(['1회차 08:30~12:20', '2회차 없음']), JSON.stringify(SEED_DISPATCH.myDates.find((d) => d.key === '2026-12-31').trips));
const song = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석').myDates;
const songAt = (y, m, d, h, mi) => resolveAutoDisplayDate(song, new Date(y, m - 1, d, h, mi));
check('3-3 송준석 12/31 12:19 → 당일 유지', songAt(2026, 12, 31, 12, 19).key === '2026-12-31' && songAt(2026, 12, 31, 12, 19).autoAdvanced === false, JSON.stringify(songAt(2026, 12, 31, 12, 19)));
check(
  '3-4 송준석 12/31: 부평 도착 12:20이 아니라 마지막 회차 양재 출발 10:50 + 2시간 = 12:50에 다음 일정(1/1)으로 자동 전환',
  song.find((d) => d.key === '2026-12-31').lastTurnaroundDep === '10:50' &&
    songAt(2026, 12, 31, 12, 49).key === '2026-12-31' && songAt(2026, 12, 31, 12, 49).autoAdvanced === false &&
    songAt(2026, 12, 31, 12, 50).key === '2027-01-01' && songAt(2026, 12, 31, 12, 50).autoAdvanced === true,
  JSON.stringify({ dep: song.find((d) => d.key === '2026-12-31').lastTurnaroundDep, at1249: songAt(2026, 12, 31, 12, 49), at1250: songAt(2026, 12, 31, 12, 50) }),
);
check('3-5 송준석 12/31 마지막 종료 12:20 = 740분', lastTripEndMinutes(song.find((d) => d.key === '2026-12-31')) === 12 * 60 + 20);
check('3-6 이수동 12/30 myDates = 1회차 05:00~08:25, 2회차 09:10~13:00', JSON.stringify(buildMyDatesForDriver('이수동').find((d) => d.key === '2026-12-30').trips) === JSON.stringify(['1회차 05:00~08:25', '2회차 09:10~13:00']), JSON.stringify(buildMyDatesForDriver('이수동').find((d) => d.key === '2026-12-30').trips));
const kim30 = buildMyDatesForDriver('김대행').find((d) => d.key === '2026-12-30');
check('3-7 김대행(오후 08) 12/30 myDates: 2회차 12:30~16:25, 3회차 17:35~21:40, 4회차 없음', JSON.stringify(kim30.trips) === JSON.stringify(['2회차 12:30~16:25', '3회차 17:35~21:40', '4회차 없음']), JSON.stringify(kim30.trips));

// ── 4. 런타임 보강(자동 갱신 대비) ───────────────────────────────
const fresh = JSON.parse(JSON.stringify(SEED_DISPATCH));
fresh.dates.forEach((day) => {
  ['오전', '오후'].forEach((sh) => {
    day.routes['9500번'].shifts[sh].rows.forEach((row) => row.trips.forEach((trip) => {
      delete trip.upArrive; delete trip.returnArrive; delete trip.officialRound; delete trip.officialNo;
    }));
  });
});
fresh.myDates = fresh.myDates.map((d) => (d.key === '2026-12-31' ? { ...d, trips: ['1회차 08:30~10:50', '2회차 없음'] } : d.key === '2026-12-30' ? { ...d, trips: ['1회차 05:30~07:40', '2회차 09:50~12:10'] } : d));
applyOfficial9500ToDispatch(fresh, '송준석');
const freshRow = fresh.dates.find((d) => d.key === '2026-12-31').routes['9500번'].shifts['오전'].rows.find((r) => r.driver === '송준석');
check('4-1 새로 받은 배차표에도 공식 시간표 보강', freshRow.trips[0].returnArrive === '12:20' && freshRow.trips[0].upArrive === '');
check('4-2 새 배차표의 myDates trip도 부평 도착으로 갱신', JSON.stringify(fresh.myDates.find((d) => d.key === '2026-12-31').trips) === JSON.stringify(['1회차 08:30~12:20', '2회차 없음']), JSON.stringify(fresh.myDates.find((d) => d.key === '2026-12-31').trips));
check('4-2b 새 배차표의 myDates 에 자동 전환 기준(마지막 회차 양재 출발 10:50)도 채워짐', fresh.myDates.find((d) => d.key === '2026-12-31').lastTurnaroundDep === '10:50', JSON.stringify(fresh.myDates.find((d) => d.key === '2026-12-31')));
check('4-3 enrichTrip: 이미 채운 회차는 유지·없는 회차는 매칭 실패 시 미변경', (() => {
  const a = { label: '1회차', start: '05:00', end: '06:50' };
  const ok = enrichTrip(a);
  const b = { label: '1회차', start: '05:03', end: '06:50' };
  const no = enrichTrip(b);
  return ok && a.returnArrive === '08:25' && !no && b.returnArrive === undefined;
})());
check('4-4 enrichMyDatesFor9500: 타 노선·휴무는 그대로', (() => {
  const src = [{ key: '2026-12-30', label: '12/30', dow: '수', type: '오전', route: '1000번', order: '01', car: '1호', trips: ['1회차 05:00~06:00'] }, { key: '2026-12-29', label: '12/29', dow: '화', type: '휴무', route: '9500번', order: '-', car: '-', trips: [] }];
  const out = enrichMyDatesFor9500(src, SEED_DISPATCH.dates, '이수동');
  return JSON.stringify(out) === JSON.stringify(src);
})());

// ── 5. 운행 위치 추정 (부평→양재 / 양재 정류소 / 양재→부평) ─────
const trips31 = collectRouteTrips(d31, '9500번');
const songTrip = trips31.find((t) => t.driver === '송준석' && t.start === 8 * 60 + 30);
check('5-1 송준석 12/31 회차: start 510 · upArrive 630(추정) · downStart 650 · end 740',
  songTrip.start === 510 && songTrip.upArrive === 630 && songTrip.upArriveEstimated === true && songTrip.downStart === 650 && songTrip.end === 740,
  JSON.stringify(songTrip));
const upStops = [{ lat: 0, lng: 0, stops: true }, { lat: 1000, lng: 0, stops: true }, { lat: 2000, lng: 0, stops: true }];
const downStops = [{ lat: 2000, lng: 0, stops: true }, { lat: 1000, lng: 0, stops: true }, { lat: 0, lng: 0, stops: true }];
const rideAt = (h, mi) => collectActiveBuses(trips31, h * 60 + mi, upStops, downStops, []).find((b) => b.driver === '송준석' && b.start === 510);
const b930 = rideAt(9, 30);
check('5-2 09:30 상행(부평→양재) 진행중', b930 && b930.direction === 'up' && b930.legFrac > 0.49 && b930.legFrac < 0.51, JSON.stringify(b930 && { dir: b930.direction, leg: Number(b930.legFrac.toFixed(2)) }));
const b1040 = rideAt(10, 40);
check('5-3 10:40 양재 정류소 대기(하행 시작점, legFrac 0)', b1040 && b1040.direction === 'down' && b1040.legFrac === 0 && b1040.stopIndex === 0, JSON.stringify(b1040 && { dir: b1040.direction, leg: b1040.legFrac, stop: b1040.stopIndex }));
const b1135 = rideAt(11, 35);
check('5-4 11:35 하행(양재→부평) 절반 진행', b1135 && b1135.direction === 'down' && Math.abs(b1135.legFrac - 0.5) < 0.01, JSON.stringify(b1135 && { dir: b1135.direction, leg: Number(b1135.legFrac.toFixed(2)), stop: b1135.stopIndex }));
check('5-5 12:19 운행 중 · 12:20 운행 종료(부평 도착)', Boolean(rideAt(12, 19)) && !rideAt(12, 20));
const est = estimateUpArriveMinutes('08:30', '', '10:50');
check('5-6 양재 도착 - 이면 양재 출발 20분 전 추정 표시', est.minutes === 10 * 60 + 30 && est.estimated === true, JSON.stringify(est));
const exact = estimateUpArriveMinutes('09:10', '11:10', '11:30');
check('5-7 양재 도착 있으면 실제 값 사용', exact.minutes === 11 * 60 + 10 && exact.estimated === false, JSON.stringify(exact));
// 24:xx~25:xx 자정 넘김 회차 (오후 2회차 7번 23:00~25:40)
const lateTrip = trips31.find((t) => t.start === 23 * 60 && t.end === 25 * 60 + 40);
check('5-8 오후 2회차 7번: 23:00 출발 → 양재도착 24:10(추정) → 양재출발 24:30 → 부평도착 25:40', lateTrip && lateTrip.upArrive === 24 * 60 + 10 && lateTrip.downStart === 24 * 60 + 30 && lateTrip.end === 25 * 60 + 40, JSON.stringify(lateTrip));
const lateAt0040 = collectActiveBuses(trips31, 40, upStops, downStops, trips31).find((b) => b.start === 23 * 60 && b.end === 25 * 60 + 40);
check('5-9 다음 날 00:40에도 전날 25:40 회차가 하행 운행 중', lateAt0040 && lateAt0040.direction === 'down' && lateAt0040.legFrac > 0 && lateAt0040.legFrac < 1, JSON.stringify(lateAt0040 && { dir: lateAt0040.direction, leg: Number(lateAt0040.legFrac.toFixed(2)) }));

// ── 6. localStore 스냅샷 반영 ───────────────────────────────────
const store = createLocalStore();
const snapSong = await store.fetchSnapshot({ id: 'u-driver-song', name: '송준석', employee_no: 'M-09503', role: 'driver', route: '9500번', fixed_car: '4559호', password_changed: false });
check('6-1 localStore 스냅샷: 12/31 송준석 myDates 부평 도착 포함', JSON.stringify(snapSong.dispatch.myDates.find((d) => d.key === '2026-12-31').trips) === JSON.stringify(['1회차 08:30~12:20', '2회차 없음']), JSON.stringify(snapSong.dispatch.myDates.find((d) => d.key === '2026-12-31').trips));
const snapKim = await store.fetchSnapshot({ id: 'u-driver-김현', name: '김현', employee_no: 'D-008', role: 'driver', route: '9500번', password_changed: false });
const kim31 = snapKim.dispatch.myDates.find((d) => d.key === '2026-12-31');
check('6-2 localStore 스냅샷: 김현(12/31 9500번 오전 08번) 1회차 07:10~11:00', kim31 && JSON.stringify(kim31.trips) === JSON.stringify(['1회차 07:10~11:00', '2회차 없음']), JSON.stringify(kim31 && kim31.trips));

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
