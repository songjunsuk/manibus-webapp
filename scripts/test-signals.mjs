// 실시간 교통안전 신호등(15157604) 중계 Worker + 웹앱 클라이언트 단위 테스트
// 실행: npm run test:signals  (node scripts/test-signals.mjs)
// - Worker(workers/bis-relay/src/index.ts): /api/signals · /api/health(signalsConfigured) · 8방위 매칭 ·
//   센티초/밀리초/초 방어적 변환 · 적/녹/황 정규화 · 캐시(교차로 24h / 잔여시간 2.5s) · 일일 예산 · 오류/타임아웃 · 키 미노출
// - 클라이언트(src/lib/signalClient.ts): 응답 파싱·폴백(null) · 3초 폴러 · document.hidden 정지 · 배지 문구
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-signals');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/signalClient.ts')}';`,
    `export {`,
    `  default as worker, clearSignalCaches, peekSignalCaches, parseRtiEnvelope, parseIntersectionRecords,`,
    `  findNearestIntersection, extractSignalsForDirection, selectSignalRow, convertRemainingSec, normalizeSignalState,`,
    `  resolveSignalTimeUnit, octantForBearing, entryDirectionFromHeading, directionLabel, isDirectionCode,`,
    `  signalDistanceMeters, bearingDegBetween, angleDiffDeg, normalizeDeg, resultCodeStatus,`,
    `  SIGNAL_API_BASE, SIGNAL_MAP_OP, SIGNAL_LIVE_OP, SIGNAL_SOURCE, SIGNAL_MAP_TTL_MS, SIGNAL_LIVE_TTL_MS,`,
    `  SIGNAL_DAILY_UPSTREAM_LIMIT, SIGNAL_NEAREST_MAX_M, SIGNAL_AHEAD_CONE_DEG, SERVICE_NAME,`,
    `} from '${join('workers/bis-relay/src/index.ts')}';`,
  ].join('\n'),
);

await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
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
  worker,
  clearSignalCaches,
  peekSignalCaches,
  parseRtiEnvelope,
  parseIntersectionRecords,
  findNearestIntersection,
  extractSignalsForDirection,
  selectSignalRow,
  convertRemainingSec,
  normalizeSignalState,
  resolveSignalTimeUnit,
  octantForBearing,
  entryDirectionFromHeading,
  directionLabel,
  isDirectionCode,
  signalDistanceMeters,
  bearingDegBetween,
  angleDiffDeg,
  normalizeDeg,
  resultCodeStatus,
  SIGNAL_API_BASE,
  SIGNAL_MAP_OP,
  SIGNAL_LIVE_OP,
  SIGNAL_SOURCE,
  SIGNAL_MAP_TTL_MS,
  SIGNAL_LIVE_TTL_MS,
  SIGNAL_DAILY_UPSTREAM_LIMIT,
  SIGNAL_NEAREST_MAX_M,
  SIGNAL_AHEAD_CONE_DEG,
  SERVICE_NAME,
  SIGNAL_POLL_INTERVAL_MS,
  SIGNAL_TIMEOUT_MS,
  SIGNAL_DISCLAIMER,
  SIGNAL_MAX_REMAINING_SEC,
  parseSignalResponse,
  buildSignalUrl,
  fetchTrafficSignal,
  createSignalPoller,
  signalBadgeParts,
  signalBadgeTitle,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const realFetch = globalThis.fetch;

/* ── 공통 표본 데이터 ───────────────────────────────────────────── */
const TEST_KEY = 'TEST_SIGNAL_KEY_should_never_leak_0123456789abcdef';
const ENV = { DATA_GO_KR_BIS_KEY: TEST_KEY, ALLOWED_ORIGIN: 'https://songjunsuk.github.io' };
const ALLOWED_ORIGIN = 'https://songjunsuk.github.io';

// 양재역 교차로(20001): 37.4841, 127.0342 / 강남역 교차로(20002): 37.4979, 127.0276
const MAP_ROWS = [
  {
    stdgCd: '1100000000',
    lclgvNm: '서울특별시',
    crsrdId: '20001',
    crsrdNm: '양재역 교차로',
    mapCtptIntLat: '37.4841000000',
    mapCtptIntLot: '127.0342000000',
    laneWdth: '300',
    lmtSpdTypeNm: '',
    lmtSpd: '50',
    crsrdEngNm: 'yangjae',
    regId: 'C1',
    regDt: '20260101000000',
    totDt: '20260101000000',
  },
  {
    stdgCd: '1100000000',
    lclgvNm: '서울특별시',
    crsrdId: '20002',
    crsrdNm: '강남역 교차로',
    mapCtptIntLat: '37.4979000000',
    mapCtptIntLot: '127.0276000000',
  },
  // 좌표 없는 행 · (0,0) 행 → 버려져야 함
  { stdgCd: '1100000000', crsrdId: '99999', crsrdNm: '좌표없음', mapCtptIntLat: '', mapCtptIntLot: '' },
  { stdgCd: '1100000000', crsrdId: '88888', crsrdNm: '영점', mapCtptIntLat: '0', mapCtptIntLot: '0' },
];

const LIVE_ROWS = [
  {
    stdgCd: '1100000000',
    lclgvNm: '서울특별시',
    crsrdId: '20001',
    regId: 'C1',
    regDt: '20261231130000',
    totDt: '20261231130000',
    // 남쪽에서 진입(st): 직진 녹색 18초 · 좌회전 적색 24초 · 버스 녹색 12초 (단위 ms 실측 기준)
    stStsgSttsNm: 'protected-Movement-Allowed',
    stStsgRmndCs: '18000',
    stLtsgSttsNm: 'stop-And-Remain',
    stLtsgRmndCs: '24000',
    stBssgSttsNm: 'protected-Movement-Allowed',
    stBssgRmndCs: '12000',
    stPdsgSttsNm: 'stop-And-Remain',
    stPdsgRmndCs: '5000',
    // 서쪽에서 진입(wt): 직진 녹색 5초 · 좌회전 적색 11초
    wtStsgSttsNm: 'protected-Movement-Allowed',
    wtStsgRmndCs: '5000',
    wtLtsgSttsNm: 'stop-And-Remain',
    wtLtsgRmndCs: '11000',
    wtBssgSttsNm: '',
    wtBssgRmndCs: '',
    // 북쪽에서 진입(nt): 직진 적색 30초 (좌회전·버스 없음)
    ntStsgSttsNm: 'stop-And-Remain',
    ntStsgRmndCs: '30000',
    ntLtsgSttsNm: '',
    ntLtsgRmndCs: '',
    ntBssgSttsNm: '',
    ntBssgRmndCs: '',
  },
  {
    stdgCd: '1100000000',
    lclgvNm: '서울특별시',
    crsrdId: '20002',
    regId: 'C2',
    regDt: '20261231130000',
    totDt: '20261231130000',
    ntStsgSttsNm: 'protected-Movement-Allowed',
    ntStsgRmndCs: '9000',
    ntLtsgSttsNm: 'protected-clearance',
    ntLtsgRmndCs: '3000',
    ntBssgSttsNm: '',
    ntBssgRmndCs: '',
  },
];

function rtiBody(items, { resultCode = 'K0', resultMsg = 'NORMAL_SERVICE', totalCount } = {}) {
  const list = Array.isArray(items) ? items : [];
  return {
    header: { resultCode, resultMsg, service: 'test-rti' },
    body: {
      totalCount: totalCount ?? list.length,
      pageNo: 1,
      numOfRows: 1000,
      items: { item: items },
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const workerFetch = (url, init = {}, env = ENV) => worker.fetch(new Request(url, init), env);

function installUpstream({ map, live } = {}) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    calls.push(String(url));
    if (u.pathname.endsWith('/crsrd_map_info')) {
      return map ? map(u) : jsonResponse(rtiBody(MAP_ROWS, { totalCount: MAP_ROWS.length }));
    }
    if (u.pathname.endsWith('/tl_drct_info')) {
      return live ? live(u) : jsonResponse(rtiBody(LIVE_ROWS, { totalCount: LIVE_ROWS.length }));
    }
    return jsonResponse({ error: 'unexpected upstream' }, 404);
  };
  return calls;
}

const callCount = (calls, op) => calls.filter((u) => new URL(u).pathname.endsWith(`/${op}`)).length;

/* ── 1. 변환·정규화·방위 유틸 ───────────────────────────────────── */
{
  check(
    '1-1 8방위: 방위각 → 가장 가까운 방위(nt·ne·et·se·st·sw·wt·nw)',
    octantForBearing(0) === 'nt' &&
      octantForBearing(22) === 'nt' &&
      octantForBearing(23) === 'ne' &&
      octantForBearing(45) === 'ne' &&
      octantForBearing(90) === 'et' &&
      octantForBearing(135) === 'se' &&
      octantForBearing(180) === 'st' &&
      octantForBearing(225) === 'sw' &&
      octantForBearing(270) === 'wt' &&
      octantForBearing(315) === 'nw' &&
      octantForBearing(359) === 'nt' &&
      octantForBearing(-90) === 'wt' &&
      octantForBearing(361) === 'nt',
    [0, 22, 23, 45, 90, 135, 180, 225, 270, 315, 359, -90, 361].map((d) => `${d}:${octantForBearing(d)}`).join(' '),
  );
  check(
    '1-2 진행 방향(heading) → 진입 방향 8방위 (북진행=남쪽 진입 …)',
    entryDirectionFromHeading(0) === 'st' &&
      entryDirectionFromHeading(45) === 'sw' &&
      entryDirectionFromHeading(90) === 'wt' &&
      entryDirectionFromHeading(135) === 'nw' &&
      entryDirectionFromHeading(180) === 'nt' &&
      entryDirectionFromHeading(225) === 'ne' &&
      entryDirectionFromHeading(270) === 'et' &&
      entryDirectionFromHeading(315) === 'se',
    [0, 45, 90, 135, 180, 225, 270, 315].map((d) => `${d}:${entryDirectionFromHeading(d)}`).join(' '),
  );
  check(
    '1-3 방위각 계산: 거리·방위·차이·정규화',
    Math.abs(signalDistanceMeters(37.4835, 127.0342, 37.4841, 127.0342) - 66.7) < 2 &&
      Math.abs(bearingDegBetween(37.4835, 127.0342, 37.4841, 127.0342) - 0) < 1 &&
      Math.abs(bearingDegBetween(37.4841, 127.0342, 37.4835, 127.0342) - 180) < 1 &&
      Math.abs(bearingDegBetween(37.4841, 127.0342, 37.4841, 127.0352) - 90) < 2 &&
      angleDiffDeg(350, 10) === 20 &&
      angleDiffDeg(0, 180) === 180 &&
      normalizeDeg(-10) === 350 &&
      normalizeDeg(370) === 10,
    `d=${signalDistanceMeters(37.4835, 127.0342, 37.4841, 127.0342).toFixed(1)}`,
  );
  check(
    '1-4 잔여시간 변환(ms 기본): 18000→18초 · 800→1초 · 0→0초 · 빈값/음수/문자 → null',
    convertRemainingSec('18000') === 18 &&
      convertRemainingSec(800) === 1 &&
      convertRemainingSec('0') === 0 &&
      convertRemainingSec('') === null &&
      convertRemainingSec('   ') === null &&
      convertRemainingSec(null) === null &&
      convertRemainingSec(undefined) === null &&
      convertRemainingSec('abc') === null &&
      convertRemainingSec('-5') === null,
    [convertRemainingSec('18000'), convertRemainingSec('800'), convertRemainingSec('0'), convertRemainingSec('')].join(','),
  );
  check(
    '1-5 잔여시간 변환(센티초 cs): 2540→25초 · 383→4초 · 153→2초 · 30000(300초)→null',
    convertRemainingSec('2540', 'cs') === 25 &&
      convertRemainingSec('383', 'cs') === 4 &&
      convertRemainingSec('153', 'cs') === 2 &&
      convertRemainingSec('30000', 'cs') === null &&
      convertRemainingSec('25000', 'cs') === 250,
    [convertRemainingSec('2540', 'cs'), convertRemainingSec('383', 'cs'), convertRemainingSec('30000', 'cs')].join(','),
  );
  check(
    '1-6 잔여시간 변환(초 s): 18→18초 · 251→null · 무신호 센티널 255000→null(전 단위)',
    convertRemainingSec('18', 's') === 18 &&
      convertRemainingSec('251', 's') === null &&
      convertRemainingSec('255000', 'ms') === null &&
      convertRemainingSec('255000', 'cs') === null &&
      convertRemainingSec('255000', 's') === null &&
      convertRemainingSec('250000', 'ms') === 250 &&
      SIGNAL_MAX_REMAINING_SEC === 250,
    [convertRemainingSec('255000', 'ms'), convertRemainingSec('250000', 'ms')].join(','),
  );
  check(
    '1-7 적/녹/황 상태 정규화 (SAE J2735 점등상태명)',
    normalizeSignalState('protected-Movement-Allowed') === 'green' &&
      normalizeSignalState('permissive-Movement-Allowed') === 'green' &&
      normalizeSignalState('stop-And-Remain') === 'red' &&
      normalizeSignalState('STOP-AND-REMAIN') === 'red' &&
      normalizeSignalState('protected-clearance') === 'yellow' &&
      normalizeSignalState('permissive-clearance') === 'yellow' &&
      normalizeSignalState('stop-Then-Proceed') === 'yellow' &&
      normalizeSignalState('dark') === 'unknown' &&
      normalizeSignalState('') === 'unknown' &&
      normalizeSignalState(null) === 'unknown',
    [
      'protected-Movement-Allowed',
      'stop-And-Remain',
      'protected-clearance',
      'dark',
    ]
      .map((s) => normalizeSignalState(s))
      .join(','),
  );
  check(
    '1-8 잔여시간 단위 설정: 기본 ms · SIGNAL_TIME_UNIT cs/centisec/s/sec 로 변경',
    resolveSignalTimeUnit({}) === 'ms' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 'cs' }) === 'cs' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 'centisec' }) === 'cs' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 's' }) === 's' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 'sec' }) === 's' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 'ms' }) === 'ms' &&
      resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: 'garbage' }) === 'ms',
    ['', 'cs', 's'].map((u) => resolveSignalTimeUnit({ SIGNAL_TIME_UNIT: u })).join(','),
  );
  check(
    '1-9 상수: 폴링 3초 · 타임아웃 5초 · 교차로 캐시 24시간 · 잔여시간 캐시 2.5초 · 일일 상한 3000 · 기본 반경 150m',
    SIGNAL_POLL_INTERVAL_MS === 3000 &&
      SIGNAL_TIMEOUT_MS === 5000 &&
      SIGNAL_MAP_TTL_MS === 24 * 60 * 60 * 1000 &&
      SIGNAL_LIVE_TTL_MS === 2500 &&
      SIGNAL_DAILY_UPSTREAM_LIMIT === 3000 &&
      SIGNAL_NEAREST_MAX_M === 150 &&
      SIGNAL_AHEAD_CONE_DEG === 60 &&
      SIGNAL_POLL_INTERVAL_MS < SIGNAL_LIVE_TTL_MS + 1000,
    `${SIGNAL_POLL_INTERVAL_MS}/${SIGNAL_TIMEOUT_MS}/${SIGNAL_MAP_TTL_MS}/${SIGNAL_LIVE_TTL_MS}/${SIGNAL_DAILY_UPSTREAM_LIMIT}`,
  );
}

/* ── 2. Worker /api/signals 정상 흐름·캐시·CORS ─────────────────── */
{
  clearSignalCaches();
  const calls = installUpstream();

  const res = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {
    headers: { Origin: ALLOWED_ORIGIN },
  });
  const text = await res.text();
  const body = JSON.parse(text);

  const mapUrl = new URL(calls.find((u) => u.includes(SIGNAL_MAP_OP)));
  const liveUrl = new URL(calls.find((u) => u.includes(SIGNAL_LIVE_OP)));

  check(
    '2-1 교차로 맵 호출: B551982/rti/crsrd_map_info · serviceKey·type=json·pageNo=1·numOfRows=1000',
    SIGNAL_API_BASE === 'https://apis.data.go.kr/B551982/rti' &&
      calls.length === 2 &&
      mapUrl.origin === 'https://apis.data.go.kr' &&
      mapUrl.pathname === '/B551982/rti/crsrd_map_info' &&
      mapUrl.searchParams.get('serviceKey') === TEST_KEY &&
      mapUrl.searchParams.get('type') === 'json' &&
      mapUrl.searchParams.get('pageNo') === '1' &&
      mapUrl.searchParams.get('numOfRows') === '1000',
    mapUrl.pathname + '?' + mapUrl.searchParams.toString().replace(TEST_KEY, '***'),
  );
  check(
    '2-2 잔여시간 호출: tl_drct_info · stdgCd=1100000000 · numOfRows=1000 (15157604 공식 오퍼레이션)',
    liveUrl.origin === 'https://apis.data.go.kr' &&
      liveUrl.pathname === '/B551982/rti/tl_drct_info' &&
      liveUrl.searchParams.get('serviceKey') === TEST_KEY &&
      liveUrl.searchParams.get('stdgCd') === '1100000000' &&
      liveUrl.searchParams.get('type') === 'json' &&
      liveUrl.searchParams.get('numOfRows') === '1000' &&
      liveUrl.searchParams.get('pageNo') === '1',
    liveUrl.pathname + ' ' + liveUrl.searchParams.get('stdgCd'),
  );
  check(
    '2-3 응답 정제: 양재역(20001) · 남쪽 진입(st) · 직진 녹색 18초 / 좌회전 적색 24초 / 버스 녹색 12초',
    res.status === 200 &&
      body.ok === true &&
      body.source === SIGNAL_SOURCE &&
      body.source === 'KLID_RTI' &&
      body.intersection.crsrdId === '20001' &&
      body.intersection.name === '양재역 교차로' &&
      body.intersection.stdgCd === '1100000000' &&
      body.intersection.lclgvNm === '서울특별시' &&
      Math.abs(body.intersection.distanceM - 67) <= 1 &&
      body.direction.code === 'st' &&
      body.direction.label === '남쪽 진입' &&
      body.direction.headingDeg === 0 &&
      body.signals.straight.state === 'green' &&
      body.signals.straight.remainingSec === 18 &&
      body.signals.straight.rawState === 'protected-Movement-Allowed' &&
      body.signals.left.state === 'red' &&
      body.signals.left.remainingSec === 24 &&
      body.signals.bus.state === 'green' &&
      body.signals.bus.remainingSec === 12 &&
      body.cached === false,
    JSON.stringify(body.signals),
  );
  check(
    '2-4 disclaimer 문구 포함 · 응답 본문에 API 키 미노출 · CORS 허용 출처 · JSON content-type',
    body.disclaimer === SIGNAL_DISCLAIMER &&
      body.disclaimer === '참고용 — 실제 신호등을 반드시 확인하세요' &&
      !text.includes(TEST_KEY) &&
      !text.includes(encodeURIComponent(TEST_KEY)) &&
      res.headers.get('Access-Control-Allow-Origin') === ALLOWED_ORIGIN &&
      /application\/json/.test(String(res.headers.get('Content-Type'))) &&
      typeof body.fetchedAt === 'string' &&
      body.fetchedAt.length > 0,
    body.disclaimer,
  );

  // 캐시: 2.5초 이내 재요청 → 업스트림 추가 호출 없음
  const res2 = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const body2 = await res2.json();
  check(
    '2-5 캐시 적중: 2.5초 이내 재요청 → 업스트림 0회 추가(cached:true) · 같은 값',
    calls.length === 2 && body2.ok === true && body2.cached === true && body2.signals.straight.remainingSec === 18,
    `calls=${calls.length} cached=${body2.cached}`,
  );

  // 잔여시간 캐시만 만료 → 맵은 캐시 유지, tl_drct_info 만 다시 호출
  const liveEntry = peekSignalCaches().live.get('1100000000');
  if (liveEntry) liveEntry.expiresAt = Date.now() - 1;
  const res3 = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const body3 = await res3.json();
  check(
    '2-6 잔여시간 캐시 만료 시에만 tl_drct_info 재호출 · 교차로 맵(24h)은 재호출 안 함',
    res3.status === 200 &&
      body3.ok === true &&
      body3.cached === false &&
      callCount(calls, SIGNAL_MAP_OP) === 1 &&
      callCount(calls, SIGNAL_LIVE_OP) === 2,
    `map=${callCount(calls, SIGNAL_MAP_OP)} live=${callCount(calls, SIGNAL_LIVE_OP)}`,
  );

  // 교차로 맵 캐시 만료 → 맵 다시 호출
  const peek = peekSignalCaches();
  if (peek.map) peek.map.expiresAt = Date.now() - 1;
  const liveEntry2 = peekSignalCaches().live.get('1100000000');
  if (liveEntry2) liveEntry2.expiresAt = Date.now() - 1;
  const res4 = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const body4 = await res4.json();
  check(
    '2-7 교차로 맵 캐시(24h) 만료 → crsrd_map_info 다시 호출 · 캐시 만료 시각이 24시간 뒤',
    res4.status === 200 &&
      body4.ok === true &&
      callCount(calls, SIGNAL_MAP_OP) === 2 &&
      peekSignalCaches().map.expiresAt - Date.now() > SIGNAL_MAP_TTL_MS - 5000,
    `map=${callCount(calls, SIGNAL_MAP_OP)} ttl=${peekSignalCaches().map.expiresAt - Date.now()}`,
  );

  // 진행 방향 동쪽(90) · 교차로 서쪽에서 접근 → 서쪽 진입(wt)
  const resWt = await workerFetch('https://relay.example/api/signals?lat=37.4841&lon=127.0335&heading=90');
  const bodyWt = await resWt.json();
  check(
    '2-8 heading=90(동쪽 진행) → 서쪽 진입(wt) · 직진 녹색 5초 · 좌회전 적색 11초 · 버스 없음',
    bodyWt.ok === true &&
      bodyWt.direction.code === 'wt' &&
      bodyWt.direction.label === '서쪽 진입' &&
      bodyWt.signals.straight.state === 'green' &&
      bodyWt.signals.straight.remainingSec === 5 &&
      bodyWt.signals.left.state === 'red' &&
      bodyWt.signals.left.remainingSec === 11 &&
      bodyWt.signals.bus === undefined,
    JSON.stringify(bodyWt.direction) + ' ' + JSON.stringify(bodyWt.signals),
  );

  // 남쪽 진행(180) · 교차로 북쪽에서 접근 → 북쪽 진입(nt) · 직진 적색 30초 하나만
  const resNt = await workerFetch('https://relay.example/api/signals?lat=37.4848&lon=127.0342&heading=180');
  const bodyNt = await resNt.json();
  check(
    '2-9 heading=180(남쪽 진행) → 북쪽 진입(nt) · 직진 적색 30초만 유효(빈 좌회전·버스는 생략)',
    bodyNt.ok === true &&
      bodyNt.direction.code === 'nt' &&
      bodyNt.signals.straight.state === 'red' &&
      bodyNt.signals.straight.remainingSec === 30 &&
      bodyNt.signals.left === undefined &&
      bodyNt.signals.bus === undefined,
    JSON.stringify(bodyNt.signals),
  );

  // heading 없이 위치만 → 교차로에서 본 내 위치(남쪽)로 진입 방향 판정
  const resGeom = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342');
  const bodyGeom = await resGeom.json();
  check(
    '2-10 heading 없이 좌표만 → 교차로 기준 기하 방위로 진입 방향(st) 판정 · headingDeg≈0',
    bodyGeom.ok === true &&
      bodyGeom.direction.code === 'st' &&
      (bodyGeom.direction.headingDeg === 0 || Math.abs(bodyGeom.direction.headingDeg - 360) < 0.5),
    JSON.stringify(bodyGeom.direction),
  );

  // 반경 밖 → no_intersection (200)
  const resFar = await workerFetch('https://relay.example/api/signals?lat=37.5200&lon=127.0600&heading=0');
  const bodyFar = await resFar.json();
  check(
    '2-11 반경 150m 밖 → 200 { ok:false, status:"no_intersection" } (배지 숨김용)',
    resFar.status === 200 && bodyFar.ok === false && bodyFar.status === 'no_intersection',
    JSON.stringify(bodyFar),
  );

  // 교차로 뒤쪽(방금 지나침) → heading 앞쪽 원뿔 밖이라 제외
  const resBehind = await workerFetch('https://relay.example/api/signals?lat=37.4847&lon=127.0342&heading=0');
  const bodyBehind = await resBehind.json();
  check(
    '2-12 진행 방향 뒤쪽(±60° 밖) 교차로는 건너뜀 → no_intersection',
    resBehind.status === 200 && bodyBehind.ok === false && bodyBehind.status === 'no_intersection',
    JSON.stringify(bodyBehind),
  );

  // itstId 직접 조회 + heading
  const resId = await workerFetch('https://relay.example/api/signals?itstId=20001&heading=0');
  const bodyId = await resId.json();
  check(
    '2-13 itstId 직접 조회(itstId=20001&heading=0) → 양재역 · 남쪽 진입 · distanceM null',
    resId.status === 200 &&
      bodyId.ok === true &&
      bodyId.intersection.crsrdId === '20001' &&
      bodyId.intersection.distanceM === null &&
      bodyId.direction.code === 'st' &&
      bodyId.signals.straight.remainingSec === 18,
    JSON.stringify(bodyId.intersection),
  );
  const resId2 = await workerFetch('https://relay.example/api/signals?crsrdId=20002&heading=180');
  const bodyId2 = await resId2.json();
  check(
    '2-14 crsrdId 별칭 조회(20002) · heading=180 → 북쪽 진입(nt) · 직진 녹색 9초 · 좌회전 황색 3초',
    resId2.status === 200 &&
      bodyId2.ok === true &&
      bodyId2.intersection.crsrdId === '20002' &&
      bodyId2.direction.code === 'nt' &&
      bodyId2.signals.straight.state === 'green' &&
      bodyId2.signals.straight.remainingSec === 9 &&
      bodyId2.signals.left.state === 'yellow' &&
      bodyId2.signals.left.remainingSec === 3,
    JSON.stringify(bodyId2.signals),
  );
  const resDir = await workerFetch('https://relay.example/api/signals?itstId=20001&dir=wt');
  const bodyDir = await resDir.json();
  check(
    '2-15 dir 명시 조회(itstId=20001&dir=wt) → 서쪽 진입',
    resDir.status === 200 && bodyDir.ok === true && bodyDir.direction.code === 'wt' && bodyDir.signals.straight.remainingSec === 5,
    JSON.stringify(bodyDir.direction),
  );

  // 없는 교차로 ID → 404
  const resUnknown = await workerFetch('https://relay.example/api/signals?itstId=77777&heading=0');
  const bodyUnknown = await resUnknown.json();
  check(
    '2-16 없는 itstId → 404 intersection_not_found',
    resUnknown.status === 404 && bodyUnknown.ok === false && bodyUnknown.status === 'intersection_not_found',
    `${resUnknown.status} ${bodyUnknown.status}`,
  );

  // 잘못된 파라미터 → 400
  const bads = await Promise.all([
    workerFetch('https://relay.example/api/signals?lat=37.4835'),
    workerFetch('https://relay.example/api/signals?lat=abc&lon=127.0342'),
    workerFetch('https://relay.example/api/signals?lat=91&lon=127.0342'),
    workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=abc'),
    workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=400'),
    workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&dir=xx'),
    workerFetch('https://relay.example/api/signals?itstId=bad%20id!'),
  ]);
  const badBodies = await Promise.all(bads.map((r) => r.json()));
  check(
    '2-17 잘못된/빠진 파라미터 7종 → 모두 400 invalid_params',
    bads.every((r) => r.status === 400) && badBodies.every((b) => b.ok === false && b.status === 'invalid_params'),
    bads.map((r) => r.status).join(','),
  );

  // direction_required: itstId 있고 heading·dir·좌표 없음
  const resNoDir = await workerFetch('https://relay.example/api/signals?itstId=20001');
  const bodyNoDir = await resNoDir.json();
  check(
    '2-18 itstId만 있고 heading·dir·좌표 없음 → 400 direction_required',
    resNoDir.status === 400 && bodyNoDir.ok === false && bodyNoDir.status === 'direction_required',
    `${resNoDir.status} ${bodyNoDir.status}`,
  );

  // 키 미설정 → 503
  clearSignalCaches();
  let fetched = 0;
  globalThis.fetch = async () => {
    fetched += 1;
    return jsonResponse(rtiBody(MAP_ROWS));
  };
  const resNoKey = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {}, {});
  const bodyNoKey = await resNoKey.json();
  check(
    '2-19 Worker에 키 미설정 → 503 not_configured (업스트림 호출 안 함)',
    resNoKey.status === 503 && bodyNoKey.ok === false && bodyNoKey.status === 'not_configured' && fetched === 0,
    `${resNoKey.status} ${bodyNoKey.status} fetched=${fetched}`,
  );

  // 키 우선순위: DATA_GO_KR_SIGNAL_KEY → DATA_GO_KR_BIS_KEY · 퍼센트 인코딩 키는 한 번 풀어서 전달
  clearSignalCaches();
  const sigCalls = installUpstream();
  const envBoth = { DATA_GO_KR_SIGNAL_KEY: 'SIGNAL_ONLY_KEY', DATA_GO_KR_BIS_KEY: 'BIS_ONLY_KEY', ALLOWED_ORIGIN: ALLOWED_ORIGIN };
  const resSigKey = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {}, envBoth);
  const bodySigKey = await resSigKey.json();
  check(
    '2-20 DATA_GO_KR_SIGNAL_KEY 가 있으면 우선 사용 · 없으면 DATA_GO_KR_BIS_KEY 폴백',
    resSigKey.status === 200 &&
      bodySigKey.ok === true &&
      new URL(sigCalls[0]).searchParams.get('serviceKey') === 'SIGNAL_ONLY_KEY' &&
      new URL(sigCalls[1]).searchParams.get('serviceKey') === 'SIGNAL_ONLY_KEY',
    new URL(sigCalls[0]).searchParams.get('serviceKey') === 'SIGNAL_ONLY_KEY' ? 'signal-key' : 'other',
  );
  clearSignalCaches();
  const encCalls = installUpstream();
  const envEnc = { DATA_GO_KR_BIS_KEY: 'abc%2Bdef%3D', ALLOWED_ORIGIN: ALLOWED_ORIGIN };
  await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {}, envEnc);
  check(
    '2-21 퍼센트 인코딩된 키(%2B%3D)도 디코딩 후 URLSearchParams 로 한 번만 인코딩',
    new URL(encCalls[0]).searchParams.get('serviceKey') === 'abc+def=',
    new URL(encCalls[0]).searchParams.get('serviceKey') === 'abc+def=' ? 'decoded-ok' : 'bad',
  );

  // /api/health signalsConfigured
  const hBoth = await (await workerFetch('https://relay.example/api/health', {}, { DATA_GO_KR_SIGNAL_KEY: 'S' })).json();
  const hNone = await (await workerFetch('https://relay.example/api/health', {}, {})).json();
  check(
    '2-22 /api/health: signalsConfigured — 신호 키 또는 BIS 키 있으면 true, 둘 다 없으면 false',
    hBoth.ok === true && hBoth.signalsConfigured === true && hBoth.configured === false && hNone.signalsConfigured === false && hNone.configured === false && SERVICE_NAME === 'manibus-bis-relay',
    `${JSON.stringify(hBoth)} ${JSON.stringify(hNone)}`,
  );

  // CORS 프리플라이트·405 는 기존 경로 그대로
  const pre = await workerFetch('https://relay.example/api/signals', { method: 'OPTIONS', headers: { Origin: ALLOWED_ORIGIN } });
  const post = await workerFetch('https://relay.example/api/signals', { method: 'POST' });
  check(
    '2-23 /api/signals OPTIONS 204 + 허용 출처 CORS · POST 405',
    pre.status === 204 && pre.headers.get('Access-Control-Allow-Origin') === ALLOWED_ORIGIN && post.status === 405,
    `${pre.status}/${post.status}`,
  );
}

/* ── 3. 방어적 파싱·오류·타임아웃·스테일 캐시·일일 예산 ─────────── */
{
  // 3-1 parseRtiEnvelope 변형
  const direct = parseRtiEnvelope(rtiBody([{ crsrdId: '1' }]));
  const wrapped = parseRtiEnvelope({ response: rtiBody([{ crsrdId: '2' }]) });
  const single = parseRtiEnvelope(rtiBody({ crsrdId: '3' }));
  const emptyItems = parseRtiEnvelope({ header: { resultCode: 'K0', resultMsg: 'NORMAL_SERVICE' }, body: { totalCount: '0', items: '' } });
  check(
    '3-1 RTI 봉투 파싱: header/body · response 래퍼 · 단건 객체 · items "" 모두 처리',
    direct.ok === true && direct.items.length === 1 && direct.items[0].crsrdId === '1' &&
      wrapped.ok === true && wrapped.items.length === 1 && wrapped.items[0].crsrdId === '2' &&
      single.ok === true && single.items.length === 1 && single.items[0].crsrdId === '3' &&
      emptyItems.ok === true && emptyItems.items.length === 0 && emptyItems.totalCount === 0,
    `${direct.ok}/${wrapped.ok}/${single.items?.length}/${emptyItems.items?.length}`,
  );
  const nodata = parseRtiEnvelope(rtiBody([], { resultCode: 'K3', resultMsg: 'NODATA_ERROR', totalCount: 0 }));
  const authK30 = parseRtiEnvelope({ header: { resultCode: 'K30', resultMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' }, body: {} });
  const errK01 = parseRtiEnvelope({ header: { resultCode: 'K01', resultMsg: 'APPLICATION_ERROR' }, body: {} });
  const openApiErr = parseRtiEnvelope({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } });
  const notObj = parseRtiEnvelope('oops');
  const noNodes = parseRtiEnvelope({ foo: 1 });
  check(
    '3-2 K3=NODATA(빈 목록 성공) · K30·OpenAPI_ServiceResponse=인증 오류 · K01=업스트림 오류 · 비객체/노드 없음=invalid_response',
    nodata.ok === true && nodata.items.length === 0 &&
      authK30.ok === false && authK30.status === 'upstream_auth_error' &&
      openApiErr.ok === false && openApiErr.status === 'upstream_auth_error' && /SERVICE_KEY_IS_NOT_REGISTERED/.test(openApiErr.message) &&
      errK01.ok === false && errK01.status === 'upstream_error' &&
      notObj.ok === false && notObj.status === 'invalid_response' &&
      noNodes.ok === false && noNodes.status === 'invalid_response' &&
      resultCodeStatus('K0') === 'ok' && resultCodeStatus('K3') === 'nodata' && resultCodeStatus('K31') === 'auth' && resultCodeStatus('K99') === 'error',
    `${nodata.ok} ${authK30.status} ${errK01.status} ${notObj.status}`,
  );

  // 3-3 교차로 레코드 파싱: 잘못된 행 제외 · 대소문자 무시
  const parsedMap = parseIntersectionRecords([
    ...MAP_ROWS,
    { CRSRDID: '20003', CRSRDNM: '대문자 필드', MAPCTPTINTLAT: '37.5', MAPCTPTINTLOT: '127.0', STDGCD: '1100000000', LCLGVNM: '서울특별시' },
    { crsrdId: '20004', mapCtptIntLat: '95', mapCtptIntLot: '127' },
  ]);
  check(
    '3-3 교차로 레코드: 좌표 없는 행·(0,0)·범위 밖 제외 · 필드명 대소문자 무시',
    parsedMap.length === 3 &&
      parsedMap.some((it) => it.crsrdId === '20001' && Math.abs(it.lat - 37.4841) < 1e-6) &&
      parsedMap.some((it) => it.crsrdId === '20003' && it.name === '대문자 필드') &&
      !parsedMap.some((it) => it.crsrdId === '99999' || it.crsrdId === '88888' || it.crsrdId === '20004'),
    parsedMap.map((it) => it.crsrdId).join(','),
  );

  // 3-4 최근접 교차로 선택 단위 테스트
  const items = parsedMap;
  const near = findNearestIntersection(items, 37.4835, 127.0342, 0);
  const behind = findNearestIntersection(items, 37.4847, 127.0342, 0);
  const far = findNearestIntersection(items, 37.52, 127.06, 0);
  check(
    '3-4 findNearestIntersection: 앞쪽 67m 교차로 선택 · 뒤쪽 제외 · 반경 밖 null',
    near && near.intersection.crsrdId === '20001' && Math.abs(near.distanceM - 66.7) < 2 &&
      behind === null && far === null,
    `${near?.intersection.crsrdId} ${behind} ${far}`,
  );

  // 3-5 extractSignalsForDirection: 빈 상태+빈 시간은 생략 · 센티널은 null
  const extracted = extractSignalsForDirection(
    { stStsgSttsNm: 'stop-And-Remain', stStsgRmndCs: '255000', stLtsgSttsNm: '', stLtsgRmndCs: '255000', stBssgSttsNm: '', stBssgRmndCs: '' },
    'st',
    'ms',
  );
  check(
    '3-5 무신호 센티널 255000 → remainingSec null · 상태도 없으면 항목 생략',
    extracted.straight.state === 'red' && extracted.straight.remainingSec === null &&
      extracted.left === undefined &&
      extracted.bus === undefined,
    JSON.stringify(extracted),
  );

  // 3-6 selectSignalRow: 여러 행이면 최신 regDt 선택 · 없으면 null
  const rows = [
    { crsrdId: '20001', regDt: '20261231120000', stStsgSttsNm: 'stop-And-Remain', stStsgRmndCs: '1000' },
    { crsrdId: '20001', regDt: '20261231130000', stStsgSttsNm: 'protected-Movement-Allowed', stStsgRmndCs: '9000' },
    { crsrdId: '20002', regDt: '20261231130000' },
  ];
  const picked = selectSignalRow(rows, '20001');
  check(
    '3-6 selectSignalRow: 같은 교차로 여러 행이면 최신 regDt 행 · 없으면 null',
    picked && picked.regDt === '20261231130000' && picked.stStsgRmndCs === '9000' && selectSignalRow(rows, '99999') === null,
    JSON.stringify(picked && picked.regDt),
  );

  // 3-7 업스트림 인증 오류 → 502 upstream_auth_error · 응답에 키 없음
  clearSignalCaches();
  globalThis.fetch = async () => jsonResponse(rtiBody(null, { resultCode: 'K30', resultMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', totalCount: 0 }));
  const rAuth = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const tAuth = await rAuth.text();
  check(
    '3-7 업스트림 인증 오류(K30) → 502 upstream_auth_error · 키 미노출',
    rAuth.status === 502 && JSON.parse(tAuth).ok === false && JSON.parse(tAuth).status === 'upstream_auth_error' && !tAuth.includes(TEST_KEY),
    `${rAuth.status} ${tAuth.slice(0, 100)}`,
  );

  // 3-8 업스트림 타임아웃 → 502 upstream_timeout
  clearSignalCaches();
  globalThis.fetch = (url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  const rTimeout = await workerFetch(
    'https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0',
    {},
    { DATA_GO_KR_BIS_KEY: TEST_KEY, SIGNAL_UPSTREAM_TIMEOUT_MS: '30' },
  );
  const bTimeout = await rTimeout.json();
  check(
    '3-8 업스트림 타임아웃(30ms 재정의) → 502 upstream_timeout',
    rTimeout.status === 502 && bTimeout.ok === false && bTimeout.status === 'upstream_timeout',
    `${rTimeout.status} ${bTimeout.status}`,
  );

  // 3-9 HTML(비JSON) 응답 → 502 invalid_response
  clearSignalCaches();
  globalThis.fetch = async () => new Response('<!doctype html><html><body>Maintenance</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
  const rHtml = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const bHtml = await rHtml.json();
  check(
    '3-9 업스트림이 HTML 오류 페이지(200) → 502 invalid_response',
    rHtml.status === 502 && bHtml.ok === false && bHtml.status === 'invalid_response',
    `${rHtml.status} ${bHtml.status}`,
  );

  // 3-10 스테일 교차로 맵 폴백: 만료된 맵이 있으면 맵 실패 시에도 이전 맵으로 응답
  clearSignalCaches();
  installUpstream();
  const firstOk = await (await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0')).json();
  const peekStale = peekSignalCaches();
  if (peekStale.map) peekStale.map.expiresAt = Date.now() - 1;
  const liveStale = peekSignalCaches().live.get('1100000000');
  if (liveStale) liveStale.expiresAt = Date.now() - 1;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/crsrd_map_info')) return jsonResponse({ error: 'down' }, 503);
    return jsonResponse(rtiBody(LIVE_ROWS, { totalCount: LIVE_ROWS.length }));
  };
  const resStale = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const bodyStale = await resStale.json();
  check(
    '3-10 교차로 맵 갱신 실패 시 만료된 이전 맵(스테일)으로 계속 응답',
    firstOk.ok === true && resStale.status === 200 && bodyStale.ok === true && bodyStale.intersection.crsrdId === '20001' && bodyStale.signals.straight.remainingSec === 18,
    `${resStale.status} ${bodyStale.status ?? bodyStale.ok}`,
  );

  // 3-11 스테일 없이 맵 실패 → 502
  clearSignalCaches();
  globalThis.fetch = async () => jsonResponse({ error: 'down' }, 503);
  const resMapDown = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const bodyMapDown = await resMapDown.json();
  check(
    '3-11 캐시 없이 교차로 맵 실패 → 502 upstream_error',
    resMapDown.status === 502 && bodyMapDown.ok === false && bodyMapDown.status === 'upstream_error',
    `${resMapDown.status} ${bodyMapDown.status}`,
  );

  // 3-12 일일 업스트림 예산 보호 → 429 rate_limited
  clearSignalCaches();
  const budgetCalls = installUpstream();
  clearSignalCaches();
  const envBudget = { ...ENV, SIGNAL_DAILY_UPSTREAM_LIMIT: '2' };
  const resB1 = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {}, envBudget);
  const bodyB1 = await resB1.json();
  const usedAfter = peekSignalCaches().budget.used;
  const liveBudgetEntry = peekSignalCaches().live.get('1100000000');
  if (liveBudgetEntry) liveBudgetEntry.expiresAt = Date.now() - 1;
  const resB2 = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0', {}, envBudget);
  const bodyB2 = await resB2.json();
  check(
    '3-12 일일 업스트림 예산(2회 재정의): 1회 맵+1회 잔여시간으로 소진 → 다음 호출 429 rate_limited (업스트림 추가 호출 없음)',
    resB1.status === 200 &&
      bodyB1.ok === true &&
      usedAfter === 2 &&
      budgetCalls.length === 2 &&
      resB2.status === 429 &&
      bodyB2.ok === false &&
      bodyB2.status === 'rate_limited' &&
      budgetCalls.length === 2,
    `used=${usedAfter} calls=${budgetCalls.length} second=${resB2.status}/${bodyB2.status}`,
  );

  // 3-13 실시간 행에 그 교차로가 없음 → 200 no_signal_data
  clearSignalCaches();
  installUpstream({ live: () => jsonResponse(rtiBody([LIVE_ROWS[1]], { totalCount: 1 })) });
  const resNoRow = await workerFetch('https://relay.example/api/signals?lat=37.4835&lon=127.0342&heading=0');
  const bodyNoRow = await resNoRow.json();
  check(
    '3-13 그 교차로의 실시간 행이 없음 → 200 { ok:false, status:"no_signal_data" }',
    resNoRow.status === 200 && bodyNoRow.ok === false && bodyNoRow.status === 'no_signal_data',
    JSON.stringify(bodyNoRow),
  );

  // 3-14 그 방향에 직진·좌회전·버스가 전부 비어 있음 → 200 no_signal_data
  clearSignalCaches();
  installUpstream();
  const resBlankDir = await workerFetch('https://relay.example/api/signals?itstId=20001&dir=sw');
  const bodyBlankDir = await resBlankDir.json();
  check(
    '3-14 해당 방향(sw)에 직진·좌회전·버스 값이 모두 비어 있음 → 200 no_signal_data · direction 포함',
    resBlankDir.status === 200 &&
      bodyBlankDir.ok === false &&
      bodyBlankDir.status === 'no_signal_data' &&
      bodyBlankDir.direction &&
      bodyBlankDir.direction.code === 'sw',
    JSON.stringify(bodyBlankDir),
  );

  // 3-15 SIGNAL_TIME_UNIT=cs / s 환경변수 변환
  clearSignalCaches();
  installUpstream();
  const resCs = await workerFetch(
    'https://relay.example/api/signals?itstId=20001&heading=0',
    {},
    { ...ENV, SIGNAL_TIME_UNIT: 'cs' },
  );
  const bodyCs = await resCs.json();
  const resS = await workerFetch(
    'https://relay.example/api/signals?itstId=20001&heading=0',
    {},
    { ...ENV, SIGNAL_TIME_UNIT: 's' },
  );
  const bodyS = await resS.json();
  check(
    '3-15 SIGNAL_TIME_UNIT: cs(18000→180초·24000→240초·12000은 >250? 120초) · s(18000→null, 250초 초과) — 방어적 상한',
    bodyCs.ok === true &&
      bodyCs.signals.straight.remainingSec === 180 &&
      bodyCs.signals.left.remainingSec === 240 &&
      bodyCs.signals.bus.remainingSec === 120 &&
      bodyS.ok === true &&
      bodyS.signals.straight.remainingSec === null &&
      bodyS.signals.left.remainingSec === null &&
      bodyS.signals.bus.remainingSec === null,
    `cs=${JSON.stringify(bodyCs.signals && bodyCs.signals.straight)} s=${JSON.stringify(bodyS.signals && bodyS.signals.straight)}`,
  );

  // 3-16 교차로 목록 여러 페이지(totalCount 1500 → 2페이지)
  clearSignalCaches();
  const pageCalls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    pageCalls.push(String(url));
    if (u.pathname.endsWith('/crsrd_map_info')) {
      if (u.searchParams.get('pageNo') === '1') {
        return jsonResponse(rtiBody([MAP_ROWS[0]], { totalCount: 1500 }));
      }
      if (u.searchParams.get('pageNo') === '2') {
        return jsonResponse(rtiBody([MAP_ROWS[1]], { totalCount: 1500 }));
      }
      return jsonResponse(rtiBody([], { totalCount: 1500 }));
    }
    return jsonResponse(rtiBody(LIVE_ROWS, { totalCount: LIVE_ROWS.length }));
  };
  const resPage = await workerFetch('https://relay.example/api/signals?itstId=20002&heading=180');
  const bodyPage = await resPage.json();
  check(
    '3-16 교차로 맵 페이지네이션: totalCount 1500 → pageNo 2까지 호출해 2번째 교차로(20002) 조회 가능',
    resPage.status === 200 &&
      bodyPage.ok === true &&
      bodyPage.intersection.crsrdId === '20002' &&
      pageCalls.filter((u) => u.includes('crsrd_map_info') && new URL(u).searchParams.get('pageNo') === '2').length === 1,
    `mapCalls=${pageCalls.filter((u) => u.includes('crsrd_map_info')).length}`,
  );
}

/* ── 4. 클라이언트: 파싱 · 요청 · 폴러 · 배지 ───────────────────── */
{
  const SAMPLE_SNAP = {
    ok: true,
    source: 'KLID_RTI',
    fetchedAt: '2026-12-31T04:00:00.000Z',
    intersection: { crsrdId: '20001', name: '양재역 교차로', lat: 37.4841, lon: 127.0342, stdgCd: '1100000000', lclgvNm: '서울특별시', distanceM: 67 },
    direction: { code: 'st', label: '남쪽 진입', headingDeg: 0 },
    signals: {
      straight: { state: 'green', rawState: 'protected-Movement-Allowed', remainingSec: 18 },
      left: { state: 'red', rawState: 'stop-And-Remain', remainingSec: 24 },
      bus: { state: 'green', rawState: 'protected-Movement-Allowed', remainingSec: 12 },
    },
    disclaimer: SIGNAL_DISCLAIMER,
  };

  // 4-1 buildSignalUrl
  const u1 = buildSignalUrl('https://relay.example/', 37.5, 127.0, 90);
  const u2 = buildSignalUrl('https://relay.example', 37.5, 127.0, -30);
  const u3 = buildSignalUrl('https://relay.example', 37.5, 127.0, null);
  check(
    '4-1 buildSignalUrl: 중계 서버 URL + lat·lon·heading(음수는 0~360 정규화)·heading 없으면 생략 · 잘못된 입력 null',
    u1 === 'https://relay.example/api/signals?lat=37.500000&lon=127.000000&heading=90.0' &&
      u2 === 'https://relay.example/api/signals?lat=37.500000&lon=127.000000&heading=330.0' &&
      u3 === 'https://relay.example/api/signals?lat=37.500000&lon=127.000000' &&
      buildSignalUrl('', 37.5, 127.0) === null &&
      buildSignalUrl('ftp://relay.example', 37.5, 127.0) === null &&
      buildSignalUrl('https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/bis-location', 37.5, 127.0) === null &&
      buildSignalUrl('https://relay.example', NaN, 127.0) === null,
    String(u1),
  );

  // 4-2 parseSignalResponse
  const snap = parseSignalResponse(SAMPLE_SNAP);
  check(
    '4-2 parseSignalResponse: 정상 응답 → 교차로·방향·직진/좌회전/버스 + disclaimer',
    snap !== null &&
      snap.intersection.crsrdId === '20001' &&
      snap.intersection.name === '양재역 교차로' &&
      snap.intersection.distanceM === 67 &&
      snap.direction.code === 'st' &&
      snap.direction.label === '남쪽 진입' &&
      snap.signals.straight.state === 'green' &&
      snap.signals.straight.remainingSec === 18 &&
      snap.signals.left.state === 'red' &&
      snap.signals.bus.remainingSec === 12 &&
      snap.disclaimer === SIGNAL_DISCLAIMER,
    JSON.stringify(snap && snap.signals),
  );
  const snapBad = parseSignalResponse({ ...SAMPLE_SNAP, ok: false });
  const snapNoDir = parseSignalResponse({ ...SAMPLE_SNAP, direction: null });
  const snapNoSig = parseSignalResponse({ ...SAMPLE_SNAP, signals: { straight: { state: '', remainingSec: null }, left: { state: 'unknown', remainingSec: null } } });
  const snapStringSec = parseSignalResponse({ ...SAMPLE_SNAP, signals: { straight: { state: 'green', remainingSec: '18' }, left: { state: 'red', remainingSec: 999 } } });
  const snapNotObj = parseSignalResponse(null);
  check(
    '4-3 parseSignalResponse 방어: ok:false·방향 없음·유효 신호 없음·비객체 → null · 문자열 초 변환 · 250초 초과는 null',
    snapBad === null &&
      snapNoDir === null &&
      snapNoSig === null &&
      snapNotObj === null &&
      snapStringSec !== null &&
      snapStringSec.signals.straight.remainingSec === 18 &&
      snapStringSec.signals.left.state === 'red' &&
      snapStringSec.signals.left.remainingSec === null,
    JSON.stringify(snapStringSec && snapStringSec.signals),
  );

  // 4-4 fetchTrafficSignal: 중계 서버 주소 없음 → null · 요청 안 함
  localStorage.removeItem('manibus.bisRelayUrl');
  let clientFetches = 0;
  const nullFetch = async () => {
    clientFetches += 1;
    return jsonResponse(SAMPLE_SNAP);
  };
  const noRelay = await fetchTrafficSignal(37.4835, 127.0342, 0, { fetchImpl: nullFetch });
  check('4-4 중계 서버 주소 없음 → null (요청 안 함)', noRelay === null && clientFetches === 0, `fetches=${clientFetches}`);

  // 4-5 fetchTrafficSignal: 정상 · heading 포함 · localStorage 주소 재사용 · /api/signals 호출
  localStorage.setItem('manibus.bisRelayUrl', 'https://relay.example/');
  const seenUrls = [];
  const okFetch = async (url) => {
    seenUrls.push(String(url));
    return jsonResponse(SAMPLE_SNAP);
  };
  const live = await fetchTrafficSignal(37.4835, 127.0342, 0, { fetchImpl: okFetch });
  check(
    '4-5 중계 서버 호출: localStorage manibus.bisRelayUrl 재사용 · /api/signals?lat&lon&heading · 3초 폴링 상수',
    live !== null &&
      live.signals.straight.remainingSec === 18 &&
      seenUrls.length === 1 &&
      seenUrls[0] === 'https://relay.example/api/signals?lat=37.483500&lon=127.034200&heading=0.0' &&
      SIGNAL_POLL_INTERVAL_MS === 3000,
    seenUrls[0],
  );

  // 4-6 fetchTrafficSignal: 오류 응답·ok:false·예외·잘못된 JSON → null
  const err503 = await fetchTrafficSignal(37.5, 127.0, 0, { relayUrl: 'https://relay.example', fetchImpl: async () => jsonResponse({ ok: false, status: 'no_intersection' }, 200) });
  const notOk = await fetchTrafficSignal(37.5, 127.0, 0, { relayUrl: 'https://relay.example', fetchImpl: async () => jsonResponse(SAMPLE_SNAP, 503) });
  const thrown = await fetchTrafficSignal(37.5, 127.0, 0, { relayUrl: 'https://relay.example', fetchImpl: async () => { throw new Error('network'); } });
  const badJson = await fetchTrafficSignal(37.5, 127.0, 0, {
    relayUrl: 'https://relay.example',
    fetchImpl: async () => new Response('not json', { status: 200 }),
  });
  check(
    '4-6 오류 응답(ok:false)·HTTP 503·네트워크 예외·비JSON → 모두 조용히 null',
    err503 === null && notOk === null && thrown === null && badJson === null,
    `${err503}/${notOk}/${thrown}/${badJson}`,
  );

  // 4-7 fetchTrafficSignal 타임아웃 → null + abort
  let aborted = false;
  const timeout = await fetchTrafficSignal(37.5, 127.0, 0, {
    relayUrl: 'https://relay.example',
    timeoutMs: 25,
    fetchImpl: (url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      }),
  });
  check('4-7 5초(테스트 25ms) 타임아웃 → null 반환 + 요청 중단', timeout === null && aborted, `aborted=${aborted}`);

  // 4-8 createSignalPoller: pollOnce 결과 전달 / 위치 없음 → null / 숨김 → 요청 안 함
  let updates = [];
  let pos = { lat: 37.4835, lng: 127.0342, heading: 0 };
  let hidden = false;
  let pollFetches = 0;
  const poller = createSignalPoller({
    getPosition: () => pos,
    onChange: (snap) => updates.push(snap),
    relayUrl: 'https://relay.example',
    fetchImpl: async () => {
      pollFetches += 1;
      return jsonResponse(SAMPLE_SNAP);
    },
    isHidden: () => hidden,
    autoStart: false,
  });
  const once = await poller.pollOnce();
  check(
    '4-8 pollOnce: 위치 있으면 조회해 onChange로 스냅샷 전달',
    once !== null && once.signals.straight.remainingSec === 18 && updates.length === 1 && updates[0] !== null && pollFetches === 1,
    `updates=${updates.length}`,
  );
  pos = null;
  const onceNoPos = await poller.pollOnce();
  check('4-9 위치 없음(내비 아님) → onChange(null) · 배지 숨김', onceNoPos === null && updates[updates.length - 1] === null && pollFetches === 1, `fetches=${pollFetches}`);
  pos = { lat: 37.4835, lng: 127.0342, heading: 0 };
  hidden = true;
  const onceHidden = await poller.pollOnce();
  check('4-10 document.hidden → 요청 쉼(업스트림 0회) · null', onceHidden === null && pollFetches === 1, `fetches=${pollFetches}`);
  poller.stop();
  check('4-11 stop() 후 isRunning() false', poller.isRunning() === false);

  // 4-12 자동 폴링 주기 · 중지 · 요청 겹침 없음
  updates = [];
  hidden = false;
  let autoFetches = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  const autoPoller = createSignalPoller({
    getPosition: () => ({ lat: 37.4835, lng: 127.0342, heading: 0 }),
    onChange: (snap) => updates.push(snap),
    relayUrl: 'https://relay.example',
    intervalMs: 15,
    fetchImpl: async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      autoFetches += 1;
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return jsonResponse(SAMPLE_SNAP);
    },
    isHidden: () => hidden,
  });
  const runningAtStart = autoPoller.isRunning();
  await new Promise((r) => setTimeout(r, 75));
  autoPoller.stop();
  const fetchesAfterStop = autoFetches;
  await new Promise((r) => setTimeout(r, 45));
  check(
    '4-12 자동 폴링: 내비 중 3초(테스트 15ms) 주기로 반복 · 요청은 겹치지 않음(동시 1) · stop 후 요청 멈춤',
    runningAtStart === true && autoFetches >= 2 && fetchesAfterStop >= 2 && autoFetches === fetchesAfterStop && maxInFlight === 1 && updates.length >= 2,
    `fetches=${autoFetches} afterStop=${fetchesAfterStop} maxInFlight=${maxInFlight}`,
  );

  // 4-13 자동 시작 폴러가 숨김 상태면 요청하지 않음
  let hiddenFetches = 0;
  const hiddenPoller = createSignalPoller({
    getPosition: () => ({ lat: 37.4835, lng: 127.0342, heading: 0 }),
    onChange: () => {},
    relayUrl: 'https://relay.example',
    intervalMs: 10,
    fetchImpl: async () => {
      hiddenFetches += 1;
      return jsonResponse(SAMPLE_SNAP);
    },
    isHidden: () => true,
  });
  await new Promise((r) => setTimeout(r, 35));
  hiddenPoller.stop();
  check('4-13 탭 숨김 상태에서는 자동 폴러가 요청하지 않음', hiddenFetches === 0, `fetches=${hiddenFetches}`);

  // 4-14 stop() 이후 진행 중이던 응답은 onChange로 전달하지 않음
  let lateUpdates = 0;
  const latePoller = createSignalPoller({
    getPosition: () => ({ lat: 37.4835, lng: 127.0342, heading: 0 }),
    onChange: () => {
      lateUpdates += 1;
    },
    relayUrl: 'https://relay.example',
    fetchImpl: async () => {
      await new Promise((r) => setTimeout(r, 20));
      return jsonResponse(SAMPLE_SNAP);
    },
    isHidden: () => false,
    autoStart: false,
  });
  const pending = latePoller.pollOnce();
  latePoller.stop();
  await pending;
  check('4-14 stop() 뒤 도착한 응답은 onChange로 전달하지 않음', lateUpdates === 0, `updates=${lateUpdates}`);

  // 4-15 배지 문구
  const parts = signalBadgeParts(snap);
  const title = signalBadgeTitle(snap);
  const partial = parseSignalResponse({
    ...SAMPLE_SNAP,
    signals: { straight: { state: 'red', remainingSec: null }, bus: { state: 'green', remainingSec: 12 } },
  });
  const partialTexts = signalBadgeParts(partial).map((p) => p.text);
  check(
    '4-15 배지 문구: "🟢 직진 18초" · "🔴 좌회전 24초" · "🚌 버스 12초" · 초 없으면 "🔴 직진" · title에 교차로·진입방향·참고용 안내',
    parts.length === 3 &&
      parts[0].text === '🟢 직진 18초' && parts[0].state === 'green' &&
      parts[1].text === '🔴 좌회전 24초' && parts[1].state === 'red' &&
      parts[2].text === '🚌 버스 12초' && parts[2].state === 'green' &&
      partialTexts.includes('🔴 직진') &&
      partialTexts.includes('🚌 버스 12초') &&
      title.includes('양재역 교차로') &&
      title.includes('남쪽 진입') &&
      title.includes('참고용 — 실제 신호등을 반드시 확인하세요'),
    parts.map((p) => p.text).join(' | ') + ' // ' + partialTexts.join(' | '),
  );
}

/* ── 5. 웹앱 배선 · 보안 ────────────────────────────────────────── */
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
  const client = readFileSync(path.join(root, 'src', 'lib', 'signalClient.ts'), 'utf8');
  const hook = readFileSync(path.join(root, 'src', 'hooks', 'useLiveNavigation.ts'), 'utf8');
  const workerSrc = readFileSync(path.join(root, 'workers', 'bis-relay', 'src', 'index.ts'), 'utf8');
  const workerReadme = readFileSync(path.join(root, 'workers', 'bis-relay', 'README.md'), 'utf8');
  const rootReadme = readFileSync(path.join(root, 'README.md'), 'utf8');
  const wrangler = readFileSync(path.join(root, 'workers', 'bis-relay', 'wrangler.toml'), 'utf8');
  const pkg = readFileSync(path.join(root, 'package.json'), 'utf8');

  const signalEffectStart = page.indexOf('createSignalPoller({');
  const signalEffectBlock = signalEffectStart >= 0 ? page.slice(Math.max(0, signalEffectStart - 600), signalEffectStart + 700) : '';
  check(
    '5-1 RoutePage: GPS 내비 실행 중 + 중계 서버 URL 있을 때만 폴러 시작 · 정리 시 stop() · 모드 변경 시 배지 초기화',
    /if \(progress\.mode !== 'gps' \|\| !bisRelayUrl\) \{\s*setSignalSnapshot\(null\);\s*return;\s*\}/.test(signalEffectBlock) &&
      /createSignalPoller\(\{/.test(page) &&
      /getPosition: \(\) => signalPosRef\.current/.test(page) &&
      /onChange: \(snap\) => setSignalSnapshot\(snap\)/.test(page) &&
      /poller\.stop\(\);/.test(page) &&
      /\}, \[progress\.mode, bisRelayUrl\]\);/.test(page),
  );
  check(
    '5-2 RoutePage: 유효한 응답(signalSnapshot)일 때만 내비 카드에 신호등 배지 + "참고용" 표시 (주간/야간 CSS 고대비)',
    /\{signalSnapshot && \(/.test(page) &&
      /className="nav-signal-badge"/.test(page) &&
      /signalBadgeParts\(signalSnapshot\)\.map/.test(page) &&
      /className=\{`nav-signal-chip is-\$\{part\.state\}`\}/.test(page) &&
      /<span className="nav-signal-note">참고용<\/span>/.test(page) &&
      /aria-live="off"/.test(page) &&
      /\.nav-signal-badge \{/.test(css) &&
      /\.nav-signal-chip\.is-green \{/.test(css) &&
      /\.nav-signal-chip\.is-yellow \{/.test(css) &&
      /\.nav-signal-chip\.is-red \{/.test(css) &&
      /html\[data-theme='dark'\] \.nav-signal-chip\.is-green \{/.test(css) &&
      /html\[data-theme='dark'\] \.nav-signal-chip\.is-red \{/.test(css),
  );
  const voiceStart = page.indexOf('===== 실시간 내비 음성 안내');
  const voiceEnd = page.indexOf('<div className="chip-row">');
  const voiceBlock = voiceStart >= 0 && voiceEnd > voiceStart ? page.slice(voiceStart, voiceEnd) : '';
  check(
    '5-3 음성 안내에는 신호등 배지를 넣지 않음 (화면 배지 전용)',
    voiceBlock.length > 0 && !/signal|신호등/ .test(voiceBlock),
    voiceBlock.length > 0 ? 'voice block clean' : 'voice block not found',
  );
  check(
    '5-4 useLiveNavigation: GPS coords.heading 을 progress.heading 으로 노출(없으면 null)',
    /heading: number \| null;/.test(hook) &&
      /setHeading\(/.test(hook) &&
      /pos\.coords\.heading/.test(hook) &&
      /heading,/.test(hook),
  );
  check(
    '5-5 signalClient: 기존 bisClient 의 중계 서버 주소 재사용 · serviceKey/키 문자열 없음 · document.hidden 정지',
    /import \{[^}]*getBisRelayUrl[^}]*normalizeRelayUrl[^}]*\} from '\.\/bisClient';/.test(client) &&
      /\/api\/signals\?/.test(client) &&
      !/serviceKey/.test(client) &&
      !/DATA_GO_KR/.test(client) &&
      !/import\.meta/.test(client) &&
      /getBisRelayUrl\(\)/.test(client) &&
      /document\.hidden/.test(client) &&
      /SIGNAL_POLL_INTERVAL_MS = 3000/.test(client) &&
      /SIGNAL_TIMEOUT_MS = 5000/.test(client) &&
      /참고용 — 실제 신호등을 반드시 확인하세요/.test(client),
  );
  check(
    '5-6 Worker: 15157604 공식 주소(B551982/rti) · 오퍼레이션(crsrd_map_info·tl_drct_info) · 키는 env.DATA_GO_KR_SIGNAL_KEY → env.DATA_GO_KR_BIS_KEY 순',
    /https:\/\/apis\.data\.go\.kr\/B551982\/rti/.test(workerSrc) &&
      /SIGNAL_MAP_OP = 'crsrd_map_info'/.test(workerSrc) &&
      /SIGNAL_LIVE_OP = 'tl_drct_info'/.test(workerSrc) &&
      /env\.DATA_GO_KR_SIGNAL_KEY/.test(workerSrc) &&
      /env\.DATA_GO_KR_BIS_KEY/.test(workerSrc) &&
      !/DATA_GO_KR_(?:BIS|SIGNAL)_KEY\s*=\s*["'][^"']+["']/.test(wrangler + workerSrc) &&
      /signalsConfigured/.test(workerSrc),
  );
  check(
    '5-7 README: Worker README·루트 README 에 /api/signals·15157604·DATA_GO_KR_SIGNAL_KEY·응답 예시 문서화',
    /\/api\/signals/.test(workerReadme) &&
      /15157604/.test(workerReadme) &&
      /B551982\/rti/.test(workerReadme) &&
      /crsrd_map_info/.test(workerReadme) &&
      /tl_drct_info/.test(workerReadme) &&
      /DATA_GO_KR_SIGNAL_KEY/.test(workerReadme) &&
      /\/api\/signals/.test(rootReadme) &&
      /15157604/.test(rootReadme),
  );
  check(
    '5-8 package.json: test:signals 스크립트 등록',
    /"test:signals": "node scripts\/test-signals\.mjs"/.test(pkg),
  );

  // 보안: 실제 환경 키·64자 영숫자 리터럴이 새 파일들에 없어야 함
  const envKey = process.env.DATA_GO_KR_BIS_KEY || '';
  const envSignalKey = process.env.DATA_GO_KR_SIGNAL_KEY || '';
  const newFiles = [client, page, hook, workerSrc, workerReadme, rootReadme, wrangler, css, readFileSync(path.join(root, 'scripts', 'test-signals.mjs'), 'utf8')];
  const leaked = (envKey && newFiles.some((t) => t.includes(envKey))) || (envSignalKey && newFiles.some((t) => t.includes(envSignalKey))) || false;
  const looksLike64 = newFiles.some((t) => /["'`][A-Za-z0-9]{64}["'`]/.test(t));
  check('5-9 보안: 새 파일에 실제 API 키·64자 영숫자 하드코딩 0건', !leaked && !looksLike64, `envKeyInFiles=${Boolean(leaked)} 64charLiteral=${looksLike64}`);
  check(
    '5-10 보안: 키 값은 wrangler.toml·.env.example·README 어디에도 하드코딩되지 않음',
    !/serviceKey\s*=\s*[A-Za-z0-9%]{20,}/.test(workerReadme + rootReadme) &&
      !/DATA_GO_KR_(?:BIS|SIGNAL)_KEY\s*=\s*[A-Za-z0-9%+/=]{20,}/.test(wrangler + workerReadme + rootReadme + readFileSync(path.join(root, '.env.example'), 'utf8')),
  );
  check(
    '5-11 .env.example: 실시간 신호등 안내(같은 VITE_BIS_RELAY_URL 재사용) 추가',
    /신호등/.test(readFileSync(path.join(root, '.env.example'), 'utf8')) &&
      /VITE_BIS_RELAY_URL/.test(readFileSync(path.join(root, '.env.example'), 'utf8')),
  );
} catch (e) {
  check('5-0 배선 검사', false, String(e));
}

rmSync(tempDir, { recursive: true, force: true });

globalThis.fetch = realFetch;
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
