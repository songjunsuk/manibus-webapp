// 관리자 민원 조회 (무정차 검색) · 배차표 정류장 예상 통과 시각·유력 기사·차량 후보 단위 테스트 (sw v56)
// 실행: npm run test:complaint-lookup  (node scripts/test-complaint-lookup.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-complaint');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/complaintLookup.ts')}';`,
    `export { collectRouteTrips } from '${join('src/lib/activeBuses.ts')}';`,
    `export { ROUTES } from '${join('src/data/routes.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { ROUTE_DISPLAY_ORDER } from '${join('src/types/index.ts')}';`,
    `export { haversineMeters } from '${join('src/lib/geo.ts')}';`,
  ].join('\n'),
);

await build({
  entryPoints: [entryFile],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outFile).href);
const {
  searchComplaintStops,
  lookupComplaintCandidates,
  findComplaintReplacement,
  complaintDiffText,
  estimatePassMinutes,
  stopDistanceRatio,
  formatScheduleMinute,
  alignTargetToEstimate,
  directionLabelOf,
  complaintRouteNumber,
  collectRouteTrips,
  ROUTES,
  SEED_DISPATCH,
  ROUTE_DISPLAY_ORDER,
  haversineMeters,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const dayKey = '2026-12-31';
const day = SEED_DISPATCH.dates.find((d) => d.key === dayKey);
const ROUTE_NUMS = ['1000', '1400', '1500', '9500'];

// ── 1. 정류장 검색 (부분 일치 · 방향 구분 · 노선 필터 · 정차 정류장만) ──
{
  const hongdae = searchComplaintStops('전체', '홍대');
  check(
    '1-1 정류장 부분 일치 검색: "홍대" → 3개 노선(1000·1400·1500) 상·하행 홍대입구역 6건',
    hongdae.length === 6 && hongdae.every((o) => o.name.includes('홍대입구')) &&
      hongdae.map((o) => `${o.routeNumber}-${o.direction}`).join(',') === '1000-up,1000-down,1400-up,1400-down,1500-up,1500-down',
    hongdae.map((o) => o.label).join(' | '),
  );
  const upDown = searchComplaintStops('1000', '홍대');
  check(
    '1-2 방향 구분: 상행·하행을 각각 별도 칩으로 (라벨에 노선번호·방향 포함)',
    upDown.length === 2 && upDown[0].direction === 'up' && upDown[0].directionLabel === '상행' &&
      upDown[1].direction === 'down' && upDown[1].directionLabel === '하행' &&
      upDown[0].label === '1000번 상행 · 홍대입구역' && upDown[1].label === '1000번 하행 · 홍대입구역' &&
      directionLabelOf('up') === '상행' && directionLabelOf('down') === '하행',
    upDown.map((o) => o.label).join(' / '),
  );
  const allStops = searchComplaintStops('전체', '역');
  const orderIdx = allStops.map((o) => ROUTE_NUMS.indexOf(o.routeNumber));
  check(
    '1-3 노선 순서 통일(1000→1400→1500→9500): 전체 검색 결과도 노선 오름차순 · 필터 "9500"은 9500번만',
    allStops.length > 0 && orderIdx.every((v, i) => i === 0 || v >= orderIdx[i - 1]) &&
      searchComplaintStops('9500', '역').every((o) => o.routeNumber === '9500') &&
      searchComplaintStops('9500번', '역').every((o) => o.routeNumber === '9500') &&
      ROUTE_DISPLAY_ORDER.map((r) => r.replace('번', '')).join(',') === ROUTE_NUMS.join(','),
    `${allStops.length}건 · ${[...new Set(allStops.map((o) => o.routeNumber))].join('→')}`,
  );
  check(
    '1-4 빈 검색어 → 결과 없음 · 없는 이름 → 없음 · 미정차 경유 노드(신월IC 미정차)는 정류장 검색에서 제외',
    searchComplaintStops('전체', '').length === 0 && searchComplaintStops('전체', '   ').length === 0 &&
      searchComplaintStops('전체', '없는정류장xyz').length === 0 &&
      searchComplaintStops('전체', '신월IC').length === 0 &&
      searchComplaintStops('전체', '가상').length === 0,
    `신월IC=${searchComplaintStops('전체', '신월IC').length} 가상=${searchComplaintStops('전체', '가상').length}`,
  );
  check(
    '1-5 검색 결과 상한(기본 40건·limit 인자) · 공백 무시 부분 일치("홍대 입구" → 홍대입구역)',
    searchComplaintStops('전체', '역').length <= 40 && searchComplaintStops('전체', '역', 3).length === 3 &&
      searchComplaintStops('전체', '홍대 입구').length === 6,
    `${searchComplaintStops('전체', '역').length}건 / limit3=${searchComplaintStops('전체', '역', 3).length}`,
  );
}

// ── 2. 예상 통과 시각 계산 (정류장 누적 거리 비율 · 상/하행 구간) ──────
{
  const trip = { seq: '01', car: '4560호', driver: '홍길동', shift: '오전', label: '1회차', start: 300, upArrive: 360, downStart: 390, end: 450 };
  check(
    '2-1 합성 회차: 상행 비율 0.5 → 05:30 · 하행 비율 0.25 → 06:45 (구간 출발~도착 선형 보간)',
    estimatePassMinutes(trip, 'up', 0.5) === 330 && estimatePassMinutes(trip, 'down', 0.25) === 405 &&
      estimatePassMinutes(trip, 'up', 0) === 300 && estimatePassMinutes(trip, 'up', 1) === 360 &&
      estimatePassMinutes(trip, 'down', 0) === 390 && estimatePassMinutes(trip, 'down', 1) === 450 &&
      estimatePassMinutes({ ...trip, upArrive: 300 }, 'up', 0.5) === null,
    `up0.5=${estimatePassMinutes(trip, 'up', 0.5)} down0.25=${estimatePassMinutes(trip, 'down', 0.25)}`,
  );
  check(
    '2-2 시각 표기·자정 넘김 보정: 1470분 → "24:30" · 03:00 vs 24:30 차이(30분=00:30) → target 1470 선택',
    formatScheduleMinute(1470) === '24:30' && formatScheduleMinute(300) === '05:00' && formatScheduleMinute(0) === '00:00' &&
      alignTargetToEstimate(1470, 30) === 1470 && alignTargetToEstimate(330, 30) === 30 &&
      alignTargetToEstimate(1470, 1420) === 1420,
    `${formatScheduleMinute(1470)} / align=${alignTargetToEstimate(1470, 30)}`,
  );
  const stops = ROUTES['1000번'].upStops;
  const idxMid = stops.findIndex((s) => s.name.includes('신월IC'));
  const ratioMid = stopDistanceRatio(stops, idxMid);
  const trips = collectRouteTrips(day, '1000번');
  const t0 = trips[0];
  // 수동 계산: 신월IC 노드까지 누적 직선거리 / 노선 전체 누적 직선거리 비율
  const cumTo = (list, idx) => {
    let s = 0;
    for (let i = 1; i <= idx; i += 1) s += haversineMeters(list[i - 1], list[i]);
    return s;
  };
  const totalDist = cumTo(stops, stops.length - 1);
  const manualRatio = cumTo(stops, idxMid) / totalDist;
  const expected = Math.round(t0.start + manualRatio * (t0.upArrive - t0.start));
  check(
    '2-3 실제 1000번 신월IC 노드: 누적 거리 비율(0~1) · 회차 구간(start~upArrive) 기반 예상 통과 시각 = 수동 계산과 일치',
    ratioMid !== null && ratioMid > 0 && ratioMid < 1 && Math.abs(ratioMid - manualRatio) < 1e-9 &&
      estimatePassMinutes(t0, 'up', ratioMid) === expected &&
      expected >= t0.start && expected <= t0.upArrive,
    `ratio=${ratioMid === null ? 'null' : ratioMid.toFixed(4)} est=${expected} (${formatScheduleMinute(expected)})`,
  );
  // 같은 회차에서 정류장 순번이 뒤일수록 예상 통과 시각이 늦다 (상행·하행 모두)
  const upRatios = [0, 3, 7, 11, stops.length - 1].map((i) => estimatePassMinutes(t0, 'up', stopDistanceRatio(stops, i)));
  const downStops = ROUTES['1000번'].downStops;
  const tDown = trips.find((t) => t.downStart > t.upArrive) || trips[0];
  const downRatios = [0, 2, 6, 10, downStops.length - 1].map((i) => estimatePassMinutes(tDown, 'down', stopDistanceRatio(downStops, i)));
  check(
    '2-4 정류장 순번이 뒤일수록 예상 통과 시각이 늦다 (상행·하행 · 양끝은 구간 출발/도착 시각)',
    upRatios.every((v, i) => v !== null && (i === 0 || v >= upRatios[i - 1])) &&
      upRatios[0] === t0.start && upRatios[upRatios.length - 1] === t0.upArrive &&
      downRatios.every((v, i) => v !== null && (i === 0 || v >= downRatios[i - 1])) &&
      downRatios[0] === tDown.downStart && downRatios[downRatios.length - 1] === tDown.end,
    `up ${upRatios.join('→')} / down ${downRatios.join('→')}`,
  );
}

// ── 3. 후보 정렬 · ±30분 필터 · ±60분 · 가장 가까운 후보 · 자정 넘김 ──
{
  const opt1400 = searchComplaintStops('1400', '합정').find((o) => o.direction === 'up');
  const base = { day, route: opt1400.route, direction: opt1400.direction, stopIndex: opt1400.stopIndex };
  const target = 15 * 60 + 30; // 15:30
  const res = lookupComplaintCandidates({ ...base, targetMinutes: target });
  check(
    '3-1 |diffMin| 오름차순 정렬 · 기본 ±30분 이내만 후보로 (모드 within30)',
    res.mode === 'within30' && res.windowMin === 30 && res.candidates.length > 0 &&
      res.candidates.every((c) => Math.abs(c.diffMin) <= 30) &&
      res.candidates.every((c, i) => i === 0 || Math.abs(c.diffMin) >= Math.abs(res.candidates[i - 1].diffMin)) &&
      res.all.length >= res.candidates.length &&
      res.all.every((c, i) => i === 0 || Math.abs(c.diffMin) >= Math.abs(res.all[i - 1].diffMin)),
    `cands=${res.candidates.length} all=${res.all.length} best ${res.candidates[0]?.driver} ${res.candidates[0]?.car} ${res.candidates[0]?.estLabel} ${res.candidates[0]?.diffMin}분`,
  );
  const best = res.candidates[0];
  check(
    '3-2 결과 항목 필드 완비: 노선·차량번호·기사명·근무·순번·회차명·방향·출발~종점·예상 통과·차이(분)',
    Boolean(best) && best.route === '1400번' && best.routeNumber === '1400' && /^\d+호$/.test(best.car) && best.driver.length > 0 &&
      ['오전', '오후'].includes(best.shift) && /^\d+$/.test(best.seq) && /회차/.test(best.tripLabel) &&
      best.direction === 'up' && best.directionLabel === '상행' &&
      /^\d{2}:\d{2}$/.test(best.departLabel) && /^\d{2}:\d{2}$/.test(best.arriveLabel) &&
      /^\d{2}:\d{2}$/.test(best.estLabel) && best.diffMin === best.estMin - target &&
      best.estLabel === formatScheduleMinute(best.estMin),
    best ? `${best.route} ${best.shift} ${best.seq}번 ${best.tripLabel} ${best.departLabel}~${best.arriveLabel} 통과 ${best.estLabel} (${best.diffMin}분)` : 'none',
  );
  // 부호 의미: 민원 시각보다 예상 통과가 10분 뒤 → diffMin +10 "10분 후"
  const targetAfter = best.estMin - 10;
  const resSign = lookupComplaintCandidates({ ...base, targetMinutes: ((targetAfter % 1440) + 1440) % 1440 });
  const sameTrip = resSign.all.find((c) => c.seq === best.seq && c.tripLabel === best.tripLabel && c.car === best.car && c.shift === best.shift);
  check(
    '3-3 diffMin = 예상 통과 - 민원 시각: 민원보다 10분 뒤 통과 → +10("10분 후") · 문구 "N분 전/후/정각"',
    sameTrip && Math.abs(sameTrip.diffMin) <= 11 && sameTrip.diffMin > 0 &&
      complaintDiffText(10) === '10분 후' && complaintDiffText(-5) === '5분 전' && complaintDiffText(0) === '정각',
    sameTrip ? `diff=${sameTrip.diffMin} ${complaintDiffText(sameTrip.diffMin)}` : 'none',
  );
  // ±30분 이내 후보가 없고 ±60분 이내만 있는 경우 → within60
  let within60Case = null;
  for (const o of searchComplaintStops('전체', '역').slice(0, 12)) {
    const lbase = { day, route: o.route, direction: o.direction, stopIndex: o.stopIndex };
    const probe = lookupComplaintCandidates({ ...lbase, targetMinutes: 0 });
    if (probe.all.length === 0) continue;
    for (const c of probe.all.slice(0, 5)) {
      const tt = (((c.estMin + 45) % 1440) + 1440) % 1440;
      const r = lookupComplaintCandidates({ ...lbase, targetMinutes: tt });
      if (r.mode === 'within60') {
        within60Case = { o, tt, r };
        break;
      }
    }
    if (within60Case) break;
  }
  check(
    '3-4 ±30분 이내 후보 없음 → ±60분까지 확대(모드 within60 · windowMin 60 · 후보는 30분 초과 60분 이내)',
    within60Case !== null && within60Case.r.windowMin === 60 &&
      within60Case.r.candidates.every((c) => Math.abs(c.diffMin) > 30 && Math.abs(c.diffMin) <= 60) &&
      within60Case.r.all.some((c) => Math.abs(c.diffMin) > 60),
    within60Case ? `${within60Case.o.label} ${String(Math.floor(within60Case.tt / 60)).padStart(2, '0')}:${String(within60Case.tt % 60).padStart(2, '0')} → ${within60Case.r.candidates.map((c) => `${c.driver} ${c.diffMin}분`).join(', ')}` : 'not found',
  );
  // ±60분 안에도 없으면 가장 가까운 후보 3건 (nearest)
  const opt9500 = searchComplaintStops('9500', '고속터미널').find((o) => o.direction === 'up');
  const resNearest = lookupComplaintCandidates({ day, route: opt9500.route, direction: opt9500.direction, stopIndex: opt9500.stopIndex, targetMinutes: 200 });
  check(
    '3-5 ±60분 이내 후보도 없으면 가장 가까운 후보 최대 3건만 (모드 nearest · windowMin = 첫 후보와의 차이)',
    resNearest.mode === 'nearest' && resNearest.candidates.length > 0 && resNearest.candidates.length <= 3 &&
      resNearest.candidates[0].diffMin === resNearest.all[0].diffMin &&
      resNearest.windowMin === Math.abs(resNearest.candidates[0].diffMin) &&
      resNearest.candidates.every((c) => Math.abs(c.diffMin) > 60),
    `${resNearest.mode} n=${resNearest.candidates.length} 첫 후보 ${resNearest.candidates[0]?.estLabel} ${resNearest.candidates[0]?.diffMin}분`,
  );
  // 자정 넘는 야간 회차(25:40 등): 목적지 정류장에서 00:30 민원 → 날짜 보정으로 차이 0분
  const trips9500 = collectRouteTrips(day, '9500번');
  const lateTrip = trips9500.find((t) => t.end > 1440 && t.downStart <= t.end);
  let wrapOk = false;
  let wrapExtra = 'none';
  if (lateTrip) {
    const downStops = ROUTES['9500번'].downStops;
    const lastStopIdx = downStops.length - 1;
    const opts = searchComplaintStops('9500', downStops[lastStopIdx].name).filter((o) => o.direction === 'down');
    const opt = opts.find((o) => o.stopIndex === lastStopIdx) || opts[0];
    if (opt) {
      const targetWrap = lateTrip.end - 1440; // 예: 25:40 → 01:40
      const resWrap = lookupComplaintCandidates({ day, route: opt.route, direction: opt.direction, stopIndex: opt.stopIndex, targetMinutes: targetWrap, windowMin: 30 });
      const hit = resWrap.all.find((c) => c.car === lateTrip.car && c.seq === lateTrip.seq && c.tripLabel === lateTrip.label && c.shift === lateTrip.shift);
      wrapOk = Boolean(hit) && hit.estMin === lateTrip.end && hit.diffMin === 0 && hit.estLabel === formatScheduleMinute(lateTrip.end);
      wrapExtra = hit ? `${opt.label} est ${hit.estLabel} vs ${String(Math.floor(targetWrap / 60)).padStart(2, '0')}:${String(targetWrap % 60).padStart(2, '0')} → diff ${hit.diffMin}` : 'no hit';
    }
  }
  check(
    '3-6 자정 넘는 야간 회차(예: 25:40 도착): 다음 날 01:40 민원 시각을 자정 넘김 보정해 같은 회차로 매칭(차이 0분)',
    wrapOk,
    wrapExtra,
  );
}

// ── 4. 배차 없는 날짜·잘못된 입력 빈 상태 ──────────────────────────────
{
  const emptyDay = { key: '2027-02-01', label: '2/1', dow: '월', reserves: {}, spOffDuty: [], routes: {} };
  const opt = searchComplaintStops('1000', '합정').find((o) => o.direction === 'up');
  const base = { route: opt.route, direction: opt.direction, stopIndex: opt.stopIndex, targetMinutes: 600 };
  const rNoDay = lookupComplaintCandidates({ ...base, day: undefined });
  const rEmptyDay = lookupComplaintCandidates({ ...base, day: emptyDay });
  const rBadStop = lookupComplaintCandidates({ ...base, day, stopIndex: 9999 });
  const rBadStopNeg = lookupComplaintCandidates({ ...base, day, stopIndex: -1 });
  const rBadRoute = lookupComplaintCandidates({ ...base, day, route: '9999번' });
  check(
    '4-1 배차 없는 날짜(undefined·빈 routes)·잘못된 정류장 인덱스·없는 노선 → 모두 빈 결과(mode empty, 후보 0)',
    [rNoDay, rEmptyDay, rBadStop, rBadStopNeg, rBadRoute].every((r) => r.mode === 'empty' && r.candidates.length === 0 && r.all.length === 0),
    [rNoDay, rEmptyDay, rBadStop, rBadStopNeg, rBadRoute].map((r) => `${r.mode}/${r.candidates.length}`).join(' '),
  );
  const rNoTripsDay = lookupComplaintCandidates({
    ...base,
    day: { ...emptyDay, routes: { '1000번': { route: '1000번', reserve: '', offDuty: [], notes: [], shifts: {} } } },
  });
  check('4-2 그 날짜 노선에 회차가 하나도 없으면 빈 결과', rNoTripsDay.mode === 'empty' && rNoTripsDay.candidates.length === 0, rNoTripsDay.mode);
  check(
    '4-3 방향·노선 정규화 유틸: 상/하행 라벨 · 노선 숫자 추출',
    directionLabelOf('up') === '상행' && directionLabelOf('down') === '하행' &&
      complaintRouteNumber('9500번') === '9500' && complaintRouteNumber('1400') === '1400' && complaintRouteNumber('전체') === '',
  );
}

// ── 5. 대차 적용 배지 (원차/대차 · directSwap 규칙과 동일) ─────────────
{
  const mk = (over = {}) => ({
    id: 'm1',
    driver_id: 'd1',
    driver_name: '홍길동',
    car: '4516호',
    category: '정비',
    note: '',
    date: '2027-01-01',
    status: '점검 중',
    replace_car: '4590호',
    admin_note: '',
    unread_for_driver: false,
    updated_at: '2027-01-01T00:00:00Z',
    direct: true,
    ...over,
  });
  const direct = mk();
  const rOrig = findComplaintReplacement([direct], '2027-01-01', '4516호');
  const rRep = findComplaintReplacement([direct], '2027-01-01', '4590호');
  const rOtherDateOrig = findComplaintReplacement([direct], '2027-01-02', '4516호');
  const rOtherDateRep = findComplaintReplacement([direct], '2027-01-02', '4590호');
  check(
    '5-1 직접 대차(direct): 지정 날짜에 원차·대차 차량 모두 적용(원차→대차 / 대차→원차 구분) · 다른 날짜 원차는 미적용',
    rOrig && rOrig.origCar === '4516호' && rOrig.replaceCar === '4590호' && rOrig.direct === true && rOrig.appliedAs === 'orig' &&
      rRep && rRep.appliedAs === 'replace' && rOtherDateOrig === null &&
      rOtherDateRep && rOtherDateRep.appliedAs === 'replace',
    `orig=${rOrig ? rOrig.appliedAs : 'null'} rep=${rRep ? rRep.appliedAs : 'null'} other=${rOtherDateOrig ? 'hit' : 'null'}/${rOtherDateRep ? rOtherDateRep.appliedAs : 'null'}`,
  );
  const reqMaint = mk({ id: 'm2', car: '4520호', replace_car: '4577호', date: '2026-12-30', direct: false, status: '접수' });
  const doneMaint = mk({ id: 'm3', car: '4585호', replace_car: '4516호', status: '완료', direct: false });
  const rReq = findComplaintReplacement([reqMaint], '2027-01-03', '4520호');
  const rReqRep = findComplaintReplacement([reqMaint], '2027-01-03', '4577호');
  const rDone = findComplaintReplacement([doneMaint], '2027-01-03', '4585호');
  const rNoRep = findComplaintReplacement([mk({ replace_car: '' })], '2027-01-01', '4516호');
  check(
    '5-2 기사 요청 정비 대차(완료 전): 날짜 무관 원차·대차 매칭 · 완료 건·대차 없는 건·빈 목록은 제외',
    rReq && rReq.appliedAs === 'orig' && rReq.direct === false && rReqRep && rReqRep.appliedAs === 'replace' &&
      rDone === null && rNoRep === null && findComplaintReplacement(undefined, dayKey, '4516호') === null,
    `req=${rReq ? rReq.appliedAs : 'null'} rep=${rReqRep ? rReqRep.appliedAs : 'null'} done=${rDone ? 'hit' : 'null'}`,
  );
  // 실제 조회 결과에 대차 배지 연결: 첫 1000번 오전 1회차 차량을 직접 대차로 등록해 그 회차 후보에 swap 이 붙는지
  const opt = searchComplaintStops('1000', '합정').find((o) => o.direction === 'up');
  const trip = collectRouteTrips(day, '1000번')[0];
  const ratio = stopDistanceRatio(ROUTES['1000번'].upStops, opt.stopIndex);
  const est = estimatePassMinutes(trip, 'up', ratio);
  const maintenance = [mk({ id: 'm9', driver_name: trip.driver, car: trip.car, replace_car: '9999호', date: dayKey, direct: true, status: '점검 중' })];
  const res = lookupComplaintCandidates({ day, route: opt.route, direction: opt.direction, stopIndex: opt.stopIndex, targetMinutes: est % 1440, maintenance, dateKey: dayKey });
  const hit = res.all.find((c) => c.car === trip.car && c.seq === trip.seq && c.tripLabel === trip.label && c.shift === trip.shift);
  check(
    '5-3 민원 조회 결과에 그 날짜 대차 배지 연결: 해당 차량 후보에 swap(원차→대차) · 다른 후보에는 없음',
    hit && hit.swap && hit.swap.origCar === trip.car && hit.swap.replaceCar === '9999호' && hit.swap.appliedAs === 'orig' &&
      res.all.filter((c) => c.car !== trip.car).every((c) => !c.swap || c.swap.origCar === c.car),
    hit ? `${hit.driver} ${hit.car} swap=${hit.swap.origCar}→${hit.swap.replaceCar}` : 'no hit',
  );
}

// ── 6. UI · 배선 · CSS · package.json 등록 ────────────────────────────
try {
  const adminSrc = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
  const cardSrc = readFileSync(path.join(root, 'src/pages/admin/ComplaintLookupCard.tsx'), 'utf8');
  const css = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  check(
    '6-1 관리자 배차 서브탭 4칸: 전 노선 배차 | 배차 수정 | 편성 관리 | 민원 조회 · cols-4 · 세션 저장 complaint',
    adminSrc.includes('cols-4') && adminSrc.includes("sub === 'complaint'") && adminSrc.includes('민원 조회') &&
      adminSrc.includes("saved === 'edit' || saved === 'roster' || saved === 'complaint' ? saved : 'dispatch'") &&
      adminSrc.includes("from './ComplaintLookupCard'") && adminSrc.includes('<ComplaintLookupCard />'),
  );
  check(
    '6-2 민원 조회 카드 UI: 날짜 선택(배차표 등록일) · 노선 칩(전체|1000|1400|1500|9500) · 정류장 검색·선택 · 시간 입력 · 결과 카드 · 정직 안내 문구',
    cardSrc.includes('snapshot?.dispatch.dates') && cardSrc.includes('type="time"') &&
      cardSrc.includes("'전체'") && cardSrc.includes("ROUTE_DISPLAY_ORDER.map((rn) => rn.replace('번', ''))") &&
      cardSrc.includes('searchComplaintStops(routeFilter, stopQuery)') && cardSrc.includes('lookupComplaintCandidates({') &&
      cardSrc.includes('snapshot.maintenance') && cardSrc.includes('대차 적용') &&
      cardSrc.includes('배차 시간표 기준 추정치예요 (교통 상황에 따라 ±10~15분 오차 가능).') &&
      cardSrc.includes('complaint-result') && cardSrc.includes('is-best') && !/예시|가짜|mock/i.test(cardSrc),
    `card ${cardSrc.length}자`,
  );
  check(
    '6-3 CSS: 4칸 서브탭 한 줄(390px 대응) · 민원 결과/정류장 목록/대차 배지 스타일',
    /\.chip-row\.sub-tabs\.cols-4 \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/.test(css) &&
      /\.sub-tabs\.cols-4 \.chip \{[\s\S]{0,120}font-size: 12\.5px;/.test(css) &&
      /\.complaint-result\.is-best \{/.test(css) && /\.complaint-stop-option \{/.test(css) && /\.complaint-result-swap \{/.test(css),
  );
  check(
    '6-4 package.json: test:complaint-lookup 스크립트 등록',
    pkg.scripts && pkg.scripts['test:complaint-lookup'] === 'node scripts/test-complaint-lookup.mjs',
    String(pkg.scripts && pkg.scripts['test:complaint-lookup']),
  );
} catch (e) {
  check('6-0 UI·배선 검사', false, String(e));
}

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
