// 기사모드 '내 화면·내 알람만 임시 순번 변경' 단위 테스트 (sw v41 · personal_order_swaps · dispatch-alarm v7)
// 실행: npm run test:personal-order-swap  (node scripts/test-personal-order-swap.mjs)
import { build, transform } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-personal-order-swap');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/personalOrderSwap.ts')}';`,
    `export { buildDayAlarms, buildDayAlarmsForLeads, buildDepartureAlarmsForLeads } from '${join('src/lib/alarmSchedule.ts')}';`,
    `export { applyOfficial9500ToDispatch } from '${join('src/data/official9500.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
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
  PERSONAL_ORDER_SWAP_STORAGE_KEY,
  personalSwapKey,
  sanitizePersonalSwap,
  loadPersonalSwaps,
  savePersonalSwap,
  savePersonalSwaps,
  removePersonalSwap,
  getPersonalSwap,
  mergePersonalSwaps,
  swapAlarmTrips,
  buildPersonalOrderSwapRow,
  personalOrderSwapFromRow,
  partnerTripsToMyDayTrips,
  applyPersonalSwapToEntry,
  getSwapCandidates,
  createPersonalOrderSwap,
  applyPersonalSwapToDispatchDay,
  applyPersonalSwapsToMyDates,
  applyPersonalSwapsToAlarmInputs,
  buildDayAlarms,
  buildDayAlarmsForLeads,
  buildDepartureAlarmsForLeads,
  applyOfficial9500ToDispatch,
  SEED_DISPATCH,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const clone = (value) => JSON.parse(JSON.stringify(value));

// ── 0. 기준 데이터 (시드 1/3 9500번 · 송준석 오후 10 · 4559호) ────────────
const seed = applyOfficial9500ToDispatch(clone(SEED_DISPATCH), '송준석');
const jan3 = seed.dates.find((d) => d.key === '2027-01-03');
const myDay = seed.myDates.find((d) => d.key === '2027-01-03');
check('0-1 시드 1/3 송준석 = 9500번 오후 10 · 4559호', myDay && myDay.type === '오후' && myDay.order === '10' && myDay.car === '4559호', myDay ? `${myDay.type} ${myDay.order} ${myDay.car}` : 'none');
check('0-2 시드 1/3 송준석 첫 출발 14:30', myDay && myDay.firstStart === '14:30');
check('0-3 저장 키 상수 = manibus.personalOrderSwap.v1', PERSONAL_ORDER_SWAP_STORAGE_KEY === 'manibus.personalOrderSwap.v1');
check('0-4 personalSwapKey 형식 = 이름::날짜', personalSwapKey('송준석', '2027-01-03') === '송준석::2027-01-03');

// ── 1. getSwapCandidates: 본인 제외 · 동일 노선 · 정렬 ─────────────────────
const cands = getSwapCandidates(jan3, '9500번', '송준석');
check('1-1 후보는 같은 노선 오전/오후 기사 19명(본인 제외)', cands.length === 19, `len=${cands.length}`);
check('1-2 후보에 본인(송준석) 없음', !cands.some((c) => c.name === '송준석'));
check('1-3 모든 후보가 같은 노선(9500번)', cands.every((c) => c.route === '9500번'));
const offCands = getSwapCandidates(jan3, '1000번', '송준석');
check('1-4 다른 노선(1000번) 후보는 1000번 기사 전원(오전 12 + 오후 12)', offCands.length === 24 && offCands.every((c) => c.route === '1000번') && !offCands.some((c) => c.name === '송준석'), `len=${offCands.length}`);
check('1-5 없는 노선/배차표 없음 → 빈 목록', getSwapCandidates(jan3, '9999번', '송준석').length === 0 && getSwapCandidates(undefined, '9500번', '송준석').length === 0);
check('1-6 정렬: 오전 10명(01→10) 뒤 오후 9명(01→09)', cands.slice(0, 10).every((c) => c.shift === '오전') && cands.slice(10).every((c) => c.shift === '오후') && cands.slice(0, 10).map((c) => c.order).join(',') === '01,02,03,04,05,06,07,08,09,10' && cands.slice(10).map((c) => c.order).join(',') === '01,02,03,04,05,06,07,08,09', cands.slice(10).map((c) => c.order).join(','));
const seok = cands.find((c) => c.name === '석성근');
check('1-7 석성근 후보 = 오후 · 09 · 4585호 · 첫 출발 14:00 · 14:00~21:15', seok && seok.shift === '오후' && seok.order === '09' && seok.car === '4585호' && seok.firstStart === '14:00' && seok.timeRange === '14:00~21:15', JSON.stringify({ shift: seok?.shift, order: seok?.order, car: seok?.car, firstStart: seok?.firstStart, timeRange: seok?.timeRange }));
const lee = cands.find((c) => c.name === '이성은');
check('1-8 이성은(오전 01 · 4590호) 후보 = 오전 · 01 · 05:00~11:45', lee && lee.shift === '오전' && lee.order === '01' && lee.car === '4590호' && lee.timeRange === '05:00~11:45', JSON.stringify({ shift: lee?.shift, order: lee?.order, car: lee?.car, timeRange: lee?.timeRange }));
const bae = cands.find((c) => c.name === '배정민');
check('1-9 회차가 1개뿐인 기사(배정민) timeRange = 07:05~09:20', bae && bae.timeRange === '07:05~09:20', bae?.timeRange);
const candsClone = clone(cands);
getSwapCandidates(jan3, '9500번', '송준석');
check('1-10 후보 조회가 원본 배차표를 mutate 하지 않음', JSON.stringify(jan3) === JSON.stringify(seed.dates.find((d) => d.key === '2027-01-03')) && candsClone.length === 19);

// ── 2. time_only ('순번·시간만'): car 보존 + 순번·시간·회차·교대조 교체 ──────
const swapTime = createPersonalOrderSwap('2027-01-03', '송준석', seok, 'time_only', '2027-01-03T00:00:00.000Z');
check('2-1 swap 레코드 필드(time_only)', swapTime.date === '2027-01-03' && swapTime.driverName === '송준석' && swapTime.partnerName === '석성근' && swapTime.partnerRoute === '9500번' && swapTime.partnerShift === '오후' && swapTime.partnerOrder === '09' && swapTime.partnerCar === '4585호' && swapTime.partnerTimeRange === '14:00~21:15' && swapTime.partnerFirstStart === '14:00' && swapTime.mode === 'time_only' && Array.isArray(swapTime.partnerTrips) && swapTime.partnerTrips.length === 3);
const myDayBefore = clone(myDay);
const appliedTime = applyPersonalSwapToEntry(myDay, swapTime);
check('2-2 time_only: 차량(car)은 본인 원래 차 4559호 유지', appliedTime.car === '4559호', appliedTime.car);
check('2-3 time_only: 순번 10 → 09', appliedTime.order === '09', appliedTime.order);
check('2-4 time_only: 교대조 오후 유지(상대 교대조)', appliedTime.type === '오후');
check('2-5 time_only: 첫 출발 14:30 → 14:00', appliedTime.firstStart === '14:00', appliedTime.firstStart);
check('2-6 time_only: 회차 교체(2회차 14:00~16:20 · 3회차 19:20~21:15)', appliedTime.trips.length === 2 && appliedTime.trips[0] === '2회차 14:00~16:20' && appliedTime.trips[1] === '3회차 19:20~21:15', JSON.stringify(appliedTime.trips));
check('2-7 time_only: 마지막 회차지 출발(lastTurnaroundDep) = 21:15', appliedTime.lastTurnaroundDep === '21:15', appliedTime.lastTurnaroundDep);
check('2-8 표시용 메타(originalOrder/originalCar/swappedWith/swapMode/timeRange)', appliedTime.originalOrder === '10' && appliedTime.originalCar === '4559호' && appliedTime.swappedWith === '석성근' && appliedTime.swapMode === 'time_only' && appliedTime.timeRange === '14:00~21:15');
check('2-9 원본 MyDay 객체 불변(mutate 없음)', JSON.stringify(myDay) === JSON.stringify(myDayBefore));
check('2-10 반환 객체는 원본과 다른 새 객체', appliedTime !== myDay && appliedTime.trips !== myDay.trips);
check('2-11 key/date/label/dow/route 등 나머지 필드 보존', appliedTime.key === myDay.key && appliedTime.date === undefined && appliedTime.label === myDay.label && appliedTime.dow === myDay.dow && appliedTime.route === myDay.route);

// 교대조가 바뀌는 경우(오후 → 오전 이성은)
const swapCross = createPersonalOrderSwap('2027-01-03', '송준석', lee, 'time_only');
const appliedCross = applyPersonalSwapToEntry(myDay, swapCross);
check('2-12 오전 기사와 바꾸면 교대조(type)=오전 · 순번=01 · 첫 출발=05:00', appliedCross.type === '오전' && appliedCross.order === '01' && appliedCross.firstStart === '05:00', `${appliedCross.type} ${appliedCross.order} ${appliedCross.firstStart}`);
check('2-13 오전 회차 교체(1회차 05:00~06:50 · 2회차 09:20~11:45)', appliedCross.trips.length === 2 && appliedCross.trips[0] === '1회차 05:00~06:50' && appliedCross.trips[1] === '2회차 09:20~11:45', JSON.stringify(appliedCross.trips));
check('2-14 오전 교대조 swap 도 차량은 본인 차 유지(time_only)', appliedCross.car === '4559호');

// ── 3. with_car ('차량까지 같이'): 차량번호까지 교체 ─────────────────────
const swapCar = createPersonalOrderSwap('2027-01-03', '송준석', seok, 'with_car');
const myDayBeforeCar = clone(myDay);
const appliedCar = applyPersonalSwapToEntry(myDay, swapCar);
check('3-1 with_car: 차량 4559호 → 4585호 교체', appliedCar.car === '4585호', appliedCar.car);
check('3-2 with_car: 순번·첫 출발·회차도 상대 것', appliedCar.order === '09' && appliedCar.firstStart === '14:00' && appliedCar.trips[0] === '2회차 14:00~16:20');
check('3-3 with_car 메타(originalCar=4559호 · swapMode=with_car)', appliedCar.originalCar === '4559호' && appliedCar.swapMode === 'with_car' && appliedCar.swappedWith === '석성근');
check('3-4 with_car 도 원본 MyDay 불변', JSON.stringify(myDay) === JSON.stringify(myDayBeforeCar));

// ── 4. 저장·복원(localStorage) · 되돌리기 ────────────────────────────────
function makeStorage() {
  const data = {};
  return {
    data,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
}
const store = makeStorage();
let map = savePersonalSwap(swapTime, store);
check('4-1 저장: localStorage 키 manibus.personalOrderSwap.v1 에 기록', typeof store.data[PERSONAL_ORDER_SWAP_STORAGE_KEY] === 'string' && store.data[PERSONAL_ORDER_SWAP_STORAGE_KEY].includes('석성근'));
check('4-2 저장: 키 송준석::2027-01-03', Boolean(map['송준석::2027-01-03']));
const loaded = loadPersonalSwaps(store);
check('4-3 다시 읽어도 같은 레코드', loaded['송준석::2027-01-03'] && loaded['송준석::2027-01-03'].partnerName === '석성근' && loaded['송준석::2027-01-03'].mode === 'time_only');
map = savePersonalSwap(swapCar, store);
check('4-4 같은 날짜 다시 저장하면 덮어쓰기(1건 · with_car)', Object.keys(map).length === 1 && map['송준석::2027-01-03'].mode === 'with_car');
const appliedFromStorage = applyPersonalSwapToEntry(myDay, getPersonalSwap(loadPersonalSwaps(store), '송준석', '2027-01-03'));
check('4-5 저장본으로 화면 적용 시 with_car 차량 4585호', appliedFromStorage.car === '4585호' && appliedFromStorage.order === '09');
// 스냅샷/새로고침 적용
const swappedDates = applyPersonalSwapsToMyDates(seed.myDates, '송준석', loadPersonalSwaps(store));
const dayFromSwaps = swappedDates.find((d) => d.key === '2027-01-03');
const otherDay = swappedDates.find((d) => d.key === '2027-01-04');
check('4-6 applyPersonalSwapsToMyDates: 1/3 만 변경, 1/4 는 원본 그대로', dayFromSwaps.order === '09' && dayFromSwaps.car === '4585호' && otherDay.order === '09' && otherDay.car === '4559호' && otherDay.key === '2027-01-04');
const seedMyDatesBefore = clone(seed.myDates);
applyPersonalSwapsToMyDates(seed.myDates, '송준석', loadPersonalSwaps(store));
check('4-7 applyPersonalSwapsToMyDates 는 원본 myDates 불변', JSON.stringify(seed.myDates) === JSON.stringify(seedMyDatesBefore));
// 되돌리기
map = removePersonalSwap('송준석', '2027-01-03', store);
check('4-8 removePersonalSwap: 맵에서 삭제', Object.keys(map).length === 0 && getPersonalSwap(map, '송준석', '2027-01-03') === undefined);
check('4-9 removePersonalSwap: localStorage 도 빈 맵 {}', store.data[PERSONAL_ORDER_SWAP_STORAGE_KEY] === '{}');
const restored = applyPersonalSwapsToMyDates(seed.myDates, '송준석', map).find((d) => d.key === '2027-01-03');
check('4-10 되돌리기 후 원래 배차 복원(순번 10 · 차량 4559호 · 첫 출발 14:30)', restored.order === '10' && restored.car === '4559호' && restored.firstStart === '14:30' && restored.trips[0] === myDay.trips[0] && restored.originalOrder === undefined);
// 깨진 저장값 방어
const bad = makeStorage();
bad.setItem(PERSONAL_ORDER_SWAP_STORAGE_KEY, '{broken json');
check('4-11 깨진 JSON 저장값이면 빈 맵', Object.keys(loadPersonalSwaps(bad)).length === 0);
const badMap = makeStorage();
badMap.setItem(PERSONAL_ORDER_SWAP_STORAGE_KEY, JSON.stringify({
  a: { date: '2027-01-03', driverName: '송준석', partnerName: '송준석', partnerRoute: '9500번', partnerShift: '오후', partnerOrder: '09', partnerCar: '4585호', partnerTrips: [{ label: '2회차', start: '14:00', end: '16:20' }], mode: 'time_only' },
  b: { date: '2027-01-03', driverName: '송준석', partnerName: '석성근', partnerRoute: '9500번', partnerShift: '낮', partnerOrder: '09', partnerCar: '4585호', partnerTrips: [{ label: '2회차', start: '14:00', end: '16:20' }], mode: 'time_only' },
  c: { date: '2027-01-03', driverName: '송준석', partnerName: '석성근', partnerRoute: '9500번', partnerShift: '오후', partnerOrder: '09', partnerCar: '4585호', partnerTrips: [], mode: 'time_only' },
}));
check('4-12 잘못된 레코드(본인과 스왑·잘못된 교대조·회차 없음)는 버림', Object.keys(loadPersonalSwaps(badMap)).length === 0);
check('4-13 sanitizePersonalSwap: partnerOrder 숫자 → 0 패딩 문자열', sanitizePersonalSwap({ ...swapTime, partnerOrder: 9 }).partnerOrder === '09');
check('4-14 저장소가 없어도(예외/undefined) 무해 — 읽기는 빈 맵, 저장은 예외 없이 맵 반환', Object.keys(loadPersonalSwaps(null)).length === 0 && Boolean(savePersonalSwap(swapTime, null)['송준석::2027-01-03']));

// ── 5. 로컬 출발 알람 재계산 ─────────────────────────────────────────────
const origAlarms = buildDayAlarms(myDay, jan3, '송준석', 10);
const origTimes = origAlarms.map((a) => a.alarmTime).sort();
check('5-1 원래 배차(14:30·16:55·19:50·21:40) 알람 = 14:20·16:45·19:40·21:30', JSON.stringify(origTimes) === JSON.stringify(['14:20', '16:45', '19:40', '21:30']), JSON.stringify(origTimes));
const swapMap = { [personalSwapKey('송준석', '2027-01-03')]: swapTime };
const jan3BeforeAlarm = clone(jan3);
const alarmInputs = applyPersonalSwapsToAlarmInputs([myDay], [jan3], '송준석', swapMap);
const swappedDay = alarmInputs.myDates.find((d) => d.key === '2027-01-03');
const swappedBoard = alarmInputs.dates.find((d) => d.key === '2027-01-03');
const swappedAlarms = buildDayAlarmsForLeads(swappedDay, swappedBoard, '송준석', [10]);
const swappedTimes = Array.from(new Set(swappedAlarms.map((a) => a.alarmTime))).sort();
check('5-2 바뀐 순번(석성근 14:00·16:20·19:20·21:15) 기준 알람 = 13:50·16:10·19:10·21:05', JSON.stringify(swappedTimes) === JSON.stringify(['13:50', '16:10', '19:10', '21:05']), JSON.stringify(swappedTimes));
check('5-3 원래 배차의 알람 시각(14:20·14:30·16:55·19:50·21:40)은 더 이상 나오지 않음', swappedAlarms.every((a) => !['14:20', '14:30', '16:55', '19:50', '21:40'].includes(a.alarmTime) && !['14:30', '16:55', '19:50', '21:40'].includes(a.dep)));
check('5-4 출발 시각 목록 = 14:00·16:20·19:20·21:15', JSON.stringify(Array.from(new Set(swappedAlarms.map((a) => a.dep))).sort()) === JSON.stringify(['14:00', '16:20', '19:20', '21:15']), JSON.stringify(Array.from(new Set(swappedAlarms.map((a) => a.dep))).sort()));
const alarm1400 = swappedAlarms.find((a) => a.dep === '14:00' && a.kind === 'bupyeong');
check('5-5 10분 전 키 = 2027-01-03|오후|0|bupyeong|14:00', alarm1400 && alarm1400.key === '2027-01-03|오후|0|bupyeong|14:00', alarm1400?.key);
check('5-6 time_only 푸시 문구 차량 = 본인 차 4559호', alarm1400 && alarm1400.body === '9500번 · 4559호 · 14:00 부평 출발 준비하세요.', alarm1400?.body);
check('5-7 5분 전 알람도 바뀐 시각 기준(13:55)', buildDayAlarmsForLeads(swappedDay, swappedBoard, '송준석', [5]).some((a) => a.alarmTime === '13:55' && a.dep === '14:00'));
const carsMap = { [personalSwapKey('송준석', '2027-01-03')]: swapCar };
const carInputs = applyPersonalSwapsToAlarmInputs([myDay], [jan3], '송준석', carsMap);
const carAlarms = buildDayAlarmsForLeads(carInputs.myDates[0], carInputs.dates[0], '송준석', [10]);
const carAlarm1400 = carAlarms.find((a) => a.dep === '14:00' && a.kind === 'bupyeong');
check('5-8 with_car 푸시 문구 차량 = 상대 차 4585호', carAlarm1400 && carAlarm1400.body === '9500번 · 4585호 · 14:00 부평 출발 준비하세요.', carAlarm1400?.body);
const crossInputs = applyPersonalSwapsToAlarmInputs([myDay], [jan3], '송준석', { [personalSwapKey('송준석', '2027-01-03')]: swapCross });
const crossAlarms = buildDayAlarmsForLeads(crossInputs.myDates[0], crossInputs.dates[0], '송준석', [10]);
const crossTimes = Array.from(new Set(crossAlarms.map((a) => a.alarmTime))).sort();
check('5-9 오전 기사와 스왑 시 알람 = 04:50·06:40·09:10·11:35 (shift 오전)', JSON.stringify(crossTimes) === JSON.stringify(['04:50', '06:40', '09:10', '11:35']) && crossAlarms.every((a) => a.shift === '오전'), JSON.stringify(crossTimes));
// 알람 창(triggerAt)이 실제로 바뀐 시각에 걸리는지 — 앱이 열려 있을 때 로컬 예약 경로
const nowBefore = new Date(2027, 0, 3, 13, 49, 30).getTime();
const dueSwapped = buildDepartureAlarmsForLeads([myDay], [jan3], '송준석', [10], nowBefore, 70 * 1000).length;
const dueOriginal = buildDepartureAlarmsForLeads(
  alarmInputs.myDates, alarmInputs.dates, '송준석', [10], nowBefore, 70 * 1000,
);
check('5-10 같은 시각(13:49:30)에 원래 배차는 울릴 알람 0건', dueSwapped === 0, `due=${dueSwapped}`);
check('5-11 바뀐 순번 배차는 13:50 알람 1건이 창에 들어옴(14:00 부평 출발 10분 전)', dueOriginal.length === 1 && dueOriginal[0].alarmTime === '13:50' && dueOriginal[0].dep === '14:00' && dueOriginal[0].kind === 'bupyeong', JSON.stringify(dueOriginal.map((a) => `${a.alarmTime} ${a.dep} ${a.kind}`)));
check('5-12 알람 입력 변환 후에도 원본 배차표(jan3) 불변', JSON.stringify(jan3) === JSON.stringify(jan3BeforeAlarm));
check('5-13 원본 행(송준석)은 여전히 14:30 — 합성 행만 추가/교체', jan3.routes['9500번'].shifts['오후'].rows.find((r) => r.driver === '송준석').trips[0].start === '14:30');
const synthRow = swappedBoard.routes['9500번'].shifts['오후'].rows.find((r) => r.driver === '송준석');
check('5-14 알람용 합성 행: 송준석 이름으로 상대 회차(14:00~16:20) 보유', synthRow && synthRow.seq === '09' && synthRow.trips[0].start === '14:00' && synthRow.trips[0].end === '16:20');
check('5-15 applyPersonalSwapToDispatchDay 원본 불변', JSON.stringify(jan3) === JSON.stringify(jan3BeforeAlarm));
// 다른 기사 알람에는 영향 없음 (원본 jan3 그대로 사용)
const otherAlarms = buildDayAlarms(myDay, jan3, '송준석', 10).map((a) => a.alarmTime).sort();
check('5-16 다른 경로(원본 배차표) 알람은 원래 시각 그대로', JSON.stringify(otherAlarms) === JSON.stringify(['14:20', '16:45', '19:40', '21:30']));

// ── 6. DB 동기화 행 변환 · 병합 (personal_order_swaps) ──────────────────
const rowTime = buildPersonalOrderSwapRow(swapTime, '4559호', 'user-uuid-1');
check('6-1 time_only 행: car = 본인 차 4559호 (그날 실제로 타는 차)', rowTime.car === '4559호' && rowTime.mode === 'time_only' && rowTime.user_id === 'user-uuid-1');
check('6-2 행 필드: service_date·route·order_no(number)·shift·time_range·first_start·partner_name', rowTime.service_date === '2027-01-03' && rowTime.route === '9500번' && rowTime.order_no === 9 && typeof rowTime.order_no === 'number' && rowTime.shift === '오후' && rowTime.time_range === '14:00~21:15' && rowTime.first_start === '14:00' && rowTime.partner_name === '석성근');
check('6-3 행 trips = 바뀐 회차 출발 시각 문자열 2건', JSON.stringify(rowTime.trips) === JSON.stringify(['2회차 14:00~16:20', '3회차 19:20~21:15']), JSON.stringify(rowTime.trips));
const rowCar = buildPersonalOrderSwapRow(swapCar, '4559호', 'user-uuid-1');
check('6-4 with_car 행: car = 상대 차 4585호 · mode with_car', rowCar.car === '4585호' && rowCar.mode === 'with_car');
const backTime = personalOrderSwapFromRow({ ...rowTime, updated_at: '2027-01-03T01:02:03Z' }, '송준석');
check('6-5 DB 행 → 레코드 복원(time_only): 날짜·상대·순번·시각', backTime && backTime.date === '2027-01-03' && backTime.driverName === '송준석' && backTime.partnerName === '석성근' && backTime.partnerShift === '오후' && backTime.partnerOrder === '09' && backTime.partnerFirstStart === '14:00' && backTime.partnerTimeRange === '14:00~21:15' && backTime.mode === 'time_only', JSON.stringify(backTime && { p: backTime.partnerName, o: backTime.partnerOrder, s: backTime.partnerShift, m: backTime.mode }));
check('6-6 복원된 회차(DispatchTrip[])가 상대 시각과 일치', backTime && backTime.partnerTrips.length === 2 && backTime.partnerTrips[0].label === '2회차' && backTime.partnerTrips[0].start === '14:00' && backTime.partnerTrips[0].end === '16:20' && backTime.partnerTrips[1].start === '19:20' && backTime.partnerTrips[1].end === '21:15', JSON.stringify(backTime?.partnerTrips));
const backApplied = backTime ? applyPersonalSwapToEntry(myDay, backTime) : null;
check('6-7 복원 레코드로 화면 적용: 순번 09·첫 출발 14:00·본인 차 유지', backApplied && backApplied.order === '09' && backApplied.firstStart === '14:00' && backApplied.car === '4559호' && backApplied.trips[0] === '2회차 14:00~16:20', JSON.stringify(backApplied && { o: backApplied.order, fs: backApplied.firstStart, c: backApplied.car, t: backApplied.trips }));
const backCar = personalOrderSwapFromRow({ ...rowCar, updated_at: '2027-01-03T01:02:03Z' }, '송준석');
const backCarApplied = backCar ? applyPersonalSwapToEntry(myDay, backCar) : null;
check('6-8 DB 행 복원(with_car): 차량까지 4585호로 적용', backCarApplied && backCarApplied.car === '4585호' && backCarApplied.order === '09');
check('6-9 잘못된 DB 행(shift 이상)은 null', personalOrderSwapFromRow({ ...rowTime, shift: '대기' }, '송준석') === null);
// 병합(로그인·새로고침)
const localMap = {
  '송준석::2027-01-03': swapTime,
  '김기사::2027-01-03': { ...swapTime, driverName: '김기사', partnerName: '박기사' },
};
const merged = mergePersonalSwaps(localMap, '송준석', [backCar]);
check('6-10 병합: 서버에 있는 내 행은 서버 값으로 교체', merged['송준석::2027-01-03'].mode === 'with_car' && merged['송준석::2027-01-03'].partnerName === '석성근');
check('6-11 병합: 같은 기기의 다른 기사 항목은 유지', merged['김기사::2027-01-03'] && merged['김기사::2027-01-03'].partnerName === '박기사');
const mergedEmpty = mergePersonalSwaps(localMap, '송준석', []);
check('6-12 병합: 서버에 내 행이 없으면(다른 기기에서 되돌림) 내 로컬 항목 제거', mergedEmpty['송준석::2027-01-03'] === undefined && Boolean(mergedEmpty['김기사::2027-01-03']));
const persist = makeStorage();
savePersonalSwaps(merged, persist);
check('6-13 savePersonalSwaps: 병합 결과를 localStorage 에 기록', JSON.parse(persist.data[PERSONAL_ORDER_SWAP_STORAGE_KEY])['송준석::2027-01-03'].mode === 'with_car');
check('6-14 swapAlarmTrips: 출발 시각 있는 회차만 "N회차 HH:MM~HH:MM"', JSON.stringify(swapAlarmTrips(seok.trips)) === JSON.stringify(['2회차 14:00~16:20', '3회차 19:20~21:15']));
check('6-15 partnerTripsToMyDayTrips: 빈 회차는 제외', JSON.stringify(partnerTripsToMyDayTrips(seok.trips)) === JSON.stringify(['2회차 14:00~16:20', '3회차 19:20~21:15']));

// ── 7. dispatch-alarm Edge Function(v7) 오버라이드 로직 ─────────────────
const edgeSrc = readFileSync(path.join(root, 'supabase/functions/dispatch-alarm/index.ts'), 'utf8');
check('7-1 edge: personal_order_swaps 조회(오늘·내일)', edgeSrc.includes(".from('personal_order_swaps')") && edgeSrc.includes('.in(\'service_date\', [todayKey, tomorrowKey])'));
check('7-2 edge: 응답 진단 JSON 에 swaps 포함', edgeSrc.includes('subscriptions: subs.length,\n        swaps,\n        resignedSkipped,\n      }),') && edgeSrc.includes('swaps: 0'));
check('7-3 edge: 오버라이드 호출부가 applyOrderSwapOverride 사용', edgeSrc.includes('applyOrderSwapOverride(d, swap)') && edgeSrc.includes('if (swap) swaps += 1;'));
const pureStart = edgeSrc.indexOf('// ── 순수 함수');
const pureSnippet = edgeSrc.slice(pureStart);
const pureJs = (await transform(pureSnippet, { loader: 'ts', format: 'esm' })).code;
const edgeFnFile = path.join(tempDir, 'edge-pure.mjs');
writeFileSync(edgeFnFile, pureJs);
const edgeMod = await import(pathToFileURL(edgeFnFile).href);
const { parseHm, extractStartTimes, applyOrderSwapOverride } = edgeMod;

const dispatchRow = {
  id: 'disp-1',
  service_date: '2027-01-03',
  route: '9500번',
  order_no: '10',
  driver_id: 'user-uuid-1',
  driver_name: '송준석',
  car: '4559호',
  first_start: '14:30',
  trips: ['2회차 14:30~16:55', '3회차 19:50~21:40'],
};
const dispatchBefore = clone(dispatchRow);
const overriddenTime = applyOrderSwapOverride(dispatchRow, rowTime);
check('7-4 edge 오버라이드(time_only): car 는 행의 car(본인 차 4559호) · first_start 14:00 · trips 교체', overriddenTime.car === '4559호' && overriddenTime.first_start === '14:00' && JSON.stringify(overriddenTime.trips) === JSON.stringify(['2회차 14:00~16:20', '3회차 19:20~21:15']), JSON.stringify({ car: overriddenTime.car, fs: overriddenTime.first_start, trips: overriddenTime.trips }));
check('7-5 edge 오버라이드: 원본 dispatch 행 불변', JSON.stringify(dispatchRow) === JSON.stringify(dispatchBefore));
const edgeTimes = extractStartTimes(overriddenTime).sort();
check('7-6 edge 알람 창 검사 시각 = 바뀐 순번(14:00·16:20·19:20·21:15)', JSON.stringify(edgeTimes) === JSON.stringify(['14:00', '16:20', '19:20', '21:15']), JSON.stringify(edgeTimes));
const origEdgeTimes = extractStartTimes(dispatchRow).sort();
check('7-7 (대조) 원본 dispatch 그대로면 14:30·16:55·19:50·21:40', JSON.stringify(origEdgeTimes) === JSON.stringify(['14:30', '16:55', '19:50', '21:40']), JSON.stringify(origEdgeTimes));
const overriddenCar = applyOrderSwapOverride(dispatchRow, rowCar);
check('7-8 edge 오버라이드(with_car): car 4585호로 교체', overriddenCar.car === '4585호' && overriddenCar.first_start === '14:00');
check('7-9 swap 이 null 이면 원본 그대로', applyOrderSwapOverride(dispatchRow, null) === dispatchRow);
const emptyTripsSwap = { ...rowTime, trips: [], first_start: '14:00' };
check('7-10 swap.trips 가 비면 first_start 로 폴백(14:00)', JSON.stringify(extractStartTimes(applyOrderSwapOverride(dispatchRow, emptyTripsSwap))) === JSON.stringify(['14:00']));
check('7-11 트리거 시각(서울 날짜 기준 ms) 계산: 1/3 13:50 KST = 04:50 UTC', Date.parse('2027-01-03T13:50:00+09:00') === Date.parse('2027-01-03T04:50:00Z'));
check('7-12 edge: personal_order_swaps 없음(스키마 전) 오류는 무시하고 진행', edgeSrc.includes('isMissingTableError(swapError)') && edgeSrc.includes('swapRows = (swapData ?? []) as OrderSwapRow[]'));

// ── 8. 소스 가드 (DB/Supabase 호출 없음 · 화면 연결) ────────────────────
const swapSrc = readFileSync(path.join(root, 'src/lib/personalOrderSwap.ts'), 'utf8');
check('8-1 순수 모듈은 supabase/fetch/store 를 전혀 쓰지 않음', !/supabase|\.from\(|fetch\(|XMLHttpRequest|import .*store/i.test(swapSrc), (swapSrc.match(/supabase|\.from\(|fetch\(/i) || [''])[0]);
const sheetSrc = readFileSync(path.join(root, 'src/components/OrderSwapSheet.tsx'), 'utf8');
check('8-2 시트: 제목 · 토글 2개 · 안내 문구 · 버튼 3종', sheetSrc.includes('순번 임시 변경 (') && sheetSrc.includes('순번·시간만') && sheetSrc.includes('차량까지 같이') && sheetSrc.includes('내 화면과 출발 전 알람(앱 꺼져 있을 때 푸시 포함)만 바뀌어요.') && sheetSrc.includes('취소') && sheetSrc.includes('원래대로') && sheetSrc.includes('적용'));
check('8-3 시트: 기본값 순번·시간만(time_only)', sheetSrc.includes("useState<OrderSwapMode>(currentMode ?? 'time_only')"));
check('8-4 시트: DB·스토어 직접 호출 없음', !/supabase|store\.|fetch\(/i.test(sheetSrc));
const pageSrc = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
check('8-5 기사 홈: 순번 변경 버튼·배지·다시 변경·되돌리기', /순번 변경\s*<\/button>/.test(pageSrc) && pageSrc.includes('순번 변경됨 · {curSwap.partnerName}님과') && pageSrc.includes('다시 변경') && pageSrc.includes('되돌리기'));
check('8-6 기사 홈: 임시 변경된 순번으로 내 알람·회차 계산(myDates·dayBoard 교체)', pageSrc.includes('applyPersonalSwapsToMyDates(') && pageSrc.includes('applyPersonalSwapToDispatchDay(') && pageSrc.includes('buildDayAlarmsForLeads(cur, dayBoard, profile.name'));
check('8-7 기사 홈: 휴무일엔 순번 변경 버튼 없음(오전/오후 근무만 canSwap)', /cur\.type === '오전' \|\| cur\.type === '오후'\) && cur\.order !== '-'/.test(pageSrc));
check('8-8 기사 홈: 다른 화면(AllDispatchPage)은 원본 그대로 — AllDispatchPage 에 순번 변경 없음', !readFileSync(path.join(root, 'src/pages/driver/AllDispatchPage.tsx'), 'utf8').includes('personalOrderSwap') && !readFileSync(path.join(root, 'src/pages/driver/AllDispatchPage.tsx'), 'utf8').includes('OrderSwapSheet'));
const ctxSrc = readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
const applyBlock = ctxSrc.slice(ctxSrc.indexOf('const applyOrderSwap'), ctxSrc.indexOf('const alarmInputs'));
check('8-9 AppContext applyOrderSwap: 로컬 저장 + 본인 전용 테이블 저장(원본 dispatches 미사용)', applyBlock.includes('savePersonalSwap(swap)') && applyBlock.includes('store.savePersonalOrderSwap(profile.id, swap, ownCar)') && !ctxSrc.slice(ctxSrc.indexOf('const applyOrderSwap'), ctxSrc.indexOf('const alarmInputs')).includes('dispatches') && !applyBlock.includes("from('dispatches')"));
check('8-10 AppContext: DB 저장 실패해도 로컬 UI 유지(경고만)', applyBlock.includes('.catch((error) =>') && applyBlock.includes("console.warn('[manibus] 순번 변경 서버 저장 실패"));
check('8-11 AppContext clearOrderSwap: 로컬 삭제 + DB 삭제 + 실패 시 경고만', applyBlock.includes('removePersonalSwap(profile.name, date)') && applyBlock.includes('store.deletePersonalOrderSwap(profile.id, date)') && applyBlock.includes("console.warn('[manibus] 순번 변경 서버 삭제 실패"));
check('8-12 AppContext: 로컬 알람 계산에 임시 변경 입력 적용', ctxSrc.includes('applyPersonalSwapsToAlarmInputs(') && ctxSrc.includes('buildDepartureAlarmsForLeads(\n      alarmInputs.myDates,\n      alarmInputs.dates,'));
check('8-13 AppContext: 로그인·세션복원·새로고침 시 personal_order_swaps 병합', (ctxSrc.match(/mergeSnapshotSwaps\(snap, /g) || []).length === 3 && ctxSrc.includes('mergePersonalSwaps('));
const supaSrc = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
const saveFn = supaSrc.slice(supaSrc.indexOf('async savePersonalOrderSwap'), supaSrc.indexOf('async deletePersonalOrderSwap'));
const delFn = supaSrc.slice(supaSrc.indexOf('async deletePersonalOrderSwap'), supaSrc.indexOf('/**\n     * 기사별 편성'));
check('8-14 supabaseStore 저장·삭제는 personal_order_swaps 만 대상(dispatches 미접근)', saveFn.includes(".from('personal_order_swaps')") && !saveFn.includes('dispatches') && delFn.includes(".from('personal_order_swaps')") && !delFn.includes('dispatches'));
check('8-15 supabaseStore: upsert 충돌키 (user_id,service_date) · 삭제 조건 user_id+service_date', saveFn.includes("{ onConflict: 'user_id,service_date' }") && delFn.includes(".eq('user_id', userId)") && delFn.includes(".eq('service_date', date)"));
check('8-16 supabaseStore fetchSnapshot: personal_order_swaps 조회 + 누락 테이블 허용', supaSrc.includes("sb.from('personal_order_swaps').select('*').eq('user_id', profile.id)") && supaSrc.includes('personalOrderSwaps,') && supaSrc.includes('isMissingTableError(swapRes.error)'));
const schemaSrc = readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
check('8-17 schema: personal_order_swaps 테이블·컬럼·PK(user_id,service_date)', /create table if not exists public\.personal_order_swaps \([\s\S]*?primary key \(user_id, service_date\)/.test(schemaSrc) && ['service_date text not null', 'route text not null', 'order_no integer not null', 'shift text not null', 'car text not null', 'time_range text not null', 'first_start text not null', "trips text[] not null default '{}'", "partner_name text not null default ''", "mode text not null default 'time_only'"].every((frag) => schemaSrc.includes(frag)));
check('8-18 schema: RLS 활성 + push_subscriptions 와 같은 본인 행 정책 4종', schemaSrc.includes('alter table public.personal_order_swaps enable row level security;') && ['order_swap_select_own', 'order_swap_insert_own', 'order_swap_update_own', 'order_swap_delete_own'].every((name) => schemaSrc.includes(`create policy "${name}" on public.personal_order_swaps`)) && schemaSrc.includes('using (user_id = auth.uid() or public.is_admin());'));
check('8-19 schema: updated_at 트리거(set_updated_at)', schemaSrc.includes('create trigger trg_order_swap_updated') && schemaSrc.includes('before update on public.personal_order_swaps'));
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('8-20 sw.js 캐시 manibus-shell-v46', swSrc.includes("const CACHE_NAME = 'manibus-shell-v46'"));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
