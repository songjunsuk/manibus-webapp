// 기사 홈 실시간 날씨 배지 단위 테스트 (Open-Meteo · 내 위치 우선, 없으면 인천 서구)
// 실행: npm run test:weather  (node scripts/test-weather.mjs)
// - src/lib/weather.ts: WMO 코드 매핑 · 요청 URL · 응답 파싱 · 한 줄 배지 문구 · 캐시 키 ·
//   10분 메모리/sessionStorage 캐시 · 위치 권한/타임아웃 폴백 · 실패 시 null(조용히 숨김)
// - src/pages/driver/DispatchPage.tsx · src/styles/app.css: 상단 작은 한 줄 칩 배치·주간/야간 스타일
// - public/sw.js v55 · package.json test:weather 등록
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-weather');
rmSync(tempDir, { recursive: true, force: true });
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(entryFile, `export * from '${join('src/lib/weather.ts')}';`);
await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outfile: outFile,
  logLevel: 'silent',
});
const mod = await import(pathToFileURL(outFile).href);
const {
  WEATHER_API_BASE,
  WEATHER_DEFAULT_LOCATION,
  WEATHER_GPS_LABEL,
  WEATHER_CACHE_TTL_MS,
  WEATHER_REFRESH_INTERVAL_MS,
  WEATHER_GEO_TIMEOUT_MS,
  WEATHER_GEO_MAX_AGE_MS,
  WEATHER_STORAGE_KEY,
  WEATHER_PRECIP_PROB_THRESHOLD,
  weatherCodeInfo,
  isPrecipWeatherCode,
  weatherCacheKey,
  buildWeatherUrl,
  parseWeatherResponse,
  formatTemperature,
  formatWeatherBadge,
  clearWeatherCache,
  resolveWeatherLocation,
  fetchWeather,
  loadWeather,
} = mod;

// Node 에는 sessionStorage 가 없어 간단한 저장소를 심는다 (실제 브라우저 Storage 와 같은 인터페이스)
function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}
Object.defineProperty(globalThis, 'sessionStorage', {
  value: makeStorage(),
  configurable: true,
  writable: true,
});

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const DEFAULT_LOC = { ...WEATHER_DEFAULT_LOCATION };
const snapshotOf = (over = {}) => ({
  tempC: 10,
  precipMm: 0,
  code: 0,
  precipProb: null,
  label: '인천 서구',
  lat: 37.5616,
  lon: 126.6761,
  fetchedAt: 1_000_000,
  ...over,
});

/* ─────────────────────────────────────────────────────────────
 * 1. WMO weather code → 아이콘 + 짧은 한국어 상태
 * ───────────────────────────────────────────────────────────── */
{
  const c0 = weatherCodeInfo(0);
  check('1-1 code 0 → ☀️ 맑음 (강수 아님)', c0.icon === '☀️' && c0.label === '맑음' && c0.precip === false, JSON.stringify(c0));

  const c1 = weatherCodeInfo(1);
  const c2 = weatherCodeInfo(2);
  const c3 = weatherCodeInfo(3);
  check(
    '1-2 1~3 구름: 🌤️ 구름 조금 · ⛅ 구름 많음 · ☁️ 흐림 (강수 아님)',
    c1.icon === '🌤️' && c2.icon === '⛅' && c3.icon === '☁️' && c1.label === '구름 조금' && c2.label === '구름 많음' && c3.label === '흐림' && !c1.precip && !c2.precip && !c3.precip,
    `${c1.icon}/${c2.icon}/${c3.icon}`,
  );

  const fog = [45, 48].map((c) => weatherCodeInfo(c));
  check('1-3 45/48 안개 🌫️', fog.every((f) => f.icon === '🌫️' && f.label === '안개' && f.precip === false));

  const rainCodes = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82];
  const rain = rainCodes.map((c) => weatherCodeInfo(c));
  check(
    '1-4 51~67 · 80~82 비 🌧️ (모두 강수)',
    rain.every((r) => r.icon === '🌧️' && r.label === '비' && r.precip === true),
    rainCodes.filter((c) => weatherCodeInfo(c).label !== '비').join(','),
  );

  const snowCodes = [71, 73, 75, 77, 85, 86];
  const snow = snowCodes.map((c) => weatherCodeInfo(c));
  check(
    '1-5 71~77 · 85~86 눈 🌨️ (모두 강수)',
    snow.every((s) => s.icon === '🌨️' && s.label === '눈' && s.precip === true),
    snowCodes.filter((c) => weatherCodeInfo(c).label !== '눈').join(','),
  );

  const thunder = [95, 96, 99].map((c) => weatherCodeInfo(c));
  check(
    '1-6 95~99 천둥번개 ⛈️ (강수)',
    thunder.every((t) => t.icon === '⛈️' && t.label === '천둥번개' && t.precip === true),
  );

  const unk = [4, 50, 79, 999, NaN].map((c) => weatherCodeInfo(c));
  check(
    '1-7 알 수 없는 코드 → 🌡️ 날씨 (강수 아님, 예외 없음)',
    unk.every((u) => u.icon === '🌡️' && u.label === '날씨' && u.precip === false),
  );

  check(
    '1-8 isPrecipWeatherCode: 0·3·45 거짓 · 61·71·95 참',
    isPrecipWeatherCode(0) === false && isPrecipWeatherCode(3) === false && isPrecipWeatherCode(45) === false &&
      isPrecipWeatherCode(61) === true && isPrecipWeatherCode(71) === true && isPrecipWeatherCode(95) === true,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 2. 요청 URL · 응답 파싱
 * ───────────────────────────────────────────────────────────── */
{
  const url = buildWeatherUrl(37.5616, 126.6761);
  const expected =
    'https://api.open-meteo.com/v1/forecast?latitude=37.5616&longitude=126.6761' +
    '&current=temperature_2m,precipitation,weather_code' +
    '&hourly=precipitation_probability&forecast_hours=1&timezone=Asia%2FSeoul';
  check(
    '2-1 기본 좌표(인천 서구) 요청 URL — Open-Meteo current + hourly precipitation_probability + Asia/Seoul',
    WEATHER_API_BASE === 'https://api.open-meteo.com/v1/forecast' && url === expected,
    url,
  );
  const urlGps = buildWeatherUrl(37.56651234, 126.97801234);
  check(
    '2-2 GPS 좌표는 소수 4자리로 정리해 요청',
    urlGps.includes('latitude=37.5665&longitude=126.9780&') && !urlGps.includes('latitude=37.56651234'),
    urlGps,
  );

  const real = {
    latitude: 37.56,
    longitude: 126.68,
    current: { temperature_2m: -1.8, precipitation: 0, weather_code: 0 },
    hourly: { precipitation_probability: [15] },
  };
  const p1 = parseWeatherResponse(real);
  check(
    '2-3 실측 형식 파싱: current.temperature_2m·precipitation·weather_code + hourly.precipitation_probability[0]',
    p1 && p1.tempC === -1.8 && p1.precipMm === 0 && p1.code === 0 && p1.precipProb === 15,
    JSON.stringify(p1),
  );

  const p2 = parseWeatherResponse({ current: { temperature_2m: 3.2, weather_code: 61 } });
  check(
    '2-4 precipitation 없음 → 0, hourly 없음 → precipProb null',
    p2 && p2.precipMm === 0 && p2.precipProb === null && p2.code === 61,
    JSON.stringify(p2),
  );

  const bad = [null, undefined, {}, { current: null }, { current: { temperature_2m: 1 } }, { current: { weather_code: 0 } }, { current: { temperature_2m: 'x', weather_code: 0 } }];
  check('2-5 잘못된 응답(빈 값·필수값 누락·숫자 아님) → null', bad.every((b) => parseWeatherResponse(b) === null));

  const p3 = parseWeatherResponse({ current: { temperature_2m: '-2.4', precipitation: '1.2', weather_code: '71' }, hourly: { precipitation_probability: ['83.6'] } });
  const p4 = parseWeatherResponse({ current: { temperature_2m: 1, weather_code: 55 }, hourly: { precipitation_probability: [140] } });
  const p5 = parseWeatherResponse({ current: { temperature_2m: 1, weather_code: 55 }, hourly: { precipitation_probability: [-3] } });
  check(
    '2-6 숫자 문자열 허용 · 강수확률 반올림/0~100 제한',
    p3 && p3.tempC === -2.4 && p3.code === 71 && p3.precipProb === 84 && p4.precipProb === 100 && p5.precipProb === 0,
    `${JSON.stringify(p3)} / ${p4 && p4.precipProb} / ${p5 && p5.precipProb}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 3. 한 줄 배지 문구
 * ───────────────────────────────────────────────────────────── */
{
  check('3-1 기온 반올림 표기: -1.6 → -2°C · 0.3 → 0°C · -0.4 → 0°C · 12.5 → 13°C', formatTemperature(-1.6) === '-2°C' && formatTemperature(0.3) === '0°C' && formatTemperature(-0.4) === '0°C' && formatTemperature(12.5) === '13°C');

  const clear = formatWeatherBadge(snapshotOf({ tempC: -1.6, code: 0, precipProb: 10 }));
  check('3-2 맑음 · 강수확률 19% 미만 → 강수 표기 없음: `☀️ -2°C · 맑음 · 인천 서구`', clear === '☀️ -2°C · 맑음 · 인천 서구', clear);

  const cloudWet = formatWeatherBadge(snapshotOf({ tempC: 5.2, code: 2, precipProb: 45 }));
  check('3-3 구름 많음 · 강수확률 45% → `· 강수 45%` 추가', cloudWet === '⛅ 5°C · 구름 많음 · 인천 서구 · 강수 45%', cloudWet);

  const rain = formatWeatherBadge(snapshotOf({ tempC: 8.4, code: 61, precipProb: 5, label: '현위치' }));
  check('3-4 비(낮은 확률이라도 강수 표기): `🌧️ 8°C · 비 · 현위치 · 강수 5%`', rain === '🌧️ 8°C · 비 · 현위치 · 강수 5%', rain);

  const snow = formatWeatherBadge(snapshotOf({ tempC: -1.2, code: 71, precipProb: null }));
  check('3-5 눈 · 확률 없음 → `· 강수`만: `🌨️ -1°C · 눈 · 인천 서구 · 강수`', snow === '🌨️ -1°C · 눈 · 인천 서구 · 강수', snow);

  const th = formatWeatherBadge(snapshotOf({ tempC: 22.4, code: 95, precipProb: 70, label: '현위치' }));
  check('3-6 천둥번개 · 70%: `⛈️ 22°C · 천둥번개 · 현위치 · 강수 70%`', th === '⛈️ 22°C · 천둥번개 · 현위치 · 강수 70%', th);

  const edge = formatWeatherBadge(snapshotOf({ tempC: 0.2, code: 0, precipProb: 20 }));
  check('3-7 강수확률 임계값 20% 는 표시: `☀️ 0°C · 맑음 · 인천 서구 · 강수 20%`', WEATHER_PRECIP_PROB_THRESHOLD === 20 && edge === '☀️ 0°C · 맑음 · 인천 서구 · 강수 20%', edge);
}

/* ─────────────────────────────────────────────────────────────
 * 4. 기본 위치 · 캐시 키 · 상수
 * ───────────────────────────────────────────────────────────── */
{
  check(
    '4-1 기본 좌표(폴백) = 인천 서구 37.5616, 126.6761 · 라벨 `인천 서구` · GPS 라벨 `현위치`',
    DEFAULT_LOC.lat === 37.5616 && DEFAULT_LOC.lon === 126.6761 && DEFAULT_LOC.label === '인천 서구' && WEATHER_GPS_LABEL === '현위치',
  );
  check(
    '4-2 캐시 10분 · 갱신 10분 · 위치 타임아웃 3초 · maximumAge 10분',
    WEATHER_CACHE_TTL_MS === 600000 && WEATHER_REFRESH_INTERVAL_MS === 600000 && WEATHER_GEO_TIMEOUT_MS === 3000 && WEATHER_GEO_MAX_AGE_MS === 600000,
  );

  const k1 = weatherCacheKey({ lat: 37.5616, lon: 126.6761, label: '인천 서구' });
  const k2 = weatherCacheKey({ lat: 37.5665, lon: 126.978, label: '현위치' });
  const k3 = weatherCacheKey({ lat: 37.5616, lon: 126.6761, label: '현위치' });
  const k4 = weatherCacheKey({ lat: 37.56161, lon: 126.67612, label: '인천 서구' });
  check(
    '4-3 캐시 키 = 라벨@위도(소수3),경도(소수3) · 라벨/좌표 다르면 다른 키 · 100m 이내 미세 변동은 같은 키',
    k1 === '인천 서구@37.562,126.676' && k2 === '현위치@37.566,126.978' && k3 !== k1 && k4 === k1,
    `${k1} | ${k2} | ${k3} | ${k4}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 5. fetchWeather — 조회 · 10분 캐시(메모리/sessionStorage) · 실패 시 null
 * ───────────────────────────────────────────────────────────── */
{
  const okJson = {
    current: { temperature_2m: -1.8, precipitation: 0, weather_code: 0 },
    hourly: { precipitation_probability: [10] },
  };
  const resOf = (json, ok = true, status = 200) => ({ ok, status, json: async () => json });

  clearWeatherCache();
  sessionStorage.clear();
  let calls = [];
  const fetchOk = async (url, init) => {
    calls.push({ url, init });
    return resOf(okJson);
  };

  const t0 = 1_000_000;
  const s1 = await fetchWeather(DEFAULT_LOC, { now: t0, fetchImpl: fetchOk });
  check(
    '5-1 조회 성공: Open-Meteo URL 1회 호출 · snapshot(tempC·code·precipProb·label·fetchedAt)',
    calls.length === 1 && calls[0].url === buildWeatherUrl(37.5616, 126.6761) && s1 && s1.tempC === -1.8 && s1.code === 0 && s1.precipProb === 10 && s1.label === '인천 서구' && s1.fetchedAt === t0 && Boolean(calls[0].init && calls[0].init.signal),
    s1 ? JSON.stringify(s1) : 'null',
  );
  check(
    '5-2 배지 문구: `☀️ -2°C · 맑음 · 인천 서구`',
    s1 && formatWeatherBadge(s1) === '☀️ -2°C · 맑음 · 인천 서구',
    s1 ? formatWeatherBadge(s1) : '',
  );

  const s2 = await fetchWeather(DEFAULT_LOC, { now: t0 + 9 * 60 * 1000, fetchImpl: fetchOk });
  check('5-3 10분 이내 재호출 → 메모리 캐시 사용(fetch 추가 호출 0)', calls.length === 1 && s2 === s1, `calls=${calls.length}`);

  const storedRaw = sessionStorage.getItem(WEATHER_STORAGE_KEY);
  let parsedStored = null;
  try {
    parsedStored = JSON.parse(storedRaw || 'null');
  } catch {
    parsedStored = null;
  }
  check(
    '5-4 sessionStorage 에 캐시 키(라벨@좌표) 기준 저장',
    Boolean(parsedStored && parsedStored[weatherCacheKey(DEFAULT_LOC)] && parsedStored[weatherCacheKey(DEFAULT_LOC)].snapshot.label === '인천 서구' && parsedStored[weatherCacheKey(DEFAULT_LOC)].at === t0),
    storedRaw ? String(storedRaw).slice(0, 120) : 'empty',
  );

  // 페이지 새로고침 흉내: 메모리만 비우고 sessionStorage 기록은 남긴다
  const reloadRaw = storedRaw;
  clearWeatherCache();
  sessionStorage.setItem(WEATHER_STORAGE_KEY, reloadRaw);
  let reloadCalls = 0;
  const s3 = await fetchWeather(DEFAULT_LOC, {
    now: t0 + 2 * 60 * 1000,
    fetchImpl: async () => {
      reloadCalls += 1;
      return resOf(okJson);
    },
  });
  check(
    '5-5 새로고침(메모리 비움) 후에도 sessionStorage 캐시(10분 이내)로 fetch 0회 · 같은 값 복원',
    reloadCalls === 0 && s3 && s3.tempC === -1.8 && s3.fetchedAt === t0,
    `calls=${reloadCalls}`,
  );

  // 10분 경과 후에는 새로 조회
  let expireCalls = 0;
  const freshJson = { current: { temperature_2m: 2.4, precipitation: 0.2, weather_code: 61 }, hourly: { precipitation_probability: [55] } };
  const s4 = await fetchWeather(DEFAULT_LOC, {
    now: t0 + WEATHER_CACHE_TTL_MS + 1,
    fetchImpl: async (url) => {
      expireCalls += 1;
      return resOf(freshJson);
    },
  });
  check(
    '5-6 10분 지나면 다시 조회 · 새 값으로 갱신',
    expireCalls === 1 && s4 && s4.tempC === 2.4 && s4.code === 61 && s4.precipProb === 55 && formatWeatherBadge(s4) === '🌧️ 2°C · 비 · 인천 서구 · 강수 55%',
    s4 ? formatWeatherBadge(s4) : 'null',
  );

  // force:true → 캐시 무시
  let forceCalls = 0;
  const s5 = await fetchWeather(DEFAULT_LOC, {
    now: t0 + WEATHER_CACHE_TTL_MS + 2,
    force: true,
    fetchImpl: async () => {
      forceCalls += 1;
      return resOf(freshJson);
    },
  });
  check('5-7 force:true → 캐시 무시하고 새로 조회', forceCalls === 1 && s5 && s5.tempC === 2.4);

  // 좌표/라벨이 다르면 별도 캐시 키 → 새로 조회
  let gpsCalls = 0;
  const gpsLoc = { lat: 37.5665, lon: 126.978, label: '현위치' };
  const s6 = await fetchWeather(gpsLoc, {
    now: t0 + WEATHER_CACHE_TTL_MS + 3,
    fetchImpl: async (url) => {
      gpsCalls += 1;
      return resOf({ current: { temperature_2m: 3, weather_code: 3 }, hourly: { precipitation_probability: [0] } });
    },
  });
  check(
    '5-8 다른 위치(현위치)는 다른 캐시 키로 조회 · 라벨 `현위치`',
    gpsCalls === 1 && s6 && s6.label === '현위치' && formatWeatherBadge(s6) === '☁️ 3°C · 흐림 · 현위치',
    s6 ? formatWeatherBadge(s6) : 'null',
  );
}

/* ─────────────────────────────────────────────────────────────
 * 6. 실패는 조용히 숨김(null) · 캐시 오염 없음 · 깨진 저장소 무시
 * ───────────────────────────────────────────────────────────── */
{
  const loc = { lat: 35.1, lon: 129.0, label: '현위치' };
  clearWeatherCache();
  sessionStorage.clear();

  const n1 = await fetchWeather(loc, { now: 5000, fetchImpl: async () => { throw new Error('network down'); } });
  check('6-1 네트워크 오류 → null (예외 던지지 않음)', n1 === null);

  const n2 = await fetchWeather(loc, { now: 5000, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  check('6-2 HTTP 오류(500) → null', n2 === null);

  const n3 = await fetchWeather(loc, { now: 5000, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) }) });
  check('6-3 응답 형식 불일치 → null', n3 === null);

  check('6-4 실패는 캐시에 남지 않음(메모리·sessionStorage 비어 있음)', sessionStorage.getItem(WEATHER_STORAGE_KEY) === null);

  sessionStorage.setItem(WEATHER_STORAGE_KEY, '{broken json');
  let brokenCalls = 0;
  const n4 = await fetchWeather(loc, {
    now: 5000,
    fetchImpl: async () => {
      brokenCalls += 1;
      return { ok: true, status: 200, json: async () => ({ current: { temperature_2m: 7, weather_code: 0 }, hourly: { precipitation_probability: [0] } }) };
    },
  });
  check(
    '6-5 sessionStorage JSON 이 깨져 있어도 무시하고 정상 조회',
    brokenCalls === 1 && n4 && n4.tempC === 7,
    `calls=${brokenCalls}`,
  );
}

/* ─────────────────────────────────────────────────────────────
 * 7. 위치 결정 — 내 위치 우선, 없으면 조용히 인천 서구
 * ───────────────────────────────────────────────────────────── */
{
  const makeGeo = (behavior) => {
    const calls = [];
    return {
      calls,
      geo: {
        getCurrentPosition: (ok, err, opts) => {
          calls.push(opts);
          behavior(ok, err, opts);
        },
      },
    };
  };
  const perms = (state) => ({ query: async () => ({ state }) });

  clearWeatherCache();
  const denied = makeGeo((ok) => ok({ coords: { latitude: 1, longitude: 2 } }));
  const r1 = await resolveWeatherLocation({ nav: { geolocation: denied.geo, permissions: perms('denied') } });
  check(
    '7-1 권한 denied → getCurrentPosition 호출 없이 즉시 인천 서구',
    denied.calls.length === 0 && r1.lat === 37.5616 && r1.lon === 126.6761 && r1.label === '인천 서구',
    JSON.stringify(r1),
  );

  clearWeatherCache();
  const granted = makeGeo((ok) => ok({ coords: { latitude: 37.5665, longitude: 126.978 } }));
  const r2 = await resolveWeatherLocation({ nav: { geolocation: granted.geo, permissions: perms('granted') } });
  const geoOpts = granted.calls[0] || {};
  check(
    '7-2 권한 granted · GPS 성공 → 좌표 + 라벨 `현위치` · maximumAge 10분 · timeout 3초 · enableHighAccuracy false',
    r2.lat === 37.5665 && r2.lon === 126.978 && r2.label === '현위치' &&
      geoOpts.maximumAge === 600000 && geoOpts.timeout === 3000 && geoOpts.enableHighAccuracy === false,
    `${JSON.stringify(r2)} ${JSON.stringify(geoOpts)}`,
  );

  const again = makeGeo((ok) => ok({ coords: { latitude: 1, longitude: 2 } }));
  const r2b = await resolveWeatherLocation({ nav: { geolocation: again.geo, permissions: perms('granted') } });
  check('7-3 이미 구한 위치는 재사용(GPS 재조회 0회)', again.calls.length === 0 && r2b.lat === 37.5665 && r2b.label === '현위치');

  clearWeatherCache();
  const grantedFail = makeGeo((ok, err) => err({ code: 2 }));
  const r3 = await resolveWeatherLocation({ nav: { geolocation: grantedFail.geo, permissions: perms('granted') } });
  check('7-4 granted 라도 GPS 실패 → 인천 서구 폴백', r3.label === '인천 서구' && r3.lat === 37.5616);

  clearWeatherCache();
  const promptOk = makeGeo((ok) => ok({ coords: { latitude: 37.45, longitude: 126.7 } }));
  const r4 = await resolveWeatherLocation({ nav: { geolocation: promptOk.geo, permissions: perms('prompt') } });
  check('7-5 prompt 상태에서 허용·성공 → 현위치 좌표', promptOk.calls.length === 1 && r4.label === '현위치' && r4.lat === 37.45 && r4.lon === 126.7);

  clearWeatherCache();
  const promptDeny = makeGeo((ok, err) => err({ code: 1 }));
  const r5 = await resolveWeatherLocation({ nav: { geolocation: promptDeny.geo, permissions: perms('prompt') } });
  check('7-6 prompt 상태에서 거부/실패 → 즉시 인천 서구', promptDeny.calls.length === 1 && r5.label === '인천 서구');

  clearWeatherCache();
  const r6 = await resolveWeatherLocation({ nav: { geolocation: undefined, permissions: perms('granted') } });
  const r6b = await resolveWeatherLocation({ nav: null, useCached: false });
  check('7-7 위치 지원 없음(geolocation 없음/ navigator 없음) → 인천 서구', r6.label === '인천 서구' && r6b.label === '인천 서구');

  clearWeatherCache();
  const permThrows = makeGeo((ok) => ok({ coords: { latitude: 35.8, longitude: 128.6 } }));
  const r7 = await resolveWeatherLocation({
    nav: { geolocation: permThrows.geo, permissions: { query: async () => { throw new Error('unsupported'); } } },
  });
  check('7-8 permissions.query 실패해도 위치 조회를 시도 → 성공 시 현위치', permThrows.calls.length === 1 && r7.label === '현위치' && r7.lat === 35.8);

  clearWeatherCache();
  const hang = makeGeo(() => {});
  const started = Date.now();
  const r8 = await resolveWeatherLocation({ nav: { geolocation: hang.geo, permissions: perms('prompt') }, timeoutMs: 40 });
  const elapsed = Date.now() - started;
  check(
    '7-9 getCurrentPosition 이 응답하지 않아도 타임아웃 후 인천 서구(3초 이상 기다리지 않음)',
    r8.label === '인천 서구' && elapsed < 1000,
    `${elapsed}ms`,
  );

  clearWeatherCache();
  const reconfirm = makeGeo((ok) => ok({ coords: { latitude: 37.1, longitude: 127.1 } }));
  await resolveWeatherLocation({ nav: { geolocation: reconfirm.geo, permissions: perms('granted') } });
  await resolveWeatherLocation({ nav: { geolocation: reconfirm.geo, permissions: perms('granted') } });
  clearWeatherCache();
  await resolveWeatherLocation({ nav: { geolocation: reconfirm.geo, permissions: perms('granted') } });
  check('7-10 캐시를 비우면 다시 위치 조회', reconfirm.calls.length === 2);
}

/* ─────────────────────────────────────────────────────────────
 * 8. loadWeather — 위치 결정 + 조회 통합
 * ───────────────────────────────────────────────────────────── */
{
  const json = { current: { temperature_2m: -3.2, precipitation: 0, weather_code: 0 }, hourly: { precipitation_probability: [5] } };
  const okRes = async () => ({ ok: true, status: 200, json: async () => json });

  clearWeatherCache();
  let urlDenied = '';
  const w1 = await loadWeather({
    nav: { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 1, longitude: 2 } }) }, permissions: { query: async () => ({ state: 'denied' }) } },
    now: 9000,
    fetchImpl: async (url) => {
      urlDenied = url;
      return okRes();
    },
  });
  check(
    '8-1 위치 거부 → 인천 서구 좌표로 조회 · 배지 `☀️ -3°C · 맑음 · 인천 서구`',
    w1 && w1.label === '인천 서구' && urlDenied === buildWeatherUrl(37.5616, 126.6761) && formatWeatherBadge(w1) === '☀️ -3°C · 맑음 · 인천 서구',
    `${urlDenied} / ${w1 ? formatWeatherBadge(w1) : 'null'}`,
  );

  clearWeatherCache();
  let urlGps = '';
  const w2 = await loadWeather({
    nav: { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 37.5665, longitude: 126.978 } }) }, permissions: { query: async () => ({ state: 'granted' }) } },
    now: 9000,
    fetchImpl: async (url) => {
      urlGps = url;
      return okRes();
    },
  });
  check(
    '8-2 위치 허용 → GPS 좌표로 조회 · 배지 `☀️ -3°C · 맑음 · 현위치`',
    w2 && w2.label === '현위치' && w2.lat === 37.5665 && urlGps === buildWeatherUrl(37.5665, 126.978) && formatWeatherBadge(w2) === '☀️ -3°C · 맑음 · 현위치',
    `${urlGps} / ${w2 ? formatWeatherBadge(w2) : 'null'}`,
  );

  clearWeatherCache();
  const w3 = await loadWeather({ nav: null, now: 9000, fetchImpl: async () => { throw new Error('offline'); } });
  check('8-3 위치+조회 실패 → null (화면은 배지를 조용히 숨김)', w3 === null);
}

/* ─────────────────────────────────────────────────────────────
 * 9. 화면 반영 · 스타일 · 서비스워커 v55
 * ───────────────────────────────────────────────────────────── */
{
  const dispatchSrc = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
  const cssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

  check(
    '9-1 DispatchPage: weather.ts 에서 loadWeather·formatWeatherBadge·WEATHER_REFRESH_INTERVAL_MS 를 가져와 사용',
    dispatchSrc.includes("from '../../lib/weather'") &&
      dispatchSrc.includes('loadWeather()') &&
      dispatchSrc.includes('formatWeatherBadge(weather)') &&
      dispatchSrc.includes('WEATHER_REFRESH_INTERVAL_MS') &&
      dispatchSrc.includes('const [weather, setWeather] = useState<WeatherSnapshot | null>(null)'),
  );
  check(
    '9-2 DispatchPage: 날짜 칩 아래 day-lookup-row 안에 작은 한 줄 `<span className="weather-chip">` 하나만(카드·박스 없음)',
    dispatchSrc.includes('<span className="weather-chip" aria-label={`현재 날씨 ${formatWeatherBadge(weather)}`}>') &&
      (dispatchSrc.match(/className="weather-chip"/g) || []).length === 1 &&
      !dispatchSrc.includes('weather-card') && !dispatchSrc.includes('weather-box') && !dispatchSrc.includes('weather-detail'),
  );
  check(
    '9-3 DispatchPage: 10분 주기·화면 복귀 시 갱신, document.hidden 이면 건너뛰고, 날씨 effect 가 early return 위에 있음',
    dispatchSrc.includes('window.setInterval(() => {\n      void load();\n    }, WEATHER_REFRESH_INTERVAL_MS)') &&
      dispatchSrc.includes("document.addEventListener('visibilitychange', onVisibility)") &&
      dispatchSrc.includes('if (document.hidden) return;') &&
      dispatchSrc.indexOf('loadWeather()') < dispatchSrc.indexOf("if (!profile || !snapshot) {"),
  );
  check(
    '9-4 app.css: .weather-chip 주간(밝은 카드 배경·진한 글자·낮은 높이 34px), 야간(html[data-theme=dark]) 대비 규칙',
    /\.weather-chip\s*\{[^}]*min-height:\s*34px;[^}]*background:\s*var\(--card\);[^}]*color:\s*var\(--text\);[^}]*font-size:\s*12\.5px;/.test(cssSrc) &&
      /html\[data-theme='dark'\]\s+\.weather-chip\s*\{[^}]*border-color:\s*rgb\(255 255 255 \/ 0\.18\);[^}]*color:\s*var\(--text\);/.test(cssSrc),
  );
  check(
    '9-5 public/sw.js 캐시 manibus-shell-v55 · 이전 v53 잔존 없음',
    swSrc.includes("const CACHE_NAME = 'manibus-shell-v55'") && !swSrc.includes('manibus-shell-v53'),
  );
  check(
    '9-6 package.json test:weather 스크립트 등록',
    pkg.scripts && pkg.scripts['test:weather'] === 'node scripts/test-weather.mjs',
  );
  check(
    '9-7 weather.ts 에 Open-Meteo 외 API 키·비밀 값 없음',
    !/api[_-]?key|appid|secret|token/i.test(readFileSync(path.join(root, 'src/lib/weather.ts'), 'utf8')),
  );
}

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
