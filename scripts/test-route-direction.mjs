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
    `export * from '${join('src/lib/terminusAutoStop.ts')}';`,
    `export * from '${join('src/lib/geo.ts')}';`,
    `export * from '${join('src/lib/turnaround.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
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
  decideTerminusAutoStop,
  INITIAL_TERMINUS_AUTO_STOP_STATE,
  TERMINUS_STOP_GRACE_MS,
  TERMINUS_SPEECH_TAIL_MS,
  TERMINUS_SPEECH_SAFETY_MS,
  TERMINUS_STOP_TOAST,
  ROUTES,
  decideTurnaroundAutoDirection,
  decideBupyeongAutoUp,
  decideTravelDirectionSwitch,
  inferTravelDirection,
  isAtBupyeongOrigin,
  BUPYEONG_ORIGIN,
  BUPYEONG_RADIUS_M,
  INITIAL_TRAVEL_DIRECTION_STATE,
  TRAVEL_MIN_STEP_M,
  TRAVEL_SWITCH_MIN_COUNT,
  TRAVEL_SWITCH_MIN_MS,
  TRAVEL_SWITCH_MIN_MOVE_M,
  haversineMeters,
  manualDirectionState,
  INITIAL_DIRECTION_AUTO_STATE,
  MANUAL_BEFORE_EVENT,
  resolveDriverTurnaround,
  markTurnaroundPassed,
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

// ── 9. 실제 주행 방향(상·하행 폴리라인 진행 방향 매칭) 보정 — 실제 9500번 경로 시뮬레이션 ──
const upPoly = JSON.parse(readFileSync(path.join(root, 'public/routes-nav/9500-up.json'), 'utf8')).polyline;
const downPoly = JSON.parse(readFileSync(path.join(root, 'public/routes-nav/9500-down.json'), 'utf8')).polyline;
// polyline[i] → [lat, lng]
const ptOf = (p) => ({ lat: p[0], lng: p[1] });
// 일정 거리(stepM)씩 전진하는 샘플 위치 목록
function walkAlong(poly, startIdx, stepM, count) {
  const out = [ptOf(poly[startIdx])];
  let i = startIdx;
  while (out.length <= count && i < poly.length - 1) {
    const from = ptOf(poly[i]);
    let acc = 0;
    while (i < poly.length - 1 && acc < stepM) {
      acc += haversineMeters(ptOf(poly[i]), ptOf(poly[i + 1]));
      i += 1;
    }
    out.push(ptOf(poly[i]));
  }
  return out;
}
const nearestIdx = (poly, p) => { let bi = 0; let bd = Infinity; poly.forEach((q, i) => { const d = haversineMeters(ptOf(q), p); if (d < bd) { bd = d; bi = i; } }); return { idx: bi, dist: bd }; };
// 하행 도로(신반포역 37.5033,126.9955)는 상행 폴리라인(경부 방면)과 494m 떨어져 있다 → 상행 폴리라인 델타는 못 쓰고 하행 폴리라인만으로 판정해야 한다
const SINBANPO = { lat: 37.5033, lng: 126.9955 };
const sinDown = nearestIdx(downPoly, SINBANPO);
const sinUp = nearestIdx(upPoly, SINBANPO);
check('9-1 [실경로] 신반포역은 하행 폴리라인 위(10m 이내) · 상행 폴리라인과는 400m 이상 떨어짐 → 하행 폴리라인만으로 판정 가능',
  sinDown.dist <= 15 && sinUp.dist >= 400, `down=${sinDown.dist.toFixed(1)}m up=${sinUp.dist.toFixed(1)}m`);

// 9-2: 하행 도로를 따라 양재→신반포 방향으로 주행 → 'down' 추정 (상행 폴리라인이 494m 밖이라 상행 델타는 무시됨)
const downWalk = walkAlong(downPoly, sinDown.idx - 14, 25, 10); // 신반포 도착 전 약 350m 구간
const inferDown = [];
for (let i = 1; i < downWalk.length; i++) inferDown.push(inferTravelDirection({ prev: downWalk[i - 1], curr: downWalk[i], upPolyline: upPoly, downPolyline: downPoly }).direction);
check('9-2 [실경로] 신반포 부근 하행 도로 주행 → 모든 관측이 "down" (상행 폴리라인 494m 밖이어도 정확)',
  inferDown.length >= 8 && inferDown.every((d) => d === 'down'), inferDown.join(','));

// 9-3: 상행 도로를 따라 부평 방향(상행)으로 주행 → 'up'
const upWalk = walkAlong(upPoly, 620, 25, 10); // 신반포 부근 상행 도로
const inferUp = [];
for (let i = 1; i < upWalk.length; i++) inferUp.push(inferTravelDirection({ prev: upWalk[i - 1], curr: upWalk[i], upPolyline: upPoly, downPolyline: downPoly }).direction);
check('9-3 [실경로] 상행 도로 주행 → 모든 관측이 "up"', inferUp.length >= 6 && inferUp.every((d) => d === 'up'), inferUp.join(','));

// 9-4: 안내 방향이 up 인데 실제로는 양재→신반포 하행 주행 → 연속 4회·10초·150m 이상이면 down 자동 전환
function simulateTravel({ current, positions, t0 = 1_000_000, stepMs = 3000, state = { ...INITIAL_TRAVEL_DIRECTION_STATE } }) {
  let st = state;
  let t = t0;
  let prev = null;
  let switchedAt = -1;
  let switchTo = null;
  const trace = [];
  positions.forEach((curr, i) => {
    if (i > 0) t += stepMs;
    const r = decideTravelDirectionSwitch({ current, isNavigating: true, prev, curr, upPolyline: upPoly, downPolyline: downPoly, nowMs: t, state: st });
    st = r.state;
    trace.push(r.evidence || '-');
    if (r.switchTo && switchedAt < 0) { switchedAt = i; switchTo = r.switchTo; }
    prev = curr;
  });
  return { switchTo, switchedAt, state: st, trace };
}
const simDownFromUp = simulateTravel({ current: 'up', positions: downWalk });
check('9-4 [실경로] 안내 up + 실제 하행 주행(양재→신반포) → down 자동 전환', simDownFromUp.switchTo === 'down' && simDownFromUp.switchedAt >= 4 && simDownFromUp.switchedAt <= 8,
  `switchedAt=${simDownFromUp.switchedAt} trace=${simDownFromUp.trace.join('')}`);

// 9-5: 수동으로 up 을 눌러 둔 상태(manualEvent 남음)여도 실제 하행 주행이면 down 으로 전환된다 (전환 함수는 manualEvent 와 무관)
let manualState = manualDirectionState({ ...INITIAL_DIRECTION_AUTO_STATE, direction: 'up', mode: 'auto' }, 'up', E1);
check('9-5a 수동 up 선택 상태: mode=manual · manualEvent=E1', manualState.mode === 'manual' && manualState.manualEvent === E1 && manualState.direction === 'up');
const simManual = simulateTravel({ current: manualState.direction, positions: downWalk });
check('9-5b manualEvent 가 남아 있어도 실제 하행 주행 → down 전환 (수동 이력이 전환을 막지 않음)', simManual.switchTo === 'down' && simManual.switchedAt >= 4, `switchedAt=${simManual.switchedAt}`);

// 9-6: 반대로 안내 down + 실제 상행 주행 → up 전환
const upWalkLong = walkAlong(upPoly, 600, 25, 12);
const simUpFromDown = simulateTravel({ current: 'down', positions: upWalkLong });
check('9-6 [실경로] 안내 down + 실제 상행 주행 → up 자동 전환', simUpFromDown.switchTo === 'up' && simUpFromDown.switchedAt >= 4 && simUpFromDown.switchedAt <= 8, `switchedAt=${simUpFromDown.switchedAt}`);

// 9-7: 올바른 방향 주행 중에는 전환 없음 · 반대 증거 초기화
const simCorrectDown = simulateTravel({ current: 'down', positions: downWalk });
const simCorrectUp = simulateTravel({ current: 'up', positions: upWalk });
check('9-7 맞는 방향으로 주행 중에는 전환 없음 · 반대 증거 0', simCorrectDown.switchTo === null && simCorrectUp.switchTo === null && simCorrectDown.state.count === 0 && simCorrectUp.state.count === 0);

// 9-8: 정지·신호 대기·GPS 미세 튐은 전환을 유발하지 않고, 쌓인 증거를 지우지도 않는다
const stopped = decideTravelDirectionSwitch({ current: 'up', isNavigating: true, prev: downWalk[0], curr: { lat: downWalk[0].lat + 0.00003, lng: downWalk[0].lng }, upPolyline: upPoly, downPolyline: downPoly, nowMs: 1, state: { ...INITIAL_TRAVEL_DIRECTION_STATE } });
check('9-8 8m 미만 미세 이동(정지·노이즈)은 판정 없음(null evidence)', stopped.evidence === null && stopped.switchTo === null);
// 신호 대기 중(정지) 증거 유지: 3회 하행 관측 → 정지 → 다시 1회 하행 관측 → 전환
{
  let st = { ...INITIAL_TRAVEL_DIRECTION_STATE };
  let prev = null; let t = 2_000_000; let sw = null; let at = -1;
  const seq = [downWalk[0], downWalk[1], downWalk[2], downWalk[3], downWalk[3], { lat: downWalk[3].lat + 0.00003, lng: downWalk[3].lng }, downWalk[4]];
  seq.forEach((curr, i) => {
    if (i > 0) t += 3000;
    const r = decideTravelDirectionSwitch({ current: 'up', isNavigating: true, prev, curr, upPolyline: upPoly, downPolyline: downPoly, nowMs: t, state: st });
    st = r.state;
    if (r.switchTo) { sw = r.switchTo; at = i; }
    prev = curr;
  });
  check('9-9 신호 대기(정지) 중에도 쌓인 반대 방향 증거 유지 → 정지 후 4번째 하행 관측에서 down 전환', sw === 'down' && at === 6, `switchedAt=${at}`);
}
// 회전 직전 한두 번의 반대 관측(뒤로 20m)은 전환하지 않는다
{
  const back = walkAlong(downPoly, sinDown.idx - 14, 25, 10); // 하행 진행
  // up 안내 중 down 방향 3관측(짧게) 후 다시 up 방향(반대)으로 → 전환 없음
  const mixed = [downWalk[0], downWalk[1], downWalk[2], downWalk[3], downWalk[2], downWalk[1], downWalk[0]];
  const simMixed = simulateTravel({ current: 'up', positions: mixed });
  check('9-10 반대 방향 관측이 3회 이어지다 되돌아가면 전환 없음 (히스테리시스)', simMixed.switchTo === null, `switchedAt=${simMixed.switchedAt} trace=${simMixed.trace.join('')}`);
  void back;
}
check('9-11 히스테리시스 상수: 최소 이동 8m · 연속 4회 · 10초 · 150m', TRAVEL_MIN_STEP_M === 8 && TRAVEL_SWITCH_MIN_COUNT === 4 && TRAVEL_SWITCH_MIN_MS === 10000 && TRAVEL_SWITCH_MIN_MOVE_M === 150);

// 9-12: 부평역 기점 복귀(37.491183,126.725309) → 상행 자동 전환 (하행 안내 중 반경 350m 진입)
const bupEnter = decideBupyeongAutoUp({ route: '9500번', direction: 'down', isNavigating: true, atBupyeong: isAtBupyeongOrigin({ lat: 37.491183, lng: 126.725309 }), wasInside: false });
const upNearBup = nearestIdx(upPoly, { lat: 37.491183, lng: 126.725309 });
check('9-12 [실경로] 부평역 기점 = 상행 폴리라인 시작점 부근 · 하행 안내 중 반경 진입 → up 자동 전환',
  bupEnter.switchTo === 'up' && upNearBup.dist <= 50, `bup dist=${upNearBup.dist.toFixed(1)}m`);

// 9-13: RoutePage 연결 확인 — 상·하행 폴리라인 둘 다 불러 실제 이동 벡터로 판정 · manualEvent 로 막지 않음 · 양재 진입 down 자동
const pageSrc = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
const travelBlockStart = pageSrc.indexOf('const decision = decideTravelDirectionSwitch({');
const travelBlock = travelBlockStart >= 0 ? pageSrc.slice(travelBlockStart, travelBlockStart + 1500) : '';
check('9-13 RoutePage: 상·하행 폴리라인 둘 다 로드 + GPS 이동(prev→curr) 판정 + 양재 회차 down · 부평 복귀 up 자동 연결',
  pageSrc.includes('decideBupyeongAutoUp(') && pageSrc.includes('isAtBupyeongOrigin(progress.position)') &&
    pageSrc.includes('decideTravelDirectionSwitch(') && pageSrc.includes('dirPolylines.up') && pageSrc.includes('dirPolylines.down') &&
    /\['up', 'down'\]\.map/.test(pageSrc) && pageSrc.includes('lastTravelPosRef') && pageSrc.includes('travelDirStateRef') &&
    pageSrc.includes('상행(부평→양재) 안내로 자동 전환했어요.') && pageSrc.includes('부평역 도착 · 상행(부평→양재) 안내로 자동 전환했어요.') &&
    pageSrc.includes('decideTurnaroundAutoDirection(') && travelBlock.length > 0 && !/\.mode === 'manual'/.test(travelBlock),
  travelBlock.length > 0 ? 'ok' : 'travel block missing');

// 9-14: 오래된 localStorage 회차 플래그·manualEvent 가 오늘 회차 전환을 막지 않는다
{
  // 어제(12/31) 통과 플래그만 있는 상태에서 오늘(1/1) 회차는 미통과 → 시간 기준 전환 이벤트가 살아 있다
  const flags = markTurnaroundPassed('2026-12-31', '오전|1회차|08:30', 1, (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; })());
  const DATA101 = applyOfficial9500ToDispatch(JSON.parse(JSON.stringify(SEED_DISPATCH)), '송준석');
  const day101 = DATA101.dates.find((x) => x.key === '2027-01-01');
  const my101 = DATA101.myDates.find((x) => x.key === '2027-01-01');
  const at101 = resolveDriverTurnaround(my101, day101, '송준석', dt(2027, 1, 1, 8, 13), flags);
  check('9-14 어제 통과 플래그는 오늘(1/1) 회차에 영향 없음 → 08:13 양재 출발 구간 자동 전환 이벤트 발생', at101.active === true && at101.trip !== null && at101.trip.key !== undefined, `active=${at101.active} trip=${at101.trip ? at101.trip.key : 'null'}`);
  // manualEvent 는 날짜·회차가 박힌 키라 다음 회차 이벤트(E2)와 겹치지 않아 새 회차에서는 다시 자동 전환된다
  const stManualE1 = manualDirectionState({ ...INITIAL_DIRECTION_AUTO_STATE, direction: 'down', mode: 'auto' }, 'up', E1);
  const dE2 = decideTurnaroundAutoDirection({ state: stManualE1, eventKey: E2, isTurnaroundRoute: true, isNavigating: true });
  check('9-15 manualEvent 가 E1 에 남아 있어도 새 회차 이벤트 E2 가 오면 다시 down 자동 전환', dE2.nextDirection === 'down' && dE2.state.autoEvent === E2, JSON.stringify(dE2.state));
}

// ── 10. 하행 종점 도착 → 종점 안내 뒤 내비 자동 종료 ──
const tStop = (state, direction, isAtLastStop, extra = {}) =>
  decideTerminusAutoStop({ direction, isNavigating: true, hasPosition: true, isAtLastStop, state, ...extra });

// 10-1 하행 주행 중에는 종점 전 위치를 기록만 하고 발동하지 않는다
let tst = { ...INITIAL_TERMINUS_AUTO_STOP_STATE };
let td = tStop(tst, 'down', false);
check('10-1 하행 주행 중(종점 전) → 발동 없음 · sawNonTerminus=true', td.trigger === false && td.state.sawNonTerminus === true && td.state.arrived === false, JSON.stringify(td));
tst = td.state;
// 10-2 종점 도착 전환 엣지에서 1회 발동
td = tStop(tst, 'down', true);
check('10-2 하행 종점 도착 전환(false→true) → 자동 종료 1회 발동 · arrived=true', td.trigger === true && td.state.arrived === true && td.eligible === true, JSON.stringify(td));
tst = td.state;
// 10-3 같은 세션에서 반복 틱·GPS 튐에도 다시 발동하지 않는다
const again1 = tStop(tst, 'down', true);
const again2 = tStop(tStop(tst, 'down', false).state, 'down', true);
check('10-3 같은 세션 재틱·GPS 튐에도 재발동 없음 (1회 엣지)', again1.trigger === false && again2.trigger === false, `a=${again1.trigger} b=${again2.trigger}`);

// 10-4 상행(양재 회차지)은 종점 도착이어도 절대 자동 종료하지 않는다
let ust = { ...INITIAL_TERMINUS_AUTO_STOP_STATE };
const u1 = tStop(ust, 'up', false);
ust = u1.state;
const u2 = tStop(ust, 'up', true);
const u3 = tStop(u2.state, 'up', true);
check('10-4 상행 종점(양재 회차지) 도착 → 자동 종료 없음(eligible=false) · 기존 하행 자동 전환 유지', u1.trigger === false && u2.trigger === false && u3.trigger === false && u2.eligible === false && u2.state.arrived === false, JSON.stringify(u2));

// 10-5 종점 근처에서 내비를 수동 재시작(첫 위치부터 종점) → 즉시 종료 루프 없음
const rst = { ...INITIAL_TERMINUS_AUTO_STOP_STATE };
const r1 = tStop(rst, 'down', true);
const r2 = tStop(r1.state, 'down', true);
check('10-5 종점에서 수동 재시작 → 첫 틱부터 isAtLastStop 이어도 발동 없음(무한 루프 방지)', r1.trigger === false && r2.trigger === false && r2.state.arrived === false && r2.state.sawNonTerminus === false, JSON.stringify(r2));
// 종점을 벗어났다가 다시 도착하면 새 엣지로 1회 발동
const away = tStop(r2.state, 'down', false);
const back = tStop(away.state, 'down', true);
check('10-5b 재시작 후 종점을 벗어났다 다시 도착하면 새 엣지로 1회 발동', away.trigger === false && away.state.sawNonTerminus === true && back.trigger === true, JSON.stringify(back.state));

// 10-6 내비 중이 아니거나 위치가 없으면 상태를 바꾸지 않는다
const idleState = tStop({ ...INITIAL_TERMINUS_AUTO_STOP_STATE }, 'down', true, { isNavigating: false });
const noPosState = tStop({ ...INITIAL_TERMINUS_AUTO_STOP_STATE }, 'down', true, { hasPosition: false });
check('10-6 내비 중 아님·위치 없음 → 판정 없음 · 상태 변화 없음', idleState.trigger === false && idleState.state.arrived === false && idleState.state.sawNonTerminus === false && noPosState.trigger === false && noPosState.state.sawNonTerminus === false);

// 10-7 타이밍 상수·토스트 문구
check('10-7 종점 종료 여유 2.5~4초 · speech tail < 여유 < 안전 타임아웃 · 토스트 문구',
  TERMINUS_STOP_GRACE_MS >= 2500 && TERMINUS_STOP_GRACE_MS <= 4000 &&
  TERMINUS_SPEECH_TAIL_MS > 0 && TERMINUS_SPEECH_TAIL_MS < TERMINUS_STOP_GRACE_MS &&
  TERMINUS_SPEECH_SAFETY_MS > TERMINUS_STOP_GRACE_MS && TERMINUS_SPEECH_SAFETY_MS <= 10000 &&
  TERMINUS_STOP_TOAST === '종점에 도착해 내비게이션을 종료했습니다.',
  `${TERMINUS_STOP_GRACE_MS}/${TERMINUS_SPEECH_TAIL_MS}/${TERMINUS_SPEECH_SAFETY_MS} "${TERMINUS_STOP_TOAST}"`);

// 10-8 9500번 외 다른 노선도 하행 종점이 실정차 정류장(자동 종료 판정은 노선 공통)
const downTermini = ['9500번', '1000번', '1400번', '1500번'].map((rn) => {
  const stops = ROUTES[rn].downStops;
  const last = stops[stops.length - 1];
  return { rn, name: last.name, ok: last.stops === true && last.kind === 'stop' };
});
check('10-8 전 노선 하행 종점이 실정차 정류장 → 9500번 외 노선도 같은 규칙으로 자동 종료',
  downTermini.every((x) => x.ok), downTermini.map((x) => `${x.rn}:${x.name}`).join(' · '));

// 10-9 RoutePage 연결: 하행 종점 엣지 감지 → 예약 → 음성 onend/안전 타임아웃/여유 뒤 stop()+clearSavedNav()+토스트
const finishStart = pageSrc.indexOf('const finishTerminusAutoStop = () => {');
const finishBlock = finishStart >= 0 ? pageSrc.slice(finishStart, finishStart + 700) : '';
check('10-9 RoutePage: decideTerminusAutoStop 연결 + 자동 종료 실행(stop · clearSavedNav · Wake Lock 해제 · 종료 토스트)',
  pageSrc.includes("from '../../lib/terminusAutoStop'") &&
  pageSrc.includes('decideTerminusAutoStop({') &&
  pageSrc.includes('scheduleTerminusStop(TERMINUS_STOP_GRACE_MS)') &&
  pageSrc.includes('scheduleTerminusStop(TERMINUS_SPEECH_SAFETY_MS)') &&
  pageSrc.includes('scheduleTerminusStop(TERMINUS_SPEECH_TAIL_MS)') &&
  finishBlock.includes('stop();') && finishBlock.includes('clearSavedNav();') && finishBlock.includes('notify(TERMINUS_STOP_TOAST);') &&
  pageSrc.includes('useNavWakeLock(navActive)'),
  finishBlock.length > 0 ? 'ok' : 'finish block missing');

// 10-10 RoutePage: 하행에서만 발동 · 상행 회차 자동 전환 유지 · 부평 상행 자동 전환 가드 · 내비 시작/방향 변경/수동 종료 때 초기화
const downGuardIdx = pageSrc.indexOf("const autoStopArmed = direction === 'down' && terminusArmRef.current;");
const bupGuardIdx = pageSrc.indexOf('if (terminusArmRef.current) return;');
check('10-10 RoutePage: 하행에서만 종점 자동 종료 · 부평 자동 상행 전환 가드 · 시작/종료/방향 변경 때 예약 초기화',
  downGuardIdx >= 0 && bupGuardIdx >= 0 &&
  (pageSrc.match(/resetTerminusAutoStop\(\)/g) || []).length >= 6 &&
  pageSrc.includes('decideTurnaroundAutoDirection({'),
  `guard=${downGuardIdx >= 0} bup=${bupGuardIdx >= 0} resets=${(pageSrc.match(/resetTerminusAutoStop\(\)/g) || []).length}`);

// 10-11 RoutePage: 종점 안내 speech onend 연결 (speakKorean 3번째 인자 콜백) + voice.ts onEnd 지원
const voiceSrc = readFileSync(path.join(root, 'src/lib/voice.ts'), 'utf8');
check('10-11 종점 안내 onend → tail 예약 연결 · voice.ts speakKorean onEnd 지원',
  /speakKorean\(\s*arrivalText,\s*true,\s*autoStopArmed \? \(\) => scheduleTerminusStop\(TERMINUS_SPEECH_TAIL_MS\) : undefined,?\s*\)/.test(pageSrc) &&
  voiceSrc.includes('export function speakKorean(text: string, interrupt = true, onEnd?: () => void): boolean') &&
  voiceSrc.includes("utterance.addEventListener('end', fire)") &&
  voiceSrc.includes("utterance.addEventListener('error', fire)"),
  '');

// 10-12 Wake Lock 훅: 내비 비활성(종료) 시 sentinel release
const lockSrc = readFileSync(path.join(root, 'src/hooks/useNavWakeLock.ts'), 'utf8');
check('10-12 useNavWakeLock: active=false(종료) 시 화면 잠금 해제 release() 호출',
  lockSrc.includes('if (!active) return undefined;') && lockSrc.includes('current.release()') && pageSrc.includes("const navActive = progress.mode === 'gps';"));

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
