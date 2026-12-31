import type { RouteStop } from '../types';
import type { ActiveBus, RouteTrip } from './activeBuses';
import { haversineMeters } from './geo';
import { normalizeCarNo } from './oncoming';

/**
 * 실시간 BIS(버스 위치 정보) 클라이언트.
 *
 * - 공공데이터포털 키는 브라우저에 두지 않는다. Cloudflare Worker 중계 서버(`workers/bis-relay`)를 거쳐
 *   정제된 버스 위치만 받는다.
 * - 중계 서버 주소: 빌드 환경변수 `VITE_BIS_RELAY_URL` 우선 → 없으면 `localStorage['manibus.bisRelayUrl']`.
 * - 주소가 없거나, 응답 오류·타임아웃·스키마 불일치면 언제나 `null` 을 돌려주고
 *   화면은 기존 배차표 시간 기준 추정으로 그대로 폴백한다.
 * - 받은 위치는 정류장 ID → 정류장 이름 → 좌표 최단(150m 이내) 순으로 노선 노드에 매핑하고,
 *   차량번호(예: `인천70바4559` → `4559`)를 배차표 차량번호와 맞춰 기사님 이름·본인 차량 강조와 결합한다.
 */

export const BIS_RELAY_URL_KEY = 'manibus.bisRelayUrl';
/** 실시간 BIS 자동 폴링 주기 (탭이 보일 때만) */
export const BIS_POLL_INTERVAL_MS = 20000;
/** 중계 서버 요청 타임아웃 */
export const BIS_TIMEOUT_MS = 8000;
/** 좌표만으로 정류장을 맞출 때 허용하는 최대 거리 (m) */
export const BIS_COORD_SNAP_MAX_M = 150;
export const BIS_LIVE_SOURCE_NOTICE = '실시간 BIS(GPS) · 20초 자동 갱신';

/* ─────────────────────────────────────────────────────────────
 * 중계 서버 주소 설정
 * ───────────────────────────────────────────────────────────── */

function envRelayUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { VITE_BIS_RELAY_URL?: string } }).env;
    return String(env?.VITE_BIS_RELAY_URL ?? '').trim();
  } catch {
    return '';
  }
}

/** http/https 주소만 허용하고 끝의 `/` 를 정리한다. 빈 값·잘못된 값은 '' */
export function normalizeRelayUrl(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return '';
  return value;
}

/** 빌드 환경변수 우선, 없으면 localStorage 에 저장된 중계 서버 주소 */
export function getBisRelayUrl(): string {
  const fromEnv = normalizeRelayUrl(envRelayUrl());
  if (fromEnv) return fromEnv;
  try {
    return normalizeRelayUrl(localStorage.getItem(BIS_RELAY_URL_KEY));
  } catch {
    return '';
  }
}

/** 중계 서버 주소 저장(빈 값이면 삭제). 저장 후에는 새로고침 없이 다음 폴링부터 사용된다. */
export function setBisRelayUrl(raw: string | null | undefined): string {
  const value = normalizeRelayUrl(raw);
  try {
    if (value) localStorage.setItem(BIS_RELAY_URL_KEY, value);
    else localStorage.removeItem(BIS_RELAY_URL_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 무시
  }
  return value;
}

/* ─────────────────────────────────────────────────────────────
 * 차량번호 정규화
 * ───────────────────────────────────────────────────────────── */

/**
 * TAGO 차량번호에서 뒤 4자리 숫자만 뽑는다.
 * 예) `인천70바4559` → `4559`, `인천 70바 4559호` → `4559`, `4559호` → `4559`
 */
export function normalizeBisCarNo(vehicleNo: string | undefined | null): string {
  const compact = String(vehicleNo ?? '').replace(/\s+/g, '');
  if (!compact) return '';
  const tail = compact.match(/(\d{4})(?:호)?$/);
  if (tail) return tail[1];
  const digits = compact.replace(/\D/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  if (digits.length > 0) return digits;
  return compact.replace(/호$/, '');
}

/** 표시용 차량번호 — `인천70바4559` → `4559호` (규칙에 맞지 않으면 원문 유지) */
export function formatBisCarLabel(vehicleNo: string | undefined | null): string {
  const no = normalizeBisCarNo(vehicleNo);
  if (/^\d{4}$/.test(no)) return `${no}호`;
  return String(vehicleNo ?? '').trim();
}

/* ─────────────────────────────────────────────────────────────
 * 응답 타입 · 파싱
 * ───────────────────────────────────────────────────────────── */

/** 중계 서버가 돌려주는 정제된 버스 위치 한 대 */
export interface BisBusLocation {
  vehicleNo: string;
  nodeId: string;
  nodeOrd: number;
  nodeName: string;
  lat: number;
  lon: number;
  /** 잔여좌석 수 — 업스트림(BIS)이 실제 값을 줄 때만 숫자, 없으면 null (추정값 금지) */
  remainSeatCnt?: number | null;
}

/** 정규화된 실시간 버스 한 대 */
export interface LiveBus extends BisBusLocation {
  /** 숫자 4자리 차량번호 (배차표 매칭용) */
  carNo: string;
  /** 표시용 차량번호 (`4559호`) */
  carLabel: string;
  /** 잔여좌석 수 — 실제 BIS 값이 0 이상의 정수일 때만 그 숫자, 아니면 null */
  remainSeatCnt: number | null;
}

export interface LiveBusSnapshot {
  /** 노선 이름 (`9500번`) */
  route: string;
  source: string;
  fetchedAt: string;
  buses: LiveBus[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * 잔여좌석 수 검증: 0 이상의 정수(숫자·숫자 문자열)만 인정한다.
 * 빈 값·null·음수·소수·문자·NaN 은 모두 null → 화면에 좌석 수를 표시하지 않는다.
 */
export function parseRemainSeatCnt(value: unknown): number | null {
  const n = finiteNumber(value);
  if (n === null) return null;
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

/**
 * 차량 배지에 붙는 잔여좌석 문구.
 * - 실제 값(0 이상 정수)이 있을 때만 `32석`, 0이면 `만석`.
 * - null/undefined/잘못된 값이면 '' (아무것도 표시하지 않는다 — 추정 좌석 금지).
 */
export function seatBadgeText(remainSeatCnt: number | null | undefined): string {
  const n = parseRemainSeatCnt(remainSeatCnt);
  if (n === null) return '';
  return n === 0 ? '만석' : `${n}석`;
}

/**
 * 중계 서버 `/api/bus-locations` JSON 을 검증·정규화한다.
 * `ok === true` 와 `buses` 배열이 아니거나, 항목이 있는데 하나도 유효하지 않으면 null(폴백).
 */
export function parseLiveBusResponse(json: unknown): { source: string; fetchedAt: string; buses: LiveBus[] } | null {
  if (!isRecord(json)) return null;
  if (json.ok !== true) return null;
  if (!Array.isArray(json.buses)) return null;
  const buses: LiveBus[] = [];
  for (const raw of json.buses) {
    if (!isRecord(raw)) continue;
    const vehicleNo = String(raw.vehicleNo ?? '').trim();
    if (!vehicleNo) continue;
    const lat = finiteNumber(raw.lat);
    const lon = finiteNumber(raw.lon);
    if (lat === null || lon === null) continue;
    if (lat === 0 && lon === 0) continue;
    const nodeOrd = finiteNumber(raw.nodeOrd);
    buses.push({
      vehicleNo,
      nodeId: String(raw.nodeId ?? '').trim(),
      nodeOrd: nodeOrd ?? 0,
      nodeName: String(raw.nodeName ?? '').trim(),
      lat,
      lon,
      remainSeatCnt: parseRemainSeatCnt(raw.remainSeatCnt),
      carNo: normalizeBisCarNo(vehicleNo),
      carLabel: formatBisCarLabel(vehicleNo),
    });
  }
  // 항목이 있었는데 전부 깨져 있으면 응답을 신뢰하지 않고 폴백한다.
  if (json.buses.length > 0 && buses.length === 0) return null;
  return {
    source: typeof json.source === 'string' ? json.source : 'TAGO',
    fetchedAt: typeof json.fetchedAt === 'string' && json.fetchedAt ? json.fetchedAt : new Date().toISOString(),
    buses,
  };
}

export interface BisFetchOptions {
  /** 테스트·설정용 중계 서버 주소 재정의 */
  relayUrl?: string;
  /** 테스트용 fetch 주입 */
  fetchImpl?: typeof fetch;
  /** 테스트용 타임아웃 재정의 (기본 8초) */
  timeoutMs?: number;
}

/**
 * 중계 서버에서 해당 노선의 실시간 버스 위치를 가져온다.
 * - 중계 서버 주소가 없거나, 8초 타임아웃·HTTP 오류·파싱 실패 시 예외 없이 `null` 을 돌려준다.
 * - 호출부(RoutePage)는 null 이면 기존 배차표 시간표 추정으로 그대로 동작한다.
 */
export async function fetchLiveBusLocations(
  route: string,
  options: BisFetchOptions = {},
): Promise<LiveBusSnapshot | null> {
  const relay = normalizeRelayUrl(options.relayUrl ?? getBisRelayUrl());
  if (!relay) return null;
  const routeNo = String(route ?? '').trim().replace(/번$/, '');
  if (!/^\d+$/.test(routeNo)) return null;

  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return null;

  const timeoutMs = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : BIS_TIMEOUT_MS;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchImpl(`${relay}/api/bus-locations?route=${encodeURIComponent(routeNo)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res || !res.ok) return null;
    const json: unknown = await res.json();
    const parsed = parseLiveBusResponse(json);
    if (!parsed) return null;
    return {
      route: `${routeNo}번`,
      source: parsed.source,
      fetchedAt: parsed.fetchedAt,
      buses: parsed.buses,
    };
  } catch {
    // 타임아웃·네트워크 오류·JSON 파싱 오류 → 안전하게 폴백
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ─────────────────────────────────────────────────────────────
 * 정류장 매핑 (정류장 ID → 정류장 이름 → 좌표 최단 150m)
 * ───────────────────────────────────────────────────────────── */

export type BisMatchMethod = 'nodeId' | 'nodeName' | 'coord';
export type BusDirection = 'up' | 'down';

export interface MappedLiveBus extends LiveBus {
  /** 정류장 목록에서 판별한 운행 방향 (매핑 실패 시 null) */
  direction: BusDirection | null;
  /** 해당 방향 전체 노드(실정차 + 미정차·경유) 속 인덱스 — 정류장 배지 위치 */
  nodeIndex: number | null;
  /** 실정차 정류장 목록 속 인덱스 */
  stopIndex: number | null;
  /** 매핑 방법 */
  matchedBy: BisMatchMethod | null;
}

/** 정류장 이름 비교용 정규화: `(미정차)`·`(가상)` 표기와 공백·구두점을 제거 */
export function cleanStopNameForMatch(name: string | undefined | null): string {
  return String(name ?? '')
    .replace(/\((?:미정차|가상)\)/g, '')
    .replace(/[\s·.,\-()/]/g, '')
    .toLowerCase();
}

function coordDistanceM(bus: { lat: number; lon: number }, stop: RouteStop): number | null {
  if (!Number.isFinite(bus.lat) || !Number.isFinite(bus.lon)) return null;
  if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) return null;
  return haversineMeters({ lat: bus.lat, lng: bus.lon }, { lat: stop.lat, lng: stop.lng });
}

function idMatchIndex(bus: LiveBus, stops: RouteStop[]): number {
  if (!bus.nodeId) return -1;
  return stops.findIndex((s) => s.id === bus.nodeId || (s.naverId !== undefined && s.naverId === bus.nodeId));
}

function nameMatchIndices(bus: LiveBus, stops: RouteStop[]): number[] {
  const target = cleanStopNameForMatch(bus.nodeName);
  if (!target) return [];
  const out: number[] = [];
  stops.forEach((stop, i) => {
    if (cleanStopNameForMatch(stop.name) === target) out.push(i);
  });
  return out;
}

/** 후보 여러 개 중 좌표가 가장 가까운 것 (좌표가 없으면 첫 후보) */
function nearestAmong(bus: LiveBus, stops: RouteStop[], indices: number[]): number {
  if (indices.length === 0) return -1;
  if (indices.length === 1) return indices[0];
  let best = indices[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (const i of indices) {
    const d = coordDistanceM(bus, stops[i]);
    if (d !== null && d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function stopIndexOfNode(stops: RouteStop[], nodeIndex: number): number | null {
  if (nodeIndex < 0 || nodeIndex >= stops.length) return null;
  let count = 0;
  for (let i = 0; i <= nodeIndex; i += 1) {
    if (stops[i].stops) count += 1;
  }
  return count > 0 ? count - 1 : null;
}

function buildMapped(
  bus: LiveBus,
  direction: BusDirection,
  nodeIndex: number,
  matchedBy: BisMatchMethod,
  upStops: RouteStop[],
  downStops: RouteStop[],
): MappedLiveBus {
  const stops = direction === 'up' ? upStops : downStops;
  return {
    ...bus,
    direction,
    nodeIndex,
    stopIndex: stopIndexOfNode(stops, nodeIndex),
    matchedBy,
  };
}

/**
 * 실시간 버스 한 대를 상행/하행 정류장 노드에 매핑한다.
 * 1) 정류장 ID(nodeId, 네이버 ID 포함) 일치 → 2) 정류장 이름 일치 → 3) 좌표 최단(150m 이내).
 * 상행·하행 양쪽에 같은 이름이 있으면 좌표가 가까운 방향으로 정한다.
 * 어디에도 150m 이내로 맞지 않으면 direction·nodeIndex 는 null.
 */
export function mapBusToNodes(bus: LiveBus, upStops: RouteStop[], downStops: RouteStop[]): MappedLiveBus {
  const unmatched: MappedLiveBus = {
    ...bus,
    direction: null,
    nodeIndex: null,
    stopIndex: null,
    matchedBy: null,
  };

  // 1) 정류장 ID 일치
  const upId = idMatchIndex(bus, upStops);
  const downId = idMatchIndex(bus, downStops);
  if (upId >= 0 || downId >= 0) {
    if (upId >= 0 && downId >= 0) {
      const du = coordDistanceM(bus, upStops[upId]);
      const dd = coordDistanceM(bus, downStops[downId]);
      if (du !== null && dd !== null && dd < du) return buildMapped(bus, 'down', downId, 'nodeId', upStops, downStops);
      return buildMapped(bus, 'up', upId, 'nodeId', upStops, downStops);
    }
    return upId >= 0
      ? buildMapped(bus, 'up', upId, 'nodeId', upStops, downStops)
      : buildMapped(bus, 'down', downId, 'nodeId', upStops, downStops);
  }

  // 2) 정류장 이름 일치
  const upName = nearestAmong(bus, upStops, nameMatchIndices(bus, upStops));
  const downName = nearestAmong(bus, downStops, nameMatchIndices(bus, downStops));
  if (upName >= 0 || downName >= 0) {
    if (upName >= 0 && downName >= 0) {
      const du = coordDistanceM(bus, upStops[upName]);
      const dd = coordDistanceM(bus, downStops[downName]);
      if (du !== null && dd !== null && dd < du) return buildMapped(bus, 'down', downName, 'nodeName', upStops, downStops);
      if (du !== null && dd !== null && du < dd) return buildMapped(bus, 'up', upName, 'nodeName', upStops, downStops);
      // 좌표가 없거나 같으면 상행 우선
      return buildMapped(bus, 'up', upName, 'nodeName', upStops, downStops);
    }
    return upName >= 0
      ? buildMapped(bus, 'up', upName, 'nodeName', upStops, downStops)
      : buildMapped(bus, 'down', downName, 'nodeName', upStops, downStops);
  }

  // 3) 좌표 최단 (150m 이내)
  let best: { direction: BusDirection; index: number; distanceM: number } | null = null;
  const consider = (stops: RouteStop[], direction: BusDirection) => {
    stops.forEach((stop, index) => {
      const d = coordDistanceM(bus, stop);
      if (d !== null && d <= BIS_COORD_SNAP_MAX_M && (!best || d < best.distanceM)) {
        best = { direction, index, distanceM: d };
      }
    });
  };
  consider(upStops, 'up');
  consider(downStops, 'down');
  if (best) {
    const found = best as { direction: BusDirection; index: number; distanceM: number };
    return buildMapped(bus, found.direction, found.index, 'coord', upStops, downStops);
  }
  return unmatched;
}

/** 실시간 버스 목록 전체를 노선 노드에 매핑 */
export function mapBusesToNodes(
  buses: LiveBus[],
  upStops: RouteStop[],
  downStops: RouteStop[],
): MappedLiveBus[] {
  return buses.map((bus) => mapBusToNodes(bus, upStops, downStops));
}

/* ─────────────────────────────────────────────────────────────
 * 배차표 결합 · 교행 감지용 변환
 * ───────────────────────────────────────────────────────────── */

/** 실시간 BIS 위치 기반 운행 차량 (ActiveBus 와 같은 모양 + source + 잔여좌석) */
export type LiveActiveBus = ActiveBus & { source: 'bis'; remainSeatCnt?: number | null };

/** 노드 인덱스를 전체 노드 누적 거리 기준 진행률(0~1)로 바꾼다 — activeBuses.legFrac 과 같은 기준 */
export function legFracForNodeIndex(stops: RouteStop[], nodeIndex: number): number {
  if (stops.length <= 1) return 0;
  const idx = Math.max(0, Math.min(stops.length - 1, Math.round(nodeIndex)));
  if (idx === 0) return 0;
  let total = 0;
  let upto = 0;
  for (let i = 1; i < stops.length; i += 1) {
    const d = haversineMeters(stops[i - 1], stops[i]);
    total += d;
    if (i <= idx) upto += d;
  }
  if (total <= 0) return idx / (stops.length - 1);
  return Math.max(0, Math.min(1, upto / total));
}

/** 차량번호로 오늘(또는 전날 24시 이후) 배차 회차 찾기 */
export function findTripForCar(trips: RouteTrip[], carNo: string): RouteTrip | null {
  const target = normalizeBisCarNo(carNo);
  if (!target) return null;
  return (
    trips.find((trip) => {
      const tripNo = normalizeCarNo(trip.car);
      return tripNo === target || normalizeBisCarNo(trip.car) === target;
    }) ?? null
  );
}

/**
 * 매핑된 실시간 버스를 화면 배지·교행 감지에 바로 쓰도록 ActiveBus 모양으로 바꾼다.
 * - 위치(방향·legFrac·nodeIndex·stopIndex)는 실시간 GPS 기준.
 * - 기사님 이름·순번·회차명은 차량번호가 일치하는 오늘 배차표 회차에서 가져온다(없으면 차량번호만).
 */
export function liveBusesToActive(
  mapped: MappedLiveBus[],
  todayTrips: RouteTrip[],
  prevTrips: RouteTrip[],
  upStops: RouteStop[],
  downStops: RouteStop[],
): LiveActiveBus[] {
  const out: LiveActiveBus[] = [];
  for (const bus of mapped) {
    if (!bus.direction || bus.nodeIndex === null) continue;
    const stops = bus.direction === 'up' ? upStops : downStops;
    if (bus.nodeIndex < 0 || bus.nodeIndex >= stops.length) continue;
    const legFrac = legFracForNodeIndex(stops, bus.nodeIndex);
    const trip = findTripForCar(todayTrips, bus.carNo) ?? findTripForCar(prevTrips, bus.carNo);
    out.push({
      seq: trip?.seq ?? '',
      car: trip?.car ?? bus.carLabel,
      driver: trip?.driver ?? '',
      shift: trip?.shift ?? '',
      label: trip?.label ?? '',
      start: trip?.start ?? 0,
      upArrive: trip?.upArrive ?? 0,
      downStart: trip?.downStart ?? 0,
      end: trip?.end ?? 0,
      progress: legFrac,
      direction: bus.direction,
      legFrac,
      stopIndex: bus.stopIndex ?? 0,
      nodeIndex: bus.nodeIndex,
      source: 'bis',
      // 실제 BIS 잔여좌석이 있을 때만 숫자, 없으면 null (시간표 추정 배지는 이 값이 없어 좌석을 표시하지 않는다)
      remainSeatCnt: bus.remainSeatCnt ?? null,
    });
  }
  out.sort((a, b) => b.progress - a.progress);
  return out;
}
