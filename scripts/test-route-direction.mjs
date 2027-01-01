// 9500번 회차 완료 → 정류장 안내 상행→하행 자동 전환 규칙 단위 테스트
// 실행: npm run test:direction  (node scripts/test-route-direction.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-direction');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/routeDirectionAuto.ts')}';`,
    `export * from '${join('src/lib/geo.ts')}';`,
    `export * from '${join('src/lib/turnaround.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { applyOfficial9500ToDispatch } from '${join('src/data/official9500.ts')}';`,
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
  decideTurnaroundAutoDirection,
  decideBupyeongAutoUp,
  decideHeadingDirectionSwitch,
  isAtBupyeongOrigin,
  BUPYEONG_ORIGIN,
  BUPYEONG_RADIUS_M,
  INITIAL_HEADING_DIRECTION_STATE,
  WRONG_DIRECTION_MIN_COUNT,
  WRONG_DIRECTION_MIN_MS,
  WRONG_DIRECTION_MIN_MOVE_M,
  manualDirectionState,
  INITIAL_DIRECTION_AUTO_STATE,
  MANUAL_BEFORE_EVENT,
  resolveDriverTurnaround,
  SEED_DISPATCH,
  applyOfficial9500ToDispatch,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const dt = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi, 0, 0);
const E1 = '2026-12-31|오전|1회차|08:30';
const E2 = '2026-12-31|오후|3회차|15:30';

const decide = (state, eventKey, extra = {}) =>
  decideTurnaroundAutoDirection({
    state,
    eventKey,
    isTurnaroundRoute: true,
    isNavigating: false,
    ...extra,
  });

// ── 1. 회차 전 기본 상행 ──
let st = { ...INITIAL_DIRECTION_AUTO_STATE };
let d = decide(st, null);
check('1-1 초기(회차 전) → 기본 상행 유지', d.nextDirection === null && d.state.direction === 'up', JSON.stringify(d));

// ── 2. 회차 완료 이벤트 false→true → 하행 자동 전환 ──
d = decide(st, E1);
check(
  '2-1 회차 이벤트 발생 → 하행 자동 전환',
  d.nextDirection === 'down' && d.autoSwitchedToDown === true && d.restartGps === false &&
    d.state.direction === 'down' && d.state.mode === 'auto' && d.state.autoEvent === E1,
  JSON.stringify(d),
);
st = d.state;
d = decide({ ...st, direction: 'down' }, E1);
check('2-2 같은 이벤트로 다시 자동 전환하지 않음', d.nextDirection === null && d.state.autoEvent === E1 && d.state.mode === 'auto', JSON.stringify(d));

// ── 3. GPS 내비 중이면 재시작 신호 ──
d = decide(INITIAL_DIRECTION_AUTO_STATE, E1, { isNavigating: true });
check('3-1 GPS 내비 중 회차 이벤트 → 하행 전환 + 내비 재시작 신호', d.nextDirection === 'down' && d.restartGps === true && d.autoSwitchedToDown === true, JSON.stringify(d));

// ── 4. 회차 종료(이벤트 없음) → 기본 상행 복귀 (자동 전환분만) ──
st = { ...INITIAL_DIRECTION_AUTO_STATE, direction: 'down', mode: 'auto', autoEvent: E1 };
d = decide(st, null);
check('4-1 자동으로 하행이던 상태에서 회차 종료 → 기본 상행 복귀', d.nextDirection === 'up' && d.state.direction === 'up' && d.state.mode === 'auto', JSON.stringify(d));
d = decide(st, null, { isNavigating: true });
check('4-2 상행 복귀 때도 GPS 내비 중이면 재시작 신호', d.nextDirection === 'up' && d.restartGps === true, JSON.stringify(d));

// ── 5. 수동 선택 존중 ──
// 5-1 회차 중 사용자가 상행을 직접 누름 → 같은 이벤트에서는 되돌리지 않음
st = { ...INITIAL_DIRECTION_AUTO_STATE, direction: 'down', mode: 'auto', autoEvent: E1 };
const manualUp = manualDirectionState(st, 'up', E1);
check('5-1 수동 상행 선택 상태 기록', manualUp.direction === 'up' && manualUp.mode === 'manual' && manualUp.manualEvent === E1, JSON.stringify(manualUp));
d = decide({ ...manualUp, direction: 'up' }, E1);
check('5-2 같은 회차 이벤트에서 수동 상행 선택 유지 (자동 하행 덮어쓰지 않음)', d.nextDirection === null && d.state.direction === 'up', JSON.stringify(d));
d = decide({ ...manualUp, direction: 'up' }, null);
check('5-3 수동 선택은 회차 전(이벤트 없음)에도 상행 유지', d.nextDirection === null && d.state.direction === 'up', JSON.stringify(d));
// 5-2 새 회차 이벤트 E2 → 다시 자동 전환 가능
d = decide({ ...manualUp, direction: 'up' }, E2);
check('5-4 그 뒤 새 회차 이벤트(E2)가 생기면 다시 하행 자동 전환', d.nextDirection === 'down' && d.autoSwitchedToDown === true && d.state.autoEvent === E2 && d.state.mode === 'auto', JSON.stringify(d));
// 5-3 수동 하행 선택은 자동 전환으로 표시하지 않는다
st = manualDirectionState(INITIAL_DIRECTION_AUTO_STATE, 'down', null);
check('5-5 회차 전 수동 하행: manual 표시 + manualEvent 기록', st.mode === 'manual' && st.manualEvent === MANUAL_BEFORE_EVENT, JSON.stringify(st));
d = decide(st, null);
check('5-6 수동 하행은 회차 전에도 상행으로 되돌리지 않음', d.nextDirection === null && d.state.direction === 'down', JSON.stringify(d));
// 5-4 회차 중 수동 하행(자동 아님) → 칩은 수동 문구
st = manualDirectionState(INITIAL_DIRECTION_AUTO_STATE, 'down', E1);
d = decide(st, null);
check('5-7 회차 중 수동 하행 선택은 이벤트가 끝나도 유지', d.nextDirection === null && d.state.direction === 'down' && d.state.mode === 'manual', JSON.stringify(d));

// ── 6. 9500번 외 노선에서는 자동 전환하지 않음 ──
d = decideTurnaroundAutoDirection({ state: { ...INITIAL_DIRECTION_AUTO_STATE }, eventKey: E1, isTurnaroundRoute: false, isNavigating: true });
check('6-1 다른 노선(9500번 외)은 자동 전환 없음', d.nextDirection === null && d.state.direction === 'up' && d.restartGps === false, JSON.stringify(d));

// ── 7. 실제 12/31 송준석 데이터: 회차 전 상행 → 양재 복귀 구간 진입 시 하행, 회차 종료 후 상행 ──
const DATA = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석');
const day31 = DATA.dates.find((x) => x.key === '2026-12-31');
const my31 = DATA.myDates.find((x) => x.key === '2026-12-31');
const at = (h, mi) => resolveDriverTurnaround(my31, day31, '송준석', dt(2026, 12, 31, h, mi), {});
check('7-1 12/31 09:39 (회차 전) → 이벤트 없음(상행 유지)', at(9, 39).active === false && decide(INITIAL_DIRECTION_AUTO_STATE, null).nextDirection === null);
check('7-2 12/31 09:40 (양재 복귀 구간 진입) → 회차 이벤트 발생 → 하행 자동 전환', at(9, 40).active === true && decide(INITIAL_DIRECTION_AUTO_STATE, '2026-12-31|' + at(9, 40).trip.key).nextDirection === 'down', 'trip=' + (at(9, 40).trip ? at(9, 40).trip.key : 'null'));
check('7-3 12/31 12:20 (회차 종료, 부평 도착) → 이벤트 종료 → 기본 상행 복귀', at(12, 20).active === false && decide({ ...INITIAL_DIRECTION_AUTO_STATE, direction: 'down', mode: 'auto', autoEvent: 'E1' }, null).nextDirection === 'up');

// ── 8. 부평역 기점 복귀(반경 350m) → 상행 자동 전환 ──
check('8-1 부평역 기점 좌표·반경 350m · 반경 안/밖 판정', BUPYEONG_RADIUS_M === 350 && BUPYEONG_ORIGIN.lat === 37.491183 && BUPYEONG_ORIGIN.lng === 126.725309 &&
  isAtBupyeongOrigin({ lat: 37.491183, lng: 126.725309 }) === true &&
  isAtBupyeongOrigin({ lat: 37.4925, lng: 126.725309 }) === true &&
  isAtBupyeongOrigin({ lat: 37.4955, lng: 126.725309 }) === false &&
  isAtBupyeongOrigin({ lat: 37.4708, lng: 127.038491 }) === false && isAtBupyeongOrigin(null) === false);
const bp = (extra = {}) => decideBupyeongAutoUp({ route: '9500번', direction: 'down', isNavigating: true, atBupyeong: true, wasInside: false, ...extra });
check('8-2 하행 안내 중 부평역 반경 350m 새 진입(밖→안) → 상행 자동 전환', bp().switchTo === 'up' && bp().inside === true, JSON.stringify(bp()));
check('8-3 반경 안에 머무는 동안(이미 안) 재전환 없음 · 진입했지만 이미 상행이면 전환 없음',
  bp({ wasInside: true }).switchTo === null && bp({ wasInside: true }).inside === true &&
    bp({ direction: 'up' }).switchTo === null && bp({ direction: 'up' }).inside === true);
check('8-4 반경 밖 · GPS 내비 아님 · 9500번 외 노선 → 전환 없음',
  bp({ atBupyeong: false }).switchTo === null && bp({ atBupyeong: false }).inside === false &&
    bp({ isNavigating: false }).switchTo === null && bp({ isNavigating: false }).inside === false &&
    bp({ route: '1000번' }).switchTo === null && bp({ route: '1000번' }).inside === false);

// ── 9. 실제 주행 방향(폴리라인 진행 방향) 보정 — 히스테리시스 ──
const stepWrong = (state, dir, dist, t) => decideHeadingDirectionSwitch({ direction: dir, isNavigating: true, routeDistanceM: dist, nowMs: t, state });
// 상행 안내 중 routeDistanceM 이 줄어듦 = 실제로 하행 방향 주행
let hs = { ...INITIAL_HEADING_DIRECTION_STATE };
let sw = null;
let dist = 5000;
let t = 1000000;
hs = stepWrong(hs, 'up', dist, t).state; // 첫 관측: 기준 거리
for (let i = 0; i < 4; i++) { t += 3000; dist -= 30; const r = stepWrong(hs, 'up', dist, t); hs = r.state; sw = r.switchTo; }
check('9-1 반대 방향 4회(12초·120m)만으로는 아직 전환 안 함 (5회 미만)',
  sw === null && hs.wrongCount === 4 && hs.wrongSinceMs === 1003000 && hs.wrongMoveM === 120, JSON.stringify(hs));
t += 3000; dist -= 30; let r5 = stepWrong(hs, 'up', dist, t);
check('9-2 반대 방향 연속 5회·15초·150m → 실제 방향(하행)으로 자동 전환', r5.switchTo === 'down' && r5.state.wrongCount === 0 && r5.state.lastDistanceM === null, JSON.stringify(r5));
// 하행 안내 중 routeDistanceM 이 줄어들면(폴리라인 뒤로) 실제 상행 → up
hs = { ...INITIAL_HEADING_DIRECTION_STATE }; dist = 2000; t = 2000000;
hs = stepWrong(hs, 'down', dist, t).state;
for (let i = 0; i < 5; i++) { t += 3000; dist -= 30; const r = stepWrong(hs, 'down', dist, t); hs = r.state; sw = r.switchTo; }
check('9-3 하행 안내 중 반대 진행 5회 → 상행으로 자동 전환', sw === 'up', String(sw));
// 시간 조건 미달(빠른 연속 10회, 1초 간격 → 10초)은 전환 안 함
hs = { ...INITIAL_HEADING_DIRECTION_STATE }; dist = 3000; t = 3000000; sw = null;
hs = stepWrong(hs, 'up', dist, t).state;
for (let i = 0; i < 10; i++) { t += 1000; dist -= 30; const r = stepWrong(hs, 'up', dist, t); hs = r.state; sw = r.switchTo; }
check('9-4 12초 미만의 짧은 반대 움직임(회전 직전 튐)은 전환 안 함', sw === null && hs.wrongCount > 0 && hs.wrongMoveM >= 300, JSON.stringify(hs));
// 전진하면 반대 증거 초기화
hs = { ...INITIAL_HEADING_DIRECTION_STATE }; dist = 4000; t = 4000000;
hs = stepWrong(hs, 'up', dist, t).state;
for (let i = 0; i < 4; i++) { t += 3000; dist -= 30; hs = stepWrong(hs, 'up', dist, t).state; }
t += 3000; dist += 25; const forward = stepWrong(hs, 'up', dist, t);
check('9-5 다시 현재 방향으로 전진하면 반대 증거 초기화', forward.switchTo === null && forward.state.wrongCount === 0 && forward.state.wrongSinceMs === null && forward.state.wrongMoveM === 0 && forward.state.lastDistanceM === dist, JSON.stringify(forward.state));
// 정지·노이즈(±2m)는 증거를 쌓지도 지우지도 않는다
hs = { wrongCount: 2, wrongSinceMs: 5000000, wrongMoveM: 60, lastDistanceM: 1000 };
const still = stepWrong(hs, 'up', 1001, 5006000);
check('9-6 정지·GPS 노이즈(±2m)는 증거 유지·전환 없음', still.switchTo === null && still.state.wrongCount === 2 && still.state.wrongSinceMs === 5000000 && still.state.lastDistanceM === 1001, JSON.stringify(still.state));
// 내비 아님·거리 없음 → 상태 초기화
const off = decideHeadingDirectionSwitch({ direction: 'up', isNavigating: false, routeDistanceM: 100, nowMs: 1, state: hs });
const noDist = decideHeadingDirectionSwitch({ direction: 'up', isNavigating: true, routeDistanceM: null, nowMs: 1, state: hs });
check('9-7 내비 꺼짐·경로 거리 없음 → 상태 초기화', off.switchTo === null && off.state.wrongCount === 0 && noDist.switchTo === null && noDist.state.wrongCount === 0);
// 첫 관측은 기준 거리만 기록
const first = decideHeadingDirectionSwitch({ direction: 'up', isNavigating: true, routeDistanceM: 4321, nowMs: 1, state: { ...INITIAL_HEADING_DIRECTION_STATE } });
check('9-8 첫 관측은 기준 거리만 기록', first.switchTo === null && first.state.lastDistanceM === 4321 && first.state.wrongCount === 0);
check('9-9 히스테리시스 상수(5회·12초·120m) · 기본값 적용', WRONG_DIRECTION_MIN_COUNT === 5 && WRONG_DIRECTION_MIN_MS === 12000 && WRONG_DIRECTION_MIN_MOVE_M === 120);
// 화면 연결: RoutePage 가 부평 자동 상행·주행 방향 보정을 호출
const pageSrc = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
check('9-10 RoutePage: 부평역 진입 상행 자동 전환 + 실제 주행 방향 전환(수동 선택도 실제 주행 우선) 연결',
  pageSrc.includes('decideBupyeongAutoUp(') && pageSrc.includes('isAtBupyeongOrigin(progress.position)') && pageSrc.includes('decideHeadingDirectionSwitch(') &&
    pageSrc.includes('progress.routeDistanceM') && pageSrc.includes('상행(부평→양재) 안내로 자동 전환했어요.') && pageSrc.includes('headingDirStateRef') &&
    pageSrc.includes('bupyeongInsideRef'));

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
