// 서울시 TOPIS 실시간 돌발정보(OA-13315) + 안드로이드 네이버지도 앱 직행 단위 테스트
// 실행: npm run test:seoul-incidents  (node scripts/test-seoul-incidents.mjs)
// - supabase/functions/seoul-incidents/index.ts: EPSG:5181→WGS84 변환·유형 라벨·시간/엔티티 정제·
//   JSON/XML 파서·INFO-200 빈 목록·캐시·CORS·응답에 키 비노출
// - src/lib/seoulIncidentsClient.ts: 응답 파싱·노선 상·하행 경로 300m 필터(양방향)·표시 문구·실패 시 null
// - src/lib/busApi.ts: 안드로이드 intent://bus?…&bus_id=…(scheme=nmap) + S.browser_fallback_url,
//   iOS/PC 기존 주소 유지
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-seoul');
rmSync(tempDir, { recursive: true, force: true });
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('supabase/functions/seoul-incidents/index.ts')}';`,
    `export * from '${join('src/lib/seoulIncidentsClient.ts')}';`,
    `export { buildNaverRouteUrl, buildNaverCctvUrl, buildNaverRouteCctvUrl, buildNaverStopUrl, isMobileMapUserAgent, isAndroidMapUserAgent, buildNaverAndroidAppIntent, buildNaverBusAppIntent, NAVER_MAP_APP_ANDROID_PACKAGE, NAVER_MAP_APP_NAME } from '${join('src/lib/busApi.ts')}';`,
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

const mod = await import(pathToFileURL(outFile).href);
const {
  tmToWgs84,
  mapAccTypeLabel,
  toKstIso,
  cleanAccInfo,
  normalizeIncident,
  parseAccInfoJson,
  parseAccInfoXml,
  fetchSeoulIncidentsFromUpstream: fetchUpstreamIncidents,
  handler,
  clearIncidentsCache,
  peekIncidentsCache,
  CACHE_TTL_MS,
  activeSeoulIncidents,
  filterIncidentsNearRoute,
  filterIncidentsNearRoutes,
  distancePointToSegmentMeters,
  distanceToPolylineMeters,
  SEOUL_INCIDENTS_ROUTE_RADIUS_M,
  incidentShortTitle,
  incidentBannerText,
  parseSeoulIncidentsResponse,
  fetchSeoulIncidents,
  incidentChipText,
  incidentChipSeverity,
  formatIncidentTime,
  formatIncidentEnd,
  SEOUL_INCIDENTS_DEFAULT_URL,
  getSeoulIncidentsUrl,
  normalizeIncidentsUrl,
  buildNaverRouteUrl,
  buildNaverCctvUrl,
  buildNaverRouteCctvUrl,
  buildNaverStopUrl,
  isMobileMapUserAgent,
  isAndroidMapUserAgent,
  buildNaverAndroidAppIntent,
  buildNaverBusAppIntent,
  NAVER_MAP_APP_ANDROID_PACKAGE,
  NAVER_MAP_APP_NAME,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
function near(a, b, tol) {
  return Math.abs(a - b) <= tol;
}

/* ─────────────────────────────────────────────────────────────
 * 1. 좌표 변환 (EPSG:5181 중부원점 GRS80 TM → WGS84)
 * ───────────────────────────────────────────────────────────── */
{
  // 알려진 실제 값: 청계광장 일대 (198481.948238959, 452136.8686872072) ≈ (37.5688, 126.9829)
  const cheonggye = tmToWgs84(198481.948238959, 452136.8686872072);
  check(
    '1-1 청계광장 TM 좌표 → WGS84 (37.5688, 126.9829) ±0.001°',
    cheonggye !== null && near(cheonggye.lat, 37.5688, 0.001) && near(cheonggye.lon, 126.9829, 0.001),
    cheonggye ? `${cheonggye.lat.toFixed(6)}, ${cheonggye.lon.toFixed(6)}` : 'null',
  );
  // 서울시청 부근 (197990, 451880) ≈ (37.566, 126.977)
  const cityHall = tmToWgs84(197990, 451880);
  check(
    '1-2 서울시청 TM 좌표 → WGS84 (37.566, 126.977) ±0.003°',
    cityHall !== null && near(cityHall.lat, 37.566, 0.003) && near(cityHall.lon, 126.977, 0.003),
    cityHall ? `${cityHall.lat.toFixed(6)}, ${cityHall.lon.toFixed(6)}` : 'null',
  );
  check(
    '1-3 잘못된 좌표(0,0 · NaN · 서울 밖) → null',
    tmToWgs84(0, 0) === null && tmToWgs84(NaN, 452000) === null && tmToWgs84(100000, 100000) === null,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 2. 유형 코드 라벨
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '2-1 유형 라벨: A01/A03 사고·A02 고장·A04 공사·A05 낙하물·A09 기상·A10(10B*) 집회·행사·미지 코드 돌발',
    mapAccTypeLabel('A01') === '사고' &&
      mapAccTypeLabel('A03') === '사고' &&
      mapAccTypeLabel('A02') === '고장' &&
      mapAccTypeLabel('A04') === '공사' &&
      mapAccTypeLabel('A05') === '낙하물' &&
      mapAccTypeLabel('A09') === '기상' &&
      mapAccTypeLabel('A10') === '집회·행사' &&
      mapAccTypeLabel('A10', '10B02') === '집회·행사' &&
      mapAccTypeLabel('', '10B03') === '집회·행사' &&
      mapAccTypeLabel('A11') === '돌발' &&
      mapAccTypeLabel('ZZZ') === '돌발' &&
      mapAccTypeLabel(null) === '돌발',
    `${mapAccTypeLabel('A01')}|${mapAccTypeLabel('A02')}|${mapAccTypeLabel('A04')}|${mapAccTypeLabel('A09')}|${mapAccTypeLabel('A10', '10B02')}|${mapAccTypeLabel('A11')}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 3. 시간 · 엔티티 정제
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '3-1 occr_date+occr_time(HHMM/HHMMSS) → KST ISO(+09:00) · 형식 오류는 null',
    toKstIso('20270101', '0830') === '2027-01-01T08:30:00+09:00' &&
      toKstIso('20261108', '220000') === '2026-11-08T22:00:00+09:00' &&
      toKstIso('2027-01-01', '0830') === null &&
      toKstIso('20270101', '') === null &&
      toKstIso('20271301', '0830') === null &&
      toKstIso('20270101', '2560') === null &&
      toKstIso('20270231', '0830') === null,
    toKstIso('20270101', '0830'),
  );
  const cleaned = cleanAccInfo('[통제] 청계천로 행사 &#13;(토) 14:00 &lt;양방향&gt;<br/>문의 &amp; 안내');
  check(
    '3-2 acc_info 엔티티·태그 제거 후 한 줄 정리',
    cleaned === '[통제] 청계천로 행사 (토) 14:00 <양방향> 문의 & 안내' && cleanAccInfo('') === '' && cleanAccInfo(null) === '',
    cleaned,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 4. 업스트림 파서 (JSON·XML) · 정규화
 * ───────────────────────────────────────────────────────────── */
const sampleJson = {
  AccInfo: {
    list_total_count: 2,
    RESULT: { CODE: 'INFO-000', MESSAGE: '정상 처리되었습니다' },
    row: [
      {
        acc_id: '1107886',
        occr_date: '20261107',
        occr_time: '1400',
        exp_clr_date: '20261108',
        exp_clr_time: '220000',
        acc_type: 'A10',
        acc_dtype: '10B03',
        grs80tm_x: '198481.948238959',
        grs80tm_y: '452136.8686872072',
        acc_info: '[통제] 청계천로 차 없는 거리 행사(청계광장~삼일교, 양방향) &#13;(토) 14:00 ~ (일) 22:00',
        acc_road_code: '1234',
      },
      {
        acc_id: '9',
        occr_date: '20261107',
        occr_time: '0900',
        acc_type: 'A01',
        acc_dtype: '01B01',
        grs80tm_x: '198000',
        grs80tm_y: '452000',
        acc_info: '추돌사고',
      },
    ],
  },
};
{
  const parsed = parseAccInfoJson(sampleJson);
  const items = parsed.ok ? parsed.rows.map((r) => normalizeIncident(r)) : [];
  check(
    '4-1 JSON 봉투 파싱 · list_total_count · normalizeIncident 2건',
    parsed.ok && parsed.totalCount === 2 && items.length === 2 && items[0].id === '1107886' && items[0].typeLabel === '집회·행사' &&
      items[0].startedAt === '2026-11-07T14:00:00+09:00' && items[0].expectedEndAt === '2026-11-08T22:00:00+09:00' &&
      near(items[0].lat, 37.5688, 0.001) && near(items[0].lon, 126.9829, 0.001) &&
      items[0].title.startsWith('[통제] 청계천로') && !items[0].title.includes('\n'),
    items[0] ? JSON.stringify(items[0]) : 'none',
  );
  check(
    '4-2 INFO-200(해당하는 데이터가 없습니다) → 오류 아님 · 빈 목록 신호',
    (() => {
      const r = parseAccInfoJson({ AccInfo: { RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } } });
      return r.ok === false && r.status === 'empty';
    })(),
  );
  check(
    '4-3 인증키 오류(INFO-100)·서버 오류(ERROR-500) → 오류 코드 전달',
    (() => {
      const a = parseAccInfoJson({ AccInfo: { RESULT: { CODE: 'INFO-100', MESSAGE: '인증키가 유효하지 않습니다.' } } });
      const b = parseAccInfoJson({ AccInfo: { RESULT: { CODE: 'ERROR-500', MESSAGE: '서버 오류입니다.' } } });
      return !a.ok && a.status === 'error' && a.code === 'INFO-100' && !b.ok && b.status === 'error' && b.code === 'ERROR-500';
    })(),
  );
  check(
    '4-4 row 단건(객체)도 배열로 · 잘못된 응답은 오류',
    (() => {
      const one = parseAccInfoJson({ AccInfo: { list_total_count: 1, RESULT: { CODE: 'INFO-000' }, row: sampleJson.AccInfo.row[0] } });
      const bad = parseAccInfoJson({ nope: true });
      return one.ok && one.rows.length === 1 && !bad.ok && bad.status === 'error';
    })(),
  );

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><AccInfo><list_total_count>1</list_total_count>' +
    '<RESULT><CODE>INFO-000</CODE><MESSAGE>정상 처리되었습니다</MESSAGE></RESULT>' +
    '<row><acc_id>5</acc_id><occr_date>20270101</occr_date><occr_time>0830</occr_time><acc_type>A04</acc_type>' +
    '<acc_dtype>04B02</acc_dtype><grs80tm_x>198481.9</grs80tm_x><grs80tm_y>452136.8</grs80tm_y>' +
    '<acc_info>도로 공사 &amp; 보수</acc_info></row></AccInfo>';
  const px = parseAccInfoXml(xml);
  const xi = px.ok ? normalizeIncident(px.rows[0]) : null;
  check(
    '4-5 XML 폴백 파싱(INFO-000) · 엔티티 복원',
    px.ok && px.totalCount === 1 && xi && xi.id === '5' && xi.typeLabel === '공사' && xi.title === '도로 공사 & 보수' && near(xi.lat, 37.5688, 0.001),
    xi ? JSON.stringify(xi) : 'none',
  );
  check(
    '4-6 XML INFO-200 → 빈 목록 · ERROR 코드 → 오류',
    (() => {
      const empty = parseAccInfoXml('<AccInfo><RESULT><CODE>INFO-200</CODE></RESULT></AccInfo>');
      const err = parseAccInfoXml('<AccInfo><RESULT><CODE>ERROR-500</CODE><MESSAGE>x</MESSAGE></RESULT></AccInfo>');
      return empty.ok === false && empty.status === 'empty' && !err.ok && err.status === 'error' && err.code === 'ERROR-500';
    })(),
  );

  // 종료 예정이 시작보다 앞서면 비움 · 서울 밖 좌표는 null · id 없으면 제외
  const weird = normalizeIncident({
    acc_id: '77',
    occr_date: '20270101',
    occr_time: '1000',
    exp_clr_date: '20270101',
    exp_clr_time: '0900',
    acc_type: 'A02',
    grs80tm_x: '100000',
    grs80tm_y: '100000',
    acc_info: '고장',
  });
  check(
    '4-7 종료<시작 → expectedEndAt null · 서울 밖 좌표 → lat/lon null',
    weird && weird.expectedEndAt === null && weird.lat === null && weird.lon === null && weird.typeLabel === '고장' &&
      normalizeIncident({ acc_id: '', acc_info: 'x' }) === null &&
      normalizeIncident({ acc_id: '1', acc_type: '', acc_info: '' }) === null,
    weird ? JSON.stringify(weird) : 'null',
  );
}

/* ─────────────────────────────────────────────────────────────
 * 5. 업스트림 호출 · 핸들러(캐시·CORS·INFO-200·키 비노출)
 * ───────────────────────────────────────────────────────────── */
{
  const realFetch = globalThis.fetch;
  const FAKE_KEY = 'TESTKEY-1234567890abcdef';
  try {
    // 5-1 fetchSeoulIncidents: JSON 실패(HTML) → XML 폴백 성공
    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('/json/')) return new Response('<html>no</html>', { status: 200 });
      return new Response(
        '<AccInfo><list_total_count>1</list_total_count><RESULT><CODE>INFO-000</CODE></RESULT><row>' +
          '<acc_id>5</acc_id><occr_date>20270101</occr_date><occr_time>0830</occr_time><acc_type>A04</acc_type>' +
          '<grs80tm_x>198481.9</grs80tm_x><grs80tm_y>452136.8</grs80tm_y><acc_info>공사</acc_info></row></AccInfo>',
        { status: 200 },
      );
    };
    const fx = await fetchUpstreamIncidents(FAKE_KEY, ['http://example.invalid:8088']);
    check(
      '5-1 JSON 실패 시 XML 폴백 · URL 경로는 {KEY}/{format}/AccInfo/1/1000/',
      fx.ok === true && fx.incidents.length === 1 && calls.length === 2 &&
        calls[0] === `http://example.invalid:8088/${FAKE_KEY}/json/AccInfo/1/1000/` &&
        calls[1] === `http://example.invalid:8088/${FAKE_KEY}/xml/AccInfo/1/1000/`,
      calls.length,
    );

    // 5-2 INFO-200 → 빈 목록 성공
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ AccInfo: { RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } } }), { status: 200 });
    const empty = await fetchUpstreamIncidents(FAKE_KEY, ['http://example.invalid:8088']);
    check('5-2 INFO-200 → ok:true, incidents:[] (오류 아님)', empty.ok === true && empty.incidents.length === 0 && empty.totalCount === 0);

    // 5-3 키 없음 → NO_API_KEY
    const noKey = await fetchUpstreamIncidents('', ['http://example.invalid:8088']);
    check('5-3 API 키 미설정 → NO_API_KEY 오류', noKey.ok === false && noKey.code === 'NO_API_KEY');

    // 5-4 인증키 오류는 재시도 없이 오류 반환
    let authCalls = 0;
    globalThis.fetch = async () => {
      authCalls += 1;
      return new Response(JSON.stringify({ AccInfo: { RESULT: { CODE: 'INFO-100', MESSAGE: '인증키가 유효하지 않습니다.' } } }), { status: 200 });
    };
    const auth = await fetchUpstreamIncidents(FAKE_KEY, ['http://example.invalid:8088']);
    check('5-4 INFO-100 → 오류 즉시 반환(다른 형식 재시도 없음)', auth.ok === false && auth.code === 'INFO-100' && authCalls === 1, `calls=${authCalls}`);

    // 5-5 handler: Deno.env 대체 · CORS · 캐시 · 응답에 키 비노출
    globalThis.Deno = { env: { get: (k) => (k === 'SEOUL_OPEN_API_KEY' ? FAKE_KEY : '') } };
    clearIncidentsCache();
    let handlerCalls = 0;
    globalThis.fetch = async () => {
      handlerCalls += 1;
      return new Response(JSON.stringify(sampleJson), { status: 200 });
    };
    const opt = await handler(new Request('https://x.test/functions/v1/seoul-incidents', { method: 'OPTIONS', headers: { Origin: 'https://songjunsuk.github.io' } }));
    check(
      '5-5 OPTIONS 204 · 허용 Origin 만 ACAO',
      opt.status === 204 && opt.headers.get('Access-Control-Allow-Origin') === 'https://songjunsuk.github.io' &&
        (await handler(new Request('https://x.test/f', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }))).headers.get('Access-Control-Allow-Origin') === null,
    );
    const r1 = await handler(new Request('https://x.test/functions/v1/seoul-incidents', { headers: { Origin: 'https://songjunsuk.github.io' } }));
    const b1Text = await r1.text();
    const b1 = JSON.parse(b1Text);
    const r2 = await handler(new Request('https://x.test/functions/v1/seoul-incidents'));
    const b2 = await r2.json();
    check(
      '5-6 GET 200 · source/updatedAt/totalCount/incidents 스키마 · ACAO',
      r1.status === 200 && r1.headers.get('Access-Control-Allow-Origin') === 'https://songjunsuk.github.io' &&
        b1.ok === true && b1.source === 'seoul_topis' && typeof b1.updatedAt === 'string' && b1.totalCount === 2 &&
        Array.isArray(b1.incidents) && b1.incidents.length === 2 &&
        ['id', 'typeCode', 'typeLabel', 'title', 'startedAt', 'expectedEndAt', 'lat', 'lon'].every((k) => k in b1.incidents[0]),
      JSON.stringify(Object.keys(b1)),
    );
    check('5-7 60초 인메모리 캐시 — 두 번째 요청 cached:true · 업스트림 1회만', b2.cached === true && handlerCalls === 1 && CACHE_TTL_MS === 60000 && peekIncidentsCache() !== null, `upstream=${handlerCalls}`);
    check('5-8 응답 본문·헤더에 API 키 노출 없음', !b1Text.includes(FAKE_KEY) && !JSON.stringify([...r1.headers]).includes(FAKE_KEY));

    // 5-9 handler INFO-200 → 200 + 빈 목록
    clearIncidentsCache();
    globalThis.fetch = async () => new Response(JSON.stringify({ AccInfo: { RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } } }), { status: 200 });
    const r3 = await handler(new Request('https://x.test/f', { method: 'GET' }));
    const b3 = await r3.json();
    check('5-9 핸들러 INFO-200 → HTTP 200 · ok:true · incidents:[]', r3.status === 200 && b3.ok === true && b3.totalCount === 0 && Array.isArray(b3.incidents) && b3.incidents.length === 0, JSON.stringify(b3));

    // 5-10 handler 업스트림 오류 → 502 ok:false
    clearIncidentsCache();
    globalThis.fetch = async () => new Response(JSON.stringify({ AccInfo: { RESULT: { CODE: 'ERROR-500', MESSAGE: '서버 오류' } } }), { status: 200 });
    const r4 = await handler(new Request('https://x.test/f', { method: 'GET' }));
    const b4 = await r4.json();
    check('5-10 업스트림 오류 → HTTP 502 · ok:false · code 전달', r4.status === 502 && b4.ok === false && b4.code === 'ERROR-500', `${r4.status} ${b4.code}`);

    // 5-11 POST → 405
    const r5 = await handler(new Request('https://x.test/f', { method: 'POST' }));
    check('5-11 GET 외 메서드 → 405', r5.status === 405);
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.Deno;
    clearIncidentsCache();
  }
}

/* ─────────────────────────────────────────────────────────────
 * 6. 클라이언트 — 노선 상·하행 경로 300m 필터 · 응답 파싱 · 표시 문구
 * ───────────────────────────────────────────────────────────── */
{
  const routeDir = path.join(root, 'public/routes-nav');
  const poly9500Up = JSON.parse(readFileSync(path.join(routeDir, '9500-up.json'), 'utf8')).polyline;
  const poly9500Down = JSON.parse(readFileSync(path.join(routeDir, '9500-down.json'), 'utf8')).polyline;
  const mk = (id, lat, lon, typeLabel = '공사', title = '돌발') => ({
    id, typeCode: 'A04', typeLabel, title, startedAt: null, expectedEndAt: null, lat, lon,
  });

  // 6-2 반경 상수·거리 함수
  const mLon = (m) => 127.0 + m / (111320 * Math.cos((37.505 * Math.PI) / 180));
  check(
    '6-2 노선 경로 반경 상수 = 300m(600m보다 정밀) · 점-선분/폴리라인 최단 거리 계산',
    SEOUL_INCIDENTS_ROUTE_RADIUS_M === 300 &&
      near(distancePointToSegmentMeters(37.505, mLon(250), 37.5, 127.0, 37.51, 127.0), 250, 1) &&
      near(distanceToPolylineMeters(37.505672, 127.003631, poly9500Up), 1, 20) &&
      distanceToPolylineMeters(37.550975, 126.991126, poly9500Up) > 3000,
    `radius=${SEOUL_INCIDENTS_ROUTE_RADIUS_M}`,
  );

  // 6-3 실제 9500번 경로(상·하행 양방향): 경로 위 돌발만 포함 · 탄천나들목·남산·인천은 자동 제외
  const onRouteUp = mk('on-up', 37.505672, 127.003631, '공사', '고속터미널 앞 공사');
  const onRouteDownOnly = mk('on-down', 37.502892, 126.993629, '사고', '하행 전용 구간 사고');
  const namsan = mk('namsan', 37.550975, 126.991126, '돌발', '남산 해돋이 행사 관련 버스 임시우회');
  const tancheon = mk('tancheon', 37.51, 127.065, '공사', '탄천나들목 및 봉은교 구조개선공사');
  const incheon = mk('incheon', 37.49, 126.72, '공사', '인천 부평 공사');
  const union = filterIncidentsNearRoutes([namsan, tancheon, incheon, onRouteDownOnly, onRouteUp], [poly9500Up, poly9500Down]);
  check(
    '6-3 [실경로] 상행·하행 양방향 300m 안 돌발만 표시 · 탄천나들목·남산·인천은 자동 제외 · 가까운 순 정렬',
    union.length === 2 && union[0].incident.id === 'on-down' && union[1].incident.id === 'on-up' &&
      union[0].distanceM <= union[1].distanceM && union[1].distanceM <= 20 &&
      !union.some((h) => ['namsan', 'tancheon', 'incheon'].includes(h.incident.id)),
    union.map((h) => `${h.incident.id}:${h.distanceM.toFixed(0)}m`).join(', '),
  );

  // 6-4 하행에만 붙은 구간: 상행 단독이면 제외, 양방향 합치면 포함
  check(
    '6-4 양방향 필터: 하행 전용 구간 돌발은 상행 단독으로는 제외되고 상·하행 합치면 포함',
    filterIncidentsNearRoute([onRouteDownOnly], poly9500Up).length === 0 &&
      filterIncidentsNearRoute([onRouteDownOnly], poly9500Down).length === 1 &&
      filterIncidentsNearRoutes([onRouteDownOnly], [poly9500Up, poly9500Down]).length === 1,
  );

  // 6-5 반경 경계: 290m 포함 · 310m 제외 · radiusM 인자로 조절 가능
  const b290 = mk('b-290', 37.505, mLon(290));
  const b310 = mk('b-310', 37.505, mLon(310));
  const seg = [[37.5, 127.0], [37.51, 127.0]];
  check(
    '6-5 반경 경계: 290m 포함 · 310m 제외 · radiusM 인자로 조절 가능',
    filterIncidentsNearRoute([b290], seg).length === 1 &&
      filterIncidentsNearRoute([b310], seg).length === 0 &&
      filterIncidentsNearRoute([b310], seg, 350).length === 1,
  );

  // 6-6 0건·종료·좌표 없음·id 없음 → 제외(배너·배지 자동 숨김) · null/배열 아님 안전
  const noCoord = mk('nocoord', null, null);
  check(
    '6-6 0건·종료로 빠짐·좌표 없음·id 없음 → 제외되어 빈 목록(배너·배지 자동으로 사라짐) · null/배열 아님 안전',
    filterIncidentsNearRoutes([], [poly9500Up]).length === 0 &&
      filterIncidentsNearRoutes(null, [poly9500Up]).length === 0 &&
      filterIncidentsNearRoutes([onRouteUp], []).length === 0 &&
      filterIncidentsNearRoutes([onRouteUp], null).length === 0 &&
      filterIncidentsNearRoutes([onRouteUp, noCoord, { ...onRouteUp, id: '' }], [poly9500Up, poly9500Down]).length === 1,
  );
  check(
    '6-6b activeSeoulIncidents: id 없는 항목만 거르고 나머지는 그대로 유지',
    activeSeoulIncidents([{ ...onRouteUp, id: '' }, null, onRouteUp, undefined]).length === 1 &&
      activeSeoulIncidents(null).length === 0 && activeSeoulIncidents(undefined).length === 0,
  );

  // 6-7 응답 파싱
  const good = parseSeoulIncidentsResponse({
    ok: true,
    source: 'seoul_topis',
    updatedAt: '2027-01-01T00:00:00.000Z',
    totalCount: 1,
    incidents: [{ id: '1071788', typeCode: 'A04', typeLabel: '공사', title: '공사', startedAt: null, expectedEndAt: null, lat: 37.5, lon: 127.0 }],
  });
  check(
    '6-7 응답 정규화 · ok:false/배열 아님/항목 무효 거부',
    good !== null && good.incidents.length === 1 && good.incidents[0].id === '1071788' && good.totalCount === 1 &&
      parseSeoulIncidentsResponse({ ok: false, error: 'x' }) === null &&
      parseSeoulIncidentsResponse({ ok: true }) === null &&
      parseSeoulIncidentsResponse(null) === null &&
      parseSeoulIncidentsResponse({ ok: true, incidents: [{ id: '', title: 'x' }, { id: 'a', typeCode: 'A04', title: '' }] })?.incidents.length === 1,
  );

  // 6-8 fetchSeoulIncidents 실패 처리
  const jsonOk = async () =>
    new Response(JSON.stringify({ ok: true, updatedAt: '2027-01-01T00:00:00.000Z', totalCount: 0, incidents: [] }), { status: 200 });
  let calledUrl = '';
  const snapOk = await fetchSeoulIncidents({ url: SEOUL_INCIDENTS_DEFAULT_URL, fetchImpl: async (u) => { calledUrl = String(u); return jsonOk(); } });
  const snap500 = await fetchSeoulIncidents({ url: SEOUL_INCIDENTS_DEFAULT_URL, fetchImpl: async () => new Response('no', { status: 500 }) });
  const snapBad = await fetchSeoulIncidents({ url: SEOUL_INCIDENTS_DEFAULT_URL, fetchImpl: async () => new Response('<html>', { status: 200 }) });
  const snapThrow = await fetchSeoulIncidents({ url: SEOUL_INCIDENTS_DEFAULT_URL, fetchImpl: async () => { throw new Error('boom'); } });
  const t0 = Date.now();
  const snapTimeout = await fetchSeoulIncidents({
    url: SEOUL_INCIDENTS_DEFAULT_URL,
    timeoutMs: 25,
    fetchImpl: (_u, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))),
  });
  check(
    '6-8 fetchSeoulIncidents: 성공 스냅샷 · 500/비JSON/예외/타임아웃 → null(조용히 무시)',
    snapOk !== null && snapOk.incidents.length === 0 && calledUrl === SEOUL_INCIDENTS_DEFAULT_URL &&
      snap500 === null && snapBad === null && snapThrow === null && snapTimeout === null && Date.now() - t0 < 1000,
  );
  check(
    '6-9 중계 주소: 기본 Edge Function URL · normalize/get(env 없음 → 기본값)',
    SEOUL_INCIDENTS_DEFAULT_URL === 'https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/seoul-incidents' &&
      normalizeIncidentsUrl(' https://a.b/c/ ') === 'https://a.b/c' && normalizeIncidentsUrl('javascript:alert(1)') === '' &&
      getSeoulIncidentsUrl() === SEOUL_INCIDENTS_DEFAULT_URL,
  );

  // 6-10 표시 문구
  const now = new Date('2027-01-01T08:57:24+09:00');
  check(
    '6-10 배지 문구 · 심각도 · 종료 시각 표기(KST 오늘 HH:MM / 다른 날 M/D HH:MM)',
    incidentChipText(2) === '🚧 서울 돌발 2건' &&
      incidentChipSeverity([onRouteDownOnly]) === 'alert' &&
      incidentChipSeverity([onRouteUp]) === 'warn' &&
      incidentChipSeverity([namsan, onRouteUp]) === 'warn' &&
      formatIncidentTime('2027-01-01T09:00:00+09:00', now) === '09:00' &&
      formatIncidentTime('2027-01-02T22:00:00+09:00', now) === '1/2 22:00' &&
      formatIncidentTime(null, now) === '' && formatIncidentTime('not-a-date', now) === '' &&
      formatIncidentEnd('2027-01-01T09:00:00+09:00', now) === '~09:00' && formatIncidentEnd(null, now) === '',
    `${incidentChipText(2)}|${formatIncidentTime('2027-01-02T22:00:00+09:00', now)}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 6b. 기사 홈 배너 — 노선 상·하행 경로 300m 필터 · 짧은 제목 · 배너 문구
 * ───────────────────────────────────────────────────────────── */
{
  const routeDir = path.join(root, 'public/routes-nav');
  const poly9500Up = JSON.parse(readFileSync(path.join(routeDir, '9500-up.json'), 'utf8')).polyline;
  const poly9500Down = JSON.parse(readFileSync(path.join(routeDir, '9500-down.json'), 'utf8')).polyline;
  const nearUp = { id: 'up-hit', typeCode: 'A04', typeLabel: '공사', title: '상행 근처 공사', startedAt: null, expectedEndAt: null, lat: 37.505672, lon: 127.003631 };
  const nearDown = { id: 'down-hit', typeCode: 'A01', typeLabel: '사고', title: '하행 근처 사고', startedAt: null, expectedEndAt: null, lat: 37.502892, lon: 126.993629 };
  const farSeoulIncident = { id: 'namsan', typeCode: 'A11', typeLabel: '돌발', title: '남산 해돋이 행사 관련 버스 임시우회', startedAt: null, expectedEndAt: null, lat: 37.550975, lon: 126.991126 };
  const listed = filterIncidentsNearRoutes([nearUp, nearDown, farSeoulIncident], [poly9500Up, poly9500Down]).map((h) => h.incident);
  check(
    '6b-1 기사 홈 배너 목록: 내 노선 상·하행 경로 300m 안 돌발만(상행·하행 모두) · 먼 남산 돌발은 제외',
    listed.length === 2 && listed.map((i) => i.id).join(',') === 'down-hit,up-hit', listed.map((i) => i.id).join(','),
  );
  check(
    '6b-2 경로 밖·빈 입력 → 빈 배열 (배너 숨김)',
    filterIncidentsNearRoutes([farSeoulIncident], [poly9500Up, poly9500Down]).length === 0 &&
      filterIncidentsNearRoutes([], [poly9500Up, poly9500Down]).length === 0,
  );
  const liveTitle = '탄천나들목 및 봉은교 구조개선공사 -일시 : 26.4.7(화)10:00~27.2.28(일) 23:59 -장소 : 봉은교 -통제 : 양방향 전면통제';
  check(
    '6b-3 짧은 제목: 안내 꼬리(-일시/-장소/-통제) 제거 · 긴 제목은 24자에서 말줄임',
    incidentShortTitle(liveTitle) === '탄천나들목 및 봉은교 구조개선공사' &&
      incidentShortTitle('[통제] 청계천로 차 없는 거리 행사(청계광장~삼일교, 양방향) (토) 14:00 ~ (일) 22:00') === '[통제] 청계천로 차 없는 거리 행사' &&
      incidentShortTitle('가'.repeat(40)).length === 25 && incidentShortTitle('가'.repeat(40)).endsWith('…') &&
      incidentShortTitle('') === '',
    incidentShortTitle(liveTitle),
  );
  const twoIncidents = [{ ...nearUp, title: liveTitle, typeLabel: '공사' }, nearDown];
  check(
    '6b-4 배너 문구: "🚧 탄천나들목 및 봉은교 구조개선공사 외 1건" · 1건이면 외 N건 없음 · 유형 없으면 (유형)',
    incidentBannerText(twoIncidents) === '🚧 탄천나들목 및 봉은교 구조개선공사 외 1건' &&
      incidentBannerText([twoIncidents[0]]) === '🚧 탄천나들목 및 봉은교 구조개선공사' &&
      incidentBannerText([{ ...nearDown, title: '남산 해돋이 행사 관련 버스 임시우회', typeLabel: '돌발' }]) === '🚧 남산 해돋이 행사 관련 버스 임시우회 (돌발)' &&
      incidentBannerText([]) === '',
    incidentBannerText(twoIncidents),
  );
  const dispatch = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
  const bannerPage = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
  const bannerIdx = bannerPage.indexOf('seoul-banner-wrap');
  const navIdx = bannerPage.indexOf('<section className="card card-nav">');
  check(
    '6b-5 노선·내비 탭: 내비(card-nav) 위 앰버 한 줄 배너 · 내 노선 상·하행 경로 300m 필터 · 1건 이상일 때만 · 탭하면 유형·제목·예상 종료 시각 펼침 · 배차 탭에는 없음',
    bannerIdx > 0 && navIdx > bannerIdx &&
      !dispatch.includes('seoul-banner-wrap') && !dispatch.includes('seoulIncidentsClient') &&
      bannerPage.includes('filterIncidentsNearRoutes(seoulIncidents?.incidents ?? [], seoulRouteLines)') &&
      bannerPage.includes("['up', 'down'].map") && bannerPage.includes('routes-nav/${data.routeNumber}-${dir}.json') &&
      bannerPage.includes('{seoulIncidentList.length > 0 && (') && bannerPage.includes('incidentBannerText(seoulIncidentList)') &&
      bannerPage.includes('aria-expanded={seoulIncidentsOpen}') && bannerPage.includes('setSeoulIncidentsOpen((open) => !open)') &&
      bannerPage.includes('seoulIncidentList.map((incident)') && bannerPage.includes('{incident.typeLabel}') &&
      bannerPage.includes('{incident.title}') && bannerPage.includes('formatIncidentEnd(incident.expectedEndAt, now)') &&
      !bannerPage.includes('activeSeoulIncidents('),
  );
  const cssAll = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  check('6b-6 CSS: 서울 돌발 배너 앰버 톤(.seoul-banner)', /\.seoul-banner \{[\s\S]{0,300}background: var\(--amber-bg\)/.test(cssAll) && /\.seoul-banner-wrap/.test(cssAll));
}

/* ─────────────────────────────────────────────────────────────
 * 7. 안드로이드 네이버지도 앱 직행 (intent:// · scheme=nmap)
 * ───────────────────────────────────────────────────────────── */
{
  const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  check(
    '7-1 안드로이드 판별 · 기존 모바일 판별 유지',
    isAndroidMapUserAgent(ANDROID_UA) === true && isAndroidMapUserAgent(IPHONE_UA) === false &&
      isMobileMapUserAgent(ANDROID_UA) === true && isMobileMapUserAgent(IPHONE_UA) === true,
  );

  const expectedBusIntent =
    'intent://bus?appname=https%3A%2F%2Fsongjunsuk.github.io%2Fmanibus-webapp%2F&bus_id=21152' +
    '#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;' +
    'package=com.nhn.android.nmap;S.browser_fallback_url=https%3A%2F%2Fm.map.naver.com%2Fbus%2Flane%3FbusID%3D21152;end';
  const routeAndroid = buildNaverRouteUrl('9500번', { mobile: true, android: true });
  check(
    '7-2 안드로이드 노선표 버튼: intent://bus?appname=…&bus_id=21152#Intent;scheme=nmap;…package=com.nhn.android.nmap;S.browser_fallback_url=…(bus/lane?busID=21152);end',
    routeAndroid === expectedBusIntent &&
      routeAndroid.includes('scheme=nmap') && routeAndroid.includes('package=com.nhn.android.nmap') &&
      routeAndroid.includes('action=android.intent.action.VIEW') && routeAndroid.includes('category=android.intent.category.BROWSABLE') &&
      routeAndroid.includes('S.browser_fallback_url=https%3A%2F%2Fm.map.naver.com%2Fbus%2Flane%3FbusID%3D21152;end') &&
      NAVER_MAP_APP_ANDROID_PACKAGE === 'com.nhn.android.nmap' && NAVER_MAP_APP_NAME === 'https://songjunsuk.github.io/manibus-webapp/',
    routeAndroid,
  );

  const cctvAndroid = buildNaverRouteCctvUrl('9500번', { mobile: true, android: true, viewportWidth: 390, viewportHeight: 800 });
  check(
    '7-3 안드로이드 전체 노선·CCTV 버튼: 같은 앱 직행 · 폴백은 지도 펼침(#mapExtend) 모바일 웹',
    cctvAndroid !== null &&
      cctvAndroid.startsWith('intent://bus?appname=') && cctvAndroid.includes('&bus_id=21152#Intent;scheme=nmap;') &&
      cctvAndroid.includes('S.browser_fallback_url=https%3A%2F%2Fm.map.naver.com%2Fbus%2Flane%3FbusID%3D21152%23mapExtend;end'),
    cctvAndroid ?? 'null',
  );
  check(
    '7-4 노선별 bus_id: 1000→21130 · 1400→21170 · 1500→21257',
    buildNaverRouteUrl('1000번', { mobile: true, android: true }).includes('bus_id=21130') &&
      buildNaverRouteUrl('1400번', { mobile: true, android: true }).includes('bus_id=21170') &&
      buildNaverRouteUrl('1500번', { mobile: true, android: true }).includes('bus_id=21257'),
  );
  check(
    '7-5 iOS(모바일·비안드로이드)·PC 는 기존 검증 주소 그대로',
    buildNaverRouteUrl('9500번', { mobile: true, android: false }) === 'https://m.map.naver.com/bus/lane?busID=21152' &&
      buildNaverRouteUrl('9500번', { mobile: true }) === 'https://m.map.naver.com/bus/lane?busID=21152' &&
      buildNaverRouteCctvUrl('9500번', { mobile: true, android: false }) === 'https://m.map.naver.com/bus/lane?busID=21152#mapExtend' &&
      buildNaverRouteUrl('9500번', { mobile: false, android: true }) === 'https://map.naver.com/p/bus/bus-route/-/bus-route/21152' &&
      buildNaverRouteUrl('9500번', { mobile: false }) === 'https://map.naver.com/p/bus/bus-route/-/bus-route/21152' &&
      buildNaverCctvUrl(37.491183, 126.725309) === 'https://map.naver.com/p?c=126.725309,37.491183,16,0,0,0,cdh' &&
      buildNaverStopUrl({ name: '부평역' }, { mobile: true }) === 'https://m.map.naver.com/search?query=%EB%B6%80%ED%8F%89%EC%97%AD' &&
      buildNaverStopUrl({ name: '부평역' }, { mobile: false }) === 'https://map.naver.com/p/search/%EB%B6%80%ED%8F%89%EC%97%AD',
  );
  check(
    '7-6 buildNaverAndroidAppIntent: 공식 형식 그대로 · buildNaverBusAppIntent 와 동일',
    buildNaverAndroidAppIntent('bus', { appname: 'A', bus_id: '1' }, 'https://x/y') ===
      'intent://bus?appname=A&bus_id=1#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;S.browser_fallback_url=https%3A%2F%2Fx%2Fy;end' &&
      buildNaverBusAppIntent('21152', 'https://m.map.naver.com/bus/lane?busID=21152') === expectedBusIntent,
  );

  // 화면 코드 연결 확인
  const routePage = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
  check(
    '7-7 RoutePage: CCTV 버튼 openNaverLink 로 intent:// 를 현재 창에서 실행 · 앱 직행 주석 유지 · 외부 네이버 노선표 버튼 제거(v47)',
    /freshUrl\.startsWith\('intent:\/\/'\)/.test(routePage) && /window\.location\.href = freshUrl/.test(routePage) &&
      !/buildNaverRouteUrl/.test(routePage) && !/네이버 노선표/.test(routePage) && !/btn-naver/.test(routePage) &&
      /openNaverLink\(e, buildNaverRouteCctvUrl\(route\)\)/.test(routePage),
  );
}

/* ─────────────────────────────────────────────────────────────
 * 8. 화면 연결 · 서비스워커 · 비밀값 비노출
 * ───────────────────────────────────────────────────────────── */
{
  const page = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
  check(
    '8-1 RoutePage: 내비(card-nav) 위 서울 돌발 배너(현재 노선 상·하행 경로 300m 필터 · 1건 이상일 때만) · 펼침 목록(유형·내용·종료 시각) · 정류장 안내 중복 칩 제거 · 기존 CCTV 버튼 보존',
    /<h2>정류장 안내<\/h2>/.test(page) &&
      page.indexOf('<section className="card card-nav">') > 0 &&
      page.indexOf('seoul-banner-wrap') > 0 &&
      page.indexOf('seoul-banner-wrap') < page.indexOf('<section className="card card-nav">') &&
      /incidentBannerText\(seoulIncidentList\)/.test(page) &&
      /seoulIncidentList\.map\(\(incident\)/.test(page) &&
      /incident\.typeLabel/.test(page) && /incident\.title/.test(page) && /formatIncidentEnd\(incident\.expectedEndAt, now\)/.test(page) &&
      /filterIncidentsNearRoutes\(seoulIncidents\?\.incidents \?\? \[\], seoulRouteLines\)/.test(page) &&
      /\[dirPolylines\.up, dirPolylines\.down\]/.test(page) &&
      !/activeSeoulIncidents\(seoulIncidents/.test(page) && !page.includes('SEOUL_INCIDENTS_RADIUS_M') &&
      !/incidentChipText/.test(page) &&
      /aria-expanded=\{seoulIncidentsOpen\}/.test(page) &&
      /전체 노선 · CCTV/.test(page),
  );
  const incidentsClient = readFileSync(path.join(root, 'src/lib/seoulIncidentsClient.ts'), 'utf8');
  check(
    '8-1b seoulIncidentsClient: SEOUL_INCIDENTS_ROUTE_RADIUS_M = 300 · 상·하행 폴리라인 필터 함수 공개',
    incidentsClient.includes('export const SEOUL_INCIDENTS_ROUTE_RADIUS_M = 300;') &&
      incidentsClient.includes('export function filterIncidentsNearRoute(') &&
      incidentsClient.includes('export function filterIncidentsNearRoutes(') &&
      incidentsClient.includes('export function distanceToPolylineMeters(') &&
      !incidentsClient.includes('SEOUL_INCIDENTS_RADIUS_M'),
  );
  const css = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  check(
    '8-2 CSS: amber/red 칩 · 펼침 목록 스타일',
    /\.seoul-incident-chip\.is-warn/.test(css) && /\.seoul-incident-chip\.is-alert/.test(css) &&
      /\.seoul-incident-list/.test(css) && /\.seoul-incident-title/.test(css) && /\.seoul-incident-end/.test(css),
  );
  const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  check("8-3 sw.js 캐시 manibus-shell-v55", sw.includes("const CACHE_NAME = 'manibus-shell-v55'"));
  const fnSrc = readFileSync(path.join(root, 'supabase/functions/seoul-incidents/index.ts'), 'utf8');
  check(
    '8-4 Edge Function: 키는 Deno env(SEOUL_OPEN_API_KEY)로만 읽고 하드코딩 없음 · --no-verify-jwt 공개 배포 주석',
    fnSrc.includes("denoEnv('SEOUL_OPEN_API_KEY')") && !/SEOUL_OPEN_API_KEY\s*=\s*['"]/.test(fnSrc) && /no-verify-jwt/.test(fnSrc),
  );
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  check('8-5 package.json 에 test:seoul-incidents 스크립트 등록', pkg.scripts['test:seoul-incidents'] === 'node scripts/test-seoul-incidents.mjs');
}

rmSync(tempDir, { recursive: true, force: true });
const fails = results.filter((r) => r.startsWith('FAIL'));
for (const r of results) console.log(r);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
if (fails.length > 0) process.exit(1);
