#!/usr/bin/env node
/**
 * 마니버스 4개 노선(9500·1000·1400·1500) × 상·하행 8개 경로의
 * 실제 도로 턴바이턴 안내 데이터를 1회 사전 생성하는 배치 스크립트.
 *
 * - 입력: src/data/routes.ts 의 실제 정차지·미정차(IC/JC) 좌표
 * - 호출: Valhalla 공개 서버(FOSSGIS, https://valhalla1.openstreetmap.de/route)
 *         · 공개 서버는 요청당 경유지 10개 제한 → 10개씩 끊어 순서대로 호출(1 req/s 이상 간격)
 *         · language=ko-KR, costing=bus (auto와 결과 동일 확인)
 * - 출력: public/routes-nav/{노선번호}-{up|down}.json
 *         { route, direction, generatedAt, source, distanceM, polyline[[lat,lng]...], maneuvers[] }
 *         maneuver = { lat, lon, distanceM, type, instruction, streetName, exitNumber, exitName }
 * - OSM 데이터 라이선스: © OpenStreetMap contributors (ODbL)
 *
 * 실행: node scripts/build-nav-routes.mjs  (저장소에는 생성 결과 JSON만 커밋되어 있고 이 스크립트는 재생성용)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'routes-nav');
const VALHALLA_URL = 'https://valhalla1.openstreetmap.de/route';
const USER_AGENT = 'manibus-route-builder/1.0 (static bus route guidance generator)';
const CHUNK = 10; // 공개 서버 최대 경유지 수
const SLEEP_MS = 1100; // 1 req/s 이하

/** 경유지로 강제하면 반대 차로·램프 문제로 우회가 생기는 노드를 뺀다(실측 검증). */
const SKIP_WAYPOINTS = {
  '9500-up': [],
  '9500-down': ['이수교차로(미정차)', '88JC(미정차)', '고촌IC(미정차)', '가양대교남단(미정차)'],
  '1000-up': ['부평IC(미정차)', '부천IC진입(미정차)', '신월IC(미정차)'],
  '1000-down': ['신월IC(미정차)', '부천IC출입(미정차)', '부평IC(미정차)'],
  '1400-up': ['부천IC진입(미정차)', '신월IC(미정차)'],
  '1400-down': ['신월IC(미정차)', '부천IC출입(미정차)'],
  '1500-up': ['부천IC진입(미정차)', '신월IC(미정차)'],
  '1500-down': ['신월IC(미정차)', '부천IC출입(미정차)'],
};

/** src/data/routes.ts 의 ROUTES 객체를 그대로 읽어 온다(타입 표기만 제거). */
function loadRoutes() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'data', 'routes.ts'), 'utf-8');
  const start = src.indexOf('export const ROUTES');
  const body = src
    .slice(start)
    .replace(/export const ROUTES\s*:\s*Record<RouteName,\s*RouteData>\s*=/, 'const ROUTES =')
    .replace(/export const /g, 'const ');
  return new Function(`${body}\nreturn ROUTES;`)();
}

function decodePolyline6(str) {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 1e6;
  const out = [];
  while (index < str.length) {
    let result = 1;
    let shift = 0;
    let b;
    do {
      b = str.charCodeAt(index++) - 63 - 1;
      result += b << shift;
      shift += 5;
    } while (b >= 0x1f);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 1;
    shift = 0;
    do {
      b = str.charCodeAt(index++) - 63 - 1;
      result += b << shift;
      shift += 5;
    } while (b >= 0x1f);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    out.push([lat / factor, lng / factor]);
  }
  return out;
}

function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toRad;
  const dLng = (b[1] - a[1]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toRad) * Math.cos(b[0] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callValhalla(anchors) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(VALHALLA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({
        locations: anchors.map((n) => ({ lat: n.lat, lon: n.lng, type: 'break' })),
        costing: 'bus',
        language: 'ko-KR',
        units: 'kilometers',
      }),
    });
    if (res.status === 429 || res.status >= 500) {
      await sleep(3000);
      continue;
    }
    const json = await res.json();
    if (!res.ok) throw new Error(`Valhalla ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
    return json;
  }
  throw new Error('Valhalla 재시도 초과');
}

/** Valhalla maneuver → 경량 maneuver (앱에서 음성 문구를 만들 때 쓰는 필드만). */
function normalizeManeuver(m, combined, cum) {
  const gi = Math.max(0, Math.min(m._gi, combined.length - 1));
  const [lat, lng] = combined[gi];
  const streetName = Array.isArray(m.street_names) ? m.street_names.join(' / ') : '';
  const exitEls = m.sign?.exit_number_elements ?? [];
  const branchEls = m.sign?.exit_branch_elements ?? [];
  const exitNumber = m.exit_number != null ? String(m.exit_number) : exitEls[0]?.text ?? null;
  const exitName = branchEls.length ? branchEls.map((e) => e.text).join(' ') : null;
  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lng.toFixed(6)),
    distanceM: Math.round(cum[gi]),
    type: m.type,
    instruction: m.instruction ?? '',
    streetName,
    exitNumber,
    exitName,
  };
}

async function buildOne(routeKey, dir) {
  const ROUTES = loadRoutes();
  const routeData = ROUTES[routeKey];
  const routeNumber = routeData.routeNumber;
  const nodes = (dir === 'up' ? routeData.upStops : routeData.downStops).filter(
    (n) => n.kind !== 'virtual',
  );
  const skip = new Set(SKIP_WAYPOINTS[`${routeNumber}-${dir}`] ?? []);
  const anchors = nodes.filter((n) => !skip.has(n.name));

  let combined = [];
  let rawManeuvers = [];
  for (let start = 0; start < anchors.length; start += CHUNK - 1) {
    const chunk = anchors.slice(start, start + CHUNK);
    const json = await callValhalla(chunk);
    for (let li = 0; li < json.trip.legs.length; li += 1) {
      const leg = json.trip.legs[li];
      const pts = decodePolyline6(leg.shape);
      let baseOffset;
      if (combined.length === 0) {
        baseOffset = 0;
        combined = pts.slice();
      } else {
        baseOffset = combined.length - 1;
        combined = combined.concat(pts.slice(1));
      }
      for (const m of leg.maneuvers) {
        rawManeuvers.push({
          ...m,
          _chunk: start,
          _leg: li,
          _gi: baseOffset + m.begin_shape_index,
        });
      }
    }
    await sleep(SLEEP_MS);
    if (start + CHUNK >= anchors.length) break;
  }

  const cum = [0];
  for (let i = 1; i < combined.length; i += 1) {
    cum[i] = cum[i - 1] + haversineMeters(combined[i - 1], combined[i]);
  }

  // 도착(4·5·6)·출발(1·2·3)·방향유지(8·22)·유턴(12·13)은 음성 안내 대상에서 뺀다.
  //  · 중간 정류장마다 leg 가 끊겨 생기는 "목적지 도착/출발" 안내 제거
  //  · 경유지 좌표가 반대 차로에 스냅돼 생긴 유턴 우회 제거
  const DROP_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 22]);
  const maneuvers = rawManeuvers
    .filter((m) => !DROP_TYPES.has(m.type))
    .map((m) => normalizeManeuver(m, combined, cum));

  const round = (v) => Number(v.toFixed(6));
  const out = {
    route: routeNumber,
    direction: dir,
    generatedAt: new Date().toISOString(),
    source: 'Valhalla (FOSSGIS public server) · © OpenStreetMap contributors',
    costing: 'bus',
    distanceM: Math.round(cum[cum.length - 1]),
    polyline: combined.map(([lat, lng]) => [round(lat), round(lng)]),
    maneuvers,
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, `${routeNumber}-${dir}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out));
  console.log(
    `${routeNumber}-${dir}: anchors ${anchors.length}, distance ${(out.distanceM / 1000).toFixed(2)} km, pts ${out.polyline.length}, maneuvers ${maneuvers.length} → ${path.relative(ROOT, outPath)}`,
  );
}

const only = process.argv.slice(2);
const ROUTES = loadRoutes();
const jobs = [];
for (const key of Object.keys(ROUTES)) {
  for (const dir of ['up', 'down']) {
    const id = `${ROUTES[key].routeNumber}-${dir}`;
    if (only.length === 0 || only.includes(id)) jobs.push([key, dir]);
  }
}
for (const [key, dir] of jobs) {
  await buildOne(key, dir);
}
