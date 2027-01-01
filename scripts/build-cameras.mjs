#!/usr/bin/env node
/**
 * 경찰청 「전국무인교통단속카메라표준데이터」(공공데이터포털 15028200) 1회 추출 배치.
 *
 * - 원천: data.go.kr 표준데이터 CSV 다운로드와 같은 원천(/download/standard.json, 44,933행)
 *         → 작업공간 downloads/manibus-cameras-national-2026-12-31.json 로 보관
 * - 정제: 중복 제거(관리번호+좌표, 경찰청 행 우선), 불법주정차(4) 제외,
 *         과속(1)·신호(2)·과속신호(1+2)·통행위반(3)과 구간단속(REGLT_SE=99 + 구간길이·시점/종점) 유지
 *         · 구간단속 99 행은 같은 노선에서 시점·종점이 짝으로 잡힌 경우만 유지(지하도로 등 오인 방지)
 * - 노선 필터:
 *     ① 8개 경로 폴리라인 기준 버퍼(30m)
 *     ② 진행 방향 기준 우측 오프셋(반대 차로 제거, 왼쪽 −5m 미만 제외)
 *     ③ 설치장소의 방향 표기 "(A→B)" 가 경로상 정차지 순서와 반대면 제외
 *     ④ "(서울방향)/(인천방향)" 표기가 노선 진행 방향과 다르면 제외
 *     ⑤ 고속도로 주행 구간에서 도로명이 다른 표면도로 카메라 제외
 *     ⑥ 같은 지점(60m 이내)·같은 종류의 차로별 카메라 중복 병합
 * - 제한속도 0·공백 → null, 데이터 기준일자(저장분 최신) 저장
 * - 출력: public/cameras/{노선번호}-{up|down}.json
 *
 * 실행: node scripts/build-cameras.mjs [원천JSON경로] [버퍼m]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAV_DIR = path.join(ROOT, 'public', 'routes-nav');
const OUT_DIR = path.join(ROOT, 'public', 'cameras');
const SOURCE =
  process.argv[2] ||
  path.resolve(ROOT, '..', 'downloads', 'manibus-cameras-national-2026-12-31.json');
const BUFFER_M = Number(process.argv[3] || 30);
/** 자동 선별의 우측 오프셋 하한(반대 차로 제외). */
const MIN_LATERAL_M = -5;
/**
 * 네이버 공식 busPath 를 노선선으로 쓰면 차로 중심·좌우 오프셋이 기존 Valhalla 선과 달라져
 * 실제 단속카메라 몇 대가 왼쪽 오프셋(−5m 미만)으로 자동 제외될 수 있다.
 * 기존 카메라 목록에서 검증됐고 새 공식 경로에서도 35m 이내인 카메라는 명시적으로 복원한다.
 */
const RESTORE_CAMERA_IDS = {
  '9500-up': ['3', 'H1075', 'G6853'],
  '9500-down': ['3'],
  '1000-up': ['J2192', 'J2191'],
  '1000-down': ['G6854', 'J2192'],
  '1400-up': ['6', '7', 'J3476', '3', 'G0573'],
  '1400-down': ['G6854', '3', '7'],
  '1500-up': ['J3788', 'G0573'],
  '1500-down': ['G6854'],
};
/** 진행 방향 표기와 반대여서 자동 선별에서 제외할 카메라(예: 인천→부천 표기는 하행 반대 방향). */
const EXCLUDE_CAMERA_IDS = {
  '1000-down': ['G6975'],
  '1500-down': ['G6975'],
};
const RESTORE_MAX_OFFSET_M = 35;
const OUTPUT_BUFFER_M = Math.max(BUFFER_M, RESTORE_MAX_OFFSET_M);
const OUTPUT_MIN_LATERAL_M = -30;

const ROUTES = ['9500', '1000', '1400', '1500'];
const DIRS = ['up', 'down'];

const normReglt = (v) =>
  String(v ?? '')
    .split('+')
    .map((s) => s.trim().replace(/^0+(?=\d)/, ''))
    .filter(Boolean)
    .join('+');

function classify(raw) {
  const r = normReglt(raw);
  if (r === '1') return 'speed';
  if (r === '2') return 'signal';
  if (r === '1+2' || r === '2+1') return 'speed_signal';
  if (r === '3') return 'lane';
  return null;
}

const LABEL = { speed: '과속', signal: '신호', speed_signal: '과속·신호', lane: '통행위반', section: '구간' };

/** 표준데이터에 없거나(현장 제보) 좌표가 달라 수동으로 보강한 카메라 — 빌드 재생성 시에도 유지 */
const EXTRA_CAMERAS = {
  '9500-up': [
    { id: 'SERIM-01', lat: 37.506677, lon: 126.720918, distanceM: 3034, offsetM: 7.7, lateralM: 7.7, type: 'speed_signal', label: '과속·신호', speedLimit: 50, sectionLengthM: null, sectionPos: null, roadName: '부평대로', roadDir: '3', location: '세림병원 사거리 (부평대로, 후방)', agency: '현장 제보', refDate: '2027-01-01' },
    { id: 'GM-01', lat: 37.512084, lon: 126.720892, distanceM: 3642, offsetM: 0.0, lateralM: 0.0, type: 'speed_signal', label: '과속·신호', speedLimit: 50, sectionLengthM: null, sectionPos: null, roadName: '부평대로', roadDir: '3', location: '한국지엠 사거리 (부평대로)', agency: '현장 제보', refDate: '2027-01-01' },
    { id: 'SINDAE-01', lat: 37.5276, lon: 126.7226, distanceM: 5370, offsetM: 13.4, lateralM: 13.4, type: 'speed_signal', label: '과속·신호', speedLimit: 50, sectionLengthM: null, sectionPos: null, roadName: '부평대로', roadDir: '3', location: '신대사거리 (계양소방서→부평IC 길목)', agency: '현장 제보', refDate: '2027-01-01' },
  ],
};

const RAD = Math.PI / 180;
function metersVector(fromLat, fromLng, toLat, toLng) {
  const x = (toLng - fromLng) * RAD * 6371000 * Math.cos(((fromLat + toLat) / 2) * RAD);
  const y = (toLat - fromLat) * RAD * 6371000;
  return [x, y];
}
function haversine(a, b) {
  const dLat = (b[0] - a[0]) * RAD;
  const dLng = (b[1] - a[1]) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function loadRoutes() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'data', 'routes.ts'), 'utf-8');
  const start = src.indexOf('export const ROUTES');
  const body = src
    .slice(start)
    .replace(/export const ROUTES\s*:\s*Record<RouteName,\s*RouteData>\s*=/, 'const ROUTES =')
    .replace(/export const /g, 'const ');
  return new Function(`${body}\nreturn ROUTES;`)();
}

function loadSource() {
  const json = JSON.parse(fs.readFileSync(SOURCE, 'utf-8'));
  const rows = json.rows ?? json;
  const isPolice = (r) =>
    String(r.INSTITUTION_NM ?? '').includes('경찰청') || String(r.INSTT_NM ?? '').trim() === '경찰청';
  const sorted = rows.slice().sort((a, b) => {
    const p = Number(isPolice(b)) - Number(isPolice(a));
    if (p !== 0) return p;
    return String(b.REFERENCE_DATE ?? '').localeCompare(String(a.REFERENCE_DATE ?? ''));
  });
  const seen = new Set();
  const dedup = [];
  for (const r of sorted) {
    const lat = Number(r.LATITUDE);
    const lon = Number(r.LONGITUDE);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 33 || lat > 39 || lon < 124 || lon > 132) continue;
    const key = `${r.MNLS_REGLT_CAMERA_MANAGE_NO || r.MNLSS_REGLT_CAMERA_MANAGE_NO}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dedup.push(r);
  }
  return { rows, dedup, isPolice };
}

const cleanName = (n) => String(n || '').replace(/\s*\((?:미정차|가상)\)\s*$/, '').trim();

/** 설치장소 문자열에서 "(A→B)" 방향 표기를 꺼낸다. */
function parseArrow(text) {
  const t = String(text || '');
  const idx = t.indexOf('→') >= 0 ? t.indexOf('→') : t.indexOf('->');
  if (idx < 0) return null;
  const leftRaw = t.slice(0, idx);
  const rightRaw = t.slice(idx + (t[idx] === '→' ? 1 : 2));
  const leftTok = leftRaw.split(/[(,]/).pop().split(/\s+/).filter(Boolean).pop() || '';
  const rightTok = rightRaw.split(/[),]/)[0].trim();
  if (!leftTok || !rightTok) return null;
  return { left: leftTok, right: rightTok };
}

const primaryRoad = (sn) => {
  if (!sn) return '';
  const toks = String(sn).split('/').map((s) => s.trim()).filter(Boolean);
  return toks.find((t) => !/^\d+$/.test(t)) || toks[0] || '';
};
const squash = (s) => String(s || '').replace(/\s+/g, '');

function extractForRoute(routeJson, routeData, dir, cameras) {
  const pl = routeJson.polyline;
  const cum = [0];
  for (let i = 1; i < pl.length; i += 1) cum[i] = cum[i - 1] + haversine(pl[i - 1], pl[i]);
  const lats = pl.map((p) => p[0]);
  const lons = pl.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const padLat = BUFFER_M / 111000 + 0.0002;
  const padLon = BUFFER_M / (111000 * Math.cos(38 * RAD)) + 0.0002;

  const nearestOnRoute = (lat, lon) => {
    let best = Infinity;
    let bestI = -1;
    let bestT = 0;
    for (let i = 0; i < pl.length - 1; i += 1) {
      const a = pl[i];
      const b = pl[i + 1];
      if (lat < Math.min(a[0], b[0]) - padLat || lat > Math.max(a[0], b[0]) + padLat) continue;
      if (lon < Math.min(a[1], b[1]) - padLon || lon > Math.max(a[1], b[1]) + padLon) continue;
      const ab = metersVector(a[0], a[1], b[0], b[1]);
      const ac = metersVector(a[0], a[1], lat, lon);
      const len2 = ab[0] * ab[0] + ab[1] * ab[1];
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (ab[0] * ac[0] + ab[1] * ac[1]) / len2));
      const d = Math.hypot(ac[0] - ab[0] * t, ac[1] - ab[1] * t);
      if (d < best) {
        best = d;
        bestI = i;
        bestT = t;
      }
    }
    return { best, bestI, bestT };
  };

  // 노선 정차지·경유지 이름과 경로상 위치(방향 표기 대조용)
  const nodes = (dir === 'up' ? routeData.upStops : routeData.downStops)
    .filter((n) => n.kind !== 'virtual')
    .map((n) => {
      const r = nearestOnRoute(n.lat, n.lng);
      return { name: cleanName(n.name), distanceM: r.bestI >= 0 ? cum[r.bestI] + (cum[r.bestI + 1] - cum[r.bestI]) * r.bestT : null };
    })
    .filter((n) => n.name.length >= 3 && n.distanceM !== null);

  // 구간별 주행 도로명(고속도로 판별용) — 도로명이 있는 maneuver 지점부터 다음 maneuver 전까지 유효
  const mans = routeJson.maneuvers || [];
  const roadSegs = [];
  for (let i = 0; i < mans.length; i += 1) {
    if (!mans[i].streetName) continue;
    const name = primaryRoad(mans[i].streetName);
    if (!name || /^\d+$/.test(name)) continue;
    const end = i + 1 < mans.length ? mans[i + 1].distanceM : Infinity;
    roadSegs.push({ start: mans[i].distanceM, end, r: name });
  }
  const activeRoad = (d) => {
    const seg = roadSegs.find((s) => d >= s.start && d < s.end);
    return seg ? seg.r : '';
  };

  const findNode = (tok) =>
    nodes.find((n) => n.name.includes(tok) || tok.includes(n.name)) || null;

  const routeId = `${routeData.routeNumber}-${dir}`;
  const restoreIds = new Set(RESTORE_CAMERA_IDS[routeId] ?? []);
  const excludeIds = new Set(EXCLUDE_CAMERA_IDS[routeId] ?? []);
  const out = [];
  for (const c of cameras) {
    const camLat = Number(c.LATITUDE);
    const camLon = Number(c.LONGITUDE);
    if (camLat < minLat - padLat || camLat > maxLat + padLat || camLon < minLon - padLon || camLon > maxLon + padLon) continue;

    const camId = String(c.MNLSS_REGLT_CAMERA_MANAGE_NO ?? '');
    if (excludeIds.has(camId)) continue;
    const isRestore = restoreIds.has(camId);
    const { best, bestI, bestT } = nearestOnRoute(camLat, camLon);
    if (bestI < 0 || best > (isRestore ? RESTORE_MAX_OFFSET_M : BUFFER_M)) continue;

    // 진행 방향 기준 좌우 오프셋(양수 = 오른쪽)
    const a = pl[bestI];
    const b = pl[bestI + 1];
    const [vx, vy] = metersVector(a[0], a[1], b[0], b[1]);
    const [wx, wy] = metersVector(a[0], a[1], camLat, camLon);
    const vLen = Math.hypot(vx, vy) || 1;
    const lateral = -(vx * wy - vy * wx) / vLen;
    if (!isRestore && lateral < MIN_LATERAL_M) continue;

    const distanceM = Math.round(cum[bestI] + (cum[bestI + 1] - cum[bestI]) * bestT);
    const itlpc = String(c.ITLPC || '');

    // ③ "(A→B)" 표기가 경로 진행 순서와 반대면 반대 방향 카메라
    const arrow = parseArrow(itlpc);
    if (arrow) {
      const nodeL = findNode(arrow.left);
      const nodeR = findNode(arrow.right);
      if (nodeL && nodeR && nodeL.distanceM !== nodeR.distanceM) {
        if (nodeR.distanceM < nodeL.distanceM) continue;
      }
    }
    // ④ 서울/인천 방향 표기
    if (dir === 'down' && itlpc.includes('서울방향')) continue;
    if (dir === 'up' && itlpc.includes('인천방향')) continue;

    const sectionPosRaw0 = normReglt(c.REGLT_SCTN_LC_SE);
    const sectionLenRaw0 = Number(String(c.OVRSPD_REGLT_SCTN_LT ?? '').trim());
    const sectionLen0 = Number.isFinite(sectionLenRaw0) && sectionLenRaw0 > 0 ? sectionLenRaw0 : null;
    // 경찰청 표준데이터의 구간단속 행은 REGLT_SE='99'(기타) + 구간길이·시점/종점(1/2)으로 들어온다.
    const sectionBy99 = String(c.REGLT_SE ?? '').trim() === '99' && sectionLen0 !== null && (sectionPosRaw0 === '1' || sectionPosRaw0 === '2');
    let type = classify(c.REGLT_SE);
    if (!type && !sectionBy99) continue;
    if (sectionBy99) type = 'section';
    // 구간단속은 원천의 구간 길이·시점/종점(1/2)이 확인될 때만 인정한다.
    // ITLPC 문자열에 '구간단속'이 있다는 이유만으로 일반(통행위반·신호·과속) 단속을 구간단속으로 덮어쓰지 않는다.
    const sectionPosRaw = sectionPosRaw0;
    const sectionLengthM = sectionLen0;
    const isSection =
      type === 'section' ||
      ((type === 'speed' || type === 'speed_signal') &&
        sectionLengthM !== null &&
        (sectionPosRaw === '1' || sectionPosRaw === '2'));
    let sectionPos = null;
    if (isSection) {
      sectionPos =
        sectionPosRaw === '1'
          ? 'start'
          : sectionPosRaw === '2'
            ? 'end'
            : itlpc.includes('종점')
              ? 'end'
              : itlpc.includes('시점')
                ? 'start'
                : null;
    }

    // ⑤ 고속도로 주행 구간에서 표면도로 카메라 제외
    const road = activeRoad(distanceM);
    const camRoad = squash(c.ROAD_ROUTE_NM);
    if (road && road.includes('고속도로') && camRoad && !squash(road).includes(camRoad) && !camRoad.includes(squash(road))) {
      continue;
    }

    const speedRaw = Number(String(c.LMTT_VE ?? '').trim());
    const speedLimit = Number.isFinite(speedRaw) && speedRaw > 0 ? speedRaw : null;

    const finalType = isSection ? 'section' : type;
    out.push({
      _section99: sectionBy99,
      id: String(c.MNLSS_REGLT_CAMERA_MANAGE_NO ?? ''),
      lat: Number(camLat.toFixed(6)),
      lon: Number(camLon.toFixed(6)),
      distanceM,
      offsetM: Math.round(best * 10) / 10,
      lateralM: Math.round(lateral * 10) / 10,
      type: finalType,
      label: LABEL[finalType],
      speedLimit,
      sectionLengthM: isSection ? sectionLengthM : null,
      sectionPos: isSection ? (sectionPosRaw === '1' ? 'start' : sectionPosRaw === '2' ? 'end' : sectionPos) : null,
      roadName: c.ROAD_ROUTE_NM || '',
      roadDir: normReglt(c.ROAD_ROUTE_DRC) || '',
      location: itlpc,
      agency: c.INSTITUTION_NM || '',
      refDate: c.REFERENCE_DATE || '',
    });
  }
  // ⑤b 구간단속(99)은 같은 도로·같은 구간길이의 시점·종점이 모두 경로에 잡힌 경우만 유지
  const pairCounts = new Map();
  for (const cam of out) {
    if (!cam._section99 || cam.type !== 'section') continue;
    const key = `${squash(cam.roadName)}|${cam.sectionLengthM}`;
    const cnt = pairCounts.get(key) ?? { start: 0, end: 0 };
    if (cam.sectionPos === 'start') cnt.start += 1;
    if (cam.sectionPos === 'end') cnt.end += 1;
    pairCounts.set(key, cnt);
  }
  const paired = out.filter((cam) => {
    if (!cam._section99 || cam.type !== 'section') return true;
    const cnt = pairCounts.get(`${squash(cam.roadName)}|${cam.sectionLengthM}`);
    return Boolean(cnt && cnt.start > 0 && cnt.end > 0);
  });
  paired.forEach((cam) => delete cam._section99);
  paired.sort((x, y) => x.distanceM - y.distanceM || x.offsetM - y.offsetM);
  // ⑥ 같은 지점·같은 종류(차로별 카메라) 병합
  const merged = [];
  for (const cam of paired) {
    const prev = merged[merged.length - 1];
    if (prev && cam.distanceM - prev.distanceM <= 60 && cam.type === prev.type) continue;
    merged.push(cam);
  }
  return merged;
}

function main() {
  const { rows, dedup } = loadSource();
  // 구간단속 행은 경찰청 표준데이터에서 REGLT_SE='99'(기타) + 구간길이·시점/종점으로 표기된다.
  const isSection99Row = (r) =>
    String(r.REGLT_SE ?? '').trim() === '99' &&
    Number(String(r.OVRSPD_REGLT_SCTN_LT ?? '').trim()) > 0 &&
    ['1', '2'].includes(normReglt(r.REGLT_SCTN_LC_SE));
  const kept = dedup.filter((r) => classify(r.REGLT_SE) || isSection99Row(r));
  console.log(`원천 ${rows.length}행 → 관리번호+좌표 중복 제거 ${dedup.length}개 → 단속구분(1·2·1+2·3)+구간단속(99) 유지 ${kept.length}개`);

  const ROUTES_DATA = loadRoutes();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const summary = [];
  for (const rn of ROUTES) {
    const routeKey = Object.keys(ROUTES_DATA).find((k) => ROUTES_DATA[k].routeNumber === rn);
    for (const dir of DIRS) {
      const routeJson = JSON.parse(fs.readFileSync(path.join(NAV_DIR, `${rn}-${dir}.json`), 'utf-8'));
      const cams = extractForRoute(routeJson, ROUTES_DATA[routeKey], dir, kept);
      // 기준일은 경찰청 표준데이터 기준(현장 제보 보강 카메라의 날짜는 제외)
      const dates = cams.map((c) => c.refDate).filter(Boolean).sort();
      const dataDate = dates.length ? dates[dates.length - 1] : null;
      const extras = EXTRA_CAMERAS[`${rn}-${dir}`] ?? [];
      if (extras.length) {
        // 현장 제보 보강 카메라도 바뀐 노선 폴리라인 기준으로 거리·오프셋을 다시 계산한다.
        const pl = routeJson.polyline;
        const cum = [0];
        for (let i = 1; i < pl.length; i += 1) cum[i] = cum[i - 1] + haversine(pl[i - 1], pl[i]);
        const recomputed = extras.map((c) => {
          let best = Infinity;
          let bestI = -1;
          let bestT = 0;
          for (let i = 0; i < pl.length - 1; i += 1) {
            const a = pl[i];
            const b = pl[i + 1];
            const [vx, vy] = metersVector(a[0], a[1], b[0], b[1]);
            const [wx, wy] = metersVector(a[0], a[1], c.lat, c.lon);
            const len2 = vx * vx + vy * vy;
            const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (vx * wx + vy * wy) / len2));
            const d = Math.hypot(wx - vx * t, wy - vy * t);
            if (d < best) {
              best = d;
              bestI = i;
              bestT = t;
            }
          }
          if (bestI < 0) return { ...c };
          const a = pl[bestI];
          const b = pl[bestI + 1];
          const [vx, vy] = metersVector(a[0], a[1], b[0], b[1]);
          const [wx, wy] = metersVector(a[0], a[1], c.lat, c.lon);
          const vLen = Math.hypot(vx, vy) || 1;
          const lateral = -(vx * wy - vy * wx) / vLen;
          return {
            ...c,
            distanceM: Math.round(cum[bestI] + (cum[bestI + 1] - cum[bestI]) * bestT),
            offsetM: Math.round(best * 10) / 10,
            lateralM: Math.round(lateral * 10) / 10,
          };
        });
        cams.push(...recomputed);
        cams.sort((x, y) => x.distanceM - y.distanceM || x.offsetM - y.offsetM);
      }
      const out = {
        route: rn,
        direction: dir,
        source: '전국무인교통단속카메라표준데이터 (경찰청, 공공데이터포털 15028200)',
        sourceUrl: 'https://www.data.go.kr/data/15028200/standard.do',
        dataDate,
        bufferM: OUTPUT_BUFFER_M,
        minLateralM: OUTPUT_MIN_LATERAL_M,
        generatedAt: new Date().toISOString(),
        cameras: cams,
      };
      fs.writeFileSync(path.join(OUT_DIR, `${rn}-${dir}.json`), JSON.stringify(out));
      const byLabel = {};
      cams.forEach((c) => (byLabel[c.label] = (byLabel[c.label] || 0) + 1));
      summary.push({ id: `${rn}-${dir}`, total: cams.length, dataDate, byLabel });
      console.log(`${rn}-${dir}: ${cams.length}대 · 기준일 ${dataDate} · ${JSON.stringify(byLabel)}`);
    }
  }
  fs.writeFileSync(
    path.join(OUT_DIR, 'summary.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), sourceRows: rows.length, routes: summary }, null, 2),
  );
}

main();
