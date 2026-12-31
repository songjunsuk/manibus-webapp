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
    '1-4 음성 멘트: "전방 약 1킬로미터, 반대편에서 4560호 홍길동 기사님이 마주 옵니다."',
    res && oncomingVoiceText(res) === '전방 약 1킬로미터, 반대편에서 4560호 홍길동 기사님이 마주 옵니다.',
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
      '전방 약 1킬로미터, 반대편에서 4560호 홍길동 기사님이 마주 옵니다.',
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
    first !== null && first.text.includes('4560호 홍길동 기사님이 마주 옵니다.') &&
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
const VOICE_RE = /^전방 약 1킬로미터, 반대편에서 \d+호 .+ 기사님이 마주 옵니다\.$/;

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

// ── 3. 웹앱 UI · 우선순위 · 중복 방지 배선 (RoutePage.tsx) ──────────
try {
  const page = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
  check(
    '3-1 실시간 내비 중 · 교행 토글 ON일 때만 계산 (내비 꺼짐·토글 OFF 제외)',
    /if \(!oncomingOn \|\| progress\.mode !== 'gps' \|\| !progress\.position\) return null;/.test(page) &&
      /findOncomingBus\(\{/.test(page) && /buses: activeBuses/.test(page),
  );
  check(
    '3-2 음성 우선순위: 단속카메라 → 회전 → 교행 → 정류장',
    /\n\s*\.\.\.cameraMessages,\n\s*\.\.\.turnMessages,\n\s*\.\.\.oncomingMessages,\n\s*\.\.\.stopMessages,/.test(page),
  );
  check(
    '3-3 교행 안내 중복 방지 Set (날짜|차량번호|회차) · 내비 시작·방향 전환 시 초기화',
    /oncoming: Set<string>/.test(page) && /oncoming: new Set<string>\(\)/.test(page) &&
      /buildOncomingAnnouncement\(oncomingBus, todayKeyStr, log\.oncoming\)/.test(page) &&
      /if \(oncomingNote && queue\.includes\(oncomingNote\.text\)\) log\.oncoming\.add\(oncomingNote\.key\);/.test(page) &&
      /const resetVoiceLog = \(\) => \{\s*voiceRef\.current = emptyVoiceLog\(\);/.test(page),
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
} catch (e) {
  check('3-0 RoutePage.tsx 검사', false, String(e));
}

// ── 4. 피클 미니앱(index.html) 동일 반영 확인 ──────────────────────
try {
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf8');
  check(
    '4-1 미니앱 교행 감지 함수 (배차표 추정 collectActiveBuses 재사용 · 4개 노선 공통 ROUTES[routeName])',
    /function findOncomingBus\(activeBuses, direction, position, routeName, myNameStr, myCarStr\)/.test(html) &&
      /var r = ROUTES\[routeName\];/.test(html) &&
      /var activeBuses = collectActiveBuses\(/.test(html) &&
      /var oncomingBus = currentOncomingBus\(activeBuses\);/.test(html) &&
      /function currentOncomingBus\(activeBuses\)/.test(html),
  );
  check(
    '4-2 미니앱: 실시간 GPS 내비 중 · 교행 토글 ON일 때만 · 내 방향 기준 앞쪽만',
    /if \(!state\.navOncoming \|\| nav\.mode !== 'gps' \|\| !nav\.position\) return null;/.test(html) &&
      /var aheadM = theirSnap\.distanceM - mySnap\.distanceM;\s*\n\s*if \(!\(aheadM > 0\)\) return;/.test(html) &&
      /if \(bus\.direction === direction\) return;/.test(html) &&
      /if \(oncomingIsOwnBus\(bus, myNameStr, myCarStr\)\) return;/.test(html),
  );
  check(
    '4-3 미니앱 음성 멘트·칩·우선순위·중복 방지(날짜|차량번호|회차)',
    /'전방 약 1킬로미터, 반대편에서 ' \+ car \+ ' ' \+ who \+ ' 마주 옵니다\.'/.test(html) &&
      /'🤝 전방 약 ' \+ km \+ 'km · ' \+ who/.test(html) &&
      /guideQueue\.concat\(oncomingQueue, stopQueue\)\.slice\(0, 3\)/.test(html) &&
      /oncoming: \{\}/.test(html) &&
      /if \(oncomingKeyToMark && oncomingText && queue\.indexOf\(oncomingText\) !== -1\) log\.oncoming\[oncomingKeyToMark\] = true;/.test(html),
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
      /nav-current-line">현재 \{stopLabel\(currentStop\)/.test(page),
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

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
