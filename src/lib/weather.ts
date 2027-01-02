/**
 * 실시간 날씨 배지 클라이언트 (Open-Meteo · API 키 없음 · CORS 공개).
 *
 * - 기사 홈 배차 메인 화면 상단에 작은 한 줄 칩으로 표시한다.
 * - 위치: `📍 내 위치 우선, 없으면 인천 서구 기준`
 *   · 이미 거부('denied')면 팝업 없이 바로 인천 서구로 폴백한다.
 *   · 'granted'면 바로 GPS 좌표(라벨 '현위치'), 'prompt'/미지원/실패(3초 타임아웃)면 조용히 인천 서구.
 * - 10분 메모리 + sessionStorage 캐시(좌표/라벨 기준)로 불필요한 재호출을 막는다.
 * - 네트워크·형식 오류는 null 로 조용히 숨긴다(화면을 막지 않는다).
 */

export const WEATHER_API_BASE = 'https://api.open-meteo.com/v1/forecast';
/** 위치 권한을 못 받았을 때 기본 좌표 — 인천 서구 */
export const WEATHER_DEFAULT_LOCATION: WeatherLocation = {
  lat: 37.5616,
  lon: 126.6761,
  label: '인천 서구',
};
/** GPS 좌표를 받았을 때 칩에 쓰는 라벨 */
export const WEATHER_GPS_LABEL = '현위치';
/** 캐시 유효 시간 10분 */
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
/** 화면 갱신 주기 10분 (탭이 보일 때만) */
export const WEATHER_REFRESH_INTERVAL_MS = 10 * 60 * 1000;
/** 위치 조회 타임아웃 3초 */
export const WEATHER_GEO_TIMEOUT_MS = 3000;
/** 위치 조회 시 재사용 허용 나이 10분 */
export const WEATHER_GEO_MAX_AGE_MS = 10 * 60 * 1000;
/** Open-Meteo 요청 타임아웃 */
export const WEATHER_FETCH_TIMEOUT_MS = 6000;
/** sessionStorage 캐시 키 */
export const WEATHER_STORAGE_KEY = 'manibus.weather.v1';
/** 강수확률 표시 임계값 (%) */
export const WEATHER_PRECIP_PROB_THRESHOLD = 20;

export interface WeatherLocation {
  lat: number;
  lon: number;
  /** '인천 서구' · '현위치' */
  label: string;
}

export interface WeatherSnapshot {
  /** 섭씨 기온 (원값, 표시할 때 반올림) */
  tempC: number;
  /** 현재 강수량 mm */
  precipMm: number;
  /** WMO weather code */
  code: number;
  /** 1시간 내 강수확률 % (없으면 null) */
  precipProb: number | null;
  /** 위치 라벨 ('인천 서구' · '현위치') */
  label: string;
  lat: number;
  lon: number;
  fetchedAt: number;
}

export interface WeatherCodeInfo {
  icon: string;
  label: string;
  /** 비·눈·천둥번개 등 강수 코드 여부 */
  precip: boolean;
}

const CODE_ICON: Record<string, WeatherCodeInfo> = {
  clear: { icon: '☀️', label: '맑음', precip: false },
  mostlyClear: { icon: '🌤️', label: '구름 조금', precip: false },
  partlyCloudy: { icon: '⛅', label: '구름 많음', precip: false },
  overcast: { icon: '☁️', label: '흐림', precip: false },
  fog: { icon: '🌫️', label: '안개', precip: false },
  rain: { icon: '🌧️', label: '비', precip: true },
  snow: { icon: '🌨️', label: '눈', precip: true },
  thunder: { icon: '⛈️', label: '천둥번개', precip: true },
  unknown: { icon: '🌡️', label: '날씨', precip: false },
};

/** WMO weather code → 아이콘 + 짧은 한국어 상태 */
export function weatherCodeInfo(code: number): WeatherCodeInfo {
  if (!Number.isFinite(code)) return CODE_ICON.unknown;
  if (code === 0) return CODE_ICON.clear;
  if (code === 1) return CODE_ICON.mostlyClear;
  if (code === 2) return CODE_ICON.partlyCloudy;
  if (code === 3) return CODE_ICON.overcast;
  if (code === 45 || code === 48) return CODE_ICON.fog;
  if (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82)
  ) {
    return CODE_ICON.rain;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return CODE_ICON.snow;
  }
  if (code >= 95 && code <= 99) return CODE_ICON.thunder;
  return CODE_ICON.unknown;
}

/** 비·눈·천둥번개(강수) 코드인지 */
export function isPrecipWeatherCode(code: number): boolean {
  return weatherCodeInfo(code).precip;
}

/** 캐시 키 — 라벨 + 좌표(소수 3자리 ≈ 100m) 기준 */
export function weatherCacheKey(loc: WeatherLocation): string {
  const lat = Number.isFinite(loc.lat) ? loc.lat.toFixed(3) : '0.000';
  const lon = Number.isFinite(loc.lon) ? loc.lon.toFixed(3) : '0.000';
  return `${loc.label}@${lat},${lon}`;
}

/** Open-Meteo 현재 날씨 요청 URL */
export function buildWeatherUrl(lat: number, lon: number): string {
  const la = Number.isFinite(lat) ? lat.toFixed(4) : '0.0000';
  const lo = Number.isFinite(lon) ? lon.toFixed(4) : '0.0000';
  return (
    `${WEATHER_API_BASE}?latitude=${la}&longitude=${lo}` +
    '&current=temperature_2m,precipitation,weather_code' +
    '&hourly=precipitation_probability&forecast_hours=1&timezone=Asia%2FSeoul'
  );
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export interface ParsedWeather {
  tempC: number;
  precipMm: number;
  code: number;
  precipProb: number | null;
}

/** Open-Meteo 응답 JSON → 현재 날씨 값. 형식이 어긋나면 null */
export function parseWeatherResponse(json: unknown): ParsedWeather | null {
  if (!json || typeof json !== 'object') return null;
  const root = json as Record<string, unknown>;
  const current = root.current;
  if (!current || typeof current !== 'object') return null;
  const cur = current as Record<string, unknown>;
  const tempC = toFiniteNumber(cur.temperature_2m);
  const code = toFiniteNumber(cur.weather_code);
  if (tempC === null || code === null) return null;
  const precipMm = toFiniteNumber(cur.precipitation) ?? 0;
  let precipProb: number | null = null;
  const hourly = root.hourly;
  if (hourly && typeof hourly === 'object') {
    const prob = (hourly as Record<string, unknown>).precipitation_probability;
    if (Array.isArray(prob) && prob.length > 0) {
      const first = toFiniteNumber(prob[0]);
      if (first !== null) precipProb = Math.max(0, Math.min(100, Math.round(first)));
    }
  }
  return { tempC, precipMm, code, precipProb };
}

/** 기온 표시: 반올림해서 `-2°C` 형식으로 */
export function formatTemperature(tempC: number): string {
  const rounded = Math.round(Number.isFinite(tempC) ? tempC : 0);
  return `${rounded === 0 ? 0 : rounded}°C`;
}

/** 한 줄 배지 문구 — 예: `☀️ -2°C · 맑음 · 인천 서구` (+ 강수 시 `· 강수 45%`) */
export function formatWeatherBadge(snapshot: WeatherSnapshot): string {
  const info = weatherCodeInfo(snapshot.code);
  const parts = [`${info.icon} ${formatTemperature(snapshot.tempC)}`, info.label, snapshot.label];
  if (snapshot.precipProb !== null && (snapshot.precipProb >= WEATHER_PRECIP_PROB_THRESHOLD || info.precip)) {
    parts.push(`강수 ${Math.round(snapshot.precipProb)}%`);
  } else if (info.precip) {
    parts.push('강수');
  }
  return parts.join(' · ');
}

/* ─────────────────────────────────────────────────────────────
 * 캐시 (메모리 + sessionStorage)
 * ───────────────────────────────────────────────────────────── */

interface StoredWeather {
  at: number;
  snapshot: WeatherSnapshot;
}

let memoryCache: { key: string; at: number; snapshot: WeatherSnapshot } | null = null;
let resolvedLocation: WeatherLocation | null = null;

function getSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function readStorage(): Record<string, StoredWeather> {
  const store = getSessionStorage();
  if (!store) return {};
  try {
    const raw = store.getItem(WEATHER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, StoredWeather>;
  } catch {
    return {};
  }
}

function writeStorage(key: string, entry: StoredWeather): void {
  const store = getSessionStorage();
  if (!store) return;
  try {
    const all = readStorage();
    all[key] = entry;
    store.setItem(WEATHER_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // 저장 실패는 무시 (캐시는 있으면 좋은 것)
  }
}

function isValidStored(entry: unknown): entry is StoredWeather {
  if (!entry || typeof entry !== 'object') return false;
  const e = entry as Record<string, unknown>;
  if (typeof e.at !== 'number' || !e.at) return false;
  const s = e.snapshot;
  if (!s || typeof s !== 'object') return false;
  const snap = s as Record<string, unknown>;
  return typeof snap.tempC === 'number' && typeof snap.code === 'number' && typeof snap.label === 'string';
}

/** 메모리·sessionStorage 캐시와 기억한 위치를 모두 비운다 */
export function clearWeatherCache(): void {
  memoryCache = null;
  resolvedLocation = null;
  const store = getSessionStorage();
  if (!store) return;
  try {
    store.removeItem(WEATHER_STORAGE_KEY);
  } catch {
    // 무시
  }
}

/* ─────────────────────────────────────────────────────────────
 * 위치 (내 위치 우선, 없으면 인천 서구)
 * ───────────────────────────────────────────────────────────── */

interface MinimalGeo {
  getCurrentPosition?: (
    success: (pos: { coords: { latitude: number; longitude: number } }) => void,
    error?: (err: unknown) => void,
    options?: PositionOptions,
  ) => void;
}

interface MinimalPermissions {
  query?: (descriptor: { name: string }) => Promise<{ state?: string }>;
}

export interface ResolveLocationOptions {
  /** 테스트용 주입 (기본: 브라우저 navigator) */
  nav?: { geolocation?: MinimalGeo; permissions?: MinimalPermissions } | null;
  /** 위치 조회 타임아웃(ms) — 기본 3000 */
  timeoutMs?: number;
  /** 이미 구한 위치 재사용 여부 — 기본 true */
  useCached?: boolean;
}

/**
 * 날씨를 조회할 위치를 정한다.
 * - 위치 권한이 'denied'면 getCurrentPosition 을 부르지 않고 즉시 인천 서구.
 * - 'granted'면 GPS 좌표(라벨 '현위치'), 실패 시 인천 서구.
 * - 'prompt'/미지원/조회 실패·타임아웃이면 조용히 인천 서구.
 */
export async function resolveWeatherLocation(
  opts: ResolveLocationOptions = {},
): Promise<WeatherLocation> {
  if (opts.useCached !== false && resolvedLocation) return resolvedLocation;
  const fallback: WeatherLocation = { ...WEATHER_DEFAULT_LOCATION };
  const nav =
    opts.nav !== undefined
      ? opts.nav
      : typeof navigator !== 'undefined'
        ? (navigator as unknown as { geolocation?: MinimalGeo; permissions?: MinimalPermissions })
        : null;
  const geo = nav?.geolocation;
  if (!geo || typeof geo.getCurrentPosition !== 'function') {
    resolvedLocation = fallback;
    return fallback;
  }

  let state = '';
  try {
    const permissions = nav?.permissions;
    if (permissions && typeof permissions.query === 'function') {
      const status = await permissions.query({ name: 'geolocation' });
      state = typeof status?.state === 'string' ? status.state : '';
    }
  } catch {
    state = '';
  }
  if (state === 'denied') {
    resolvedLocation = fallback;
    return fallback;
  }

  const timeoutMs = Math.max(1, opts.timeoutMs ?? WEATHER_GEO_TIMEOUT_MS);
  const loc = await new Promise<WeatherLocation>((resolve) => {
    let settled = false;
    const finish = (value: WeatherLocation) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    // getCurrentPosition 이 콜백을 끝내지 못해도 화면이 기다리지 않도록 안전 타이머
    const timer = setTimeout(() => finish(fallback), timeoutMs + 250);
    try {
      geo.getCurrentPosition?.(
        (pos) => {
          const lat = toFiniteNumber(pos?.coords?.latitude);
          const lon = toFiniteNumber(pos?.coords?.longitude);
          if (lat === null || lon === null) {
            finish(fallback);
            return;
          }
          finish({ lat, lon, label: WEATHER_GPS_LABEL });
        },
        () => finish(fallback),
        { maximumAge: WEATHER_GEO_MAX_AGE_MS, timeout: timeoutMs, enableHighAccuracy: false },
      );
    } catch {
      finish(fallback);
    }
  });
  resolvedLocation = loc;
  return loc;
}

/* ─────────────────────────────────────────────────────────────
 * 조회
 * ───────────────────────────────────────────────────────────── */

export interface FetchWeatherOptions {
  /** 테스트용 시각 주입 */
  now?: number;
  /** 테스트용 fetch 주입 */
  fetchImpl?: typeof fetch;
  /** 캐시를 무시하고 새로 조회 */
  force?: boolean;
}

/** 위치의 현재 날씨를 가져온다. 캐시(10분) 우선, 실패 시 null */
export async function fetchWeather(
  loc: WeatherLocation,
  opts: FetchWeatherOptions = {},
): Promise<WeatherSnapshot | null> {
  const now = opts.now ?? Date.now();
  const key = weatherCacheKey(loc);
  if (!opts.force) {
    if (memoryCache && memoryCache.key === key && now - memoryCache.at < WEATHER_CACHE_TTL_MS) {
      return memoryCache.snapshot;
    }
    const stored = readStorage()[key];
    if (isValidStored(stored) && now - stored.at >= 0 && now - stored.at < WEATHER_CACHE_TTL_MS) {
      memoryCache = { key, at: stored.at, snapshot: stored.snapshot };
      return stored.snapshot;
    }
  }

  const doFetch =
    opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
  if (!doFetch) return null;

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      timer = setTimeout(() => controller.abort(), WEATHER_FETCH_TIMEOUT_MS);
    }
    const res = await doFetch(
      buildWeatherUrl(loc.lat, loc.lon),
      controller ? { signal: controller.signal } : undefined,
    );
    if (!res || !res.ok) return null;
    const json: unknown = await res.json();
    const parsed = parseWeatherResponse(json);
    if (!parsed) return null;
    const snapshot: WeatherSnapshot = {
      ...parsed,
      label: loc.label,
      lat: loc.lat,
      lon: loc.lon,
      fetchedAt: now,
    };
    memoryCache = { key, at: now, snapshot };
    writeStorage(key, { at: now, snapshot });
    return snapshot;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface LoadWeatherOptions extends FetchWeatherOptions, ResolveLocationOptions {}

/** 위치 결정 → 현재 날씨 조회. 실패하면 null (조용히 숨김) */
export async function loadWeather(opts: LoadWeatherOptions = {}): Promise<WeatherSnapshot | null> {
  const loc = await resolveWeatherLocation(opts);
  return fetchWeather(loc, opts);
}
