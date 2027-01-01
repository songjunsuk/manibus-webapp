// 9500번 정류장 중앙차선/가변차선 표기·음성 안내 단위 테스트
// 실행: npm run test:stop-lanes  (node scripts/test-stop-lanes.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-stop-lanes');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/data/stopLanes.ts')}';`,
    `export * from '${join('src/lib/voice.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
    `export { computeStopRouteDistances, decideCurrentStopIndex, STOP_PASS_MARGIN_M, STOP_REGRESS_RESET_M, ARRIVE_THRESHOLD_M } from '${join('src/hooks/useLiveNavigation.ts')}';`,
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
  STOP_LANES,
  getStopLane,
  stopLaneClass,
  formatStopWithLane,
  stageAnnouncement,
  nextStopAnnouncement,
  cleanStopName,
  stopLaneWord,
  ROUTES,
  computeStopRouteDistances,
  decideCurrentStopIndex,
  STOP_PASS_MARGIN_M,
  STOP_REGRESS_RESET_M,
  ARRIVE_THRESHOLD_M,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const r9500 = ROUTES['9500번'];
const realStops9500 = [...r9500.upStops, ...r9500.downStops].filter((s) => s.stops);
check('0-1 9500번 실정차 정류장 44곳(상행 21 + 하행 23)', realStops9500.length === 44 &&
  r9500.upStops.filter((s) => s.stops).length === 21 &&
  r9500.downStops.filter((s) => s.stops).length === 23, `total=${realStops9500.length}`);

// ── 1. 9500번 매핑 ──
const lanes = STOP_LANES['9500번'];
const mappedIds = Object.keys(lanes);
const ids9500 = new Set(realStops9500.map((s) => s.id));
check('1-1 매핑에 9500번 실정차 정류장 외 ID 없음', mappedIds.every((id) => ids9500.has(id)),
  mappedIds.filter((id) => !ids9500.has(id)).join(',') || 'none');

const center = realStops9500.filter((s) => getStopLane('9500번', s.id) === 'center');
const curb = realStops9500.filter((s) => getStopLane('9500번', s.id) === 'curb');
const unconfirmed = realStops9500.filter((s) => getStopLane('9500번', s.id) === null);
check('1-2 9500번 집계: 중앙차선 12 · 가변차선 10 · 미표시(null, 인천 포함) 22',
  center.length === 12 && curb.length === 10 && unconfirmed.length === 22,
  `center=${center.length} curb=${curb.length} null=${unconfirmed.length}`);
const expectedIncheon = ['40209', '40368', '40525', '40604', '41044', '41095', '41429', '41201', '41199', '41428', '41093', '41050', '40622', '40524', '40361', '40234'];
const expectedUnshownEast = ['41288', '41287', '41431', '41426', '41423', '41425'];
check('1-3 미표시 22곳 = 인천 구간 16곳 + 계산역·계산주공아파트/안산초등학교·임학지하차도앞사거리 6곳',
  unconfirmed.map((s) => s.id).sort().join(',') === [...expectedIncheon, ...expectedUnshownEast].sort().join(','),
  `null=${unconfirmed.length} (인천 ${unconfirmed.filter((s) => expectedIncheon.includes(s.id)).length} + 동쪽 ${unconfirmed.filter((s) => expectedUnshownEast.includes(s.id)).length})`);

// 서울 중앙차로(서울시 공식 중앙차로 정류소 목록에 있는 ARS 번호) ↔ TAGO 정류소 번호
const expectedCenter = {
  // 상행
  '31018': '고속터미널(중)',
  '31034': '반포역',
  '32007': '논현역(중)',
  // 하행
  '31005': '말죽거리공원사거리(중)',
  '31008': '양재역.서초문화예술회관(중)',
  '32001': '뱅뱅사거리',
  '32002': '래미안아파트파이낸셜뉴스',
  '32008': '논현역',
  '31035': '반포역',
  '31017': '고속터미널',
  '31033': '신반포역.세화여중고',
  '31031': '구반포역.세화고등학교',
};
let centerOk = true;
for (const [id, name] of Object.entries(expectedCenter)) {
  if (getStopLane('9500번', id) !== 'center') {
    centerOk = false;
    results.push(`FAIL 1-4 중앙차선 누락 ${id} ${name}`);
  }
}
check('1-4 서울 중앙차로 12곳 = 중앙차선', centerOk && center.length === Object.keys(expectedCenter).length);

const expectedCurbSeoul = {
  // 상행(강남대로 가로변)
  '31057': '신논현역.우신빌딩',
  '31076': '강남역도시에빛',
  '22905': '래미안아파트.파이낸셜뉴스',
  '22132': '서초문화예술정보학교',
  '22999': '양재역 신한은행앞',
  '22291': '말죽거리공원사거리',
  '31002': '매헌시민의숲.양재꽃시장',
  // 하행(강남대로 가로변)
  '31003': '매헌시민의숲.양재꽃시장',
  '23572': '신분당선.강남역4번출구',
  '32055': '신논현역',
};
let curbSeoulOk = true;
for (const [id, name] of Object.entries(expectedCurbSeoul)) {
  if (getStopLane('9500번', id) !== 'curb') {
    curbSeoulOk = false;
    results.push(`FAIL 1-5 서울 가변차선 누락 ${id} ${name}`);
  }
}
check('1-5 서울 강남대로 가로변 10곳 = 가변차선', curbSeoulOk);

check('1-6 인천 구간 16곳은 표기 없음(null) — 화면·음성 모두 정류장 이름만 (서울만 가변차선 표시)',
  expectedIncheon.every((id) => getStopLane('9500번', id) === null) && curb.length === 10,
  expectedIncheon.map((id) => `${id}:${getStopLane('9500번', id)}`).join(' '));

// ── 2. 다른 노선은 표기하지 않음(null) ──
let othersNull = true;
for (const routeName of ['1000번', '1400번', '1500번']) {
  for (const s of [...ROUTES[routeName].upStops, ...ROUTES[routeName].downStops]) {
    if (getStopLane(routeName, s.id) !== null) {
      othersNull = false;
      results.push(`FAIL 2-1 ${routeName} ${s.id} ${s.name} → ${getStopLane(routeName, s.id)}`);
    }
  }
}
check('2-1 1000·1400·1500번 전 정류장 null (기존 이름 그대로)', othersNull && !STOP_LANES['1000번'] && !STOP_LANES['1400번'] && !STOP_LANES['1500번']);
check('2-2 없는 정류소 번호는 null', getStopLane('9500번', '00000') === null && getStopLane('9999번', '40209') === null);

// ── 3. 표시 이름 ──
check('3-1 중앙차선 + "(중)" 꼬리말 → 중복 없이 "논현역(중앙차선)"',
  formatStopWithLane('논현역(중)', 'center') === '논현역(중앙차선)', formatStopWithLane('논현역(중)', 'center'));
check('3-2 중앙차선 + "(중)" 없는 이름 → "반포역(중앙차선)"',
  formatStopWithLane('반포역', 'center') === '반포역(중앙차선)', formatStopWithLane('반포역', 'center'));
check('3-3 가변차선 → "부평역(가변차선)"',
  formatStopWithLane('부평역', 'curb') === '부평역(가변차선)', formatStopWithLane('부평역', 'curb'));
check('3-4 미확인(null) → 이름 그대로 "계산역"',
  formatStopWithLane('계산역', null) === '계산역' && formatStopWithLane('계산역', undefined) === '계산역');
check('3-5 9500번 상행 26번 신논현역.우신빌딩 → 가변차선 표시',
  formatStopWithLane(r9500.upStops.find((s) => s.id === '31057').name, getStopLane('9500번', '31057')) === '신논현역.우신빌딩(가변차선)');
check('3-6 9500번 하행 2번 말죽거리공원사거리(중) → 중앙차선 표시(중복 없음)',
  formatStopWithLane(r9500.downStops.find((s) => s.id === '31005').name, getStopLane('9500번', '31005')) === '말죽거리공원사거리(중앙차선)');

// ── 4. 음성 안내 (2단계 · 짧은 멘트 · 인천 구간은 이름만) ──
check('4-1 중앙차선 300m — "300미터 후, 논현역 중앙차선입니다."',
  stageAnnouncement('논현역', 'stop', '300', 'center') === '300미터 후, 논현역 중앙차선입니다.',
  stageAnnouncement('논현역', 'stop', '300', 'center'));
check('4-2 중앙차선 잠시 후 — "잠시 후, 논현역 중앙차선입니다."',
  stageAnnouncement('논현역', 'stop', 'soon', 'center') === '잠시 후, 논현역 중앙차선입니다.',
  stageAnnouncement('논현역', 'stop', 'soon', 'center'));
check('4-3 가변차선 300m — "300미터 후, 부평역 가변차선입니다."',
  stageAnnouncement('부평역', 'stop', '300', 'curb') === '300미터 후, 부평역 가변차선입니다.');
check('4-4 가변차선 잠시 후 — "잠시 후, 부평역 가변차선입니다."',
  stageAnnouncement('부평역', 'stop', 'soon', 'curb') === '잠시 후, 부평역 가변차선입니다.');
check('4-5 차로 미표시 300m — "300미터 후, 계산역입니다."',
  stageAnnouncement('계산역', 'stop', '300', null) === '300미터 후, 계산역입니다.');
check('4-6 차로 미표시 잠시 후 — "잠시 후, 계산역입니다."',
  stageAnnouncement('계산역', 'stop', 'soon', null) === '잠시 후, 계산역입니다.');
check('4-7 미정차·경유 지점 waypoint 문구 호환 유지',
  stageAnnouncement('고촌IC', 'waypoint', 'soon', 'center') === '잠시 후, 고촌IC 구간을 통과합니다.' &&
    stageAnnouncement('고촌IC', 'waypoint', '300', 'center') === '300미터 후, 고촌IC입니다.');
check('4-8 "다음 정류장은 …" 별도 멘트 제거 (nextStopAnnouncement 없음)', nextStopAnnouncement === undefined);
check('4-9 정류장 500m 단계 — "500미터 후, 논현역 중앙차선입니다. 다음 정류장은 계산역입니다." · 종점은 종점 안내',
  stageAnnouncement('논현역', 'stop', '500', 'center', '계산역') === '500미터 후, 논현역 중앙차선입니다. 다음 정류장은 계산역입니다.' &&
    stageAnnouncement('논현역', 'stop', '500', 'center', null) === '500미터 후, 논현역 중앙차선입니다. 이번 정류장은 종점입니다.' &&
    stageAnnouncement('논현역', 'stop', 'soon', 'center', '계산역') === '잠시 후, 논현역 중앙차선입니다. 다음 정류장은 계산역입니다.',
  stageAnnouncement('논현역', 'stop', '500', 'center', '계산역'));
check('4-12 cleanStopName: "(중)"·"(가상)"·"(미정차)" 제거', cleanStopName('고속터미널(중)') === '고속터미널' && cleanStopName('합정역(가상)') === '합정역' && cleanStopName('고촌IC(미정차)') === '고촌IC' && cleanStopName('계산역') === '계산역');
check('4-13 stopLaneWord', stopLaneWord('center') === '중앙차선' && stopLaneWord('curb') === '가변차선' && stopLaneWord(null) === null);
check('4-14 인천 16곳은 화면(괄호)·음성 모두 이름만 — 부평역(가변차선)·계산삼거리(가변차선) 아님',
  expectedIncheon.every((id) => {
    const st = realStops9500.find((x) => x.id === id);
    return st && formatStopWithLane(st.name, getStopLane('9500번', id)) === st.name;
  }),
  realStops9500.filter((x) => expectedIncheon.includes(x.id)).slice(0, 4).map((x) => formatStopWithLane(x.name, getStopLane('9500번', x.id))).join(' / '));
check('4-15 서울 22곳만 괄호 표시 — 중앙차선 12곳 "(중앙차선)", 가변차선 10곳 "(가변차선)"',
  center.every((st) => formatStopWithLane(st.name, getStopLane('9500번', st.id)).endsWith('(중앙차선)')) &&
    curb.every((st) => formatStopWithLane(st.name, getStopLane('9500번', st.id)).endsWith('(가변차선)')));

// ── 5. 피클 미니앱(index.html) 동일 매핑·로직 ──
try {
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf8');
  const m = html.match(/var STOP_LANES = (\{[\s\S]*?\});\n/);
  check('5-1 미니앱에 STOP_LANES 매핑 있음', Boolean(m));
  if (m) {
    const mini = JSON.parse(m[1]);
    const a = JSON.stringify(mini);
    const b = JSON.stringify(STOP_LANES);
    const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, Object.fromEntries(Object.keys(o[k]).sort().map((k2) => [k2, o[k][k2]]))]));
    check('5-2 미니앱 STOP_LANES = 웹앱 STOP_LANES (9500번만)', JSON.stringify(sortObj(mini)) === JSON.stringify(sortObj(STOP_LANES)));
  }
  check('5-3 미니앱에 formatStopWithLane·stopLaneWord·cleanStopName 존재 · nextStopAnnouncement 없음',
    /function formatStopWithLane\(/.test(html) && /function stopLaneWord\(/.test(html) &&
      /function cleanStopName\(/.test(html) && !/function nextStopAnnouncement\(/.test(html));
  check('5-4 미니앱 음성 멘트에 차로 낱말(중앙차선/가변차선) 결합 — 2단계 짧은 문구',
    html.includes("return stagePrefix(stage) + ', ' + name + (laneWord ? ' ' + laneWord : '') + '.';") && !/500미터/.test(html));
  check('5-5 미니앱 STOP_LANES도 서울만 22곳(중앙차선 12·가변차선 10), 인천 16곳 없음',
    Object.keys(JSON.parse(m[1])['9500번']).length === 22 &&
      expectedIncheon.every((id) => !(id in JSON.parse(m[1])['9500번'])));
} catch (e) {
  check('5-0 미니앱 파일 검사', false, String(e));
}

// ── 6. 현재→다음 정류장 전환 속도 (경로 진행 거리 기준 · 핀 15m 통과 즉시) ──
{
  const poly = [[37.49, 127.0], [37.53, 127.0]];
  const stops = [
    { id: 'A', name: '정류장A', lat: 37.5, lng: 127.0 },
    { id: 'B', name: '정류장B', lat: 37.51, lng: 127.0 },
    { id: 'C', name: '정류장C', lat: 37.52, lng: 127.0 },
  ];
  const dists = computeStopRouteDistances(stops, poly);
  const dA = dists[0]; const dB = dists[1]; const dC = dists[2];
  check('6-1 각 정류장의 경로 진행 거리 계산 (A<B<C, A≈1112m, 간격≈1112m)', dists.length === 3 && dA < dB && dB < dC && Math.abs(dA - 1112) < 15 && Math.abs(dB - dA - 1112) < 15, JSON.stringify(dists.map((d) => Math.round(d))));
  check('6-2 폴리라인 없음·정류장 없음 → null', computeStopRouteDistances(stops, null) === null && computeStopRouteDistances(stops, [[37.5, 127.0]]) === null && computeStopRouteDistances([], poly) === null);
  const idx = (routeDistanceM, pos, lastIndex = null) =>
    decideCurrentStopIndex({ stops, position: pos, routeDistanceM, stopRouteDistances: dists, lastIndex });
  const atA = { lat: 37.5, lng: 127.0 };
  const atB = { lat: 37.51, lng: 127.0 };
  check('6-3 접근 중(A 500m 전) → 현재 인덱스 0(A)', idx(dA - 500, atA) === 0);
  check('6-4 핀 14m 전 → 아직 A (통과 전)', idx(dA + STOP_PASS_MARGIN_M - 1, atA) === 0);
  check('6-5 핀을 15m 지나는 순간 즉시 다음 정류장 B 로 전환', idx(dA + STOP_PASS_MARGIN_M, atA) === 1 && idx(dA + 25, atA) === 1);
  check('6-6 B 핀 20m 통과 → C 로 즉시 전환', idx(dB + 20, atB, 1) === 2);
  // GPS 튐으로 경로 진행이 살짝 뒤로 가도 다시 A 로 되돌아가지 않는다
  check('6-7 하행 중 GPS 튐(경로 진행 10m→ -5m 되돌림)에도 인덱스 유지(뒤로 안 감)',
    idx(dA + 16, atA, null) === 1 && idx(dA - 5, atA, 1) === 1 && idx(dA + 8, atA, 1) === 1);
  // 지나온 정류장에서 120m 넘게 실제로 뒤로 간 경우에만 되돌림 허용
  check('6-8 B를 지난 뒤 120m 넘게 뒤로 가면(B-130m) 실제 후진으로 보고 B로 되돌림', idx(dB - 130, atB, 2) === 1 && idx(dB - 50, atB, 2) === 2);
  // 과도한 점프 방지: 경로 거리 값이 비정상적으로 커도 가까운 정류장+1 까지만
  check('6-9 경로 거리가 비정상적으로 커도 가까운 정류장+1 로 제한(한 번에 두 칸 점프 없음)', idx(99999, atA, null) === 1 && idx(99999, atB, null) === 2);
  // 마지막 정류장에서는 그대로 마지막 인덱스 유지
  check('6-10 마지막 정류장 C 핀 통과 후에도 인덱스는 C(2) 유지 · 15m 미만', idx(dC + 30, { lat: 37.52, lng: 127.0 }, 2) === 2);
  // 폴리라인 투영 불가 시 가까운 정류장 폴백 + 정류장 150m 안 튐만 가드
  const fb = (pos, lastIndex) => decideCurrentStopIndex({ stops, position: pos, routeDistanceM: null, stopRouteDistances: null, lastIndex });
  check('6-11 폴리라인 없음 → 가까운 정류장 폴백(B 위치 → 1, A 위치 → 0)',
    fb(atB, null) === 1 && fb(atA, null) === 0 && fb(atA, 1) === 0);
  check('6-12 기본 상수: 통과 여유 15m · 되돌림 리셋 120m · 도착 반경 150m', STOP_PASS_MARGIN_M === 15 && STOP_REGRESS_RESET_M === 120 && ARRIVE_THRESHOLD_M === 150);
  const hookSrc = readFileSync(path.join(root, 'src/hooks/useLiveNavigation.ts'), 'utf8');
  check('6-13 useLiveNavigation: 경로 진행 거리 기준 전환·passedLast 종점 판정·정류장 바뀔 때만 거리 재계산',
    hookSrc.includes('decideCurrentStopIndex({') && hookSrc.includes('stopRouteDistances') && hookSrc.includes('passedLast') && hookSrc.includes('computeStopRouteDistances(stops, routePolyline ?? null)') && hookSrc.includes('lastStopIndexRef'));
}

// ── 7. 정류장 차선별 글자색 (중앙차선만 파랑 / 나머지 인천·가변·미표시는 기본 글자색 · 주간·야간 공통) ──
{
  const pageSrc = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
  const cssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  const lanesSrc = readFileSync(path.join(root, 'src/data/stopLanes.ts'), 'utf8');
  check('7-1 정류장 목록: stopLaneClass(getStopLane(route, node.id)) 로 중앙차선=center · 그 외=normal 클래스',
    /className=\{`stop-name \$\{stopLaneClass\(getStopLane\(route, node\.id\)\)\}`\}/.test(pageSrc));
  check('7-2 상단 내비 다음 정류장 카드: stopLaneClass((progress.isAtLastStop ? currentStop : nextStop)?.lane)',
    /nav-next-name \$\{stopLaneClass\(\s*\(progress\.isAtLastStop \? currentStop : nextStop\)\?\.lane,?\s*\)\}/.test(pageSrc));
  check('7-3 상단 내비 현재 정류장 줄: stopLaneClass(currentStop?.lane) 로 감싼 span',
    /<span className=\{stopLaneClass\(currentStop\?\.lane\)\}>\s*\{stopLabel\(currentStop\) \|\| '-\'\}\s*<\/span>/.test(pageSrc));
  check('7-4 stopLaneClass: center 만 stop-lane-center, null(인천 포함)·curb·undefined 는 stop-lane-normal',
    /function stopLaneClass\(lane: StopLane \| null \| undefined\)[^{]*\{\s*return lane === 'center' \? 'stop-lane-center' : 'stop-lane-normal';\s*\}/.test(lanesSrc) &&
      stopLaneClass('center') === 'stop-lane-center' && stopLaneClass('curb') === 'stop-lane-normal' &&
      stopLaneClass(null) === 'stop-lane-normal' && stopLaneClass(undefined) === 'stop-lane-normal');
  check('7-5 CSS 라이트 중앙차선 #1d4ed8 · 다크 중앙차선 #60a5fa (목록·다음 카드·현재 줄 공통)',
    /\.stop-name\.stop-lane-center,\s*\.nav-next-name\.stop-lane-center,\s*\.nav-current-line \.stop-lane-center \{\s*color: #1d4ed8;/.test(cssSrc) &&
      /html\[data-theme='dark'\] \.stop-name\.stop-lane-center,\s*html\[data-theme='dark'\] \.nav-next-name\.stop-lane-center,\s*html\[data-theme='dark'\] \.nav-current-line \.stop-lane-center \{\s*color: #60a5fa;/.test(cssSrc));
  check('7-6 CSS 라이트 일반(인천·가변차선·미표시)은 진한 기본 글자색 var(--text) — 목록·다음 카드·현재 줄 공통 (빨강·흰색 강제 없음)',
    /\.stop-name\.stop-lane-normal,\s*\.nav-next-name\.stop-lane-normal,\s*\.nav-current-line \.stop-lane-normal \{\s*color: var\(--text\);/.test(cssSrc) &&
      !/html\[data-theme=(?:'dark'|"dark")\] \.stop-name\.stop-lane-normal,\s*html\[data-theme=(?:'dark'|"dark")\] \.nav-next-name\.stop-lane-normal,\s*html\[data-theme=(?:'dark'|"dark")\] \.nav-current-line \.stop-lane-normal \{\s*color: var\(--text\)/.test(cssSrc));
  check('7-7 CSS 다크 일반 정류장 #f8fafc (가변차선·미표시·인천 포함) — 목록·다음 카드·현재 줄 공통',
    /html\[data-theme='dark'\] \.stop-name\.stop-lane-normal,\s*html\[data-theme='dark'\] \.nav-next-name\.stop-lane-normal,\s*html\[data-theme='dark'\] \.nav-current-line \.stop-lane-normal \{\s*color: #f8fafc;/.test(cssSrc));
  check('7-8 라이트(비다크) 규칙에는 흰색(#f8fafc/#fff/#ffffff) stop-lane-normal 강제 없음 — 흰 배경에 흰 글씨 금지',
    !/(?<!html\[data-theme='dark'\] )\.(?:stop-name|nav-next-name|nav-current-line[^,{]*) \.?stop-lane-(?:normal|center)[^{]*\{\s*color: (?:#f8fafc|#fff(?:fff)?);/.test(cssSrc.replace(/\n\s*/g, ' ')) ||
      (cssSrc.match(/(?:^|\n)(?![^\n]*data-theme='dark')[^\n]*stop-lane-normal[^\n]*\{[^}]*color:\s*(?:#f8fafc|#fff(?:fff)?)/g) || []).length === 0);
  const centerIds = realStops9500.filter((s) => stopLaneClass(getStopLane('9500번', s.id)) === 'stop-lane-center').map((s) => s.id).sort();
  const normalIds = realStops9500.filter((s) => stopLaneClass(getStopLane('9500번', s.id)) === 'stop-lane-normal').map((s) => s.id);
  check('7-9 파랑(중앙차선) 클래스는 서울 중앙차로 12곳뿐 — 인천 22곳(미표시)은 모두 흰색/기본 글자색(normal)',
    centerIds.length === 12 && expectedIncheon.every((id) => stopLaneClass(getStopLane('9500번', id)) === 'stop-lane-normal') &&
      expectedUnshownEast.every((id) => stopLaneClass(getStopLane('9500번', id)) === 'stop-lane-normal') &&
      normalIds.length === 32,
    `center=${centerIds.length} normal=${normalIds.length}`);
  // 라이트/다크 실제 계산값: --text 는 라이트 #111214(진한 글자)·다크 #f4f5f7 이고 다크 일반은 #f8fafc 로 덮는다
  check('7-10 테마 변수: 라이트 --text #111214 (흰색 아님) · 다크 --text #f4f5f7, 다크 일반 규칙 #f8fafc 가 뒤에서 덮음',
    /:root \{[\s\S]*?--text: #111214;/.test(cssSrc) && /html\[data-theme='dark'\] \{[\s\S]*?--text: #f4f5f7;/.test(cssSrc) &&
      cssSrc.indexOf('color: #f8fafc;') > cssSrc.indexOf('color: var(--text);\n}\n.stop-name.stop-lane-center'));
}

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
