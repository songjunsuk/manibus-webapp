import { haversineMeters } from './geo';

/**
 * 서울시 실시간 돌발정보(TOPIS · 서울 열린데이터광장 OA-13315) 클라이언트.
 *
 * - 열린데이터광장 키는 브라우저에 두지 않는다. Supabase Edge Function
 *   `seoul-incidents`(supabase/functions/seoul-incidents/index.ts)가 정제한
 *   돌발 목록만 받는다.
 * - 받은 돌발 중 현재 선택한 노선·방향의 경로 폴리라인(routes-nav/{route}-{dir}.json)
 *   반경 600m 이내에 있는 것만 남겨, 인천 구간·다른 지역 사건으로 도배되지 않게 한다.
 * - 0건이면 화면은 아무것도 그리지 않고, 1건 이상일 때만 작은 배지로 표시한다.
 * - 실패(오류·타임아웃·형식 불일치)는 null 로 조용히 무시한다(안내 기능을 막지 않는다).
 */

/** 서울 돌발 중계 Edge Function 주소 (빌드 환경변수로 덮어쓸 수 있음) */
export const SEOUL_INCIDENTS_DEFAULT_URL =
  'https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/seoul-incidents';
export const SEOUL_INCIDENTS_URL_KEY = 'manibus.seoulIncidentsUrl';
/** 자동 갱신 주기 (탭이 보일 때만) — 서버 인메모리 캐시 60초와 맞춘 2분 */
export const SEOUL_INCIDENTS_POLL_INTERVAL_MS = 120000;
/** 요청 타임아웃 */
export const SEOUL_INCIDENTS_TIMEOUT_MS = 8000;
/** 노선 경로에서 이 거리(m) 안의 돌발만 표시 */
export const SEOUL_INCIDENTS_RADIUS_M = 600;

export interface SeoulIncident {
  id: string;
  typeCode: string;
  typeLabel: string;
  title: string;
  startedAt: string | null;
  expectedEndAt: string | null;
  lat: number | null;
  lon: number | null;
}

export interface SeoulIncidentsSnapshot {
  updatedAt: string;
  totalCount: number;
  incidents: SeoulIncident[];
}

export interface SeoulIncidentHit {
  incident: SeoulIncident;
  /** 노선 경로까지의 최단 거리(m) */
  distanceM: number;
}

/* ─────────────────────────────────────────────────────────────
 * 주소 설정
 * ───────────────────────────────────────────────────────────── */

function envIncidentsUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { VITE_SEOUL_INCIDENTS_URL?: string } }).env;
    return String(env?.VITE_SEOUL_INCIDENTS_URL ?? '').trim();
  } catch {
    return '';
  }
}

/** http/https 주소만 허용하고 끝의 `/` 를 정리한다. 빈 값·잘못된 값은 '' */
export function normalizeIncidentsUrl(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return '';
  return value;
}

/** 빌드 환경변수 우선, 없으면 localStorage, 그것도 없으면 기본 Edge Function 주소 */
export function getSeoulIncidentsUrl(): string {
  const fromEnv = normalizeIncidentsUrl(envIncidentsUrl());
  if (fromEnv) return fromEnv;
  try {
    const stored = normalizeIncidentsUrl(localStorage.getItem(SEOUL_INCIDENTS_URL_KEY));
    if (stored) return stored;
  } catch {
    // 저장소를 쓸 수 없으면 무시
  }
  return SEOUL_INCIDENTS_DEFAULT_URL;
}

/* ─────────────────────────────────────────────────────────────
 * 응답 파싱
 * ───────────────────────────────────────────────────────────── */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toStr(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function toCoord(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseIncident(raw: unknown): SeoulIncident | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = toStr(rec.id).trim();
  const title = toStr(rec.title).trim();
  const typeCode = toStr(rec.typeCode).trim();
  if (!id || (!title && !typeCode)) return null;
  const lat = toCoord(rec.lat);
  const lon = toCoord(rec.lon);
  const startedAt = toStr(rec.startedAt).trim() || null;
  const expectedEndAt = toStr(rec.expectedEndAt).trim() || null;
  return {
    id,
    typeCode,
    typeLabel: toStr(rec.typeLabel).trim() || '돌발',
    title,
    startedAt,
    expectedEndAt,
    lat,
    lon,
  };
}

/** Edge Function 응답 JSON 검증 · 정규화. ok:true 가 아니면 null */
export function parseSeoulIncidentsResponse(body: unknown): SeoulIncidentsSnapshot | null {
  const rec = asRecord(body);
  if (!rec || rec.ok !== true) return null;
  if (!Array.isArray(rec.incidents)) return null;
  const incidents: SeoulIncident[] = [];
  for (const raw of rec.incidents) {
    const item = parseIncident(raw);
    if (item) incidents.push(item);
  }
  return {
    updatedAt: toStr(rec.updatedAt).trim() || new Date().toISOString(),
    totalCount: incidents.length,
    incidents,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 조회
 * ───────────────────────────────────────────────────────────── */

export async function fetchSeoulIncidents(opts: {
  url?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<SeoulIncidentsSnapshot | null> {
  const base = normalizeIncidentsUrl(opts.url) || getSeoulIncidentsUrl();
  if (!base) return null;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? SEOUL_INCIDENTS_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(base, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = await res.json();
    return parseSeoulIncidentsResponse(body);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────────────────────────────────────────
 * 노선 경로 반경 필터 (순수 함수)
 * ───────────────────────────────────────────────────────────── */

export type LatLngTuple = [number, number];

/** 점 P 에서 선분 AB 까지의 최단 거리(m) — 국소 평면(등장방형 근사) */
export function distancePointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
): number {
  const latRad = (pLat * Math.PI) / 180;
  const mPerDegLat = 110574;
  const mPerDegLon = 111320 * Math.cos(latRad);
  const ax = (aLon - pLon) * mPerDegLon;
  const ay = (aLat - pLat) * mPerDegLat;
  const bx = (bLon - pLon) * mPerDegLon;
  const by = (bLat - pLat) * mPerDegLat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 0) return Math.hypot(ax, ay);
  let t = -(ax * dx + ay * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(cx, cy);
}

/** 점(lat, lon)에서 폴리라인([[lat, lon], …])까지의 최단 거리(m) */
export function distanceToPolylineMeters(
  lat: number,
  lon: number,
  polyline: LatLngTuple[],
): number {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return Infinity;
  if (!Array.isArray(polyline) || polyline.length === 0) return Infinity;
  const valid = polyline.filter(
    (pt) => Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1]),
  );
  if (valid.length === 0) return Infinity;
  if (valid.length === 1) {
    return haversineMeters({ lat, lng: lon }, { lat: valid[0][0], lng: valid[0][1] });
  }
  let best = Infinity;
  let prev = valid[0];
  // 먼저 꼭짓점 거리로 빠르게 걸러 내고, 인접 점 사이 선분 거리를 본다
  for (const pt of valid) {
    const d = distancePointToSegmentMeters(lat, lon, prev[0], prev[1], pt[0], pt[1]);
    if (d < best) best = d;
    prev = pt;
  }
  return best;
}

/**
 * 돌발 목록 중 노선 경로 반경 radiusM 이내인 것만 골라 가까운 순으로 돌려준다.
 * 좌표가 없는 돌발은 제외한다.
 */
export function filterIncidentsNearRoute(
  incidents: SeoulIncident[],
  polyline: LatLngTuple[],
  radiusM: number = SEOUL_INCIDENTS_RADIUS_M,
): SeoulIncidentHit[] {
  if (!Array.isArray(incidents) || incidents.length === 0) return [];
  if (!Array.isArray(polyline) || polyline.length === 0) return [];
  const hits: SeoulIncidentHit[] = [];
  for (const incident of incidents) {
    if (incident.lat === null || incident.lon === null) continue;
    if (!Number.isFinite(incident.lat) || !Number.isFinite(incident.lon)) continue;
    const distanceM = distanceToPolylineMeters(incident.lat, incident.lon, polyline);
    if (distanceM <= radiusM) hits.push({ incident, distanceM });
  }
  hits.sort((a, b) => a.distanceM - b.distanceM || a.incident.id.localeCompare(b.incident.id));
  return hits;
}

/* ─────────────────────────────────────────────────────────────
 * 표시 도우미
 * ───────────────────────────────────────────────────────────── */

export function incidentChipText(count: number): string {
  return `🚧 서울 돌발 ${count}건`;
}

/** 사고·집회·통제처럼 운행에 바로 영향 주는 유형이 있으면 강조(빨강) */
export function incidentChipSeverity(hits: SeoulIncidentHit[]): 'alert' | 'warn' {
  const urgent = hits.some(({ incident }) =>
    ['사고', '집회·행사', '통제'].includes(incident.typeLabel),
  );
  return urgent ? 'alert' : 'warn';
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * ISO 시각을 목록용 짧은 표기로: 오늘이면 `HH:MM`, 다른 날이면 `M/D HH:MM`.
 * 파싱 불가면 ''.
 */
export function formatIncidentTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  // 표시는 한국 시간(KST, +09:00) 기준 — 기기 시간대와 무관하게 계산한다.
  const kst = new Date(t + 9 * 3600 * 1000);
  const nowKst = new Date(now.getTime() + 9 * 3600 * 1000);
  const hhmm = `${pad2(kst.getUTCHours())}:${pad2(kst.getUTCMinutes())}`;
  const sameDay =
    kst.getUTCFullYear() === nowKst.getUTCFullYear() &&
    kst.getUTCMonth() === nowKst.getUTCMonth() &&
    kst.getUTCDate() === nowKst.getUTCDate();
  if (sameDay) return hhmm;
  return `${kst.getUTCMonth() + 1}/${kst.getUTCDate()} ${hhmm}`;
}

/** 목록 한 줄의 예상 종료 표기: `~09:00`, `~1/2 22:00`, 종료 시각이 없으면 '' */
export function formatIncidentEnd(expectedEndAt: string | null, now: Date = new Date()): string {
  const text = formatIncidentTime(expectedEndAt, now);
  return text ? `~${text}` : '';
}
