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
  stageForTurnDistance,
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
  MIN_VOICE_GAP_MS,
  voiceUtterance,
  voicePriority,
  voiceBypassesCooldown,
  createVoiceCooldownState,
  filterVoiceQueue,
  stageAnnouncement,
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

// ── 3. 회전·분기 2단계 멘트 ────────────────────────────────────────
const mRight = { lat: 0, lon: 0, distanceM: 1000, type: 10, instruction: '강남대로/41에서 우회전', streetName: '강남대로 / 41', exitNumber: null, exitName: null };
const mBareRight = { lat: 0, lon: 0, distanceM: 1500, type: 10, instruction: '우회전', streetName: '', exitNumber: null, exitName: null };
const mLeft = { lat: 0, lon: 0, distanceM: 2000, type: 15, instruction: '고속터미널에서 좌회전', streetName: '신반포로', exitNumber: null, exitName: null };
const mExit = { lat: 0, lon: 0, distanceM: 3000, type: 20, instruction: '반포대교남단 출구로 진출', streetName: '', exitNumber: null, exitName: null };
const mRamp = { lat: 0, lon: 0, distanceM: 4000, type: 23, instruction: '오른쪽으로 계속 진행하여 일산/김포방면 100 진입', streetName: '100 / 수도권제1순환고속도로', exitNumber: '100', exitName: '100' };
check('3-1 cleanRoadName: 도로명만 남김', cleanRoadName('강남대로 / 41') === '강남대로' && cleanRoadName('120 / 경인고속도로') === '경인고속도로');
check(
  '3-2 우회전 2단계 멘트 — "500미터 후, 강남대로 우회전입니다." / "잠시 후, 강남대로 우회전입니다."',
  maneuverVoiceText(mRight, '500') === '500미터 후, 강남대로 우회전입니다.' && maneuverVoiceText(mRight, 'soon') === '잠시 후, 강남대로 우회전입니다.',
  [maneuverVoiceText(mRight, '500'), maneuverVoiceText(mRight, 'soon')].join(' / '),
);
check(
  '3-3 도로명 없는 회전 — "500미터 후, 우회전입니다." / "잠시 후, 우회전입니다."',
  maneuverVoiceText(mBareRight, '500') === '500미터 후, 우회전입니다.' && maneuverVoiceText(mBareRight, 'soon') === '잠시 후, 우회전입니다.',
  [maneuverVoiceText(mBareRight, '500'), maneuverVoiceText(mBareRight, 'soon')].join(' / '),
);
check('3-4 좌회전 2단계 멘트', maneuverVoiceText(mLeft, '500') === '500미터 후, 고속터미널 좌회전입니다.' && maneuverVoiceText(mLeft, 'soon') === '잠시 후, 고속터미널 좌회전입니다.', maneuverBase(mLeft));
check(
  '3-5 출구 진출(갈림길) 2단계 멘트 — "500미터 후, 반포대교남단 출구입니다." / "잠시 후, 반포대교남단 출구입니다."',
  maneuverVoiceText(mExit, '500') === '500미터 후, 반포대교남단 출구입니다.' && maneuverVoiceText(mExit, 'soon') === '잠시 후, 반포대교남단 출구입니다.',
  [maneuverVoiceText(mExit, '500'), maneuverVoiceText(mExit, 'soon')].join(' / '),
);
check(
  '3-5b 분기 계속(고속도로 진입) 멘트 — 이정표식 "일산 김포 방면 오른쪽 도로입니다." (출구번호 100 없음)',
  maneuverVoiceText(mRamp, '500') === '500미터 후, 일산 김포 방면 오른쪽 도로입니다.' &&
    maneuverVoiceText(mRamp, 'soon') === '잠시 후, 일산 김포 방면 오른쪽 도로입니다.',
  [maneuverVoiceText(mRamp, '500'), maneuverVoiceText(mRamp, 'soon')].join(' / '),
);

// ── 3b. 갈림길·IC·분기점·진출입 램프 500m → 잠시 후 2단계 안내 ───────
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
  '3b-2 갈림길 500m 멘트 예시: "500미터 후, 김포공항 방면 오른쪽 출구입니다."',
  maneuverVoiceText(mForkExit, '500') === '500미터 후, 김포공항 방면 오른쪽 출구입니다.',
  maneuverVoiceText(mForkExit, '500'),
);
check(
  '3b-3 갈림길 잠시 후 멘트 예시: "잠시 후, 김포공항 방면 오른쪽 출구입니다."',
  maneuverVoiceText(mForkExit, 'soon') === '잠시 후, 김포공항 방면 오른쪽 출구입니다.',
  maneuverVoiceText(mForkExit, 'soon'),
);
check(
  '3b-4 분기 계속 500m 멘트: "500미터 후, 왼쪽으로 계속입니다." / 램프 진입: "500미터 후, 경인고속도로 램프구간 진입입니다."',
  maneuverVoiceText(mForkKeep, '500') === '500미터 후, 왼쪽으로 계속입니다.' &&
    maneuverVoiceText({ ...mRamp, type: 17, instruction: '직진하여 120 램프구간 진입', streetName: '120 / 경인고속도로' }, '500') === '500미터 후, 경인고속도로 램프구간 진입입니다.',
  [maneuverVoiceText(mForkKeep, '500'), maneuverVoiceText({ ...mRamp, type: 17, instruction: '직진하여 120 램프구간 진입', streetName: '120 / 경인고속도로' }, '500')].join(' / '),
);
check(
  '3b-5 거리 구간 2단계: 회전·갈림길 500m(300m 초과~650m) → 잠시 후(≤300m), 단속카메라 300m(180~380m) → 잠시 후(≤120m)',
  stageForTurnDistance(650) === '500' && stageForTurnDistance(500) === '500' && stageForTurnDistance(301) === '500' &&
    stageForTurnDistance(300) === 'soon' && stageForTurnDistance(120) === 'soon' && stageForTurnDistance(0) === 'soon' &&
    stageForTurnDistance(651) === null && stageForTurnDistance(1000) === null && stageForTurnDistance(-1) === null &&
    stageForDistance(1000) === null && stageForDistance(550) === null && stageForDistance(500) === null &&
    stageForDistance(380) === '300' && stageForDistance(300) === '300' && stageForDistance(180) === '300' &&
    stageForDistance(179) === null && stageForDistance(120) === 'soon' && stageForDistance(121) === null,
  `turn500=${stageForTurnDistance(500)} turn300=${stageForTurnDistance(300)} turn650=${stageForTurnDistance(650)} turn651=${stageForTurnDistance(651)} cam300=${stageForDistance(300)} cam120=${stageForDistance(120)} cam500=${stageForDistance(500)}`,
);
{
  // 갈림길: 500m → 잠시 후 2단계만 발화된다
  const forkRoute = {
    route: '9500', direction: 'up', distanceM: 8000,
    polyline: [[37.5, 126.72], [37.51, 126.72]],
    maneuvers: [{ ...mForkExit, distanceM: 3000 }, { ...mRight, distanceM: 6000 }],
  };
  const forkCams = { route: '9500', direction: 'up', dataDate: '2026-10-20', cameras: [] };
  const seen = new Set();
  const stages = [];
  for (const delta of [1000, 700, 650, 600, 500, 320, 300, 200, 150, 100]) {
    const trig = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - delta, turnsOn: true, camerasOn: true, announced: seen });
    trig.forEach((t) => seen.add(t.key));
    stages.push(...trig.map((t) => `${t.stage}:${t.text}`));
  }
  check(
    '3b-6 갈림길 2단계 발화: 500m → 잠시 후 (각 1회, 1km·300미터 없음)',
    stages.length === 2 &&
      stages[0] === '500:500미터 후, 김포공항 방면 오른쪽 출구입니다.' &&
      stages[1] === 'soon:잠시 후, 김포공항 방면 오른쪽 출구입니다.',
    stages.join(' | '),
  );
  const again = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - 600, turnsOn: true, camerasOn: true, announced: seen });
  check('3b-7 같은 갈림길 단계는 두 번 발화하지 않음', again.length === 0, again.map((t) => t.key).join(' '));
  const turnAt1km = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 1000, turnsOn: true, camerasOn: true, announced: new Set() });
  check('3b-8 일반 우회전은 650m보다 먼 1km 지점에서는 발화하지 않음', turnAt1km.length === 0, turnAt1km.map((t) => `${t.kind}:${t.stage}:${t.text}`).join(' | '));
  const turnAt651 = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 651, turnsOn: true, camerasOn: true, announced: new Set() });
  check('3b-8b 일반 우회전은 651m 지점에서도 발화하지 않음 (최대 650m)', turnAt651.length === 0, turnAt651.map((t) => `${t.kind}:${t.stage}:${t.text}`).join(' | '));
  const turnAt500 = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 500, turnsOn: true, camerasOn: true, announced: new Set() });
  check(
    '3b-9 일반 우회전은 500m 지점에서 "500미터 후, 강남대로 우회전입니다." 발화',
    turnAt500.length === 1 && turnAt500[0].kind === 'turn' && turnAt500[0].fork === false && turnAt500[0].stage === '500' &&
      turnAt500[0].text === '500미터 후, 강남대로 우회전입니다.',
    turnAt500.map((t) => t.text).join(' | '),
  );
  const turnAt300 = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 6000 - 300, turnsOn: true, camerasOn: true, announced: new Set() });
  check(
    '3b-9b 일반 우회전은 300m 지점에서 "잠시 후, 강남대로 우회전입니다." 발화 ("300미터" 없음)',
    turnAt300.length === 1 && turnAt300[0].kind === 'turn' && turnAt300[0].stage === 'soon' &&
      turnAt300[0].text === '잠시 후, 강남대로 우회전입니다.' && !/300미터/.test(turnAt300[0].text),
    turnAt300.map((t) => t.text).join(' | '),
  );
  const forkOff = collectGuidanceTriggers({ route: forkRoute, cameras: forkCams, progressM: 3000 - 500, turnsOn: false, camerasOn: true, announced: new Set() });
  check('3b-10 회전안내 OFF면 갈림길 500m 안내도 없음', forkOff.length === 0, forkOff.map((t) => t.kind).join(','));
  const mSignLeft = { lat: 0, lon: 0, distanceM: 3000, type: 24, instruction: '서울 김포공항 방면 왼쪽 도로', streetName: '', exitNumber: null, exitName: null };
  check(
    '3b-12 사용자 예시 그대로: "500미터 후, 서울 김포공항 방면 왼쪽 도로입니다." → "잠시 후, 서울 김포공항 방면 왼쪽 도로입니다."',
    maneuverVoiceText(mSignLeft, '500') === '500미터 후, 서울 김포공항 방면 왼쪽 도로입니다.' &&
      maneuverVoiceText(mSignLeft, 'soon') === '잠시 후, 서울 김포공항 방면 왼쪽 도로입니다.',
    [maneuverVoiceText(mSignLeft, '500'), maneuverVoiceText(mSignLeft, 'soon')].join(' / '),
  );
}
{
  // 실제 8개 경로(4개 노선 상·하행)의 갈림길 매뉴버 전부 1km·잠시 후 멘트 확인
  let forkCount = 0, regularCount = 0;
  const bad = [];
  for (const rn of ROUTES) {
    for (const dir of DIRS) {
      const r = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${rn}-${dir}.json`), 'utf-8'));
      r.maneuvers.filter(isVoiceManeuver).forEach((m) => {
        if (isForkManeuver(m)) {
          forkCount += 1;
          const t1 = maneuverVoiceText(m, '500');
          const t2 = maneuverVoiceText(m, 'soon');
          if (!t1.startsWith('500미터 후, ') || !t1.endsWith('입니다.') || t1.includes('/') || /\b(?:way|exit)\b/i.test(t1) || /\d+[A-Za-z]/.test(t1) || /\d+\s*출구/.test(t1) || t1.length > 44) bad.push(`${rn}-${dir}:${t1}`);
          if (!t2.startsWith('잠시 후, ') || !t2.endsWith('입니다.') || /300미터|1킬로|500미터/.test(t2) || t2.includes('/') || /\b(?:way|exit)\b/i.test(t2) || /\d+[A-Za-z]/.test(t2) || /\d+\s*출구/.test(t2) || t2.length > 36) bad.push(`${rn}-${dir}:${t2}`);
        } else {
          regularCount += 1;
          const t3 = maneuverVoiceText(m, '500');
          const t4 = maneuverVoiceText(m, 'soon');
          if (!t3.startsWith('500미터 후, ') || !t3.endsWith('입니다.') || !t4.startsWith('잠시 후, ') || !t4.endsWith('입니다.') || /300미터|1킬로|500미터/.test(t4) || /\b(?:way|exit)\b/i.test(t3 + t4)) bad.push(`${rn}-${dir}:${t3}`);
        }
      });
    }
  }
  check('3b-11 4개 노선 8개 경로 모든 회전·갈림길 멘트 2단계 정상(짧은 말투·슬래시 없음)', forkCount >= 20 && regularCount >= 10 && bad.length === 0, `fork=${forkCount} regular=${regularCount} bad=${bad.slice(0, 2).join(' | ') || 'none'}`);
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

// ── 4. 단속카메라 멘트 (300m → 잠시 후 2단계) ───────────────────────
const camSignal = { id: 'T1', lat: 0, lon: 0, distanceM: 500, type: 'signal', label: '신호', speedLimit: 50 };
const camSpeed = { id: 'T2', lat: 0, lon: 0, distanceM: 900, type: 'speed', label: '과속', speedLimit: null };
const camCombo = { id: 'T3', lat: 0, lon: 0, distanceM: 1500, type: 'speed_signal', label: '과속·신호', speedLimit: 60 };
const camSection = { id: 'T4', lat: 0, lon: 0, distanceM: 2500, type: 'section', label: '구간', speedLimit: 80 };
check('4-1 신호 카메라 2단계 멘트 (제한속도 포함 · 500m 단계 없음)', cameraVoiceText(camSignal, '300') === '신호 단속카메라, 300미터 전입니다. 제한속도 50입니다.' && cameraVoiceText(camSignal, 'soon') === '잠시 후, 신호 단속카메라입니다. 제한속도 50입니다.' && !/500/.test(cameraVoiceText(camSignal, '500')), cameraVoiceText(camSignal, '300'));
check('4-2 제한속도 null이면 속도 문구 생략', cameraVoiceText(camSpeed, '300') === '과속 단속카메라, 300미터 전입니다.' && cameraVoiceText(camSpeed, 'soon') === '잠시 후, 과속 단속카메라입니다.', cameraVoiceText(camSpeed, '300'));
check('4-3 과속·신호 / 구간 라벨', cameraKindLabel(camCombo) === '과속 신호' && cameraVoiceText(camSection, 'soon') === '잠시 후, 구간 단속카메라입니다. 제한속도 80입니다.', cameraVoiceText(camSection, 'soon'));
check('4-4 단속카메라 전용 2단계 구간: 300m(180~380m) → 잠시 후(≤120m), 500m 없음', stageForDistance(280) === '300' && stageForDistance(200) === '300' && stageForDistance(100) === 'soon' && stageForDistance(500) === null && stageForDistance(400) === null);

// ── 5. 우선순위(카메라 → 회전 → 정류장) + 중복 방지 + 6초 쿨다운 ──────
const fakeRoute = {
  route: '9500',
  direction: 'up',
  distanceM: 5000,
  polyline: [[37.5, 126.72], [37.51, 126.72], [37.52, 126.72]],
  maneuvers: [mRight, mLeft, mExit],
};
const fakeCams = { route: '9500', direction: 'up', dataDate: '2026-10-20', cameras: [camSignal, camSpeed] };
const announced = new Set();
// progress 700m: camSpeed(900m, 200m 앞) 300m 단계 + mRight(1000m, 300m 앞) 300m 단계 — camSignal(500m)은 이미 지남
const trig1 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: true, camerasOn: true, announced });
const trig1Kinds = trig1.map((t) => `${t.kind}:${t.stage}`);
check(
  '5-1 300m 전방: 카메라(300m 전)가 회전(잠시 후)보다 먼저 (카메라 → 회전)',
  trig1.some((t) => t.kind === 'camera') &&
    trig1.some((t) => t.kind === 'turn') &&
    trig1.findIndex((t) => t.kind === 'camera') < trig1.findIndex((t) => t.kind === 'turn') &&
    trig1.find((t) => t.kind === 'camera').stage === '300' &&
    trig1.find((t) => t.kind === 'turn').stage === 'soon',
  trig1Kinds.join(' '),
);
trig1.forEach((t) => announced.add(t.key));
const trig2 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: true, camerasOn: true, announced });
check('5-2 같은 위치에서 두 번째 호출은 중복 발화 없음', trig2.length === 0, JSON.stringify(trig2.map((t) => t.key)));
const trig3 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 900, turnsOn: true, camerasOn: true, announced });
check('5-3 잠시 후 단계는 새로 1회씩 발화 (camSpeed 카메라 잠시 후 — 회전 잠시 후는 이미 안내됨)', trig3.length === 1 && trig3[0].kind === 'camera' && trig3[0].stage === 'soon', trig3.map((t) => `${t.kind}:${t.key}`).join(' '));
const trig4 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: true, camerasOn: false, announced: new Set() });
check('5-4 단속카메라 OFF면 카메라 안내 없음', trig4.every((t) => t.kind === 'turn') && trig4.length === 1, JSON.stringify(trig4.map((t) => t.kind)));
const trig5 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: false, camerasOn: true, announced: new Set() });
check('5-5 회전안내 OFF면 회전 안내 없음', trig5.every((t) => t.kind === 'camera') && trig5.length === 1, JSON.stringify(trig5.map((t) => t.kind)));
const trig6 = collectGuidanceTriggers({ route: fakeRoute, cameras: fakeCams, progressM: 700, turnsOn: true, camerasOn: true, announced: new Set() });
check('5-6 이미 지나간(현재 위치 뒤) 이벤트는 발화하지 않음', trig6.every((t) => t.distanceM >= 700), JSON.stringify(trig6.map((t) => `${t.kind}:${t.distanceM}`)));

// ── 5b. 6초 쿨다운 필터 (MIN_VOICE_GAP_MS = 6000) ────────────────
{
  const V = (kind, text, stage = null) => voiceUtterance(kind, text, stage);
  const state = createVoiceCooldownState();
  const sto = V('stop', '300미터 전, 계산역.', '300');
  const sto2 = V('stop', '300미터 전, 부평역.', '300');
  const turn = V('turn', '300미터 전, 강남대로 우회전.', '300');
  const cam = V('camera', '300미터 전방 신호 단속카메라입니다. 제한속도 50입니다.', '300');
  const forkSoon = V('fork', '잠시 후, 올림픽대로 88 출구.', 'soon');
  const fork500 = V('fork', '500미터 후, 올림픽대로 김포공항 방면 88 출구.', '500');

  check('5b-1 MIN_VOICE_GAP_MS = 6000 · 우선순위(정류장 1 < 회전·갈림길 500m 2 < 카메라·갈림길 잠시 후 3)',
    MIN_VOICE_GAP_MS === 6000 && sto.priority === 1 && turn.priority === 2 && fork500.priority === 2 && cam.priority === 3 && forkSoon.priority === 3 && forkSoon.bypass === true && cam.bypass === true && turn.bypass === false && sto.bypass === false,
    `gap=${MIN_VOICE_GAP_MS} prio=${sto.priority}/${turn.priority}/${cam.priority} bypass=${cam.bypass}/${forkSoon.bypass}`);

  // 발화 이력 없음 → 첫 후보 통과, 같은 틱의 같은 우선순위 이하는 억제
  const r0 = filterVoiceQueue([sto, sto2], state, 100000);
  check('5b-2 발화 이력 없으면 첫 후보만 통과, 같은 틱 같은 우선순위 중복(정류장 2개)은 억제', r0.speak.length === 1 && r0.speak[0].text === sto.text && r0.skipped.length === 1, `${r0.speak.length}/${r0.skipped.length}`);

  // 직전 발화 6초 이내: 같은 우선순위 이하(정류장) 스킵
  const t0 = 200000;
  const afterStop = { lastSpokenAt: t0, lastPriority: 1 };
  const r1 = filterVoiceQueue([sto2], afterStop, t0 + 1000);
  check('5b-3 직전 발화 후 6초 이내 같은 우선순위 이하(정류장 1 ≤ 1)는 건너뜀(지연 없음)', r1.speak.length === 0 && r1.skipped.length === 1, `speak=${r1.speak.length} skipped=${r1.skipped.length}`);
  const r2 = filterVoiceQueue([sto2], afterStop, t0 + 5999);
  check('5b-4 6초 직전(5,999ms)까지는 쿨다운', r2.speak.length === 0 && r2.skipped.length === 1, `speak=${r2.speak.length}`);
  const r3 = filterVoiceQueue([sto2], afterStop, t0 + 6000);
  check('5b-5 정확히 6초(6,000ms)가 지나면 다시 발화', r3.speak.length === 1 && r3.skipped.length === 0, `speak=${r3.speak.length}`);

  // 낮은 우선순위가 쿨다운 중 들어오면 스킵, 높은 우선순위는 통과
  const afterTurn = { lastSpokenAt: t0, lastPriority: 2 };
  const r4 = filterVoiceQueue([sto2], afterTurn, t0 + 2000);
  check('5b-6 회전(2) 직후 6초 이내 정류장(1)은 스킵', r4.speak.length === 0 && r4.skipped.length === 1, `speak=${r4.speak.length}`);
  const r5 = filterVoiceQueue([sto2, turn], afterStop, t0 + 2000);
  check('5b-7 정류장(1) 직후라도 더 높은 우선순위 회전(2)은 통과 — 같은 틱에서 정류장은 스킵, 회전만 발화', r5.speak.length === 1 && r5.speak[0].kind === 'turn' && r5.skipped.length === 1 && r5.skipped[0].kind === 'stop', `speak=${r5.speak.map((x) => x.kind).join(',')} skipped=${r5.skipped.map((x) => x.kind).join(',')}`);

  // 안전 직결 고우선순위(카메라·갈림길 잠시 후)는 쿨다운 중에도 통과
  const afterCam = { lastSpokenAt: t0, lastPriority: 3 };
  const r6 = filterVoiceQueue([sto2, fork500, cam], afterCam, t0 + 1000);
  check('5b-8 카메라(3) 직후 6초 이내라도 카메라는 통과, 일반 회전(갈림길 500m·정류장)은 스킵', r6.speak.length === 1 && r6.speak[0].kind === 'camera' && r6.skipped.length === 2, `speak=${r6.speak.map((x) => x.kind).join(',')} skipped=${r6.skipped.map((x) => x.kind).join(',')}`);
  const r7 = filterVoiceQueue([forkSoon, sto2], afterCam, t0 + 1000);
  check('5b-9 같은 우선순위(3)라도 갈림길 "잠시 후"는 bypass 로 쿨다운 중에도 통과', r7.speak.length === 1 && r7.speak[0].kind === 'fork' && r7.speak[0].stage === 'soon' && r7.skipped.length === 1, `speak=${r7.speak.map((x) => `${x.kind}:${x.stage}`).join(',')}`);
  const r8 = filterVoiceQueue([cam, sto2, forkSoon], createVoiceCooldownState(), t0);
  check('5b-10 한 틱에 카메라+정류장+갈림길 잠시 후: 첫 통과 후에도 bypass 둘은 함께 통과, 정류장만 스킵', r8.speak.length === 2 && r8.speak.every((x) => x.bypass) && r8.skipped.length === 1 && r8.skipped[0].kind === 'stop', `speak=${r8.speak.map((x) => x.kind).join(',')} skipped=${r8.skipped.map((x) => x.kind).join(',')}`);

  // 종점 도착은 고우선순위 bypass 로 쿨다운 중에도 통과
  const arr = V('arrival', '종점 매헌시민의숲.양재꽃시장에 도착했습니다. 안내를 종료합니다.', 'soon');
  const r9 = filterVoiceQueue([arr], { lastSpokenAt: t0, lastPriority: 3 }, t0 + 500);
  check('5b-11 종점 도착 안내는 쿨다운 중에도 통과', arr.priority === 3 && arr.bypass === true && r9.speak.length === 1, `priority=${arr.priority} bypass=${arr.bypass}`);
  check('5b-12 시작 멘트 우선순위 0 — 시작 직후 어떤 실제 안내(≥1)도 막지 않음', V('start', '9500번 상행 실시간 안내를 시작합니다.').priority === 0 && filterVoiceQueue([sto], { lastSpokenAt: t0, lastPriority: 0 }, t0 + 500).speak.length === 1);
}

// ── 6. 다음 회전/카메라 카드 정보 & 폴리라인 스냅 ────────────────
const nt = nextTurnInfo(fakeRoute, 920);
const nc = nextCameraInfo(fakeCams, 400);
check('6-1 다음 회전 카드: 1000m 지점 우회전, 남은 거리 80m', nt && nt.distanceM === 80 && nt.title === '강남대로 우회전', JSON.stringify(nt));
check('6-2 다음 카메라 카드: 500m 지점 신호 단속카메라, 남은 거리 100m', nc && nc.distanceM === 100 && nc.title === '신호 단속카메라', JSON.stringify(nc));
const snap = snapToPolyline([[37.5, 126.72], [37.51, 126.72], [37.52, 126.72]], { lat: 37.51, lng: 126.7205 });
check('6-3 폴리라인 스냅: 중간 지점 진행거리 약 1.11km, 이탈 0.5m 내외', snap && Math.abs(snap.distanceM - 1111.95) < 5 && snap.offsetM < 50, JSON.stringify(snap));
const snapStart = snapToPolyline([[37.5, 126.72], [37.51, 126.72]], { lat: 37.495, lng: 126.72 });
check('6-4 시작점보다 뒤면 진행거리 0', snapStart && snapStart.distanceM === 0, JSON.stringify(snapStart));

// ── 7. 음성 볼륨·속도·음높이 + 미니앱 2단계·6초 쿨다운 반영 확인 ──────
{
  const voiceSrc = readFileSync(path.join(root, 'src', 'lib', 'voice.ts'), 'utf-8');
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf-8');
  check(
    '7-1 웹앱 모든 내비 음성: volume=1(최대) · rate=0.98 · pitch=1.02',
    /utterance\.volume = 1;/.test(voiceSrc) && /utterance\.rate = 0\.98;/.test(voiceSrc) && /utterance\.pitch = 1\.02;/.test(voiceSrc),
  );
  check(
    '7-2 미니앱 내비 음성 volume=1 · rate=0.98 · pitch=1.02',
    /utter\.volume = 1;/.test(html) && /utter\.rate = 0\.98;/.test(html) && /utter\.pitch = 1\.02;/.test(html),
  );
  check(
    '7-3 미니앱 갈림길 2단계(1km → 잠시 후)·300m 2단계·6초 쿨다운 반영',
    /function guideIsForkManeuver\(m\)/.test(html) && /GUIDE_FORK_TYPES = \{ 18:1, 19:1, 20:1, 21:1, 23:1, 24:1 \}/.test(html) &&
      /GUIDE_FORK_MIN_M = 550/.test(html) && /GUIDE_FORK_MAX_M = 1100/.test(html) && /GUIDE_FORK_SOON_M = 180/.test(html) &&
      /GUIDE_300_MIN_M = 180/.test(html) && /GUIDE_300_MAX_M = 380/.test(html) && /GUIDE_SOON_MAX_M = 120/.test(html) &&
      /if \(d >= GUIDE_FORK_MIN_M && d <= GUIDE_FORK_MAX_M\) return '1km';/.test(html) &&
      /if \(d >= GUIDE_300_MIN_M && d <= GUIDE_300_MAX_M\) return '300';/.test(html) &&
      /if \(dm < -25 \|\| dm > \(fm \? GUIDE_FORK_MAX_M : GUIDE_300_MAX_M\)\) continue;/.test(html) &&
      /if \(dc < -25 \|\| dc > GUIDE_300_MAX_M\) continue;/.test(html) &&
      /function guideForkVoiceText\(m, stage\)/.test(html) &&
      /var prefix = soon \? '잠시 후' : stage === '1km' \? '1킬로 전' : '300미터 전';/.test(html) &&
      /MIN_VOICE_GAP_MS = 6000/.test(html) && /function filterVoiceQueue\(items, state, now\)/.test(html) &&
      /var inCooldown = lastAt > 0 && now - lastAt < MIN_VOICE_GAP_MS;/.test(html) &&
      /if \(item\.bypass === true \|\| item\.priority > lastPrio\)/.test(html) &&
      /if \(state\.navTurns && guide\.m\)/.test(html),
  );
  check(
    '7-4 미니앱에 500m 단계·"다음 정류장은" 멘트 제거',
    !/500미터/.test(html) && !/500미터 전방/.test(html) && !/function nextStopAnnouncement\(/.test(html) && !/다음 정류장은 /.test(html) && !/stage === '500'/.test(html) && !/'500'/.test(html),
  );
}

// ── 8. 이정표식 한글 갈림길 안내 · 여의상류IC 직진 · 구간단속 카메라 · 내비 유지 ──
{
  const nav9500up = JSON.parse(readFileSync(path.join(root, 'public/routes-nav/9500-up.json'), 'utf-8'));
  check(
    '8-1 9500-up 여의상류IC 진출 안내 없음 — 올림픽대로 계속 직진',
    !nav9500up.maneuvers.some((m) => /여의상류/.test(m.instruction) || /여의상류/.test(String(m.streetName || ''))),
    nav9500up.maneuvers.filter((m) => /여의상류/.test(m.instruction)).map((m) => m.instruction).join(' | ') || 'none',
  );
  const snapYeoui = snapToPolyline(nav9500up.polyline, { lat: 37.5158, lng: 126.9357 });
  check(
    '8-2 9500-up 폴리라인 여의상류IC(37.5158,126.9357) 본선 직진 통과',
    Boolean(snapYeoui) && snapYeoui.offsetM <= 30,
    snapYeoui ? `offset=${snapYeoui.offsetM.toFixed(1)}m dist=${Math.round(snapYeoui.distanceM)}m` : 'no snap',
  );
  const camUp = JSON.parse(readFileSync(path.join(root, 'public/cameras/9500-up.json'), 'utf-8'));
  const camDown = JSON.parse(readFileSync(path.join(root, 'public/cameras/9500-down.json'), 'utf-8'));
  const upSec = camUp.cameras.filter((c) => c.type === 'section');
  const downSec = camDown.cameras.filter((c) => c.type === 'section');
  const upStart = upSec.find((c) => c.sectionPos === 'start');
  const upEnd = upSec.find((c) => c.sectionPos === 'end');
  check(
    '8-3 9500-up 가양대교 남단 지난 구간단속 추가 — 염창교 앞 시점 → 여의교 앞 종점 (6.419km·80)',
    upSec.length === 2 && Boolean(upStart) && Boolean(upEnd) &&
      /염창교/.test(upStart.location || '') && /여의교/.test(upEnd.location || '') &&
      upSec.every((c) => c.sectionLengthM === 6.419 && c.speedLimit === 80) &&
      upStart.distanceM > 26000 && upEnd.distanceM - upStart.distanceM > 6000 && upEnd.distanceM - upStart.distanceM < 6800,
    upSec.map((c) => `${c.sectionPos}:${c.location}@${c.distanceM}`).join(' | ') || 'none',
  );
  check(
    '8-4 9500-down 올림픽대로 구간단속 포함 — 한강공원양화지구 → 궁산근린공원 (5.094km·80)',
    downSec.length === 2 && downSec.some((c) => c.sectionPos === 'start' && /양화지구/.test(c.location || '')) &&
      downSec.some((c) => c.sectionPos === 'end' && /궁산/.test(c.location || '')) &&
      downSec.every((c) => c.sectionLengthM === 5.094 && c.speedLimit === 80),
    downSec.map((c) => `${c.sectionPos}:${c.location}@${c.distanceM}`).join(' | ') || 'none',
  );
  let forkPhraseCount = 0;
  const notSignpost = [];
  for (const rn of ROUTES) {
    for (const dir of DIRS) {
      const r = JSON.parse(readFileSync(path.join(root, 'public/routes-nav', `${rn}-${dir}.json`), 'utf-8'));
      r.maneuvers.filter(isVoiceManeuver).filter(isForkManeuver).forEach((m) => {
        forkPhraseCount += 1;
        for (const t of [maneuverVoiceText(m, '500'), maneuverVoiceText(m, 'soon')]) {
          if (!/방면\s+(?:(?:왼쪽|오른쪽)\s+)?(?:도로|출구|직진)입니다\.$/.test(t) || /[A-Za-z]/.test(t) || /\d+\s*출구/.test(t)) notSignpost.push(`${rn}-${dir}:${t}`);
        }
      });
    }
  }
  check(
    '8-5 전 노선 갈림길 멘트 이정표식 한글("OO 방면 왼쪽 도로 / 오른쪽 출구 / 직진입니다") — 영문·출구번호 없음',
    forkPhraseCount >= 30 && notSignpost.length === 0,
    `forks=${forkPhraseCount} bad=${notSignpost.slice(0, 2).join(' | ') || 'none'}`,
  );
  const routePageSrc = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf-8');
  const wakeSrc = readFileSync(path.join(root, 'src', 'hooks', 'useNavWakeLock.ts'), 'utf-8');
  const liveSrc = readFileSync(path.join(root, 'src', 'hooks', 'useLiveNavigation.ts'), 'utf-8');
  check(
    '8-6 내비 중 화면 꺼짐 방지 — 내비 활성 동안 Wake Lock 요청·visibilitychange 재획득·종료/언마운트 시 release',
    /useNavWakeLock\(navActive\)/.test(routePageSrc) && /wakeLock\.request\('screen'\)/.test(wakeSrc) &&
      /visibilitychange/.test(wakeSrc) && /document\.visibilityState === 'visible'/.test(wakeSrc) && /release\(\)/.test(wakeSrc),
  );
  check(
    '8-7 앱 열려 있는 동안 내비 유지 — 탭 전환·새로고침 시 sessionStorage 복원, GPS 일시 오류로 자동 종료 안 함',
    /manibus\.navActive/.test(routePageSrc) && /sessionStorage\.setItem\(NAV_ACTIVE_KEY/.test(routePageSrc) &&
      /loadSavedNav\(\)/.test(routePageSrc) && /startGps\(\)/.test(routePageSrc) &&
      /GPS_RETRY_DELAY_MS/.test(liveSrc) && /if \(mountedRef\.current && modeRef\.current === 'gps'\) beginWatch\(\)/.test(liveSrc) &&
      !/clearTimers\(\);\s*setMode\('idle'\);\s*setGpsError\(message\)/.test(liveSrc),
  );
}

// ── 9. 9500번 하행 이수교차로: 김포공항 방면 출구 아님 → 현충원 방면 직진 ──
try {
  const downJson = JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', '9500-down.json'), 'utf8'));
  const isu = downJson.maneuvers.find((m) => Math.abs(m.lat - 37.5018) < 0.003 && Math.abs(m.lon - 126.9815) < 0.003);
  check('9-1 9500번 하행 이수교차로 부근 매뉴버 = "현충원 방면 직진" (김포공항 방면 아님)',
    Boolean(isu) && isu.instruction === '현충원 방면 직진' && !JSON.stringify(downJson.maneuvers).includes('김포공항 방면'),
    isu ? `${isu.instruction} @ ${isu.lat},${isu.lon} (${isu.distanceM}m)` : 'not found');
  const isuVoice = isu ? [maneuverVoiceText(isu, '500'), maneuverVoiceText(isu, 'soon')] : [];
  check('9-2 이수교차로 음성: "500미터 후/잠시 후, 현충원 방면 직진입니다." (갈림길 2단계 유지)',
    isuVoice[0] === '500미터 후, 현충원 방면 직진입니다.' && isuVoice[1] === '잠시 후, 현충원 방면 직진입니다.', isuVoice.join(' / '));
  const mStraightSign = { lat: 0, lon: 0, distanceM: 5000, type: 20, instruction: '현충원 방면 직진', streetName: '88 / 올림픽대로', exitNumber: null, exitName: null };
  check('9-3 이정표식 "OO 방면 직진" 문구 지원 — 기본 문구·음성 모두', maneuverBase(mStraightSign) === '현충원 방면 직진' && maneuverVoiceText(mStraightSign, 'soon') === '잠시 후, 현충원 방면 직진입니다.', maneuverBase(mStraightSign));
  // 63빌딩 아래 램프 → 올림픽대로 합류: 램프 곡선 좌표가 폴리라인에 반영됐는지
  const downPoly = downJson.polyline;
  const distM = (a, b) => { const R = 6371000; const t = Math.PI / 180; const h = Math.sin(((b[0] - a[0]) * t) / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(((b[1] - a[1]) * t) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const cum = [0]; for (let i = 0; i < downPoly.length - 1; i++) cum.push(cum[i] + distM(downPoly[i], downPoly[i + 1]));
  const rampPt = [37.517978, 126.94108]; // Naver 공식 busPath 63빌딩 아래 램프(여의상류IC) 정점
  let bi = 0; let bd = Infinity; downPoly.forEach((p, i) => { const d = distM(p, rampPt); if (d < bd) { bd = d; bi = i; } });
  check('9-4 [실경로] 9500-down 폴리라인: 이수(현충원 직진) 뒤 63빌딩 아래 램프(37.51798,126.94108)를 따라 올림픽대로 합류',
    bd <= 3 && cum[bi] > 12000 && cum[bi] < 13500, `nearest=${bd.toFixed(1)}m @ ${Math.round(cum[bi])}m`);
  // 램프 구간(12~14km)에 직선 끊김(>200m) 없음
  let maxGap = 0; for (let i = 0; i < downPoly.length - 1; i++) { if (cum[i] >= 11800 && cum[i] < 13280) maxGap = Math.max(maxGap, distM(downPoly[i], downPoly[i + 1])); }
  check('9-5 9500-down 램프 구간 폴리라인 촘촘함(합류 전까지 최대 점 간격 ≤130m) · 전체 길이 = distanceM', maxGap <= 130 && Math.abs(cum[cum.length - 1] - downJson.distanceM) <= 1, `maxGap=${maxGap.toFixed(0)}m len=${Math.round(cum[cum.length - 1])} json=${downJson.distanceM}`);
  const mergeM = downJson.maneuvers.find((m) => m.instruction === '올림픽대로 합류');
  check('9-6 올림픽대로 합류 매뉴버: 램프 정점(≈12.86km) 뒤 공식 합류(≈13.56km) · 음성 "500미터 후, 올림픽대로 합류입니다."',
    Boolean(mergeM) && mergeM.type === 25 && mergeM.distanceM > cum[bi] && mergeM.distanceM - cum[bi] < 800 && mergeM.distanceM < 14000 && maneuverVoiceText(mergeM, '500') === '500미터 후, 올림픽대로 합류입니다.', mergeM ? `${mergeM.distanceM}m ${maneuverVoiceText(mergeM, '500')}` : 'missing');
  // 단속카메라: 바뀐 폴리라인 기준 거리 재계산 일치 · 기존 가양대교 구간단속 보존
  const downCams = JSON.parse(readFileSync(path.join(root, 'public/cameras/9500-down.json'), 'utf8')).cameras;
  const snapDist = (lat, lon) => { let best = Infinity; let bc = 0; for (let i = 0; i < downPoly.length - 1; i++) { const a = downPoly[i]; const b = downPoly[i + 1]; const ml = ((a[0] + b[0]) / 2) * Math.PI / 180; const vx = (lo0, la0, lo1, la1) => [(lo1 - lo0) * 111320 * Math.cos(ml), (la1 - la0) * 110574]; const [abx, aby] = vx(a[1], a[0], b[1], b[0]); const [acx, acy] = vx(a[1], a[0], lon, lat); const l2 = abx * abx + aby * aby; const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (abx * acx + aby * acy) / l2)); const d = Math.hypot(acx - abx * t, acy - aby * t); if (d < best) { best = d; bc = cum[i] + Math.hypot(abx, aby) * t; } } return { dist: bc, offset: best }; };
  const camMismatch = downCams.filter((c) => Math.abs(snapDist(c.lat, c.lon).dist - c.distanceM) > 2 || snapDist(c.lat, c.lon).offset > 60);
  const sortedCams = [...downCams].every((c, i) => i === 0 || c.distanceM > downCams[i - 1].distanceM);
  const secs = downCams.filter((c) => c.type === 'section');
  check('9-7 단속카메라 6개 모두 새 폴리라인 기준 거리 일치(±2m) · 순서 오름차순 · 올림픽대로 본선 J7879 제외 · 현충로→노들로 J9476 포함',
    downCams.length === 6 && camMismatch.length === 0 && sortedCams &&
      !downCams.some((c) => c.id === 'J7879') &&
      downCams.some((c) => c.id === 'J9476' && c.type === 'signal' && /동작역.*노들역/.test(c.location || '')),
    camMismatch.map((c) => `${c.location}:${c.distanceM}→${Math.round(snapDist(c.lat, c.lon).dist)}`).join(' | ') || downCams.map((c) => `${c.id}:${c.type}:${c.distanceM}`).join(' '));
  check('9-8 가양대교 구간단속 보존: 한강공원양화지구 → 궁산근린공원 (5.094km·80) · 거리 재계산(≈19.2km → ≈24.3km)',
    secs.length === 2 && secs.every((c) => c.sectionLengthM === 5.094 && c.speedLimit === 80) &&
      secs.some((c) => c.sectionPos === 'start' && Math.abs(c.distanceM - 19205) <= 10) && secs.some((c) => c.sectionPos === 'end' && Math.abs(c.distanceM - 24318) <= 10),
    secs.map((c) => `${c.sectionPos}:${c.distanceM}`).join(' '));
} catch (e) {
  check('9-0 9500-down.json 검사', false, String(e));
}

// ── 10. 전수 감사(2027-01-01) 확정 버그 수정 검증 ─────────────────
{
  const loadNav = (id) => JSON.parse(readFileSync(path.join(root, 'public', 'routes-nav', `${id}.json`), 'utf-8'));
  const loadCams = (id) => JSON.parse(readFileSync(path.join(root, 'public', 'cameras', `${id}.json`), 'utf-8'));
  const routesSrc = readFileSync(path.join(root, 'src', 'data', 'routes.ts'), 'utf-8');
  const routeBody = routesSrc.slice(routesSrc.indexOf('export const ROUTES'))
    .replace(/export const ROUTES\s*:\s*Record<RouteName,\s*RouteData>\s*=/, 'const ROUTES =')
    .replace(/export const /g, 'const ');
  const ROUTES_DATA = new Function(`${routeBody}\nreturn ROUTES;`)();
  const keyByNum = {};
  for (const k of Object.keys(ROUTES_DATA)) keyByNum[ROUTES_DATA[k].routeNumber] = k;

  const expectedLengths = { '9500-up': 48475, '9500-down': 46252, '1000-up': 26657, '1000-down': 27360, '1400-up': 30628, '1400-down': 30669, '1500-up': 27074, '1500-down': 25606 };
  const lenBad = [];
  for (const [id, exp] of Object.entries(expectedLengths)) {
    const r = loadNav(id);
    const srcOk = /네이버 지도/.test(r.source) && /OpenStreetMap/.test(r.source);
    if (Math.abs(r.distanceM - exp) > 1 || !srcOk) lenBad.push(`${id}:${r.distanceM}${srcOk ? '' : ':src'}`);
  }
  check('10-1 8개 노선 폴리라인 = Naver 공식 busPath(트림·증밀) 거리 일치 · source 표기', lenBad.length === 0, lenBad.join(' ') || Object.entries(expectedLengths).map(([k, v]) => `${k}:${v}`).join(' '));

  // H2 9500-up: 벌말로 → 개화동로 우측 유턴 → 88/올림픽대로
  const up9500 = loadNav('9500-up');
  const uturn = up9500.maneuvers.find((m) => m.type === 12 && /개화동로.*유턴/.test(m.instruction));
  const uturnSnap = snapToPolyline(up9500.polyline, { lat: 37.5822, lng: 126.79823 });
  check('10-2 H2 9500-up 개화동로 우측 유턴 매뉴버 · 공식 경로 통과 · 벌말로 매뉴버 제거',
    Boolean(uturn) && uturn.distanceM > 18900 && uturn.distanceM < 19200 &&
      Boolean(uturnSnap) && uturnSnap.offsetM < 5 && uturnSnap.distanceM > 18900 && uturnSnap.distanceM < 19300 &&
      !up9500.maneuvers.some((m) => /벌말로/.test(String(m.streetName || '')) || /벌말로/.test(String(m.instruction || ''))),
    uturn ? `${uturn.distanceM}m ${uturn.instruction} · snap=${uturnSnap ? `${uturnSnap.offsetM.toFixed(1)}m@${Math.round(uturnSnap.distanceM)}` : 'none'}` : 'missing');
  const uturnVoice = uturn ? [maneuverVoiceText(uturn, '500'), maneuverVoiceText(uturn, 'soon')] : [];
  check('10-3 H2 유턴 음성 안내(2단계) — "500미터 후/잠시 후, 개화동로 유턴입니다."',
    Boolean(uturn) && isVoiceManeuver(uturn) && uturnVoice[0] === '500미터 후, 개화동로 유턴입니다.' && uturnVoice[1] === '잠시 후, 개화동로 유턴입니다.',
    uturnVoice.join(' / ') || 'missing');

  // H1 9500-down: 현충로 → 노들로 → 63빌딩 램프, 구 올림픽대로 본선 이탈
  const down9500 = loadNav('9500-down');
  const hcSnap = snapToPolyline(down9500.polyline, { lat: 37.50213, lng: 126.97870 });
  const oldMainSnap = snapToPolyline(down9500.polyline, { lat: 37.50533, lng: 126.97783 });
  const isuChk = down9500.maneuvers.find((m) => m.instruction === '현충원 방면 직진');
  check('10-4 H1 9500-down 현충로→노들로 통과 · 구 올림픽대로 본선(228m 이탈 지점) 제거 · 이수/현충원 매뉴버',
    Boolean(hcSnap) && hcSnap.offsetM < 5 && hcSnap.distanceM > 8700 && hcSnap.distanceM < 8900 &&
      Boolean(oldMainSnap) && oldMainSnap.offsetM > 100 &&
      Boolean(isuChk) && isuChk.distanceM > 8400 && isuChk.distanceM < 8600 &&
      !down9500.maneuvers.some((m) => m.instruction === '분기점에서 왼쪽으로 계속' && m.distanceM < 9000),
    `hyeonchung=${hcSnap ? `${hcSnap.offsetM.toFixed(1)}m@${Math.round(hcSnap.distanceM)}` : 'none'} oldMain=${oldMainSnap ? oldMainSnap.offsetM.toFixed(0) : '-'}m isu=${isuChk ? isuChk.distanceM : 'none'}`);

  // H9 1400-up 단독 구간단속 제거 + 전 노선 section 짝 정합
  const cams1400up = loadCams('1400-up').cameras;
  const id10 = cams1400up.find((c) => c.id === '10');
  check('10-5 H9 1400-up 단독 구간단속 0 — id "10"은 통행위반(lane)으로 재분류(sectionPos·길이 null)',
    cams1400up.filter((c) => c.type === 'section').length === 0 && Boolean(id10) && id10.type === 'lane' && id10.sectionPos === null && !id10.sectionLengthM,
    `sections=${cams1400up.filter((c) => c.type === 'section').length} id10=${id10 ? `${id10.type}/${id10.sectionPos}/${id10.sectionLengthM}` : 'missing'}`);
  const soloSections = [];
  for (const rn of ROUTES) for (const dir of DIRS) {
    const secs = loadCams(`${rn}-${dir}`).cameras.filter((c) => c.type === 'section');
    const s = secs.filter((c) => c.sectionPos === 'start').length;
    const e = secs.filter((c) => c.sectionPos === 'end').length;
    if (s !== e) soloSections.push(`${rn}-${dir}:${s}/${e}`);
  }
  check('10-6 전 노선 단독 구간단속(짝 없는 section) 0 · 9500 상·하 구간단속 2쌍 보존',
    soloSections.length === 0 && loadCams('9500-up').cameras.filter((c) => c.type === 'section').length === 2 && loadCams('9500-down').cameras.filter((c) => c.type === 'section').length === 2,
    soloSections.join(' ') || 'all paired');

  // H4 1400-down 종점 인천터미널 스냅
  const down1400 = loadNav('1400-down');
  const terminalStop = ROUTES_DATA[keyByNum['1400']].downStops.find((s) => s.name === '인천터미널');
  const termSnap = terminalStop ? snapToPolyline(down1400.polyline, terminalStop) : null;
  check('10-7 H4 1400-down 종점: 인천터미널 핀 스냅 ≤40m(이전 63.9m) · 매소홀로→연남로→터미널 입구 매뉴버',
    Boolean(termSnap) && termSnap.offsetM <= 40 && termSnap.distanceM > down1400.distanceM - 80 &&
      down1400.maneuvers.some((m) => m.instruction === '매소홀로에서 우회전') &&
      down1400.maneuvers.some((m) => m.instruction === '연남로에서 우회전') &&
      !down1400.maneuvers.some((m) => /문예회관|예술로/.test(m.instruction)),
    termSnap ? `snap=${termSnap.offsetM.toFixed(1)}m @${Math.round(termSnap.distanceM)}/${down1400.distanceM}m` : 'missing');

  // H6 1500-up 출발 공식 경로
  const up1500 = loadNav('1500-up');
  const startSnap = snapToPolyline(up1500.polyline, { lat: 37.53883, lng: 126.73877 });
  check('10-8 H6 1500-up 출발: 공식 오조산로89번길→오조산로 경유 · 계산새로 좌회전 가짜 매뉴버 제거',
    Boolean(startSnap) && startSnap.offsetM < 5 && startSnap.distanceM > 220 && startSnap.distanceM < 280 &&
      up1500.maneuvers.some((m) => m.instruction === '오조산로89번길에서 좌회전') &&
      up1500.maneuvers.some((m) => m.instruction === '오조산로에서 우회전') &&
      !up1500.maneuvers.some((m) => m.instruction === '계산새로에서 좌회전') &&
      !loadCams('1500-up').cameras.some((c) => c.id === 'H3012'),
    startSnap ? `snap=${startSnap.offsetM.toFixed(1)}m @${Math.round(startSnap.distanceM)}m` : 'missing');

  // H3 가짜 꼬리·블록루프 매뉴버 제거(정상 부평IC 램프는 유지)
  const fakePatterns = {
    '9500-up': /^(우회전)$|계양대로\/55에서 우회전|서초대로77길|강남대로69길/,
    '1000-up': /신현사거리에서 우회전|가경주로/,
    '1400-up': /부평대로12번길|시장로|인하로\/16/,
    '1400-down': /문예회관사거리|예술로|급좌회전회전/,
    '1500-down': /오조산로62번길|까치말로에서 우회전/,
  };
  const loopLeft = [];
  for (const [id, re] of Object.entries(fakePatterns)) {
    const r = loadNav(id);
    r.maneuvers.forEach((m) => { if (re.test(m.instruction)) loopLeft.push(`${id}:${m.instruction}`); });
  }
  const dupCoord = Object.keys(expectedLengths).filter((id) => {
    const ms = loadNav(id).maneuvers;
    return ms.some((m, i) => i > 0 && m.lat === ms[i - 1].lat && m.lon === ms[i - 1].lon);
  });
  check('10-9 H3 가짜 꼬리·블록루프 매뉴버 제거 · 연속 동일 좌표 매뉴버 0쌍', loopLeft.length === 0 && dupCoord.length === 0, loopLeft.slice(0, 3).join(' | ') || `dup=${dupCoord.join(',') || 'none'}`);

  // 정류장 핀 스냅(전 노선) 최대 ≤40m
  let maxStop = 0, maxStopName = '';
  for (const rn of ROUTES) for (const dir of DIRS) {
    const r = loadNav(`${rn}-${dir}`);
    const stops = (dir === 'up' ? ROUTES_DATA[keyByNum[rn]].upStops : ROUTES_DATA[keyByNum[rn]].downStops);
    stops.forEach((s) => { const sn = snapToPolyline(r.polyline, s); if (sn && sn.offsetM > maxStop) { maxStop = sn.offsetM; maxStopName = `${rn}-${dir} ${s.name}`; } });
  }
  check('10-10 H3 정류장 핀(전 노선 전 노드) 폴리라인 이탈 ≤40m', maxStop <= 40, `max=${maxStop.toFixed(1)}m ${maxStopName}`);

  // H10① 쿨다운에 걸린 회전·갈림길·카메라 트리거는 발화 전에는 announced 에 등록하지 않는다
  const pageSrc = readFileSync(path.join(root, 'src', 'pages', 'driver', 'RoutePage.tsx'), 'utf-8');
  const keyedUtterance = { ...voiceUtterance('turn', '500미터 후, 강남대로 우회전입니다.', '500'), key: 'turn:test:500' };
  const skippedRes = filterVoiceQueue([keyedUtterance], { lastSpokenAt: 1000, lastPriority: 3 }, 2000);
  const retriedRes = filterVoiceQueue([keyedUtterance], { lastSpokenAt: 1000, lastPriority: 3 }, 8000);
  check('10-11 H10① 쿨다운으로 밀린 회전 트리거는 키가 보존되어 쿨다운 후 재시도 · announced 등록은 실제 발화 후에만',
    skippedRes.skipped.length === 1 && skippedRes.skipped[0].key === 'turn:test:500' && retriedRes.speak.length === 1 && retriedRes.speak[0].key === 'turn:test:500' &&
      !pageSrc.includes('guidance.forEach((t) => log.announced.add(t.key));') &&
      /items\.push\(\{ \.\.\.voiceUtterance\(kind, t\.text, t\.stage\), key: t\.key \}\)/.test(pageSrc) &&
      /if \(item\.key\) log\.announced\.add\(item\.key\)/.test(pageSrc),
    `skipped=${skippedRes.skipped.length} retried=${retriedRes.speak.length} key=${retriedRes.speak[0]?.key}`);
}

rmSync(tempDir, { recursive: true, force: true });

console.log(summaryLines.join('\n'));
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
