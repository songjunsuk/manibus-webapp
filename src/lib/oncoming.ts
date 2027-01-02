import type { GeoPoint, RouteStop } from '../types';
import type { ActiveBus } from './activeBuses';
import { haversineMeters } from './geo';
import { snapToPolyline } from './turnGuidance';

/**
 * 반대편 교행 차량 안내 (우리 회사 4개 노선 9500·1000·1400·1500 전체).
 *
 * [sw v57] 빨간 노선 경로선 겹침 구간 기준으로 정교화:
 * - 4개 노선 × 상·하행 8개 경로 폴리라인(public/routes-nav/*.json)에서 실제 같은 도로 복도
 *   (반대 차로 포함, <= 45m) 위에서 진행 방향이 마주 보는(dot < 0.2) 구간을 미리 계산해 둔
 *   public/routes-nav/oncoming-overlaps.json 을 `overlaps` 로 넘기면,
 *   · 상대 차량의 legFrac(정류장 누적 직선거리 비율)을 상대 경로선상 거리 dB 로 바꾸고(anchors)
 *     (기존 정류장 직선 보간은 고속도로 장구간에서 경로선과 수백 m 어긋났다)
 *   · pairs[내노선-내방향][상대노선-상대방향] 의 [b0,b1] 겹침 구간 안에 있고
 *   · 그 구간이 내 경로선상에서 내 앞쪽(maxMeters 이내)에 있으면 교행으로 판정한다.
 *   → 평행한 옆길·고가 건너편·교차로 스침은 겹침 구간이 아니므로 제외된다.
 * - [sw v57] 같은 노선은 반대 방향(up ↔ down)만 겹침 쌍을 만들지만, 다른 노선은 up/down 라벨로 거르지
 *   않는다(노선마다 상·하행 이름 정의가 달라 9500-down ↔ 1500-down, 9500-up ↔ 1500-up 처럼 같은
 *   라벨끼리도 계산동 구간에서 정면 교행이다). 그래서 다른 노선은 overlaps[myKey][otherKey] 를
 *   방향 라벨 조건 없이 있는 그대로 조회한다 — 쌍이 표에 있으면 같은 라벨이어도 겹침으로 본다.
 * - `overlaps` 가 아직 로드되지 않았으면(폴백) 기존 방식 그대로:
 *   상대 위치를 내 경로선에 투영해 앞쪽 1km 이내 + (다른 노선은) 진행 방향 벡터
 *   dot(myHeading, otherHeading) < ONCOMING_CROSS_MAX_DOT 인 차량을 찾는다.
 * - 배차 시간표 기준 추정 위치(collectActiveBuses)로 계산해, 내 앞쪽 약 1km 이내에 있으면
 *   노선번호·차량번호·기사님 이름으로 한 번만 음성 안내한다.
 * - 실시간 BIS 연동 전이므로 위치는 추정값이다(화면에 추정 뱃지·툴팁 표시).
 */

/** 교행 차량 감지 거리 범위 (직선거리, m) */
export const ONCOMING_MAX_M = 1100;
export const ONCOMING_MIN_M = 50;
/** 다른 노선 차량을 교행 대상으로 볼 방향 벡터 상한 — dot >= 0.2 이면 같은 방향으로 나란히 가는 차량으로 보고 제외 */
export const ONCOMING_CROSS_MAX_DOT = 0.2;

const ONCOMING_STORAGE_KEY = 'manibus.navOncoming';
const RAD = Math.PI / 180;

/**
 * 경로선 겹침 구간 한 줄 — [상대(B) 경로선상 시작 m, 끝 m, 내(A) 경로선상 시작 m, 끝 m].
 * public/routes-nav/oncoming-overlaps.json (scripts/build-oncoming-overlaps.mjs 생성) 의 pairs 값.
 * 상대가 반대 방향이라 b 가 커질수록 대응하는 a 는 작아진다.
 */
export type OncomingOverlapInterval = [number, number, number, number];

/** oncoming-overlaps.json 구조 (런타임에서는 overlaps 로 전달, 없으면 기존 방식 폴백) */
export interface OncomingOverlapData {
  version?: number;
  thresholdM?: number;
  crossMaxDot?: number;
  anchors?: Record<string, number[]>;
  /** [내 노선-방향] → [상대 노선-방향] → 겹침 구간 목록 */
  pairs?: Record<string, Record<string, OncomingOverlapInterval[]>>;
}

/** '9500번' · '9500' · ' 9500 ' → '9500' (노선 번호 숫자만) */
export function routeNumberDigits(route: string | undefined | null): string {
  return String(route ?? '').replace(/[^0-9]/g, '');
}

/** 내 앞쪽 1km 이내에서 마주 오는 차량 한 대 */
export interface OncomingBus {
  /** 표시용 차량번호 ("4560호") */
  car: string;
  driver: string;
  /** 상대 차량의 노선 이름 (예: "1500번") */
  route: string;
  /** 내가 운행 중인 노선과 같은 노선인지 */
  sameRoute: boolean;
  /** 교행 차량의 진행 방향 */
  direction: 'up' | 'down';
  /** 같은 회차를 구분하는 키 (근무·순번·차량·회차명) */
  tripKey: string;
  /** 내 위치에서 교행 차량까지의 직선거리(m) */
  distanceM: number;
  /** 내 진행 방향 경로 기준 앞쪽 거리(m) */
  aheadM: number;
  /** 교행 차량의 추정 좌표 */
  point: GeoPoint;
  /** 위치 출처: bis = 실시간 BIS(GPS), estimated = 배차 시간표 기준 추정 */
  source: 'bis' | 'estimated';
}

/** 노선 하나의 운행 중 차량 그룹 (교행 안내는 전 노선을 함께 검색한다) */
export interface OncomingRouteGroup {
  /** 노선 이름 (예: "9500번") */
  route: string;
  upStops: RouteStop[];
  downStops: RouteStop[];
  /** 그 노선의 현재 운행 중 차량 (collectActiveBuses 추정 또는 실시간 BIS — source 가 'bis' 면 실시간) */
  buses: (ActiveBus & { source?: 'bis' | 'estimated' })[];
}

/** 차량번호 비교용 정규화 — 공백·끝의 '호'를 뗀다. ("4560호" → "4560") */
export function normalizeCarNo(car: string | undefined | null): string {
  return String(car ?? '')
    .replace(/\s+/g, '')
    .replace(/호$/, '');
}

/** "4560" → "4560호", "4560호" → "4560호" (호가 이미 있으면 중복으로 붙이지 않는다) */
export function formatCarNo(car: string | undefined | null): string {
  const c = String(car ?? '').trim();
  if (!c) return '';
  return /호$/.test(c) ? c : `${c}호`;
}

/** "홍길동" → "홍길동 기사님" (이미 '기사님'으로 끝나면 그대로) */
export function formatDriverTitle(name: string | undefined | null): string {
  const n = String(name ?? '').trim();
  if (!n) return '';
  return /기사님$/.test(n) ? n : `${n} 기사님`;
}

/**
 * 노선 노드 목록 위 legFrac(0~1) 위치의 좌표.
 * collectActiveBuses 의 legFrac(누적 직선거리 기준 진행률)과 같은 기준으로 선형 보간한다.
 */
export function pointAlongStops(stops: GeoPoint[], frac: number): GeoPoint | null {
  if (!stops || stops.length === 0) return null;
  const first = stops[0];
  if (stops.length === 1) return { lat: first.lat, lng: first.lng };
  const f = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0));
  const cum: number[] = [0];
  for (let i = 1; i < stops.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(stops[i - 1], stops[i]));
  }
  const total = cum[cum.length - 1];
  if (total <= 0) return { lat: first.lat, lng: first.lng };
  const target = f * total;
  for (let i = 1; i < stops.length; i += 1) {
    if (target <= cum[i]) {
      const seg = cum[i] - cum[i - 1];
      const t = seg <= 0 ? 0 : (target - cum[i - 1]) / seg;
      return {
        lat: stops[i - 1].lat + (stops[i].lat - stops[i - 1].lat) * t,
        lng: stops[i - 1].lng + (stops[i].lng - stops[i - 1].lng) * t,
      };
    }
  }
  const last = stops[stops.length - 1];
  return { lat: last.lat, lng: last.lng };
}

/** 두 좌표 사이 진행 방향 단위 벡터 [동쪽, 북쪽] */
function unitVector(from: GeoPoint, to: GeoPoint): [number, number] | null {
  const midLat = ((from.lat + to.lat) / 2) * RAD;
  const dx = (to.lng - from.lng) * RAD * 6371000 * Math.cos(midLat);
  const dy = (to.lat - from.lat) * RAD * 6371000;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return null;
  return [dx / len, dy / len];
}

/** 정류장 목록(진행 순서) 위 frac 위치에서의 진행 방향 단위 벡터 [동쪽, 북쪽] */
export function headingAlongStops(stops: RouteStop[], frac: number): [number, number] | null {
  if (!stops || stops.length < 2) return null;
  const cum: number[] = [0];
  for (let i = 1; i < stops.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(stops[i - 1], stops[i]));
  }
  const total = cum[cum.length - 1];
  if (!(total > 0)) return null;
  const f = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0));
  const target = f * total;
  let idx = stops.length - 1;
  for (let i = 1; i < stops.length; i += 1) {
    if (target <= cum[i]) {
      idx = i;
      break;
    }
  }
  // 길이 0인 구간은 건너뛰고 이웃 구간으로
  let i = idx;
  let guard = 0;
  while (i > 1 && haversineMeters(stops[i - 1], stops[i]) <= 0 && guard < stops.length) {
    i -= 1;
    guard += 1;
  }
  guard = 0;
  while (i < stops.length - 1 && haversineMeters(stops[i - 1], stops[i]) <= 0 && guard < stops.length) {
    i += 1;
    guard += 1;
  }
  return unitVector(stops[i - 1], stops[i]);
}

function polylineLength(polyline: number[][]): number {
  let sum = 0;
  for (let i = 1; i < polyline.length; i += 1) {
    sum += haversineMeters(
      { lat: polyline[i - 1][0], lng: polyline[i - 1][1] },
      { lat: polyline[i][0], lng: polyline[i][1] },
    );
  }
  return sum;
}

function pointAtPolylineDistance(polyline: number[][], distanceM: number): GeoPoint | null {
  if (!polyline || polyline.length === 0) return null;
  const first = polyline[0];
  if (polyline.length === 1) return { lat: first[0], lng: first[1] };
  const target = Math.max(0, distanceM);
  let acc = 0;
  for (let i = 1; i < polyline.length; i += 1) {
    const a = { lat: polyline[i - 1][0], lng: polyline[i - 1][1] };
    const b = { lat: polyline[i][0], lng: polyline[i][1] };
    const seg = haversineMeters(a, b);
    if (acc + seg >= target) {
      const t = seg <= 0 ? 0 : (target - acc) / seg;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    acc += seg;
  }
  const last = polyline[polyline.length - 1];
  return { lat: last[0], lng: last[1] };
}

/** 경로 폴리라인 위 distanceM 지점의 진행 방향 단위 벡터 [동쪽, 북쪽] */
export function headingAlongPolyline(
  polyline: number[][],
  distanceM: number,
  spanM = 40,
): [number, number] | null {
  if (!polyline || polyline.length < 2) return null;
  const total = polylineLength(polyline);
  if (!(total > 0)) return null;
  const d = Math.max(0, Math.min(total, distanceM));
  let behind = Math.max(0, d - spanM);
  let ahead = Math.min(total, d + spanM);
  if (ahead - behind < 1e-6) {
    behind = Math.max(0, d - 2 * spanM);
    ahead = Math.min(total, d + 2 * spanM);
  }
  if (ahead <= behind) {
    behind = Math.max(0, total - 2 * spanM);
    ahead = total;
  }
  const a = pointAtPolylineDistance(polyline, behind);
  const b = pointAtPolylineDistance(polyline, ahead);
  if (!a || !b) return null;
  return unitVector(a, b);
}

function lineFromStops(stops: RouteStop[]): number[][] {
  return stops.map((s) => [s.lat, s.lng]);
}

/**
 * legFrac(정류장 누적 직선거리 비율, pointAlongStops 와 같은 기준)을
 * 그 노선·방향 경로선상 거리(m)로 바꾼다. anchors = 노드별 경로선상 거리(m) 목록.
 * 상대 차량 위치를 정류장 직선 보간 대신 실제 빨간 경로선 위에 놓기 위한 변환이다.
 * anchors 가 없거나 노드 수가 맞지 않으면 null(→ 겹침 판정 불가).
 */
export function legFracToPolylineDistance(
  stops: GeoPoint[],
  frac: number,
  anchors: number[] | undefined | null,
): number | null {
  if (!stops || stops.length < 2 || !anchors || anchors.length !== stops.length) return null;
  const cum: number[] = [0];
  for (let i = 1; i < stops.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(stops[i - 1], stops[i]));
  }
  const total = cum[cum.length - 1];
  if (!(total > 0)) return null;
  const f = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0));
  const target = f * total;
  for (let i = 1; i < stops.length; i += 1) {
    if (target <= cum[i]) {
      const seg = cum[i] - cum[i - 1];
      const t = seg <= 0 ? 0 : (target - cum[i - 1]) / seg;
      return anchors[i - 1] + (anchors[i] - anchors[i - 1]) * t;
    }
  }
  return anchors[anchors.length - 1];
}

/** 겹침 구간 안에서 상대(B) 경로선상 거리 dB 에 대응하는 내(A) 경로선상 거리 */
export function overlapAlongMyPolyline(
  interval: OncomingOverlapInterval,
  bDistanceM: number,
): number | null {
  const [b0, b1, a0, a1] = interval;
  if (!(b1 > b0)) return null;
  const t = (bDistanceM - b0) / (b1 - b0);
  // 상대는 반대 방향이라 b 가 커질수록 대응하는 a 는 작아진다
  return a1 - t * (a1 - a0);
}

/** 내 차량(내 이름 또는 내 차량번호)인지 — 교행 대상에서 제외한다 */
export function isOwnBus(
  bus: { car: string; driver: string },
  myName?: string | null,
  myCar?: string | null,
): boolean {
  const name = String(myName ?? '').trim();
  if (name && String(bus.driver ?? '').trim() === name) return true;
  const car = normalizeCarNo(myCar);
  if (car && car !== '-') {
    if (normalizeCarNo(bus.car) === car) return true;
  }
  return false;
}

/** 회차 식별 키 (근무·순번·차량·회차명) */
export function oncomingTripKey(bus: {
  shift: string;
  seq: string;
  car: string;
  label: string;
}): string {
  return `${bus.shift}|${bus.seq}|${formatCarNo(bus.car)}|${bus.label}`;
}

/** 한 번 만날 때 한 번만 안내하기 위한 키 (날짜 + 차량번호 + 회차) */
export function oncomingKey(dateKey: string, bus: Pick<OncomingBus, 'car' | 'tripKey'>): string {
  return `${dateKey}|${normalizeCarNo(bus.car)}|${bus.tripKey}`;
}

export interface OncomingQuery {
  /** 내 노선 이름 (예: "9500번") — routes 그룹에서 같은 노선/다른 노선을 가른다 */
  route?: string;
  /** 내 운행 방향 (상행 up / 하행 down) */
  direction: 'up' | 'down';
  /** 내 현재 GPS 위치 */
  position: GeoPoint;
  /** 우리 회사 전 노선(9500·1000·1400·1500)의 운행 중 차량 그룹. 없으면 내 노선 buses/upStops/downStops 만 검색 */
  routes?: OncomingRouteGroup[];
  /** (내 노선만 검색할 때) 운행 중 차량 추정 목록 */
  buses?: ActiveBus[];
  /** (내 노선만 검색할 때) 상행 정류장·경유 노드 목록 (기점 → 종점 순) */
  upStops?: RouteStop[];
  /** (내 노선만 검색할 때) 하행 정류장·경유 노드 목록 (기점 → 종점 순) */
  downStops?: RouteStop[];
  /** 내 진행 방향 경로 폴리라인([lat, lng] 목록). 없으면 내 방향 노드 목록으로 대체 */
  myPolyline?: number[][] | null;
  /**
   * 경로선 겹침 구간 데이터(oncoming-overlaps.json). 있으면 겹침 구간 기준 교행 판정,
   * 없으면(미로드·실패) 기존 dot<0.2 + 직선거리 방식으로 폴백한다.
   */
  overlaps?: OncomingOverlapData | null;
  /** 내 이름 (본인 차량 제외) */
  myName?: string | null;
  /** 내 차량번호 (본인 차량 제외, '호' 유무 무관) */
  myCar?: string | null;
  maxMeters?: number;
  minMeters?: number;
}

/**
 * 내 진행 방향 앞쪽(미교행)에 있는 가장 가까운 교행 차량 한 대.
 * - 본인 이름·차량 제외
 * - 직선거리 minMeters < d <= maxMeters, 내 경로 진행 거리 기준 ahead > 0
 * - 같은 노선: 반대 방향(dir !== direction)
 * - 다른 노선: 겹침 데이터가 있으면 pairs[내 노선-방향][상대 노선-방향] 표에 있는 쌍이면 방향 라벨과 무관하게 교행
 *   (표 자체가 실제 거리 <= 45m · 진행 방향 dot < 0.2 로 계산된 쌍만 담는다). 폴백에서는 진행 방향 벡터
 *   dot(myHeading, otherHeading) < 0.2 (마주 오는 차량만, 나란히 가는 차량 제외)
 */
export function findOncomingBus(query: OncomingQuery): OncomingBus | null {
  const { direction, position } = query;
  if (!position) return null;
  const groups: OncomingRouteGroup[] =
    query.routes && query.routes.length > 0
      ? query.routes
      : query.buses && query.upStops && query.downStops
        ? [{ route: query.route ?? '', upStops: query.upStops, downStops: query.downStops, buses: query.buses }]
        : [];
  if (groups.length === 0) return null;

  const myGroup =
    (query.route ? groups.find((g) => g.route === query.route) : undefined) ?? groups[0];
  const myStops = direction === 'up' ? myGroup.upStops : myGroup.downStops;
  const line: number[][] =
    query.myPolyline && query.myPolyline.length >= 2 ? query.myPolyline : lineFromStops(myStops);
  if (line.length < 2) return null;
  const mySnap = snapToPolyline(line, position);
  if (!mySnap) return null;
  const myHeading = headingAlongPolyline(line, mySnap.distanceM);

  const maxMeters = query.maxMeters ?? ONCOMING_MAX_M;
  const minMeters = query.minMeters ?? ONCOMING_MIN_M;
  const hasRoutes = Boolean(query.routes && query.routes.length > 0);

  // 경로선 겹침 데이터가 로드되어 있고 내 노선·방향 조합이 있으면 '겹침 구간 기준' 모드
  const overlapData = query.overlaps ?? null;
  const myOverlapKey = `${routeNumberDigits(myGroup.route || query.route || '')}-${direction}`;
  const myOverlapPairs =
    overlapData && overlapData.pairs && typeof overlapData.pairs === 'object'
      ? overlapData.pairs[myOverlapKey]
      : undefined;
  const useCorridor = Boolean(myOverlapPairs && typeof myOverlapPairs === 'object');

  let best: OncomingBus | null = null;
  groups.forEach((group) => {
    const sameRoute = !hasRoutes || !query.route || group.route === query.route;
    const buses = group.buses ?? [];
    buses.forEach((bus) => {
      // 내 차량·내 이름은 제외
      if (isOwnBus(bus, query.myName, query.myCar)) return;
      // 같은 노선이면 같은 방향 차량은 교행 대상이 아니다
      if (sameRoute && bus.direction === direction) return;
      const otherStops = bus.direction === 'up' ? group.upStops : group.downStops;
      if (!otherStops || otherStops.length === 0) return;

      let point: GeoPoint | null = null;
      let distanceM = 0;
      let aheadM = 0;

      if (useCorridor && myOverlapPairs) {
        // [sw v57] 빨간 경로선이 실제로 마주 보는 방향(dot < 0.2)으로 겹치는 구간 위에 있어야 교행으로 본다.
        // 다른 노선은 up/down 라벨로 거르지 않고 pairs[내키][상대키]를 있는 그대로 조회한다
        // (9500-down ↔ 1500-down, 9500-up ↔ 1500-up 같은 라벨끼리도 계산동 구간에서 정면 교행).
        const otherKey = `${routeNumberDigits(group.route)}-${bus.direction}`;
        const intervals = myOverlapPairs[otherKey];
        if (!intervals || intervals.length === 0) return; // 두 노선이 같은 도로로 겹치지 않음(옆길·교차로 스침)
        const anchorsB = overlapData?.anchors?.[otherKey];
        const dB = legFracToPolylineDistance(otherStops, bus.legFrac, anchorsB);
        if (dB === null) return;
        let hit: OncomingOverlapInterval | null = null;
        for (const interval of intervals) {
          if (dB >= interval[0] && dB <= interval[1]) {
            hit = interval;
            break;
          }
        }
        if (!hit) return; // 상대 차량이 두 노선의 겹침 구간 밖(평행 도로 등) → 제외
        const aThem = overlapAlongMyPolyline(hit, dB);
        if (aThem === null) return;
        aheadM = aThem - mySnap.distanceM;
        if (!(aheadM > 0)) return; // 내 진행 방향 기준 앞쪽(아직 스쳐 지나가지 않은 쪽)
        point = pointAtPolylineDistance(line, aThem);
        if (!point) return;
        distanceM = haversineMeters(position, point);
        if (!(distanceM > minMeters && distanceM <= maxMeters)) return;
      } else {
        // 폴백(겹침 데이터 미로드·실패): 기존 방식 — 내 앞쪽 1km 이내 + 방향 벡터(dot < 0.2)
        if (!sameRoute) {
          // 다른 노선: 내 진행 방향과 마주 오는 차량만 (같은 방향으로 나란히 가는 차량 제외)
          if (!myHeading) return;
          const otherHeading = headingAlongStops(otherStops, bus.legFrac);
          if (!otherHeading) return;
          const dot = myHeading[0] * otherHeading[0] + myHeading[1] * otherHeading[1];
          if (!(dot < ONCOMING_CROSS_MAX_DOT)) return;
        }
        point = pointAlongStops(otherStops, bus.legFrac);
        if (!point) return;
        distanceM = haversineMeters(position, point);
        if (!(distanceM > minMeters && distanceM <= maxMeters)) return;
        // 내 진행 방향 기준 앞쪽(아직 스쳐 지나가지 않은 쪽)에 있어야 한다
        const theirSnap = snapToPolyline(line, point);
        if (!theirSnap) return;
        aheadM = theirSnap.distanceM - mySnap.distanceM;
        if (!(aheadM > 0)) return;
      }

      if (!best || distanceM < best.distanceM) {
        best = {
          car: formatCarNo(bus.car),
          driver: bus.driver,
          route: group.route,
          sameRoute,
          direction: bus.direction,
          tripKey: oncomingTripKey(bus),
          distanceM,
          aheadM,
          point,
          source: (bus as { source?: string }).source === 'bis' ? 'bis' : 'estimated',
        };
      }
    });
  });
  return best;
}

/**
 * 음성 안내 멘트 (존댓말).
 * - 같은 노선: "전방 1킬로, 반대편 4560호 홍길동 기사님이십니다."
 * - 다른 노선: "전방 1킬로, 1500번 4560호 홍길동 기사님이십니다."
 */
export function oncomingVoiceText(
  bus: Pick<OncomingBus, 'car' | 'driver'> & { route?: string | null; sameRoute?: boolean },
): string {
  const car = formatCarNo(bus.car);
  const driver = formatDriverTitle(bus.driver);
  const polite = (who: string) => `${who}${who.endsWith('기사님') ? '이십니다' : '입니다'}.`;
  if (bus.sameRoute === false) {
    const routeLabel = String(bus.route ?? '').trim();
    const who = [routeLabel, car, driver].filter(Boolean).join(' ');
    return `전방 1킬로, ${polite(who)}`;
  }
  const who = [car, driver].filter(Boolean).join(' ');
  return `전방 1킬로, 반대편 ${polite(who)}`;
}

/**
 * 화면 1줄 인라인 칩.
 * - 같은 노선: "🤝 전방 약 0.8km · 4560호 홍길동 기사님"
 * - 다른 노선: "🤝 전방 약 0.8km · 1500번 4560호 홍길동 기사님"
 */
export function oncomingChipText(
  bus: Pick<OncomingBus, 'car' | 'driver' | 'distanceM'> & { route?: string | null; sameRoute?: boolean },
): string {
  const km = (Math.max(0, bus.distanceM) / 1000).toFixed(1);
  const car = formatCarNo(bus.car);
  const driver = formatDriverTitle(bus.driver);
  const parts: string[] = [];
  if (bus.sameRoute === false && bus.route) parts.push(String(bus.route).trim());
  parts.push(car, driver);
  const who = parts.filter(Boolean).join(' ');
  return `🤝 전방 약 ${km}km · ${who}`;
}

export interface OncomingAnnouncement {
  /** 중복 방지 Set 에 기록할 키 */
  key: string;
  text: string;
}

/**
 * 이번 틱에 교행 안내를 발화해야 하면 { key, text } 를 돌려준다 (아직 기록은 하지 않음).
 * - 토글 OFF(enabled=false) 이거나 대상이 없으면 null.
 * - 이미 안내한 키(announced)면 null — 한 번 만날 때 딱 1번만.
 * 호출부는 이번 틱에 안내 후보로 삼았으면(발화했거나 쿨다운으로 건너뛰었으면) announced.add(key) 한다.
 */
export function buildOncomingAnnouncement(
  bus: OncomingBus | null,
  dateKey: string,
  announced: Set<string>,
  enabled = true,
): OncomingAnnouncement | null {
  if (!enabled || !bus) return null;
  const key = oncomingKey(dateKey, bus);
  if (announced.has(key)) return null;
  return { key, text: oncomingVoiceText(bus) };
}

/** 교행 안내 ON/OFF (기본 ON) — localStorage 에 저장 */
export function loadOncomingEnabled(): boolean {
  try {
    return localStorage.getItem(ONCOMING_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveOncomingEnabled(on: boolean): void {
  try {
    localStorage.setItem(ONCOMING_STORAGE_KEY, on ? '1' : '0');
  } catch {
    // 무시
  }
}
