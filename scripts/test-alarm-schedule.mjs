// 회차별 부평 출발 · 양재 출발 10분 전 알람 스케줄 단위 테스트
// 실행: npm run test:alarm  (node scripts/test-alarm-schedule.mjs)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-alarm');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/alarmSchedule.ts')}';`,
    `export * from '${join('src/lib/date.ts')}';`,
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
  buildDayAlarms,
  buildDepartureAlarms,
  claimAlarmKey,
  loadSentAlarmKeys,
  departureAlarmTitle,
  departureAlarmKey,
  departureAlarmNotificationTitle,
  departureAlarmNotificationBody,
  originName,
  turnaroundName,
  ALARM_HORIZON_MS,
  SEED_DISPATCH,
  applyOfficial9500ToDispatch,
  buildMyDatesForDriver,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const dt = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
const brief = (a) => JSON.stringify({
  key: a.key, dep: a.dep, alarmTime: a.alarmTime, kind: a.kind, place: a.place, title: a.title, body: a.body,
  at: new Date(a.triggerAt).toISOString(),
});

// 공식 평일 시간표(양재 도착·부평 도착)가 채워진 배차 데이터
const DATA = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석');
const dayOf = (key) => DATA.dates.find((d) => d.key === key);
const songDay = (key) => DATA.myDates.find((d) => d.key === key);

// ── 1. 송준석 12/31 (오전 12번 · 4559호: 부평 08:30 → 양재 10:50) ──
const a1231 = buildDayAlarms(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', 10);
check('1-1 12/31 알람은 2건 (부평 08:20 · 양재 10:40)', a1231.length === 2, a1231.map(brief).join(' / '));
const [b31, y31] = a1231;
check(
  '1-2 부평 출발 10분 전 08:20 · 키 · 문구',
  b31.kind === 'bupyeong' && b31.dep === '08:30' && b31.alarmTime === '08:20' &&
    b31.key === '2026-12-31|오전|0|bupyeong|08:30' && b31.triggerAt === dt(2026, 12, 31, 8, 20) &&
    b31.title === '[마니버스] 부평 출발 10분 전' && b31.body === '9500번 · 4559호 · 08:30 부평 출발 준비하세요.',
  brief(b31),
);
check(
  '1-3 양재 출발 10분 전 10:40 · 키 · 문구',
  y31.kind === 'yangjae' && y31.dep === '10:50' && y31.alarmTime === '10:40' &&
    y31.key === '2026-12-31|오전|0|yangjae|10:50' && y31.triggerAt === dt(2026, 12, 31, 10, 40) &&
    y31.title === '[마니버스] 양재 출발 10분 전' && y31.body === '9500번 · 4559호 · 10:50 양재 출발 준비하세요.',
  brief(y31),
);
check('1-4 홈 카드 제목: 부평·양재 출발 10분 전 알람', departureAlarmTitle('9500번', 10) === '부평·양재 출발 10분 전 알람', departureAlarmTitle('9500번', 10));
check('1-5 알림 제목·본문 헬퍼', departureAlarmNotificationTitle('양재', 10) === '[마니버스] 양재 출발 10분 전' && departureAlarmNotificationBody('9500번', '4559호', '10:50', '양재') === '9500번 · 4559호 · 10:50 양재 출발 준비하세요.');
check('1-6 중복 방지 키 헬퍼', departureAlarmKey('2026-12-31', '오전', 1, 'yangjae', '12:10') === '2026-12-31|오전|1|yangjae|12:10');

// ── 2. 송준석 12/30 (오전 03번: 1회차 05:30→07:40 / 2회차 09:50→12:10) ──
const a1230 = buildDayAlarms(songDay('2026-12-30'), dayOf('2026-12-30'), '송준석', 10);
check('2-1 12/30 2회차 → 알람 4건', a1230.length === 4, a1230.map(brief).join(' / '));
check(
  '2-2 05:20(1회차 부평) · 07:30(1회차 양재) · 09:40(2회차 부평) · 12:00(2회차 양재)',
  a1230.map((a) => a.alarmTime).join(',') === '05:20,07:30,09:40,12:00' &&
    a1230.map((a) => a.key).join(',') ===
      '2026-12-30|오전|0|bupyeong|05:30,2026-12-30|오전|0|yangjae|07:40,2026-12-30|오전|1|bupyeong|09:50,2026-12-30|오전|1|yangjae|12:10',
  a1230.map((a) => a.key).join(','),
);
check(
  '2-3 2회차 양재 알림 문구',
  a1230[3].title === '[마니버스] 양재 출발 10분 전' && a1230[3].body === '9500번 · 4559호 · 12:10 양재 출발 준비하세요.' && a1230[3].tripLabel === '2회차',
  brief(a1230[3]),
);
check('2-4 2회차 부평 알림 시각 09:40', a1230[2].triggerAt === dt(2026, 12, 30, 9, 40) && a1230[2].dep === '09:50', brief(a1230[2]));

// ── 3. 지금(12/31 10:30) 기준 예약 목록: 지난 08:20 제외 · 10:40 포함 · 7일 이내 ──
const now1030 = dt(2026, 12, 31, 10, 30);
const future = buildDepartureAlarms(DATA.myDates, DATA.dates, '송준석', 10, now1030);
check(
  '3-1 10:30 기준: 12/31 지난 부평 08:20 은 빠지고 양재 10:40 이 첫 알람',
  future[0].key === '2026-12-31|오전|0|yangjae|10:50' && future[0].triggerAt === dt(2026, 12, 31, 10, 40),
  future.slice(0, 3).map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
check(
  '3-2 지난(triggerAt ≤ now) 알람은 포함하지 않는다',
  future.every((a) => a.triggerAt > now1030),
);
check(
  '3-3 7일 이내 알람만 포함',
  future.every((a) => a.triggerAt <= now1030 + ALARM_HORIZON_MS),
);
check(
  '3-4 다음 배차일 1/1 (07:05 부평 → 09:20 양재) 알람 포함: 06:55 · 09:10',
  future.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05' && a.alarmTime === '06:55') &&
    future.some((a) => a.key === '2027-01-01|오전|0|yangjae|09:20' && a.alarmTime === '09:10'),
  future.filter((a) => a.dateKey === '2027-01-01').map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
check(
  '3-5 휴무일(1/2)은 알람 없음',
  !future.some((a) => a.dateKey === '2027-01-02'),
);
check(
  '3-6 모든 알람이 시간 순 정렬',
  future.every((a, i) => i === 0 || future[i - 1].triggerAt <= a.triggerAt),
);
const now1010 = dt(2026, 12, 31, 10, 10);
const before = buildDepartureAlarms(DATA.myDates, DATA.dates, '송준석', 10, now1010);
check(
  '3-7 10:10 기준: 12/31 둘 다 남음 (08:20 은 지났으니 10:40 만)',
  before[0].key === '2026-12-31|오전|0|yangjae|10:50',
  before.slice(0, 2).map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
const early0900 = buildDepartureAlarms(DATA.myDates, DATA.dates, '송준석', 10, dt(2026, 12, 31, 9, 0));
check(
  '3-8 09:00 기준: 12/31 양재 10:40 예약, 1/1 06:55·09:10 예약, 1/3·1/4 오후 회차도 예약',
  early0900[0].key === '2026-12-31|오전|0|yangjae|10:50' &&
    early0900.some((a) => a.key === '2027-01-03|오후|0|bupyeong|14:30') &&
    early0900.some((a) => a.key === '2027-01-03|오후|0|yangjae|16:55'),
  early0900.filter((a) => a.dateKey >= '2027-01-03').map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
check(
  '3-9 1/3 오후 회차 2개 = 부평·양재 4알람 (14:20·16:45·19:40·21:30)',
  early0900.filter((a) => a.dateKey === '2027-01-03').map((a) => a.alarmTime).join(',') === '14:20,16:45,19:40,21:30',
  early0900.filter((a) => a.dateKey === '2027-01-03').map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);

// ── 4. 이미 보낸 알람(중복 방지 키) 제외 ──
const sent = { '2026-12-31|오전|0|yangjae|10:50': now1030, '2027-01-01|오전|0|bupyeong|07:05': now1030 };
const afterSent = buildDepartureAlarms(DATA.myDates, DATA.dates, '송준석', 10, now1030, undefined, sent);
check(
  '4-1 보낸 키는 예약에서 제외',
  !afterSent.some((a) => a.key === '2026-12-31|오전|0|yangjae|10:50') &&
    !afterSent.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05') &&
    afterSent.some((a) => a.key === '2027-01-01|오전|0|yangjae|09:20'),
  afterSent.slice(0, 3).map((a) => a.key).join(' / '),
);

// ── 5. 다른 노선(1000번) 기사: 기점 석남 · 회차지 홍대입구 ──
const imDays = buildMyDatesForDriver('임성호');
const imDay = imDays.find((d) => d.key === '2026-12-31');
const imAlarms = buildDayAlarms(imDay, dayOf('2026-12-31'), '임성호', 10);
check(
  '5-1 1000번 임성호 12/31: 1회차 05:00→06:10 · 2회차 09:00→10:25 → 알람 4건',
  imAlarms.length === 4 && imAlarms.map((a) => a.alarmTime).join(',') === '04:50,06:00,08:50,10:15',
  imAlarms.map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
check(
  '5-2 1000번 문구: 석남·홍대입구',
  originName('1000번') === '석남' && turnaroundName('1000번') === '홍대입구' &&
    imAlarms[0].title === '[마니버스] 석남 출발 10분 전' && imAlarms[1].title === '[마니버스] 홍대입구 출발 10분 전' &&
    imAlarms[1].body === '1000번 · 4784호 · 06:10 홍대입구 출발 준비하세요.',
  `${imAlarms[0].title} / ${imAlarms[1].title} / ${imAlarms[1].body}`,
);

// ── 6. 자정 넘김(24:xx) · 상세 없는 날 폴백 ──
const synthDay = {
  key: '2026-12-31', label: '12/31', dow: '목', type: '오후', route: '9500번', order: '01', car: '4591호',
  firstStart: '20:50', trips: [],
};
const synthDispatch = {
  key: '2026-12-31', label: '12/31', dow: '목', reserves: {}, spOffDuty: [], routes: {
    '9500번': {
      route: '9500번', reserve: '', offDuty: [], notes: [],
      shifts: {
        오후: {
          tripLabels: ['4회차'], rows: [{
            seq: '01', car: '4591', driver: '테스트', t1: '', t2: '', trips: [
              { label: '4회차', start: '22:30', end: '24:10' },
            ],
          }],
        },
      },
    },
  },
};
const synth = buildDayAlarms(synthDay, synthDispatch, '테스트', 10);
check(
  '6-1 자정 넘김 양재 출발 24:10 → 알람 24:00 (다음 날 00:00)',
  synth.length === 2 && synth[1].dep === '24:10' && synth[1].triggerAt === dt(2027, 1, 1, 0, 0),
  synth.map(brief).join(' / '),
);
const fallback = buildDayAlarms(
  { key: '2026-12-31', label: '12/31', dow: '목', type: '오전', route: '9500번', order: '12', car: '4559호', firstStart: '08:30', trips: ['1회차 08:30~12:20', '2회차 없음'] },
  undefined,
  '송준석',
  10,
);
check(
  '6-2 상세 데이터 없으면 요약의 부평 출발만으로 알람 1건(양재는 생략)',
  fallback.length === 1 && fallback[0].kind === 'bupyeong' && fallback[0].alarmTime === '08:20',
  fallback.map(brief).join(' / '),
);
check('6-3 지난 날짜·휴무일은 알람 없음', buildDayAlarms(songDay('2027-01-02'), dayOf('2027-01-02'), '송준석', 10).length === 0);

// ── 7. 중복 발송 방지 기록 (localStorage 모사) ──
const mem = new Map();
const storage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, v); },
};
const t0 = dt(2026, 12, 31, 10, 40);
check('7-1 첫 claim 은 true', claimAlarmKey('u1', '2026-12-31|오전|0|yangjae|10:50', t0, storage) === true);
check('7-2 같은 키 두 번째 claim 은 false (중복 발송 방지)', claimAlarmKey('u1', '2026-12-31|오전|0|yangjae|10:50', t0 + 1000, storage) === false);
check('7-3 다른 키는 true', claimAlarmKey('u1', '2027-01-01|오전|0|bupyeong|07:05', t0, storage) === true);
const loaded = loadSentAlarmKeys('u1', t0, storage);
check('7-4 저장된 키 2건', Object.keys(loaded).length === 2, JSON.stringify(loaded));
const later = loadSentAlarmKeys('u1', t0 + 8 * 24 * 60 * 60 * 1000, storage);
check('7-5 8일 뒤에는 TTL 지나 비워진다', Object.keys(later).length === 0, JSON.stringify(later));
check('7-6 다른 사용자 기록은 분리', Object.keys(loadSentAlarmKeys('u2', t0, storage)).length === 0);

// ── 8. 9500번 12/31 전 기사: 모든 회차에 양재 출발 알람이 있다 ──
let checkedDrivers = 0;
let missingYangjae = [];
['오전', '오후'].forEach((shift) => {
  const det = dayOf('2026-12-31').routes['9500번']?.shifts?.[shift];
  if (!det) return;
  det.rows.forEach((row) => {
    const myDay = {
      key: '2026-12-31', label: '12/31', dow: '목', type: shift, route: '9500번', order: row.seq,
      car: row.car.endsWith('호') ? row.car : `${row.car}호`, firstStart: row.trips[0]?.start, trips: [],
    };
    const alarms = buildDayAlarms(myDay, dayOf('2026-12-31'), row.driver, 10);
    const tripsWithEnd = row.trips.filter((t) => t.start && t.end);
    checkedDrivers += 1;
    tripsWithEnd.forEach((t, idx) => {
      const rawIdx = row.trips.indexOf(t);
      const b = alarms.find((a) => a.kind === 'bupyeong' && a.dep === t.start && a.tripIdx === rawIdx);
      const y = alarms.find((a) => a.kind === 'yangjae' && a.dep === t.end && a.tripIdx === rawIdx);
      if (!b || !y || y.key !== `2026-12-31|${shift}|${rawIdx}|yangjae|${t.end}`) missingYangjae.push(`${row.driver}${shift}${t.label}`);
    });
  });
});
check('8-1 12/31 9500번 전 기사 전 회차: 부평·양재 알람 모두 생성', checkedDrivers > 20 && missingYangjae.length === 0, `drivers=${checkedDrivers} missing=${missingYangjae.slice(0, 5).join(',')}`);

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
