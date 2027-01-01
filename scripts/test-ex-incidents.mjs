// 고속도로 돌발(한국도로공사 · 경인선 1200 · 수도권제1순환선 1000) 클라이언트 단위 테스트
// 실행: npm run test:ex-incidents  (node scripts/test-ex-incidents.mjs)
// - src/lib/exIncidents.ts: 응답 파싱 · 실시간(geo:true) 노선 경로 300m 필터 · 공사(geo:false) 노선별 구간 필터 ·
//   표시 문구(유형 · 지점 · 방향 · 차로 · 갓길) · 실패 시 무해(null/빈 배열) · Worker 응답 스키마
// - 화면 연결(DispatchPage 배너 · RoutePage 배지) · .env.production · sw.js v37
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-ex');
rmSync(tempDir, { recursive: true, force: true });
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(entryFile, `export * from '${join('src/lib/exIncidents.ts')}';`);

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
  EX_INCIDENTS_DEFAULT_URL,
  EX_INCIDENTS_URL_KEY,
  EX_INCIDENTS_POLL_INTERVAL_MS,
  EX_INCIDENTS_ROUTE_RADIUS_M,
  EX_CONSTRUCTION_ROAD_RULES,
  normalizeExIncidentsUrl,
  getExIncidentsUrl,
  parseExIncidentsResponse,
  fetchExIncidents,
  activeExIncidents,
  normalizeRouteNo,
  filterExSmsNearRoutes,
  filterExConstructionForRoute,
  filterExIncidentsForRoute,
  exIncidentChipText,
  exIncidentPlace,
  exIncidentSummary,
  exIncidentBannerText,
  exIncidentChipSeverity,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

/* ─────────────────────────────────────────────────────────────
 * 실제 Worker 응답 샘플 (2027-01-01 11:18 KST 실호출 · work/ex-worker/samples/live_ex-incidents.json)
 * ───────────────────────────────────────────────────────────── */
const liveSample = {
  ok: true,
  source: 'ex_openapi',
  fetchedAt: '2027-01-01T02:18:56.934Z',
  count: 6,
  counts: { ex_sms: 6, ex_construction: 0 },
  cached: true,
  items: [
    {
      id: 'ex-sms-20270101-104547-1000-1kdk39z',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '00',
      typeLabel: '사고',
      title: '의정부(43K)(일산방향 진입 2차로)승용차관련 사고처리중 ---> 의정부IC 진입로 정체',
      location: '',
      direction: '판교-구리방향',
      accDate: '2027.01.01',
      accHour: '10:45:47',
      geo: true,
      lat: 37.654451,
      lon: 127.120513,
      lanes: ['2차로'],
      shoulder: false,
      accProcess: '진행',
    },
    {
      id: 'ex-sms-20270101-104108-1000-1lfyyg7',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '04',
      typeLabel: '차량증가/정체',
      title: '수락산터널(41.8K)(4차로)승용차 고장처리중',
      location: '',
      direction: '판교-일산방향',
      accDate: '2027.01.01',
      accHour: '10:41:08',
      geo: true,
      lat: 37.691238,
      lon: 127.059051,
      lanes: ['4차로'],
      shoulder: false,
      accProcess: '진행',
    },
    {
      id: 'ex-sms-20270101-102056-1000-0s1su3p',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '01',
      typeLabel: '고장',
      title: '(갓길)고장차 처리중',
      location: '수암터널부근(108.4K)',
      direction: '판교-일산방향',
      accDate: '2027.01.01',
      accHour: '10:20:56',
      geo: true,
      lat: 37.369811,
      lon: 126.885489,
      lanes: [],
      shoulder: true,
      accProcess: '진행',
    },
    {
      id: 'ex-sms-20270101-100946-1000-1dsbnqz',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '00',
      typeLabel: '사고',
      title: '(5차로)사고 처리중',
      location: '노오지분기점부근(77.8K)',
      direction: '판교-구리방향',
      accDate: '2027.01.01',
      accHour: '10:09:46',
      geo: true,
      lat: 37.580929,
      lon: 126.756002,
      lanes: ['5차로'],
      shoulder: false,
      accProcess: '진행',
    },
    {
      id: 'ex-sms-20261231-235415-1000-0nxpyha',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '19',
      typeLabel: '강풍',
      title: '"강풍"주의',
      location: '일산(70K)-노오지분기점(79K)',
      direction: '판교-구리방향',
      accDate: '2026.12.31',
      accHour: '23:54:15',
      geo: true,
      lat: 37.635922,
      lon: 126.804613,
      lanes: [],
      shoulder: false,
      accProcess: '진행',
    },
    {
      id: 'ex-sms-20261231-235415-1000-1p6qfpi',
      source: 'ex_sms',
      routeCd: '1000',
      roadName: '수도권제1순환선',
      typeCode: '19',
      typeLabel: '강풍',
      title: '"강풍"주의',
      location: '노오지분기점(79K)-일산(70K)',
      direction: '판교-일산방향',
      accDate: '2026.12.31',
      accHour: '23:54:15',
      geo: true,
      lat: 37.570367,
      lon: 126.753178,
      lanes: [],
      shoulder: false,
      accProcess: '진행',
    },
  ],
};

const constructionSampleRaw = {
  id: 'ex-const-1200-20261224-0077',
  source: 'ex_construction',
  routeCd: '1200',
  roadName: '경인선',
  typeCode: 'construction',
  typeLabel: '공사',
  title: '2026~2027년 인천지사 관내 시설물 연간유지보수공사 중 갓길오물수거청소',
  location: '지사경계 ~ 부평IC',
  direction: '양방향',
  accDate: '2026.12.28',
  accHour: '08:00',
  geo: false,
  lat: null,
  lon: null,
  lanes: ['4차로', '진입램프', '진출램프', '이동차단'],
  shoulder: true,
  startsAt: '2026-12-28T08:00:00+09:00',
  endsAt: '2026-12-28T17:00:00+09:00',
};

function makeConstruction(overrides) {
  return {
    id: `ex-const-test-${Math.random().toString(36).slice(2, 8)}`,
    source: 'ex_construction',
    routeCd: '1200',
    roadName: '경인선',
    typeCode: 'construction',
    typeLabel: '공사',
    title: '공사',
    location: '',
    direction: '양방향',
    accDate: '2027.01.02',
    accHour: '08:00',
    geo: false,
    lat: null,
    lon: null,
    lanes: [],
    shoulder: false,
    startsAt: null,
    endsAt: null,
    ...overrides,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 1. 설정값 · 주소
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '1-1 기본 주소 = https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents',
    EX_INCIDENTS_DEFAULT_URL === 'https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents',
    EX_INCIDENTS_DEFAULT_URL,
  );
  check(
    '1-2 폴링 2분(120000ms) · 반경 300m · localStorage 키',
    EX_INCIDENTS_POLL_INTERVAL_MS === 120000 &&
      EX_INCIDENTS_ROUTE_RADIUS_M === 300 &&
      EX_INCIDENTS_URL_KEY === 'manibus.exIncidentsUrl',
  );
  check(
    '1-3 주소 정규화: 끝 슬래시 제거 · http/https 만 허용 · 빈 값/잘못된 값은 빈 문자열',
    normalizeExIncidentsUrl(' https://example.com/ex-incidents/ ') === 'https://example.com/ex-incidents' &&
      normalizeExIncidentsUrl('http://localhost:8787/ex-incidents') === 'http://localhost:8787/ex-incidents' &&
      normalizeExIncidentsUrl('') === '' &&
      normalizeExIncidentsUrl(null) === '' &&
      normalizeExIncidentsUrl('javascript:alert(1)') === '',
  );
  check(
    '1-4 Node(환경변수 없음)에서는 기본 Worker 주소 사용',
    getExIncidentsUrl() === EX_INCIDENTS_DEFAULT_URL,
    getExIncidentsUrl(),
  );
}

/* ─────────────────────────────────────────────────────────────
 * 2. 응답 파싱
 * ───────────────────────────────────────────────────────────── */
{
  const snap = parseExIncidentsResponse(liveSample);
  check(
    '2-1 실호출 샘플 파싱: ok:true · items 6건 · fetchedAt 유지',
    snap !== null && snap.items.length === 6 && snap.totalCount === 6 && snap.updatedAt === '2027-01-01T02:18:56.934Z',
    snap ? `${snap.items.length}건 ${snap.updatedAt}` : 'null',
  );
  const nooji = snap.items.find((i) => i.id === 'ex-sms-20270101-100946-1000-1dsbnqz');
  check(
    '2-2 SMS 항목 필드: source ex_sms · routeCd 1000 · typeLabel 사고 · geo/lat/lon · lanes ["5차로"] · shoulder false',
    nooji &&
      nooji.source === 'ex_sms' &&
      nooji.routeCd === '1000' &&
      nooji.roadName === '수도권제1순환선' &&
      nooji.typeLabel === '사고' &&
      nooji.location === '노오지분기점부근(77.8K)' &&
      nooji.direction === '판교-구리방향' &&
      nooji.geo === true &&
      nooji.lat === 37.580929 &&
      nooji.lon === 126.756002 &&
      Array.isArray(nooji.lanes) &&
      nooji.lanes.length === 1 &&
      nooji.lanes[0] === '5차로' &&
      nooji.shoulder === false,
  );
  const shoulderItem = snap.items.find((i) => i.id === 'ex-sms-20270101-102056-1000-0s1su3p');
  check(
    '2-3 갓길 항목: lanes 빈 배열 · shoulder true',
    shoulderItem && Array.isArray(shoulderItem.lanes) && shoulderItem.lanes.length === 0 && shoulderItem.shoulder === true,
  );
  const constSnap = parseExIncidentsResponse({ ok: true, fetchedAt: '2027-01-01T00:00:00.000Z', items: [constructionSampleRaw] });
  const c = constSnap && constSnap.items[0];
  check(
    '2-4 공사 항목 파싱: source ex_construction · geo false · lat/lon null · lanes 4개 · shoulder true · startsAt/endsAt',
    c &&
      c.source === 'ex_construction' &&
      c.routeCd === '1200' &&
      c.typeLabel === '공사' &&
      c.geo === false &&
      c.lat === null &&
      c.lon === null &&
      c.lanes.length === 4 &&
      c.lanes[0] === '4차로' &&
      c.lanes.includes('이동차단') &&
      c.shoulder === true &&
      c.startsAt === '2026-12-28T08:00:00+09:00' &&
      c.endsAt === '2026-12-28T17:00:00+09:00',
  );
  check(
    '2-5 geo:true 라도 좌표가 없으면 geo:false · 좌표 null 로 정규화',
    (() => {
      const s = parseExIncidentsResponse({
        ok: true,
        items: [{ id: 'x1', source: 'ex_sms', typeLabel: '사고', title: 't', geo: true, lat: null, lon: 126.7 }],
      });
      return s && s.items.length === 1 && s.items[0].geo === false && s.items[0].lat === null && s.items[0].lon === null;
    })(),
  );
  check(
    '2-6 잘못된 항목(id 없음 · 제목/유형 모두 없음 · 비객체)은 버리고 나머지만 유지',
    (() => {
      const s = parseExIncidentsResponse({
        ok: true,
        items: [
          null,
          'nope',
          { source: 'ex_sms', typeLabel: '사고', title: 'no id' },
          { id: 'only-type', source: 'ex_sms', typeLabel: '강풍' },
        ],
      });
      return s && s.items.length === 1 && s.items[0].id === 'only-type';
    })(),
  );
  check(
    '2-7 ok:false · items 없음/비배열 · 비객체 응답은 null',
    parseExIncidentsResponse({ ok: false, items: [] }) === null &&
      parseExIncidentsResponse({ ok: true }) === null &&
      parseExIncidentsResponse({ ok: true, items: {} }) === null &&
      parseExIncidentsResponse(null) === null &&
      parseExIncidentsResponse('oops') === null,
  );
  check(
    '2-8 activeExIncidents: null/비배열 → [] · id 없는 항목 제거',
    activeExIncidents(null).length === 0 &&
      activeExIncidents(undefined).length === 0 &&
      activeExIncidents([{ id: '' }, { id: 'a' }]).length === 1,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 3. 조회(fetch) — 성공 · 실패 시 무해 처리
 * ───────────────────────────────────────────────────────────── */
{
  const okFetch = async () => ({ ok: true, json: async () => liveSample });
  const snap = await fetchExIncidents({ url: 'https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents', fetchImpl: okFetch });
  check('3-1 fetch 성공: HTTP 200 · ok:true JSON → 6건 스냅샷', snap !== null && snap.items.length === 6);

  const failFetch = async () => ({ ok: false, status: 502, json: async () => ({ ok: false, error: 'upstream_error' }) });
  check('3-2 HTTP 502 → null (조용히 무시)', (await fetchExIncidents({ url: EX_INCIDENTS_DEFAULT_URL, fetchImpl: failFetch })) === null);

  const throwFetch = async () => {
    throw new Error('network down');
  };
  check('3-3 네트워크 오류 → null', (await fetchExIncidents({ url: EX_INCIDENTS_DEFAULT_URL, fetchImpl: throwFetch })) === null);

  const badJsonFetch = async () => ({ ok: true, json: async () => ({ ok: false }) });
  check('3-4 ok:false 응답 JSON → null', (await fetchExIncidents({ url: EX_INCIDENTS_DEFAULT_URL, fetchImpl: badJsonFetch })) === null);

  const hangFetch = (_url, opts) =>
    new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  check(
    '3-5 타임아웃(50ms) → abort 후 null',
    (await fetchExIncidents({ url: EX_INCIDENTS_DEFAULT_URL, fetchImpl: hangFetch, timeoutMs: 50 })) === null,
  );
  check(
    '3-6 잘못된 주소(ftp)는 무시하고 기본 Worker 주소로 요청',
    await (async () => {
      let calledUrl = '';
      const recFetch = async (url) => {
        calledUrl = String(url);
        return { ok: true, json: async () => liveSample };
      };
      const r = await fetchExIncidents({ url: 'ftp://bad', fetchImpl: recFetch });
      return r !== null && calledUrl === EX_INCIDENTS_DEFAULT_URL;
    })(),
  );
}

/* ─────────────────────────────────────────────────────────────
 * 4. 실시간(SMS · geo:true) — 노선 경로 폴리라인 300m 필터 (실제 routes-nav 데이터)
 * ───────────────────────────────────────────────────────────── */
const loadLines = (routeNo) =>
  ['up', 'down'].map((dir) => {
    const json = JSON.parse(readFileSync(path.join(root, `public/routes-nav/${routeNo}-${dir}.json`), 'utf8'));
    return json.polyline;
  });

const liveItems = parseExIncidentsResponse(liveSample).items;
const lines9500 = loadLines('9500');
const lines1000 = loadLines('1000');
const lines1400 = loadLines('1400');
const lines1500 = loadLines('1500');

{
  const hits9500 = filterExSmsNearRoutes(liveItems, lines9500);
  check(
    '4-1 9500번 경로 300m 이내: 노오지 사고(18m) · 노오지-일산 강풍(19m) 2건만',
    hits9500.length === 2 &&
      hits9500.some((h) => h.incident.id === 'ex-sms-20270101-100946-1000-1dsbnqz') &&
      hits9500.some((h) => h.incident.id === 'ex-sms-20261231-235415-1000-1p6qfpi') &&
      hits9500.every((h) => h.distanceM <= 300),
    hits9500.map((h) => `${h.incident.typeLabel}:${Math.round(h.distanceM)}m`).join(', '),
  );
  check(
    '4-2 가까운 순 정렬 (18m 사고가 19m 강풍보다 먼저)',
    hits9500.length === 2 &&
      hits9500[0].incident.id === 'ex-sms-20270101-100946-1000-1dsbnqz' &&
      hits9500[0].distanceM <= hits9500[1].distanceM,
    hits9500.map((h) => `${h.incident.id.slice(-6)}:${h.distanceM.toFixed(1)}`).join(' < '),
  );
  const hits1000 = filterExSmsNearRoutes(liveItems, lines1000);
  const hits1400 = filterExSmsNearRoutes(liveItems, lines1400);
  const hits1500 = filterExSmsNearRoutes(liveItems, lines1500);
  check(
    '4-3 1000·1400·1500번(경인선·서울 도심) 경로 300m 이내에는 먼 노선1순환 돌발 0건',
    hits1000.length === 0 && hits1400.length === 0 && hits1500.length === 0,
    `${hits1000.length}/${hits1400.length}/${hits1500.length}`,
  );
  check(
    '4-4 반경 값을 넓히면(5000m) 9500번에 일산 쪽 강풍(4.7km)까지 3건',
    (() => {
      const wide = filterExSmsNearRoutes(liveItems, lines9500, 5000);
      return wide.length === 3 && wide.some((h) => h.distanceM > 300 && h.distanceM <= 5000);
    })(),
  );
  check(
    '4-5 300m 밖(예: 0.01°≈1.1km 북쪽)의 SMS 는 제외 · 경계 300m 안쪽만 포함',
    (() => {
      const line = [[37.58, 126.75], [37.59, 126.75]];
      const near = { ...liveItems[3], id: 'near', lat: 37.5825, lon: 126.752 }; // ≈ 176m
      const far = { ...liveItems[3], id: 'far', lat: 37.6, lon: 126.75 }; // ≈ 1.1km
      const hits = filterExSmsNearRoutes([near, far], [line]);
      return hits.length === 1 && hits[0].incident.id === 'near' && hits[0].distanceM <= 300 && hits[0].distanceM > 100;
    })(),
  );
  check(
    '4-6 상행·하행 두 경로에 걸린 같은 돌발은 가까운 거리 하나만 (중복 제거)',
    (() => {
      const lineA = [[37.58, 126.75], [37.59, 126.75]];
      const lineB = [[37.5809, 126.756], [37.581, 126.757]];
      const hits = filterExSmsNearRoutes(liveItems, [lineA, lineB]);
      const ids = hits.map((h) => h.incident.id);
      return ids.length === new Set(ids).size && hits.filter((h) => h.incident.id === liveItems[3].id).length === 1;
    })(),
  );
  check(
    '4-7 geo:false · 공사 항목 · 폴리라인 없음 → 빈 배열',
    (() => {
      const c = parseExIncidentsResponse({ ok: true, items: [constructionSampleRaw] }).items[0];
      const smsNoGeo = { ...liveItems[3], id: 'nogeo', geo: false, lat: null, lon: null };
      const nearLine = [[37.58, 126.75], [37.59, 126.75]];
      return (
        filterExSmsNearRoutes([c, smsNoGeo], [nearLine]).length === 0 &&
        filterExSmsNearRoutes(liveItems, []).length === 0 &&
        filterExSmsNearRoutes(liveItems, null).length === 0 &&
        filterExSmsNearRoutes(null, nearLine).length === 0
      );
    })(),
  );
}

/* ─────────────────────────────────────────────────────────────
 * 5. 공사·차단 계획(geo:false) — 노선이 실제로 지나는 고속도로 구간 필터
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '5-1 노선별 규칙: 1000·1400·1500 → 경인선(1200) 부평IC·부천IC·신월IC / 9500 → 수도권제1순환선(1000) 노오지·고촌',
    EX_CONSTRUCTION_ROAD_RULES['1000'][0].routeCd === '1200' &&
      EX_CONSTRUCTION_ROAD_RULES['1400'][0].routeCd === '1200' &&
      EX_CONSTRUCTION_ROAD_RULES['1500'][0].routeCd === '1200' &&
      EX_CONSTRUCTION_ROAD_RULES['1000'][0].landmarks.includes('부평IC') &&
      EX_CONSTRUCTION_ROAD_RULES['1000'][0].landmarks.includes('부천IC') &&
      EX_CONSTRUCTION_ROAD_RULES['1000'][0].landmarks.includes('신월IC') &&
      EX_CONSTRUCTION_ROAD_RULES['9500'][0].routeCd === '1000' &&
      EX_CONSTRUCTION_ROAD_RULES['9500'][0].landmarks.includes('노오지') &&
      EX_CONSTRUCTION_ROAD_RULES['9500'][0].landmarks.includes('고촌'),
  );
  check('5-2 노선 표기 정규화: 9500번 → 9500 · 1000 → 1000', normalizeRouteNo('9500번') === '9500' && normalizeRouteNo('1000') === '1000');

  const constructions = [
    makeConstruction({ id: 'c-bp', routeCd: '1200', location: '지사경계 ~ 부평IC', title: '부평IC 역주행 검지시스템 설치' }),
    makeConstruction({ id: 'c-bc', routeCd: '1200', location: '부평IC ~ 부천IC' }),
    makeConstruction({ id: 'c-sw', routeCd: '1200', location: '신월IC ~ 지사경계' }),
    makeConstruction({ id: 'c-west', routeCd: '1200', location: '가좌IC ~ 서인천IC' }),
    makeConstruction({ id: 'c-nooji', routeCd: '1000', roadName: '수도권제1순환선', location: '노오지분기점 ~ 고촌IC' }),
    makeConstruction({ id: 'c-nooji2', routeCd: '1000', roadName: '수도권제1순환선', location: '일산(70K)-노오지분기점(79K)' }),
    makeConstruction({ id: 'c-gimpo', routeCd: '1000', roadName: '수도권제1순환선', location: '자유로IC ~ 김포IC' }),
    makeConstruction({ id: 'c-jonam', routeCd: '1000', roadName: '수도권제1순환선', location: '조남JCT ~ 산본IC' }),
    makeConstruction({ id: 'c-ilsan', routeCd: '1000', roadName: '수도권제1순환선', location: '지사경계 ~ 일산IC' }),
  ];
  const ids = (list) => list.map((i) => i.id).sort().join(',');
  const for1000 = filterExConstructionForRoute(constructions, '1000번');
  const for1400 = filterExConstructionForRoute(constructions, '1400번');
  const for1500 = filterExConstructionForRoute(constructions, '1500번');
  check(
    '5-3 1000·1400·1500번: 경인선 부평IC·부천IC·신월IC 구간 공사만 (서쪽 가좌~서인천 · 노선1순환 공사는 제외)',
    ids(for1000) === 'c-bc,c-bp,c-sw' && ids(for1400) === 'c-bc,c-bp,c-sw' && ids(for1500) === 'c-bc,c-bp,c-sw',
    ids(for1000),
  );
  const for9500 = filterExConstructionForRoute(constructions, '9500번');
  check(
    '5-4 9500번: 수도권제1순환선 노오지·고촌 구간 공사만 (일산·김포·조남·경인선은 제외 — 과도한 오탐 없음)',
    ids(for9500) === 'c-nooji,c-nooji2',
    ids(for9500),
  );
  check(
    '5-5 규칙 없는 노선(예: 9999번) · 빈 목록 → 빈 배열 · 공사가 아닌 SMS 항목은 제외',
    filterExConstructionForRoute(constructions, '9999번').length === 0 &&
      filterExConstructionForRoute(constructions, '').length === 0 &&
      filterExConstructionForRoute([], '9500번').length === 0 &&
      filterExConstructionForRoute(liveItems, '9500번').length === 0 &&
      filterExConstructionForRoute(liveItems, '1000번').length === 0,
  );
  check(
    '5-6 실제 샘플(경인선 지사경계~부평IC) → 1000·1400·1500번에 표시 · 9500번엔 미표시',
    (() => {
      const c = parseExIncidentsResponse({ ok: true, items: [constructionSampleRaw] }).items[0];
      return (
        filterExConstructionForRoute([c], '1000번').length === 1 &&
        filterExConstructionForRoute([c], '1400번').length === 1 &&
        filterExConstructionForRoute([c], '1500번').length === 1 &&
        filterExConstructionForRoute([c], '9500번').length === 0
      );
    })(),
  );

  // 통합 필터
  const merged9500 = filterExIncidentsForRoute(liveItems, '9500번', lines9500);
  const merged1000 = filterExIncidentsForRoute(liveItems, '1000번', lines1000);
  const withConst = [...liveItems, ...constructions];
  const merged1000c = filterExIncidentsForRoute(withConst, '1000번', lines1000);
  const merged9500c = filterExIncidentsForRoute(withConst, '9500번', lines9500);
  check(
    '5-7 통합: 9500번 = 실시간 2건 · 1000번 = 0건 (실호출 샘플 기준, 공사 0건)',
    merged9500.length === 2 && merged1000.length === 0,
    `9500:${merged9500.length} 1000:${merged1000.length}`,
  );
  check(
    '5-8 통합(공사 포함): 1000번 = 경인선 공사 3건 · 9500번 = 실시간 2건 + 노선1순환 공사 2건(실시간 먼저, 중복 없음)',
    merged1000c.length === 3 &&
      merged1000c.every((i) => i.source === 'ex_construction') &&
      merged9500c.length === 4 &&
      merged9500c[0].source === 'ex_sms' &&
      merged9500c[1].source === 'ex_sms' &&
      merged9500c[2].source === 'ex_construction' &&
      merged9500c[3].source === 'ex_construction' &&
      new Set(merged9500c.map((i) => i.id)).size === 4,
    `1000:${merged1000c.length} 9500:${merged9500c.length}`,
  );
  check(
    '5-9 통합: null/빈 목록 · 폴리라인 없음이어도 공사는 노선 규칙으로만 표시',
    filterExIncidentsForRoute(null, '9500번', lines9500).length === 0 &&
      filterExIncidentsForRoute(constructions, '1000번', []).length === 3,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 6. 표시 문구
 * ───────────────────────────────────────────────────────────── */
{
  const nooji = liveItems.find((i) => i.id === 'ex-sms-20270101-100946-1000-1dsbnqz');
  const shoulderItem = liveItems.find((i) => i.id === 'ex-sms-20270101-102056-1000-0s1su3p');
  const noLocation = liveItems.find((i) => i.id === 'ex-sms-20270101-104547-1000-1kdk39z');
  const construction = parseExIncidentsResponse({ ok: true, items: [constructionSampleRaw] }).items[0];

  check('6-1 칩 문구: 🛣️ 고속도로 사고·공사 N건', exIncidentChipText(3) === '🛣️ 고속도로 사고·공사 3건', exIncidentChipText(3));
  check(
    '6-2 사고 요약: 지점 · 방향 · 차로',
    exIncidentSummary(nooji) === '노오지분기점부근(77.8K) · 판교-구리방향 · 5차로',
    exIncidentSummary(nooji),
  );
  check(
    '6-3 차로 없이 갓길만: 지점 · 방향 · 갓길',
    exIncidentSummary(shoulderItem) === '수암터널부근(108.4K) · 판교-일산방향 · 갓길',
    exIncidentSummary(shoulderItem),
  );
  check(
    '6-4 지점(location)이 비면 제목 앞부분을 위치로 (의정부(43K)… → 의정부)',
    exIncidentPlace(noLocation) === '의정부' && exIncidentSummary(noLocation) === '의정부 · 판교-구리방향 · 2차로',
    exIncidentSummary(noLocation),
  );
  check(
    '6-5 공사 요약: 구간 · 방향 · 차로목록(·로 연결) · 갓길',
    exIncidentSummary(construction) === '지사경계 ~ 부평IC · 양방향 · 4차로·진입램프·진출램프·이동차단 · 갓길',
    exIncidentSummary(construction),
  );
  check(
    '6-6 배너 문구: 한 줄 요약 · 2건 이상이면 "외 N건"',
    exIncidentBannerText([nooji]) === '🛣️ 사고 · 노오지분기점부근(77.8K) · 판교-구리방향 · 5차로' &&
      exIncidentBannerText([nooji, shoulderItem]) === '🛣️ 사고 · 노오지분기점부근(77.8K) · 판교-구리방향 · 5차로 외 1건' &&
      exIncidentBannerText([]) === '',
    exIncidentBannerText([nooji, shoulderItem]),
  );
  check(
    '6-7 강조 색: 사고·강풍 등 실시간 SMS 있으면 alert · 공사만 있으면 warn',
    exIncidentChipSeverity([nooji]) === 'alert' &&
      exIncidentChipSeverity([liveItems[5]]) === 'alert' &&
      exIncidentChipSeverity([construction]) === 'warn' &&
      exIncidentChipSeverity([]) === 'warn',
  );
}

/* ─────────────────────────────────────────────────────────────
 * 7. 화면 연결 · 환경변수 · 서비스워커
 * ───────────────────────────────────────────────────────────── */
{
  const dispatch = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
  check(
    '7-1 DispatchPage: 고속도로 돌발 2분 폴링 · 내 노선(myRoute)+경로 폴리라인 필터 · 서울 배너 아래 나란히 배너(0건이면 숨김) · 요약 목록',
    dispatch.includes('fetchExIncidents()') &&
      dispatch.includes('EX_INCIDENTS_POLL_INTERVAL_MS') &&
      /filterExIncidentsForRoute\(exIncidents\?\.items \?\? \[\], myRoute, seoulRouteLines\)/.test(dispatch) &&
      /exIncidentList\.length > 0 &&/.test(dispatch) &&
      /exIncidentBannerText\(exIncidentList\)/.test(dispatch) &&
      /exIncidentSummary\(incident\)/.test(dispatch) &&
      dispatch.indexOf('ex-banner-wrap') > dispatch.indexOf('seoul-banner-wrap') &&
      dispatch.indexOf('ex-banner-wrap') < dispatch.indexOf('<div className="date-strip">') &&
      !/exIncidentList\.length === 0/.test(dispatch),
  );
  const routePage = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
  check(
    '7-2 RoutePage: 고속도로 돌발 2분 폴링 · 현재 노선(route)+상·하행 폴리라인 필터 · 정류장 안내의 서울 배지 옆에 칩(1건 이상일 때만)',
    routePage.includes('fetchExIncidents()') &&
      routePage.includes('EX_INCIDENTS_POLL_INTERVAL_MS') &&
      /filterExIncidentsForRoute\(exIncidents\?\.items \?\? \[\], route, seoulRouteLines\)/.test(routePage) &&
      /exIncidentChipText\(exIncidentList\.length\)/.test(routePage) &&
      /exIncidentSummary\(incident\)/.test(routePage) &&
      routePage.indexOf('exIncidentList.length > 0 &&') > routePage.indexOf('<h2>정류장 안내</h2>') &&
      routePage.indexOf('exIncidentList.length > 0 &&') > routePage.indexOf('seoulIncidentList.length > 0 &&') &&
      routePage.indexOf('exIncidentList.length > 0 &&') < routePage.indexOf('{cctvUrl && (') &&
      /aria-expanded=\{exIncidentsOpen\}/.test(routePage),
  );
  const env = readFileSync(path.join(root, '.env.production'), 'utf8');
  check(
    '7-3 .env.production: VITE_EX_RELAY_URL = https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents (공개 URL)',
    env.includes('VITE_EX_RELAY_URL=https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents'),
  );
  const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  check("7-4 sw.js 캐시 manibus-shell-v39", sw.includes("const CACHE_NAME = 'manibus-shell-v39'"));
  const css = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  check('7-5 CSS: 고속도로 돌발 alert 배너 빨강 강조', /\.seoul-banner\.is-alert\s*\{[^}]*var\(--red\)/.test(css));
  const lib = readFileSync(path.join(root, 'src/lib/exIncidents.ts'), 'utf8');
  check(
    '7-6 exIncidents.ts: 비밀값·API 키 하드코딩 없음 (중계 Worker 공개 URL 만)',
    !/EX_API_KEY/.test(lib) && !/serviceKey|apiKey|apikey/i.test(lib) && lib.includes('manibus-ex-relay.songjunsuk.workers.dev/ex-incidents'),
  );
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  check('7-7 package.json 에 test:ex-incidents 스크립트 등록', pkg.scripts['test:ex-incidents'] === 'node scripts/test-ex-incidents.mjs');
}

rmSync(tempDir, { recursive: true, force: true });
const fails = results.filter((r) => r.startsWith('FAIL'));
for (const r of results) console.log(r);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
if (fails.length > 0) process.exit(1);
