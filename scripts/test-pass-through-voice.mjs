// 미정차(경유) 구간 도착 안내 음성 제외 · 실정차 정류장 음성 정상 발화 단위 테스트
// 실행: npm run test:pass-through-voice  (node scripts/test-pass-through-voice.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-pass-voice');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/voice.ts')}';`,
    `export * from '${join('src/lib/geo.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
    `export { getStopLane } from '${join('src/data/stopLanes.ts')}';`,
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
  isVoiceStop,
  createStopVoiceLog,
  planStopVoice,
  haversineMeters,
  interpolatePoint,
  cleanStopName,
  ROUTES,
  getStopLane,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const ARRIVE_M = 150;

// ── 1. 음성 안내 대상 판별 ─────────────────────────────────────────
check(
  '1-1 실정차 정류장만 음성 대상 (미정차·경유·가상은 제외)',
  isVoiceStop({ id: '1', name: '실정차', lat: 0, lng: 0, isStop: true }) === true &&
    isVoiceStop({ id: '2', name: '미정차(미정차)', lat: 0, lng: 0, isStop: false, isPassThrough: true }) === false &&
    isVoiceStop({ id: '3', name: '경유', lat: 0, lng: 0, isStop: true, isPassThrough: true }) === false &&
    isVoiceStop({ id: '4', name: '미정차2', lat: 0, lng: 0, isStop: false }) === false &&
    isVoiceStop({ id: '5', name: '가상(가상)', lat: 0, lng: 0, isStop: false, isPassThrough: true }) === false,
);

// ── 2. 합성 노선: 미정차 구간 침묵 + 실정차 정류장 정상 안내 ────────
const syn = [
  { id: 'A', name: '정류장A', lat: 37.5, lng: 127.0, isStop: true, isPassThrough: false, lane: 'center' },
  { id: 'P1', name: '미정차1(미정차)', lat: 37.504, lng: 127.0, isStop: false, isPassThrough: true, lane: null },
  { id: 'P2', name: '미정차2(미정차)', lat: 37.508, lng: 127.0, isStop: false, isPassThrough: true, lane: null },
  { id: 'B', name: '정류장B', lat: 37.514, lng: 127.0, isStop: true, isPassThrough: false, lane: 'curb' },
];

{
  const log = createStopVoiceLog();
  const messages = [];
  // A → B 를 20m 간격으로 이동하며 매 틱 planStopVoice 호출
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const pos = interpolatePoint(syn[0], syn[3], i / steps);
    const dA = haversineMeters(pos, syn[0]);
    // useLiveNavigation 과 같은 방식: 실정차 정류장(A·B)만으로 현재/다음 인덱스 계산
    const actual = syn.filter(isVoiceStop);
    let currentIndex = 0;
    let nearest = Infinity;
    actual.forEach((s, idx) => {
      const d = haversineMeters(pos, s);
      if (d < nearest) { nearest = d; currentIndex = idx; }
    });
    const atLast = currentIndex === actual.length - 1 && nearest <= ARRIVE_M;
    const nextIndex = atLast ? null : nearest <= ARRIVE_M ? currentIndex + 1 : currentIndex;
    const plan = planStopVoice(syn, { position: pos, anchorActual: currentIndex }, log);
    messages.push(...plan.stageMessages);
    if (i === 0) {
      check('2-1 출발 정류장 A(인덱스 0, 현재 위치)는 "잠시 후" 안내를 하지 않는다', plan.stageMessages.length === 0, plan.stageMessages.join(' / ') || '출발 정류장 안내 없음');
      check('2-2 다음 정류장 안내는 stageMessages 안에 포함(별도 nextMessage 없음)', Object.keys(plan).sort().join(',') === 'arrivedNow,stageMessages' && plan.nextMessage === undefined, Object.keys(plan).join(','));
    }
    void dA;
  }
  check(
    '2-3 미정차 구간(P1·P2)은 500m·잠시 후·도착 음성 없음',
    messages.every((m) => !/미정차|구간을 통과/.test(m)),
    messages.join(' | '),
  );
  check(
    '2-4 실정차 정류장 B 2단계 안내 모두 발화 (500m → 잠시 후) · 종점이면 종점 안내',
    messages.includes('500미터 후, 정류장B 가변차선입니다. 이번 정류장은 종점입니다.') &&
      messages.includes('잠시 후, 정류장B 가변차선입니다. 이번 정류장은 종점입니다.'),
    messages.filter((m) => m.includes('정류장B')).join(' | '),
  );
  check(
    '2-5 같은 멘트는 한 번만 발화 (중복 없음)',
    new Set(messages).size === messages.length,
    messages.join(' | '),
  );
  check(
    '2-6 전체 발화 = B 2단계 2개 (출발 정류장 A의 "잠시 후"는 억제)',
    messages.length === 2 && messages.every((m) => m.includes('정류장B')) && !messages.some((m) => m.includes('정류장A')),
    `${messages.length}: ${messages.join(' | ')}`,
  );
}

// ── 3. 실제 9500번 상행 전 구간 주행 시뮬레이션 ────────────────────
{
  const route = ROUTES['9500번'];
  const all = route.upStops;
  const voiceStops = all.map((s) => ({
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    isStop: s.stops,
    isPassThrough: !s.stops,
    lane: s.stops ? getStopLane('9500번', s.id) : null,
  }));
  const actual = voiceStops.filter(isVoiceStop);
  const passThroughNames = all.filter((s) => !s.stops).map((s) => cleanStopName(s.name));
  const realNames = new Set(actual.map((s) => cleanStopName(s.name)));

  const log = createStopVoiceLog();
  const messages = [];
  for (let seg = 0; seg < all.length - 1; seg++) {
    const a = all[seg];
    const b = all[seg + 1];
    const len = haversineMeters(a, b);
    const steps = Math.max(1, Math.ceil(len / 10)); // 10m 간격
    for (let k = 0; k <= steps; k++) {
      const pos = interpolatePoint(a, b, k / steps);
      let currentIndex = 0;
      let nearest = Infinity;
      actual.forEach((s, idx) => {
        const d = haversineMeters(pos, s);
        if (d < nearest) { nearest = d; currentIndex = idx; }
      });
      const atLast = currentIndex === actual.length - 1 && nearest <= ARRIVE_M;
      const nextIndex = atLast ? null : nearest <= ARRIVE_M ? currentIndex + 1 : currentIndex;
      const plan = planStopVoice(voiceStops, { position: pos, anchorActual: currentIndex }, log);
      messages.push(...plan.stageMessages);
    }
  }

  const passNameHits = messages.filter((m) => passThroughNames.some((n) => n && m.includes(n)));
  check(
    '3-1 9500번 상행 미정차 11개 구간 안내 멘트 0건',
    passNameHits.length === 0 && messages.every((m) => !/구간을 통과|미정차/.test(m)),
    passNameHits.slice(0, 5).join(' | ') || `전체 ${messages.length}건`,
  );

  const stage500Names = new Set();
  const soonNames = new Set();
  const tailOk = / (?:다음 정류장은 .+입니다\.|이번 정류장은 종점입니다\.)$/;
  messages.forEach((m) => {
    const st500 = m.match(/^500미터 후, (.+?)(?: (?:중앙차선|가변차선))?입니다\. (?:다음 정류장은 .+|이번 정류장은 종점입니다\.)$/);
    if (st500) { stage500Names.add(st500[1]); return; }
    const stSoon = m.match(/^잠시 후, (.+?)(?: (?:중앙차선|가변차선))?입니다\. (?:다음 정류장은 .+|이번 정류장은 종점입니다\.)$/);
    if (stSoon) soonNames.add(stSoon[1]);
  });
  const unknownStage = [...stage500Names, ...soonNames].filter((n) => !realNames.has(n));
  check(
    '3-2 발화된 정류장 이름은 전부 실정차 정류장(21곳)',
    unknownStage.length === 0 && actual.length === 21,
    `500=${stage500Names.size} soon=${soonNames.size} unknown=${unknownStage.join(',') || 'none'}`,
  );
  check(
    '3-3 출발지(인덱스 0) 제외 실정차 20곳 모두 "500미터 후"·"잠시 후" 안내 완료 · 출발 정류장은 어떤 안내도 없음',
    soonNames.size === 20 && stage500Names.size === 20 && !soonNames.has('부평역') && !stage500Names.has('부평역') && messages.every((m) => /^(?:500미터 후, |잠시 후, ).+입니다\. (?:다음 정류장은 .+입니다\.|이번 정류장은 종점입니다\.)$/.test(m)),
    `500=${stage500Names.size} soon=${soonNames.size} total=${messages.length}`,
  );
  // 다음 정류장 문장이 실제 다음 실정차 정류장(미정차 건너뜀)과 일치하는지
  const nextOfActual = new Map();
  const actualStops9500 = actual.map((s) => cleanStopName(s.name));
  actualStops9500.forEach((nm, i) => nextOfActual.set(nm, actualStops9500[i + 1] ?? null));
  const nextNameMismatch = messages.filter((m) => {
    const mm = m.match(/^(?:500미터 후|잠시 후), (.+?)(?: (?:중앙차선|가변차선))?입니다\. (.+)$/);
    if (!mm) return true;
    const expected = nextOfActual.get(mm[1]);
    return expected === null ? mm[2] !== '이번 정류장은 종점입니다.' : mm[2] !== `다음 정류장은 ${expected}입니다.`;
  });
  check(
    '3-4 모든 멘트에 다음 실정차 정류장 안내 포함 · 미정차는 건너뛰고 실제 다음 정류장과 일치 · 마지막은 종점',
    nextNameMismatch.length === 0 && messages.some((m) => m.includes('다음 정류장은')) && messages.some((m) => m.includes('이번 정류장은 종점입니다.')),
    nextNameMismatch.slice(0, 3).join(' | ') || `${messages.length}건`,
  );
  const laneKept =
    messages.some((m) => /^500미터 후, .+ (?:중앙차선|가변차선)입니다\. /.test(m)) &&
    messages.some((m) => /^잠시 후, .+ (?:중앙차선|가변차선)입니다\. /.test(m));
  check('3-5 실정차 정류장 중앙차선/가변차선 음성 유지', laneKept, messages.filter((m) => /(중앙차선|가변차선)/.test(m)).slice(0, 3).join(' | '));
  check(
    '3-6 모든 멘트 중복 없음',
    new Set(messages).size === messages.length,
    `${messages.length}건 / 고유 ${new Set(messages).size}건`,
  );
}

// ── 4. 피클 미니앱(index.html) 동일 반영 확인 ──────────────────────
try {
  const html = readFileSync(path.join(root, '..', 'mini-apps', 'manibus-app', 'index.html'), 'utf8');
  check(
    '4-1 미니앱에 isVoiceStop 헬퍼 + 미정차 구간 건너뛰기 반영',
    /function isVoiceStop\(node\)/.test(html) &&
      /if \(!isVoiceStop\(node\)\) continue;/.test(html) &&
      /if \(allStops\[ai\] && isVoiceStop\(allStops\[ai\]\)\) actualNodeIndexes\.push\(ai\);|if \(isVoiceStop\(allStops\[ai\]\)\) actualNodeIndexes\.push\(ai\);/.test(html),
  );
  check(
    '4-2 미니앱 내비 음성에서 waypoint 통과 안내 호출 제거 · 2단계 정류장 멘트',
    !/stageAnnouncement\(nm, 'waypoint', stage\)/.test(html) && /stageAnnouncement\(nm, 'stop', stage, getStopLane/.test(html) &&
      /return stagePrefix\(stage\) \+ ', ' \+ name \+ \(laneWord \? ' ' \+ laneWord : ''\) \+ '\.';/.test(html),
  );
  check(
    '4-2b 미니앱에서 "다음 정류장은" 별도 멘트·nextMessage 제거',
    !/nextStopAnnouncement/.test(html) && !/nextMessage/.test(html) && !/nextAnnouncedActual/.test(html),
  );
  check(
    '4-3 미니앱 턴바이트턴·단속카메라·화면 미정차 칸·상하행 전환 로직 유지',
    /function collectGuideTriggers\(/.test(html) &&
      /var items = \[\];/.test(html) &&
      /if \(gk === 0\)/.test(html) === false &&
      /voiceItem\(gk, gtrig\[gt\]\.text, gtrig\[gt\]\.stage\)/.test(html) &&
      /filterVoiceQueue\(items, \{ lastSpokenAt: log\.lastSpokenAt, lastPriority: log\.lastPriority \}, nowMs\)/.test(html) &&
      /nonStopCount/.test(html) &&
      /nav-dir-seg/.test(html) &&
      /class: 'tag tag-neutral', text: isVirtual \? '가상' : '미정차'/.test(html),
  );
} catch (e) {
  check('4-0 미니앱 파일 검사', false, String(e));
}

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
