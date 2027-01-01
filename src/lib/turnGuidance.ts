import {
  TURN_500_MAX_M,
  STAGE_300_MAX_M,
  stageForDistance,
  stageForTurnDistance,
  stagePrefix,
  type VoiceStage,
} from './voice';

/**
 * 사전 생성 턴바이턴(Valhalla·OSM) · 고정식 단속카메라(경찰청 표준데이터) 음성 안내 계산.
 * - 정적 JSON(public/routes-nav, public/cameras)을 읽어 2단계 문구를 만든다:
 *   회전·갈림길·IC·분기점·진출입 램프 500m → 잠시 후(300m 이내) — 정류장과 같은 2단계 /
 *   단속카메라 300m 전 → 잠시 후.
 * - 화면/알림 없이 음성 문구와 다음 안내 카드용 데이터만 계산한다(순수 함수).
 */

export interface NavManeuver {
  lat: number;
  lon: number;
  distanceM: number;
  type: number;
  instruction: string;
  streetName: string;
  exitNumber: string | null;
  exitName: string | null;
}

export interface NavRouteData {
  route: string;
  direction: 'up' | 'down';
  distanceM: number;
  polyline: number[][];
  maneuvers: NavManeuver[];
  source?: string;
}

export type CameraKind = 'speed' | 'signal' | 'speed_signal' | 'lane' | 'section';

export interface CameraItem {
  id: string;
  lat: number;
  lon: number;
  distanceM: number;
  type: CameraKind;
  label: string;
  speedLimit: number | null;
  sectionLengthM?: number | null;
  sectionPos?: 'start' | 'end' | null;
  location?: string;
  roadName?: string;
  refDate?: string;
}

export interface CameraData {
  route: string;
  direction: 'up' | 'down';
  dataDate: string | null;
  source?: string;
  cameras: CameraItem[];
}

/** 음성으로 안내하지 않는 maneuver 종류: 출발·도착·방향유지·직진유지 (유턴 12·13은 별도 판정) */
const SKIP_MANEUVER_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 22]);
/** 유턴 maneuver 종류 — 실제 도로 유턴을 명시한 지시문(유턴 단어 포함 + 장소 있음)만 안내한다. */
const U_TURN_MANEUVER_TYPES = new Set([12, 13]);

/** 유의미한 회전·분기·출구만 음성 대상으로 삼는다. */
export function isVoiceManeuver(m: NavManeuver): boolean {
  if (!m) return false;
  const ins = String(m.instruction || '').trim();
  if (!ins) return false;
  if (U_TURN_MANEUVER_TYPES.has(m.type)) {
    // 경유지 스냅 오류로 생긴 유턴은 지시문에 '유턴'이 없어 제외되고,
    // 실제 도로 유턴(예: "개화동로/39 방향 우측 유턴")만 500m → 잠시 후로 안내한다.
    return /유턴/.test(ins) && Boolean(maneuverPlace(m));
  }
  if (SKIP_MANEUVER_TYPES.has(m.type)) return false;
  if (m.type === 9 || m.type === 16) {
    // 이름 없는 "왼편"/"오른편"은 사소한 차선 표시
    if (!m.streetName && /^(왼편|오른편)$/.test(ins)) return false;
  }
  if (m.type === 23 || m.type === 24 || m.type === 25) {
    if (!m.streetName && /^분기점에서 (왼쪽|오른쪽)으로 계속$/.test(ins)) return false;
  }
  // 도로명·목적지 없는 "램프구간 진입"은 소음만 되므로 안내하지 않는다.
  if (!m.streetName && /^(?:직진하여\s+|좌측\s+|우측\s+)?램프\s*구간\s*진입$/.test(ins)) return false;
  return true;
}

export function maneuverAction(type: number): string {
  switch (type) {
    case 9:
      return '오른쪽 방향';
    case 10:
    case 11:
      return '우회전';
    case 14:
    case 15:
      return '좌회전';
    case 16:
      return '왼쪽 방향';
    case 17:
      return '램프 진입';
    case 18:
      return '우측 램프 진입';
    case 19:
      return '좌측 램프 진입';
    case 20:
    case 21:
      return '진출';
    case 23:
      return '오른쪽으로 계속';
    case 24:
      return '왼쪽으로 계속';
    case 25:
      return '합류';
    case 26:
    case 27:
      return '회전교차로 진출';
    case 12:
    case 13:
      return '유턴';
    default:
      return '';
  }
}

/** "강남대로 / 41", "120 / 경인고속도로" → 노선번호 숫자를 떼고 도로명만 */
export function cleanRoadName(streetName: string): string {
  return String(streetName || '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((t) => !/^\d+$/.test(t))
    .join(' ');
}

/** 도로명/출구 이름 — 교차로·출구 이름(안내문) 우선, 없으면 진입 도로명 */
export function maneuverPlace(m: NavManeuver): string {
  const ins = String(m.instruction || '').trim();
  const exit = ins.match(/^(.+?출구)/);
  if (exit) return exit[1].trim();
  const from = ins.match(/^(.+?)에서/);
  if (from) {
    const name = cleanRoadName(from[1]);
    if (name && !/^(분기점|회전교차로|램프구간)$/.test(name)) return name;
  }
  const road = cleanRoadName(m.streetName);
  if (road) return road;
  return '';
}

export function maneuverBase(m: NavManeuver): string {
  // 이정표식 지시문("OO 방면 왼쪽 도로" · "OO 방면 오른쪽 출구" · "OO 방면 도로" · "OO 방면 직진")은 그대로 쓴다
  const sign = normalizeInstruction(m).match(/^(.+?)\s*방면\s+(?:(왼쪽|오른쪽)\s*)?(도로|출구|직진)$/);
  if (sign) return `${sign[1].trim()} 방면 ${sign[2] ? `${sign[2]} ` : ''}${sign[3]}`;
  const place = maneuverPlace(m);
  const action = maneuverAction(m.type);
  if (place && action) return `${place} ${action}`;
  return action || place;
}

/** 갈림길·IC·분기점·진출입 램프로 분류하는 maneuver 종류 (Valhalla) */
const FORK_MANEUVER_TYPES = new Set([18, 19, 20, 21, 23, 24]);
/** instruction 에 이정표 낱말이 있으면 갈림길로 본다 */
// "부평IC사거리 우회전" 같은 일반 교차로 이름은 갈림길로 보지 않는다 (IC/JC 뒤 사거리·교차로 제외)
const FORK_INSTRUCTION_RE = /방면|출구|분기점|진출|JC|IC(?!\s*(?:사거리|교차로))|램프/;

/**
 * 갈림길(fork/ramp) 판별 — 갈림길·IC·분기점·진출입 램프는 일반 회전과 같이 500m(≤650m) → 잠시 후(≤300m) 2단계로 안내한다.
 * - type 18·19·20·21(램프·진출), 23·24(계속·분기)
 * - 또는 instruction 에 방면·출구·분기점·진출·JC·IC·램프 포함
 */
export function isForkManeuver(m: NavManeuver): boolean {
  if (!m) return false;
  if (FORK_MANEUVER_TYPES.has(m.type)) return true;
  return FORK_INSTRUCTION_RE.test(String(m.instruction || ''));
}

/** 지시문을 음성용으로 정리: "방면" 띄어쓰기, 도로번호 슬래시, 쪽 번호, 출구 표기 */
function normalizeInstruction(m: NavManeuver): string {
  let s = String(m.instruction || '').trim().replace(/\s+/g, ' ');
  // "김포방면" → "김포 방면"
  s = s.replace(/([^\s])(방면)/g, '$1 $2');
  // 도로명·번호 슬래시: "88/올림픽대로" → "88 올림픽대로", "김포대로/48" → "김포대로 48", "올림픽대로/김포공항" → "올림픽대로, 김포공항"
  s = s
    .replace(/(\d[A-Za-z]?)\s*\/\s*/g, '$1 ')
    .replace(/([가-힣A-Za-z]+)\s*\/\s*(\d[A-Za-z]?)/g, '$1 $2')
    .replace(/\s*\/\s*/g, ', ');
  // "120쪽 4출구" 같은 쪽 번호 제거 · "4출구" → "4 출구"
  s = s.replace(/\d+[A-Za-z]?\s*쪽\s*/g, '');
  s = s.replace(/(\d+[A-Za-z]?)\s*출구/g, '$1 출구');
  return s;
}

/**
 * 영문·숫자 출구/노선 코드(20A·120·88·307·way·exit 등)가 음성에 그대로 읽히지 않도록 정제한다.
 * (이정표식 지시문이 아닌 옛 Valhalla 원문을 말할 때의 안전망)
 */
function sanitizeSpoken(s: string): string {
  return String(s || '')
    .replace(/\b\d+[A-Za-z]\b/g, ' ')
    .replace(/\b[A-Za-z]+\b/g, ' ')
    .replace(/(^|\s)\d{1,3}(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 지시문을 이정표식 한글 멘트로 바꾼다: "OO 방면 왼쪽 도로" / "OO 방면 오른쪽 출구" / "OO 방면 직진".
 * - 이미 이정표식으로 다듬은 지시문은 그대로 돌려준다.
 * - Valhalla 원문("올림픽대로/김포공항 방면 88 출구로 진출" 등)은 방면 목적지와 좌/우만 남긴다.
 * - 방면 목적지가 없으면 null → 기존 축약 로직으로 넘긴다.
 */
function signpostPhrase(m: NavManeuver, ins: string): string | null {
  const curated = ins.match(/^(.+?)\s*방면\s+(?:(왼쪽|오른쪽)\s*)?(도로|출구|직진)$/);
  if (curated) return `${curated[1].trim()} 방면 ${curated[2] ? `${curated[2]} ` : ''}${curated[3]}`;
  if (!ins.includes('방면')) return null;
  const body = ins
    .replace(/^(?:왼쪽|오른쪽)으로\s*계속\s*진행(?:하여)?\s*/, '')
    .replace(/^직진(?:하여)?\s*/, '')
    .replace(/^분기점에서\s+/, '');
  const destPart = body.split('방면')[0].replace(/[,/]/g, ' ').trim();
  const road = cleanRoadName(m.streetName || '');
  const dest = destPart
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !/\d/.test(t) && !/^[A-Za-z]+$/.test(t))
    .filter((t) => !road || t !== road)
    .join(' ');
  if (!dest) return null;
  const side = /왼쪽/.test(ins)
    ? '왼쪽'
    : /오른쪽/.test(ins)
      ? '오른쪽'
      : m.type === 19 || m.type === 21 || m.type === 24
        ? '왼쪽'
        : '오른쪽';
  const kind = m.type === 20 || m.type === 21 || /출구/.test(ins) ? '출구' : '도로';
  return sanitizeSpoken(`${dest} 방면 ${side} ${kind}`);
}

/** 출구로 빠지는 갈림길 문구 끝 ("…출구로 진출", "…출구로 오른쪽으로 계속 진행") */
const FORK_EXIT_END_RE = /출구로\s*(?:진출|(?:왼쪽|오른쪽)으로\s*계속\s*진행)$/;
/** 갈림길 동작을 나타내는 낱말 (아니면 일반 회전문으로 본다) */
const FORK_VERB_RE = /출구|진출|진입|계속|따라\s*진행|분기점|램프/;

/**
 * 갈림길 안내문을 짧은 명사구로 다듬는다.
 * - 예) "올림픽대로/김포공항 방면 88 출구로 진출" →
 *   500m: "올림픽대로 김포공항 방면 88 출구" · 잠시 후: "올림픽대로 88 출구"
 */
function forkShortPhrase(m: NavManeuver, soon: boolean): string {
  const ins = normalizeInstruction(m);
  const sign = signpostPhrase(m, ins);
  if (sign) return sign;
  const road = cleanRoadName(m.streetName || '');
  const joinRoad = (core: string): string => {
    const body = core.replace(/,\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!body) return road;
    if (road && !body.includes(road)) return `${road} ${body}`;
    return body;
  };

  if (FORK_EXIT_END_RE.test(ins)) {
    const body = ins.replace(FORK_EXIT_END_RE, '출구');
    if (!soon) return joinRoad(body);
    // 잠시 후에는 출구 번호 중심으로 짧게: "[도로명] [방향] 88 출구"
    const exitNo = ins.match(/(\d+[A-Za-z]?)\s*출구/);
    if (exitNo) {
      const dir = ins.match(/(왼쪽|오른쪽)\s+(?=\d+[A-Za-z]?\s*출구)/);
      return [road, dir ? dir[1] : '', `${exitNo[1]} 출구`].filter(Boolean).join(' ');
    }
    // 출구 번호가 없으면 "… 방면" 꼬리말을 떼고 도로명·출구 이름만 남긴다
    const stripped = body.replace(/^.*?방면\s+/, '');
    return joinRoad(stripped);
  }

  // 갈림길 문구가 아닌 일반 회전문(예: "부평IC사거리에서 우회전")은 기본 문구를 쓴다
  if (!FORK_VERB_RE.test(ins)) return maneuverBase(m);

  let core = ins;
  core = core.replace(/\s*따라\s*진행$/, '');
  core = core.replace(/^(?:왼쪽|오른쪽)으로\s*계속\s*진행하여\s*/, '');
  core = core.replace(/^직진하여\s+/, '');
  core = core.replace(/\s*계속\s*진행$/, ' 계속');
  core = core.replace(/^분기점에서\s+(왼쪽|오른쪽)으로\s*계속$/, '$1으로 계속');
  // 도로명·램프 앞 노선 번호("120 경인고속도로", "88 올림픽대로", "120 램프구간") 제거
  core = core.replace(/^\d+[A-Za-z]?\s+(?!출구)(?=[가-힣])/, '');
  core = core.replace(/\d+[A-Za-z]?\s+(?=램프)/, '');
  core = core.replace(/,\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (soon) core = core.replace(/^.*?방면\s+/, '');
  // "반포대로 31"·"장제로 53"(도로명 뒤 노선 번호) → 도로명만
  if (/[가-힣]\s+\d+[A-Za-z]?$/.test(core)) core = core.replace(/\s+\d+[A-Za-z]?$/, '');
  if (/^\d+[A-Za-z]?$/.test(core)) core = '';
  return sanitizeSpoken(joinRoad(core));
}

/**
 * 갈림길·IC·분기점·진출입 램프 2단계 멘트.
 * "500미터 후, 서울 김포공항 방면 왼쪽 도로입니다." / "잠시 후, 서울 김포공항 방면 왼쪽 도로입니다."
 */
export function forkVoiceText(m: NavManeuver, stage: VoiceStage): string {
  const soon = stage === 'soon';
  return `${stagePrefix(stage)}, ${forkShortPhrase(m, soon)}입니다.`;
}

/** 일반 회전 2단계 멘트: "500미터 후, 강남대로 우회전입니다." / "잠시 후, 강남대로 우회전입니다." */
export function maneuverVoiceText(m: NavManeuver, stage: VoiceStage): string {
  if (isForkManeuver(m)) return forkVoiceText(m, stage);
  const base = maneuverBase(m);
  return `${stagePrefix(stage)}, ${base}입니다.`;
}

export function cameraKindLabel(cam: CameraItem): string {
  switch (cam.type) {
    case 'speed':
      return '과속';
    case 'signal':
      return '신호';
    case 'speed_signal':
      return '과속 신호';
    case 'section':
      return '구간';
    case 'lane':
      return '통행위반';
    default:
      return cam.label || '단속';
  }
}

export function cameraVoiceText(cam: CameraItem, stage: VoiceStage): string {
  const label = cameraKindLabel(cam);
  const speed =
    cam.speedLimit && cam.speedLimit > 0 ? ` 제한속도 ${cam.speedLimit}입니다.` : '';
  // "N미터 전"은 목적지 먼저 → 거리 뒤: "과속 단속카메라, 300미터 전입니다."
  if (stage === '300') return `${label} 단속카메라, 300미터 전입니다.${speed}`;
  return `잠시 후, ${label} 단속카메라입니다.${speed}`;
}

const RAD = Math.PI / 180;

function toMetersVector(fromLat: number, fromLng: number, toLat: number, toLng: number): [number, number] {
  return [
    (toLng - fromLng) * RAD * 6371000 * Math.cos(((fromLat + toLat) / 2) * RAD),
    (toLat - fromLat) * RAD * 6371000,
  ];
}

export interface RouteSnap {
  /** 경로 시작점에서 현재 위치까지의 진행 거리(m) */
  distanceM: number;
  /** 경로에서 벗어난 직선 거리(m) */
  offsetM: number;
}

/** 현재 GPS 위치를 경로 폴리라인에 투영해 진행 거리(m)를 계산한다. */
export function snapToPolyline(
  polyline: number[][],
  position: { lat: number; lng: number },
): RouteSnap | null {
  if (!polyline || polyline.length < 2) return null;
  let best = Number.POSITIVE_INFINITY;
  let bestI = -1;
  let bestT = 0;
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const ab = toMetersVector(a[0], a[1], b[0], b[1]);
    const ac = toMetersVector(a[0], a[1], position.lat, position.lng);
    const len2 = ab[0] * ab[0] + ab[1] * ab[1];
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (ab[0] * ac[0] + ab[1] * ac[1]) / len2));
    const d = Math.hypot(ac[0] - ab[0] * t, ac[1] - ab[1] * t);
    if (d < best) {
      best = d;
      bestI = i;
      bestT = t;
    }
  }
  if (bestI < 0) return null;
  let cum = 0;
  for (let i = 0; i < bestI; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const v = toMetersVector(a[0], a[1], b[0], b[1]);
    cum += Math.hypot(v[0], v[1]);
  }
  const a = polyline[bestI];
  const b = polyline[bestI + 1];
  const v = toMetersVector(a[0], a[1], b[0], b[1]);
  cum += Math.hypot(v[0], v[1]) * bestT;
  return { distanceM: cum, offsetM: best };
}

export interface GuidanceTrigger {
  key: string;
  kind: 'camera' | 'turn';
  /** 갈림길·IC·분기점·진출입 램프 여부 (turn 일 때만 의미 있음) */
  fork: boolean;
  stage: VoiceStage;
  distanceM: number;
  text: string;
}

/**
 * 현재 진행 거리 기준으로 아직 안내하지 않은 2단계 음성 안내를 모은다.
 * 우선순위: 단속카메라 → 회전(분기·출구). (정류장은 호출부에서 그 뒤에 붙인다)
 */
export function collectGuidanceTriggers(params: {
  route: NavRouteData | null;
  cameras: CameraData | null;
  progressM: number | null;
  turnsOn: boolean;
  camerasOn: boolean;
  announced: Set<string>;
}): GuidanceTrigger[] {
  const { route, cameras, progressM, turnsOn, camerasOn, announced } = params;
  if (progressM === null || !Number.isFinite(progressM)) return [];
  const triggers: GuidanceTrigger[] = [];

  if (camerasOn && cameras) {
    cameras.cameras.forEach((cam, index) => {
      const delta = cam.distanceM - progressM;
      if (delta < -25 || delta > STAGE_300_MAX_M) return;
      const stage = stageForDistance(Math.max(0, delta));
      if (!stage) return;
      const key = `camera:${cam.id || index}:${cam.distanceM}:${stage}`;
      if (announced.has(key)) return;
      triggers.push({
        key,
        kind: 'camera',
        fork: false,
        stage,
        distanceM: cam.distanceM,
        text: cameraVoiceText(cam, stage),
      });
    });
  }

  if (turnsOn && route) {
    route.maneuvers.forEach((m, index) => {
      if (!isVoiceManeuver(m)) return;
      const fork = isForkManeuver(m);
      const delta = m.distanceM - progressM;
      // 회전·갈림길·진출입 램프 모두 500m 전(최대 650m)부터: 500미터 후 → 잠시 후(300m 이내)
      if (delta < -25 || delta > TURN_500_MAX_M) return;
      const stage = stageForTurnDistance(Math.max(0, delta));
      if (!stage) return;
      const key = `turn:${index}:${m.distanceM}:${stage}`;
      if (announced.has(key)) return;
      triggers.push({
        key,
        kind: 'turn',
        fork,
        stage,
        distanceM: m.distanceM,
        text: maneuverVoiceText(m, stage),
      });
    });
  }

  triggers.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'camera' ? -1 : 1;
    return a.distanceM - b.distanceM;
  });
  return triggers;
}

export interface NextGuidance {
  kind: 'camera' | 'turn';
  distanceM: number;
  title: string;
  sub: string;
}

/** 화면의 "다음 회전" 카드용: 아직 지나지 않은 가장 가까운 유의미한 회전 */
export function nextTurnInfo(route: NavRouteData | null, progressM: number | null): NextGuidance | null {
  if (!route) return null;
  const turned = route.maneuvers
    .map((m, index) => ({ m, index }))
    .filter(({ m }) => isVoiceManeuver(m));
  if (turned.length === 0) return null;
  if (progressM === null) {
    const first = turned[0];
    return {
      kind: 'turn',
      distanceM: first.m.distanceM,
      title: maneuverBase(first.m),
      sub: first.m.instruction,
    };
  }
  const next = turned.find(({ m }) => m.distanceM - progressM >= -15);
  if (!next) return null;
  return {
    kind: 'turn',
    distanceM: Math.max(0, next.m.distanceM - progressM),
    title: maneuverBase(next.m),
    sub: next.m.instruction,
  };
}

/** 화면의 "다음 단속카메라" 카드용 */
export function nextCameraInfo(cameras: CameraData | null, progressM: number | null): NextGuidance | null {
  if (!cameras || cameras.cameras.length === 0) return null;
  const pick = (c: CameraItem, d: number) => {
    void d;
    const parts = [cameraKindLabel(c)];
    if (c.speedLimit && c.speedLimit > 0) parts.push(`제한속도 ${c.speedLimit}`);
    if (c.location) parts.push(c.location);
    return parts.join(' · ');
  };
  if (progressM === null) {
    return null;
  }
  const c = cameras.cameras.find((x) => x.distanceM - progressM >= -15);
  if (!c) return null;
  const remain = Math.max(0, c.distanceM - progressM);
  return {
    kind: 'camera',
    distanceM: remain,
    title: `${cameraKindLabel(c)} 단속카메라`,
    sub: pick(c, remain),
  };
}

export const NAV_SOURCE_NOTE = (dataDate: string | null) =>
  `© OpenStreetMap contributors · 경찰청 무인단속카메라${dataDate ? `(기준일 ${dataDate})` : ''}`;
export const NAV_SAFETY_NOTE = '고정식 참고용 · 이동식 카메라·실시간 교통 미지원 · 현장 표지 우선';

const TURNS_KEY = 'manibus.navTurns';
const CAMERAS_KEY = 'manibus.navCameras';

export function loadTurnsEnabled(): boolean {
  try {
    return localStorage.getItem(TURNS_KEY) !== '0';
  } catch {
    return true;
  }
}
export function saveTurnsEnabled(on: boolean): void {
  try {
    localStorage.setItem(TURNS_KEY, on ? '1' : '0');
  } catch {
    // 무시
  }
}
export function loadCamerasEnabled(): boolean {
  try {
    return localStorage.getItem(CAMERAS_KEY) !== '0';
  } catch {
    return true;
  }
}
export function saveCamerasEnabled(on: boolean): void {
  try {
    localStorage.setItem(CAMERAS_KEY, on ? '1' : '0');
  } catch {
    // 무시
  }
}
