/**
 * 수소충전소 실시간 현황 클라이언트 (한국석유관리원 · 공공데이터포털 15133338 / 15161364).
 *
 * - 공공데이터포털 키는 브라우저에 두지 않는다. Supabase Edge Function
 *   `hydrogen-status`(supabase/functions/hydrogen-status/index.ts)가 정제한
 *   원창 충전소 현황만 받는다.
 * - 기사 홈 `날짜로 내 배차 조회` 옆의 작은 칩으로 표시하고, 탭하면 상세를 펼친다.
 * - 실패(오류·타임아웃·형식 불일치)는 null 로 조용히 무시한다(화면을 막지 않는다).
 */

/** 수소충전소 현황 중계 Edge Function 주소 (빌드 환경변수로 덮어쓸 수 있음) */
export const HYDROGEN_DEFAULT_URL =
  'https://hvpnpldmqngbjuhytutq.supabase.co/functions/v1/hydrogen-status';
/** 찾는 충전소 이름 검색어 — 실측 이름 "인천원창 수소충전소" */
export const HYDROGEN_STATION_QUERY = '원창';
/** 칩에 쓰는 짧은 동네 이름 */
export const HYDROGEN_STATION_LABEL = '원창동';
/** 자동 갱신 주기 (탭이 보일 때만) */
export const HYDROGEN_POLL_INTERVAL_MS = 60000;
/** 요청 타임아웃 */
export const HYDROGEN_TIMEOUT_MS = 8000;

/** 충전소 1곳 조회 설정 — 1400번은 신흥·송도 2곳, 그 외 노선은 원창동 1곳 */
export interface HydrogenTarget {
  key: 'wonchang' | 'sinheung' | 'songdo';
  /** hydrogen-status 에 넘기는 검색어 (?q=) */
  query: string;
  /** 칩에 쓰는 짧은 이름 (원창동 · 신흥 · 송도) */
  label: string;
  /** 충전소 번호 우선 매칭 (같은 이름의 기체 행과 구분) */
  stationId?: string;
}

/** 9500·1000·1500번 — 인천원창 수소충전소 */
export const HYDROGEN_TARGET_WONCHANG: HydrogenTarget = {
  key: 'wonchang',
  query: HYDROGEN_STATION_QUERY,
  label: HYDROGEN_STATION_LABEL,
};
/** 1400번 — 하이버스 인천신흥 · 하이버스 인천송도 수소충전소 (2027-01-02 실호출 확인) */
export const HYDROGEN_TARGETS_1400: readonly HydrogenTarget[] = [
  { key: 'sinheung', query: '신흥', label: '신흥', stationId: '2811020121HS2025028' },
  { key: 'songdo', query: '송도', label: '송도', stationId: '2818520121HS2025040' },
];

/** 1400번인지 (문자열 '1400' 도 허용) */
export function isHydrogen1400Route(route?: string | null): boolean {
  const clean = String(route ?? '').replace(/\s+/g, '');
  return clean === '1400번' || clean === '1400';
}

/** 노선별 충전소 목표: 1400번만 신흥·송도 2곳, 나머지는 원창동 */
export function hydrogenTargetsForRoute(route?: string | null): HydrogenTarget[] {
  return isHydrogen1400Route(route) ? [...HYDROGEN_TARGETS_1400] : [HYDROGEN_TARGET_WONCHANG];
}

export interface HydrogenStation {
  id: string;
  name: string;
  operStatus: string;
  operCode: string;
  posStatus: string;
  congestion: string;
  congestionCode: string;
  ttPressure: number | null;
  waitTotal: number | null;
  waitAll: number | null;
  waitBus: number | null;
  waitCar: number | null;
  collectedAt: string;
  statusUpdatedAt: string;
}

export interface HydrogenSnapshot {
  updatedAt: string;
  query: string;
  /** 15133338(운영·혼잡·TT 압력) 성공 여부 */
  currentSourceOk: boolean;
  currentError?: string;
  waitSourceOk: boolean;
  waitError?: string;
  stations: HydrogenStation[];
}

/* ─────────────────────────────────────────────────────────────
 * 주소 설정
 * ───────────────────────────────────────────────────────────── */

function envHydrogenUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { VITE_HYDROGEN_URL?: string } }).env;
    return String(env?.VITE_HYDROGEN_URL ?? '').trim();
  } catch {
    return '';
  }
}

export function normalizeHydrogenUrl(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return '';
  return value;
}

export function getHydrogenUrl(): string {
  return normalizeHydrogenUrl(envHydrogenUrl()) || HYDROGEN_DEFAULT_URL;
}

/** 요청 주소: {base}?q=원창 */
export function buildHydrogenUrl(base: string, query: string = HYDROGEN_STATION_QUERY): string {
  const clean = normalizeHydrogenUrl(base);
  if (!clean) return '';
  return `${clean}?q=${encodeURIComponent(query)}`;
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

function toNum(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseStation(raw: unknown): HydrogenStation | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = toStr(rec.id).trim();
  const name = toStr(rec.name).trim();
  if (!id && !name) return null;
  return {
    id: id || name,
    name: name || id,
    operStatus: toStr(rec.operStatus).trim(),
    operCode: toStr(rec.operCode).trim(),
    posStatus: toStr(rec.posStatus).trim(),
    congestion: toStr(rec.congestion).trim(),
    congestionCode: toStr(rec.congestionCode).trim(),
    ttPressure: toNum(rec.ttPressure),
    waitTotal: toNum(rec.waitTotal),
    waitAll: toNum(rec.waitAll),
    waitBus: toNum(rec.waitBus),
    waitCar: toNum(rec.waitCar),
    collectedAt: toStr(rec.collectedAt).trim(),
    statusUpdatedAt: toStr(rec.statusUpdatedAt).trim(),
  };
}

/**
 * Edge Function 응답 검증.
 * - 완전 성공(ok:true) 또는 부분 성공(ok:false + partial:true, 대기차량만 제공) 모두 받는다.
 * - source 가 kpetro_hydrogen 이고 stations 배열이 있어야 한다.
 */
export function parseHydrogenResponse(body: unknown): HydrogenSnapshot | null {
  const rec = asRecord(body);
  if (!rec) return null;
  if (rec.source !== 'kpetro_hydrogen') return null;
  if (!Array.isArray(rec.stations)) return null;
  if (rec.ok !== true && rec.partial !== true) return null;
  const stations: HydrogenStation[] = [];
  for (const raw of rec.stations) {
    const st = parseStation(raw);
    if (st) stations.push(st);
  }
  return {
    updatedAt: toStr(rec.updatedAt).trim() || new Date().toISOString(),
    query: toStr(rec.query).trim(),
    currentSourceOk: rec.currentSourceOk === true,
    currentError: toStr(rec.currentError).trim() || undefined,
    waitSourceOk: rec.waitSourceOk === true,
    waitError: toStr(rec.waitError).trim() || undefined,
    stations,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 조회
 * ───────────────────────────────────────────────────────────── */

export async function fetchHydrogenStatus(opts: {
  url?: string;
  query?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<HydrogenSnapshot | null> {
  const query = opts.query ?? HYDROGEN_STATION_QUERY;
  const requestUrl = buildHydrogenUrl(opts.url ?? getHydrogenUrl(), query);
  if (!requestUrl) return null;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? HYDROGEN_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = await res.json();
    return parseHydrogenResponse(body);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────────────────────────────────────────
 * 표시 도우미
 * ───────────────────────────────────────────────────────────── */

/** 검색 결과에서 원창 충전소를 고른다 (이름에 원창 포함 우선) */
export function pickHydrogenStation(snapshot: HydrogenSnapshot | null): HydrogenStation | null {
  if (!snapshot || snapshot.stations.length === 0) return null;
  return snapshot.stations.find((s) => s.name.includes(HYDROGEN_STATION_QUERY)) ?? snapshot.stations[0];
}

/**
 * 충전소 목표별로 응답에서 그 충전소를 고른다.
 * - stationId 가 있으면 우선 매칭 (송도는 `(기체)` 행과 본 행이 함께 내려오므로 본 행 2818520121HS2025040 우선).
 * - 없으면 이름에 검색어 포함 + '기체' 제외 → 그래도 없으면 이름 포함 → 첫 항목.
 */
export function pickHydrogenStationForTarget(
  snapshot: HydrogenSnapshot | null,
  target: HydrogenTarget,
): HydrogenStation | null {
  if (!snapshot || snapshot.stations.length === 0) return null;
  const stations = snapshot.stations;
  if (target.stationId) {
    const byId = stations.find((s) => s.id === target.stationId);
    if (byId) return byId;
  }
  const byName = stations.find(
    (s) => s.name.includes(target.query) && !s.name.includes('기체'),
  );
  if (byName) return byName;
  return stations.find((s) => s.name.includes(target.query)) ?? stations[0];
}

function waitCountText(n: number | null): string {
  return n === null ? '-' : String(n);
}

/**
 * 칩 한 줄 문구.
 * - 운영 정보가 있으면: `⛽ 원창동 · 운영중 · 여유 · 버스 0대`
 * - 운영 정보가 아직 없으면(실시간정보 API 키 등록 대기 등): `⛽ 원창동 · 버스 7대 대기` (+ 승용 대기)
 */
export function hydrogenChipText(
  station: HydrogenStation | null,
  label: string = HYDROGEN_STATION_LABEL,
): string {
  if (!station) return '';
  const parts: string[] = [`⛽ ${label}`];
  if (station.operStatus) {
    parts.push(station.operStatus);
    if (station.congestion && station.congestion !== '-') parts.push(station.congestion);
    parts.push(`버스 ${waitCountText(station.waitBus)}대`);
  } else {
    parts.push(`버스 ${waitCountText(station.waitBus)}대 대기`);
    if (station.waitCar !== null && station.waitCar > 0) parts.push(`승용 ${station.waitCar}대`);
  }
  return parts.join(' · ');
}

/** 칩 색상: ok(여유) · warn(보통·1대 이상) · alert(마감·교체·혼잡·3대 이상) */
export function hydrogenChipSeverity(station: HydrogenStation | null): 'ok' | 'warn' | 'alert' {
  if (!station) return 'ok';
  const shut =
    station.operStatus === '영업마감' ||
    /교체|점검|중지|고장|마감/.test(station.posStatus) ||
    station.congestion === '혼잡';
  if (shut || (station.waitBus ?? 0) >= 3 || (station.waitAll ?? 0) >= 5) return 'alert';
  if (station.congestion === '보통' || (station.waitBus ?? 0) >= 1) return 'warn';
  return 'ok';
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** ISO 시각 → KST `HH:MM` (다른 날이면 `M/D HH:MM`). 파싱 불가면 '' */
export function formatHydrogenTime(iso: string, now: Date = new Date()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const kst = new Date(t + 9 * 3600 * 1000);
  const nowKst = new Date(now.getTime() + 9 * 3600 * 1000);
  const hhmm = `${pad2(kst.getUTCHours())}:${pad2(kst.getUTCMinutes())}`;
  const sameDay =
    kst.getUTCFullYear() === nowKst.getUTCFullYear() &&
    kst.getUTCMonth() === nowKst.getUTCMonth() &&
    kst.getUTCDate() === nowKst.getUTCDate();
  return sameDay ? hhmm : `${kst.getUTCMonth() + 1}/${kst.getUTCDate()} ${hhmm}`;
}

/** 상세 패널에 표시할 갱신 시각 — 실시간정보 갱신 시각 우선, 없으면 대기차량 수집 시각 */
export function hydrogenUpdatedLabel(station: HydrogenStation, now: Date = new Date()): string {
  const primary = formatHydrogenTime(station.statusUpdatedAt, now);
  if (primary) return `${primary} 갱신`;
  const collected = formatHydrogenTime(station.collectedAt, now);
  return collected ? `${collected} 수집` : '';
}

/** TT 압력 표시 — 값이 없으면 '정보 없음' */
export function hydrogenPressureText(station: HydrogenStation): string {
  if (station.ttPressure === null) return '정보 없음';
  return String(station.ttPressure);
}
