import type { GeoPoint } from '../types';

const EARTH_RADIUS_M = 6_371_000;

/** 두 좌표 사이의 직선 거리(하버사인, 미터) */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function interpolatePoint(a: GeoPoint, b: GeoPoint, fraction: number): GeoPoint {
  const f = Math.max(0, Math.min(1, fraction));
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(0, Math.round(meters))} m`;
}

/** 직선 거리 기준 예상 시간(분). 기본 28km/h (정차·신호 포함 대략치) */
export function estimateMinutes(meters: number, speedKmh = 28): number {
  if (meters <= 0) return 0;
  return Math.max(1, Math.ceil((meters / 1000 / speedKmh) * 60));
}

/** 위치 배열 중 가장 가까운 정류장 인덱스 */
export function findNearestStopIndex(position: GeoPoint, stops: GeoPoint[]): number {
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  stops.forEach((stop, index) => {
    const d = haversineMeters(position, stop);
    if (d < bestDist) {
      bestDist = d;
      best = index;
    }
  });
  return best;
}
