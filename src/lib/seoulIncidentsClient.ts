import { haversineMeters } from './geo';

/**
 * 서울시 실시간 돌발정보(TOPIS · 서울 열린데이터광장 OA-13315) 클라이언트.
 *
 * - 열린데이터광장 키는 브라우저에 두지 않는다. Supabase Edge Function
 *   `seoul-incidents`(supabase/functions/seoul-incidents/index.ts)가 정제한
 *   돌발 목록만 받는다.
 * - 받은 돌발 중 **우리 노선의 실제 경로 폴리라인**(routes-nav/{route}-up.json · -down.json
 *   상행·하행 양방향)에서 `SEOUL_INCIDENTS_ROUTE_RADIUS_M`(300m) 안에 있는 것만 남긴다.
 *   네이버 지도에서 빨간색으로 이어지는 그 경로 위/옆 돌발만 안내하고, 탄천나들목·남산 같은
 *   딴 동네 돌발이나 인천 구간 돌발은 자동으로 제외한다.
 * - 처리·종료된 돌발은 API 목록에서 빠지므로, 다음 갱신(2분 주기·화면 복귀 시) 때 배너·배지에서
 *   자연스럽게 사라진다. 0건이면 화면은 아무것도 그리지 않는다.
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
/** 노선 경로 폴리라인에서 이 거리(m) 안의 돌발만 표시 — 실제 도로상·바로 인접한 램프만 걸리게 */
export const SEOUL_INCIDENTS_ROUTE_RADIUS_M = 300;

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
 * 노선 경로 반경 필터 (순수 함수) — 상행·하행 양방향 폴리라인 300m
 * ───────────────────────────────────────────────────────────── */

/**
 * 화면에 표시할 활성 돌발 — 받은 목록 중 id 가 있는 항목만 돌려준다.
 * (노선 경로 필터는 filterIncidentsNearRoute / filterIncidentsNearRoutes 가 한다.)
 */
export function activeSeoulIncidents(
  incidents: SeoulIncident[] | null | undefined,
): SeoulIncident[] {
  if (!Array.isArray(incidents)) return [];
  return incidents.filter((item): item is SeoulIncident => Boolean(item && item.id));
}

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
  for (const pt of valid) {
    const d = distancePointToSegmentMeters(lat, lon, prev[0], prev[1], pt[0], pt[1]);
    if (d < best) best = d;
    prev = pt;
  }
  return best;
}

/**
 * 돌발 목록 중 노선 경로 반경 radiusM(기본 300m) 이내인 것만 골라 가까운 순으로 돌려준다.
 * id 가 없거나 좌표가 없는 돌발은 제외한다.
 */
export function filterIncidentsNearRoute(
  incidents: SeoulIncident[],
  polyline: LatLngTuple[],
  radiusM: number = SEOUL_INCIDENTS_ROUTE_RADIUS_M,
): SeoulIncidentHit[] {
  if (!Array.isArray(incidents) || incidents.length === 0) return [];
  if (!Array.isArray(polyline) || polyline.length === 0) return [];
  const hits: SeoulIncidentHit[] = [];
  for (const incident of incidents) {
    if (!incident || !incident.id) continue;
    if (incident.lat === null || incident.lon === null) continue;
    if (!Number.isFinite(incident.lat) || !Number.isFinite(incident.lon)) continue;
    const distanceM = distanceToPolylineMeters(incident.lat, incident.lon, polyline);
    if (distanceM <= radiusM) hits.push({ incident, distanceM });
  }
  hits.sort((a, b) => a.distanceM - b.distanceM || a.incident.id.localeCompare(b.incident.id));
  return hits;
}

/**
 * 여러 경로(예: 노선의 상행·하행 폴리라인) 중 하나라도 반경 radiusM(기본 300m) 이내인 돌발을
 * 골라 같은 돌발은 가장 가까운 거리 하나만 남기고 가까운 순으로 돌려준다.
 */
export function filterIncidentsNearRoutes(
  incidents: SeoulIncident[],
  polylines: LatLngTuple[][],
  radiusM: number = SEOUL_INCIDENTS_ROUTE_RADIUS_M,
): SeoulIncidentHit[] {
  if (!Array.isArray(incidents) || incidents.length === 0) return [];
  if (!Array.isArray(polylines) || polylines.length === 0) return [];
  const best = new Map<string, SeoulIncidentHit>();
  for (const line of polylines) {
    for (const hit of filterIncidentsNearRoute(incidents, line, radiusM)) {
      const prev = best.get(hit.incident.id);
      if (!prev || hit.distanceM < prev.distanceM) best.set(hit.incident.id, hit);
    }
  }
  return Array.from(best.values()).sort(
    (a, b) => a.distanceM - b.distanceM || a.incident.id.localeCompare(b.incident.id),
  );
}

/* ─────────────────────────────────────────────────────────────
 * 표시 도우미
 * ───────────────────────────────────────────────────────────── */

export function incidentChipText(count: number): string {
  return `🚧 서울 돌발 ${count}건`;
}

/**
 * 배너용 짧은 제목 — 안내문의 첫 구간(도로·시설 이름)만 뽑는다.
 * 예) "탄천나들목 및 봉은교 구조개선공사 -일시 : 26.4.7…" → "탄천나들목 및 봉은교 구조개선공사"
 *     "[통제] 청계천로 차 없는 거리 행사(청계광장~삼일교, 양방향) …" → "[통제] 청계천로 차 없는 거리 행사"
 */
export function incidentShortTitle(title: string, maxLen: number = 24): string {
  let text = String(title ?? '').trim();
  if (!text) return '';
  // ' -일시', ' -장소', '(토) …' 같은 뒤쪽 안내 꼬리 제거
  text = text.split(/\s+-\s*|\s+-(?=[가-힣])|\s*\([^)]*\d{1,2}[:.]\d{2}/)[0].trim();
  // 괄호 안이 길면 괄호 앞까지만
  const paren = text.indexOf('(');
  if (paren > 2) text = text.slice(0, paren).trim();
  text = text.replace(/\s+/g, ' ');
  if (text.length > maxLen) return `${text.slice(0, maxLen).trim()}…`;
  return text;
}

/**
 * 기사 홈 배너 문구.
 * 예) `🚧 탄천나들목 및 봉은교 구조개선공사 외 1건` (제목에 유형이 없으면 `… (돌발)`)
 */
export function incidentBannerText(incidents: SeoulIncident[]): string {
  if (!Array.isArray(incidents) || incidents.length === 0) return '';
  const first = incidents[0];
  const short = incidentShortTitle(first.title) || '돌발';
  const typePart =
    first.typeLabel && !short.includes(first.typeLabel) ? ` (${first.typeLabel})` : '';
  const head = `🚧 ${short}${typePart}`;
  return incidents.length > 1 ? `${head} 외 ${incidents.length - 1}건` : head;
}

/** 사고·집회·통제처럼 운행에 바로 영향 주는 유형이 있으면 강조(빨강) */
export function incidentChipSeverity(incidents: SeoulIncident[]): 'alert' | 'warn' {
  const urgent = (Array.isArray(incidents) ? incidents : []).some((incident) =>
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
