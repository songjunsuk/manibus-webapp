// 9500번 회차 완료 → 정류장 안내 상행→하행 자동 전환 규칙 단위 테스트
// 실행: npm run test:direction  (node scripts/test-route-direction.mjs)
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
