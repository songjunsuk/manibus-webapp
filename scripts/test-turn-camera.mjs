// 턴바이트턴 경로 JSON · 단속카메라 JSON · 3단계 음성 멘트 · 중복 방지 단위 테스트
// 실행: npm run test:turn-camera  (node scripts/test-turn-camera.mjs)
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-turn');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/voice.ts')}';`,
    `export * from '${join('src/lib/turnGuidance.ts')}';`,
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
  stageForDistance,
  isVoiceManeuver,
  maneuverVoiceText,
  cameraVoiceText,
  cameraKindLabel,
  collectGuidanceTriggers,
  nextTurnInfo,
  nextCameraInfo,
  snapToPolyline,
  maneuverBase,
  cleanRoadName,
  isForkManeuver,
  forkVoiceText,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const ROUTES = ['9500', '1000', '1400', '1500'];
const DIRS = ['up', 'down'];

// ── 1. 경로 JSON 유효성 (8개) ──────────────────────────────────────
let routeOk = 0;
let totalManeuvers = 0;
let totalCameras = 0;
const summaryLines = [];
for (const rn of ROUTES) {
  for (const dir of DIRS) {
    const f = path.join(root, 'public', 'routes-nav', `${rn}-${dir}.json`);
    const camsFile = path.join(root, 'public', 'cameras', `${rn}-${dir}.json`);
    if (!existsSync(f) || !existsSync(camsFile)) {
      check(`1-0 ${rn}-${dir} 파일 존재`, false);
      continue;
    }
    const r = JSON.parse(readFileSync(f, 'utf-8'));
    const c = JSON.parse(readFileSync(camsFile, 'utf-8'));

    const polyOk =
      Array.isArray(r.polyline) &&
      r.polyline.length >= 150 &&
      r.polyline.every((p) => Array.isArray(p) && p.length === 2 && p[0] > 33 && p[0] < 39 && p[1] > 124 && p[1] < 132);
    const fieldsOk = r.maneuvers.every(
      (m) =>
        typeof m.lat === 'number' &&
        typeof m.lon === 'number' &&
        typeof m.distanceM === 'number' &&
        typeof m.type === 'number' &&
        typeof m.instruction === 'string' &&
        m.instruction.length > 0 &&
        typeof m.streetName === 'string' &&
        (m.exitNumber === null || typeof m.exitNumber === 'string') &&
        (m.exitName === null || typeof m.exitName === 'string'),
    );
    const orderOk = r.maneuvers.every((m, i) => i === 0 || m.distanceM >= r.maneuvers[i - 1].distanceM);
    const rangeOk = r.maneuvers.every((m) => m.distanceM >= 0 && m.distanceM <= r.distanceM);
    const distOk = r.distanceM >= 15000 && r.distanceM <= 60000;
    const routeNameOk = r.route === rn && r.direction === dir;
    const srcOk = String(r.source || '').includes('OpenStreetMap');
    const voiceManeuvers = r.maneuvers.filter(isVoiceManeuver).length;

    // 카메라 JSON 검증
    const camFieldsOk = c.cameras.every(
      (x) =>
        typeof x.id === 'string' &&
        x.id.length > 0 &&
        typeof x.lat === 'number' &&
        typeof x.lon === 'number' &&
        typeof x.distanceM === 'number' &&
        typeof x.type === 'string' &&
        !['parking', '기타'].includes(x.label) &&
        (x.speedLimit === null || (typeof x.speedLimit === 'number' && x.speedLimit > 0)) &&
        x.label !== '불법주정차',
    );
    const camDateOk = /^\d{4}-\d{2}-\d{2}$/.test(String(c.dataDate || ''));
    const camFilterOk = c.cameras.every((x) => x.offsetM <= c.bufferM && x.lateralM >= c.minLateralM && x.distanceM >= 0 && x.distanceM <= r.distanceM);
    const camSortedOk = c.cameras.every((x, i) => i === 0 || x.distanceM >= c.cameras[i - 1].distanceM);
    const camDedupOk = c.cameras.every(
      (x, i) => i === 0 || !(x.distanceM - c.cameras[i - 1].distanceM <= 60 && x.type === c.cameras[i - 1].type),
    );
    const zeroSpeedOk = c.cameras.every((x) => x.speedLimit !== 0);

    const pass =
      polyOk && fieldsOk && orderOk && rangeOk && distOk && routeNameOk && srcOk && voiceManeuvers >= 4 &&
      camFieldsOk && camDateOk && camFilterOk && camSortedOk && camDedupOk && zeroSpeedOk;
    if (pass) routeOk += 1;
    totalManeuvers += r.maneuvers.length;
    totalCameras += c.cameras.length;
    summaryLines.push(`${rn}-${dir}: ${(r.distanceM / 1000).toFixed(2)}km, 회전 ${voiceManeuvers}/${r.maneuvers.length}, 카메라 ${c.cameras.length}`);
    check(
      `1-${rn}-${dir} 경로·카메라 JSON 유효 (거리·회전수·카메라수·기준일)`,
      pass,
      `${(r.distanceM / 1000).toFixed(2)}km · pts ${r.polyline.length} · mans ${r.maneuvers.length} (voice ${voiceManeuvers}) · cams ${c.cameras.length} · 기준일 ${c.dataDate} · ` +
        `poly=${polyOk} fields=${fieldsOk} order=${orderOk} range=${rangeOk} dist=${distOk} camFields=${camFieldsOk} date=${camDateOk} filter=${camFilterOk} sorted=${camSortedOk} dedup=${camDedupOk}`,
    );
  }
}
check('1-ALL 8개 경로 전부 유효', routeOk === 8, `ok=${routeOk} totalManeuvers=${totalManeuvers} totalCameras=${totalCameras}`);

// ── 2. 경로가 실제 도로를 따라가는지(총거리 vs 직선거리 비율) ──────
const straight = {
  '9500-up': 42.29,
  '9500-down': 41.91,
  '1000-up': 26.07,
  '1000-down': 26.24,
  '1400-up': 28.5,
  '1400-down': 28.71,
  '1500-up': 24.41,
  '1500-down': 24.32,
};
let ratioOk = true;
const ratioDetail = [];
for (const rn of ROUTES) {
  for (const dir of DIRS) {
    const r = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${rn}-${dir}.json`), 'utf-8'));
    const ratio = r.distanceM / 1000 / straight[`${rn}-${dir}`];
    ratioDetail.push(`${rn}-${dir}:${ratio.toFixed(2)}`);
    if (ratio < 1.0 || ratio > 1.2) ratioOk = false;
  }
}
check('2-1 모든 경로 총거리/직선거리 비율 1.00~1.20 (우회 없음)', ratioOk, ratioDetail.join(' '));

// ── 3. 회전·분기 3단계 멘트 ────────────────────────────────────────
const mRight = { lat: 0, lon: 0, distanceM: 1000, type: 10, instruction: '강남대로/41에서 우회전', streetName: '강남대로 / 41', exitNumber: null, exitName: null };
const mLeft = { lat: 0, lon: 0, distanceM: 2000, type: 15, instruction: '고속터미널에서 좌회전', streetName: '신반포로', exitNumber: null, exitName: null };
const mExit = { lat: 0, lon: 0, distanceM: 3000, type: 20, instruction: '반포대교남단 출구로 진출', streetName: '', exitNumber: null, exitName: null };
const mRamp = { lat: 0, lon: 0, distanceM: 4000, type: 23, instruction: '오른쪽으로 계속 진행하여 일산/김포방면 100 진입', streetName: '100 / 수도권제1순환고속도로', exitNumber: '100', exitName: '100' };
check('3-1 cleanRoadName: 도로명만 남김', cleanRoadName('강남대로 / 41') === '강남대로' && cleanRoadName('120 / 경인고속도로') === '경인고속도로');
check('3-2 우회전 3단계 멘트', maneuverVoiceText(mRight, '500') === '500미터 전방 강남대로 우회전입니다.' && maneuverVoiceText(mRight, '300') === '300미터 전방 강남대로 우회전입니다.' && maneuverVoiceText(mRight, 'soon') === '잠시 후 강남대로 우회전입니다.', [maneuverVoiceText(mRight, '500'), maneuverVoiceText(mRight, 'soon')].join(' / '));
check('3-3 좌회전 3단계 멘트', maneuverVoiceText(mLeft, '500') === '500미터 전방 고속터미널 좌회전입니다.' && maneuverVoiceText(mLeft, 'soon') === '잠시 후 고속터미널 좌회전입니다.', maneuverBase(mLeft));
check('3-4 출구 진출(갈림길) 3단계 멘트 — 이정표 기반 안내', maneuverVoiceText(mExit, '500') === '500미터 전방, 반포대교남단 출구로 진출하세요.' && maneuverVoiceText(mExit, 'soon') === '잠시 후, 반포대교남단 출구로 진출하세요.', maneuverVoiceText(mExit, '500'));
check('3-5 분기 계속(고속도로 진입) 멘트 — 도로 이정표 포함', maneuverVoiceText(mRamp, '300') === '300미터 전방, 수도권제1순환고속도로, 오른쪽으로 계속 진행하여 일산, 김포 방면 100 진입하세요.', maneuverVoiceText(mRamp, '300'));

// ── 3b. 갈림길·IC·분기점·진출입 램프 1km 전 4단계 안내 ──────────
const mForkExit = { lat: 0, lon: 0, distanceM: 3000, type: 20, instruction: '올림픽대로/김포공항 방면 88 출구로 진출', streetName: '88 / 올림픽대로', exitNumber: null, exitName: '88' };
const mForkKeep = { lat: 0, lon: 0, distanceM: 4000, type: 24, instruction: '분기점에서 왼쪽으로 계속', streetName: '', exitNumber: null, exitName: null };
const mRampEntry = { lat: 0, lon: 0, distanceM: 5000, type: 18, instruction: '램프구간 진입', streetName: '', exitNumber: null, exitName: null };
const mForkByText = { lat: 0, lon: 0, distanceM: 6000, type: 10, instruction: '서울 방면 120 출구로 진출', streetName: '', exitNumber: null, exitName: null };
check(
  '3b-1 갈림길 판별: type 18·19·20·21·23·24 또는 방면·출구·분기점·진출·JC·IC·램프 문구',
  isForkManeuver(mForkExit) && isForkManeuver(mForkKeep) && isForkManeuver(mRampEntry) && isForkManeuver(mForkByText) &&
    isForkManeuver({ ...mRight, type: 18 }) && isForkManeuver({ ...mRight, type: 19 }) && isForkManeuver({ ...mRight, type: 21 }) && isForkManeuver({ ...mRight, type: 23 }) &&
    isForkManeuver({ ...mRight, type: 10, instruction: '판교JC 분기점 진출' }) && isForkManeuver({ ...mRight, type: 10, instruction: '김포IC 방면' }) &&
    !isForkManeuver(mRight) && !isForkManeuver(mLeft) && !isForkManeuver({ ...mRight, type: 9, instruction: '오른편 경인로/46 방향' }),
);
check(
  '3b-2 1km 전 멘트 예시 1: "1킬로미터 전방, 올림픽대로, 김포공항 방면 88 출구로 진출하세요."',
  maneuverVoiceText(mForkExit, '1km') === '1킬로미터 전방, 올림픽대로, 김포공항 방면 88 출구로 진출하세요.',
  maneuverVoiceText(mForkExit, '1km'),
);
check(
  '3b-3 1km 전 멘트 예시 2: "1킬로미터 전방, 분기점에서 왼쪽으로 계속 진행하세요."',
  maneuverVoiceText(mForkKeep, '1km') === '1킬로미터 전방, 분기점에서 왼쪽으로 계속 진행하세요.',
  maneuverVoiceText(mForkKeep, '1km'),
);
check(
  '3b-4 램프 진입 1km 멘트 + 이정표 도로명 보충(경인고속도로)',
  maneuverVoiceText({ ...mRamp, type: 17, instruction: '직진하여 120 램프구간 진입', streetName: '120 / 경인고속도로' }, '1km') === '1킬로미터 전방, 경인고속도로, 직진하여 120 램프구간 진입하세요.',
  maneuverVoiceText({ ...mRamp, type: 17, instruction: '직진하여 120 램프구간 진입', streetName: '120 / 경인고속도로' }, '1km'),
);
check(
  '3b-5 거리 구간: 일반 회전은 1km 없음(500m부터) · 갈림길은 1km(550<d<=1,100m) 추가',
  stageForDistance(1000) === null && stageForDistance(600) === null && stageForDistance(550) === '500' &&
    stageForDistance(1000, true) === '1km' && stageForDistance(600, true) === '1km' && stageForDistance(1100, true) === '1km' &&
    stageForDistance(1101, true) === null && stageForDistance(550, true) === '500',
  `regular1000=${stageForDistance(1000)} fork1000=${stageForDistance(1000, true)} fork1101=${stageForDistance(1101, true)}`,
);
{
  // 갈림길: 1km → 500m → 300m → 잠시 후 4단계가 한 번씩 발화된다
  const forkRoute = {
    route: '9500', direction: 'up', distanceM: 8000,
    polyline: [[37.5, 126.72], [37.51, 126.72]],
    maneuvers: [{ ...mForkExit, distanceM: 3000 }, { ...mRight, distanceM: 6000 }],
  };
  const forkCams = { route: '9500', direction: 'up', dataDate: '2026-10-20', cameras: [] };
  const seen = new Set();
  const stages = [];
  for (const delta of [1000, 500, 300, 100]) {
    const trig = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - delta, turnsOn: true, camerasOn: true, announced: seen });
    trig.forEach((t) => seen.add(t.key));
    stages.push(...trig.map((t) => `${t.stage}:${t.text}`));
  }
  check(
    '3b-6 갈림길 4단계 발화: 1km → 500m → 300m → 잠시 후 (각 1회)',
    stages.length === 4 &&
      stages[0] === '1km:1킬로미터 전방, 올림픽대로, 김포공항 방면 88 출구로 진출하세요.' &&
      stages[1].startsWith('500:500미터 전방, 올림픽대로, 김포공항 방면 88 출구로 진출하세요.') &&
      stages[2].startsWith('300:300미터 전방, 올림픽대로, 김포공항 방면 88 출구로 진출하세요.') &&
      stages[3].startsWith('soon:잠시 후, 올림픽대로, 김포공항 방면 88 출구로 진출하세요.'),
    stages.join(' | '),
  );
  const again = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - 500, turnsOn: true, camerasOn: true, announced: seen });
  check('3b-7 같은 갈림길 단계는 두 번 발화하지 않음', again.length === 0, again.map((t) => t.key).join(' '));
  const turnAt1km = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 1000, turnsOn: true, camerasOn: true, announced: new Set() });
  check('3b-8 일반 우회전은 1km 지점에서 발화하지 않음', turnAt1km.length === 0, turnAt1km.map((t) => `${t.kind}:${t.stage}:${t.text}`).join(' | '));
  const turnAt500 = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 500, turnsOn: true, camerasOn: true, announced: new Set() });
  check(
    '3b-9 일반 우회전은 500m 지점에서 기존 3단계 멘트로 발화',
    turnAt500.length === 1 && turnAt500[0].stage === '500' && turnAt500[0].text === '500미터 전방 강남대로 우회전입니다.',
    turnAt500.map((t) => t.text).join(' | '),
  );
  const forkOff = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - 1000, turnsOn: false, camerasOn: true, announced: new Set() });
  check('3b-10 회전안내 OFF면 갈림길 1km 안내도 없음', forkOff.length === 0, forkOff.map((t) => t.kind).join(','));
}
{
  // 실제 8개 경로(4개 노선 상·하행)의 갈림길 매뉴버 전부 1km 멘트·이정표 포함 확인
  let forkCount = 0, regularCount = 0;
  const bad = [];
  for (const rn of ROUTES) {
    for (const dir of DIRS) {
      const r = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${rn}-${dir}.json`), 'utf-8'));
      r.maneuvers.filter(isVoiceManeuver).forEach((m) => {
        if (isForkManeuver(m)) {
          forkCount += 1;
          const text = maneuverVoiceText(m, '1km');
          if (!text.startsWith('1킬로미터 전방, ') || text.includes('/') || !/(하세요|입니다)\.$/.test(text)) bad.push(`${rn}-${dir}:${text}`);
        } else {
          regularCount += 1;
        }
      });
    }
  }
  check('3b-11 4개 노선 8개 경로 갈림길 매뉴버 모두 1km 멘트 정상(이정표 기반·슬래시 없음)', forkCount >= 20 && regularCount >= 10 && bad.length === 0, `fork=${forkCount} regular=${regularCount} bad=${bad.slice(0, 2).join(' | ') || 'none'}`);
}

// 사소한 maneuver 제외
check(
  '3-6 직진·합류(continue)·유턴·도착·이름없는 분기 계속은 음성 제외',
  isVoiceManeuver({ ...mRight, type: 8 }) === false &&
    isVoiceManeuver({ ...mRight, type: 12 }) === false &&
    isVoiceManeuver({ ...mRight, type: 4 }) === false &&
    isVoiceManeuver({ ...mRight, type: 24, instruction: '분기점에서 왼쪽으로 계속', streetName: '' }) === false &&
    isVoiceManeuver({ ...mRight, type: 16, instruction: '왼편', streetName: '' }) === false &&
    isVoiceManeuver(mRight) === true,
);

// ── 4. 단속카메라 멘트 ─────────────────────────────────────────────
const camSignal = { id: 'T1', lat: 0, lon: 0, distanceM: 500, type: 'signal', label: '신호', speedLimit: 50 };
const camSpeed = { id: 'T2', lat: 0, lon: 0, distanceM: 900, type: 'speed', label: '과속', speedLimit: null };
const camCombo = { id: 'T3', lat: 0, lon: 0, distanceM: 1500, type: 'speed_signal', label: '과속·신호', speedLimit: 60 };
const camSection = { id: 'T4', lat: 0, lon: 0, distanceM: 2500, type: 'section', label: '구간', speedLimit: 80 };
check('4-1 신호 카메라 멘트 (제한속도 포함)', cameraVoiceText(camSignal, '500') === '500미터 전방 신호 단속카메라입니다. 제한속도 50입니다.' && cameraVoiceText(camSignal, '300') === '300미터 전방 신호 단속카메라입니다. 제한속도 50입니다.' && cameraVoiceText(camSignal, 'soon') === '잠시 후 신호 단속카메라입니다. 제한속도 50입니다.', cameraVoiceText(camSignal, '500'));
check('4-2 제한속도 null이면 속도 문구 생략', cameraVoiceText(camSpeed, '500') === '500미터 전방 과속 단속카메라입니다.', cameraVoiceText(camSpeed, '500'));
check('4-3 과속·신호 / 구간 라벨', cameraKindLabel(camCombo) === '과속 신호' && cameraVoiceText(camSection, 'soon') === '잠시 후 구간 단속카메라입니다. 제한속도 80입니다.', cameraVoiceText(camSection, 'soon'));
check('4-4 카메라·회전 공통 3단계 구간은 기존 stageForDistance', stageForDistance(500) === '500' && stageForDistance(300) === '300' && stageForDistance(100) === 'soon' && stageForDistance(600) === null);

// ── 5. 우선순위(카메라 → 회전 → 정류장) + 중복 방지 ──────────────
const fakeRoute = {
  route: '9500',
  direction: 'up',
  distanceM: 5000,
  polyline: [[37.5, 126.72], [37.51, 126.72], [37.52, 126.72]],
  maneuvers: [mRight, mLeft, mExit],
};
const fakeCams = { route: '9500', direction: 'up', dataDate: '2026-10-20', cameras: [camSignal, camSpeed] };
const announced = new Set();
const trig1 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 1000 - 500, turnsOn: true, camerasOn: true, announced });
const trig1Kinds = trig1.map((t) => `${t.kind}:${t.stage}`);
check(
  '5-1 500m 전방: 카메라가 회전보다 먼저 (카메라 → 회전)',
  trig1.some((t) => t.kind === 'camera') &&
    trig1.some((t) => t.kind === 'turn') &&
    trig1.findIndex((t) => t.kind === 'camera') < trig1.findIndex((t) => t.kind === 'turn'),
  trig1Kinds.join(' '),
);
trig1.forEach((t) => announced.add(t.key));
const trig2 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 1000 - 500, turnsOn: true, camerasOn: true, announced });
check('5-2 같은 위치에서 두 번째 호출은 중복 발화 없음', trig2.length === 0, JSON.stringify(trig2.map((t) => t.key)));
const trig3 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 1000 - 300, turnsOn: true, camerasOn: true, announced });
check('5-3 300m 단계는 새로 1회씩 발화', trig3.length === 2 && trig3.every((t) => t.stage === '300'), trig3.map((t) => `${t.kind}:${t.key}`).join(' '));
const trig4 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 1000 - 300, turnsOn: true, camerasOn: false, announced: new Set() });
check('5-4 단속카메라 OFF면 카메라 안내 없음', trig4.every((t) => t.kind === 'turn') && trig4.length === 1, JSON.stringify(trig4.map((t) => t.kind)));
const trig5 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 1000 - 300, turnsOn: false, camerasOn: true, announced: new Set() });
check('5-5 회전안내 OFF면 회전 안내 없음', trig5.every((t) => t.kind === 'camera') && trig5.length === 1, JSON.stringify(trig5.map((t) => t.kind)));
const trig6 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: true, camerasOn: true, announced: new Set() });
check('5-6 이미 지나간(현재 위치 뒤) 이벤트는 발화하지 않음', trig6.every((t) => t.distanceM >= 700), JSON.stringify(trig6.map((t) => `${t.kind}:${t.distanceM}`)));

// ── 6. 다음 회전/카메라 카드 정보 & 폴리라인 스냅 ────────────────
const nt = nextTurnInfo(fakeRoute, 920);
const nc = nextCameraInfo(fakeCams, 400);
check('6-1 다음 회전 카드: 1000m 지점 우회전, 남은 거리 80m', nt && nt.distanceM === 80 && nt.title === '강남대로 우회전', JSON.stringify(nt));
check('6-2 다음 카메라 카드: 500m 지점 신호 단속카메라, 남은 거리 100m', nc && nc.distanceM === 100 && nc.title === '신호 단속카메라', JSON.stringify(nc));
const snap = snapToPolyline([[37.5, 126.72], [37.51, 126.72], [37.52, 126.72]], { lat: 37.51, lng: 126.7205 });
check('6-3 폴리라인 스냅: 중간 지점 진행거리 약 1.11km, 이탈 0.5m 내외', snap && Math.abs(snap.distanceM - 1111.95) < 5 && snap.offsetM < 50, JSON.stringify(snap));
const snapStart = snapToPolyline([[37.5, 126.72], [37.51, 126.72]], { lat: 37.495, lng: 126.72 });
check('6-4 시작점보다 뒤면 진행거리 0', snapStart && snapStart.distanceM === 0, JSON.stringify(snapStart));

// ── 7. 음성 볼륨·속도·음높이 + 미니앱 갈림길 1km 반영 확인 ──────
{
  const voiceSrc = readFileSync(path.join(root, 'src', 'lib', 'voice.ts'), 'utf-8');
  check(
    '7-1 웹앱 모든 내비 음성: volume=1(최대) · rate=0.98 · pitch=1.02',
    /utterance\.volume = 1;/.test(voiceSrc) && /utterance\.rate = 0\.98;/.test(voiceSrc) && /utterance\.pitch = 1\.02;/.test(voiceSrc),
  );
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf-8');
  check(
    '7-2 미니앱 내비 음성 volume=1 · rate=0.98 · pitch=1.02',
    /utter\.volume = 1;/.test(html) && /utter\.rate = 0\.98;/.test(html) && /utter\.pitch = 1\.02;/.test(html),
  );
  check(
    '7-3 미니앱 갈림길 1km 4단계 안내: guideIsForkManeuver · guideForkVoiceText · GUIDE_FORK_MAX_M',
    /function guideIsForkManeuver\(m\)/.test(html) && /GUIDE_FORK_TYPES = \{ 18:1, 19:1, 20:1, 21:1, 23:1, 24:1 \}/.test(html) &&
      /function guideForkVoiceText\(m, stage\)/.test(html) && /GUIDE_FORK_MAX_M = 1100/.test(html) &&
      /if \(fork && d > 550 && d <= GUIDE_FORK_MAX_M\) return '1km';/.test(html) &&
      /if \(dm < -25 \|\| dm > \(fm \? GUIDE_FORK_MAX_M : 560\)\) continue;/.test(html) &&
      /var prefix = stage === '1km' \? '1킬로미터 전방'/.test(html) &&
      /if \(state\.navTurns && guide\.m\)/.test(html),
  );
}

rmSync(tempDir, { recursive: true, force: true });

console.log(summaryLines.join('\n'));
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
