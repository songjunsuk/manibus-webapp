// 배차표 사진 자동 판독 · 변경 비교(diff) · DB 반영 행 변환 단위 테스트
// 실행: npm run test:parse-dispatch  (node scripts/test-parse-dispatch.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-parse-dispatch');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/dispatchDay.ts')}';`,
    `export * from '${join('src/lib/dispatchSearch.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { DEMO_PROFILES } from '${join('src/data/seedStore.ts')}';`,
    `export { createLocalStore } from '${join('src/lib/store/localStore.ts')}';`,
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
  sanitizeDayRows,
  normalizeCar,
  normalizeHHMM,
  normalizeOrder,
  normalizeRouteName,
  parseTripStrings,
  tripStrings,
  tripRangeLabel,
  buildDispatchDay,
  applyDayRowOverrides,
  diffDispatcherDay,
  searchDispatchHistory,
  dispatchFieldMatches,
  SEED_DISPATCH,
  DEMO_PROFILES,
  createLocalStore,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const baseDay = SEED_DISPATCH.dates.find((day) => day.key === '2027-01-01');
check('0-1 2027-01-01 시드 날짜 존재', Boolean(baseDay));

function rowsFromDay(day, route = '9500번', shift = '오전') {
  const detail = day.routes[route]?.shifts[shift];
  return detail.rows.map((row) => ({
    route,
    shift,
    order: row.seq,
    driverName: row.driver,
    car: row.car,
    trips: detail.tripLabels
      .map((label, index) => ({ label, ...row.trips[index] }))
      .filter((trip) => trip.start)
      .map((trip) => ({ label: trip.label, start: trip.start, end: trip.end })),
  }));
}

// ── 1. 입력 정리·안전 가드 ─────────────────────────────────
check('1-1 노선 별칭 정리 (9500 → 9500번)', normalizeRouteName('9500') === '9500번' && normalizeRouteName('1500번') === '1500번' && normalizeRouteName('없음') === '');
check('1-2 차량번호 정리 (4566호 → 4566)', normalizeCar('4566호') === '4566' && normalizeCar(' 4516 ') === '4516' && normalizeCar('-') === '-');
check('1-3 시각 정리 (5:00 → 05:00 · 24:10 유지)', normalizeHHMM('5:00') === '05:00' && normalizeHHMM('24:10') === '24:10' && normalizeHHMM('abc') === '');
check('1-4 순번 정리 (1 → 01)', normalizeOrder('1') === '01' && normalizeOrder('12') === '12' && normalizeOrder('-') === '-');

const cleaned = sanitizeDayRows([
  { route: '9500', shift: '오전', order: '1', driver: ' 송준석 ', car: '4516호', trips: [{ label: '1회차', start: '7:05', end: '9:20' }] },
  { route: '9500번', shift: '오전', order: '01', driver: '중복행', car: '0000', trips: [] },
  { route: '9999번', shift: '오전', order: '02', driver: '없는노선', car: '1111', trips: [] },
  { route: '9500번', shift: '점심', order: '03', driver: '없는근무', car: '2222', trips: [] },
  { route: '9500번', shift: '오후', order: '04', driver: '', car: '3333', trips: [] },
  { route: '1000번', shift: '오후', order: '2', driver: '김철', car: '4603', trips: [{ label: '2회차', start: '', end: '' }] },
]);
check('1-5 유효 행만 남김 (2건)', cleaned.rows.length === 2 && cleaned.dropped === 4, `rows=${cleaned.rows.length}, dropped=${cleaned.dropped}`);
const row9500 = cleaned.rows.find((row) => row.route === '9500번');
const row1000 = cleaned.rows.find((row) => row.route === '1000번');
check('1-6 행 정리: 9500번·오전·01·송준석·4516·07:05~09:20 · 노선 순서는 1000 → 1400 → 1500 → 9500', 
  cleaned.rows[0].route === '1000번' && row9500 && row9500.shift === '오전' && row9500.order === '01' &&
  row9500.driverName === '송준석' && row9500.car === '4516' &&
  row9500.trips[0].start === '07:05' && row9500.trips[0].end === '09:20',
  JSON.stringify(cleaned.rows[0]));
check('1-7 빈 회차(시각 없음)는 버림', row1000.trips.length === 0);

check('1-8 빈 배열 안전 가드', sanitizeDayRows([]).rows.length === 0);
check('1-9 null·문자열 안전 가드', sanitizeDayRows(null).rows.length === 0 && sanitizeDayRows('oops').rows.length === 0);
check('1-10 {rows:...} 형식 지원', sanitizeDayRows({ rows: [{ route: '1000번', shift: '오전', order: '01', driver: '김현', car: '4601', trips: [] }] }).rows.length === 1);

// ── 2. 회차 문자열 왕복 ────────────────────────────────────
const jan1Rows = rowsFromDay(baseDay);
check('2-1 1/1 9500 오전 행 10개 변환', jan1Rows.length === 10, String(jan1Rows.length));
const rtTrips = parseTripStrings(tripStrings(jan1Rows[0].trips));
check('2-2 trips 문자열 왕복 보존', rtTrips.length === jan1Rows[0].trips.length && rtTrips[0].start === jan1Rows[0].trips[0].start && rtTrips[0].end === jan1Rows[0].trips[0].end);
check('2-3 time_range = 첫 출발~마지막 종료', tripRangeLabel(jan1Rows[0].trips) === `${jan1Rows[0].trips[0].start}~${jan1Rows[0].trips[jan1Rows[0].trips.length - 1].end}`, tripRangeLabel(jan1Rows[0].trips));

// ── 3. 같은 내용 비교 → 변경 0 ──────────────────────────────
const sameDiff = diffDispatcherDay(baseDay, jan1Rows);
check('3-1 기존과 같은 행은 변경 0건', sameDiff.counts.changed === 0 && sameDiff.counts.added === 0 && sameDiff.counts.removed === 0 && sameDiff.counts.same === 10, JSON.stringify(sameDiff.counts));

// ── 4. 차량·시각 변경 감지 ─────────────────────────────────
const changedRows = clone(jan1Rows);
const songIndex = changedRows.findIndex((row) => row.driverName === '송준석');
check('4-1 1/1 9500 오전 송준석 행 존재', songIndex >= 0);
changedRows.forEach((row) => {
  if (row.order === '01') row.car = '9999';
});
changedRows[songIndex].trips[0].start = '07:10';
changedRows[songIndex].trips[0].end = '09:30';
const changedDiff = diffDispatcherDay(baseDay, changedRows);
const carItem = changedDiff.items.find((item) => item.row.order === '01');
const songItem = changedDiff.items[songIndex];
check('4-2 차량 변경 강조 (4566호 → 9999호)', carItem?.status === 'changed' && carItem.changes.some((text) => text.includes('4566호 → 9999호')), carItem?.changes.join(' | '));
check('4-3 시각 변경 강조 (07:05 → 07:10)', songItem?.status === 'changed' && songItem.changes.some((text) => text.includes('1회차') && text.includes('07:05') && text.includes('07:10')), songItem?.changes.join(' | '));
check('4-4 변경 건수 2건', changedDiff.counts.changed === 2 && changedDiff.counts.same === 8, JSON.stringify(changedDiff.counts));

// ── 5. 신규 행·빠진 행 ─────────────────────────────────────
const addedRows = clone(jan1Rows);
addedRows.push({ route: '9500번', shift: '오전', order: '11', driverName: '신규기사', car: '4999', trips: [{ label: '1회차', start: '09:00', end: '11:00' }] });
const addedDiff = diffDispatcherDay(baseDay, addedRows);
check('5-1 신규 행 감지', addedDiff.counts.added === 1 && addedDiff.items.find((item) => item.row.order === '11')?.status === 'new');
const removedRows = clone(jan1Rows).filter((row) => row.order !== '01');
const removedDiff = diffDispatcherDay(baseDay, removedRows);
check('5-2 빠진 행 감지 (9500 오전 01)', removedDiff.counts.removed === 1 && removedDiff.removed[0].order === '01' && removedDiff.removed[0].route === '9500번', JSON.stringify(removedDiff.removed));
check('5-3 판독 안 한 노선(1000번)은 빠진 행으로 세지 않음', !removedDiff.removed.some((row) => row.route === '1000번'));

// ── 6. 배차표 조립 (기존 노선·휴무 유지) ────────────────────
const rebuilt = buildDispatchDay('2027-01-01', changedRows, baseDay);
const am9500 = rebuilt.routes['9500번'].shifts['오전'];
check('6-1 바뀐 차량·시각이 배차표에 반영', am9500.rows.find((row) => row.seq === '01')?.car === '9999' && am9500.rows.find((row) => row.driver === '송준석')?.trips[0].start === '07:10');
check('6-2 기존 고정 휴무 유지', rebuilt.routes['9500번'].offDuty.includes('오경화') && rebuilt.routes['9500번'].offDuty.length === baseDay.routes['9500번'].offDuty.length);
check('6-3 판독에 없는 9500 오후·다른 노선은 기존 유지', rebuilt.routes['9500번'].shifts['오후'].rows.length === baseDay.routes['9500번'].shifts['오후'].rows.length && rebuilt.routes['1000번'].shifts['오전'].rows.length === baseDay.routes['1000번'].shifts['오전'].rows.length);
check('6-4 새 날짜(base 없음)도 배차표 생성', (() => { const day = buildDispatchDay('2027-02-01', addedRows, undefined); return day.key === '2027-02-01' && day.routes['9500번'].shifts['오전'].rows.length === 11 && day.label === '2/1'; })());

// ── 6-1. 승무지시서 1장(시각 없음)만 판독: 차량·기사만 반영, 기존 시각 유지 ──
const rosterOnly = clone(jan1Rows).map((row) => ({
  ...row,
  car: row.order === '01' ? '9999' : row.car,
  trips: [],
}));
const rosterDiff = diffDispatcherDay(baseDay, rosterOnly);
check('6-5 시각 없는 사진: 시각 삭제로 표시하지 않음', rosterDiff.items.every((item) => !item.changes.some((text) => text.includes('삭제'))), rosterDiff.items.flatMap((item) => item.changes).join(' | '));
check('6-6 시각 없는 사진: 차량 변경만 감지', rosterDiff.counts.changed === 1 && rosterDiff.items[0].changes.some((text) => text.includes('9999호')));
const rosterDay = buildDispatchDay('2027-01-01', rosterOnly, baseDay);
const rosterRow01 = rosterDay.routes['9500번'].shifts['오전'].rows.find((row) => row.seq === '01');
check('6-7 시각 없는 사진: 기존 시각 유지', rosterRow01?.car === '9999' && rosterRow01?.trips[0].start === '05:00' && rosterDay.routes['9500번'].shifts['오전'].tripLabels.length === 2, JSON.stringify(rosterRow01?.trips?.[0]));

// ── 7. DispatchData 병합 + 기사 myDates ─────────────────────
const seedClone = clone(SEED_DISPATCH);
const merged = applyDayRowOverrides(seedClone, { '2027-01-01': changedRows }, '송준석');
const mergedJan1 = merged.dates.find((day) => day.key === '2027-01-01');
check('7-1 dates 1/1 이 DB 행으로 교체', mergedJan1.routes['9500번'].shifts['오전'].rows.find((row) => row.driver === '송준석')?.car === '4559');
check('7-2 송준석 myDates 1/1 갱신 (07:10 출발)', (() => { const mine = merged.myDates.find((day) => day.key === '2027-01-01'); return mine?.firstStart === '07:10' && mine.trips.some((trip) => trip.includes('07:10')); })(), JSON.stringify(merged.myDates.find((day) => day.key === '2027-01-01')));
check('7-3 다른 날짜 myDates 유지 (1/2 휴무)', merged.myDates.some((day) => day.key === '2027-01-02' && day.type === '휴무'));
check('7-4 byDate 1/1 행 갱신', merged.byDate['2027-01-01'].length === 10 && merged.byDate['2027-01-01'].some((row) => row.driver === '송준석' && row.time.startsWith('07:10')));
const mergedNewDate = applyDayRowOverrides(clone(SEED_DISPATCH), { '2027-02-01': addedRows }, '신규기사');
check('7-5 시드에 없는 날짜도 dates·myDates 에 추가', mergedNewDate.dates.some((day) => day.key === '2027-02-01') && mergedNewDate.myDates.some((day) => day.key === '2027-02-01' && day.route === '9500번'));

// ── 8. 로컬 저장소(데모 모드) 반영 ──────────────────────────
const mem = new Map();
globalThis.localStorage = {
  getItem: (key) => (mem.has(key) ? mem.get(key) : null),
  setItem: (key, value) => mem.set(key, String(value)),
  removeItem: (key) => mem.delete(key),
};
const local = createLocalStore();
let localThrew = false;
try {
  await local.replaceDispatchDay('2027-01-01', []);
} catch {
  localThrew = true;
}
check('8-1 로컬 모드 빈 행 안전 가드', localThrew);
await local.replaceDispatchDay('2027-01-01', changedRows);
const profile = DEMO_PROFILES.find((p) => p.name === '송준석');
const snap = await local.fetchSnapshot(profile);
const localMine = snap.dispatch.myDates.find((day) => day.key === '2027-01-01');
const localBoard = snap.dispatch.dates.find((day) => day.key === '2027-01-01');
check('8-2 로컬 모드 저장 → 기사 스냅샷 반영', localMine?.firstStart === '07:10' && localBoard.routes['9500번'].shifts['오전'].rows.find((row) => row.driver === '송준석')?.car === '4559');
let localParseMsg = '';
try {
  await local.parseDispatchImage({ date: '2027-01-01', images: [] });
} catch (error) {
  localParseMsg = error instanceof Error ? error.message : String(error);
}
check('8-3 로컬 모드 사진 분석 안내', localParseMsg.includes('Supabase'));
// 날짜별 허용 인원: 미설정 = 제한 없음, 1로 설정하면 두 번째 신청부터 막힘
const leaveBase = {
  driver_id: 'u-01', driver_name: '테스트1', route: '9500번', date: '2027-03-01', kind: '연차', reason: '테스트',
};
await local.createLeaveRequest(leaveBase);
let defaultSecondOk = false;
try {
  await local.createLeaveRequest({ ...leaveBase, driver_id: 'u-02', driver_name: '테스트2' });
  defaultSecondOk = true;
} catch { /* ignore */ }
check('8-4 제한 없는 날짜는 기본 무제한 (2명 신청 가능)', defaultSecondOk);
await local.setLeaveLimit('2027-03-02', 1, 'admin');
await local.createLeaveRequest({ ...leaveBase, date: '2027-03-02' });
let limitError = '';
try {
  await local.createLeaveRequest({ ...leaveBase, date: '2027-03-02', driver_id: 'u-02', driver_name: '테스트2' });
} catch (error) { limitError = error instanceof Error ? error.message : String(error); }
check('8-5 날짜별 허용 인원(1명) 설정 시 초과 신청 막힘', limitError.includes('1명 정원'), limitError);
const snapLimit = await local.fetchSnapshot(profile);
check('8-6 스냅샷에 날짜별 허용 인원 포함', snapLimit.leaveLimits['2027-03-02'] === 1 && snapLimit.leaveLimits['2027-03-01'] === undefined);
await local.setLeaveLimit('2027-03-02', null, 'admin');
let afterClearOk = false;
try {
  await local.createLeaveRequest({ ...leaveBase, date: '2027-03-02', driver_id: 'u-02', driver_name: '테스트2' });
  afterClearOk = true;
} catch { /* ignore */ }
check('8-7 허용 인원 해제(비움) 후 다시 무제한', afterClearOk);

// ── 9. 소스 점검 (UI·Edge Function·캐시) ────────────────────
const routeHits = searchDispatchHistory(SEED_DISPATCH, '송준석', { route: '9500번' });
check('9-11 전체 날짜 검색 + 노선 칩: 9500번만', routeHits.length > 0 && routeHits.every((row) => row.route === '9500번'), String(routeHits.length));
check('9-12 전체 날짜 검색 + 노선 칩: 다른 노선이면 0건', searchDispatchHistory(SEED_DISPATCH, '송준석', { route: '1000번' }).length === 0);
const chosungHits = searchDispatchHistory(SEED_DISPATCH, 'ㅅㅈㅅ', { route: '9500번' });
check('9-13 기사 이름 초성 검색 (ㅅㅈㅅ → 송준석)', chosungHits.length > 0 && chosungHits.every((row) => row.driver === '송준석'), String(chosungHits.length));
const comboHits = searchDispatchHistory(SEED_DISPATCH, '송준석 4559', { dateKey: '2027-01-01', route: '9500번' });
check('9-14 날짜 + 노선 + 차량 + 기사 조합(AND)', comboHits.length === 1 && comboHits[0].dateKey === '2027-01-01' && comboHits[0].route === '9500번', JSON.stringify(comboHits[0] ?? null));
check('9-15 차량번호 호 포함 검색 (4559호)', dispatchFieldMatches('4559호', { driver: '송준석', route: '9500번', shift: '오전', time: '07:05', order: '06', car: '4559' }));
const boardSrc = readFileSync(path.join(root, 'src/components/DispatchBoard.tsx'), 'utf8');
check('9-16 노선별 오전·오후 동시 표시(.rb-shifts)', boardSrc.includes('rb-shifts') && boardSrc.includes("shift=\"오전\"") && boardSrc.includes("shift=\"오후\""));
const adminSrc = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
const fnSrc = readFileSync(path.join(root, 'supabase/functions/parse-dispatch-image/index.ts'), 'utf8');
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const storeSrc = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
check('9-1 관리자 UI: 사진 자동 분석 버튼', adminSrc.includes('사진 자동 분석'));
check('9-2 관리자 UI: 확정 반영 버튼·재확인', adminSrc.includes('전 기사님 배차표에 확정 반영') && adminSrc.includes('한 번 더 누르면'));
check('9-3 관리자 UI: 변경 행 노란 강조 클래스', adminSrc.includes("is-changed") && readFileSync(path.join(root, 'src/styles/app.css'), 'utf8').includes('.parse-row.is-changed'));
check('9-4 관리자 UI: placeholder 에 예: 없음', !adminSrc.includes('예:'));
check('9-5 Edge Function: 관리자 확인·403·키 헤더', fnSrc.includes("profile.role !== 'admin'") && fnSrc.includes('403') && fnSrc.includes('x-goog-api-key') && fnSrc.includes('GEMINI_API_KEY'));
check('9-6 Edge Function: API 키 하드코딩 없음', !/AIza[0-9A-Za-z_-]{20,}/.test(fnSrc));
check('9-7 Edge Function: JSON 스키마·빈 결과 가드', fnSrc.includes('responseSchema') && fnSrc.includes('Array.isArray(rows)') && fnSrc.includes('422'));
check('9-8 supabaseStore: invoke·replaceDispatchDay 구현', storeSrc.includes("invoke('parse-dispatch-image'") && storeSrc.includes('replaceDispatchDay') && storeSrc.includes("from('dispatches').delete().eq('service_date'"));
const dispatchPageSrc = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
check('9-9 기사 홈 다가오는 마감 일정 칸 삭제', !dispatchPageSrc.includes('다가오는 마감 일정'));
check('9-10 서비스워커 캐시 v53', swSrc.includes("manibus-shell-v53"));

const maintSrc = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
check('9-17 관리자 정비 탭: 상단 소개 카드 제거·직접 대차 등록 유지', !maintSrc.includes('차량 정비 · 대차 관리') && maintSrc.includes('<DirectSwapCard />'));
check('9-18 관리자 배차 탭: 전 노선 배차 현황이 수정 배차표보다 위', adminSrc.indexOf('전 노선 배차 현황') > 0 && adminSrc.indexOf('전 노선 배차 현황') < adminSrc.indexOf('<h2>수정 배차표</h2>'));
check('9-19 직접 대차 등록 카드: 안내 문구·부제 제거, 입력칸·버튼 유지', !maintSrc.includes('카톡 공지 문구를 붙여넣고') && !maintSrc.includes('기사 요청 없이 관리자가 바로 등록') && maintSrc.includes('자동 분석') && maintSrc.includes('일괄 대차 등록'));
check('9-20 방식 B 여러 행: + 대차 추가·행 삭제·일괄 등록', maintSrc.includes('+ 대차 추가') && maintSrc.includes('removeDirectRow') && maintSrc.includes('일괄 대차 등록 (${directRows.length}건)') && maintSrc.includes('directRows.map'));
// 극강 심플화 · 날짜별 정원 · 하단 안내 제거
check('9-21 전 노선 배차 현황: 4개 날짜 칩·노선 칩·전체 날짜 검색·건수 줄 제거', !adminSrc.includes('dayChips') && !adminSrc.includes('searchAllDates') && !adminSrc.includes('전체 날짜에서 검색') && !adminSrc.includes('search-count') && !adminSrc.includes('노선 선택') && adminSrc.includes('useState<string>(() => todayKey())'));
const approvalsSrc = readFileSync(path.join(root, 'src/pages/admin/ApprovalsPage.tsx'), 'utf8');
const requestsSrc = readFileSync(path.join(root, 'src/pages/driver/RequestsPage.tsx'), 'utf8');
const routeSrc = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
check('9-22 날짜 마감 관리: 날짜별 허용 인원 입력·저장, 달력 하단 글 제거', approvalsSrc.includes('허용 인원') && approvalsSrc.includes('setLeaveLimit') && approvalsSrc.includes('leaveLimits={snapshot.leaveLimits}') && approvalsSrc.includes('hideLegend') && !approvalsSrc.includes('MAX_LEAVE_PER_DAY') && !approvalsSrc.includes('N/10명'));
check('9-23 기사 신청 화면: 날짜별 허용 인원 사용(고정 10명 제거)', !requestsSrc.includes('MAX_LEAVE_PER_DAY') && requestsSrc.includes('snapshot.leaveLimits') && requestsSrc.includes('leaveLimits={snapshot.leaveLimits}'));
check('9-24 정류장 안내 하단 안내 글 제거', !routeSrc.includes('nav-source-bottom') && !routeSrc.includes('정류장을 누르면 네이버 지도') && !routeSrc.includes('ROUTE_SOURCE_LABEL'));
const schemaSql = readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
check('9-25 closed_dates: closed·max_leave 컬럼 스키마', schemaSql.includes('max_leave integer') && schemaSql.includes('closed boolean not null default true'));

rmSync(tempDir, { recursive: true, force: true });

const passed = results.filter((line) => line.startsWith('PASS')).length;
const failed = results.filter((line) => line.startsWith('FAIL'));
results.forEach((line) => console.log(line));
console.log(`\n${passed}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
