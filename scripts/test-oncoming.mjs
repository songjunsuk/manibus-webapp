// 반대편 교행 차량 1km 전 안내 (9500·1000·1400·1500 전 노선) · 정류장 현재 위치 제거 · 본인 차량 배지 강조 단위 테스트
// 실행: npm run test:oncoming  (node scripts/test-oncoming.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-oncoming');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/oncoming.ts')}';`,
    `export * from '${join('src/lib/geo.ts')}';`,
    `export * from '${join('src/lib/turnGuidance.ts')}';`,
    `export { collectRouteTrips, collectActiveBuses } from '${join('src/lib/activeBuses.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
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
  ONCOMING_MAX_M,
  ONCOMING_MIN_M,
  pointAlongStops,
  formatCarNo,
  normalizeCarNo,
  isOwnBus,
  oncomingTripKey,
  oncomingKey,
  findOncomingBus,
  oncomingVoiceText,
  oncomingChipText,
  buildOncomingAnnouncement,
  loadOncomingEnabled,
  saveOncomingEnabled,
  legFracToPolylineDistance,
  overlapAlongMyPolyline,
  routeNumberDigits,
  haversineMeters,
  snapToPolyline,
  collectRouteTrips,
  collectActiveBuses,
  ROUTES,
  SEED_DISPATCH,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. 합성 직선 노선 단위 테스트 ─────────────────────────────────
// 상행: lat 37.50 → 37.51 (약 1,112m) · 하행: 반대 순서
const upStops = [
  { lat: 37.5, lng: 127.0 },
  { lat: 37.505, lng: 127.0 },
  { lat: 37.51, lng: 127.0 },
];
const downStops = [...upStops].reverse();
const testPolyline = [[37.5, 127.0], [37.505, 127.0], [37.51, 127.0]];
const dayKey = '2026-12-31';

function makeBus(over = {}) {
  return {
    seq: '01',
    car: '4560호',
    driver: '홍길동',
    shift: '오전',
    label: '1회차',
    start: 300,
    upArrive: 400,
    downStart: 420,
    end: 520,
    progress: 0.5,
    direction: 'down',
    legFrac: 0.3,
    stopIndex: 0,
    nodeIndex: 0,
    ...over,
  };
}

// 내 위치: 상행 시작점(37.50). 하행 차량 legFrac 0.3 → 37.51 + 0.3*(37.50-37.51) = 37.507 (약 778m 앞)
const myPos = { lat: 37.5, lng: 127.0 };
const aheadBus = makeBus();
const baseQuery = {
  direction: 'up',
  position: myPos,
  buses: [aheadBus],
  upStops,
  downStops,
  myPolyline: testPolyline,
  myName: '송준석',
  myCar: '4559호',
};

{
  const point = pointAlongStops(downStops, 0.3);
  check(
    '1-1 차량 위치 보간: 하행 legFrac 0.3 → 위도 37.507 (약 778m 앞)',
    point && Math.abs(point.lat - 37.507) < 1e-6 && Math.abs(point.lng - 127.0) < 1e-6,
    JSON.stringify(point),
  );

  const res = findOncomingBus(baseQuery);
  check(
    '1-2 전방 약 800m 반대편 차량 감지 (차량번호·기사명·방향)',
    res !== null && res.car === '4560호' && res.driver === '홍길동' && res.direction === 'down' &&
      res.distanceM > 700 && res.distanceM <= 900 && res.aheadM > 0,
    res ? `d=${Math.round(res.distanceM)}m ahead=${Math.round(res.aheadM)}m ${res.car} ${res.driver}` : 'null',
  );
  check(
    '1-3 감지 거리 범위 상한 1,100m · 하한 50m',
    ONCOMING_MAX_M === 1100 && ONCOMING_MIN_M === 50,
    `${ONCOMING_MIN_M}~${ONCOMING_MAX_M}`,
  );
  check(
    '1-4 같은 노선 음성 멘트(간결·존댓말): "전방 1킬로, 반대편 4560호 홍길동 기사님이십니다."',
    res && oncomingVoiceText(res) === '전방 1킬로, 반대편 4560호 홍길동 기사님이십니다.',
    res ? oncomingVoiceText(res) : '',
  );
  check(
    '1-5 차량번호 "호" 중복 없음 ("4560" → "4560호", "4560호" → "4560호호" 아님)',
    formatCarNo('4560') === '4560호' &&
      formatCarNo('4560호') === '4560호' &&
      !oncomingVoiceText({ car: '4560호', driver: '홍길동' }).includes('호호') &&
      oncomingVoiceText({ car: '4560', driver: '홍길동' }) === oncomingVoiceText({ car: '4560호', driver: '홍길동' }),
    oncomingVoiceText({ car: '4560', driver: '홍길동' }),
  );
  check(
    '1-6 기사님 중복 없음 (이미 "기사님"이면 그대로)',
    oncomingVoiceText({ car: '4560호', driver: '홍길동 기사님' }) ===
      '전방 1킬로, 반대편 4560호 홍길동 기사님이십니다.',
    oncomingVoiceText({ car: '4560호', driver: '홍길동 기사님' }),
  );
  check(
    '1-7 화면 인라인 칩: "🤝 전방 약 0.8km · 4560호 홍길동 기사님"',
    res && oncomingChipText(res) === '🤝 전방 약 0.8km · 4560호 홍길동 기사님',
    res ? oncomingChipText(res) : '',
  );
}

// 1,100m 초과(1,112m) 제외
{
  const farBus = makeBus({ legFrac: 0 }); // 하행 시작점 = 37.51 (약 1,112m)
  const res = findOncomingBus({ ...baseQuery, buses: [farBus] });
  check('1-8 1,100m 초과(약 1,112m) 차량은 제외', res === null, res ? `${Math.round(res.distanceM)}m` : 'null');
}

// 50m 이하 제외
{
  const closeBus = makeBus({ legFrac: 0.98 }); // 37.5002 (약 22m)
  const res = findOncomingBus({ ...baseQuery, buses: [closeBus] });
  check('1-9 50m 이하(약 22m) 차량은 제외', res === null, res ? `${Math.round(res.distanceM)}m` : 'null');
}

// 이미 지나간(뒤쪽) 차량 제외
{
  const meAt = { lat: 37.505, lng: 127.0 };
  const behindBus = makeBus({ legFrac: 0.9 }); // 37.501 (약 444m 거리지만 내 진행 방향 뒤쪽)
  const res = findOncomingBus({ ...baseQuery, position: meAt, buses: [behindBus] });
  check(
    '1-10 거리는 1km 이내지만 이미 지나간 뒤쪽 차량은 제외',
    res === null && haversineMeters(meAt, pointAlongStops(downStops, 0.9)) > 50 &&
      haversineMeters(meAt, pointAlongStops(downStops, 0.9)) <= 1100,
    res ? `${Math.round(res.distanceM)}m ahead=${Math.round(res.aheadM)}m` : 'null',
  );
}

// 같은 방향 차량 제외
{
  const sameDirBus = makeBus({ direction: 'up', legFrac: 0.2 }); // 37.502 앞쪽 222m
  const res = findOncomingBus({ ...baseQuery, buses: [sameDirBus] });
  check('1-11 같은 방향 차량은 교행 대상에서 제외', res === null, res ? `${res.direction} ${res.car}` : 'null');
}

// 본인 차량·본인 이름 제외
{
  const myNameBus = makeBus({ driver: '송준석' });
  const myCarBus = makeBus({ car: '4559호' });
  const myCarNoHo = makeBus({ car: '4559' });
  const r1 = findOncomingBus({ ...baseQuery, buses: [myNameBus] });
  const r2 = findOncomingBus({ ...baseQuery, buses: [myCarBus] });
  const r3 = findOncomingBus({ ...baseQuery, buses: [myCarNoHo] });
  check('1-12 본인 이름 차량 제외', r1 === null, r1 ? r1.driver : 'null');
  check('1-13 본인 차량번호 제외 ("호" 유무 무관)', r2 === null && r3 === null, `${r2 ? r2.car : 'null'} / ${r3 ? r3.car : 'null'}`);
  check('1-14 isOwnBus: 이름·차량번호 정규화 비교', isOwnBus({ car: '4559', driver: '다른사람' }, '송준석', '4559호') === true && isOwnBus({ car: '4560호', driver: '송준석' }, '송준석', '4559호') === true && isOwnBus({ car: '4560호', driver: '홍길동' }, '송준석', '4559호') === false);
}

// 여러 대면 내 앞쪽 가장 가까운 차량 한 대
{
  const near = makeBus({ car: '4601호', driver: '가까운', legFrac: 0.43 }); // 37.5057 (약 634m)
  const far = makeBus({ car: '4602호', driver: '먼쪽', legFrac: 0.3 }); // 약 778m
  const res = findOncomingBus({ ...baseQuery, buses: [far, near] });
  check('1-15 앞쪽에 여러 대면 가장 가까운 한 대', res && res.car === '4601호' && res.driver === '가까운', res ? `${res.car} ${res.driver}` : 'null');
}

// 폴리라인 없으면 내 방향 정류장 목록으로 대체
{
  const res = findOncomingBus({ ...baseQuery, myPolyline: null });
  check('1-16 경로 폴리라인 없어도 내 방향 노드 목록으로 감지', res !== null && res.car === '4560호', res ? res.car : 'null');
}

// 도보·내비 꺼짐 → 화면 쪽 가드 확인용 (position 없음)
{
  const res = findOncomingBus({ ...baseQuery, position: null });
  check('1-17 내 위치 없으면(null) 감지 없음', res === null);
}

// 중복 방지: 한 번 만날 때 딱 1번, 내비 재시작(새 Set) 시 다시 안내
{
  const announced = new Set();
  const res = findOncomingBus(baseQuery);
  const first = buildOncomingAnnouncement(res, dayKey, announced);
  check(
    '1-18 첫 감지 시 안내 1회 (키 = 날짜|차량번호|회차)',
    first !== null && first.text === '전방 1킬로, 반대편 4560호 홍길동 기사님이십니다.' &&
      first.key === `${dayKey}|4560|${oncomingTripKey(aheadBus)}`,
    first ? first.key : 'null',
  );
  announced.add(first.key);
  const second = buildOncomingAnnouncement(res, dayKey, announced);
  const otherTrip = buildOncomingAnnouncement({ ...res, tripKey: `${aheadBus.shift}|02|4560호|2회차` }, dayKey, announced);
  check('1-19 같은 차량 같은 회차는 두 번째 호출에서 중복 발화 없음', second === null, second ? second.text : 'null');
  check('1-20 같은 차량이라도 다른 회차(다음 운행)는 다시 안내', otherTrip !== null && otherTrip.key !== first.key, otherTrip ? otherTrip.key : 'null');
  const reset = buildOncomingAnnouncement(res, dayKey, new Set());
  check('1-21 내비 재시작·방향 전환(새 Set) 시 다시 안내', reset !== null && reset.key === first.key, reset ? reset.key : 'null');
  check(`1-22 oncomingKey: 날짜 + 차량번호('호' 제외) + 회차`, oncomingKey(dayKey, res) === `${dayKey}|${normalizeCarNo(res.car)}|${res.tripKey}`);
}

// 토글 OFF
{
  const res = findOncomingBus(baseQuery);
  const off = buildOncomingAnnouncement(res, dayKey, new Set(), false);
  const on = buildOncomingAnnouncement(res, dayKey, new Set(), true);
  check('1-23 교행 토글 OFF면 대상이 있어도 음성 안내 없음', off === null && on !== null, `off=${off ? off.text : 'null'} on=${on ? 'on' : 'null'}`);
}

// 토글 저장값 기본 ON
{
  delete memStore['manibus.navOncoming'];
  const def = loadOncomingEnabled();
  saveOncomingEnabled(false);
  const afterOff = loadOncomingEnabled();
  saveOncomingEnabled(true);
  const afterOn = loadOncomingEnabled();
  check('1-24 교행 토글 기본 ON · localStorage 저장', def === true && afterOff === false && afterOn === true, `${def}/${afterOff}/${afterOn}`);
}

// ── 1b. 전 노선 교행 감지: 다른 노선(9500 운행 중 1500번) + 같은 방향 타 노선 제외 ──
{
  const myGroups = (otherBuses, otherDir = 'down') => ([
    { route: '9500번', upStops, downStops, buses: [] },
    { route: '1500번', upStops, downStops, buses: otherBuses },
  ]);
  // 다른 노선(1500번) 마주 오는 차량: down 방향(북→남) legFrac 0.3 → 37.507 (약 778m 앞), 내 상행(남→북)과 dot ≈ -1
  const otherOpposite = makeBus({ direction: 'down', legFrac: 0.3 });
  const qCross = { route: '9500번', direction: 'up', position: myPos, routes: myGroups([otherOpposite]), myPolyline: testPolyline, myName: '송준석', myCar: '4559호' };
  const rOpp = findOncomingBus(qCross);
  check(
    '1b-1 9500번 운행 중 다른 노선 1500번 마주 오는 차량 감지 (노선번호 포함)',
    rOpp !== null && rOpp.route === '1500번' && rOpp.sameRoute === false && rOpp.car === '4560호' && rOpp.driver === '홍길동' &&
      rOpp.distanceM > 700 && rOpp.distanceM <= 900 && rOpp.aheadM > 0,
    rOpp ? `${rOpp.route} ${rOpp.car} ${rOpp.driver} d=${Math.round(rOpp.distanceM)}m ahead=${Math.round(rOpp.aheadM)}m` : 'null',
  );
  check(
    '1b-2 다른 노선 음성 멘트: \"전방 1킬로, 1500번 4560호 홍길동 기사님이십니다.\"',
    rOpp && oncomingVoiceText(rOpp) === '전방 1킬로, 1500번 4560호 홍길동 기사님이십니다.',
    rOpp ? oncomingVoiceText(rOpp) : '',
  );
  check(
    '1b-3 다른 노선 인라인 칩: \"🤝 전방 약 0.8km · 1500번 4560호 홍길동 기사님\"',
    rOpp && oncomingChipText(rOpp) === '🤝 전방 약 0.8km · 1500번 4560호 홍길동 기사님',
    rOpp ? oncomingChipText(rOpp) : '',
  );
  // 같은 노선 그룹만 넘기면(전 노선 확장 전) 1500번은 잡히지 않는다 → 전 노선 검색이 필요함을 확인
  const onlyMine = findOncomingBus({ route: '9500번', direction: 'up', position: myPos, routes: [myGroups([otherOpposite])[0]], myPolyline: testPolyline, myName: '송준석', myCar: '4559호' });
  check('1b-4 내 노선(9500번) 그룹만 검색하면 1500번 차량은 누락 (전 노선 검색 필요)', onlyMine === null, onlyMine ? `${onlyMine.route} ${onlyMine.car}` : 'null');

  // 타 노선 같은 방향 나란히 가는 차량: 1500번 up 방향(남→북) legFrac 0.7 → 37.507 앞쪽이지만 내 상행과 같은 방향(dot ≈ +1) → 제외
  const otherSameDir = makeBus({ car: '4602호', driver: '같은방향', direction: 'up', legFrac: 0.7 });
  const rSame = findOncomingBus({ ...qCross, routes: myGroups([otherSameDir], 'up') });
  check('1b-5 타 노선 같은 방향 나란히 가는 차량은 방향 벡터(dot ≥ 0.2)로 제외', rSame === null, rSame ? `${rSame.route} ${rSame.car} ${rSame.driver}` : 'null');
  // 같은 기하라도 내가 하행(북→남)이면 1500번 up(남→북) 차량이 마주 오는 차량 → 감지
  const qDown = { route: '9500번', direction: 'down', position: { lat: 37.51, lng: 127.0 }, routes: [
    { route: '9500번', upStops, downStops, buses: [] },
    { route: '1500번', upStops, downStops, buses: [makeBus({ direction: 'up', legFrac: 0.3 })] },
  ], myPolyline: [[37.51, 127.0], [37.505, 127.0], [37.5, 127.0]], myName: '송준석', myCar: '4559호' };
  const rDown = findOncomingBus(qDown);
  check('1b-6 내가 하행이면 타 노선 상행(마주 오는) 차량 감지', rDown !== null && rDown.route === '1500번' && rDown.sameRoute === false, rDown ? `${rDown.route} ${rDown.car} d=${Math.round(rDown.distanceM)}m` : 'null');

  // 타 노선이라도 내 차량(본인 이름·차량번호)은 제외
  const rOwn = findOncomingBus({ ...qCross, routes: myGroups([makeBus({ direction: 'down', legFrac: 0.3, driver: '송준석' })]) });
  check('1b-7 타 노선이라도 본인 이름·차량번호는 제외', rOwn === null);
  // 타 노선이라도 이미 지나간 뒤쪽 차량은 제외
  const behindCross = findOncomingBus({ ...qCross, position: { lat: 37.505, lng: 127.0 }, routes: myGroups([makeBus({ direction: 'down', legFrac: 0.9 })]) });
  check('1b-8 타 노선이라도 내 진행 방향 뒤쪽(이미 지나간) 차량은 제외', behindCross === null);
}

// ── 2. 4개 노선 실제 배차표·경로 데이터 교행 감지·음성 멘트 ─────────
function polyLength(poly) {
  let sum = 0;
  for (let i = 1; i < poly.length; i += 1) {
    sum += haversineMeters({ lat: poly[i - 1][0], lng: poly[i - 1][1] }, { lat: poly[i][0], lng: poly[i][1] });
  }
  return sum;
}
function polyPointAt(poly, dist) {
  let acc = 0;
  for (let i = 1; i < poly.length; i += 1) {
    const a = { lat: poly[i - 1][0], lng: poly[i - 1][1] };
    const b = { lat: poly[i][0], lng: poly[i][1] };
    const seg = haversineMeters(a, b);
    if (dist <= acc + seg) {
      const t = seg <= 0 ? 0 : (dist - acc) / seg;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    acc += seg;
  }
  const last = poly[poly.length - 1];
  return { lat: last[0], lng: last[1] };
}

const ROUTE_LIST = ['9500번', '1000번', '1400번', '1500번'];
const VOICE_RE = /^전방 1킬로, 반대편 \d+호 [가-힣]+ 기사님이십니다\.$/;

function findRealScenario(routeName, meDir) {
  const r = ROUTES[routeName];
  const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
  const trips = collectRouteTrips(day, routeName);
  const oppDir = meDir === 'up' ? 'down' : 'up';
  const oppStops = oppDir === 'up' ? r.upStops : r.downStops;
  const num = routeName.replace('번', '');
  const navJson = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${num}-${meDir}.json`), 'utf8'));
  const poly = navJson.polyline;
  const total = polyLength(poly);
  for (let mm = 0; mm < 1440; mm += 5) {
    const buses = collectActiveBuses(trips, mm, r.upStops, r.downStops, []);
    const oppBuses = buses.filter((b) => b.direction === oppDir);
    if (oppBuses.length === 0) continue;
    for (const bus of oppBuses) {
      const point = pointAlongStops(oppStops, bus.legFrac);
      if (!point) continue;
      const theirSnap = snapToPolyline(poly, point);
      if (!theirSnap) continue;
      // 내 앞쪽 800m 지점에서 그 차량이 감지되는지, 뒤쪽으로 600m 간 지점에서는 제외되는지 둘 다 계산 가능한 경우
      if (theirSnap.distanceM < 850 || theirSnap.distanceM + 650 > total) continue;
      const posAhead = polyPointAt(poly, theirSnap.distanceM - 800);
      const posBehind = polyPointAt(poly, theirSnap.distanceM + 600);
      const q = {
        direction: meDir,
        position: posAhead,
        buses,
        upStops: r.upStops,
        downStops: r.downStops,
        myPolyline: poly,
        myName: '테스트기사',
        myCar: '',
      };
      const res = findOncomingBus(q);
      if (!res) continue;
      return { mm, bus, res, buses, posAhead, posBehind, q, poly };
    }
  }
  return null;
}

for (const routeName of ROUTE_LIST) {
  for (const meDir of ['up', 'down']) {
    const dirLabel = meDir === 'up' ? '상행 중' : '하행 중';
    const oppLabel = meDir === 'up' ? '하행' : '상행';
    const sc = findRealScenario(routeName, meDir);
    if (!sc) {
      check(`2-${routeName}-${meDir} 실제 데이터 시나리오 탐색`, false, '혼합 운행 시간·구간을 찾지 못함');
      continue;
    }
    const { mm, bus, res, buses, q, posBehind } = sc;
    const matched = buses.find((b) => oncomingTripKey(b) === res.tripKey);
    const voice = oncomingVoiceText(res);
    const timeLabel = `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
    check(
      `2-${routeName}-${meDir}a ${routeName} ${dirLabel} → 전방 1km 이내 반대편(${oppLabel}) 차량 감지`,
      res !== null && res.direction !== meDir && res.distanceM > 50 && res.distanceM <= 1100 && res.aheadM > 0 &&
        Boolean(matched) && matched.direction !== meDir && res.car.endsWith('호') && res.driver.length > 0,
      `${timeLabel} d=${Math.round(res.distanceM)}m ahead=${Math.round(res.aheadM)}m ${res.car} ${res.driver} (${res.direction})`,
    );
    check(
      `2-${routeName}-${meDir}b ${routeName} 음성 멘트에 차량번호·기사명 포함`,
      VOICE_RE.test(voice) && voice.includes(`${res.car} ${res.driver} 기사님`) && !voice.includes('호호'),
      voice,
    );
    const behind = findOncomingBus({ ...q, position: posBehind, buses: [matched || bus] });
    check(
      `2-${routeName}-${meDir}c ${routeName} ${dirLabel}: 이미 지나간(뒤쪽) 반대편 차량은 제외`,
      behind === null,
      behind ? `${Math.round(behind.distanceM)}m ahead=${Math.round(behind.aheadM)}m` : 'null',
    );
    const ownName = findOncomingBus({ ...q, buses: [matched || bus], myName: (matched || bus).driver });
    const ownCar = findOncomingBus({ ...q, buses: [matched || bus], myCar: (matched || bus).car });
    check(
      `2-${routeName}-${meDir}d ${routeName} 본인 이름·차량번호 차량은 제외`,
      ownName === null && ownCar === null,
      `name=${ownName ? ownName.car : 'null'} car=${ownCar ? ownCar.car : 'null'}`,
    );
  }
}

// 4개 노선 모두 교행 안내 대상이 실제 배차에서 잡히는지 요약
check(
  '2-ALL 4개 노선(9500·1000·1400·1500) 상행·하행 양방향 모두 검증',
  ROUTE_LIST.length === 4 && ROUTE_LIST.every((n) => ROUTES[n] && ROUTES[n].upStops.length > 1 && ROUTES[n].downStops.length > 1),
  ROUTE_LIST.map((n) => `${n}:${ROUTES[n].upStops.length}/${ROUTES[n].downStops.length}`).join(' '),
);

// ── 2b. 실제 데이터: 9500번 운행 중 1500번(다른 노선) 교행 감지 + 같은 방향 타 노선 제외 ──
{
  const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
  const nav9500Up = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', '9500-up.json'), 'utf8'));
  const poly = nav9500Up.polyline;
  const mm = 5 * 60 + 20; // 2026-12-31 05:20 — 9500번 상행·1500번 교행 시나리오
  const groups = ROUTE_LIST.map((rn) => ({
    route: rn,
    upStops: ROUTES[rn].upStops,
    downStops: ROUTES[rn].downStops,
    buses: collectActiveBuses(collectRouteTrips(day, rn), mm, ROUTES[rn].upStops, ROUTES[rn].downStops, []),
  }));
  const g1500 = groups.find((g) => g.route === '1500번');
  let scenario = null;
  for (const bus of g1500.buses) {
    const st = bus.direction === 'up' ? g1500.upStops : g1500.downStops;
    const point = pointAlongStops(st, bus.legFrac);
    if (!point) continue;
    const snap = snapToPolyline(poly, point);
    if (!snap || snap.offsetM > 300 || snap.distanceM < 600) continue;
    scenario = { bus, snap };
    break;
  }
  check('2b-1 2026-12-31 05:20 실제 1500번 운행 차량이 9500번 상행 경로 300m 이내에 있음', scenario !== null, scenario ? `${scenario.bus.car} ${scenario.bus.driver} offset=${Math.round(scenario.snap.offsetM)}m` : 'none');
  if (scenario) {
    const myPos = polyPointAt(poly, scenario.snap.distanceM - 500);
    const res = findOncomingBus({ route: '9500번', direction: 'up', position: myPos, routes: groups, myPolyline: poly, myName: '테스트기사', myCar: '' });
    const other1500 = res && res.route === '1500번';
    check(
      '2b-2 9500번 운행 중 1500번 교행 감지 (다른 노선 · sameRoute=false)',
      Boolean(other1500) && res.sameRoute === false && res.distanceM > 50 && res.distanceM <= 1100 && res.aheadM > 0,
      res ? `${res.route} ${res.car} ${res.driver} d=${Math.round(res.distanceM)}m ahead=${Math.round(res.aheadM)}m dir=${res.direction}` : 'null',
    );
    check(
      '2b-3 1500번 교행 멘트: "전방 1킬로, 1500번 ○○○○호 ○○○ 기사님이십니다."',
      Boolean(other1500) && new RegExp(`^전방 1킬로, 1500번 \\d+호 .+ 기사님이십니다\\.$`).test(oncomingVoiceText(res)) &&
        oncomingVoiceText(res) === `전방 1킬로, 1500번 ${res.car} ${res.driver} 기사님이십니다.` && !oncomingVoiceText(res).includes('반대편'),
      res ? oncomingVoiceText(res) : '',
    );
    check(
      '2b-4 1500번 교행 칩: "🤝 전방 약 N.Nkm · 1500번 ○○○○호 ○○○ 기사님"',
      Boolean(other1500) && new RegExp(`^🤝 전방 약 \\d+\\.\\d+km · 1500번 ${res.car} ${res.driver} 기사님$`).test(oncomingChipText(res)),
      res ? oncomingChipText(res) : '',
    );
    // 같은 방향으로 나란히 달리는 타 노선 차량은 방향 벡터로 제외 — 1500번 차량의 진행 방향을 내 상행과 같은 북쪽(up)으로 바꾸면 사라진다
    const sameDirGroups = groups.map((g) => g.route !== '1500번' ? g : {
      ...g,
      buses: g.buses.map((b) => ({ ...b, direction: 'up', legFrac: 1 - b.legFrac })),
    });
    const sameDirRes = findOncomingBus({ route: '9500번', direction: 'up', position: myPos, routes: sameDirGroups, myPolyline: poly, myName: '테스트기사', myCar: '' });
    check('2b-5 타 노선 같은 방향 나란히 가는 차량은 제외 (방향 벡터 dot ≥ 0.2)', sameDirRes === null || sameDirRes.route !== '1500번' || sameDirRes.sameRoute === true, sameDirRes ? `${sameDirRes.route} ${sameDirRes.car}` : 'null');
    // 내 노선 그룹만 넘기면 1500번은 잡히지 않는다
    const mineOnly = findOncomingBus({ route: '9500번', direction: 'up', position: myPos, routes: [groups[0]], myPolyline: poly, myName: '테스트기사', myCar: '' });
    check('2b-6 9500번 그룹만 검색하면 1500번 누락(전 노선 검색 효과 확인)', mineOnly === null || mineOnly.route === '9500번', mineOnly ? `${mineOnly.route} ${mineOnly.car}` : 'null');
  }
}

// ── 3. 웹앱 UI · 우선순위 · 중복 방지 배선 (RoutePage.tsx) ──────────
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
  check(
    '3-1 실시간 내비 중 · 교행 토글 ON일 때만 계산 (내비 꺼짐·토글 OFF 제외)',
    /if \(!oncomingOn \|\| progress\.mode !== 'gps' \|\| !progress\.position\) return null;/.test(page) &&
      /findOncomingBus\(\{/.test(page) && /routes: oncomingRouteGroups/.test(page),
  );
  check(
    '3-1b 전 노선(9500·1000·1400·1500) 운행 중 차량 그룹을 만들어 교행 검색에 전달',
    /ROUTE_NAMES\.map\(\(rn\) => \{/.test(page) &&
      /collectActiveBuses\(tripsToday, nowMinutes, rd\.upStops, rd\.downStops, tripsPrev\)/.test(page) &&
      /const oncomingRouteGroups = useMemo<OncomingRouteGroup\[\]>/.test(page) &&
      /\n\s*route,\n\s*direction,\n\s*position: progress\.position,\n\s*routes: oncomingRouteGroups,/.test(page),
  );
  check(
    '3-2 음성 우선순위: 단속카메라 → 회전 → 교행 → 정류장 (후보를 순서대로 모아 6초 쿨다운 필터)',
    /guidance\.forEach\(\(t\) => \{\s*\n\s*const kind = t\.kind === 'camera' \? 'camera' : t\.fork \? 'fork' : 'turn';\s*\n\s*items\.push\(\{ \.\.\.voiceUtterance\(kind, t\.text, t\.stage\), key: t\.key \}\);\s*\n\s*\}\);\s*\n\s*if \(oncomingNote\) items\.push\(voiceUtterance\('oncoming', oncomingNote\.text\)\);\s*\n\s*stopPlan\.stageMessages\.forEach\(\(text\) => items\.push\(voiceUtterance\('stop', text\)\)\);/.test(page) &&
      /const \{ speak \} = filterVoiceQueue\(\s*\n?\s*items,\s*\n?\s*\{ lastSpokenAt: log\.lastSpokenAt, lastPriority: log\.lastPriority \},\s*\n?\s*nowMs,\s*\n?\s*\);/.test(page) &&
      /log\.lastSpokenAt = nowMs;/.test(page) && /log\.lastPriority = spoken\.reduce/.test(page),
  );
  check(
    '3-3 교행 안내 중복 방지 Set (날짜|차량번호|회차) · 내비 시작·방향 전환 시 초기화',
    /oncoming: Set<string>/.test(page) && /oncoming: new Set<string>\(\)/.test(page) &&
      /buildOncomingAnnouncement\(oncomingBus, todayKeyStr, log\.oncoming\)/.test(page) &&
      /if \(oncomingNote\) log\.oncoming\.add\(oncomingNote\.key\);/.test(page) &&
      /const resetVoiceLog = \(\) => \{\s*voiceRef\.current = emptyVoiceLog\(\);/.test(page),
  );
  check(
    '3-3b 6초 쿨다운 상태(lastSpokenAt·lastPriority) 초기화·내비 시작 멘트 반영',
    /lastSpokenAt: 0,\s*\n\s*lastPriority: -1,/.test(page) && /log\.lastSpokenAt = Date\.now\(\);/.test(page) && /voicePriority\('start'\)/.test(page) && /voiceUtterance\('arrival', arrivalText\)/.test(page),
  );
  check(
    '3-4 교행 토글 🤝 교행 추가 (기본 ON · localStorage 저장)',
    /🤝 교행/.test(page) && /toggleOncoming/.test(page) && /saveOncomingEnabled\(next\)/.test(page) &&
      /useState<boolean>\(\(\) => loadOncomingEnabled\(\)\)/.test(page),
  );
  check(
    '3-5 내비 카드 인라인 1줄 칩 + 추정 뱃지·툴팁 (팝업·진동 없음)',
    /className="nav-oncoming-chip"/.test(page) && /oncomingChipText\(oncomingBus\)/.test(page) &&
      /nav-oncoming-badge">추정</.test(page) && /title="배차 시간표 기준 위치 추정 · 실시간 BIS 연동 전"/.test(page) &&
      !/vibrate/.test(page),
  );
  check(
    '3-6 내비 카드 밖(정류장 안내) 토글 4칸 배치 CSS',
    /\.nav-toggle-row \{\s*display: grid;\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/.test(css),
  );
  check(
    '3-7 웹앱 음성 2단계·6초 쿨다운 (voice.ts) · 다음 정류장 중복 멘트 제거',
    /export const MIN_VOICE_GAP_MS = 6000;/.test(readFileSync(path.join(root, 'src', 'lib', 'voice.ts'), 'utf-8')) &&
      /planStopVoice\(voiceStops, \{ position, anchorActual \}, log\)/.test(page) && !/nextMessage/.test(page),
  );
} catch (e) {
  check('3-0 RoutePage.tsx 검사', false, String(e));
}

// ── 4. 피클 미니앱(index.html) 동일 반영 확인 ──────────────────────
try {
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf8');
  check(
    '4-1 미니앱 교행 감지 함수 (전 노선 그룹 검색 · 4개 노선 공통 ROUTES 키 순회)',
    /function findOncomingBus\(groups, direction, position, routeName, myNameStr, myCarStr\)/.test(html) &&
      /var myGroup = null;/.test(html) &&
      /var oncomingGroups = Object\.keys\(ROUTES\)\.map\(function\(rn\)/.test(html) &&
      /var oncomingBus = currentOncomingBus\(oncomingGroups\);/.test(html) &&
      /function currentOncomingBus\(groups\)/.test(html) &&
      /return findOncomingBus\(groups, state\.routeDir, nav\.position, state\.selectedRoute, myName\(\), myCurrentCar\(\)\);/.test(html),
  );
  check(
    '4-2 미니앱: 실시간 GPS 내비 중 · 교행 토글 ON일 때만 · 전 노선 방향 벡터(dot < 0.2)로 마주 오는 차량만',
    /if \(!state\.navOncoming \|\| nav\.mode !== 'gps' \|\| !nav\.position\) return null;/.test(html) &&
      /var ONCOMING_CROSS_MAX_DOT = 0\.2;/.test(html) &&
      /if \(sameRoute && bus\.direction === direction\) return;/.test(html) &&
      /var otherHeading = oncomingHeadingAlongStops\(otherStops, bus\.legFrac\);/.test(html) &&
      /var dot = myHeading\[0\] \* otherHeading\[0\] \+ myHeading\[1\] \* otherHeading\[1\];/.test(html) &&
      /if \(!\(dot < ONCOMING_CROSS_MAX_DOT\)\) return;/.test(html) &&
      /var aheadM = theirSnap\.distanceM - mySnap\.distanceM;\s*\n\s*if \(!\(aheadM > 0\)\) return;/.test(html) &&
      /if \(oncomingIsOwnBus\(bus, myNameStr, myCarStr\)\) return;/.test(html),
  );
  check(
    '4-3 미니앱 음성 멘트(같은 노선/다른 노선 노선번호 포함)·칩·우선순위·중복 방지(날짜|차량번호|회차)',
    /if \(bus\.sameRoute === false\) \{/.test(html) &&
      /return '전방 1킬로, ' \+ whoOther \+ '\.';/.test(html) &&
      /return '전방 1킬로, 반대편 ' \+ who \+ '\.';/.test(html) &&
      /if \(bus\.sameRoute === false && bus\.route\) parts\.push\(String\(bus\.route\)\.trim\(\)\);/.test(html) &&
      /return '🤝 전방 약 ' \+ km \+ 'km · ' \+ who;/.test(html) &&
      /log\.oncoming\[okey\] = true;/.test(html) &&
      /oncoming: \{\}/.test(html) &&
      /if \(state\.navOncoming && oncomingBus\) \{/.test(html),
  );
  check(
    '4-4 미니앱 교행 토글 🤝 교행 (기본 ON · mb_nav_oncoming) + 인라인 칩(추정 뱃지)',
    /navOncoming: localStorage\.getItem\('mb_nav_oncoming'\) !== '0'/.test(html) &&
      /text: '🤝 교행'/.test(html) &&
      /localStorage\.setItem\('mb_nav_oncoming', state\.navOncoming \? '1' : '0'\)/.test(html) &&
      /class: 'nav-oncoming-chip'/.test(html) &&
      /class: 'tag tag-neutral nav-oncoming-badge', text: '추정'/.test(html) &&
      /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/.test(html),
  );
  check(
    '4-5 미니앱 노선 데이터 4개 노선(9500·1000·1400·1500) 모두 교행 계산 가능(상·하행 정류장 + 경로 폴리라인)',
    ['9500', '1000', '1400', '1500'].every((k) => html.includes(`"${k}번":{"number":"${k}"`)) &&
      ['9500', '1000', '1400', '1500'].every((k) => html.includes(`"${k}":{"up":{"date"`)) &&
      /guideDataFor\(routeName, direction\)/.test(html),
  );
  check(
    '4-6 미니앱 6초 쿨다운·우선순위(카메라·갈림길 잠시 후 bypass) 반영 + 교행·회전·정류장 순서 유지',
    /MIN_VOICE_GAP_MS = 6000/.test(html) && /function filterVoiceQueue\(items, state, now\)/.test(html) &&
      /function voiceBypassCooldown\(kind, stage\) \{\s*\n\s*return kind === 'camera' \|\| \(kind === 'fork' && stage === 'soon'\) \|\| kind === 'arrival';/.test(html) &&
      /items\.push\(voiceItem\(gk, gtrig\[gt\]\.text, gtrig\[gt\]\.stage\)\);/.test(html) &&
      /items\.push\(voiceItem\('oncoming', oncomingVoiceText\(oncomingBus\), null\)\);/.test(html) &&
      /for \(var si = 0; si < stopItems\.length; si\+\+\) items\.push\(stopItems\[si\]\);/.test(html),
  );
} catch (e) {
  check('4-0 미니앱 파일 검사', false, String(e));
}

// ── 5. 정류장 안내 '현재 위치' 제거 · 로그인 기사 본인 차량 배지 강조 ──
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf8');
  check(
    '5-1 웹앱 정류장 목록: "현재" 배지·현재 행 강조 제거 (내비 카드 현재 정류장 안내는 유지)',
    !/<span className="tag tag-red">현재<\/span>/.test(page) &&
      !/stop-link\$\{isCurrent \? ' current' : ''\}/.test(page) &&
      /nav-current-line">[\s\S]{0,220}stopLabel\(currentStop\)/.test(page) &&
      /nav-current-line">[\s\S]{0,120}stopLaneClass\(currentStop\?\.lane\)/.test(page),
  );
  check(
    '5-2 웹앱 정류장 차량 배지: 로그인 기사 본인 차량(isOwnBus)에만 mine 클래스',
    (page.match(/bus-badge\$\{isOwnBus\(bus, profile\?\.name, myCar\) \? ' mine' : ''\}/g) || []).length === 2 &&
      /isMyDispatch/.test(page) === false,
  );
  check(
    '5-3 웹앱 CSS: 본인 차량 배지 뚜렷한 색(#0f766e + 흰 글씨 · 다크 모드 대비 강조)',
    /\.bus-badge\.mine \{\s*background: #0f766e;\s*color: #ffffff;/.test(css) &&
      /html\[data-theme='dark'\] \.bus-badge\.mine \{/.test(css) &&
      /#5eead4/.test(css),
  );
  check(
    '5-4 미니앱 정류장 안내: 현재 위치 라벨·범례·현재 점(bus-me) 제거 (내비 카드 현재 안내는 유지)',
    !/text: '현재 위치'/.test(html) &&
      !/'현재 위치'\)/.test(html) &&
      !/stop-dot' \+ \(isCurrent && nav\.mode !== 'idle' \? ' bus-me' : ''\)/.test(html) &&
      !/stop-link static-link' \+ \(isCurrent \? ' current' : ''\)/.test(html) &&
      /'현재 ' \+ formatStopWithLane\(currentStop\.name/.test(html),
  );
  check(
    '5-5 미니앱 정류장 차량 배지: 로그인 기사 본인 차량(isOwnBus)에만 mine 클래스 + CSS',
    (html.match(/bus-badge' \+ \(oncomingIsOwnBus\(b, myName\(\), myBadgeCar\) \? ' mine' : ''\)/g) || []).length === 2 &&
      /\.bus-badge\.mine \{ background: #0f766e; color: #FFFFFF;/.test(html) &&
      /html\[data-theme='dark'\] \.bus-badge\.mine \{/.test(html) &&
      /function myCurrentCar\(\)/.test(html),
  );
} catch (e) {
  check('5-0 UI 검사', false, String(e));
}

// ── 6. 빨간 경로선 겹침 구간 기준 교행 판정 (sw v56 → v57 다른 노선 라벨 무관) ────────────────
// 합성 직선 노선(약 1,112m)의 노드별 경로선상 거리 앵커 — 두 노선 모두 같은 좌표계
const synthCum = [
  0,
  haversineMeters(upStops[0], upStops[1]),
  haversineMeters(upStops[0], upStops[1]) + haversineMeters(upStops[1], upStops[2]),
];
const synthTotal = synthCum[2];
const synthOverlaps = {
  version: 1,
  anchors: {
    '9500-up': synthCum,
    '9500-down': synthCum,
    '1500-up': synthCum,
    '1500-down': synthCum,
  },
  pairs: {
    '9500-up': {
      '9500-down': [[0, synthTotal, 0, synthTotal]],
      '1500-down': [[0, synthTotal, 0, synthTotal]],
    },
    '9500-down': { '9500-up': [[0, synthTotal, 0, synthTotal]] },
  },
};
const synthGroups = (otherBuses) => [
  { route: '9500번', upStops, downStops, buses: [] },
  { route: '1500번', upStops, downStops, buses: otherBuses },
];
{
  // 6-1 같은 노선 반대 방향 차량이 겹침 구간 위 → 감지
  const res = findOncomingBus({ ...baseQuery, overlaps: synthOverlaps });
  check(
    '6-1 겹침 구간 위 마주 오는 같은 노선 차량 → 감지 (겹침 데이터 사용)',
    res !== null && res.car === '4560호' && res.direction === 'down' && res.sameRoute === true &&
      res.distanceM > 700 && res.distanceM <= 900 && Math.abs(res.aheadM - synthTotal * 0.7) < 5,
    res ? `d=${Math.round(res.distanceM)}m ahead=${Math.round(res.aheadM)}m` : 'null',
  );
  // 6-2 다른 노선 반대 방향 차량이 두 노선의 겹침 구간 위 → 감지 (노선번호 포함)
  const qCrossCorridor = {
    route: '9500번',
    direction: 'up',
    position: myPos,
    routes: synthGroups([makeBus({ direction: 'down', legFrac: 0.3 })]),
    myPolyline: testPolyline,
    overlaps: synthOverlaps,
    myName: '송준석',
    myCar: '4559호',
  };
  const rCross = findOncomingBus(qCrossCorridor);
  check(
    '6-2 겹침 구간 위 마주 오는 다른 노선(1500번) 차량 → 감지 · sameRoute=false',
    rCross !== null && rCross.route === '1500번' && rCross.sameRoute === false && rCross.direction === 'down' &&
      rCross.car === '4560호' && oncomingVoiceText(rCross) === '전방 1킬로, 1500번 4560호 홍길동 기사님이십니다.',
    rCross ? `${rCross.route} ${rCross.car} d=${Math.round(rCross.distanceM)}m` : 'null',
  );
  // 6-3 [sw v57] 라벨로 거르는 것이 아니라 겹침표(pairs)에 있는 쌍을 그대로 조회한다:
  //      · 표에 '1500-up' 쌍이 없으면(합성 표) 같은 라벨 차량은 제외
  //      · 표에 '1500-up' 쌍이 있으면(9500↔1500 계산동 정면 교행처럼) 같은 라벨이어도 감지
  const sameDir = makeBus({ car: '4602호', driver: '같은방향', direction: 'up', legFrac: 0.7 });
  const rSame = findOncomingBus({ ...qCrossCorridor, routes: synthGroups([sameDir]) });
  check(
    '6-3 다른 노선 같은 라벨(1500-up) 쌍이 겹침표에 없으면 제외',
    rSame === null,
    rSame ? `${rSame.route} ${rSame.car}` : 'null',
  );
  const sameLabelOverlaps = {
    ...synthOverlaps,
    anchors: { ...synthOverlaps.anchors, '1500-up': synthCum },
    pairs: { '9500-up': { '1500-up': [[0, 100, synthTotal - 100, synthTotal]] } },
  };
  const sameLabelBus = makeBus({ car: '4603호', driver: '같은라벨교행', direction: 'up', legFrac: 0.05 });
  const rSameLabel = findOncomingBus({ ...qCrossCorridor, routes: synthGroups([sameLabelBus]), overlaps: sameLabelOverlaps });
  check(
    '6-3b [sw v57] 겹침표에 9500-up→1500-up 쌍이 있으면 up/down 라벨이 같아도 그대로 조회해 감지 (sameRoute=false · 노선번호 멘트)',
    rSameLabel !== null && rSameLabel.route === '1500번' && rSameLabel.sameRoute === false && rSameLabel.direction === 'up' &&
      rSameLabel.car === '4603호' && rSameLabel.distanceM > 1000 && rSameLabel.distanceM <= 1100 && rSameLabel.aheadM > 0 &&
      oncomingVoiceText(rSameLabel) === '전방 1킬로, 1500번 4603호 같은라벨교행 기사님이십니다.',
    rSameLabel ? `${rSameLabel.route} ${rSameLabel.car} d=${Math.round(rSameLabel.distanceM)}m ahead=${Math.round(rSameLabel.aheadM)}m` : 'null',
  );
  // 6-4 겹침 구간 밖(같은 노선이라도 겹침표에 없는 구간) → 제외 · 겹침 구간 안이면 감지
  const narrowOverlaps = {
    ...synthOverlaps,
    pairs: { '9500-up': { '1500-down': [[0, 200, synthTotal - 200, synthTotal]] } },
  };
  const outBus = makeBus({ direction: 'down', legFrac: 0.3 }); // dB ≈ 334m > 200m
  const inBus = makeBus({ direction: 'down', legFrac: 0.1 }); // dB ≈ 111m ≤ 200m
  const rOut = findOncomingBus({ ...qCrossCorridor, routes: synthGroups([outBus]), overlaps: narrowOverlaps });
  const rIn = findOncomingBus({
    ...qCrossCorridor,
    routes: synthGroups([inBus]),
    overlaps: narrowOverlaps,
    myPolyline: testPolyline,
  });
  check(
    '6-4 겹침 구간 밖(표에 없는 구간) 차량 제외 · 겹침 구간 [0,200] 안 차량(legFrac 0.1)은 감지',
    rOut === null && rIn !== null && rIn.car === '4560호' && Math.abs(rIn.aheadM - (synthTotal - synthTotal * 0.1)) < 5,
    `out=${rOut ? rOut.car : 'null'} in=${rIn ? `${Math.round(rIn.aheadM)}m` : 'null'}`,
  );
  // 6-5 이미 지나간 뒤쪽·최대 거리 초과 제외 (겹침 모드)
  const rBehind = findOncomingBus({
    ...baseQuery,
    position: { lat: 37.505, lng: 127.0 },
    buses: [makeBus({ direction: 'down', legFrac: 0.9 })],
    overlaps: synthOverlaps,
  });
  const rFar = findOncomingBus({ ...baseQuery, overlaps: synthOverlaps, maxMeters: 500 });
  check(
    '6-5 겹침 모드: 이미 지나간 뒤쪽 차량·최대 거리(max 500m) 초과 차량 제외',
    rBehind === null && rFar === null,
    `behind=${rBehind ? rBehind.car : 'null'} far=${rFar ? `${Math.round(rFar.distanceM)}m` : 'null'}`,
  );
  // 6-6 직선거리 300m 이내여도 겹치지 않는 평행 도로(옆길) → 겹침 데이터 있으면 제외, 없으면 기존 로직은 잡음
  const metersPerDegLng = 111320 * Math.cos((37.505 * Math.PI) / 180);
  const offLng = 300 / metersPerDegLng;
  const parallelUp = upStops.map((s) => ({ lat: s.lat, lng: s.lng + offLng }));
  const parallelDown = [...parallelUp].reverse();
  const parallelBus = makeBus({ car: '7701호', driver: '옆길', direction: 'down', legFrac: 0.3 });
  const qParallel = {
    route: '9500번',
    direction: 'up',
    position: myPos,
    routes: [
      { route: '9500번', upStops, downStops, buses: [] },
      { route: '600번', upStops: parallelUp, downStops: parallelDown, buses: [parallelBus] },
    ],
    myPolyline: testPolyline,
    myName: '송준석',
    myCar: '4559호',
  };
  const parallelPoint = pointAlongStops(parallelDown, 0.3);
  const parallelOffset = snapToPolyline(testPolyline, parallelPoint).offsetM;
  const rOldParallel = findOncomingBus(qParallel); // 기존 방식(폴백)
  const noCorridorOverlaps = {
    version: 1,
    anchors: { '600-down': synthCum },
    pairs: { '9500-up': {} },
  };
  const rNewParallel = findOncomingBus({ ...qParallel, overlaps: noCorridorOverlaps });
  check(
    '6-6 직선거리 300m 이내 평행 도로: 기존 로직은 감지(오탐) → 겹침 데이터 있으면 제외',
    parallelOffset > 250 && parallelOffset < 350 && rOldParallel !== null && rOldParallel.route === '600번' &&
      rOldParallel.distanceM <= ONCOMING_MAX_M && rNewParallel === null,
    `offset=${Math.round(parallelOffset)}m old=${rOldParallel ? `${rOldParallel.route} ${Math.round(rOldParallel.distanceM)}m` : 'null'} new=${rNewParallel ? rNewParallel.car : 'null'}`,
  );
  // 6-7 폴리라인/겹침 데이터 미로드 폴백 (overlaps 없음·null·빈 객체·내 노선 키 없음)
  const fb1 = findOncomingBus(baseQuery);
  const fb2 = findOncomingBus({ ...baseQuery, overlaps: null });
  const fb3 = findOncomingBus({ ...baseQuery, overlaps: {} });
  const fb4 = findOncomingBus({ ...baseQuery, overlaps: { anchors: {}, pairs: {} } });
  const fbCross = findOncomingBus({ ...qCrossCorridor, overlaps: undefined });
  check(
    '6-7 겹침 데이터 미로드(없음·null·빈 객체·내 노선 키 없음) → 기존 dot<0.2 + 직선거리 방식으로 안전 폴백',
    [fb1, fb2, fb3, fb4].every((r) => r !== null && r.car === '4560호') && fbCross !== null && fbCross.route === '1500번',
    [fb1, fb2, fb3, fb4].map((r) => (r ? r.car : 'null')).join('/') + ` cross=${fbCross ? fbCross.route : 'null'}`,
  );
  // 6-8 본인 차량 제외 · 토글 OFF · 중복 방지 (겹침 모드에서도 유지)
  const ownName = findOncomingBus({ ...baseQuery, buses: [makeBus({ driver: '송준석' })], overlaps: synthOverlaps });
  const ownCar = findOncomingBus({ ...baseQuery, buses: [makeBus({ car: '4559호' })], overlaps: synthOverlaps });
  const corridorRes = findOncomingBus({ ...baseQuery, overlaps: synthOverlaps });
  const announced = new Set();
  const firstAnn = buildOncomingAnnouncement(corridorRes, dayKey, announced, true);
  if (firstAnn) announced.add(firstAnn.key);
  const secondAnn = buildOncomingAnnouncement(corridorRes, dayKey, announced, true);
  const offAnn = buildOncomingAnnouncement(corridorRes, dayKey, new Set(), false);
  check(
    '6-8 겹침 모드에서도 본인 이름·차량번호 제외 · 토글 OFF 무음 · 같은 회차 중복 안내 없음',
    ownName === null && ownCar === null && firstAnn !== null && secondAnn === null && offAnn === null &&
      firstAnn.text === '전방 1킬로, 반대편 4560호 홍길동 기사님이십니다.',
    `own=${ownName ? ownName.car : 'null'}/${ownCar ? ownCar.car : 'null'} first=${firstAnn ? 'ok' : 'null'} second=${secondAnn ? 'dup' : 'null'} off=${offAnn ? 'on' : 'null'}`,
  );
  // 6-9 앵커 변환·구간 대응·노선번호 정규화 단위 검사
  const d30 = legFracToPolylineDistance(upStops, 0.3, synthCum);
  const a30 = overlapAlongMyPolyline([0, synthTotal, 0, synthTotal], synthTotal * 0.3);
  check(
    '6-9 legFrac→경로선상 거리(앵커 보간) · 겹침 구간 대응(반대 방향) · 노선번호 숫자 정규화',
    d30 !== null && Math.abs(d30 - synthTotal * 0.3) < 0.5 && a30 !== null && Math.abs(a30 - synthTotal * 0.7) < 0.5 &&
      legFracToPolylineDistance(upStops, 0.3, [0, 1]) === null &&
      legFracToPolylineDistance(upStops, 0.3, undefined) === null &&
      overlapAlongMyPolyline([100, 100, 0, 50], 100) === null &&
      routeNumberDigits('9500번') === '9500' && routeNumberDigits(' 1400 ') === '1400' && routeNumberDigits('') === '',
    `d30=${d30 === null ? 'null' : d30.toFixed(1)} a30=${a30 === null ? 'null' : a30.toFixed(1)}`,
  );
}

// ── 7. 실제 4개 노선 8개 경로 폴리라인 겹침 데이터 sanity check ─────────
const overlapJson = JSON.parse(
  readFileSync(path.join(root, 'public', 'routes-nav', 'oncoming-overlaps.json'), 'utf8'),
);
const pairIntervals = (myKey, otherKey) => overlapJson.pairs?.[myKey]?.[otherKey] ?? [];
const pairLenA = (myKey, otherKey) =>
  pairIntervals(myKey, otherKey).reduce((s, [, , a0, a1]) => s + (a1 - a0), 0);
const pairLenB = (myKey, otherKey) =>
  pairIntervals(myKey, otherKey).reduce((s, [b0, b1]) => s + (b1 - b0), 0);
const containsA = (myKey, otherKey, valueM) =>
  pairIntervals(myKey, otherKey).some(([, , a0, a1]) => valueM >= a0 && valueM <= a1);
const anchorOfStop = (key, namePart) => {
  const [num, dir] = key.split('-');
  const stops = dir === 'up' ? ROUTES[`${num}번`].upStops : ROUTES[`${num}번`].downStops;
  const idx = stops.findIndex((s) => s.name.includes(namePart));
  return idx >= 0 ? overlapJson.anchors?.[key]?.[idx] : undefined;
};
{
  const keys8 = ['1000', '1400', '1500', '9500'].flatMap((n) => [`${n}-up`, `${n}-down`]);
  const anchorsOk = keys8.every((key) => {
    const [num, dir] = key.split('-');
    const stops = dir === 'up' ? ROUTES[`${num}번`].upStops : ROUTES[`${num}번`].downStops;
    const arr = overlapJson.anchors?.[key];
    const navJson = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${key}.json`), 'utf8'));
    let total = 0;
    for (let i = 1; i < navJson.polyline.length; i += 1) {
      total += haversineMeters(
        { lat: navJson.polyline[i - 1][0], lng: navJson.polyline[i - 1][1] },
        { lat: navJson.polyline[i][0], lng: navJson.polyline[i][1] },
      );
    }
    const mono = arr && arr.every((v, i) => i === 0 || v >= arr[i - 1]);
    return Array.isArray(arr) && arr.length === stops.length && mono && arr[0] <= 5 && Math.abs(arr[arr.length - 1] - total) <= 5;
  });
  check(
    '7-1 겹침 데이터 구조: 기준 45m(35~50) · 8개 경로 앵커(정류장 노드 수 일치·단조·양끝 경로선 길이와 일치)',
    overlapJson.version === 1 && overlapJson.thresholdM >= 35 && overlapJson.thresholdM <= 50 &&
      overlapJson.thresholdM === 45 && overlapJson.gapMergeM === 150 && overlapJson.minLenM === 300 &&
      overlapJson.crossMaxDot === 0.2 && anchorsOk && Boolean(overlapJson.pairs),
    `threshold=${overlapJson.thresholdM}m gap=${overlapJson.gapMergeM}m min=${overlapJson.minLenM}m anchorsOk=${anchorsOk}`,
  );
  check(
    '7-2 같은 노선 상·하행 겹침 구간 존재 (1000·1400·1500·9500 모두, 20km 이상)',
    pairLenA('1000-up', '1000-down') >= 20000 && pairLenA('1000-down', '1000-up') >= 20000 &&
      pairLenA('1400-up', '1400-down') >= 25000 && pairLenA('1400-down', '1400-up') >= 25000 &&
      pairLenA('1500-up', '1500-down') >= 20000 && pairLenA('1500-down', '1500-up') >= 20000 &&
      pairLenA('9500-up', '9500-down') >= 25000 && pairLenA('9500-down', '9500-up') >= 25000,
    ['1000', '1400', '1500', '9500'].map((n) => `${n}:${Math.round(pairLenA(`${n}-up`, `${n}-down`) / 1000)}km/${pairIntervals(`${n}-up`, `${n}-down`).length}seg`).join(' '),
  );
  check(
    '7-3 주요 공용 구간 존재: 1000·1400·1500 상호(경인고속도로·신월IC~합정) 15km 이상 · 9500↔1400(부평대로) 2km 이상',
    [
      ['1000-up', '1400-down'],
      ['1000-up', '1500-down'],
      ['1400-up', '1000-down'],
      ['1400-up', '1500-down'],
      ['1500-up', '1000-down'],
      ['1500-up', '1400-down'],
    ].every(([a, b]) => pairLenA(a, b) >= 15000) &&
      pairLenA('1400-up', '9500-down') >= 2000 && pairLenA('9500-up', '1400-down') >= 2000 &&
      pairLenA('1400-down', '9500-up') >= 2000 && pairLenA('9500-down', '1400-up') >= 2000,
    `1000↔1400·1500 ${Math.round(pairLenA('1000-up', '1400-down') / 1000)}/${Math.round(pairLenA('1000-up', '1500-down') / 1000)}km · 1400↔9500 ${Math.round(pairLenA('1400-up', '9500-down') / 1000)}km/${Math.round(pairLenA('9500-up', '1400-down') / 1000)}km`,
  );
  const sameRoutePairs = Object.keys(overlapJson.pairs).flatMap((myKey) =>
    Object.keys(overlapJson.pairs[myKey])
      .filter((otherKey) => otherKey.split('-')[0] === myKey.split('-')[0])
      .map((otherKey) => [myKey, otherKey]),
  );
  const sameRouteOppositeOnly =
    sameRoutePairs.length === 8 && sameRoutePairs.every(([a, b]) => a.split('-')[1] !== b.split('-')[1]);
  const crossSameLabel = Object.keys(overlapJson.pairs)
    .flatMap((myKey) =>
      Object.keys(overlapJson.pairs[myKey])
        .filter((otherKey) => otherKey.split('-')[0] !== myKey.split('-')[0] && otherKey.split('-')[1] === myKey.split('-')[1])
        .map((otherKey) => `${myKey}>${otherKey}`),
    )
    .sort();
  const expectedSameLabel = ['1500-down>9500-down', '1500-up>9500-up', '9500-down>1500-down', '9500-up>1500-up'];
  check(
    '7-4 [sw v57] 같은 노선은 반대 방향 쌍만 · 다른 노선은 라벨 무관: 동일 라벨 9500↔1500 4쌍만 존재(9500↔1000·1400 동일 라벨 없음) · 9500↔1500 반대 라벨·1000/1400 타 노선 교차 스침 없음',
    sameRouteOppositeOnly && JSON.stringify(crossSameLabel) === JSON.stringify(expectedSameLabel) &&
      pairIntervals('9500-up', '1000-down').length === 0 && pairIntervals('9500-up', '1500-down').length === 0 &&
      pairIntervals('9500-down', '1000-up').length === 0 && pairIntervals('9500-down', '1500-up').length === 0 &&
      pairIntervals('1000-up', '9500-down').length === 0 && pairIntervals('1500-up', '9500-down').length === 0 &&
      pairIntervals('1500-up', '9500-down').length === 0 && pairIntervals('1500-down', '9500-up').length === 0 &&
      pairIntervals('9500-up', '1000-up').length === 0 && pairIntervals('9500-up', '1400-up').length === 0 &&
      pairIntervals('9500-down', '1000-down').length === 0 && pairIntervals('9500-down', '1400-down').length === 0,
    `sameRouteOppositeOnly=${sameRouteOppositeOnly} crossSameLabel=${crossSameLabel.join(',')}`,
  );
  check(
    '7-5 대표 겹침 지점(실제 정류장 앵커가 겹침 구간 안): 1000 신월IC·영등포·합정 / 1400·9500 부평대로(부평시장·삭은다리·갈산역) / 9500 계산역·고속터미널·양재역',
    containsA('1000-up', '1000-down', anchorOfStop('1000-up', '신월IC')) &&
      containsA('1000-up', '1400-down', anchorOfStop('1000-up', '영등포세무서')) &&
      containsA('1000-up', '1500-down', anchorOfStop('1000-up', '합정역(가상)')) &&
      containsA('1400-up', '9500-down', anchorOfStop('1400-up', '부평시장역')) &&
      containsA('1400-up', '9500-down', anchorOfStop('1400-up', '삭은다리')) &&
      containsA('1400-up', '9500-down', anchorOfStop('1400-up', '갈산역')) &&
      containsA('9500-up', '1400-down', anchorOfStop('9500-up', '갈산역')) &&
      containsA('9500-up', '9500-down', anchorOfStop('9500-up', '계산역')) &&
      containsA('9500-up', '9500-down', anchorOfStop('9500-up', '고속터미널')) &&
      containsA('9500-up', '9500-down', anchorOfStop('9500-up', '양재역')),
    `1000 신월IC=${anchorOfStop('1000-up', '신월IC')}m · 1400 부평시장역=${anchorOfStop('1400-up', '부평시장역')}m · 9500 계산역=${anchorOfStop('9500-up', '계산역')}m`,
  );
}

// 7-6 실제 배차표(2026-12-31) 전 노선·양방향에서 겹침 모드로 교행 감지 + 다른 노선 교행 사례
function findCorridorScenario(onlyKey) {
  const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
  const routeList = ['1000번', '1400번', '1500번', '9500번'];
  const polyMap = {};
  routeList.forEach((rn) => {
    ['up', 'down'].forEach((dir) => {
      polyMap[`${rn}-${dir}`] = JSON.parse(
        readFileSync(path.join(root, 'public', 'routes-nav', `${rn.replace('번', '')}-${dir}.json`), 'utf8'),
      ).polyline;
    });
  });
  const found = {};
  for (let mm = 0; mm < 1440; mm += 10) {
    const groups = routeList.map((rn) => ({
      route: rn,
      upStops: ROUTES[rn].upStops,
      downStops: ROUTES[rn].downStops,
      buses: collectActiveBuses(collectRouteTrips(day, rn), mm, ROUTES[rn].upStops, ROUTES[rn].downStops, []),
    }));
    if (groups.every((g) => g.buses.length === 0)) continue;
    for (const rn of routeList) {
      for (const dir of ['up', 'down']) {
        const key = `${rn}-${dir}`;
        if (found[key]) continue;
        if (onlyKey && key !== onlyKey) continue;
        const myLine = polyMap[key];
        for (const g of groups) {
          for (const cand of g.buses) {
            if (g.route === rn && cand.direction === dir) continue;
            const stopsC = cand.direction === 'up' ? g.upStops : g.downStops;
            const cp = pointAlongStops(stopsC, cand.legFrac);
            if (!cp) continue;
            const sn = snapToPolyline(myLine, cp);
            if (!sn || sn.offsetM > 250) continue;
            const pos = polyPointAt(myLine, Math.max(0, sn.distanceM - 600));
            const res = findOncomingBus({
              route: rn,
              direction: dir,
              position: pos,
              routes: groups,
              myPolyline: myLine,
              overlaps: overlapJson,
              myName: '테스트기사',
              myCar: '',
            });
            if (res && res.tripKey === oncomingTripKey(cand)) {
              found[key] = { mm, res };
              break;
            }
          }
          if (found[key]) break;
        }
      }
    }
    if (!onlyKey && Object.keys(found).length === 8) break;
    if (onlyKey && found[onlyKey]) break;
  }
  return found;
}
{
  const foundAll = findCorridorScenario();
  const keys8 = ['1000', '1400', '1500', '9500'].flatMap((n) => [`${n}번-up`, `${n}번-down`]);
  const okKeys = Object.keys(foundAll);
  check(
    '7-6 실제 배차표 2026-12-31: 4개 노선 × 상·하행 8개 모두 겹침 모드 교행 감지 (같은 노선은 반대 방향 · 다른 노선은 겹침표 쌍 그대로 — 9500↔1500 같은 라벨 포함)',
    okKeys.length === 8 && keys8.every((k) => foundAll[k]) &&
      okKeys.every((k) => {
        const r = foundAll[k].res;
        const otherKey = `${routeNumberDigits(r.route)}-${r.direction}`;
        const pairExists = pairIntervals(k.replace('번', ''), otherKey).length > 0;
        const oppositeDir = r.direction !== k.split('-')[1];
        // 같은 노선은 반대 방향만, 다른 노선은 v57 겹침표에 쌍이 있으면 방향 라벨이 같아도 정상
        const dirOk = r.sameRoute ? oppositeDir : pairExists;
        return r.distanceM > 50 && r.distanceM <= 1100 && r.aheadM > 0 && dirOk;
      }),
    keys8.map((k) => (foundAll[k] ? `${k}:${Math.round(foundAll[k].res.distanceM)}m/${foundAll[k].res.car}(${foundAll[k].res.route}-${foundAll[k].res.direction})` : `${k}:none`)).join(' '),
  );
  // 1400번 상행 05:40 — 경인고속도로 공용 구간에서 1000번 하행 차량 교행 감지 (다른 노선)
  const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
  const routeList = ['1000번', '1400번', '1500번', '9500번'];
  const mm540 = 5 * 60 + 40;
  const groups540 = routeList.map((rn) => ({
    route: rn,
    upStops: ROUTES[rn].upStops,
    downStops: ROUTES[rn].downStops,
    buses: collectActiveBuses(collectRouteTrips(day, rn), mm540, ROUTES[rn].upStops, ROUTES[rn].downStops, []),
  }));
  const my1400Up = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', '1400-up.json'), 'utf8')).polyline;
  const pos540 = polyPointAt(my1400Up, snapToPolyline(my1400Up, { lat: 37.5299, lng: 126.8915 }).distanceM - 600);
  const crossRes = findOncomingBus({
    route: '1400번',
    direction: 'up',
    position: pos540,
    routes: groups540,
    myPolyline: my1400Up,
    overlaps: overlapJson,
    myName: '테스트기사',
    myCar: '',
  });
  check(
    '7-7 실제 다른 노선 교행: 1400번 상행(경인고속도로 공용 구간)에서 1000번 하행 차량 감지 · 노선번호 멘트',
    crossRes !== null && crossRes.route === '1000번' && crossRes.sameRoute === false && crossRes.direction === 'down' &&
      oncomingVoiceText(crossRes).startsWith('전방 1킬로, 1000번 ') && crossRes.distanceM <= 1100 && crossRes.aheadM > 0,
    crossRes ? `${crossRes.route} ${crossRes.car} ${crossRes.driver} d=${Math.round(crossRes.distanceM)}m · ${oncomingVoiceText(crossRes)}` : 'null',
  );
}

// ── 7b. [sw v57] 9500 ↔ 1500 계산동 같은 라벨 겹침 구간 (v56 에서 누락됐던 정면 교행 구간) ──
{
  const stops9500Up = ['작전동삼성홈플러스', '작전역1번출구', '경인교대역입구', '계산삼거리(신도브래뉴)', '계산역', '계산주공아파트'];
  const stops1500Up = ['안산초등학교', '계산역', '계산삼거리(신도브래뉴)', '경인교대역입구', '작전역8번출구', '작전동삼성홈플러스'];
  const stops9500Down = ['안산초등학교', '계산역', '계산삼거리(신도브래뉴)', '경인교대역입구', '작전역8번출구', '작전동삼성홈플러스'];
  const stops1500Down = ['작전동삼성홈플러스', '작전역1번출구', '경인교대역입구', '계산삼거리(신도브래뉴)', '계산역', '계산주공아파트'];
  check(
    '7-8 [sw v57] 9500-down ↔ 1500-down 계산동 겹침 구간 존재: 약 3.2km(>=3,000m) · 1구간 · 계산역·계산삼거리·경인교대역입구·작전역·작전동삼성홈플러스·안산초교 포함',
    pairIntervals('9500-down', '1500-down').length === 1 && pairIntervals('1500-down', '9500-down').length === 1 &&
      pairLenA('9500-down', '1500-down') >= 3000 && pairLenA('1500-down', '9500-down') >= 3000 &&
      stops9500Down.every((n) => containsA('9500-down', '1500-down', anchorOfStop('9500-down', n))) &&
      stops1500Down.every((n) => containsA('1500-down', '9500-down', anchorOfStop('1500-down', n))),
    `9500-down→1500-down ${pairLenA('9500-down', '1500-down')}m ${JSON.stringify(pairIntervals('9500-down', '1500-down'))} · 1500-down→9500-down ${pairLenA('1500-down', '9500-down')}m`,
  );
  check(
    '7-8b [sw v57] 9500-up ↔ 1500-up 계산동 겹침 구간 존재: 약 3.2~3.4km(>=3,000m) · 1구간 · 계산역·계산삼거리·경인교대역입구·작전역·작전동삼성홈플러스·계산주공아파트 포함',
    pairIntervals('9500-up', '1500-up').length === 1 && pairIntervals('1500-up', '9500-up').length === 1 &&
      pairLenA('9500-up', '1500-up') >= 3000 && pairLenA('1500-up', '9500-up') >= 3000 &&
      stops9500Up.every((n) => containsA('9500-up', '1500-up', anchorOfStop('9500-up', n))) &&
      stops1500Up.every((n) => containsA('1500-up', '9500-up', anchorOfStop('1500-up', n))),
    `9500-up→1500-up ${pairLenA('9500-up', '1500-up')}m ${JSON.stringify(pairIntervals('9500-up', '1500-up'))} · 1500-up→9500-up ${pairLenA('1500-up', '9500-up')}m`,
  );
}
{
  // 실제 배차표에서 같은 라벨 교행(9500-up↔1500-up, 9500-down↔1500-down)이 겹침 모드로 감지되는지
  // + 그 쌍을 뺀 v56 표에서는 잡히지 않음을 함께 확인(버그 재현 → 수정 확인)
  const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
  const routeList = ['1000번', '1400번', '1500번', '9500번'];
  const polyMap = {};
  routeList.forEach((rn) => {
    ['up', 'down'].forEach((dir) => {
      polyMap[`${rn.replace('번', '')}-${dir}`] = JSON.parse(
        readFileSync(path.join(root, 'public', 'routes-nav', `${rn.replace('번', '')}-${dir}.json`), 'utf8'),
      ).polyline;
    });
  });
  const targets = [
    { my: '9500-up', other: '1500-up' },
    { my: '1500-up', other: '9500-up' },
    { my: '9500-down', other: '1500-down' },
    { my: '1500-down', other: '9500-down' },
  ];
  const found = {};
  for (let mm = 0; mm < 1440 && Object.keys(found).length < targets.length; mm += 5) {
    const groups = routeList.map((rn) => ({
      route: rn,
      upStops: ROUTES[rn].upStops,
      downStops: ROUTES[rn].downStops,
      buses: collectActiveBuses(collectRouteTrips(day, rn), mm, ROUTES[rn].upStops, ROUTES[rn].downStops, []),
    }));
    for (const tg of targets) {
      if (found[tg.my]) continue;
      const [myNum, myDir] = tg.my.split('-');
      const [oNum, oDir] = tg.other.split('-');
      const og = groups.find((g) => g.route === `${oNum}번`);
      const myLine = polyMap[tg.my];
      for (const cand of og.buses) {
        if (cand.direction !== oDir) continue;
        const stopsC = oDir === 'up' ? og.upStops : og.downStops;
        const cp = pointAlongStops(stopsC, cand.legFrac);
        if (!cp) continue;
        const sn = snapToPolyline(myLine, cp);
        if (!sn || sn.offsetM > 250 || sn.distanceM < 600) continue;
        const pos = polyPointAt(myLine, sn.distanceM - 600);
        const query = {
          route: `${myNum}번`,
          direction: myDir,
          position: pos,
          routes: groups,
          myPolyline: myLine,
          overlaps: overlapJson,
          myName: '테스트기사',
          myCar: '',
        };
        const res = findOncomingBus(query);
        if (
          !res || res.route !== `${oNum}번` || res.direction !== oDir || res.sameRoute !== false ||
          res.tripKey !== oncomingTripKey(cand) || !(res.distanceM > 50 && res.distanceM <= 1100) || !(res.aheadM > 0)
        ) continue;
        const v56Pairs = { ...overlapJson.pairs, [tg.my]: Object.fromEntries(Object.entries(overlapJson.pairs[tg.my]).filter(([k]) => k !== tg.other)) };
        const withoutPair = { ...overlapJson, pairs: v56Pairs };
        const before = findOncomingBus({ ...query, overlaps: withoutPair });
        const beforeMisses = !before || !(before.route === `${oNum}번` && before.direction === oDir);
        found[tg.my] = { mm, res, cand, beforeMisses };
        break;
      }
    }
  }
  const fmt = (k) => {
    const f = found[k];
    if (!f) return `${k}:none`;
    const t = `${String(Math.floor(f.mm / 60)).padStart(2, '0')}:${String(f.mm % 60).padStart(2, '0')}`;
    return `${k}>${f.res.route}-${f.res.direction} ${f.cand.car} ${t} d=${Math.round(f.res.distanceM)}m v56=${f.beforeMisses ? 'miss' : 'hit'}`;
  };
  check(
    '7-9 [sw v57] 실제 배차표 2026-12-31: 9500↔1500 같은 라벨 정면 교행 4방향 모두 findOncomingBus 감지 (노선번호 멘트 · 쌍 빼면 놓침)',
    targets.every((tg) => {
      const f = found[tg.my];
      if (!f) return false;
      const [oNum] = tg.other.split('-');
      return f.res.sameRoute === false && f.res.route === `${oNum}번` && f.beforeMisses &&
        f.res.distanceM > 50 && f.res.distanceM <= 1100 && f.res.aheadM > 0 &&
        oncomingVoiceText(f.res) === `전방 1킬로, ${oNum}번 ${f.res.car} ${f.res.driver} 기사님이십니다.`;
    }),
    targets.map((tg) => fmt(tg.my)).join(' · '),
  );
}

// ── 8. 웹앱 배선: RoutePage 가 겹침 JSON 을 불러 findOncomingBus 에 전달 ──
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  check(
    '8-1 RoutePage: routes-nav/oncoming-overlaps.json 을 불러 overlaps 로 전달 (미로드 시 null → 폴백)',
    /fetch\(`\$\{base\}routes-nav\/oncoming-overlaps\.json`\)/.test(page) &&
      /useState<OncomingOverlapData \| null>\(null\)/.test(page) &&
      /overlaps: oncomingOverlaps,/.test(page) &&
      /json && json\.pairs && typeof json\.pairs === 'object'/.test(page) &&
      /oncomingOverlaps,\n\s*navRoute,/.test(page),
  );
  const sw = readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
  check(
    '8-2 sw.js: routes-nav 정적 JSON(겹침 데이터 포함) 캐시 대상 유지',
    /url\.pathname\.startsWith\(asset\('routes-nav\/'\)\)/.test(sw),
  );
  const oncomingSrc = readFileSync(path.join(root, 'src', 'lib', 'oncoming.ts'), 'utf8');
  const buildSrc = readFileSync(path.join(root, 'scripts', 'build-oncoming-overlaps.mjs'), 'utf8');
  check(
    '8-3 [sw v57] 다른 노선 겹침 조회에 up/down 라벨 필터 없음: oncoming.ts 는 pairs[내키][상대키] 를 그대로 조회(방향 제외는 sameRoute 에만) · 빌드 스크립트는 같은 노선 동방향만 건너뜀',
    /const otherKey = `\$\{routeNumberDigits\(group\.route\)\}-\$\{bus\.direction\}`;\s*\n\s*const intervals = myOverlapPairs\[otherKey\];/.test(oncomingSrc) &&
      /if \(sameRoute && bus\.direction === direction\) return;/.test(oncomingSrc) &&
      !/if \(bus\.direction === direction\) return;/.test(oncomingSrc) &&
      /if \(numA === numB && dirB === dirA\) continue;/.test(buildSrc) &&
      !/if \(dirB === dirA\) continue;/.test(buildSrc),
  );
} catch (e) {
  check('8-0 겹침 배선 검사', false, String(e));
}

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
