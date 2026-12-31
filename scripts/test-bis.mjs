// 실시간 BIS(버스 위치) 중계 Worker + 웹앱 클라이언트 단위 테스트
// 실행: npm run test:bis  (node scripts/test-bis.mjs)
// - Cloudflare Worker(workers/bis-relay/src/index.ts): health·CORS·캐시(15초)·업스트림 파싱·오류/타임아웃·구 경로 폴백
// - 웹앱 클라이언트(src/lib/bisClient.ts): 차량번호 정규화·정류장 매핑(ID→이름→좌표 150m)·타임아웃/오류 폴백·배차표 결합·교행
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-bis');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/bisClient.ts')}';`,
    `export * from '${join('src/lib/oncoming.ts')}';`,
    `export * from '${join('src/lib/turnGuidance.ts')}';`,
    `export { collectRouteTrips, collectActiveBuses } from '${join('src/lib/activeBuses.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { default as worker, parseBusLocationResponse, clearRelayCache, peekRelayCache, CACHE_TTL_MS, SERVICE_NAME, ROUTE_TABLE } from '${join('workers/bis-relay/src/index.ts')}';`,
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
  parseBusLocationResponse,
  clearRelayCache,
  peekRelayCache,
  CACHE_TTL_MS,
  SERVICE_NAME,
  ROUTE_TABLE,
  BIS_RELAY_URL_KEY,
  BIS_POLL_INTERVAL_MS,
  BIS_TIMEOUT_MS,
  BIS_COORD_SNAP_MAX_M,
  normalizeRelayUrl,
  getBisRelayUrl,
  setBisRelayUrl,
  normalizeBisCarNo,
  formatBisCarLabel,
  parseLiveBusResponse,
  parseRemainSeatCnt,
  seatBadgeText,
  fetchLiveBusLocations,
  cleanStopNameForMatch,
  mapBusToNodes,
  mapBusesToNodes,
  legFracForNodeIndex,
  findTripForCar,
  liveBusesToActive,
  findOncomingBus,
  oncomingChipText,
  oncomingVoiceText,
  snapToPolyline,
  collectRouteTrips,
  ROUTES,
  SEED_DISPATCH,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const realFetch = globalThis.fetch;

/* ── 공통 표본 데이터 ───────────────────────────────────────────── */
const TEST_KEY = 'TEST_SECRET_KEY_should_never_leak_64chars_0123456789abcdef';
const ENV = { DATA_GO_KR_BIS_KEY: TEST_KEY, ALLOWED_ORIGIN: 'https://songjunsuk.github.io' };

const UP_ITEM = {
  vehicleno: '인천70바4559',
  nodeid: '31057', // 9500 상행 seq26 신논현역.우신빌딩
  nodeord: 26,
  nodenm: '신논현역.우신빌딩',
  gpslati: 37.501813,
  gpslong: 127.02547,
  routenm: '9500번',
};
const DOWN_ITEM = {
  vehicleno: '인천70바4560',
  nodeid: '31008', // 9500 하행 seq3 양재역.서초문화예술회관(중)
  nodeord: 35,
  nodenm: '양재역.서초문화예술회관(중)',
  gpslati: 37.482131,
  gpslong: 127.03666,
  routenm: '9500번',
};

function tagoBody(items, resultCode = '00', resultMsg = 'NORMAL SERVICE.') {
  const bodyItems = items === null ? '' : { item: items };
  return {
    response: {
      header: { resultCode, resultMsg },
      body: {
        items: bodyItems,
        numOfRows: 100,
        pageNo: 1,
        totalCount: Array.isArray(items) ? items.length : items ? 1 : 0,
      },
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const workerFetch = (url, init = {}, env = ENV) => worker.fetch(new Request(url, init), env);

/* ── 1. Worker: health · signals · CORS ─────────────────────────── */
{
  clearRelayCache();
  const res = await workerFetch('https://relay.example/api/health');
  const body = await res.json();
  check(
    '1-1 /api/health → { ok:true, service:"manibus-bis-relay", configured:true, signalsConfigured:true }',
    res.status === 200 && body.ok === true && body.service === SERVICE_NAME && body.service === 'manibus-bis-relay' && body.configured === true && body.signalsConfigured === true,
    JSON.stringify(body),
  );
  const resNoKey = await workerFetch('https://relay.example/api/health', {}, {});
  const bodyNoKey = await resNoKey.json();
  check(
    '1-2 /api/health: 키 미설정이면 configured:false · signalsConfigured:false',
    bodyNoKey.ok === true && bodyNoKey.configured === false && bodyNoKey.signalsConfigured === false,
    JSON.stringify(bodyNoKey),
  );

  const sig = await workerFetch('https://relay.example/api/signals');
  const sigBody = await sig.json();
  check(
    '1-3 /api/signals: 좌표·itstId 없음 → 400 invalid_params (15157604 중계 구현됨)',
    sig.status === 400 && sigBody.ok === false && sigBody.status === 'invalid_params',
    JSON.stringify(sigBody),
  );

  const allowedOrigin = 'https://songjunsuk.github.io';
  const rAllowed = await workerFetch('https://relay.example/api/health', { headers: { Origin: allowedOrigin } });
  check('1-4 CORS: GitHub Pages 출처 허용', rAllowed.headers.get('Access-Control-Allow-Origin') === allowedOrigin, String(rAllowed.headers.get('Access-Control-Allow-Origin')));
  const rLocal = await workerFetch('https://relay.example/api/health', { headers: { Origin: 'http://localhost:5173' } });
  check('1-5 CORS: 로컬 개발 http://localhost:5173 허용', rLocal.headers.get('Access-Control-Allow-Origin') === 'http://localhost:5173', String(rLocal.headers.get('Access-Control-Allow-Origin')));
  const rEvil = await workerFetch('https://relay.example/api/health', { headers: { Origin: 'https://evil.example' } });
  check('1-6 CORS: 허용되지 않은 출처에는 Access-Control-Allow-Origin 없음', rEvil.headers.get('Access-Control-Allow-Origin') === null, String(rEvil.headers.get('Access-Control-Allow-Origin')));
  const rPre = await workerFetch('https://relay.example/api/bus-locations', { method: 'OPTIONS', headers: { Origin: allowedOrigin } });
  check(
    '1-7 CORS 프리플라이트 OPTIONS 204 + GET 허용',
    rPre.status === 204 && rPre.headers.get('Access-Control-Allow-Origin') === allowedOrigin && /GET/.test(String(rPre.headers.get('Access-Control-Allow-Methods'))),
    `${rPre.status} ${rPre.headers.get('Access-Control-Allow-Methods')}`,
  );
  const r404 = await workerFetch('https://relay.example/api/nope');
  const rPost = await workerFetch('https://relay.example/api/health', { method: 'POST' });
  check('1-8 알 수 없는 경로 404 · GET 외 메서드 405', r404.status === 404 && rPost.status === 405, `${r404.status}/${rPost.status}`);
}

/* ── 2. Worker: /api/bus-locations 호출·정제·캐시(15초)·보안 ─────── */
{
  clearRelayCache();
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return jsonResponse(tagoBody([DOWN_ITEM, UP_ITEM]));
  };

  const res = await workerFetch('https://relay.example/api/bus-locations?route=9500', {
    headers: { Origin: 'https://songjunsuk.github.io' },
  });
  const text = await res.text();
  const body = JSON.parse(text);
  const firstUrl = new URL(calls[0]);
  check(
    '2-1 신규 BusLcInfo/GetRouteAcctoBusLcList 호출 · cityCode=23 · routeId=ICB165000163',
    calls.length === 1 &&
      firstUrl.origin === 'https://apis.data.go.kr' &&
      firstUrl.pathname === '/1613000/BusLcInfo/GetRouteAcctoBusLcList' &&
      firstUrl.searchParams.get('cityCode') === '23' &&
      firstUrl.searchParams.get('routeId') === 'ICB165000163' &&
      firstUrl.searchParams.get('_type') === 'json' &&
      firstUrl.searchParams.get('serviceKey') === TEST_KEY,
    firstUrl.pathname,
  );
  check(
    '2-2 응답 정제: { ok:true, source:"TAGO", route:"9500", count:2, buses[{ vehicleNo, nodeId, nodeOrd, nodeName, lat, lon, remainSeatCnt }] }',
    res.status === 200 && body.ok === true && body.source === 'TAGO' && body.route === '9500' && body.routeId === 'ICB165000163' &&
      body.count === 2 && Array.isArray(body.buses) && typeof body.fetchedAt === 'string' &&
      body.buses[0].vehicleNo === '인천70바4559' && body.buses[0].nodeId === '31057' && body.buses[0].nodeOrd === 26 &&
      body.buses[0].nodeName === '신논현역.우신빌딩' && body.buses[0].lat === 37.501813 && body.buses[0].lon === 127.02547 &&
      body.buses[0].remainSeatCnt === null &&
      Object.keys(body.buses[0]).sort().join(',') === 'lat,lon,nodeId,nodeName,nodeOrd,remainSeatCnt,vehicleNo',
    JSON.stringify(body.buses && body.buses[0]),
  );
  check(
    '2-3 nodeOrd 오름차순 정렬',
    body.buses[0].nodeOrd === 26 && body.buses[1].nodeOrd === 35,
    body.buses.map((b) => b.nodeOrd).join(','),
  );
  check(
    '2-4 응답 본문에 API 키 미노출 · CORS 헤더 허용 출처',
    !text.includes(TEST_KEY) && !text.includes(encodeURIComponent(TEST_KEY)) &&
      res.headers.get('Access-Control-Allow-Origin') === 'https://songjunsuk.github.io' &&
      /application\/json/.test(String(res.headers.get('Content-Type'))),
  );
  check('2-5 캐시 TTL 15초 상수', CACHE_TTL_MS === 15000, String(CACHE_TTL_MS));

  const res2 = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const body2 = await res2.json();
  check(
    '2-6 15초 이내 재요청 → 업스트림 1회만 호출(캐시 히트: cached:true · 같은 fetchedAt)',
    calls.length === 1 && body2.cached === true && body2.fetchedAt === body.fetchedAt && body2.count === 2,
    `calls=${calls.length} cached=${body2.cached}`,
  );

  const entry = peekRelayCache('9500');
  if (entry) entry.expiresAt = Date.now() - 1;
  const res3 = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const body3 = await res3.json();
  check(
    '2-7 15초 지나면 다시 업스트림 호출(캐시 만료)',
    calls.length === 2 && body3.cached === undefined && body3.ok === true,
    `calls=${calls.length} cached=${body3.cached}`,
  );

  // 노선별 캐시 분리
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const u = new URL(String(url));
    return jsonResponse(tagoBody(u.searchParams.get('routeId') === 'ICB165000145' ? [{ ...UP_ITEM, vehicleno: '인천70바1000', nodeid: '42099', nodeord: 1, nodenm: '경남아너스빌', gpslati: 37.499133, gpslong: 126.669479 }] : []));
  };
  const res1000 = await workerFetch('https://relay.example/api/bus-locations?route=1000번');
  const body1000 = await res1000.json();
  const call1000 = new URL(calls[calls.length - 1]);
  check(
    '2-8 route=1000번 → 1000 routeId(ICB165000145)로 별도 캐시 · "번" 접미사 허용',
    res1000.status === 200 && body1000.route === '1000' && body1000.count === 1 && call1000.searchParams.get('routeId') === 'ICB165000145' && peekRelayCache('1000') !== undefined,
    JSON.stringify({ route: body1000.route, routeId: body1000.routeId, count: body1000.count }),
  );
  check(
    '2-9 노선 매핑표 4개 노선 routeId',
    ROUTE_TABLE['9500'].routeId === 'ICB165000163' && ROUTE_TABLE['1000'].routeId === 'ICB165000145' &&
      ROUTE_TABLE['1400'].routeId === 'ICB165000151' && ROUTE_TABLE['1500'].routeId === 'ICB165000152' &&
      ROUTE_TABLE['9500'].cityCode === '23',
    Object.values(ROUTE_TABLE).map((r) => `${r.route}:${r.routeId}`).join(' '),
  );

  const rBad = await workerFetch('https://relay.example/api/bus-locations?route=9999');
  const bBad = await rBad.json();
  const rNone = await workerFetch('https://relay.example/api/bus-locations');
  check(
    '2-10 잘못된/빠진 route → 400 invalid_route',
    rBad.status === 400 && bBad.ok === false && bBad.status === 'invalid_route' && rNone.status === 400,
    `${rBad.status} ${bBad.status}`,
  );
  clearRelayCache();
  const rNoKey = await workerFetch('https://relay.example/api/bus-locations?route=9500', {}, {});
  const bNoKey = await rNoKey.json();
  check(
    '2-11 Worker에 키 미설정 → 503 not_configured (업스트림 호출 안 함)',
    rNoKey.status === 503 && bNoKey.ok === false && bNoKey.status === 'not_configured',
    `${rNoKey.status} ${bNoKey.status}`,
  );
}

/* ── 3. Worker: 방어적 파싱·업스트림 오류·타임아웃·구 경로 폴백 ───── */
{
  // 단건 객체(items.item 이 배열이 아닌 객체) → 1대
  const single = parseBusLocationResponse(tagoBody(UP_ITEM));
  check('3-1 items.item 단건 객체도 1대로 파싱', single.ok === true && single.buses.length === 1 && single.buses[0].vehicleNo === '인천70바4559', JSON.stringify(single));

  // 0건: items 빈 문자열 / resultCode 03
  const empty = parseBusLocationResponse(tagoBody(null));
  const nodata = parseBusLocationResponse(tagoBody(null, '03', 'NODATA_ERROR'));
  check(
    '3-2 데이터 없음(items ""·resultCode 03) → 빈 목록 성공',
    empty.ok === true && empty.buses.length === 0 && nodata.ok === true && nodata.buses.length === 0,
  );

  // 깨진 항목은 건너뛰고 유효 항목만
  const mixed = parseBusLocationResponse(tagoBody([null, { vehicleno: '', nodeord: 1, gpslati: 37.5, gpslong: 127.0 }, { vehicleno: '인천70바4541', nodeid: '1', nodeord: '7', nodenm: '테스트', gpslati: '37.5', gpslong: '127.0' }, { vehicleno: '인천70바0000', nodeord: 2, gpslati: 0, gpslong: 0 }]));
  check(
    '3-3 깨진 항목(빈 차량번호·좌표 없음·0,0)은 건너뛰고 문자열 숫자 필드는 변환',
    mixed.ok === true && mixed.buses.length === 1 && mixed.buses[0].vehicleNo === '인천70바4541' && mixed.buses[0].nodeOrd === 7 && mixed.buses[0].lat === 37.5,
    JSON.stringify(mixed),
  );

  // 인증 실패 OpenAPI_ServiceResponse
  const authFail = parseBusLocationResponse({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } });
  check('3-4 인증 실패(OpenAPI_ServiceResponse) → upstream_auth_error', authFail.ok === false && authFail.status === 'upstream_auth_error' && /SERVICE_KEY_IS_NOT_REGISTERED/.test(authFail.message), JSON.stringify(authFail));

  const badCode = parseBusLocationResponse(tagoBody(null, '99', 'UNKNOWN'));
  const notJsonShape = parseBusLocationResponse('oops');
  check('3-5 resultCode 오류 → upstream_error · 비객체 → invalid_response', badCode.ok === false && badCode.status === 'upstream_error' && notJsonShape.ok === false && notJsonShape.status === 'invalid_response');

  // 잔여좌석: TAGO 버스위치정보에는 좌석 필드가 없어 null · 있으면 0 이상 정수만 통과
  const noSeat = parseBusLocationResponse(tagoBody(UP_ITEM));
  const withSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainseatcnt: 12 }));
  const zeroSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainSeatCnt: '0' }));
  const badSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainseatcnt: -3 }));
  check(
    '3-6 잔여좌석: 좌석 필드 없으면 null · 있으면 0 이상 정수 통과 · 음수는 null',
    noSeat.ok === true && noSeat.buses[0].remainSeatCnt === null &&
      withSeat.ok === true && withSeat.buses[0].remainSeatCnt === 12 &&
      zeroSeat.ok === true && zeroSeat.buses[0].remainSeatCnt === 0 &&
      badSeat.ok === true && badSeat.buses[0].remainSeatCnt === null,
    JSON.stringify([noSeat.ok && noSeat.buses[0].remainSeatCnt, withSeat.ok && withSeat.buses[0].remainSeatCnt, zeroSeat.ok && zeroSeat.buses[0].remainSeatCnt, badSeat.ok && badSeat.buses[0].remainSeatCnt]),
  );

  // 업스트림 인증 오류 → 502 · 응답에 키 없음
  clearRelayCache();
  globalThis.fetch = async () => jsonResponse({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } });
  const rAuth = await workerFetch('https://relay.example/api/bus-locations?route=1400');
  const tAuth = await rAuth.text();
  check(
    '3-6 업스트림 인증 오류 → 502 upstream_auth_error · 키 미노출',
    rAuth.status === 502 && JSON.parse(tAuth).ok === false && JSON.parse(tAuth).status === 'upstream_auth_error' && !tAuth.includes(TEST_KEY),
    `${rAuth.status} ${tAuth.slice(0, 120)}`,
  );

  // 업스트림 타임아웃(짧게 재정의) → 502 upstream_timeout
  clearRelayCache();
  globalThis.fetch = (url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  const t0 = Date.now();
  const rTimeout = await workerFetch('https://relay.example/api/bus-locations?route=1500', {}, { ...ENV, BIS_UPSTREAM_TIMEOUT_MS: '30' });
  const bTimeout = await rTimeout.json();
  check(
    '3-7 업스트림 타임아웃 → 502 upstream_timeout (빠르게 반환)',
    rTimeout.status === 502 && bTimeout.ok === false && bTimeout.status === 'upstream_timeout' && Date.now() - t0 < 2000,
    `${rTimeout.status} ${bTimeout.status} ${Date.now() - t0}ms`,
  );

  // 네트워크 오류 → 502 upstream_error
  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  const rNet = await workerFetch('https://relay.example/api/bus-locations?route=1500');
  const bNet = await rNet.json();
  check('3-8 업스트림 네트워크 오류 → 502 upstream_error', rNet.status === 502 && bNet.status === 'upstream_error' && !/network down/.test(JSON.stringify(bNet)), JSON.stringify(bNet));

  // 신규 경로 404(HTML) → 구 BusLcInfoInqireService 경로로 1회 폴백
  clearRelayCache();
  const fallbackCalls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    fallbackCalls.push(u.pathname);
    if (u.pathname === '/1613000/BusLcInfo/GetRouteAcctoBusLcList') {
      return new Response('<!doctype html><html><body>404 Not Found</body></html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
    }
    if (u.pathname === '/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList') {
      return jsonResponse(tagoBody(UP_ITEM));
    }
    return new Response('not found', { status: 404 });
  };
  const rFallback = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const bFallback = await rFallback.json();
  check(
    '3-9 신규 경로 404 → 구 BusLcInfoInqireService/getRouteAcctoBusLcList 로 1회 폴백',
    rFallback.status === 200 && bFallback.ok === true && bFallback.count === 1 &&
      fallbackCalls.length === 2 && fallbackCalls[0] === '/1613000/BusLcInfo/GetRouteAcctoBusLcList' && fallbackCalls[1] === '/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList',
    fallbackCalls.join(' → '),
  );

  // 신규 경로 정상이면 폴백 안 함(위 2-1에서 확인) + HTML 200 응답이면 폴백
  clearRelayCache();
  fallbackCalls.length = 0;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    fallbackCalls.push(u.pathname);
    if (u.pathname.includes('/BusLcInfo/')) return new Response('<html><body>maintenance</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return jsonResponse(tagoBody([UP_ITEM]));
  };
  const rHtml = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const bHtml = await rHtml.json();
  check('3-10 신규 경로가 HTML 200을 돌려도 구 경로 폴백으로 복구', rHtml.status === 200 && bHtml.ok === true && fallbackCalls.length === 2, fallbackCalls.join(' → '));

  globalThis.fetch = realFetch;
}

/* ── 4. 클라이언트: 중계 서버 주소 설정 · 차량번호 정규화 ─────────── */
{
  for (const k of Object.keys(memStore)) delete memStore[k];
  check('4-1 중계 서버 URL 미설정(환경변수·localStorage 없음) → 빈 문자열', getBisRelayUrl() === '', getBisRelayUrl());
  const saved = setBisRelayUrl('  https://manibus-bis-relay.example.workers.dev/// ');
  check(
    '4-2 localStorage 저장 시 끝 슬래시 정리 · 뒤 공백 제거',
    saved === 'https://manibus-bis-relay.example.workers.dev' && getBisRelayUrl() === saved && memStore[BIS_RELAY_URL_KEY] === saved,
    saved,
  );
  check(
    '4-3 http/https 아닌 주소는 거부 · 빈 값이면 삭제',
    normalizeRelayUrl('javascript:alert(1)') === '' && normalizeRelayUrl('ftp://x') === '' && setBisRelayUrl('') === '' && getBisRelayUrl() === '' && memStore[BIS_RELAY_URL_KEY] === undefined,
  );
  check(
    '4-4 차량번호 정규화: 인천70바4559 → 4559 / 4559호, 공백·"호" 변형 동일',
    normalizeBisCarNo('인천70바4559') === '4559' &&
      normalizeBisCarNo('인천 70바 4559호') === '4559' &&
      normalizeBisCarNo('4559') === '4559' &&
      normalizeBisCarNo('4559호') === '4559' &&
      normalizeBisCarNo('서울74사1234') === '1234' &&
      normalizeBisCarNo('') === '',
    `${normalizeBisCarNo('인천70바4559')}/${normalizeBisCarNo('인천 70바 4559호')}/${normalizeBisCarNo('서울74사1234')}`,
  );
  check(
    '4-5 표시용 차량번호: 인천70바4559 → 4559호 (규칙 밖은 원문 유지)',
    formatBisCarLabel('인천70바4559') === '4559호' && formatBisCarLabel('4559호') === '4559호' && formatBisCarLabel('테스트차량') === '테스트차량',
    `${formatBisCarLabel('인천70바4559')} / ${formatBisCarLabel('테스트차량')}`,
  );
  check('4-6 상수: 폴링 20초 · 타임아웃 8초 · 좌표 스냅 150m', BIS_POLL_INTERVAL_MS === 20000 && BIS_TIMEOUT_MS === 8000 && BIS_COORD_SNAP_MAX_M === 150, `${BIS_POLL_INTERVAL_MS}/${BIS_TIMEOUT_MS}/${BIS_COORD_SNAP_MAX_M}`);
}

/* ── 5. 클라이언트: fetchLiveBusLocations 파싱·오류/타임아웃 폴백 ──── */
{
  const RELAY = 'https://relay.example';
  const okJson = {
    ok: true,
    source: 'TAGO',
    route: '9500',
    fetchedAt: '2026-12-31T04:00:00.000Z',
    count: 2,
    buses: [
      { vehicleNo: '인천70바4559', nodeId: '31057', nodeOrd: 26, nodeName: '신논현역.우신빌딩', lat: 37.501813, lon: 127.02547 },
      { vehicleNo: '인천70바4560', nodeId: '31008', nodeOrd: 35, nodeName: '양재역.서초문화예술회관(중)', lat: 37.482131, lon: 127.03666 },
    ],
  };

  let calledUrls = [];
  const fetchOk = async (url) => {
    calledUrls.push(String(url));
    return jsonResponse(okJson);
  };
  const snap = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: fetchOk });
  check(
    '5-1 정상 응답 → 스냅샷(route "9500번", source "TAGO", fetchedAt, 차량 2대 · carNo/carLabel 정규화)',
    snap !== null && snap.route === '9500번' && snap.source === 'TAGO' && snap.fetchedAt === '2026-12-31T04:00:00.000Z' &&
      snap.buses.length === 2 && snap.buses[0].carNo === '4559' && snap.buses[0].carLabel === '4559호' && snap.buses[1].carNo === '4560',
    snap ? `${snap.route} ${snap.buses.map((b) => b.carLabel).join(',')}` : 'null',
  );
  check(
    '5-2 요청 URL: {relay}/api/bus-locations?route=9500 (끝 "번" 제거)',
    calledUrls.length === 1 && calledUrls[0] === `${RELAY}/api/bus-locations?route=9500`,
    calledUrls[0],
  );

  // 미설정 → fetch 호출 없이 null
  for (const k of Object.keys(memStore)) delete memStore[k];
  let untouched = 0;
  const snapNoRelay = await fetchLiveBusLocations('9500번', { fetchImpl: async () => { untouched += 1; return jsonResponse(okJson); } });
  check('5-3 중계 서버 주소 미설정 → null (fetch 호출 안 함, 시간표 추정 폴백)', snapNoRelay === null && untouched === 0, `calls=${untouched}`);

  // HTTP 오류
  const snap503 = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse({ ok: false, status: 'not_configured' }, 503) });
  check('5-4 HTTP 503 → null', snap503 === null);
  // ok:false 200
  const snapNotCfg = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse({ ok: false, status: 'not_configured', message: 'x' }) });
  check('5-5 ok:false 응답 → null', snapNotCfg === null);
  // JSON 아님
  const snapBadJson = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => new Response('<html>oops</html>', { status: 200 }) });
  check('5-6 JSON 아닌 응답 → null', snapBadJson === null);
  // buses 배열 누락
  const snapNoBuses = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse({ ok: true, route: '9500' }) });
  check('5-7 buses 배열 없음 → null', snapNoBuses === null);
  // 항목 전부 무효
  const snapAllBad = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse({ ok: true, buses: [{ vehicleNo: '', lat: 1, lon: 1 }, { vehicleNo: '인천70바1', lat: null, lon: null }] }) });
  check('5-8 항목이 있으나 전부 무효(차량번호·좌표 없음) → null', snapAllBad === null);
  // 유효한 빈 목록은 실시간 0대 상태로 인정
  const snapEmpty = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse({ ok: true, buses: [], fetchedAt: '2026-12-31T04:00:00.000Z' }) });
  check('5-9 유효한 빈 목록(운행 중 0대) → 빈 스냅샷(폴백 아님)', snapEmpty !== null && snapEmpty.buses.length === 0, snapEmpty ? 'empty snapshot' : 'null');
  // 예외
  const snapThrow = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => { throw new Error('boom'); } });
  check('5-10 fetch 예외 → null', snapThrow === null);
  // 타임아웃(짧게 재정의)
  const t0 = Date.now();
  const snapTimeout = await fetchLiveBusLocations('9500번', {
    relayUrl: RELAY,
    timeoutMs: 25,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  const elapsed = Date.now() - t0;
  check('5-11 타임아웃 → null (빠르게 포기하고 폴백)', snapTimeout === null && elapsed < 1000, `${elapsed}ms`);
  // parseLiveBusResponse 직접 검증
  const parsed = parseLiveBusResponse(okJson);
  check('5-12 parseLiveBusResponse: ok:true+buses 배열 검증 · fetchedAt 없으면 현재 시각 대체', parsed !== null && parsed.buses.length === 2 && parseLiveBusResponse({ ok: true, route: '9500' }) === null && parseLiveBusResponse(null) === null);
  check('5-12b 좌석 필드 없는 실시간 응답 → remainSeatCnt null (가짜 좌석 금지)', parsed !== null && parsed.buses.every((b) => b.remainSeatCnt === null));
  const seatParsed = parseLiveBusResponse({
    ok: true,
    buses: [
      { vehicleNo: '인천70바4559', nodeId: '', nodeOrd: 1, nodeName: '', lat: 37.5, lon: 127.0, remainSeatCnt: 32 },
      { vehicleNo: '인천70바4560', nodeId: '', nodeOrd: 2, nodeName: '', lat: 37.5, lon: 127.0, remainSeatCnt: 0 },
      { vehicleNo: '인천70바4561', nodeId: '', nodeOrd: 3, nodeName: '', lat: 37.5, lon: 127.0 },
    ],
  });
  check(
    '5-12c parseLiveBusResponse: remainSeatCnt 실제 값(32·0)만 숫자로 통과 · 없으면 null',
    seatParsed !== null && seatParsed.buses[0].remainSeatCnt === 32 && seatParsed.buses[1].remainSeatCnt === 0 && seatParsed.buses[2].remainSeatCnt === null,
    seatParsed ? JSON.stringify(seatParsed.buses.map((b) => b.remainSeatCnt)) : 'null',
  );
  check(
    '5-12d parseRemainSeatCnt/seatBadgeText: 0 이상 정수만 인정 · 0은 만석 · 없으면 빈 문자열(추정 금지)',
    parseRemainSeatCnt(32) === 32 && parseRemainSeatCnt('12') === 12 && parseRemainSeatCnt(0) === 0 &&
      parseRemainSeatCnt(-1) === null && parseRemainSeatCnt(1.5) === null && parseRemainSeatCnt(null) === null && parseRemainSeatCnt(undefined) === null && parseRemainSeatCnt('') === null && parseRemainSeatCnt('abc') === null &&
      seatBadgeText(32) === '32석' && seatBadgeText(0) === '만석' && seatBadgeText(null) === '' && seatBadgeText(undefined) === '' && seatBadgeText(-1) === '',
    `${seatBadgeText(32)}|${seatBadgeText(0)}|${seatBadgeText(null)}`,
  );
  // relayUrl 옵션 없이 localStorage 주소 사용
  setBisRelayUrl(RELAY);
  let storeUrlUsed = '';
  await fetchLiveBusLocations('1400번', { fetchImpl: async (url) => { storeUrlUsed = String(url); return jsonResponse({ ok: true, buses: [] }); } });
  check('5-13 relayUrl 옵션이 없으면 localStorage 주소 사용', storeUrlUsed === `${RELAY}/api/bus-locations?route=1400`, storeUrlUsed);
  // 환경변수(VITE_BIS_RELAY_URL) 우선 — node 번들에서는 env 가 없으므로 localStorage 경로만 확인
  check('5-14 잘못된 route 문자열은 요청하지 않고 null', (await fetchLiveBusLocations('abc', { relayUrl: RELAY, fetchImpl: fetchOk })) === null);
}

/* ── 6. 클라이언트: 정류장 노드 매핑 (nodeId → nodeName → 좌표 150m) ─ */
{
  const r9500 = ROUTES['9500번'];
  const upStops = r9500.upStops;
  const downStops = r9500.downStops;
  const makeBus = (over = {}) => ({
    vehicleNo: '인천70바4559',
    nodeId: '',
    nodeOrd: 1,
    nodeName: '',
    lat: 37.5,
    lon: 127.0,
    carNo: '4559',
    carLabel: '4559호',
    ...over,
  });

  // nodeId 일치 (상행 31057 = seq26 → index 25)
  const upIdIdx = upStops.findIndex((s) => s.id === '31057');
  const mId = mapBusToNodes(makeBus({ nodeId: '31057', nodeName: '아무이름', lat: 0.1, lon: 0.1 }), upStops, downStops);
  const expectedStopIdx = upStops.slice(0, upIdIdx + 1).filter((s) => s.stops).length - 1;
  check(
    '6-1 nodeId 일치 → 상행 nodeIndex·nodeIndex/stopIndex·matchedBy nodeId',
    upIdIdx === 25 && mId.direction === 'up' && mId.nodeIndex === upIdIdx && mId.stopIndex === expectedStopIdx && mId.matchedBy === 'nodeId',
    JSON.stringify({ dir: mId.direction, nodeIndex: mId.nodeIndex, stopIndex: mId.stopIndex, by: mId.matchedBy }),
  );

  // nodeId 일치 (하행 31008 = seq3 → index 2)
  const downIdIdx = downStops.findIndex((s) => s.id === '31008');
  const mDown = mapBusToNodes(makeBus({ nodeId: '31008' }), upStops, downStops);
  check(
    '6-2 nodeId 일치(하행 31008) → direction down · nodeIndex 2 · stopIndex 2',
    downIdIdx === 2 && mDown.direction === 'down' && mDown.nodeIndex === 2 && mDown.stopIndex === 2 && mDown.matchedBy === 'nodeId',
    JSON.stringify({ dir: mDown.direction, nodeIndex: mDown.nodeIndex, stopIndex: mDown.stopIndex }),
  );

  // 네이버 ID(naverId)로도 일치 (하행 1400·1000·1500 합정역(중) naverId 23030 / id 14012)
  const r1000 = ROUTES['1000번'];
  const mNaver = mapBusToNodes(makeBus({ nodeId: '23030', nodeName: '', lat: 0.1, lon: 0.1 }), r1000.upStops, r1000.downStops);
  const naverDownIdx = r1000.downStops.findIndex((s) => s.naverId === '23030');
  check(
    '6-3 nodeId 가 naverId 여도 매칭 (1000번 하행 합정역(중) 23030)',
    naverDownIdx >= 0 && mNaver.direction === 'down' && mNaver.nodeIndex === naverDownIdx && mNaver.matchedBy === 'nodeId',
    JSON.stringify({ dir: mNaver.direction, nodeIndex: mNaver.nodeIndex }),
  );

  // nodeName 일치 (ID 없음, 좌표는 엉뚱)
  const mName = mapBusToNodes(makeBus({ nodeName: '신논현역.우신빌딩', lat: 35.0, lon: 125.0 }), upStops, downStops);
  check(
    '6-4 nodeId 불일치 → nodeName 일치로 상행 매핑 (신논현역.우신빌딩 → index 25)',
    mName.direction === 'up' && mName.nodeIndex === 25 && mName.matchedBy === 'nodeName',
    JSON.stringify({ dir: mName.direction, nodeIndex: mName.nodeIndex, by: mName.matchedBy }),
  );

  // nodeName: (미정차) 표기 제거 후 일치 + 상·하행 동명 정류장은 좌표로 방향 결정
  const gocheonUp = upStops.find((s) => s.name === '고촌IC(미정차)');
  const gocheonDown = downStops.find((s) => s.name === '고촌IC(미정차)');
  const gUpIdx = upStops.indexOf(gocheonUp);
  const gDownIdx = downStops.indexOf(gocheonDown);
  const mGUp = mapBusToNodes(makeBus({ nodeName: '고촌IC', lat: gocheonUp.lat, lon: gocheonUp.lng }), upStops, downStops);
  const mGDown = mapBusToNodes(makeBus({ nodeName: '고촌IC', lat: gocheonDown.lat, lon: gocheonDown.lng }), upStops, downStops);
  check(
    '6-5 (미정차) 표기 무시 이름 일치 · 상·하행 동명 정류장은 좌표가 가까운 방향으로',
    cleanStopNameForMatch('고촌IC(미정차)') === '고촌ic' && cleanStopNameForMatch('고촌IC (미정차)') === '고촌ic' &&
      mGUp.direction === 'up' && mGUp.nodeIndex === gUpIdx && mGUp.matchedBy === 'nodeName' &&
      mGDown.direction === 'down' && mGDown.nodeIndex === gDownIdx && mGDown.matchedBy === 'nodeName',
    `${mGUp.direction}:${mGUp.nodeIndex} / ${mGDown.direction}:${mGDown.nodeIndex}`,
  );

  // ID가 있으면 이름이 상·하행에 겹쳐도 ID가 우선 (하행 부평역 40234)
  const 부평DownIdx = downStops.findIndex((s) => s.id === '40234');
  const mAmb = mapBusToNodes(makeBus({ nodeId: '40234', nodeName: '부평역', lat: upStops[0].lat, lon: upStops[0].lng }), upStops, downStops);
  check(
    '6-6 nodeId가 상행 부평역 좌표와 겹쳐도 ID 우선 → 하행 부평역(40234)',
    mAmb.direction === 'down' && mAmb.nodeIndex === 부평DownIdx && mAmb.matchedBy === 'nodeId',
    JSON.stringify({ dir: mAmb.direction, nodeIndex: mAmb.nodeIndex, by: mAmb.matchedBy }),
  );

  // 좌표 최단 스냅: 150m 이내(약 50m 북쪽)는 매핑, 300m 이상은 미매핑
  const base = upStops[0]; // 부평역 37.491183, 126.725309
  const nearBus = makeBus({ nodeName: '없는정류장', lat: base.lat + 0.00045, lon: base.lng });
  const farBus = makeBus({ nodeName: '없는정류장', lat: base.lat + 0.003, lon: base.lng });
  const mNear = mapBusToNodes(nearBus, upStops, downStops);
  const mFar = mapBusToNodes(farBus, upStops, downStops);
  check(
    '6-7 좌표 최단 스냅: 150m 이내(약 50m)는 매핑 · 300m 이상은 미매핑(null)',
    mNear.direction === 'up' && mNear.nodeIndex === 0 && mNear.matchedBy === 'coord' &&
      mFar.direction === null && mFar.nodeIndex === null && mFar.matchedBy === null && mFar.stopIndex === null,
    `near=${mNear.direction}:${mNear.nodeIndex}:${mNear.matchedBy} far=${mFar.direction}:${mFar.nodeIndex}`,
  );

  // mapBusesToNodes 전체
  const mappedList = mapBusesToNodes(
    [makeBus({ vehicleNo: '인천70바4559', nodeId: '31057' }), makeBus({ vehicleNo: '인천70바4560', nodeId: '31008' }), makeBus({ vehicleNo: '인천70바9999', nodeName: '없는곳', lat: 33.0, lon: 124.0 })],
    upStops,
    downStops,
  );
  check(
    '6-8 mapBusesToNodes: 상행 1 · 하행 1 매핑 + 미매핑 1대는 direction/nodeIndex null 유지',
    mappedList.length === 3 && mappedList[0].direction === 'up' && mappedList[1].direction === 'down' && mappedList[2].direction === null && mappedList[2].vehicleNo === '인천70바9999',
    mappedList.map((m) => `${m.carNo}:${m.direction}`).join(' '),
  );
}

/* ── 7. 클라이언트: 배차표 결합 · 교행 실시간 판정 ────────────────── */
{
  const r9500 = ROUTES['9500번'];
  const day = SEED_DISPATCH.dates.find((d) => d.key === '2026-12-31');
  const trips = collectRouteTrips(day, '9500번');
  const trip = trips.find((t) => /\d{4}/.test(t.car));
  const carDigits = trip ? trip.car.replace(/\D/g, '').slice(-4) : '';
  const downIdx = r9500.downStops.findIndex((s, i) => i >= 5 && s.stops);
  const liveBus = {
    vehicleNo: `인천70바${carDigits}`,
    nodeId: r9500.downStops[downIdx].id,
    nodeOrd: r9500.downStops[downIdx].bisOrder,
    nodeName: r9500.downStops[downIdx].name,
    lat: r9500.downStops[downIdx].lat,
    lon: r9500.downStops[downIdx].lng,
    carNo: carDigits,
    carLabel: `${carDigits}호`,
  };
  const mapped = mapBusesToNodes([liveBus], r9500.upStops, r9500.downStops);
  const active = liveBusesToActive(mapped, trips, [], r9500.upStops, r9500.downStops);
  const expectedLeg = legFracForNodeIndex(r9500.downStops, downIdx);
  check(
    '7-1 실시간 버스 → 배차표 차량번호(인천70바○○○○→○○○○호)로 기사님·순번 결합 + source bis',
    Boolean(trip) && trip.car === `${carDigits}호` && active.length === 1 && active[0].source === 'bis' &&
      active[0].car === trip.car && active[0].driver === trip.driver && active[0].seq === trip.seq &&
      active[0].direction === 'down' && active[0].nodeIndex === downIdx &&
      Math.abs(active[0].legFrac - expectedLeg) < 1e-9,
    active.length ? JSON.stringify({ car: active[0].car, driver: active[0].driver, seq: active[0].seq, dir: active[0].direction, legFrac: active[0].legFrac }) : 'empty',
  );
  check(
    '7-2 legFracForNodeIndex: 첫 노드 0 · 끝 노드 1 · 단조 증가',
    legFracForNodeIndex(r9500.downStops, 0) === 0 &&
      Math.abs(legFracForNodeIndex(r9500.downStops, r9500.downStops.length - 1) - 1) < 1e-9 &&
      legFracForNodeIndex(r9500.downStops, 5) < legFracForNodeIndex(r9500.downStops, 15),
    `${legFracForNodeIndex(r9500.downStops, 5).toFixed(3)} < ${legFracForNodeIndex(r9500.downStops, 15).toFixed(3)}`,
  );
  check(
    '7-3 findTripForCar: "인천70바4559"와 "4559호" 정규화 매칭 · 없는 차량은 null',
    findTripForCar(trips, `인천70바${carDigits}`)?.car === trip.car && findTripForCar(trips, '0000') === null,
    String(findTripForCar(trips, `인천70바${carDigits}`)?.car),
  );

  // 배차표에 없는 차량: 차량번호만으로 표시(기사님 이름 비움)
  const unknownTripBus = liveBusesToActive(mapBusesToNodes([{ ...liveBus, vehicleNo: '인천70바9998', carNo: '9998', carLabel: '9998호' }], r9500.upStops, r9500.downStops), trips, [], r9500.upStops, r9500.downStops);
  check(
    '7-4 배차표에 없는 차량도 실시간 위치로 표시(car 9998호 · driver "")',
    unknownTripBus.length === 1 && unknownTripBus[0].car === '9998호' && unknownTripBus[0].driver === '' && unknownTripBus[0].source === 'bis',
    unknownTripBus.length ? `${unknownTripBus[0].car}/${unknownTripBus[0].driver}` : 'empty',
  );

  // 교행 감지: 상행 경로 위 내 위치에서 800m 앞 하행 실시간 차량 → source bis · 실제 기사님 이름
  const poly = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', '9500-up.json'), 'utf8')).polyline;
  const busMapped = mapped[0];
  const busPoint = { lat: r9500.downStops[downIdx].lat, lng: r9500.downStops[downIdx].lng };
  const theirSnap = snapToPolyline(poly, busPoint);
  // polyline 위 지점 계산 (테스트용)
  const haversine = (a, b) => {
    const R = 6371000;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const la1 = (a.lat * Math.PI) / 180;
    const la2 = (b.lat * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const pointAt = (line, dist) => {
    let acc = 0;
    for (let i = 1; i < line.length; i += 1) {
      const a = { lat: line[i - 1][0], lng: line[i - 1][1] };
      const b = { lat: line[i][0], lng: line[i][1] };
      const seg = haversine(a, b);
      if (acc + seg >= dist) {
        const t = seg > 0 ? (dist - acc) / seg : 0;
        return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
      }
      acc += seg;
    }
    return { lat: line[line.length - 1][0], lng: line[line.length - 1][1] };
  };
  const myPos = pointAt(poly, theirSnap.distanceM - 800);
  const upStops = r9500.upStops;
  const liveGroups = ['9500번', '1000번', '1400번', '1500번'].map((rn) => ({
    route: rn,
    upStops: ROUTES[rn].upStops,
    downStops: ROUTES[rn].downStops,
    buses: rn === '9500번' ? active : [],
  }));
  const resLive = findOncomingBus({
    route: '9500번',
    direction: 'up',
    position: myPos,
    routes: liveGroups,
    myPolyline: poly,
    myName: '테스트기사',
    myCar: '',
  });
  check(
    '7-5 실시간 BIS 차량 교행 감지 → source "bis" · 차량번호·기사님 이름 결합',
    resLive !== null && resLive.source === 'bis' && resLive.car === trip.car && resLive.driver === trip.driver &&
      resLive.distanceM > 50 && resLive.distanceM <= 1100 && resLive.aheadM > 0 && resLive.sameRoute === true,
    resLive ? JSON.stringify({ car: resLive.car, driver: resLive.driver, source: resLive.source, d: Math.round(resLive.distanceM), ahead: Math.round(resLive.aheadM) }) : 'null',
  );
  check(
    '7-6 실시간 교행 멘트·칩: "🤝 전방 약 0.8km · ○○○○호 ○○○ 기사님"',
    resLive !== null && oncomingVoiceText(resLive) === `전방 1킬로, 반대편 ${trip.car} ${trip.driver} 기사님.` && /^🤝 전방 약 \d+\.\d+km · \d{4}호 .+ 기사님$/.test(oncomingChipText(resLive)),
    resLive ? oncomingChipText(resLive) : '',
  );

  // 같은 위치·같은 차량이지만 source 없는 추정 데이터면 source 'estimated' (기존 동작 보존)
  const estimated = active.map((b) => ({ ...b, source: undefined }));
  const resEst = findOncomingBus({
    route: '9500번',
    direction: 'up',
    position: myPos,
    routes: liveGroups.map((g) => (g.route === '9500번' ? { ...g, buses: estimated } : g)),
    myPolyline: poly,
    myName: '테스트기사',
    myCar: '',
  });
  check('7-7 source 없는 기존 추정 데이터는 source "estimated" 유지', resEst !== null && resEst.source === 'estimated', resEst ? resEst.source : 'null');
  check('7-8 busMapped 좌표/방향 확인', busMapped.direction === 'down' && busMapped.nodeIndex === downIdx, `${busMapped.direction}:${busMapped.nodeIndex}`);
}

/* ── 8. 웹앱 배선(RoutePage.tsx) · Worker 패키지 · 보안 ───────────── */
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
  const client = readFileSync(path.join(root, 'src', 'lib', 'bisClient.ts'), 'utf8');
  const workerSrc = readFileSync(path.join(root, 'workers', 'bis-relay', 'src', 'index.ts'), 'utf8');
  const wrangler = readFileSync(path.join(root, 'workers', 'bis-relay', 'wrangler.toml'), 'utf8');
  const workerReadme = readFileSync(path.join(root, 'workers', 'bis-relay', 'README.md'), 'utf8');

  check(
    '8-1 RoutePage: 중계 서버 URL 있을 때만 20초 주기 폴링 · 탭 숨김(document.hidden) 시 요청 쉼',
    /const \[bisRelayUrl, setBisRelayUrl\] = useState<string>\(\(\) => getBisRelayUrl\(\)\)/.test(page) &&
      /if \(!bisRelayUrl\) \{/.test(page) &&
      /if \(document\.hidden\) return;/.test(page) &&
      /const snap = await fetchLiveBusLocations\(route\);/.test(page) &&
      /timer = window\.setInterval\(\(\) => \{\s*void poll\(\);\s*\}, BIS_POLL_INTERVAL_MS\);/.test(page) &&
      /document\.addEventListener\('visibilitychange', onVisibility\);/.test(page),
  );
  check(
    '8-2 RoutePage: 실시간 응답 유효 시 GPS 배지·교행, 아니면 기존 시간표 추정 폴백',
    /const isLiveBis = Boolean\(liveSnapshot && liveSnapshot\.route === route\);/.test(page) &&
      /mapBusesToNodes\(liveSnapshot\.buses, data\.upStops, data\.downStops\)/.test(page) &&
      /liveBusesToActive\(liveMapped, todayTrips, prevTrips, data\.upStops, data\.downStops\)/.test(page) &&
      /const activeBuses: DisplayBus\[\] = isLiveBis \? liveActiveBuses : estimatedBuses;/.test(page) &&
      /collectActiveBuses\(todayTrips, nowMinutes, data\.upStops, data\.downStops, prevTrips\)/.test(page) &&
      /else setLiveSnapshot\(null\);/.test(page),
  );
  check(
    '8-3 RoutePage: 실시간 BIS 뱃지(에메랄드 tag-live) · 추정 뱃지 폴백 유지',
    /oncomingBus && oncomingBus\.source === 'bis' \? \(/.test(page) &&
      /className="tag tag-live nav-oncoming-badge">실시간 BIS<\/span>/.test(page) &&
      /className="tag tag-neutral nav-oncoming-badge">추정<\/span>/.test(page) &&
      /BIS_LIVE_SOURCE_NOTICE/.test(page) &&
      /\.tag-live \{/.test(css) && /html\[data-theme='dark'\] \.tag-live \{/.test(css),
  );
  check(
    '8-4 클라이언트: VITE_BIS_RELAY_URL 우선 → localStorage manibus.bisRelayUrl · 8초 타임아웃 · 실패 시 null',
    /VITE_BIS_RELAY_URL/.test(client) && /BIS_RELAY_URL_KEY = 'manibus\.bisRelayUrl'/.test(client) &&
      /BIS_TIMEOUT_MS = 8000/.test(client) && /BIS_POLL_INTERVAL_MS = 20000/.test(client) &&
      /if \(!relay\) return null;/.test(client) && /catch \{[\s\S]{0,120}return null;/.test(client),
  );
  check(
    '8-5 클라이언트: 키를 쓰지 않고 중계 서버만 호출(/api/bus-locations) · serviceKey 문자열 없음',
    /\/api\/bus-locations\?route=/.test(client) && !/serviceKey/.test(client) && !/DATA_GO_KR_BIS_KEY/.test(client),
  );
  check(
    '8-6 Worker: wrangler.toml 이름 manibus-bis-relay · ALLOWED_ORIGIN · 키는 env.DATA_GO_KR_BIS_KEY 에서만',
    /^name = "manibus-bis-relay"/m.test(wrangler) && /ALLOWED_ORIGIN = "https:\/\/songjunsuk\.github\.io"/.test(wrangler) &&
      /main = "src\/index\.ts"/.test(wrangler) &&
      /env\.DATA_GO_KR_BIS_KEY/.test(workerSrc) && !/DATA_GO_KR_BIS_KEY\s*=\s*["'][^"']+["']/.test(wrangler + workerSrc),
  );
  check(
    '8-7 Worker README: wrangler secret put · deploy 3줄 안내 + API 문서',
    /wrangler secret put DATA_GO_KR_BIS_KEY/.test(workerReadme) && /wrangler deploy/.test(workerReadme) && /\/api\/health/.test(workerReadme) && /\/api\/signals/.test(workerReadme),
  );
  check(
    '8-8 Worker 폴더 파일 존재(wrangler.toml·src/index.ts·README.md·package.json·.dev.vars.example·.gitignore)',
    ['wrangler.toml', 'src/index.ts', 'README.md', 'package.json', '.dev.vars.example', '.gitignore'].every((f) => existsSync(path.join(root, 'workers', 'bis-relay', f))),
  );
  // 보안: 새 파일·테스트에 실제 키(환경변수)·64자 영숫자 문자열이 없어야 함
  const envKey = process.env.DATA_GO_KR_BIS_KEY || '';
  const newFiles = [client, workerSrc, wrangler, workerReadme, page, readFileSync(path.join(root, 'scripts', 'test-bis.mjs'), 'utf8')];
  const leaked = envKey ? newFiles.some((t) => t.includes(envKey)) : false;
  const looksLike64 = newFiles.some((t) => /["'`][A-Za-z0-9]{64}["'`]/.test(t));
  check('8-9 보안: 새 파일에 실제 API 키·64자 영숫자 하드코딩 0건', !leaked && !looksLike64, `envKeyInFiles=${leaked} 64charLiteral=${looksLike64}`);
  // 기존 테스트 호환: 본인 차량 배지 클래스 표현식은 그대로 2곳 유지
  check(
    '8-10 기존 배지 클래스 표현식 유지(기존 테스트 호환)',
    (page.match(/bus-badge\$\{isOwnBus\(bus, profile\?\.name, myCar\) \? ' mine' : ''\}/g) || []).length === 2,
  );
  // 정류장 차량 배지: 순번 표기 제거 · 실제 잔여좌석이 있을 때만 좌석 표시
  check(
    '8-11 정류장 차량 배지에서 순번(‘N번’) 표기 제거 + 잔여좌석(seatBadgeText)만 조건부 표시',
    !/bus\.seq\s*\?\s*` · \$\{bus\.seq\}번`/.test(page) &&
      !/\$\{bus\.seq\}번/.test(page) &&
      (page.match(/const seatText = seatBadgeText\(bus\.remainSeatCnt\);/g) || []).length === 2 &&
      (page.match(/\{seatText \? ` · \$\{seatText\}` : ''\}/g) || []).length === 2 &&
      /remainSeatCnt\?: number \| null/.test(page),
  );
} catch (e) {
  check('8-0 배선 검사', false, String(e));
}

rmSync(tempDir, { recursive: true, force: true });

globalThis.fetch = realFetch;
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
