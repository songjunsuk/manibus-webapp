#!/usr/bin/env node
/**
 * 교행(반대편 차량) 안내용 '빨간 노선 경로선 겹침 구간' 사전 계산 스크립트 (sw v57)
 *
 * 마니버스 4개 노선(1000·1400·1500·9500) × 상·하행 8개 경로 폴리라인
 * (public/routes-nav/{노선번호}-{up|down}.json)에서 서로 '마주 오는 방향'끼리
 * 실제 같은 도로 복도로 겹치는 구간을 뽑아 정적 JSON 으로 저장한다.
 *
 * - 기준: 상대 경로선 표본(10m 간격)을 내 경로선에 투영한 거리 <= 45m
 *         + 두 경로선의 진행 방향 벡터 dot < 0.2 (마주 오는 방향)
 *         ※ 8개 경로 상·하행 같은 도로의 반대 차로 경로선 간격 실측 20~45m (중앙값 ~36m)
 * - 같은 노선: 반대 방향(up ↔ down) 조합만 비교한다(같은 방향 차량은 교행 대상이 아니다).
 * - 다른 노선: [sw v57] up/down 라벨 조건을 걸지 않는다. 노선마다 상·하행 이름 정의가 달라
 *   (9500-down ↔ 1500-down, 9500-up ↔ 1500-up 처럼 같은 라벨이 실제로는 정면 교행인 계산동 구간)
 *   라벨로 거르면 통째로 누락된다. 다른 노선 조합은 라벨과 무관하게 전부(8×6=48개 방향쌍)
 *   실제 거리 <= 45m + 실제 진행 방향 dot < 0.2 조건만으로 판정한다.
 * - 짧은 틈(<= 150m)은 이어 붙이고(gapMerge), 300m 미만 조각(교차로·IC 진출입 스침)은 버린다.
 * - 출력: public/routes-nav/oncoming-overlaps.json
 *   {
 *     version, generatedAt, thresholdM, crossMaxDot, gapMergeM, minLenM, sampleStepM,
 *     anchors: { '9500-up': [노드별 내 경로선상 거리(m), ...], ... },
 *     pairs: {
 *       '9500-up': {
 *         '9500-down': [[b0, b1, a0, a1], ...],   // b = 상대(B) 경로선상 구간, a = 내(A) 경로선상 구간(m)
 *         '1400-down': [...],
 *       }, ...
 *     }
 *   }
 *   · 런타임에서는 상대 차량의 legFrac(정류장 누적 직선거리 비율)을 anchors 로 상대 경로선상 거리 dB 로 바꾼 뒤,
 *     pairs[내노선-내방향][상대노선-상대방향] 의 [b0,b1] 안에 있는지로 같은 도로 복도 위 교행인지 판정한다.
 *
 * 실행: node scripts/build-oncoming-overlaps.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAV_DIR = path.join(ROOT, 'public', 'routes-nav');
const OUT_PATH = path.join(NAV_DIR, 'oncoming-overlaps.json');

const ROUTES_NUM = ['1000', '1400', '1500', '9500'];
const DIRS = ['up', 'down'];

/** 같은 도로 반대 차로 경로선 허용 간격(m) — 실측 분포(20~44m)와 옆길 분리 기준으로 45m */
const THRESHOLD_M = 45;
/** 마주 오는 방향 판정 dot 상한 (oncoming.ts ONCOMING_CROSS_MAX_DOT 와 동일) */
const CROSS_MAX_DOT = 0.2;
/** 반대 차로 간격이 순간적으로 45m 를 살짝 넘는 미세 틈을 이어 붙이는 최대 간격(m) */
const GAP_MERGE_M = 150;
/** 교차로·고가 교차처럼 잠깐 스치는 조각을 버리기 위한 최소 겹침 길이(m) */
const MIN_LEN_M = 300;
/** 상대 경로선 표본 간격(m) */
const SAMPLE_STEP_M = 10;

const RAD = Math.PI / 180;
const EARTH_R = 6371000;

function haversine(a, b) {
  const la1 = a[0] * RAD;
  const la2 = b[0] * RAD;
  const dla = (b[0] - a[0]) * RAD;
  const dlo = (b[1] - a[1]) * RAD;
  const s = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(s));
}

function cumulative(poly) {
  const c = [0];
  for (let i = 1; i < poly.length; i += 1) c.push(c[i - 1] + haversine(poly[i - 1], poly[i]));
  return c;
}

/** 점 p 를 폴리라인 A 에 투영: { offset, dM, segIdx, heading:[동,북] } */
function projectToPolyline(p, A, cA, fromSeg = 1) {
  const kx = Math.cos(p[0] * RAD) * RAD * EARTH_R;
  const ky = RAD * EARTH_R;
  const px = p[1] * kx;
  const py = p[0] * ky;
  let best = { offset: Infinity, dM: 0, segIdx: fromSeg, heading: [1, 0] };
  for (let i = Math.max(1, fromSeg); i < A.length; i += 1) {
    const ax = A[i - 1][1] * kx;
    const ay = A[i - 1][0] * ky;
    const bx = A[i][1] * kx;
    const by = A[i][0] * ky;
    const vx = bx - ax;
    const vy = by - ay;
    const L2 = vx * vx + vy * vy;
    let t = L2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = px - (ax + vx * t);
    const dy = py - (ay + vy * t);
    const offset = Math.hypot(dx, dy);
    if (offset < best.offset) {
      const hl = Math.hypot(vx, vy) || 1;
      best = {
        offset,
        dM: cA[i - 1] + (cA[i] - cA[i - 1]) * t,
        segIdx: i,
        heading: [vx / hl, vy / hl],
      };
    }
  }
  return best;
}

/** 폴리라인을 step(m) 간격으로 표본화: [{ d, p, h }] (h = 진행 방향 단위벡터 [동,북]) */
function samplePolyline(poly, step) {
  const c = cumulative(poly);
  const total = c[c.length - 1];
  const out = [];
  let j = 1;
  const push = (d) => {
    while (j < poly.length - 1 && c[j] < d) j += 1;
    const seg = c[j] - c[j - 1];
    const t = seg > 0 ? (d - c[j - 1]) / seg : 0;
    const p = [
      poly[j - 1][0] + (poly[j][0] - poly[j - 1][0]) * t,
      poly[j - 1][1] + (poly[j][1] - poly[j - 1][1]) * t,
    ];
    const hx = (poly[j][1] - poly[j - 1][1]) * Math.cos(p[0] * RAD);
    const hy = poly[j][0] - poly[j - 1][0];
    const hl = Math.hypot(hx, hy) || 1;
    out.push({ d, p, h: [hx / hl, hy / hl] });
  };
  for (let d = 0; d < total; d += step) push(d);
  push(total);
  return out;
}

/** src/data/routes.ts 의 ROUTES 객체를 그대로 읽어 온다 (build-nav-routes.mjs 와 같은 방식). */
function loadRoutesData() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'data', 'routes.ts'), 'utf-8');
  const start = src.indexOf('export const ROUTES');
  const body = src
    .slice(start)
    .replace(/export const ROUTES\s*:\s*Record<RouteName,\s*RouteData>\s*=/, 'const ROUTES =')
    .replace(/export const /g, 'const ');
  return new Function(`${body}\nreturn ROUTES;`)();
}

function loadPolyline(num, dir) {
  const json = JSON.parse(fs.readFileSync(path.join(NAV_DIR, `${num}-${dir}.json`), 'utf-8'));
  if (!json || !Array.isArray(json.polyline) || json.polyline.length < 2) {
    throw new Error(`${num}-${dir}.json 폴리라인이 없습니다`);
  }
  return json.polyline;
}

/** 정류장·경유 노드 목록 → 내 경로선상 거리(m) 앵커 (단조 증가하도록 순서 제약 투영) */
function buildAnchors(stops, poly, cum) {
  const anchors = [];
  let fromSeg = 1;
  let prev = 0;
  for (const stop of stops) {
    const pr = projectToPolyline([stop.lat, stop.lng], poly, cum, fromSeg);
    let d = Math.round(pr.dM);
    if (d < prev) d = prev;
    anchors.push(d);
    prev = d;
    fromSeg = Math.max(1, pr.segIdx);
  }
  return anchors;
}

/**
 * A(내 경로) 기준 B(상대 경로)의 겹침 구간 계산.
 * B 를 10m 간격으로 표본화해 A 에 투영: offset <= THRESHOLD && dot < CROSS_MAX_DOT 인 표본을 모아
 * B 경로선상 구간 [b0,b1] 과 대응하는 A 경로선상 범위 [a0,a1] 을 돌려준다.
 */
function computePairOverlaps(A, cA, B) {
  const samples = samplePolyline(B, SAMPLE_STEP_M);
  const runs = [];
  let cur = null;
  for (const s of samples) {
    const pr = projectToPolyline(s.p, A, cA);
    const dot = s.h[0] * pr.heading[0] + s.h[1] * pr.heading[1];
    const ok = pr.offset <= THRESHOLD_M && dot < CROSS_MAX_DOT;
    if (ok) {
      if (!cur) {
        cur = { b0: s.d, b1: s.d, aMin: pr.dM, aMax: pr.dM };
      } else {
        cur.b1 = s.d;
        cur.aMin = Math.min(cur.aMin, pr.dM);
        cur.aMax = Math.max(cur.aMax, pr.dM);
      }
    } else if (cur && s.d - cur.b1 > GAP_MERGE_M) {
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) runs.push(cur);
  return runs
    .filter((r) => r.b1 - r.b0 >= MIN_LEN_M)
    .map((r) => [Math.round(r.b0), Math.round(r.b1), Math.round(r.aMin), Math.round(r.aMax)]);
}

// ── 실행 ────────────────────────────────────────────────────────────────
const ROUTES = loadRoutesData();
const poly = {};
const cum = {};
for (const num of ROUTES_NUM) {
  for (const dir of DIRS) {
    const key = `${num}-${dir}`;
    poly[key] = loadPolyline(num, dir);
    cum[key] = cumulative(poly[key]);
  }
}

const anchors = {};
for (const num of ROUTES_NUM) {
  const routeData = ROUTES[`${num}번`];
  if (!routeData) throw new Error(`ROUTES 에 ${num}번 이 없습니다`);
  for (const dir of DIRS) {
    const key = `${num}-${dir}`;
    const stops = dir === 'up' ? routeData.upStops : routeData.downStops;
    const arr = buildAnchors(stops, poly[key], cum[key]);
    anchors[key] = arr;
    const total = Math.round(cum[key][cum[key].length - 1]);
    console.log(
      `anchor ${key}: nodes ${arr.length}, first ${arr[0]}m, last ${arr[arr.length - 1]}m / route ${total}m`,
    );
  }
}

const pairs = {};
const summary = [];
for (const aKey of Object.keys(poly)) {
  const [numA, dirA] = aKey.split('-');
  const byOther = {};
  for (const bKey of Object.keys(poly)) {
    if (bKey === aKey) continue;
    const [numB, dirB] = bKey.split('-');
    // 같은 노선: 반대 방향(up ↔ down) 조합만 — 같은 방향 차량은 교행 대상이 아니다.
    // 다른 노선: [sw v57] up/down 라벨 조건 제거 — 노선마다 라벨 정의가 달라 같은 라벨(up↔up, down↔down)도
    //   실제로는 정면 교행일 수 있다. 라벨로 거르지 않고 실제 거리(<=45m)·실제 진행 방향(dot < 0.2)만 본다.
    if (numA === numB && dirB === dirA) continue;
    const intervals = computePairOverlaps(poly[aKey], cum[aKey], poly[bKey]);
    if (intervals.length === 0) continue;
    byOther[bKey] = intervals;
    const lenB = intervals.reduce((s, [b0, b1]) => s + (b1 - b0), 0);
    const lenA = intervals.reduce((s, [, , a0, a1]) => s + (a1 - a0), 0);
    summary.push({ from: aKey, other: bKey, segments: intervals.length, lenA, lenB });
  }
  if (Object.keys(byOther).length > 0) pairs[aKey] = byOther;
}

const out = {
  version: 1,
  generatedAt: new Date().toISOString(),
  thresholdM: THRESHOLD_M,
  crossMaxDot: CROSS_MAX_DOT,
  gapMergeM: GAP_MERGE_M,
  minLenM: MIN_LEN_M,
  sampleStepM: SAMPLE_STEP_M,
  anchors,
  pairs,
};
fs.writeFileSync(OUT_PATH, JSON.stringify(out));

console.log('\n== pair overlap summary (m, 기준: 내 경로선 a 구간 / 상대 경로선 b 구간) ==');
const sameLabelPairs = summary.filter((s) => {
  const [, dirA] = s.from.split('-');
  const [numA] = s.from.split('-');
  const [numB, dirB] = s.other.split('-');
  return numA !== numB && dirA === dirB;
});
console.log(`\n== 다른 노선 동일 라벨(up↔up / down↔down)로 잡힌 쌍: ${sameLabelPairs.length}개 ==`);
for (const r of sameLabelPairs) {
  console.log(`  ${r.from} ↔ ${r.other}: ${r.lenA}m / ${r.segments}seg ${JSON.stringify(pairs[r.from][r.other])}`);
}
for (const aKey of Object.keys(poly)) {
  const rows = summary.filter((s) => s.from === aKey);
  const total = rows.reduce((s, r) => s + r.lenA, 0);
  console.log(
    `${aKey}: total ${total}m | ` +
      rows.map((r) => `${r.other} ${r.lenA}m/${r.segments}seg`).join(' · '),
  );
}
console.log(`\n→ ${path.relative(ROOT, OUT_PATH)} (${(fs.statSync(OUT_PATH).size / 1024).toFixed(1)} KB)`);
