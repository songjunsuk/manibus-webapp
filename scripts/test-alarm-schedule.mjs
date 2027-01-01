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
  buildDayAlarmsForLeads,
  buildDepartureAlarms,
  buildDepartureAlarmsForLeads,
  claimAlarmKey,
  loadSentAlarmKeys,
  departureAlarmTitle,
  departureAlarmKey,
  departureAlarmNotificationTitle,
  departureAlarmNotificationBody,
  originName,
  turnaroundName,
  ALARM_HORIZON_MS,
  LEAD_MINUTE_OPTIONS,
  normalizeLeadMinutesList,
  primaryLeadMinutes,
  leadMinutesLabel,
  normalizeAlarmPrefs,
  DEFAULT_ALARM_PREFS,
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

// ── 9. 알람 시점 목록 정규화 · 저장값 마이그레이션 (10분 전 / 5분 전 / 둘 다) ──
check(
  '9-1 normalizeLeadMinutesList: [10,5] 순 정리 · 단독 유지 · 빈 값은 [10]',
  LEAD_MINUTE_OPTIONS.join(',') === '10,5' &&
    normalizeLeadMinutesList([5, 10]).join(',') === '10,5' &&
    normalizeLeadMinutesList([5]).join(',') === '5' &&
    normalizeLeadMinutesList([10]).join(',') === '10' &&
    normalizeLeadMinutesList([]).join(',') === '10' &&
    normalizeLeadMinutesList([3, 7]).join(',') === '10' &&
    normalizeLeadMinutesList(undefined).join(',') === '10',
  `${normalizeLeadMinutesList([5, 10])} / ${normalizeLeadMinutesList([5])} / ${normalizeLeadMinutesList([])}`,
);
check(
  '9-2 primaryLeadMinutes: 10 포함 → 10, 5만 → 5',
  primaryLeadMinutes([10, 5]) === 10 && primaryLeadMinutes([5]) === 5 && primaryLeadMinutes([10]) === 10,
);
check(
  '9-3 기본값: enabled false · leadMinutes 10 · leadMinutesList [10]',
  DEFAULT_ALARM_PREFS.enabled === false && DEFAULT_ALARM_PREFS.leadMinutes === 10 &&
    DEFAULT_ALARM_PREFS.leadMinutesList.join(',') === '10',
  JSON.stringify(DEFAULT_ALARM_PREFS),
);
const legacy10 = normalizeAlarmPrefs({ enabled: true, leadMinutes: 10 });
const legacy5 = normalizeAlarmPrefs({ enabled: true, leadMinutes: 5 });
const newBoth = normalizeAlarmPrefs({ enabled: true, leadMinutes: 10, leadMinutesList: [10, 5] });
const newFiveOnly = normalizeAlarmPrefs({ enabled: true, leadMinutes: 10, leadMinutesList: [5] });
const badPrefs = normalizeAlarmPrefs({ enabled: true, leadMinutesList: [3] });
const nullPrefs = normalizeAlarmPrefs(null);
check(
  '9-4 예전 저장값 {enabled, leadMinutes} 마이그레이션',
  legacy10.enabled === true && legacy10.leadMinutesList.join(',') === '10' && legacy10.leadMinutes === 10 &&
    legacy5.leadMinutesList.join(',') === '5' && legacy5.leadMinutes === 5,
  `${JSON.stringify(legacy10)} / ${JSON.stringify(legacy5)}`,
);
check(
  '9-5 새 저장값: 둘 다 [10,5] · 5분 단독 [5] 대표값 5 · 잘못된 값은 [10] · null은 기본값',
  newBoth.leadMinutesList.join(',') === '10,5' && newBoth.leadMinutes === 10 &&
    newFiveOnly.leadMinutesList.join(',') === '5' && newFiveOnly.leadMinutes === 5 &&
    badPrefs.leadMinutesList.join(',') === '10' &&
    nullPrefs.enabled === false && nullPrefs.leadMinutesList.join(',') === '10',
  `${JSON.stringify(newBoth)} / ${JSON.stringify(newFiveOnly)} / ${JSON.stringify(badPrefs)}`,
);

// ── 10. 제목 · 키: 10분 전은 기존 키 유지, 5분 전은 접미사로 분리 ──
check(
  '10-1 제목: [10,5] → "부평·양재 출발 10분·5분 전 알람" · [5] → "5분 전 알람" · 라벨',
  departureAlarmTitle('9500번', [10, 5]) === '부평·양재 출발 10분·5분 전 알람' &&
    departureAlarmTitle('9500번', [5]) === '부평·양재 출발 5분 전 알람' &&
    departureAlarmTitle('9500번', [10]) === '부평·양재 출발 10분 전 알람' &&
    leadMinutesLabel([10, 5]) === '10분·5분 전' && leadMinutesLabel([5]) === '5분 전',
  `${departureAlarmTitle('9500번', [10, 5])} / ${leadMinutesLabel([10, 5])}`,
);
check(
  '10-2 키: 10분은 기존 형식 그대로 · 5분은 |5m 접미사',
  departureAlarmKey('2026-12-31', '오전', 1, 'yangjae', '12:10') === '2026-12-31|오전|1|yangjae|12:10' &&
    departureAlarmKey('2026-12-31', '오전', 1, 'yangjae', '12:10', 10) === '2026-12-31|오전|1|yangjae|12:10' &&
    departureAlarmKey('2026-12-31', '오전', 1, 'yangjae', '12:10', 5) === '2026-12-31|오전|1|yangjae|12:10|5m',
);

// ── 11. 5분 전 단독 · 둘 다(10분+5분) 알람 예약 ──
const five1231 = buildDayAlarmsForLeads(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', [5]);
check(
  '11-1 12/31 5분 전 단독: 부평 08:25 · 양재 10:45 (키에 |5m)',
  five1231.length === 2 && five1231.map((a) => a.alarmTime).join(',') === '08:25,10:45' &&
    five1231.every((a) => a.leadMinutes === 5) &&
    five1231[0].key === '2026-12-31|오전|0|bupyeong|08:30|5m' &&
    five1231[1].key === '2026-12-31|오전|0|yangjae|10:50|5m' &&
    five1231[0].title === '[마니버스] 부평 출발 5분 전' &&
    five1231[0].triggerAt === dt(2026, 12, 31, 8, 25) &&
    five1231[1].triggerAt === dt(2026, 12, 31, 10, 45),
  five1231.map(brief).join(' / '),
);
const ten1231 = buildDayAlarmsForLeads(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', [10]);
check(
  '11-2 12/31 10분 전 단독: 기존과 동일 08:20 · 10:40',
  ten1231.map((a) => a.alarmTime).join(',') === '08:20,10:40' && ten1231.every((a) => a.leadMinutes === 10),
  ten1231.map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
const both1231 = buildDayAlarmsForLeads(songDay('2026-12-31'), dayOf('2026-12-31'), '송준석', [10, 5]);
check(
  '11-3 12/31 둘 다: 4건 시간 순 08:20 · 08:25 · 10:40 · 10:45 · 키 4개 모두 다름',
  both1231.length === 4 && both1231.map((a) => a.alarmTime).join(',') === '08:20,08:25,10:40,10:45' &&
    new Set(both1231.map((a) => a.key)).size === 4 &&
    both1231.map((a) => a.leadMinutes).join(',') === '10,5,10,5' &&
    both1231.every((a, i) => i === 0 || both1231[i - 1].triggerAt <= a.triggerAt),
  both1231.map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
const both1230 = buildDayAlarmsForLeads(songDay('2026-12-30'), dayOf('2026-12-30'), '송준석', [5, 10]);
check(
  '11-4 12/30 2회차 둘 다: 8건 시간 순 05:20 · 05:25 · 07:30 · 07:35 · 09:40 · 09:45 · 12:00 · 12:05',
  both1230.length === 8 &&
    both1230.map((a) => a.alarmTime).join(',') === '05:20,05:25,07:30,07:35,09:40,09:45,12:00,12:05',
  both1230.map((a) => a.alarmTime).join(','),
);
check(
  '11-5 알람 없는 휴무일은 둘 다 켜도 0건',
  buildDayAlarmsForLeads(songDay('2027-01-02'), dayOf('2027-01-02'), '송준석', [10, 5]).length === 0,
);

// ── 12. 둘 다 켰을 때 중복 발송 방지 키 독립 동작 ──
const mem2 = new Map();
const storage2 = {
  getItem: (k) => (mem2.has(k) ? mem2.get(k) : null),
  setItem: (k, v) => { mem2.set(k, v); },
};
const k10 = '2026-12-31|오전|0|bupyeong|08:30';
const k5 = '2026-12-31|오전|0|bupyeong|08:30|5m';
check(
  '12-1 같은 출발의 10분 키와 5분 키는 서로 독립: 둘 다 첫 claim true',
  claimAlarmKey('u3', k10, t0, storage2) === true && claimAlarmKey('u3', k5, t0, storage2) === true,
);
check(
  '12-2 각각 두 번째 claim 은 false (따로 기록)',
  claimAlarmKey('u3', k10, t0 + 1000, storage2) === false && claimAlarmKey('u3', k5, t0 + 1000, storage2) === false &&
    Object.keys(loadSentAlarmKeys('u3', t0, storage2)).length === 2,
  JSON.stringify(loadSentAlarmKeys('u3', t0, storage2)),
);

// ── 13. 지금 이후 예약 목록: 둘 다 켜면 10분·5분 알람이 모두 시간 순으로 ──
const both0900 = buildDepartureAlarmsForLeads(DATA.myDates, DATA.dates, '송준석', [10, 5], dt(2026, 12, 31, 9, 0));
const bothAlone = buildDepartureAlarmsForLeads(DATA.myDates, DATA.dates, '송준석', [10], dt(2026, 12, 31, 9, 0));
const bothFive = buildDepartureAlarmsForLeads(DATA.myDates, DATA.dates, '송준석', [5], dt(2026, 12, 31, 9, 0));
check(
  '13-1 09:00 기준 둘 다 = 10분 단독 + 5분 단독 개수 합 · 모든 키 중복 없음',
  both0900.length === bothAlone.length + bothFive.length && both0900.length === early0900.length * 2 &&
    new Set(both0900.map((a) => a.key)).size === both0900.length,
  `${both0900.length} = ${bothAlone.length} + ${bothFive.length}`,
);
check(
  '13-2 1/1 (07:05 부평 → 09:20 양재): 06:55 · 07:00 · 09:10 · 09:15 순',
  both0900.filter((a) => a.dateKey === '2027-01-01').map((a) => a.alarmTime).join(',') === '06:55,07:00,09:10,09:15' &&
    both0900.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05|5m' && a.triggerAt === dt(2027, 1, 1, 7, 0)) &&
    both0900.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05' && a.triggerAt === dt(2027, 1, 1, 6, 55)),
  both0900.filter((a) => a.dateKey === '2027-01-01').map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);
check(
  '13-3 1/3 오후: 14:20 · 14:25 · 16:45 · 16:50 · 19:40 · 19:45 · 21:30 · 21:35 순',
  both0900.filter((a) => a.dateKey === '2027-01-03').map((a) => a.alarmTime).join(',') ===
    '14:20,14:25,16:45,16:50,19:40,19:45,21:30,21:35',
  both0900.filter((a) => a.dateKey === '2027-01-03').map((a) => a.alarmTime).join(','),
);
check(
  '13-4 모든 알람 시간 순 정렬 · 10분 전 알람을 보낸 기록이 있어도 5분 전 알람은 남는다',
  both0900.every((a, i) => i === 0 || both0900[i - 1].triggerAt <= a.triggerAt) &&
    (() => {
      const sentOnly10 = { '2027-01-01|오전|0|bupyeong|07:05': dt(2026, 12, 31, 9, 0) };
      const rest = buildDepartureAlarmsForLeads(DATA.myDates, DATA.dates, '송준석', [10, 5], dt(2026, 12, 31, 9, 0), undefined, sentOnly10);
      return !rest.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05') &&
        rest.some((a) => a.key === '2027-01-01|오전|0|bupyeong|07:05|5m');
    })(),
);

// ── 14. 5분 전 단독 예약 목록: 시간 순 · 지난 알람 제외 ──
check(
  '14-1 09:00 기준 5분 단독: 지난 알람 없이 모두 지금 이후 · 12/31 양재 10:45 포함',
  bothFive.every((a) => a.triggerAt > dt(2026, 12, 31, 9, 0)) &&
    bothFive.every((a) => a.leadMinutes === 5) &&
    bothFive[0].key === '2026-12-31|오전|0|yangjae|10:50|5m' && bothFive[0].alarmTime === '10:45' &&
    bothFive.every((a, i) => i === 0 || bothFive[i - 1].triggerAt <= a.triggerAt),
  bothFive.slice(0, 2).map((a) => `${a.key}@${a.alarmTime}`).join(' / '),
);

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
