import { distanceToPolylineMeters, incidentShortTitle, type LatLngTuple } from './seoulIncidentsClient';

/**
 * 한국도로공사 고속도로 돌발정보 클라이언트 (경인선 1200 · 수도권제1순환선 1000).
 *
 * - 공공데이터 키는 브라우저에 두지 않는다. Cloudflare Worker `manibus-ex-relay`
 *   (https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents)가 정제한 목록만 받는다(60초 캐시).
 * - 실시간 문자정보(`ex_sms`, geo:true)는 서울 돌발과 똑같이 **우리 노선의 상·하행 경로 폴리라인**
 *   에서 `EX_INCIDENTS_ROUTE_RADIUS_M`(300m) 안에 있는 것만 남긴다.
 *   (예: 9500번은 수도권제1순환선 노오지분기점 ~ 고촌IC 구간만 지나므로 그 근처 돌발만 걸린다)
 * - 공사·차단 계획(`ex_construction`, geo:false)은 좌표가 없어 **노선이 실제로 달리는 고속도로 구간의
 *   IC·JCT 이름**(`EX_CONSTRUCTION_ROAD_RULES`)으로 걸러 과도한 오탐을 막는다.
 *   - 1000·1400·1500번: 경인선 부평IC ~ 부천IC ~ 신월IC
 *   - 9500번: 수도권제1순환선 노오지분기점 ~ 고촌IC (경인선은 부평IC만 스칠 뿐 타지 않는다)
 * - 실패(오류·타임아웃·형식 불일치)는 null 로 조용히 무시한다. 0건이면 화면은 아무것도 그리지 않는다.
 */

/** 고속도로 돌발 중계 Worker 주소 (빌드 환경변수 VITE_EX_RELAY_URL 로 덮어쓸 수 있음) */
export const EX_INCIDENTS_DEFAULT_URL =
  'https://manibus-ex-relay.songjunsuk.workers.dev/ex-incidents';
export const EX_INCIDENTS_URL_KEY = 'manibus.exIncidentsUrl';
/** 자동 갱신 주기 (탭이 보일 때만) — 서버 캐시 60초와 맞춘 2분 */
export const EX_INCIDENTS_POLL_INTERVAL_MS = 120000;
/** 요청 타임아웃 */
export const EX_INCIDENTS_TIMEOUT_MS = 8000;
/** 노선 경로 폴리라인에서 이 거리(m) 안의 실시간 돌발만 표시 — 서울 돌발과 동일 기준 */
export const EX_INCIDENTS_ROUTE_RADIUS_M = 300;

export type ExIncidentSource = 'ex_sms' | 'ex_construction';

export interface ExIncident {
  id: string;
  source: ExIncidentSource;
  routeCd: string;
  roadName: string;
  typeCode: string;
  typeLabel: string;
  title: string;
  location: string;
  direction: string;
  accDate: string;
  accHour: string;
  geo: boolean;
  lat: number | null;
  lon: number | null;
  lanes: string[];
  shoulder: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface ExIncidentsSnapshot {
  updatedAt: string;
  totalCount: number;
  items: ExIncident[];
}

export interface ExIncidentHit {
  incident: ExIncident;
  /** 노선 경로까지의 최단 거리(m) */
  distanceM: number;
}

/** 노선이 실제로 지나는 고속도로와 그 구간의 IC·JCT 이름 */
export interface ExConstructionRoadRule {
  /** 1200 = 경인선, 1000 = 수도권제1순환선 */
  routeCd: string;
  /** 공사 위치(location) 문구에 이 이름이 하나라도 있으면 그 구간을 지나는 것으로 본다 */
  landmarks: string[];
}

/** 노선번호(숫자만) → 공사 매칭 규칙 */
export const EX_CONSTRUCTION_ROAD_RULES: Record<string, ExConstructionRoadRule[]> = {
  '1000': [{ routeCd: '1200', landmarks: ['부평IC', '부천IC', '신월IC'] }],
  '1400': [{ routeCd: '1200', landmarks: ['부평IC', '부천IC', '신월IC'] }],
  '1500': [{ routeCd: '1200', landmarks: ['부평IC', '부천IC', '신월IC'] }],
  '9500': [{ routeCd: '1000', landmarks: ['노오지', '고촌'] }],
};

/* ─────────────────────────────────────────────────────────────
 * 주소 설정
 * ───────────────────────────────────────────────────────────── */

function envExIncidentsUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { VITE_EX_RELAY_URL?: string } }).env;
    return String(env?.VITE_EX_RELAY_URL ?? '').trim();
  } catch {
    return '';
  }
}

/** http/https 주소만 허용하고 끝의 `/` 를 정리한다. 빈 값·잘못된 값은 '' */
export function normalizeExIncidentsUrl(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return '';
  return value;
}

/** 빌드 환경변수(VITE_EX_RELAY_URL) 우선, 없으면 localStorage, 그것도 없으면 기본 Worker 주소 */
export function getExIncidentsUrl(): string {
  const fromEnv = normalizeExIncidentsUrl(envExIncidentsUrl());
  if (fromEnv) return fromEnv;
  try {
    const stored = normalizeExIncidentsUrl(localStorage.getItem(EX_INCIDENTS_URL_KEY));
    if (stored) return stored;
  } catch {
    // 저장소를 쓸 수 없으면 무시
  }
  return EX_INCIDENTS_DEFAULT_URL;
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

function toStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => toStr(v).trim()).filter(Boolean);
}

function parseExIncident(raw: unknown): ExIncident | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = toStr(rec.id).trim();
  const typeLabel = toStr(rec.typeLabel).trim();
  const title = toStr(rec.title).trim();
  if (!id || (!title && !typeLabel)) return null;
  const source: ExIncidentSource = rec.source === 'ex_construction' ? 'ex_construction' : 'ex_sms';
  const lat = toCoord(rec.lat);
  const lon = toCoord(rec.lon);
  const geo = rec.geo === true && lat !== null && lon !== null;
  return {
    id,
    source,
    routeCd: toStr(rec.routeCd).trim(),
    roadName: toStr(rec.roadName).trim(),
    typeCode: toStr(rec.typeCode).trim(),
    typeLabel: typeLabel || (source === 'ex_construction' ? '공사' : '돌발'),
    title,
    location: toStr(rec.location).trim(),
    direction: toStr(rec.direction).trim(),
    accDate: toStr(rec.accDate).trim(),
    accHour: toStr(rec.accHour).trim(),
    geo,
    lat: geo ? lat : null,
    lon: geo ? lon : null,
    lanes: toStringList(rec.lanes),
    shoulder: rec.shoulder === true,
    startsAt: toStr(rec.startsAt).trim() || null,
    endsAt: toStr(rec.endsAt).trim() || null,
  };
}

/** Worker 응답 JSON 검증 · 정규화. ok:true 가 아니면 null */
export function parseExIncidentsResponse(body: unknown): ExIncidentsSnapshot | null {
  const rec = asRecord(body);
  if (!rec || rec.ok !== true) return null;
  if (!Array.isArray(rec.items)) return null;
  const items: ExIncident[] = [];
  for (const raw of rec.items) {
    const item = parseExIncident(raw);
    if (item) items.push(item);
  }
  return {
    updatedAt: toStr(rec.fetchedAt).trim() || new Date().toISOString(),
    totalCount: items.length,
    items,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 조회
 * ───────────────────────────────────────────────────────────── */

export async function fetchExIncidents(opts: {
  url?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<ExIncidentsSnapshot | null> {
  const base = normalizeExIncidentsUrl(opts.url) || getExIncidentsUrl();
  if (!base) return null;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? EX_INCIDENTS_TIMEOUT_MS;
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
    return parseExIncidentsResponse(body);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────────────────────────────────────────
 * 노선별 필터 (순수 함수)
 * ───────────────────────────────────────────────────────────── */

/** 화면에 표시할 활성 돌발 — 받은 목록 중 id 가 있는 항목만 돌려준다. */
export function activeExIncidents(items: ExIncident[] | null | undefined): ExIncident[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item): item is ExIncident => Boolean(item && item.id));
}

/** 노선 표기에서 숫자만 뽑는다: '9500번' → '9500' */
export function normalizeRouteNo(route: string | null | undefined): string {
  return String(route ?? '').replace(/[^0-9]/g, '');
}

/**
 * 실시간 문자정보(ex_sms · geo:true) 중 노선 경로 폴리라인 반경 radiusM(기본 300m) 이내인 것만
 * 골라 가까운 순으로 돌려준다. 공사·차단 계획(ex_construction)·좌표 없는 항목은 제외한다.
 */
export function filterExSmsNearRoutes(
  items: ExIncident[],
  polylines: LatLngTuple[][],
  radiusM: number = EX_INCIDENTS_ROUTE_RADIUS_M,
): ExIncidentHit[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (!Array.isArray(polylines) || polylines.length === 0) return [];
  const lines = polylines.filter((line) => Array.isArray(line) && line.length > 0);
  if (lines.length === 0) return [];
  const best = new Map<string, ExIncidentHit>();
  for (const incident of items) {
    if (!incident || !incident.id) continue;
    if (incident.source !== 'ex_sms' || !incident.geo) continue;
    if (incident.lat === null || incident.lon === null) continue;
    if (!Number.isFinite(incident.lat) || !Number.isFinite(incident.lon)) continue;
    for (const line of lines) {
      const distanceM = distanceToPolylineMeters(incident.lat, incident.lon, line);
      if (distanceM > radiusM) continue;
      const prev = best.get(incident.id);
      if (!prev || distanceM < prev.distanceM) best.set(incident.id, { incident, distanceM });
    }
  }
  return Array.from(best.values()).sort(
    (a, b) => a.distanceM - b.distanceM || a.incident.id.localeCompare(b.incident.id),
  );
}

/**
 * 공사·차단 계획(ex_construction) 중 이 노선이 실제로 달리는 고속도로 구간(IC·JCT)에 걸리는 것만
 * 돌려준다. 규칙이 없는 노선은 빈 배열.
 */
export function filterExConstructionForRoute(
  items: ExIncident[],
  route: string | null | undefined,
): ExIncident[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const rules = EX_CONSTRUCTION_ROAD_RULES[normalizeRouteNo(route)];
  if (!rules || rules.length === 0) return [];
  const out: ExIncident[] = [];
  for (const incident of items) {
    if (!incident || !incident.id) continue;
    if (incident.source !== 'ex_construction') continue;
    const haystack = `${incident.location} ${incident.title}`;
    const matched = rules.some(
      (rule) =>
        rule.routeCd === incident.routeCd &&
        rule.landmarks.some((name) => haystack.includes(name)),
    );
    if (matched) out.push(incident);
  }
  return out;
}

/**
 * 화면에 표시할 고속도로 돌발 목록 — 실시간 문자 중 노선 경로 300m 이내(가까운 순) +
 * 이 노선이 지나는 고속도로 구간의 공사·차단 계획. 같은 id 는 한 번만.
 */
export function filterExIncidentsForRoute(
  items: ExIncident[] | null | undefined,
  route: string | null | undefined,
  polylines: LatLngTuple[][],
  radiusM: number = EX_INCIDENTS_ROUTE_RADIUS_M,
): ExIncident[] {
  const list = activeExIncidents(items);
  if (list.length === 0) return [];
  const sms = filterExSmsNearRoutes(list, polylines, radiusM).map((hit) => hit.incident);
  const construction = filterExConstructionForRoute(list, route);
  const seen = new Set<string>();
  const out: ExIncident[] = [];
  for (const item of [...sms, ...construction]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/* ─────────────────────────────────────────────────────────────
 * 표시 도우미
 * ───────────────────────────────────────────────────────────── */

export function exIncidentChipText(count: number): string {
  return `🛣️ 고속도로 사고·공사 ${count}건`;
}

/** 배너·목록에 쓰는 짧은 위치: 지점명(location)이 없으면 제목 앞부분만 */
export function exIncidentPlace(incident: ExIncident): string {
  const location = incident.location.trim();
  if (location) return location;
  return incidentShortTitle(incident.title, 28) || incident.typeLabel || '돌발';
}

/**
 * 목록 한 줄 요약: `지점 · 방향 · 차로 · 갓길`
 * 예) `노오지분기점부근(77.8K) · 판교-구리방향 · 5차로`
 *     `지사경계 ~ 부평IC · 양방향 · 4차로·진입램프·진출램프·이동차단 · 갓길`
 */
export function exIncidentSummary(incident: ExIncident): string {
  const parts: string[] = [];
  const place = exIncidentPlace(incident);
  if (place) parts.push(place);
  if (incident.direction) parts.push(incident.direction);
  const lanes = (incident.lanes ?? []).filter(Boolean);
  if (lanes.length > 0) parts.push(lanes.join('·'));
  if (incident.shoulder) parts.push('갓길');
  return parts.join(' · ');
}

/**
 * 기사 홈 배너 문구.
 * 예) `🛣️ 사고 · 노오지분기점부근(77.8K) · 판교-구리방향 · 5차로 외 1건`
 */
export function exIncidentBannerText(incidents: ExIncident[]): string {
  if (!Array.isArray(incidents) || incidents.length === 0) return '';
  const first = incidents[0];
  const head = `🛣️ ${first.typeLabel || '돌발'} · ${exIncidentSummary(first)}`;
  return incidents.length > 1 ? `${head} 외 ${incidents.length - 1}건` : head;
}

/** 사고·고장·강풍처럼 운행에 바로 영향 주는 실시간 유형이 있으면 강조(빨강) */
export function exIncidentChipSeverity(incidents: ExIncident[]): 'alert' | 'warn' {
  const urgent = (Array.isArray(incidents) ? incidents : []).some(
    (incident) =>
      incident && incident.source === 'ex_sms' && ['사고', '고장', '강풍', '통제'].includes(incident.typeLabel),
  );
  return urgent ? 'alert' : 'warn';
}
