import type { GeoPoint, RouteStop } from '../types';
import type { ActiveBus } from './activeBuses';
import { haversineMeters } from './geo';
import { snapToPolyline } from './turnGuidance';

/**
 * 반대편 교행 차량 안내 (4개 노선 공통).
 * - 실시간 GPS 내비가 켜져 있을 때 내 진행 방향의 반대 방향으로 오는 같은 노선 차량을
 *   배차 시간표 기준 추정 위치(collectActiveBuses)로 계산해, 내 앞쪽 약 1km 이내에 있으면
 *   차량번호와 기사님 이름으로 한 번만 음성 안내한다.
 * - 실시간 BIS 연동 전이므로 위치는 추정값이다(화면에 추정 뱃지·툴팁 표시).
 */

/** 교행 차량 감지 거리 범위 (직선거리, m) */
export const ONCOMING_MAX_M = 1100;
export const ONCOMING_MIN_M = 50;

const ONCOMING_STORAGE_KEY = 'manibus.navOncoming';

/** 내 앞쪽 1km 이내에서 마주 오는 반대편 차량 한 대 */
export interface OncomingBus {
  /** 표시용 차량번호 ("4560호") */
  car: string;
  driver: string;
  /** 교행 차량의 진행 방향 (내 방향의 반대) */
  direction: 'up' | 'down';
  /** 같은 회차를 구분하는 키 (근무·순번·차량·회차명) */
  tripKey: string;
  /** 내 위치에서 교행 차량까지의 직선거리(m) */
  distanceM: number;
  /** 내 진행 방향 경로 기준 앞쪽 거리(m) */
  aheadM: number;
  /** 교행 차량의 추정 좌표 */
  point: GeoPoint;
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

function lineFromStops(stops: RouteStop[]): number[][] {
  return stops.map((s) => [s.lat, s.lng]);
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
  /** 내 운행 방향 (상행 up / 하행 down) */
  direction: 'up' | 'down';
  /** 내 현재 GPS 위치 */
  position: GeoPoint;
  /** 같은 노선의 운행 중 차량 추정 목록 (collectActiveBuses 결과) */
  buses: ActiveBus[];
  /** 상행 정류장·경유 노드 목록 (기점 → 종점 순) */
  upStops: RouteStop[];
  /** 하행 정류장·경유 노드 목록 (기점 → 종점 순) */
  downStops: RouteStop[];
  /** 내 진행 방향 경로 폴리라인([lat, lng] 목록). 없으면 내 방향 노드 목록으로 대체 */
  myPolyline?: number[][] | null;
  /** 내 이름 (본인 차량 제외) */
  myName?: string | null;
  /** 내 차량번호 (본인 차량 제외, '호' 유무 무관) */
  myCar?: string | null;
  maxMeters?: number;
  minMeters?: number;
}

/**
 * 같은 노선·반대 방향 차량 중 내 진행 방향 앞쪽(미교행)에 있는 가장 가까운 차량.
 * 조건: 직선거리 minMeters < d <= maxMeters 이고, 내 경로 진행 거리 기준 ahead > 0.
 */
export function findOncomingBus(query: OncomingQuery): OncomingBus | null {
  const { direction, position, buses, upStops, downStops } = query;
  if (!position || !buses || buses.length === 0) return null;
  const maxMeters = query.maxMeters ?? ONCOMING_MAX_M;
  const minMeters = query.minMeters ?? ONCOMING_MIN_M;
  const myStops = direction === 'up' ? upStops : downStops;
  const line: number[][] =
    query.myPolyline && query.myPolyline.length >= 2 ? query.myPolyline : lineFromStops(myStops);
  if (line.length < 2) return null;
  const mySnap = snapToPolyline(line, position);
  if (!mySnap) return null;

  let best: OncomingBus | null = null;
  buses.forEach((bus) => {
    // 같은 방향 차량은 교행 대상이 아니다
    if (bus.direction === direction) return;
    // 내 차량·내 이름은 제외
    if (isOwnBus(bus, query.myName, query.myCar)) return;
    const otherStops = bus.direction === 'up' ? upStops : downStops;
    const point = pointAlongStops(otherStops, bus.legFrac);
    if (!point) return;
    const distanceM = haversineMeters(position, point);
    if (!(distanceM > minMeters && distanceM <= maxMeters)) return;
    // 내 진행 방향 기준 앞쪽(아직 스쳐 지나가지 않은 쪽)에 있어야 한다
    const theirSnap = snapToPolyline(line, point);
    if (!theirSnap) return;
    const aheadM = theirSnap.distanceM - mySnap.distanceM;
    if (!(aheadM > 0)) return;
    if (!best || distanceM < best.distanceM) {
      best = {
        car: formatCarNo(bus.car),
        driver: bus.driver,
        direction: bus.direction,
        tripKey: oncomingTripKey(bus),
        distanceM,
        aheadM,
        point,
      };
    }
  });
  return best;
}

/** 음성 안내 멘트 — "전방 약 1킬로미터, 반대편에서 4560호 홍길동 기사님이 마주 옵니다." */
export function oncomingVoiceText(bus: Pick<OncomingBus, 'car' | 'driver'>): string {
  const car = formatCarNo(bus.car);
  const driver = formatDriverTitle(bus.driver);
  const who = driver ? `${driver}이` : '기사님이';
  return `전방 약 1킬로미터, 반대편에서 ${car} ${who} 마주 옵니다.`;
}

/** 화면 1줄 인라인 칩 — "🤝 전방 약 0.8km · 4560호 홍길동 기사님" */
export function oncomingChipText(bus: Pick<OncomingBus, 'car' | 'driver' | 'distanceM'>): string {
  const km = (Math.max(0, bus.distanceM) / 1000).toFixed(1);
  const car = formatCarNo(bus.car);
  const driver = formatDriverTitle(bus.driver);
  const who = [car, driver].filter(Boolean).join(' ');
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
 * 호출부는 실제로 음성 큐에 넣었을 때만 announced.add(key) 한다.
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
