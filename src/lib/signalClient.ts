import { getBisRelayUrl, isSupabaseFunctionRelay, normalizeRelayUrl } from './bisClient';

/**
 * 실시간 교통안전 신호등 잔여시간 클라이언트
 * (행정안전부 한국지역정보개발원, data.go.kr 15157604 — `B551982/rti`)
 *
 * - 공공데이터포털 키는 브라우저에 두지 않는다. Cloudflare Worker 중계 서버(`workers/bis-relay`)의
 *   `/api/signals` 를 거쳐 정제된 잔여시간만 받는다.
 * - 중계 서버 주소는 기존 BIS 클라이언트와 같은 값을 재사용한다:
 *   빌드 환경변수 `VITE_BIS_RELAY_URL` 우선 → 없으면 `localStorage['manibus.bisRelayUrl']`.
 * - GPS 내비가 실행 중일 때만 3초 주기로 조회하고, 탭이 숨겨지면(document.hidden) 요청을 쉰다.
 * - 주소가 없거나 오류·타임아웃·미지원 교차로(데이터 없음)면 조용히 `null` 을 돌려주어
 *   화면 배지가 나타나지 않는다.
 * - 참고용 표시이며 음성 안내에는 쓰지 않는다.
 */

/** 실시간 신호등 폴링 주기 (내비 실행 중 · 탭이 보일 때만) */
export const SIGNAL_POLL_INTERVAL_MS = 3000;
/** 중계 서버 요청 타임아웃 */
export const SIGNAL_TIMEOUT_MS = 5000;
/** 응답에 반드시 함께 실어 보내는 안내 문구 */
export const SIGNAL_DISCLAIMER = '참고용 — 실제 신호등을 반드시 확인하세요';
/** 남은 초 최대 유효값 — 255000 같은 무신호 센티널을 걸러낸다 */
export const SIGNAL_MAX_REMAINING_SEC = 250;

export type SignalColor = 'green' | 'yellow' | 'red' | 'unknown';
export type SignalKind = 'straight' | 'left' | 'bus';

export interface SignalEntry {
  state: SignalColor;
  remainingSec: number | null;
}

export interface SignalSnapshot {
  intersection: {
    crsrdId: string;
    name: string;
    lat: number | null;
    lon: number | null;
    distanceM: number | null;
  };
  direction: { code: string; label: string };
  signals: Partial<Record<SignalKind, SignalEntry>>;
  fetchedAt: string;
  disclaimer: string;
}

export interface SignalPosition {
  lat: number;
  lng: number;
  heading?: number | null;
}

const SIGNAL_KINDS: SignalKind[] = ['straight', 'left', 'bus'];
const SIGNAL_COLORS: SignalColor[] = ['green', 'yellow', 'red', 'unknown'];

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

function signalColor(value: unknown): SignalColor {
  const v = String(value ?? '').trim().toLowerCase();
  return (SIGNAL_COLORS as string[]).includes(v) ? (v as SignalColor) : 'unknown';
}

/**
 * 중계 서버 `/api/signals` JSON 을 검증·정규화한다.
 * `ok === true` 가 아니거나 교차로·방향이 없거나, 보여 줄 신호가 하나도 없으면 null(배지 숨김).
 */
export function parseSignalResponse(json: unknown): SignalSnapshot | null {
  if (!isRecord(json) || json.ok !== true) return null;
  const inter = isRecord(json.intersection) ? json.intersection : null;
  const dir = isRecord(json.direction) ? json.direction : null;
  const rawSignals = isRecord(json.signals) ? json.signals : null;
  if (!inter || !dir || !rawSignals) return null;

  const crsrdId = String(inter.crsrdId ?? '').trim();
  if (!crsrdId) return null;

  const signals: Partial<Record<SignalKind, SignalEntry>> = {};
  for (const kind of SIGNAL_KINDS) {
    const raw = rawSignals[kind];
    if (!isRecord(raw)) continue;
    const state = signalColor(raw.state);
    const secRaw = finiteNumber(raw.remainingSec);
    const remainingSec = secRaw !== null && secRaw >= 0 && secRaw <= SIGNAL_MAX_REMAINING_SEC ? Math.round(secRaw) : null;
    if (state === 'unknown' && remainingSec === null) continue;
    signals[kind] = { state, remainingSec };
  }
  if (!signals.straight && !signals.left && !signals.bus) return null;

  const rawLat = finiteNumber(inter.lat);
  const rawLon = finiteNumber(inter.lon);
  const rawDistance = finiteNumber(inter.distanceM);

  return {
    intersection: {
      crsrdId,
      name: String(inter.name ?? '').trim(),
      lat: rawLat !== null && rawLat !== 0 ? rawLat : null,
      lon: rawLon !== null && rawLon !== 0 ? rawLon : null,
      distanceM: rawDistance !== null && rawDistance >= 0 ? Math.round(rawDistance) : null,
    },
    direction: {
      code: String(dir.code ?? '').trim(),
      label: String(dir.label ?? '').trim(),
    },
    signals,
    fetchedAt: typeof json.fetchedAt === 'string' && json.fetchedAt ? json.fetchedAt : new Date().toISOString(),
    disclaimer:
      typeof json.disclaimer === 'string' && json.disclaimer.trim() ? json.disclaimer.trim() : SIGNAL_DISCLAIMER,
  };
}

export interface SignalFetchOptions {
  /** 테스트·설정용 중계 서버 주소 재정의 (없으면 getBisRelayUrl()) */
  relayUrl?: string;
  /** 테스트용 fetch 주입 */
  fetchImpl?: typeof fetch;
  /** 테스트용 타임아웃 재정의 (기본 5초) */
  timeoutMs?: number;
}

/** 중계 서버 `/api/signals` 요청 주소를 만든다 (lat·lon·heading — 유효한 값만 붙임) */
export function buildSignalUrl(relayUrl: string, lat: number, lon: number, heading?: number | null): string | null {
  const relay = normalizeRelayUrl(relayUrl);
  if (!relay) return null;
  // Supabase Edge Function(버스 위치 전용)에는 신호등 API(/api/signals)가 없다 → 조용히 숨김
  if (isSupabaseFunctionRelay(relay)) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const parts = [`lat=${encodeURIComponent(lat.toFixed(6))}`, `lon=${encodeURIComponent(lon.toFixed(6))}`];
  if (typeof heading === 'number' && Number.isFinite(heading)) {
    const normalized = ((heading % 360) + 360) % 360;
    parts.push(`heading=${encodeURIComponent(normalized.toFixed(1))}`);
  }
  return `${relay}/api/signals?${parts.join('&')}`;
}

/**
 * 중계 서버에서 현재 위치·진행 방향 기준 실시간 신호등 잔여시간을 가져온다.
 * - 중계 서버 주소 없음 · 응답 오류 · 5초 타임아웃 · 파싱 실패 → 예외 없이 `null`.
 */
export async function fetchTrafficSignal(
  lat: number,
  lon: number,
  heading?: number | null,
  options: SignalFetchOptions = {},
): Promise<SignalSnapshot | null> {
  const relay = normalizeRelayUrl(options.relayUrl ?? getBisRelayUrl());
  const url = buildSignalUrl(relay, lat, lon, heading);
  if (!url) return null;

  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return null;

  const timeoutMs = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : SIGNAL_TIMEOUT_MS;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res || !res.ok) return null;
    const json: unknown = await res.json();
    return parseSignalResponse(json);
  } catch {
    // 타임아웃·네트워크 오류·JSON 파싱 오류 → 조용히 숨김
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ─────────────────────────────────────────────────────────────
 * 폴링 컨트롤러 — 내비 실행 중 3초 주기 · 탭 숨김 시 정지
 * ───────────────────────────────────────────────────────────── */

export interface SignalPollerOptions {
  /** 현재 위치·진행 방향 (내비 중이 아니면 null) */
  getPosition: () => SignalPosition | null;
  /** 조회 결과 전달 — null 이면 배지 숨김 */
  onChange: (snapshot: SignalSnapshot | null) => void;
  relayUrl?: string;
  fetchImpl?: typeof fetch;
  /** 테스트용: 탭 숨김 판정 재정의 (기본 document.hidden) */
  isHidden?: () => boolean;
  intervalMs?: number;
  timeoutMs?: number;
  /** false 면 자동 시작하지 않는다 (테스트에서 pollOnce 직접 호출) */
  autoStart?: boolean;
}

export interface SignalPoller {
  stop: () => void;
  pollOnce: () => Promise<SignalSnapshot | null>;
  isRunning: () => boolean;
}

/**
 * 실시간 신호등 폴러.
 * - 요청이 끝난 뒤에만 다음 타이머를 걸어 요청이 겹치지 않는다.
 * - document.hidden 이면 요청을 쉬고(마지막 배지는 유지), 다시 보이면 즉시 한 번 조회한다.
 */
export function createSignalPoller(options: SignalPollerOptions): SignalPoller {
  const intervalMs = options.intervalMs && options.intervalMs > 0 ? options.intervalMs : SIGNAL_POLL_INTERVAL_MS;
  const isHidden = options.isHidden ?? (() => typeof document !== 'undefined' && document.hidden);
  const doc = typeof document !== 'undefined' ? document : null;

  let stopped = false;
  let started = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const pollOnce = async (): Promise<SignalSnapshot | null> => {
    if (isHidden()) return null;
    const pos = options.getPosition();
    if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) {
      if (!stopped) options.onChange(null);
      return null;
    }
    const snap = await fetchTrafficSignal(pos.lat, pos.lng, pos.heading ?? null, {
      relayUrl: options.relayUrl,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
    });
    if (stopped) return snap;
    options.onChange(snap);
    return snap;
  };

  const schedule = () => {
    clearTimer();
    if (stopped) return;
    timer = setTimeout(() => {
      void tick();
    }, intervalMs);
  };

  const tick = async () => {
    if (stopped) return;
    if (isHidden()) {
      schedule();
      return;
    }
    await pollOnce();
    if (stopped) return;
    schedule();
  };

  const onVisibility = () => {
    if (stopped || isHidden()) return;
    clearTimer();
    void tick();
  };

  if (options.autoStart !== false) {
    started = true;
    doc?.addEventListener('visibilitychange', onVisibility);
    void tick();
  }

  return {
    pollOnce,
    stop: () => {
      stopped = true;
      started = false;
      clearTimer();
      doc?.removeEventListener('visibilitychange', onVisibility);
    },
    isRunning: () => started && !stopped,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 화면 배지 문구
 * ───────────────────────────────────────────────────────────── */

const STATE_DOT: Record<SignalColor, string> = {
  green: '🟢',
  yellow: '🟡',
  red: '🔴',
  unknown: '⚪',
};
const KIND_LABEL: Record<SignalKind, string> = {
  straight: '직진',
  left: '좌회전',
  bus: '버스',
};

export interface SignalBadgePart {
  kind: SignalKind;
  state: SignalColor;
  text: string;
}

/**
 * 내비 카드 배지에 넣을 짧은 조각들.
 * 예) `🟢 직진 18초` · `🔴 좌회전 24초` · `🚌 버스 12초`
 */
export function signalBadgeParts(snapshot: SignalSnapshot): SignalBadgePart[] {
  const parts: SignalBadgePart[] = [];
  for (const kind of SIGNAL_KINDS) {
    const entry = snapshot.signals[kind];
    if (!entry) continue;
    const secText = entry.remainingSec !== null ? ` ${entry.remainingSec}초` : '';
    const text =
      kind === 'bus' ? `🚌 버스${secText}` : `${STATE_DOT[entry.state]} ${KIND_LABEL[kind]}${secText}`;
    parts.push({ kind, state: entry.state, text });
  }
  return parts;
}

/** 배지 title — 교차로명 · 진입 방향 · 참고용 안내 */
export function signalBadgeTitle(snapshot: SignalSnapshot): string {
  const where = [snapshot.intersection.name || '교차로', snapshot.direction.label].filter(Boolean).join(' · ');
  return `${where} · ${snapshot.disclaimer || SIGNAL_DISCLAIMER}`;
}
