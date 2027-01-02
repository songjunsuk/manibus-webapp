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
    `export { buildNaverRouteUrl, buildNaverCctvUrl, buildNaverRouteCctvUrl, buildNaverStopUrl, getNaverRouteBounds, naverRouteMapZoom, isValidMapCoord, isMobileMapUserAgent, isMobileMapHints } from '${join('src/lib/busApi.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { default as worker, parseBusLocationResponse, parseIncheonBusLocationXml, parseIncheonSeat, parseIncheonCongestion, parseIncheonDir, clearRelayCache, peekRelayCache, CACHE_TTL_MS, SERVICE_NAME, ROUTE_TABLE, UPSTREAM_TIMEOUT_MS, INCHEON_FAIL_COOLDOWN_MS } from '${join('workers/bis-relay/src/index.ts')}';`,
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
  parseIncheonBusLocationXml,
  parseIncheonSeat,
  parseIncheonCongestion,
  parseIncheonDir,
  clearRelayCache,
  peekRelayCache,
  CACHE_TTL_MS,
  SERVICE_NAME,
  ROUTE_TABLE,
  UPSTREAM_TIMEOUT_MS,
  INCHEON_FAIL_COOLDOWN_MS,
  BIS_RELAY_URL_KEY,
  BIS_POLL_INTERVAL_MS,
  BIS_TIMEOUT_MS,
  BIS_COORD_SNAP_MAX_M,
  normalizeRelayUrl,
  isSupabaseFunctionRelay,
  buildBusLocationsUrl,
  buildNaverRouteUrl,
  buildNaverCctvUrl,
  buildNaverRouteCctvUrl,
  buildNaverStopUrl,
  getNaverRouteBounds,
  naverRouteMapZoom,
  isValidMapCoord,
  isMobileMapUserAgent,
  isMobileMapHints,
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

/* ── 인천광역시 버스위치정보(15059206) 표본 ─────────────────────── */
function incheonItemXml(fields) {
  const order = ['BUSID', 'BUS_NUM_PLATE', 'CONGESTION', 'DIRCD', 'LASTBUSYN', 'LATEST_STOPSEQ', 'LATEST_STOP_ID', 'LATEST_STOP_NAME', 'LOW_TP_CD', 'PATHSEQ', 'REMAIND_SEAT', 'ROUTEID'];
  return `<itemList>${order.map((k) => (fields[k] !== undefined ? `<${k}>${fields[k]}</${k}>` : '')).join('')}</itemList>`;
}
function incheonXml(items, opts = {}) {
  const header = opts.header || { resultCode: '0', resultMsg: '정상적으로 처리되었습니다.', totalCount: String(items.length) };
  const msgBody = opts.emptyBody ? '<msgBody/>' : `<msgBody>${items.map(incheonItemXml).join('')}</msgBody>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><ServiceResult><comMsgHeader/><msgHeader><numOfRows>50</numOfRows><pageNo>1</pageNo><resultCode>${header.resultCode}</resultCode><resultMsg>${header.resultMsg}</resultMsg><totalCount>${header.totalCount}</totalCount></msgHeader>${msgBody}</ServiceResult>`;
}
function gatewayErrorXml(code, authMsg, errMsg = 'HTTP_ERROR') {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<OpenAPI_ServiceResponse>\n<cmmMsgHeader>\n  <errMsg>${errMsg}</errMsg>\n  <returnAuthMsg>${authMsg}</returnAuthMsg>\n  <returnReasonCode>${code}</returnReasonCode>\n</cmmMsgHeader>\n</OpenAPI_ServiceResponse>`;
}

/* 2027-01-01 05:50 실호출 응답(9500번)에서 옮긴 표본 */
const INCHEON_UP_4574 = {
  BUSID: '7014574', BUS_NUM_PLATE: '인천70바4574', CONGESTION: '255', DIRCD: '0', LASTBUSYN: '0',
  LATEST_STOPSEQ: '1', LATEST_STOP_ID: '166000209', LATEST_STOP_NAME: '부평역', LOW_TP_CD: '0',
  PATHSEQ: '2', REMAIND_SEAT: '40', ROUTEID: '165000163',
};
const INCHEON_UP_4566 = {
  BUSID: '7014566', BUS_NUM_PLATE: '인천70바4566', CONGESTION: '255', DIRCD: '0', LASTBUSYN: '0',
  LATEST_STOPSEQ: '21', LATEST_STOP_ID: '119000297', LATEST_STOP_NAME: '동작대교남단(미정차)', LOW_TP_CD: '1',
  PATHSEQ: '101', REMAIND_SEAT: '26', ROUTEID: '165000163',
};
const INCHEON_DOWN_4560 = {
  BUSID: '7014560', BUS_NUM_PLATE: '인천70바4560', CONGESTION: '2', DIRCD: '1', LASTBUSYN: '0',
  LATEST_STOPSEQ: '3', LATEST_STOP_ID: '31008', LATEST_STOP_NAME: '양재역.서초문화예술회관(중)', LOW_TP_CD: '0',
  PATHSEQ: '35', REMAIND_SEAT: '7', ROUTEID: '165000163',
};

/* ── 2. Worker: /api/bus-locations 인천 BIS 1순위 호출·정제·캐시(15초)·보안 ─── */
{
  clearRelayCache();
  const calls = [];
  const accepts = [];
  const inc = (url) => String(url).includes('/6280000/busLocationService/getBusRouteLocation');
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    accepts.push(new Headers((init && init.headers) || {}).get('accept') || '');
    if (inc(url)) {
      return new Response(incheonXml([INCHEON_DOWN_4560, INCHEON_UP_4574]), { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return jsonResponse(tagoBody([]));
  };

  const res = await workerFetch('https://relay.example/api/bus-locations?route=9500', {
    headers: { Origin: 'https://songjunsuk.github.io' },
  });
  const text = await res.text();
  const body = JSON.parse(text);
  const firstUrl = new URL(calls[0]);
  check(
    '2-1 1순위: 인천 busLocationService/getBusRouteLocation · serviceKey · pageNo=1 · numOfRows=50 · routeId=165000163 · Accept 에 application/xml',
    calls.length === 1 &&
      firstUrl.origin === 'https://apis.data.go.kr' &&
      firstUrl.pathname === '/6280000/busLocationService/getBusRouteLocation' &&
      firstUrl.searchParams.get('serviceKey') === TEST_KEY &&
      firstUrl.searchParams.get('pageNo') === '1' &&
      firstUrl.searchParams.get('numOfRows') === '50' &&
      firstUrl.searchParams.get('routeId') === '165000163' &&
      /application\/xml/.test(accepts[0]),
    `${firstUrl.pathname} accept=${accepts[0]}`,
  );
  const b0 = body.buses && body.buses[0];
  const b1 = body.buses && body.buses[1];
  check(
    '2-2 응답 정제: { ok:true, source:"incheon_bis", route:"9500", routeId:"165000163", count:2 } + 잔여좌석·혼잡도·방향·저상·막차 필드',
    res.status === 200 && body.ok === true && body.source === 'incheon_bis' && body.route === '9500' && body.routeId === '165000163' &&
      body.count === 2 && body.totalCount === 2 && typeof body.fetchedAt === 'string' &&
      b0.vehicleNo === '인천70바4574' && b0.plateNo === '인천70바4574' &&
      b0.nodeId === '166000209' && b0.nodeOrd === 1 && b0.nodeName === '부평역' &&
      b0.lat === null && b0.lon === null &&
      b0.remainSeatCnt === 40 && b0.congestion === null && b0.dir === '0' &&
      b0.lastBusYn === '0' && b0.lowFloor === false && b0.busId === '7014574' && b0.pathSeq === 2,
    JSON.stringify(b0),
  );
  check(
    '2-2b 하행(DIRCD 1) 버스도 방향·순번·좌석·혼잡도(2)·저상(false) 을 그대로 정제',
    b1.vehicleNo === '인천70바4560' && b1.dir === '1' && b1.nodeOrd === 3 && b1.nodeName === '양재역.서초문화예술회관(중)' &&
      b1.remainSeatCnt === 7 && b1.congestion === 2 && b1.lowFloor === false && b1.pathSeq === 35,
    JSON.stringify(b1),
  );
  check(
    '2-3 방향 → 정류소 순번 오름차순 정렬 (상행 seq1 → 하행 seq3)',
    b0.dir === '0' && b0.nodeOrd === 1 && b1.dir === '1' && b1.nodeOrd === 3,
    body.buses.map((b) => `${b.dir}:${b.nodeOrd}`).join(','),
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
    '2-6 15초 이내 재요청 → 업스트림 1회만 호출(캐시 히트: cached:true · 같은 fetchedAt · TAGO 폴백 호출 없음)',
    calls.length === 1 && body2.cached === true && body2.fetchedAt === body.fetchedAt && body2.count === 2 && body2.source === 'incheon_bis',
    `calls=${calls.length} cached=${body2.cached}`,
  );

  const entry = peekRelayCache('9500');
  if (entry) entry.expiresAt = Date.now() - 1;
  const res3 = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const body3 = await res3.json();
  check(
    '2-7 15초 지나면 다시 업스트림 호출(캐시 만료)',
    calls.length === 2 && body3.cached === undefined && body3.ok === true && body3.source === 'incheon_bis',
    `calls=${calls.length} cached=${body3.cached}`,
  );

  // 노선별 캐시 분리
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    accepts.push(new Headers((init && init.headers) || {}).get('accept') || '');
    const u = new URL(String(url));
    return new Response(
      incheonXml([{ ...INCHEON_UP_4574, BUS_NUM_PLATE: '인천70바1000', ROUTEID: '165000145', LATEST_STOPSEQ: '1', LATEST_STOP_NAME: '경남아너스빌', LATEST_STOP_ID: '168000099', REMAIND_SEAT: '43' }]),
      { status: 200, headers: { 'Content-Type': 'application/xml' } },
    );
  };
  const res1000 = await workerFetch('https://relay.example/api/bus-locations?route=1000번');
  const body1000 = await res1000.json();
  const call1000 = new URL(calls[calls.length - 1]);
  check(
    '2-8 route=1000번 → 인천 routeId 165000145 로 별도 캐시 · "번" 접미사 허용',
    res1000.status === 200 && body1000.route === '1000' && body1000.routeId === '165000145' && body1000.count === 1 &&
      call1000.searchParams.get('routeId') === '165000145' && peekRelayCache('1000') !== undefined,
    JSON.stringify({ route: body1000.route, routeId: body1000.routeId, count: body1000.count }),
  );
  check(
    '2-9 노선 매핑표: 인천 routeId(숫자) 4개 노선 + TAGO 폴백 tagoRouteId(ICB…)',
    ROUTE_TABLE['9500'].routeId === '165000163' && ROUTE_TABLE['1000'].routeId === '165000145' &&
      ROUTE_TABLE['1400'].routeId === '165000151' && ROUTE_TABLE['1500'].routeId === '165000152' &&
      ROUTE_TABLE['9500'].tagoRouteId === 'ICB165000163' && ROUTE_TABLE['9500'].cityCode === '23',
    Object.values(ROUTE_TABLE).map((r) => `${r.route}:${r.routeId}/${r.tagoRouteId}`).join(' '),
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

  // 인천 BIS 정상 응답이지만 운행 차량 0대(resultCode 4 "결과가 없습니다.") → TAGO 폴백 없이 빈 목록 성공
  clearRelayCache();
  calls.length = 0;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (inc(url)) return new Response(incheonXml([], { header: { resultCode: '4', resultMsg: '결과가 없습니다.', totalCount: '0' }, emptyBody: true }), { status: 200 });
    return jsonResponse(tagoBody([UP_ITEM]));
  };
  const rEmpty = await workerFetch('https://relay.example/api/bus-locations?route=1400');
  const bEmpty = await rEmpty.json();
  check(
    '2-12 인천 BIS 결과 없음(resultCode 4) → 200 { ok:true, source:"incheon_bis", count:0, buses:[] } · TAGO 폴백 안 함',
    rEmpty.status === 200 && bEmpty.ok === true && bEmpty.source === 'incheon_bis' && bEmpty.count === 0 && bEmpty.buses.length === 0 && calls.length === 1,
    `calls=${calls.length} ${JSON.stringify({ source: bEmpty.source, count: bEmpty.count })}`,
  );
}

/* ── 3. Worker: 인천 BIS 파서·TAGO 폴백·방어적 파싱·오류·타임아웃 ───── */
{
  // 인천 BIS 실응답 모양 파싱
  const parsedIncheon = parseIncheonBusLocationXml(incheonXml([INCHEON_UP_4566, INCHEON_UP_4574]));
  check(
    '3-1 인천 BIS XML 파싱: itemList 2개 → 버스 2대 · 255 혼잡도는 null · 좌석 40/26 · 저상 true/false · 좌표 없음(null)',
    parsedIncheon.ok === true && parsedIncheon.buses.length === 2 && parsedIncheon.totalCount === 2 &&
      parsedIncheon.buses[0].vehicleNo === '인천70바4574' && parsedIncheon.buses[0].remainSeatCnt === 40 &&
      parsedIncheon.buses[0].lowFloor === false && parsedIncheon.buses[0].congestion === null &&
      parsedIncheon.buses[1].vehicleNo === '인천70바4566' && parsedIncheon.buses[1].remainSeatCnt === 26 &&
      parsedIncheon.buses[1].lowFloor === true && parsedIncheon.buses[1].nodeOrd === 21 &&
      parsedIncheon.buses[0].lat === null && parsedIncheon.buses[0].lon === null,
    JSON.stringify(parsedIncheon.ok ? parsedIncheon.buses.map((b) => `${b.vehicleNo}:${b.remainSeatCnt}:${b.congestion}`) : parsedIncheon),
  );

  // 단건 itemList(배열 아님) 1대 + LASTBUSYN 1(막차) + CDATA
  const singleXml = incheonXml([{ ...INCHEON_UP_4574, LASTBUSYN: '1', LASTBUS_STOP_NAME: 'x', LATEST_STOP_NAME: '<![CDATA[부평역(가상)]]>' }]);
  const singleIncheon = parseIncheonBusLocationXml(singleXml);
  check(
    '3-2 itemList 1개도 1대로 파싱 · LASTBUSYN 1(막차) · CDATA 값 해제',
    singleIncheon.ok === true && singleIncheon.buses.length === 1 && singleIncheon.buses[0].lastBusYn === '1' && singleIncheon.buses[0].nodeName === '부평역(가상)',
    JSON.stringify(singleIncheon.ok ? singleIncheon.buses[0] : singleIncheon),
  );

  // 잔여좌석 255(사용안함)·음수·문자·과대값 → null, 0은 만석으로 유효
  check(
    '3-3 REMAIND_SEAT 255 → null(255석 금지) · 0 → 0 · 음수/문자/과대값 → null',
    parseIncheonSeat('255') === null && parseIncheonSeat(255) === null && parseIncheonSeat('0') === 0 &&
      parseIncheonSeat('40') === 40 && parseIncheonSeat('-1') === null && parseIncheonSeat('abc') === null && parseIncheonSeat('') === null && parseIncheonSeat('999') === null,
    JSON.stringify([parseIncheonSeat('255'), parseIncheonSeat('0'), parseIncheonSeat('abc')]),
  );

  // 게이트웨이 오류 — 30(키 미등록·반영 대기) / 04(HTTP_ERROR)
  const err30 = parseIncheonBusLocationXml(gatewayErrorXml('30', '등록되지 않은 서비스키', 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR'));
  const err04 = parseIncheonBusLocationXml(gatewayErrorXml('04', 'HTTP 에러', 'HTTP_ERROR'));
  check(
    '3-4 인천 BIS 게이트웨이 오류: 30 → upstream_auth_error(code 30) · 04 HTTP_ERROR → upstream_error(code 04)',
    err30.ok === false && err30.status === 'upstream_auth_error' && err30.code === '30' && /SERVICE_KEY_IS_NOT_REGISTERED/.test(err30.message) &&
      err04.ok === false && err04.status === 'upstream_error' && err04.code === '04',
    JSON.stringify([err30.ok === false && err30.status, err04.ok === false && err04.status]),
  );
  const errJson30 = parseIncheonBusLocationXml(JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnAuthMsg: '등록되지 않은 서비스키', returnReasonCode: '30' } } }));
  check('3-4b JSON 모양 게이트웨이 오류(30)도 upstream_auth_error', errJson30.ok === false && errJson30.status === 'upstream_auth_error' && errJson30.code === '30');
  check(
    '3-4c 인천 BIS 빈 본문·HTML 응답 → invalid_response',
    parseIncheonBusLocationXml('').ok === false && parseIncheonBusLocationXml('<html><body>oops</body></html>').status === 'invalid_response',
  );

  // TAGO 폴백 파서 (기존)
  const single = parseBusLocationResponse(tagoBody(UP_ITEM));
  check('3-5 items.item 단건 객체도 1대로 파싱 · 좌표·필드 유지', single.ok === true && single.buses.length === 1 && single.buses[0].vehicleNo === '인천70바4559' && single.buses[0].lat === 37.501813 && single.buses[0].dir === '', JSON.stringify(single.ok ? single.buses[0] : single));

  const empty = parseBusLocationResponse(tagoBody(null));
  const nodata = parseBusLocationResponse(tagoBody(null, '03', 'NODATA_ERROR'));
  check(
    '3-6 TAGO 데이터 없음(items ""·resultCode 03) → 빈 목록 성공',
    empty.ok === true && empty.buses.length === 0 && nodata.ok === true && nodata.buses.length === 0,
  );

  const mixed = parseBusLocationResponse(tagoBody([null, { vehicleno: '', nodeord: 1, gpslati: 37.5, gpslong: 127.0 }, { vehicleno: '인천70바4541', nodeid: '1', nodeord: '7', nodenm: '테스트', gpslati: '37.5', gpslong: '127.0' }, { vehicleno: '인천70바0000', nodeord: 2, gpslati: 0, gpslong: 0 }]));
  check(
    '3-7 TAGO 깨진 항목(빈 차량번호·좌표 없음·0,0)은 건너뛰고 문자열 숫자 필드는 변환',
    mixed.ok === true && mixed.buses.length === 1 && mixed.buses[0].vehicleNo === '인천70바4541' && mixed.buses[0].nodeOrd === 7 && mixed.buses[0].lat === 37.5,
    JSON.stringify(mixed.ok ? mixed.buses : mixed),
  );

  const authFail = parseBusLocationResponse({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } });
  check('3-8 TAGO 인증 실패(OpenAPI_ServiceResponse) → upstream_auth_error', authFail.ok === false && authFail.status === 'upstream_auth_error' && /SERVICE_KEY_IS_NOT_REGISTERED/.test(authFail.message), JSON.stringify(authFail));

  const badCode = parseBusLocationResponse(tagoBody(null, '99', 'UNKNOWN'));
  const notJsonShape = parseBusLocationResponse('oops');
  check('3-9 TAGO resultCode 오류 → upstream_error · 비객체 → invalid_response', badCode.ok === false && badCode.status === 'upstream_error' && notJsonShape.ok === false && notJsonShape.status === 'invalid_response');

  const noSeat = parseBusLocationResponse(tagoBody(UP_ITEM));
  const withSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainseatcnt: 12 }));
  const zeroSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainSeatCnt: '0' }));
  const badSeat = parseBusLocationResponse(tagoBody({ ...UP_ITEM, remainseatcnt: -3 }));
  check(
    '3-10 TAGO 잔여좌석: 좌석 필드 없으면 null · 있으면 0 이상 정수 통과 · 음수는 null',
    noSeat.ok === true && noSeat.buses[0].remainSeatCnt === null &&
      withSeat.ok === true && withSeat.buses[0].remainSeatCnt === 12 &&
      zeroSeat.ok === true && zeroSeat.buses[0].remainSeatCnt === 0 &&
      badSeat.ok === true && badSeat.buses[0].remainSeatCnt === null,
    JSON.stringify([noSeat.ok && noSeat.buses[0].remainSeatCnt, withSeat.ok && withSeat.buses[0].remainSeatCnt, zeroSeat.ok && zeroSeat.buses[0].remainSeatCnt, badSeat.ok && badSeat.buses[0].remainSeatCnt]),
  );

  // 인천 BIS 오류(04 HTTP_ERROR) → TAGO 신규 경로 호출 → 성공 시 source "tago" + fallbackFrom 에 인천 오류 기록
  clearRelayCache();
  const fbCalls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    fbCalls.push(u.pathname);
    if (u.pathname === '/6280000/busLocationService/getBusRouteLocation') {
      return new Response(gatewayErrorXml('04', 'HTTP 에러', 'HTTP_ERROR'), { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    if (u.pathname === '/1613000/BusLcInfo/GetRouteAcctoBusLcList') return jsonResponse(tagoBody([UP_ITEM]));
    return new Response('not found', { status: 404 });
  };
  const rFb = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const bFb = await rFb.json();
  check(
    '3-11 인천 BIS 오류(04) → TAGO GetRouteAcctoBusLcList(ICB165000163·cityCode 23·_type=json) 1회 폴백 → source "tago" · fallbackFrom 기록',
    rFb.status === 200 && bFb.ok === true && bFb.source === 'tago' && bFb.count === 1 && bFb.routeId === 'ICB165000163' &&
      bFb.fallbackFrom && bFb.fallbackFrom.source === 'incheon_bis' && /04/.test(bFb.fallbackFrom.message) &&
      fbCalls.join(' → ') === '/6280000/busLocationService/getBusRouteLocation → /1613000/BusLcInfo/GetRouteAcctoBusLcList',
    `${fbCalls.join(' → ')} | ${JSON.stringify(bFb.fallbackFrom || {})}`,
  );

  // 쿨다운: 인천 BIS 실패 직후에는 (캐시가 만료돼도) 인천을 다시 부르지 않고 TAGO 로 바로 간다
  const cdCalls = [];
  globalThis.fetch = async (url) => {
    cdCalls.push(new URL(String(url)).pathname);
    return jsonResponse(tagoBody([UP_ITEM]));
  };
  const cdEntry = peekRelayCache('9500');
  if (cdEntry) cdEntry.expiresAt = Date.now() - 1;
  const rCd = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const bCd = await rCd.json();
  check(
    '3-11b 인천 BIS 실패 뒤 쿨다운(60초) 동안은 인천 호출 없이 TAGO 로 바로 폴백 · fallbackFrom.status "cooldown"',
    rCd.status === 200 && bCd.ok === true && bCd.source === 'tago' && cdCalls.length === 1 &&
      cdCalls[0] === '/1613000/BusLcInfo/GetRouteAcctoBusLcList' && bCd.fallbackFrom && bCd.fallbackFrom.status === 'cooldown',
    `${cdCalls.join(' → ')} | ${JSON.stringify(bCd.fallbackFrom || {})}`,
  );
  check('3-11c 인천 BIS 실패 쿨다운 상수 60초', INCHEON_FAIL_COOLDOWN_MS === 60000, String(INCHEON_FAIL_COOLDOWN_MS));

  // 인천 BIS 오류 + TAGO 신규 경로 404(HTML) → 구 BusLcInfoInqireService 경로로 1회 폴백
  clearRelayCache();
  const fallbackCalls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    fallbackCalls.push(u.pathname);
    if (u.pathname.startsWith('/6280000/')) return new Response(gatewayErrorXml('04', 'HTTP 에러', 'HTTP_ERROR'), { status: 200 });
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
    '3-12 TAGO 신규 경로 404 → 구 BusLcInfoInqireService/getRouteAcctoBusLcList 로 1회 폴백',
    rFallback.status === 200 && bFallback.ok === true && bFallback.source === 'tago' && bFallback.count === 1 &&
      fallbackCalls.length === 3 && fallbackCalls[1] === '/1613000/BusLcInfo/GetRouteAcctoBusLcList' && fallbackCalls[2] === '/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList',
    fallbackCalls.join(' → '),
  );

  clearRelayCache();
  fallbackCalls.length = 0;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    fallbackCalls.push(u.pathname);
    if (u.pathname.startsWith('/6280000/')) return new Response(gatewayErrorXml('04', 'HTTP 에러', 'HTTP_ERROR'), { status: 200 });
    if (u.pathname.includes('/BusLcInfo/')) return new Response('<html><body>maintenance</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return jsonResponse(tagoBody([UP_ITEM]));
  };
  const rHtml = await workerFetch('https://relay.example/api/bus-locations?route=9500');
  const bHtml = await rHtml.json();
  check('3-13 TAGO 신규 경로가 HTML 200을 돌려도 구 경로 폴백으로 복구', rHtml.status === 200 && bHtml.ok === true && bHtml.source === 'tago' && fallbackCalls.length === 3, fallbackCalls.join(' → '));

  // 둘 다 인증 오류(키 미등록 30, 반영 대기) → 502 upstream_auth_error + upstream/upstreamCode/fallback 메시지 · 키 미노출
  clearRelayCache();
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://apis.data.go.kr/6280000/')) return new Response(gatewayErrorXml('30', '등록되지 않은 서비스키', 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR'), { status: 403 });
    return jsonResponse({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } }, 403);
  };
  const rAuth = await workerFetch('https://relay.example/api/bus-locations?route=1400');
  const tAuth = await rAuth.text();
  const bAuth = JSON.parse(tAuth);
  check(
    '3-14 인천 BIS·TAGO 모두 키 미등록(30) → 502 upstream_auth_error · upstream "incheon_bis" · upstreamCode "30" · 키 미노출',
    rAuth.status === 502 && bAuth.ok === false && bAuth.status === 'upstream_auth_error' && bAuth.upstream === 'incheon_bis' && bAuth.upstreamCode === '30' &&
      bAuth.fallback && bAuth.fallback.source === 'tago' && !tAuth.includes(TEST_KEY),
    `${rAuth.status} ${tAuth.slice(0, 200)}`,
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
    '3-15 업스트림 타임아웃 → 502 upstream_timeout (빠르게 반환)',
    rTimeout.status === 502 && bTimeout.ok === false && bTimeout.status === 'upstream_timeout' && Date.now() - t0 < 2000,
    `${rTimeout.status} ${bTimeout.status} ${Date.now() - t0}ms`,
  );

  // 네트워크 오류 → 502 upstream_error
  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  const rNet = await workerFetch('https://relay.example/api/bus-locations?route=1500');
  const bNet = await rNet.json();
  check('3-16 업스트림 네트워크 오류 → 502 upstream_error', rNet.status === 502 && bNet.status === 'upstream_error' && !/network down/.test(JSON.stringify(bNet)), JSON.stringify(bNet));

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

  // Supabase Edge Function 중계 주소(/functions/v1/bis-location)는 뒤에 /api/bus-locations 를 붙이지 않는다
  const SB_RELAY = 'https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/bis-location';
  let sbUrl = '';
  const snapSb = await fetchLiveBusLocations('9500번', {
    relayUrl: SB_RELAY + '/',
    fetchImpl: async (url) => {
      sbUrl = String(url);
      return jsonResponse({ ...okJson, source: 'incheon_bis', buses: [{ vehicleNo: '인천70바4516', nodeId: '166000368', nodeOrd: 2, nodeName: '부평시장역', lat: null, lon: null, dir: '0', remainSeatCnt: 38 }] });
    },
  });
  check(
    '5-2b Supabase Edge Function 주소는 {relay}?route=9500 로 호출 · source incheon_bis · 잔여좌석 유지',
    sbUrl === `${SB_RELAY}?route=9500` && snapSb !== null && snapSb.source === 'incheon_bis' && snapSb.buses.length === 1 && snapSb.buses[0].remainSeatCnt === 38,
    sbUrl,
  );
  check(
    '5-2c 중계 주소 판별: /functions/v1/<함수명> 은 Supabase 모드 · Worker 주소는 기존 /api/bus-locations 유지',
    isSupabaseFunctionRelay(SB_RELAY) === true && isSupabaseFunctionRelay(RELAY) === false &&
      buildBusLocationsUrl(RELAY, '1000') === `${RELAY}/api/bus-locations?route=1000` &&
      buildBusLocationsUrl(SB_RELAY, '1000') === `${SB_RELAY}?route=1000`,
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
    '5-12d parseRemainSeatCnt/seatBadgeText: 0 이상 정수만 인정 · 0은 만석 · 255(사용안함)·과대값은 빈 문자열(추정 금지)',
    parseRemainSeatCnt(32) === 32 && parseRemainSeatCnt('12') === 12 && parseRemainSeatCnt(0) === 0 &&
      parseRemainSeatCnt(-1) === null && parseRemainSeatCnt(1.5) === null && parseRemainSeatCnt(null) === null && parseRemainSeatCnt(undefined) === null && parseRemainSeatCnt('') === null && parseRemainSeatCnt('abc') === null &&
      parseRemainSeatCnt(255) === null && parseRemainSeatCnt('255') === null && parseRemainSeatCnt(999) === null &&
      seatBadgeText(32) === '32석' && seatBadgeText(0) === '만석' && seatBadgeText(null) === '' && seatBadgeText(undefined) === '' && seatBadgeText(-1) === '' && seatBadgeText(255) === '',
    `${seatBadgeText(32)}|${seatBadgeText(0)}|${seatBadgeText(255)}|${seatBadgeText(null)}`,
  );

  // 인천 버스위치정보 모양(좌표 없음 · dir · nodeOrd · 잔여좌석 · 혼잡도) 응답 파싱
  const incheonClientJson = {
    ok: true,
    source: 'incheon_bis',
    route: '9500',
    fetchedAt: '2027-01-01T00:50:00.000Z',
    count: 3,
    buses: [
      { vehicleNo: '인천70바4574', nodeId: '166000209', nodeOrd: 1, nodeName: '부평역', lat: null, lon: null, remainSeatCnt: 40, congestion: null, dir: '0', plateNo: '인천70바4574', lastBusYn: '0', lowFloor: false, busId: '7014574', pathSeq: 2 },
      { vehicleNo: '인천70바4566', nodeId: '119000297', nodeOrd: 21, nodeName: '동작대교남단(미정차)', lat: null, lon: null, remainSeatCnt: 0, congestion: 3, dir: '0', plateNo: '인천70바4566', lastBusYn: '1', lowFloor: true, busId: '7014566', pathSeq: 101 },
      { vehicleNo: '인천70바4560', nodeId: '31008', nodeOrd: 3, nodeName: '양재역.서초문화예술회관(중)', lat: null, lon: null, remainSeatCnt: 255, congestion: 255, dir: '1', plateNo: '인천70바4560', lastBusYn: '0', lowFloor: false, busId: '7014560', pathSeq: 35 },
    ],
  };
  const incheonSnap = await fetchLiveBusLocations('9500번', { relayUrl: RELAY, fetchImpl: async () => jsonResponse(incheonClientJson) });
  check(
    '5-15 인천 BIS(좌표 없음) 응답 → 좌표 없어도 버림 없이 스냅샷 · dir/nodeOrd/잔여좌석/혼잡도 유지 · source incheon_bis',
    incheonSnap !== null && incheonSnap.source === 'incheon_bis' && incheonSnap.buses.length === 3 &&
      incheonSnap.buses[0].lat === null && incheonSnap.buses[0].lon === null && incheonSnap.buses[0].dir === '0' && incheonSnap.buses[0].nodeOrd === 1 &&
      incheonSnap.buses[0].remainSeatCnt === 40 && incheonSnap.buses[0].congestion === null && incheonSnap.buses[0].lowFloor === false &&
      incheonSnap.buses[1].remainSeatCnt === 0 && incheonSnap.buses[1].congestion === 3 && incheonSnap.buses[1].lastBusYn === '1' &&
      seatBadgeText(incheonSnap.buses[0].remainSeatCnt) === '40석' && seatBadgeText(incheonSnap.buses[1].remainSeatCnt) === '만석' &&
      incheonSnap.buses[2].remainSeatCnt === null && seatBadgeText(incheonSnap.buses[2].remainSeatCnt) === '' &&
      incheonSnap.buses[0].carNo === '4574' && incheonSnap.buses[0].carLabel === '4574호',
    incheonSnap ? JSON.stringify(incheonSnap.buses.map((b) => [b.nodeOrd, b.dir, b.remainSeatCnt, b.congestion])) : 'null',
  );
  const noPosNoId = parseLiveBusResponse({ ok: true, buses: [{ vehicleNo: '인천70바9999' }] });
  check('5-16 좌표·정류소ID·정류소명 모두 없는 항목은 버린다(위치 없음) → 전부 무효면 null', noPosNoId === null);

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

  /* 인천 버스위치정보(좌표 없음 · DIRCD · LATEST_STOPSEQ) 매핑 */
  const incheonBus = (over = {}) => ({
    vehicleNo: '인천70바4574',
    nodeId: '166000209',
    nodeOrd: 1,
    nodeName: '',
    lat: null,
    lon: null,
    remainSeatCnt: 40,
    congestion: null,
    dir: '0',
    carNo: '4574',
    carLabel: '4574호',
    ...over,
  });
  // 상행 dir '0' · seq 10 = 계산주공아파트 → index 9
  const mSeqUp = mapBusToNodes(incheonBus({ nodeOrd: 10, nodeName: '계산주공아파트', nodeId: '166000999' }), upStops, downStops);
  check(
    '6-9 인천 BIS: 방향 0(상행)·정류소 순번 10·이름 일치 → 좌표 없이도 상행 index 9 · matchedBy seq · 잔여좌석 유지',
    upStops[9].name === '계산주공아파트' && mSeqUp.direction === 'up' && mSeqUp.nodeIndex === 9 && mSeqUp.stopIndex === 9 &&
      mSeqUp.matchedBy === 'seq' && mSeqUp.remainSeatCnt === 40,
    JSON.stringify({ dir: mSeqUp.direction, idx: mSeqUp.nodeIndex, stop: mSeqUp.stopIndex, by: mSeqUp.matchedBy }),
  );
  // 하행 dir '1' · seq 3 = 양재역.서초문화예술회관(중) → downStops index 2
  const mSeqDown = mapBusToNodes(incheonBus({ dir: '1', nodeOrd: 3, nodeName: downStops[2].name }), upStops, downStops);
  check(
    '6-10 인천 BIS: 방향 1(하행)·정류소 순번 3 → 하행 index 2 · matchedBy seq',
    mSeqDown.direction === 'down' && mSeqDown.nodeIndex === 2 && mSeqDown.matchedBy === 'seq',
    JSON.stringify({ dir: mSeqDown.direction, idx: mSeqDown.nodeIndex, by: mSeqDown.matchedBy }),
  );
  // dir '0' 인데 이름이 순번 자리와 다르면 순번을 믿지 않고, 힌트 방향 안에서 이름으로 찾는다 (부평역 = 상행 seq1·하행 마지막)
  const mHintName = mapBusToNodes(incheonBus({ dir: '0', nodeOrd: 10, nodeName: '부평역' }), upStops, downStops);
  const downBupyeong = downStops.findIndex((s) => s.name === '부평역');
  check(
    '6-11 인천 BIS: 순번과 이름이 다르면 이름 매칭 + DIRCD 방향으로 한정 (부평역 → 하행이 아니라 상행 index 0)',
    downBupyeong > 0 && mHintName.direction === 'up' && mHintName.nodeIndex === 0 && mHintName.matchedBy === 'nodeName',
    JSON.stringify({ dir: mHintName.direction, idx: mHintName.nodeIndex, by: mHintName.matchedBy }),
  );
  // 하행 DIRCD 인데 인천 순번이 상행에 이어지는 번호(33…)로 오면(범위 밖) 이름으로 폴백
  const mContinued = mapBusToNodes(incheonBus({ dir: '1', nodeOrd: 34, nodeName: downStops[2].name }), upStops, downStops);
  check(
    '6-12 인천 BIS: 하행 순번이 범위 밖(33+)이어도 이름으로 하행 index 2 매핑',
    mContinued.direction === 'down' && mContinued.nodeIndex === 2 && mContinued.matchedBy === 'nodeName',
    JSON.stringify({ dir: mContinued.direction, idx: mContinued.nodeIndex, by: mContinued.matchedBy }),
  );
  // 순번 0(기점 출발 전) · 이름 없음 → 방향 첫 노드
  const mBeforeStart = mapBusToNodes(incheonBus({ dir: '0', nodeOrd: 0, nodeId: '1630032100', nodeName: '' }), upStops, downStops);
  check(
    '6-13 인천 BIS: 순번 0(기점 출발 전 · 이름 없음) → 상행 첫 노드 index 0 · matchedBy seq',
    mBeforeStart.direction === 'up' && mBeforeStart.nodeIndex === 0 && mBeforeStart.matchedBy === 'seq',
    JSON.stringify({ dir: mBeforeStart.direction, idx: mBeforeStart.nodeIndex, by: mBeforeStart.matchedBy }),
  );
  // 위치를 전혀 붙일 수 없는 인천 버스(순번 범위 밖 + 이름 없음) → unmatched
  const mNoPos = mapBusToNodes(incheonBus({ dir: '1', nodeOrd: 999, nodeId: '1', nodeName: '' }), upStops, downStops);
  check('6-14 붙일 수 없는 인천 버스(순번 범위 밖·이름 없음) → direction/nodeIndex null', mNoPos.direction === null && mNoPos.nodeIndex === null && mNoPos.matchedBy === null, JSON.stringify({ dir: mNoPos.direction }));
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
    resLive !== null && oncomingVoiceText(resLive) === `전방 1킬로, 반대편 ${trip.car} ${trip.driver} 기사님이십니다.` && /^🤝 전방 약 \d+\.\d+km · \d{4}호 .+ 기사님$/.test(oncomingChipText(resLive)),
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
    '8-2 RoutePage: 실시간 응답이 차량 0대·미매핑이면 기존 시간표 추정으로 조용히 폴백',
    /const hasLiveSnapshot = Boolean\(liveSnapshot && liveSnapshot\.route === route\);/.test(page) &&
      /const isLiveBis = hasLiveSnapshot && liveActiveBuses\.length > 0;/.test(page) &&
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
  // 네이버 노선표 버튼: 모바일은 m.map.naver.com/bus/lane?busID=… 로 노선도가 바로 열리고, PC 는 기존 주소
  check(
    '8-9 네이버 노선표 URL: 4개 노선 실제 busID(21152·21130·21170·21257) · 모바일=m.map bus/lane?busID= · PC=map.naver.com/p/bus/bus-route',
    buildNaverRouteUrl('9500번', { mobile: false }) === 'https://map.naver.com/p/bus/bus-route/-/bus-route/21152' &&
      buildNaverRouteUrl('9500번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21152' &&
      buildNaverRouteUrl('1000번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21130' &&
      buildNaverRouteUrl('1400번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21170' &&
      buildNaverRouteUrl('1500번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21257' &&
      buildNaverRouteUrl('1500', { mobile: false }) === 'https://map.naver.com/p/bus/bus-route/-/bus-route/21257',
  );
  check(
    '8-10 모바일 기기 판별: Android·iPhone UA → true, PC UA → false · UA 위장 웹뷰도 힌트로 보강',
    isMobileMapUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36') === true &&
      isMobileMapUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1') === true &&
      isMobileMapUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36') === false &&
      // UA 가 PC로 위장된 인앱 웹뷰: 좁은 화면 + 터치/coarse 포인터로 모바일 판정
      isMobileMapHints({ width: 412, coarse: true, touch: true }) === true &&
      isMobileMapHints({ width: 412, coarse: false, noHover: false, touch: true }) === true &&
      isMobileMapHints({ uaDataMobile: true, width: 1920 }) === true &&
      // 데스크톱(넓은 화면·마우스)은 false
      isMobileMapHints({ width: 1920, coarse: false, noHover: false, touch: false }) === false &&
      isMobileMapHints({ width: 1920, coarse: false, noHover: false, touch: true }) === false &&
      isMobileMapHints({ width: 800, coarse: false, noHover: false, touch: false }) === false,
  );
  // 네이버 지도 CCTV 레이어 바로가기: 검증한 URL 형식(c={lon},{lat},zoom,0,0,0,cdh) · 좌표 유효할 때만
  const cctvOk = buildNaverCctvUrl(37.491183, 126.725309);
  check(
    '8-14 CCTV 좌표 URL: https://map.naver.com/p?c={경도},{위도},16,0,0,0,cdh (좌표 순서 lon,lat·CCTV 레이어 c 플래그)',
    cctvOk === 'https://map.naver.com/p?c=126.725309,37.491183,16,0,0,0,cdh' &&
      buildNaverCctvUrl(NaN, 126.7) === null &&
      buildNaverCctvUrl(0, 0) === null &&
      isValidMapCoord(37.5, 126.7) === true && isValidMapCoord(40, 126.7) === false,
    `url=${cctvOk}`,
  );
  // 노선 전체 CCTV 링크: PC=전체 노선이 들어오는 줌 + CCTV 레이어 ON, 모바일=m.map 노선 지도 펼침(#mapExtend)
  const b9500 = getNaverRouteBounds('9500번');
  const b1000 = getNaverRouteBounds('1000번');
  const b1400 = getNaverRouteBounds('1400번');
  const b1500 = getNaverRouteBounds('1500번');
  const cctv9500pc = buildNaverRouteCctvUrl('9500번', { mobile: false, viewportWidth: 1920, viewportHeight: 1080 });
  const cctv9500wide = buildNaverRouteCctvUrl('9500번', { mobile: false, viewportWidth: 1280, viewportHeight: 800 });
  const cctv1500pc = buildNaverRouteCctvUrl('1500번', { mobile: false, viewportWidth: 1920, viewportHeight: 1080 });
  check(
    '8-16 노선 전체 CCTV PC: 중심좌표+전체 노선 줌(11~13)+CCTV 레이어 cdh · 4개 노선 모두 m.map #mapExtend 모바일 링크',
    !!b9500 && !!b1000 && !!b1400 && !!b1500 &&
      Math.abs(b9500.centerLat - 37.530207) < 1e-6 && Math.abs(b9500.centerLng - 126.8797635) < 1e-6 &&
      naverRouteMapZoom(b9500, { viewportWidth: 1920, viewportHeight: 1080 }) === 12 &&
      naverRouteMapZoom(b9500, { viewportWidth: 1280, viewportHeight: 800 }) === 11 &&
      cctv9500pc === 'https://map.naver.com/p?c=126.879763,37.530207,12,0,0,0,cdh' &&
      cctv9500wide === 'https://map.naver.com/p?c=126.879763,37.530207,11,0,0,0,cdh' &&
      cctv1500pc === 'https://map.naver.com/p?c=126.823294,37.540041,13,0,0,0,cdh' &&
      buildNaverRouteCctvUrl('9500번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21152#mapExtend' &&
      buildNaverRouteCctvUrl('1000번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21130#mapExtend' &&
      buildNaverRouteCctvUrl('1400번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21170#mapExtend' &&
      buildNaverRouteCctvUrl('1500번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21257#mapExtend' &&
      buildNaverRouteCctvUrl('9999번', { mobile: false }) === null,
    `pc9500=${cctv9500pc} wide=${cctv9500wide} pc1500=${cctv1500pc}`,
  );
  check(
    '8-17 정류장 검색 링크도 모바일=m.map /search?query=… · PC=map.naver.com/p/search/…',
    buildNaverStopUrl({ name: '부평역' }, { mobile: true }) === 'https://m.map.naver.com/search?query=%EB%B6%80%ED%8F%89%EC%97%AD' &&
      buildNaverStopUrl({ name: '부평역' }, { mobile: false }) === 'https://map.naver.com/p/search/%EB%B6%80%ED%8F%89%EC%97%AD' &&
      buildNaverRouteUrl('9999번', { mobile: true }) === 'https://m.map.naver.com/search?query=9999%EB%B2%88%EB%B2%84%EC%8A%A4' &&
      buildNaverRouteUrl('9999번', { mobile: false }) === 'https://map.naver.com/p/search/9999%EB%B2%88%EB%B2%84%EC%8A%A4',
  );
  check(
    '8-15 정류장 안내 CCTV 버튼: 전체 노선 · CCTV(.cctv-btn) · 새 탭(target=_blank rel=noopener noreferrer) · 클릭 시점 재판별 · 외부 네이버 노선표 버튼 없음(v47)',
    /className="cctv-btn"/.test(page) && /href=\{cctvUrl\}/.test(page) && /target="_blank"/.test(page) && /rel="noopener noreferrer"/.test(page) && /cctvUrl && \(/.test(page) && /buildNaverRouteCctvUrl\(route\)/.test(page) && /전체 노선 · CCTV/.test(page) &&
      !/buildNaverRouteUrl/.test(page) && !/네이버 노선표/.test(page) && !/btn-naver/.test(page) &&
      /openNaverLink\(e, buildNaverRouteCctvUrl\(route\)\)/.test(page),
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
