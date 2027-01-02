// 관리자 기사별 편성 관리 · 도미노 변동 자동 감지 단위 테스트 (sw v47 · driver_roster_overrides · dispatch-alarm v8 · 시드 오타 정정 이흥희·유영옥·정완용)
// 실행: npm run test:roster  (node scripts/test-roster-management.mjs)
import { build, transform } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-roster');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/rosterOverrides.ts')}';`,
    `export * from '${join('src/lib/rosterDiff.ts')}';`,
    `export * from '${join('src/lib/dispatchForecast.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { applyOfficial9500ToDispatch } from '${join('src/data/official9500.ts')}';`,
    `export { createLocalStore } from '${join('src/lib/store/localStore.ts')}';`,
    `export { scrollAppToTop } from '${join('src/lib/scrollTop.ts')}';`,
    `export { clearSubTabKeys, DRIVER_SUB_TAB_KEYS, ADMIN_SUB_TAB_KEYS } from '${join('src/lib/subTabReset.ts')}';`,
    `export * from '${join('src/lib/rosterView.ts')}';`,
    `export { ROUTE_DISPLAY_ORDER, ROUTE_NAMES } from '${join('src/types/index.ts')}';`,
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

// localStorage 모의 (localStore 테스트용)
const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => {
    memStore[k] = String(v);
  },
  removeItem: (k) => {
    delete memStore[k];
  },
};

const mod = await import(pathToFileURL(outFile).href);
const {
  ROSTER_STATUSES,
  ROSTER_SHIFTS,
  ROSTER_GROUPS,
  ROSTER_ROUTES,
  RESIGNED_LOGIN_MESSAGE,
  normalizeRosterStatus,
  normalizeRosterShift,
  normalizeRosterRoute,
  normalizeRosterCar,
  normalizeRosterGroup,
  normalizeRosterOverride,
  rosterOverrideFromRow,
  rosterOverridesFromRows,
  buildRosterOverrideRow,
  isResignedDriver,
  resignedDriverNames,
  mergeRosterOverrideMaps,
  groupOfCar,
  deriveFirstShift,
  rowsFromDispatchDay,
  offDutyNamesFromDispatchDay,
  offDutyNamesFromRows,
  detectRosterChanges,
  resolveEffectiveRoster,
  listEffectiveRoster,
  listFixedRosterMembers,
  ROSTER_ONLY_FIXED_DRIVERS,
  getDispatchForecast,
  getActiveForecast,
  forecastRouteForDriver,
  formatForecastDetail,
  FORECAST_ROUTES,
  SEED_DISPATCH,
  applyOfficial9500ToDispatch,
  createLocalStore,
  scrollAppToTop,
  clearSubTabKeys,
  DRIVER_SUB_TAB_KEYS,
  ADMIN_SUB_TAB_KEYS,
  ROSTER_SP_FILTER,
  ROSTER_FILTERS,
  DEFAULT_ROSTER_FILTER,
  buildRosterView,
  filterRosterEntries,
  sortRosterEntries,
  visibleRosterEntries,
  buildSpareDriverChecker,
  ROUTE_DISPLAY_ORDER,
  ROUTE_NAMES,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}
const clone = (value) => JSON.parse(JSON.stringify(value));
const FIXED_DATE = '2027-01-04';
const seed = applyOfficial9500ToDispatch(clone(SEED_DISPATCH), '송준석');
const day = (key) => seed.dates.find((d) => d.key === key);
const rows4 = rowsFromDispatchDay(day(FIXED_DATE));
const off4 = offDutyNamesFromDispatchDay(day(FIXED_DATE));
const ov = (input) => normalizeRosterOverride(input, { refDate: FIXED_DATE, updatedBy: '관리자' });
const ovMap = (list) => Object.fromEntries(list.map((item) => [item.driverName, ov(item)]));

// ── 0. 정규화 · DB 행 변환 ────────────────────────────────────────────────
check('0-1 상태 상수·정규화: 고정/예비/퇴사, 알 수 없는 값은 고정', JSON.stringify(ROSTER_STATUSES) === JSON.stringify(['고정', '예비', '퇴사']) && normalizeRosterStatus('예비') === '예비' && normalizeRosterStatus('퇴사') === '퇴사' && normalizeRosterStatus('아무거나') === '고정' && normalizeRosterStatus(null) === '고정');
check('0-2 차량번호 정규화: 4559호/45-59 → 4559, 빈 값 → null', normalizeRosterCar('4559호') === '4559' && normalizeRosterCar('45-59') === '4559' && normalizeRosterCar('') === null && normalizeRosterCar('-') === null);
check('0-3 노선 정규화: 9500/9500번/1500 번 → 9500번·1500번, 미지원 노선 → null', normalizeRosterRoute('9500') === '9500번' && normalizeRosterRoute('9500번') === '9500번' && normalizeRosterRoute('1500 번') === '1500번' && normalizeRosterRoute('9999번') === null);
check('0-4 첫 근무·휴무조 정규화: 오전/오후만, 조 0~3만', JSON.stringify(ROSTER_SHIFTS) === JSON.stringify(['오전', '오후']) && JSON.stringify(ROSTER_GROUPS) === JSON.stringify([0, 1, 2, 3]) && normalizeRosterShift('오전') === '오전' && normalizeRosterShift('야간') === null && normalizeRosterGroup(3) === 3 && normalizeRosterGroup('2') === 2 && normalizeRosterGroup(4) === null && normalizeRosterGroup(-1) === null && normalizeRosterGroup('') === null);
check('0-5 노선 목록 상수 = 1000·1400·1500·9500 (숫자 오름차순 · 2027-01-02 sw v47)', JSON.stringify(ROSTER_ROUTES) === JSON.stringify(['1000번', '1400번', '1500번', '9500번']));
const rowSample = buildRosterOverrideRow({ driverName: ' 김철 ', status: '고정', route: '9500', car: '4574호', groupIdx: 2, firstShift: '오후' }, '관리자', FIXED_DATE);
check('0-6 buildRosterOverrideRow: snake_case 컬럼 · 숫자 차량 · ref_date · updated_by · updated_at', rowSample.driver_name === '김철' && rowSample.status === '고정' && rowSample.route === '9500번' && rowSample.car === '4574' && rowSample.group_idx === 2 && rowSample.first_shift === '오후' && rowSample.ref_date === FIXED_DATE && rowSample.updated_by === '관리자' && typeof rowSample.updated_at === 'string' && rowSample.updated_at.includes('T'), JSON.stringify(rowSample));
const back = rosterOverrideFromRow(rowSample);
check('0-7 rosterOverrideFromRow 왕복: 이름·상태·노선·차량·조·첫 근무·기준일', back && back.driverName === '김철' && back.status === '고정' && back.route === '9500번' && back.car === '4574' && back.groupIdx === 2 && back.firstShift === '오후' && back.refDate === FIXED_DATE && back.updatedBy === '관리자');
check('0-8 빈 이름 행은 null · 알 수 없는 상태는 고정으로 보정', rosterOverrideFromRow({ driver_name: '  ', status: '퇴사' }) === null && rosterOverrideFromRow({ driver_name: '홍길동', status: '??', route: null, car: null, group_idx: null, first_shift: null, ref_date: null }).status === '고정');
check('0-9 rosterOverridesFromRows: 배열 → 이름 맵, 배열 아니면 빈 맵', Object.keys(rosterOverridesFromRows([rowSample, { driver_name: '박국관', status: '예비' }])).sort().join(',') === '김철,박국관' && Object.keys(rosterOverridesFromRows(null)).length === 0 && rosterOverridesFromRows({}).constructor === Object);
check('0-10 퇴사 판별 · 퇴사 이름 목록 · 안내 문구', isResignedDriver('김철', { 김철: ov({ driverName: '김철', status: '퇴사', route: '9500번', car: '4566', groupIdx: 2, firstShift: '오후' }) }) === true && isResignedDriver('박국관', null) === false && RESIGNED_LOGIN_MESSAGE === '퇴사 처리된 계정이에요.' && JSON.stringify(resignedDriverNames({ 김철: ov({ driverName: '김철', status: '퇴사', route: null, car: null, groupIdx: null, firstShift: null }) })) === JSON.stringify(['김철']));
check('0-11 mergeRosterOverrideMaps: 뒤에 온 값이 이김', mergeRosterOverrideMaps({ a: { driverName: 'a' } }, { a: { driverName: 'a', status: '퇴사' }, b: { driverName: 'b' } }).a.status === '퇴사' && Object.keys(mergeRosterOverrideMaps(undefined, undefined)).length === 0);

// ── 1. 예상 근무 계산 + 편성 오버라이드 ────────────────────────────────────
const baseSong = getDispatchForecast('송준석', '2027-01-05');
check('1-1 오버라이드 없음(undefined·빈 맵) = 기존 기본 편성과 100% 동일', JSON.stringify(baseSong) === JSON.stringify(getDispatchForecast('송준석', '2027-01-05', undefined, {})) && baseSong && baseSong.order === 5 && baseSong.shift === '오후' && baseSong.car === '4559', JSON.stringify(baseSong));
const resignedMap = ovMap([{ driverName: '송준석', status: '퇴사', route: '9500번', car: '4559', groupIdx: 2, firstShift: '오전' }]);
check('1-2 퇴사 오버라이드: 예상 근무 null (미래 날짜 · 확정 없는 날 · getActiveForecast 모두)', getDispatchForecast('송준석', '2027-01-05', undefined, resignedMap) === null && getActiveForecast('송준석', '2027-01-05', seed.dates, '2027-01-02', '9500번', resignedMap) === null && getDispatchForecast('송준석', '2027-01-05', '9500번', resignedMap) === null);
check('1-3 퇴사 오버라이드: forecastRouteForDriver 도 null (라우트 인자 포함)', forecastRouteForDriver('송준석', undefined, resignedMap) === null && forecastRouteForDriver('송준석', '9500번', resignedMap) === null && forecastRouteForDriver('송준석', undefined) === '9500번');
const spMap = ovMap([{ driverName: '김철', status: '예비', route: '9500번', car: '4566', groupIdx: 2, firstShift: '오후' }]);
check('1-4 예비 오버라이드: 예상 근무 null (고정 편성에서 제외)', getDispatchForecast('김철', '2027-01-05', undefined, spMap) === null && getActiveForecast('김철', '2027-01-05', seed.dates, '2027-01-02', '9500번', spMap) === null && forecastRouteForDriver('김철', undefined, spMap) === null);
const carMap = ovMap([{ driverName: '김철', status: '고정', route: '9500번', car: '4574', groupIdx: 2, firstShift: '오후' }]);
const kimCar = getDispatchForecast('김철', '2027-01-05', undefined, carMap);
const choiBase = getDispatchForecast('최남규', '2027-01-05');
check('1-5 차량 오버라이드: 김철 4566→4574 → 최남규와 같은 차·순번으로 계산', kimCar && kimCar.car === '4574' && kimCar.order === choiBase.order && kimCar.shift === getDispatchForecast('김철', '2027-01-05').shift && kimCar !== null, kimCar ? `${kimCar.car}/${kimCar.order}` : 'null');
const groupMap = ovMap([{ driverName: '송준석', status: '고정', route: '9500번', car: '4559', groupIdx: 1, firstShift: '오전' }]);
const baseOff = getDispatchForecast('송준석', '2027-01-06');
const moved = getDispatchForecast('송준석', '2027-01-06', undefined, groupMap);
check('1-6 휴무조 오버라이드(조2→조1): 송준석 1/6 정기 휴무 → 근무로 변경', baseOff && baseOff.off === true && moved && moved.off === false, moved ? `${moved.off}/${moved.shift}/${moved.order}` : 'null');
const shiftMap = ovMap([{ driverName: '송준석', status: '고정', route: '9500번', car: '4559', groupIdx: 2, firstShift: '오후' }]);
const flipped = getDispatchForecast('송준석', '2027-01-05', undefined, shiftMap);
check('1-7 첫 근무 오버라이드(오전→오후): 같은 날 오전/오후가 반대로', flipped && baseSong && flipped.off === baseSong.off && flipped.shift !== baseSong.shift && flipped.order === baseSong.order, flipped ? `${flipped.shift}` : 'null');
// 새 이름 테스트는 기본 편성에 없는 가상 이름(강신규)으로 한다
const newFixed = ovMap([{ driverName: '강신규', status: '고정', route: '1000번', car: '4587', groupIdx: 2, firstShift: '오전' }]);
const newFc = getDispatchForecast('강신규', FIXED_DATE, undefined, newFixed);
check('1-8 새 이름 고정 등록: 강신규 1000번 4587 조2 첫 근무 오전 → 1/4 예상 오후 8번', newFc && newFc.route === '1000번' && newFc.car === '4587' && newFc.shift === '오후' && newFc.order === 8 && newFc.off === false, JSON.stringify(newFc));
check('1-9 새 이름인데 정보 부족(휴무조 없음) → null (추측하지 않음)', getDispatchForecast('강신규', FIXED_DATE, undefined, ovMap([{ driverName: '강신규', status: '고정', route: '1000번', car: '4587', groupIdx: null, firstShift: '오전' }])) === null && getDispatchForecast('강신규', FIXED_DATE) === null && getDispatchForecast('강신규', FIXED_DATE, undefined, {}) === null);
const routeMap = ovMap([{ driverName: '김철', status: '고정', route: '1000번', car: '4595', groupIdx: 1, firstShift: '오전' }]);
const movedRoute = getDispatchForecast('김철', '2027-01-05', undefined, routeMap);
check('1-10 노선 오버라이드(9500→1000): 오버라이드 노선이 우선 (라우트 인자 없이도 1000번)', movedRoute && movedRoute.route === '1000번' && movedRoute.car === '4595' && forecastRouteForDriver('김철', undefined, routeMap) === '1000번' && forecastRouteForDriver('김철', '9500번', routeMap) === '1000번', JSON.stringify(movedRoute));
const oddCar = getDispatchForecast('김철', '2027-01-05', undefined, ovMap([{ driverName: '김철', status: '고정', route: '9500번', car: '9999', groupIdx: 2, firstShift: '오후' }]));
check('1-11 기본 순환링에 없는 차량으로 바뀌어도 null 아님(마지막 순번 뒤에 붙임)', oddCar && oddCar.off === false && oddCar.car === '9999' && oddCar.order === 14, oddCar ? `${oddCar.order}` : 'null');
const listBase = listEffectiveRoster();
check('1-12 고정 편성 목록 = 4개 노선 114명(예상 102 + 명부 전용 12) 전부 고정 · 오버라이드 없음 표시 (노선 순 1000번 먼저 · 1000 28·1400 30·1500 30·9500 26)', listBase.length === 114 && listBase.every((e) => e.status === '고정' && e.overridden === false && e.isNew === false) && listBase[0].route === '1000번' && ['1000번', '1400번', '1500번', '9500번'].map((r) => listBase.filter((e) => e.route === r).length).join('/') === '28/30/30/26', `len=${listBase.length}`);
const combined = ovMap([
  { driverName: '김철', status: '고정', route: '9500번', car: '4574', groupIdx: 2, firstShift: '오후' },
  { driverName: '강신규', status: '고정', route: '1000번', car: '4587', groupIdx: 2, firstShift: '오전' },
  { driverName: '박국관', status: '예비', route: '9500번', car: '4566', groupIdx: 2, firstShift: '오전' },
  { driverName: '송준석', status: '퇴사', route: '9500번', car: '4559', groupIdx: 2, firstShift: '오전' },
]);
const listOv = listEffectiveRoster(combined);
const byName = Object.fromEntries(listOv.map((e) => [e.name, e]));
check('1-13 listEffectiveRoster: 오버라이드 반영 + 새 이름 추가(114→115명) · 퇴사·예비도 목록에 남음', listOv.length === 115 && byName['김철'].car === '4574' && byName['김철'].overridden === true && byName['강신규'].isNew === true && byName['강신규'].route === '1000번' && byName['박국관'].status === '예비' && byName['송준석'].status === '퇴사' && byName['송준석'].overridden === true, `len=${listOv.length}`);
check('1-14 resolveEffectiveRoster: 퇴사·예비는 null, 고정은 유효 편성 반환', resolveEffectiveRoster('송준석', undefined, combined) === null && resolveEffectiveRoster('박국관', undefined, combined) === null && resolveEffectiveRoster('김철', undefined, combined)?.car === '4574' && resolveEffectiveRoster('강신규', '1000번', combined)?.group === 2);
check('1-15 getActiveForecast 오버라이드: 새 이름은 미래 날짜 예상 표시, 퇴사는 null', getActiveForecast('강신규', '2027-01-05', seed.dates, '2027-01-02', '1000번', combined) !== null && getActiveForecast('송준석', '2027-01-05', seed.dates, '2027-01-02', '9500번', combined) === null);
check('1-16 detail 문구는 그대로 (예상 · 오후 5번 (평일 확정))', formatForecastDetail(baseSong) === '예상 · 오후 5번 (평일 확정)');

// ── 2. 감지 도우미 ─────────────────────────────────────────────────────────
check('2-1 groupOfCar: 노선별 휴무 조별 차량에서 조 찾기 (없으면 null)', groupOfCar('9500번', '4585') === 0 && groupOfCar('9500번', '4516') === 1 && groupOfCar('9500번', '4541') === 3 && groupOfCar('1000번', '1439') === 2 && groupOfCar('1400번', '4742') === 3 && groupOfCar('1500번', '9999') === null);
check('2-2 deriveFirstShift: 1/4 조2 오전 근무 → 첫 근무 오후 / 오후 근무 → 첫 근무 오전', deriveFirstShift(FIXED_DATE, 2, '오전') === '오후' && deriveFirstShift(FIXED_DATE, 2, '오후') === '오전');
check('2-3 deriveFirstShift: 조의 휴무일이면 null, 잘못된 날짜·근무도 null', deriveFirstShift(FIXED_DATE, 0, '오전') === null && deriveFirstShift('bad', 2, '오전') === null && deriveFirstShift(FIXED_DATE, 2, '휴무') === null && deriveFirstShift(FIXED_DATE, null, '오전') === null);
check('2-4 deriveFirstShift: 1/1(휴일) 조0 오전 근무 → 첫 근무 오후', deriveFirstShift('2027-01-01', 0, '오전') === '오후');
check('2-5 rowsFromDispatchDay: 1/4 114행 · 오전/오후만 · 노선·차량 그대로', rows4.length === 114 && rows4.every((r) => r.shift === '오전' || r.shift === '오후') && rows4.some((r) => r.route === '9500번' && r.driverName === '송준석' && r.shift === '오후' && r.car === '4559'));
check('2-6 offDutyNamesFromDispatchDay: 1/4 휴무·연차 명단(고해창·유정호 포함) 중복 없음', off4.includes('고해창') && off4.includes('유정호') && off4.length === new Set(off4).size && off4.length === 36, `len=${off4.length}`);
check('2-7 offDutyNamesFromRows: 휴무 행 이름만', JSON.stringify(offDutyNamesFromRows([{ route: '9500번', shift: '휴무', order: '-', driverName: '고해창', car: '-' }, { route: '9500번', shift: '오전', order: '01', driverName: '김철', car: '4566' }, { route: '9500번', shift: '휴무', order: '-', driverName: '고해창', car: '-' }])) === JSON.stringify(['고해창']));

// ── 3. 실제 배차표(1/1~1/4) 감지 ───────────────────────────────────────────
const det = (dateKey, rowsArg, overrides, offDutyNames = offDutyNamesFromDispatchDay(day(dateKey))) =>
  detectRosterChanges({ date: dateKey, rows: rowsArg ?? rowsFromDispatchDay(day(dateKey)), overrides, offDutyNames });

// 시드 오타 정정(이흥희·유영옥) 후: 1/1~1/4 실제 배차표가 기본 편성과 일치 → 가짜 교체 0건
const items4 = det(FIXED_DATE);
check('3-1 1/4 감지 = 0건 (오타 정정 후 가짜 교체 없음)', items4.length === 0, items4.map((i) => `${i.kind}:${i.driverName}`).join(','));
const hui4 = getDispatchForecast('이흥희', FIXED_DATE, '1000번');
const yoo4 = getDispatchForecast('유영옥', FIXED_DATE, '1000번');
check('3-2 이흥희 기본 편성: 1000번 4515호 · 조3 · 1/4 예상 오후 5번', hui4 && hui4.route === '1000번' && hui4.car === '4515' && hui4.shift === '오후' && hui4.order === 5 && hui4.off === false, JSON.stringify(hui4));
check('3-3 유영옥 기본 편성: 1000번 4587호 · 조2 · 1/4 예상 오후 8번', yoo4 && yoo4.route === '1000번' && yoo4.car === '4587' && yoo4.shift === '오후' && yoo4.order === 8 && yoo4.off === false, JSON.stringify(yoo4));
const items2 = det('2027-01-02');
check('3-4 1/2 감지 = 0건', items2.length === 0, items2.map((i) => `${i.kind}:${i.driverName}`).join(','));
const items3 = det('2027-01-03');
check('3-5 1/3 감지 = 0건', items3.length === 0, items3.map((i) => `${i.kind}:${i.driverName}`).join(','));
const items1 = det('2027-01-01');
const car1 = items1.filter((i) => i.kind === 'car').map((i) => i.driverName).sort();
check('3-6 1/1 감지 = 4건 (정비 차량 교체 4명만 · 이름 교체 0건)', items1.length === 4 && JSON.stringify(car1) === JSON.stringify(['권현태', '김대행', '석성근', '최영현'].sort()) && items1.filter((i) => i.kind === 'replace').length === 0, items1.map((i) => `${i.kind}:${i.driverName}`).join(','));
const seok1 = items1.find((i) => i.driverName === '석성근');
check('3-7 1/1 석성근 차량 변동: 4585→4516 · 4516호 조1 (1/1은 조1 휴무일이라 첫 근무는 기존값 유지)', seok1 && seok1.label === '차량' && seok1.summary === '차량 4585호 → 4516호 · 조 0 → 1' && seok1.entries[0].car === '4516' && seok1.entries[0].groupIdx === 1 && seok1.entries[0].firstShift === '오전', JSON.stringify(seok1));

// 합성: 실제 배차표 복사본에 옛 오타 이름(가상 김오타·박오타)이 다시 들어온 경우 → 교체 2건 감지 → 반영 → 재감지 0건
const rowsTypo = clone(rows4).map((r) => ({
  ...r,
  driverName: r.driverName === '이흥희' ? '김오타' : r.driverName === '유영옥' ? '박오타' : r.driverName,
}));
const itemsTypo = det(FIXED_DATE, rowsTypo);
const typoLee = itemsTypo.find((i) => i.driverName === '김오타');
const typoYoo = itemsTypo.find((i) => i.driverName === '박오타');
check('3-8 복사본에 옛 오타 이름(김오타·박오타)이 들어오면 자리 교체 2건 감지', itemsTypo.length === 2 && itemsTypo.every((i) => i.kind === 'replace' && i.defaultChecked === true) && typoLee && typoLee.label === '미등록 신규' && typoLee.summary === '1000번 4515호 · 조3 · 오전' && typoLee.detail === '이흥희 고정 → 예비 · 김오타 미등록 → 고정' && typoLee.entries.length === 2 && typoLee.entries[0].driverName === '이흥희' && typoLee.entries[0].status === '예비' && typoLee.entries[1].driverName === '김오타' && typoLee.entries[1].status === '고정' && typoLee.entries[1].car === '4515' && typoLee.entries[1].groupIdx === 3 && typoLee.entries[1].firstShift === '오전' && typoYoo && typoYoo.summary === '1000번 4587호 · 조2 · 오전' && typoYoo.detail === '유영옥 고정 → 예비 · 박오타 미등록 → 고정' && typoYoo.entries[0].driverName === '유영옥' && typoYoo.entries[0].status === '예비' && typoYoo.entries[1].car === '4587' && typoYoo.entries[1].groupIdx === 2 && typoYoo.entries[1].firstShift === '오전', itemsTypo.map((i) => `${i.kind}:${i.driverName}`).join(','));
const appliedTypo = ovMap(itemsTypo.flatMap((i) => i.entries));
const againTypo = det(FIXED_DATE, rowsTypo, appliedTypo);
check('3-9 교체 2건 반영 후 재감지 = 0건 (수렴)', againTypo.length === 0, againTypo.map((i) => i.driverName).join(','));
const typoYooFc = getDispatchForecast('박오타', FIXED_DATE, undefined, appliedTypo);
const typoLeeFc = getDispatchForecast('김오타', FIXED_DATE, undefined, appliedTypo);
check('3-10 반영 후 예상 = 실제 배차 (박오타 1000번 4587 오후 8번 · 김오타 1000번 4515 오후 5번)', typoYooFc && typoYooFc.shift === '오후' && typoYooFc.car === '4587' && typoYooFc.order === 8 && typoLeeFc && typoLeeFc.shift === '오후' && typoLeeFc.car === '4515' && typoLeeFc.order === 5, `${JSON.stringify(typoYooFc)} / ${JSON.stringify(typoLeeFc)}`);
check('3-11 반영 후 옛 고정 이름(유영옥·이흥희)은 예비 → 예상 null', getDispatchForecast('유영옥', FIXED_DATE, undefined, appliedTypo) === null && getDispatchForecast('이흥희', FIXED_DATE, undefined, appliedTypo) === null);
const withoutOff = det(FIXED_DATE, rows4, undefined, []);
check('3-12 휴무 명단 없으면 휴무·연차자 자리(고해창→이세주·추교안→임경환)까지 후보로 잡힘 → 명단을 주면 정상 SP 대체는 제외', withoutOff.length === 2 && withoutOff.some((i) => i.driverName === '이세주') && withoutOff.some((i) => i.driverName === '임경환') && items4.length === 0, withoutOff.map((i) => i.driverName).join(','));
check('3-13 같은 배차표를 두 번 감지해도 id 중복 없음', new Set(itemsTypo.map((i) => i.id)).size === itemsTypo.length && itemsTypo.every((i) => i.id.includes(i.driverName)));

// ── 4. 합성 도미노 시나리오 ────────────────────────────────────────────────
// A) 기사↔차량 맞바꿈 (김철 4566 ↔ 최남규 4574)
let rowsA = clone(rows4);
rowsA.forEach((r) => {
  if (r.route === '9500번' && r.shift === '오전' && r.driverName === '김철') r.car = '4574';
  else if (r.route === '9500번' && r.shift === '오전' && r.driverName === '최남규') r.car = '4566';
});
const itemsA = det(FIXED_DATE, rowsA);
const kimA = itemsA.find((i) => i.driverName === '김철');
const choiA = itemsA.find((i) => i.driverName === '최남규');
check('4-1 차량 맞바꿈: 김철·최남규 둘 다 차량 변동으로 감지 (총 2건)', itemsA.length === 2 && itemsA.every((i) => i.kind === 'car') && kimA && kimA.kind === 'car' && kimA.summary === '차량 4566호 → 4574호' && kimA.entries[0].car === '4574' && kimA.entries[0].groupIdx === 2 && kimA.entries[0].firstShift === '오후' && choiA && choiA.summary === '차량 4574호 → 4566호' && choiA.entries[0].car === '4566', itemsA.map((i) => `${i.kind}:${i.driverName}`).join(','));
const appliedA = ovMap(itemsA.flatMap((i) => i.entries));
const kimAFc = getDispatchForecast('김철', FIXED_DATE, undefined, appliedA);
check('4-2 차량 맞바꿈 반영 후: 김철 1/4 예상 오전 6번 4574호 (실제 배차와 일치)', kimAFc && kimAFc.shift === '오전' && kimAFc.car === '4574' && kimAFc.order === 6 && det(FIXED_DATE, rowsA, appliedA).length === 0, JSON.stringify(kimAFc));

// B) 첫 근무 변동 + 고정→예비 (박국관을 오전으로, 김철 행 제거)
let rowsB = clone(rows4).filter((r) => !(r.route === '9500번' && r.driverName === '김철'));
rowsB.forEach((r) => {
  if (r.route === '9500번' && r.driverName === '박국관') {
    r.shift = '오전';
    r.order = '03';
  }
});
const itemsB = det(FIXED_DATE, rowsB);
const parkB = itemsB.find((i) => i.driverName === '박국관');
const kimB = itemsB.find((i) => i.kind === 'fixed_to_sp');
check('4-3 첫 근무 변동: 박국관 1/4 예상 오후 → 배차표 오전 → 첫 근무 오전→오후 후보', parkB && parkB.kind === 'shift' && parkB.label === '첫 근무' && parkB.summary === '첫 근무 오전 → 오후' && parkB.entries[0].firstShift === '오후' && parkB.defaultChecked === true, JSON.stringify(parkB));
check('4-4 고정→예비 후보: 김철 자리(4566호)를 박국관이 근무 → 김철 예비 후보(기본 체크 해제)', kimB && kimB.driverName === '김철' && kimB.label === '고정→예비' && kimB.summary === '고정 → 예비 · 4566호 자리를 박국관님이 근무' && kimB.entries[0].status === '예비' && kimB.defaultChecked === false, JSON.stringify(kimB));

// C) 노선 이동 (송준석 → 1000번 4601호 조0)
let rowsC = clone(rows4);
rowsC.forEach((r) => {
  if (r.route === '9500번' && r.driverName === '송준석') {
    r.route = '1000번';
    r.shift = '오전';
    r.order = '01';
    r.car = '4601';
  }
});
const itemsC = det(FIXED_DATE, rowsC);
const songC = itemsC.find((i) => i.driverName === '송준석');
check('4-5 노선 이동: 송준석 9500번 → 1000번 · 4601호 (조0)', songC && songC.kind === 'route' && songC.label === '노선' && songC.summary === '9500번 → 1000번 · 4601호' && songC.entries[0].route === '1000번' && songC.entries[0].car === '4601' && songC.entries[0].groupIdx === 0 && songC.defaultChecked === true, JSON.stringify(songC));

// D) 예비 기사가 고정 자리를 채움 → 예비→고정 (가상 이름 김예비 · 배차표 복사본에서 이흥희 자리를 채움)
const ovSpNew = ovMap([{ driverName: '김예비', status: '예비', route: '1000번', car: '4515', groupIdx: 3, firstShift: '오전' }]);
const rowsD = clone(rows4).map((r) => (r.driverName === '이흥희' ? { ...r, driverName: '김예비' } : r));
const itemsD = det(FIXED_DATE, rowsD, ovSpNew);
const leeD = itemsD.find((i) => i.driverName === '김예비');
check('4-6 예비→고정: 예비 등록된 김예비가 이흥희 자리를 채움 → 라벨 예비→고정 · 이흥희 예비 + 김예비 고정', itemsD.length === 1 && leeD && leeD.kind === 'replace' && leeD.label === '예비→고정' && leeD.detail === '이흥희 고정 → 예비 · 김예비 예비 → 고정' && leeD.entries[1].status === '고정', JSON.stringify(leeD));

// E) 퇴사 기사가 배차표에 있어도 자리 교체로 되살리지 않음
const ovOutKim = ovMap([{ driverName: '김철', status: '퇴사', route: '9500번', car: '4566', groupIdx: 2, firstShift: '오후' }]);
const itemsE = det(FIXED_DATE, rows4, ovOutKim);
check('4-7 퇴사 처리된 김철은 예상 대상에서 빠져 교체 후보를 만들지 않음 (감지 0건)', itemsE.length === 0 && !itemsE.some((i) => i.driverName === '김철'), itemsE.map((i) => i.driverName).join(','));

// ── 5. localStore 통합 (관리자 편성 저장 · 퇴사 로그인 차단) ────────────────
const localStore = createLocalStore();
const adminProfile = { id: 'u-admin-dispatch', name: '관리자', employee_no: 'M-00001', role: 'admin', password_changed: false };
const snap0 = await localStore.fetchSnapshot(adminProfile);
check('5-1 localStore 스냅샷: rosterOverrides 기본 빈 객체', snap0.rosterOverrides && Object.keys(snap0.rosterOverrides).length === 0);
await localStore.saveRosterOverrides([{ driverName: '김철', status: '고정', route: '9500번', car: '4574', groupIdx: 2, firstShift: '오후' }], '관리자', FIXED_DATE);
const snap1 = await localStore.fetchSnapshot(adminProfile);
check('5-2 saveRosterOverrides: 저장 후 스냅샷에 반영 (차량 4574 · 기준일 · 수정자)', snap1.rosterOverrides['김철'] && snap1.rosterOverrides['김철'].car === '4574' && snap1.rosterOverrides['김철'].refDate === FIXED_DATE && snap1.rosterOverrides['김철'].updatedBy === '관리자' && JSON.parse(memStore['manibus.v1.roster_overrides'])['김철'].status === '고정');
check('5-3 저장된 오버라이드로 예상 계산: 김철 1/5 차량 4574', getDispatchForecast('김철', '2027-01-05', undefined, snap1.rosterOverrides)?.car === '4574');
await localStore.deleteRosterOverride('김철');
const snap2 = await localStore.fetchSnapshot(adminProfile);
check('5-4 deleteRosterOverride: 기본 편성으로 되돌림', !snap2.rosterOverrides['김철'] && getDispatchForecast('김철', '2027-01-05', undefined, snap2.rosterOverrides)?.car === '4566');
await localStore.saveRosterOverrides([{ driverName: '이창수', status: '퇴사', route: '1000번', car: '1439', groupIdx: 2, firstShift: '오후' }], '관리자', FIXED_DATE);
let resignedErr = '';
try {
  await localStore.signIn('이창수', '0000');
} catch (error) {
  resignedErr = error instanceof Error ? error.message : String(error);
}
check('5-5 퇴사 계정 로그인 차단: "퇴사 처리된 계정이에요."', resignedErr === '퇴사 처리된 계정이에요.', resignedErr);
const stillSong = await localStore.signIn('송준석', '0000');
check('5-6 다른 기사(송준석) 로그인은 정상', stillSong && stillSong.name === '송준석');
await localStore.deleteRosterOverride('이창수');
await localStore.signIn('이창수', '0000');
await localStore.saveRosterOverrides([{ driverName: '이창수', status: '퇴사', route: '1000번', car: '1439', groupIdx: 2, firstShift: '오후' }], '관리자', FIXED_DATE);
const restored = await localStore.restoreSession();
check('5-7 퇴사 처리된 계정의 남은 세션은 복원하지 않음(null)', restored === null);
await localStore.deleteRosterOverride('이창수');
const backLogin = await localStore.signIn('이창수', '0000');
check('5-8 퇴사 해제(오버라이드 삭제) 후 다시 로그인 가능', backLogin && backLogin.name === '이창수');

// ── 6. dispatch-alarm Edge Function(v8) ───────────────────────────────────
const edgeSrc = readFileSync(path.join(root, 'supabase/functions/dispatch-alarm/index.ts'), 'utf8');
check('6-1 edge v8: driver_roster_overrides 에서 status = 퇴사 조회', edgeSrc.includes("from('driver_roster_overrides')") && edgeSrc.includes(".eq('status', '퇴사')") && edgeSrc.includes('interface RosterOverrideRow'));
check('6-2 edge v8: 표가 없을 때(스키마 전) 허용 + 조회 오류는 throw', edgeSrc.includes('isMissingTableError(rosterError)') && edgeSrc.includes('resignedNames = ((rosterData ?? []) as RosterOverrideRow[])') && edgeSrc.includes('} else if (rosterError) {\n      throw rosterError;'));
check('6-3 edge v8: 퇴사 기사 배차 행을 발송에서 제외하고 응답에 resignedSkipped 포함', edgeSrc.includes('const { active: activeDispatches, skipped: resignedSkipped } = filterResignedDispatches(') && edgeSrc.includes('for (const d of activeDispatches)') && edgeSrc.includes('resignedSkipped,'));
check('6-4 edge v8: 기존 v7(스왑 오버라이드) 유지', edgeSrc.includes('applyOrderSwapOverride(d, swap)') && edgeSrc.includes(".from('personal_order_swaps')") && edgeSrc.includes('swaps: 0'));
const pureStart = edgeSrc.indexOf('// ── 순수 함수');
const pureJs = (await transform(edgeSrc.slice(pureStart), { loader: 'ts', format: 'esm' })).code;
const edgeFile = path.join(tempDir, 'edge-pure.mjs');
writeFileSync(edgeFile, pureJs);
const edgeMod = await import(pathToFileURL(edgeFile).href);
const { filterResignedDispatches, extractStartTimes, applyOrderSwapOverride } = edgeMod;
const dRows = [
  { id: 'd1', service_date: '2027-01-05', route: '9500번', order_no: '05', driver_id: 'u1', driver_name: '송준석', car: '4559호', first_start: '05:10', trips: ['1회차 05:10~07:30'] },
  { id: 'd2', service_date: '2027-01-05', route: '9500번', order_no: '03', driver_id: 'u2', driver_name: '김철', car: '4566호', first_start: '05:20', trips: [] },
  { id: 'd3', service_date: '2027-01-05', route: '1000번', order_no: '02', driver_id: 'u3', driver_name: '이창수', car: '1439호', first_start: '06:00', trips: [] },
];
const dCopy = clone(dRows);
const filtered = filterResignedDispatches(dRows, [' 김철 ']);
check('6-5 filterResignedDispatches: 퇴사 이름(공백 포함) 행만 제외 · skipped 카운트 · 원본 불변', filtered.skipped === 1 && filtered.active.length === 2 && filtered.active.every((d) => d.driver_name !== '김철') && JSON.stringify(dRows) === JSON.stringify(dCopy), JSON.stringify(filtered.active.map((d) => d.driver_name)));
check('6-6 filterResignedDispatches: 퇴사 명단 없으면 전원 유지 · 알람 시각 추출 회귀 없음', filterResignedDispatches(dRows, []).skipped === 0 && filterResignedDispatches(dRows, []).active.length === 3 && JSON.stringify(extractStartTimes(applyOrderSwapOverride(dRows[0], null))) === JSON.stringify(['05:10', '07:30']));

// ── 7. 소스 가드 (순수 모듈 · 스토어 · 스키마 · 화면 · 스티어링) ─────────────
const roSrc = readFileSync(path.join(root, 'src/lib/rosterOverrides.ts'), 'utf8');
const rdSrc = readFileSync(path.join(root, 'src/lib/rosterDiff.ts'), 'utf8');
const fcSrc = readFileSync(path.join(root, 'src/lib/dispatchForecast.ts'), 'utf8');
check('7-1 rosterOverrides/rosterDiff/dispatchForecast 순수 모듈: DB·네트워크·저장소 접근 없음', [roSrc, rdSrc, fcSrc].every((src) => !/supabase|\.from\(|fetch\(|XMLHttpRequest|localStorage|import .*store/i.test(src)));
const cardSrc = readFileSync(path.join(root, 'src/components/MyOffCalendarCard.tsx'), 'utf8');
check('7-2 내 근무·휴무 캘린더: 편성 오버라이드를 getActiveForecast 에 전달', cardSrc.includes('snapshot?.rosterOverrides') && cardSrc.includes('getActiveForecast(driverName, ds, dates, today, profile.route, rosterOverrides)') && cardSrc.includes('getActiveForecast(driverName, selected, dates, today, profile.route, rosterOverrides)') && !/store\.|supabase/.test(cardSrc));
const supaSrc = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
const saveFn = supaSrc.slice(supaSrc.indexOf('async saveRosterOverrides'), supaSrc.indexOf('async deleteRosterOverride'));
const delFn = supaSrc.slice(supaSrc.indexOf('async deleteRosterOverride'), supaSrc.indexOf('subscribe(profile: Profile'));
check('7-3 supabaseStore: fetchSnapshot 이 driver_roster_overrides 조회 + 누락 테이블 허용 + rosterOverrides 반환', supaSrc.includes("sb.from('driver_roster_overrides').select('*')") && supaSrc.includes('isMissingTableError(rosterRes.error)') && supaSrc.includes('rosterOverrides,') && supaSrc.includes('rosterOverridesFromRows(rosterRes.data'));
check('7-4 supabaseStore.saveRosterOverrides: upsert onConflict driver_name · driver_roster_overrides 만 대상(dispatches 미접근)', saveFn.includes("from('driver_roster_overrides')") && saveFn.includes(".upsert(rows, { onConflict: 'driver_name' })") && !saveFn.includes('dispatches') && saveFn.includes('buildRosterOverrideRow('));
check('7-5 supabaseStore.deleteRosterOverride: driver_name 조건 삭제', delFn.includes(".delete()") && delFn.includes(".eq('driver_name', driverName)") && !delFn.includes('dispatches'));
const signInFn = supaSrc.slice(supaSrc.indexOf('async signIn'), supaSrc.indexOf('async signOut'));
const restoreFn = supaSrc.slice(supaSrc.indexOf('async restoreSession'), supaSrc.indexOf('async changePassword'));
check('7-6 supabaseStore 로그인: 퇴사 계정이면 로그아웃 후 "퇴사 처리된 계정이에요." · 세션 복원도 차단', signInFn.includes('fetchResignedDriverNames()') && signInFn.includes('new Error(RESIGNED_LOGIN_MESSAGE)') && signInFn.includes('await sb.auth.signOut()') && restoreFn.includes('fetchResignedDriverNames()') && restoreFn.includes('return null'));
check('7-7 supabaseStore: 퇴사 명단 조회 실패·표 없음은 빈 목록(로그인을 막지 않음)', supaSrc.includes('async function fetchResignedDriverNames') && supaSrc.includes("from('driver_roster_overrides')\n      .select('driver_name, status')\n      .eq('status', '퇴사')") && supaSrc.includes('return new Set();'));
check('7-8 supabaseStore: 편성 변경 실시간 구독은 별도 채널(표 없을 때 본 채널에 영향 없음)', supaSrc.includes("sb.channel(`manibus-roster-${profile.id}-${Date.now()}`)") && supaSrc.includes("table: 'driver_roster_overrides'") && supaSrc.includes('sb.removeChannel(rosterChannel)'));
const localSrc = readFileSync(path.join(root, 'src/lib/store/localStore.ts'), 'utf8');
check('7-9 localStore: 퇴사 로그인 차단·세션 차단·rosterOverrides 스냅샷 포함', localSrc.includes('RESIGNED_LOGIN_MESSAGE') && localSrc.includes("rosterOverrides: readJSON<RosterOverrideMap>(K.rosterOverrides, {})") && localSrc.includes('rosterOverrides: \'manibus.v1.roster_overrides\'') && localSrc.includes('rosterOverrideFromRow(row)'));
const schemaSrc = readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
check('7-10 schema.sql: driver_roster_overrides 테이블 컬럼·제약(status/group_idx/first_shift)', /create table if not exists public\.driver_roster_overrides \([\s\S]*?driver_name text primary key[\s\S]*?status text not null default '고정' check \(status in \('고정', '예비', '퇴사'\)\)[\s\S]*?route text[\s\S]*?car text[\s\S]*?group_idx integer check \(group_idx is null or \(group_idx between 0 and 3\)\)[\s\S]*?first_shift text check \(first_shift is null or first_shift in \('오전', '오후'\)\)[\s\S]*?ref_date date[\s\S]*?updated_at timestamptz not null default now\(\)[\s\S]*?updated_by text[\s\S]*?\);/.test(schemaSrc));
check('7-11 schema.sql: RLS 활성 + 기사 읽기/관리자 쓰기 정책 2종 + updated_at 트리거 + realtime 게시', schemaSrc.includes('alter table public.driver_roster_overrides enable row level security;') && schemaSrc.includes('create policy "roster_override_select_all" on public.driver_roster_overrides') && schemaSrc.includes('create policy "roster_override_admin_write" on public.driver_roster_overrides') && schemaSrc.includes('create trigger trg_roster_override_updated') && /'driver_roster_overrides'\n  \]/.test(schemaSrc));
const rosterCardSrc = readFileSync(path.join(root, 'src/components/RosterAdminCard.tsx'), 'utf8');
const editSrc = readFileSync(path.join(root, 'src/components/RosterEditSheet.tsx'), 'utf8');
const changeSrc = readFileSync(path.join(root, 'src/components/RosterChangeSheet.tsx'), 'utf8');
const adminSrc = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
const adminAppSrc = readFileSync(path.join(root, 'src/pages/admin/AdminApp.tsx'), 'utf8');
check('7-12 관리자 탭은 4개 그대로 (탭 추가 없음) · 편성 관리는 배차 탭 안 카드', (adminAppSrc.match(/label: '/g) || []).length === 4 && adminSrc.includes('<RosterAdminCard') && adminSrc.includes('date={rangeFrom}'));
check('7-13 RosterAdminCard: 제목 기사별 편성 관리 · 변동 감지 · + 기사 추가 · listEffectiveRoster/detectRosterChanges 사용', rosterCardSrc.includes('기사별 편성 관리') && rosterCardSrc.includes('변동 감지') && rosterCardSrc.includes('+ 기사 추가') && rosterCardSrc.includes('listEffectiveRoster(snapshot?.rosterOverrides)') && rosterCardSrc.includes('detectRosterChanges({') && rosterCardSrc.includes('offDutyNames: offDutyNamesFromDispatchDay(day)') && rosterCardSrc.includes('store.saveRosterOverrides(') && rosterCardSrc.includes('store.deleteRosterOverride('));
check('7-14 RosterEditSheet: 상태(고정/예비/퇴사) · 노선 · 고정 차번호 · 휴무조 · 첫 근무 · 저장/기본값/닫기', editSrc.includes('ROSTER_STATUSES.map') && editSrc.includes('ROSTER_ROUTES.map') && editSrc.includes('ROSTER_GROUPS.map') && editSrc.includes('ROSTER_SHIFTS.map') && editSrc.includes('고정 차번호') && editSrc.includes('휴무조') && editSrc.includes('첫 근무') && editSrc.includes('저장') && editSrc.includes('기본값') && editSrc.includes('닫기') && editSrc.includes('퇴사 처리하면 로그인·출발 알람·예상 근무 캘린더에서 빠지고'));
check('7-15 RosterChangeSheet: "변경 N건 감지됨 · 편성표에 반영할까요?" · 개별 체크 · 선택 항목 반영 · 닫기', changeSrc.includes('변경 {items.length}건 감지됨 · 편성표에 반영할까요?') && changeSrc.includes('type="checkbox"') && changeSrc.includes('선택 항목 반영') && changeSrc.includes('닫기') && changeSrc.includes('defaultChecked'));
check('7-16 DispatchAdminPage: replaceDispatchDay 저장 후 detectRosterChanges 호출 + 시트 반영 시 saveRosterOverrides(rosterChanges.date)', adminSrc.includes('await store.replaceDispatchDay(preview.date, clean)') && adminSrc.includes('detectRosterChanges({') && adminSrc.includes('setRosterChanges({ date: preview.date, items: detected })') && adminSrc.includes('store.saveRosterOverrides(inputs, profile?.name ?? \'관리자\', rosterChanges.date)') && adminSrc.includes('<RosterChangeSheet'));
const allNewSrc = [rosterCardSrc, editSrc, changeSrc, adminSrc].join('\n');
check('7-17 "자리 승계" 버튼 없음 (요청대로 넣지 않음)', !allNewSrc.includes('자리 승계'));
check('7-18 원본 dispatches 삭제·수정 코드는 기존 replaceDispatchDay 경로 그대로 (편성 저장은 dispatches 미접근)', !saveFn.includes('dispatches') && !rosterCardSrc.includes("from('dispatches')") && adminSrc.includes("store.saveRosterOverrides"));

// ── 8. 스티어링: 사고 배너를 노선·내비 위로 · 기사 탭 순서 ─────────────────
const dispatchPageSrc = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
const routePageSrc = readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8');
const driverAppSrc = readFileSync(path.join(root, 'src/pages/driver/DriverApp.tsx'), 'utf8');
const dispatchBoardSrc = readFileSync(path.join(root, 'src/components/DispatchBoard.tsx'), 'utf8');
const seedDispatchSrc = readFileSync(path.join(root, 'src/data/seedDispatch.ts'), 'utf8');
const appCssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
check('8-1 배차 탭: 서울 돌발·고속도로 사고 배너 제거 (seoul-banner/ex-banner/폴링 없음)', !dispatchPageSrc.includes('seoul-banner') && !dispatchPageSrc.includes('seoulIncidentsClient') && !dispatchPageSrc.includes('exIncidents') && !dispatchPageSrc.includes('fetchSeoulIncidents') && !dispatchPageSrc.includes('fetchExIncidents'));
const navIdx = routePageSrc.indexOf('<section className="card card-nav">');
const seoulBannerIdx = routePageSrc.indexOf('className={`seoul-banner${seoulIncidentsOpen');
const exBannerIdx = routePageSrc.indexOf('className={`seoul-banner ex-banner is-${exIncidentChipSeverity');
check('8-2 노선·내비 탭: 서울 돌발 배너 + 고속도로 배너가 내비(card-nav) 위쪽에 배치', seoulBannerIdx > 0 && exBannerIdx > 0 && navIdx > 0 && seoulBannerIdx < navIdx && exBannerIdx < navIdx && seoulBannerIdx < exBannerIdx, `${seoulBannerIdx}/${exBannerIdx}/${navIdx}`);
check('8-3 노선·내비 탭: 기존 300m 노선 필터·폴링 로직 유지 · 0건이면 숨김 · 정류장 안내의 중복 칩 제거', routePageSrc.includes('filterIncidentsNearRoutes(seoulIncidents?.incidents ?? []') && routePageSrc.includes('filterExIncidentsForRoute(exIncidents?.items ?? [], route, seoulRouteLines)') && routePageSrc.includes('incidentBannerText(seoulIncidentList)') && routePageSrc.includes('exIncidentBannerText(exIncidentList)') && routePageSrc.includes('seoulIncidentList.length > 0 &&') && routePageSrc.includes('exIncidentList.length > 0 &&') && !routePageSrc.includes('incidentChipText') && !routePageSrc.includes('exIncidentChipText') && routePageSrc.includes('SEOUL_INCIDENTS_POLL_INTERVAL_MS') && routePageSrc.includes('EX_INCIDENTS_POLL_INTERVAL_MS'));
const tabOrder = [...driverAppSrc.matchAll(/\{ id: '([a-zA-Z]+)', label: '([^']+)'/g)].map((m) => `${m[1]}:${m[2]}`);
check('8-4 기사 하단 탭 순서 = 배차 → 노선·내비 → 전체 배차 → 신청 → 마감·공지', JSON.stringify(tabOrder) === JSON.stringify(['dispatch:배차', 'route:노선·내비', 'allDispatch:전체 배차', 'requests:신청', 'notices:마감·공지']), tabOrder.join(' | '));
check('8-5 기사 탭 전환·세션 복원 동작 유지 (onTabChange · sessionStorage)', driverAppSrc.includes('onTabChange={changeTab}') && driverAppSrc.includes('activeTab={tab}') && driverAppSrc.includes("sessionStorage.setItem(TAB_KEY, id)") && driverAppSrc.includes("{tab === 'route' && <RoutePage />}") && driverAppSrc.includes("{tab === 'allDispatch' && <AllDispatchPage />}"));

// sw · package
const requestsSrc = readFileSync(path.join(root, 'src/pages/driver/RequestsPage.tsx'), 'utf8');
const subTabOrder = [...requestsSrc.matchAll(/aria-pressed=\{sub === '(leave|maint|work)'\}[\s\S]{0,80}?\n\s+(내 근무|연차 신청|정비 요청)\n/g)].map((m) => `${m[1]}:${m[2]}`);
check('8-8 신청 탭 서브탭 3칸 순서 = 내 근무 | 연차 신청 | 정비 요청', JSON.stringify(subTabOrder) === JSON.stringify(['work:내 근무', 'leave:연차 신청', 'maint:정비 요청']), subTabOrder.join(' | '));
check('8-9 신청 탭 기본값 = 내 근무(work) · sessionStorage(manibus.driver.reqsub) 세 값 저장·복원', requestsSrc.includes("const SUB_KEY = 'manibus.driver.reqsub';") && requestsSrc.includes("return saved === 'leave' || saved === 'maint' ? saved : 'work';") && requestsSrc.includes('sessionStorage.setItem(SUB_KEY, next)') && requestsSrc.includes("useState<'leave' | 'maint' | 'work'>") && requestsSrc.includes("const changeSub = (next: 'leave' | 'maint' | 'work')"));
check('8-10 내 근무 탭에만 MyOffCalendarCard 렌더 (연차·정비 탭에서는 제거)', (requestsSrc.match(/<MyOffCalendarCard \/>/g) || []).length === 1 && requestsSrc.indexOf('<MyOffCalendarCard />') > requestsSrc.indexOf("sub === 'maint' ? (") && requestsSrc.indexOf('<MyOffCalendarCard />') > requestsSrc.indexOf('내 정비 요청 · 대차 현황'));
check('8-11 CSS: 신청 3칸 서브탭 3열 그리드 + 줄바꿈 없음', /\.chip-row\.sub-tabs \{[\s\S]{0,200}grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(readFileSync(path.join(root, 'src/styles/app.css'), 'utf8')) && /\.sub-tabs \.chip \{[\s\S]{0,160}white-space: nowrap/.test(readFileSync(path.join(root, 'src/styles/app.css'), 'utf8')));
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
// ── 8b. 관리자 배차 탭 4칸 서브탭 (전 노선 배차 | 배차 수정 | 편성 관리 | 민원 조회 · sw v56) ──
const adminSubOrder = [...adminSrc.matchAll(/aria-pressed=\{sub === '(dispatch|edit|roster|complaint)'\}[\s\S]{0,80}?\n\s+(전 노선 배차|배차 수정|편성 관리|민원 조회)\n/g)].map((m) => `${m[1]}:${m[2]}`);
check('8-12 관리자 배차 탭 서브탭 4칸 순서 = 전 노선 배차 | 배차 수정 | 편성 관리 | 민원 조회', JSON.stringify(adminSubOrder) === JSON.stringify(['dispatch:전 노선 배차', 'edit:배차 수정', 'roster:편성 관리', 'complaint:민원 조회']), adminSubOrder.join(' | '));
check('8-13 관리자 배차 서브탭 저장·복원: sessionStorage manibus.admin.dispatchsub · dispatch/edit/roster/complaint · 기본 dispatch · cols-4', adminSrc.includes("const ADMIN_DISPATCH_SUB_KEY = 'manibus.admin.dispatchsub';") && adminSrc.includes("return saved === 'edit' || saved === 'roster' || saved === 'complaint' ? saved : 'dispatch';") && adminSrc.includes('sessionStorage.setItem(ADMIN_DISPATCH_SUB_KEY, next)') && adminSrc.includes('useState<AdminDispatchSub>') && adminSrc.includes("className=\"chip-row sub-tabs cols-4\" role=\"group\" aria-label=\"배차 구분\""));
check('8-14 서브탭별 렌더: dispatch=전 노선 배차 현황 · edit=수정 배차표 + DirectSwapCard · roster=RosterAdminCard · complaint=ComplaintLookupCard', /sub === 'dispatch' && \([\s\S]{0,200}className="card card-dispatch"/.test(adminSrc) && /sub === 'edit' && \([\s\S]{0,400}className="card card-amended-admin"[\s\S]{0,20000}<DirectSwapCard \/>/.test(adminSrc) && /sub === 'roster' && \([\s\S]{0,200}<RosterAdminCard/.test(adminSrc) && /sub === 'complaint' && <ComplaintLookupCard \/>/.test(adminSrc));
check('8-15 변동 감지 결과 시트는 서브탭 조건 밖에서 항상 렌더', adminSrc.lastIndexOf("sub === 'roster' && (") < adminSrc.indexOf('{rosterChanges && (') && adminSrc.indexOf('{rosterChanges && (') < adminSrc.indexOf('<RosterChangeSheet'));
const maintAdminSrc = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
check('8-16 DirectSwapCard export 후 정비 탭 유지 + 배차 수정 칸에서 재사용', maintAdminSrc.includes('export function DirectSwapCard()') && maintAdminSrc.includes('<DirectSwapCard />') && adminSrc.includes("import { DirectSwapCard } from './MaintenancePage';") && adminSrc.includes('<DirectSwapCard />'));
const maintPageSrc = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
const cssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
const maintSubOrder = [...maintPageSrc.matchAll(/aria-pressed=\{sub === '(register|active)'\}[\s\S]{0,80}?\n\s+(등록|진행 중)\n/g)].map((m) => `${m[1]}:${m[2]}`);
check('8-17 관리자 정비 탭 서브탭 2칸 순서 = 등록 | 진행 중 · cols-2', JSON.stringify(maintSubOrder) === JSON.stringify(['register:등록', 'active:진행 중']) && maintPageSrc.includes('className="chip-row sub-tabs cols-2" role="group" aria-label="정비 구분"') && /\.chip-row\.sub-tabs\.cols-2 \{[\s\S]{0,120}grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(cssSrc), maintSubOrder.join(' | '));
check('8-18 정비 서브탭 저장·복원: sessionStorage manibus.admin.maintsub · register/active · 기본 register', maintPageSrc.includes("const MAINT_SUB_KEY = 'manibus.admin.maintsub';") && maintPageSrc.includes("sessionStorage.getItem(MAINT_SUB_KEY) === 'active' ? 'active' : 'register'") && maintPageSrc.includes('const changeSub = (next: \'register\' | \'active\')') && maintPageSrc.includes('sessionStorage.setItem(MAINT_SUB_KEY, next)'));
check('8-19 정비 서브탭별 렌더: register=DirectSwapCard · active=진행 중 정비 목록(MaintAdminCard)', /sub === 'register' \? \([\s\S]{0,120}<DirectSwapCard \/>/.test(maintPageSrc) && /activeMaintenance\.slice\(0, maintShow\.shown\)\.map[\s\S]{0,120}<MaintAdminCard/.test(maintPageSrc) && /\) : \([\s\S]{0,600}activeMaintenance\.length === 0/.test(maintPageSrc));
const noticesPageSrc = readFileSync(path.join(root, 'src/pages/admin/AdminNoticesPage.tsx'), 'utf8');
const noticeSubOrder = [...noticesPageSrc.matchAll(/aria-pressed=\{sub === '(all|personal)'\}[\s\S]{0,80}?\n\s+(전체 공지|개별 공지)\n/g)].map((m) => `${m[1]}:${m[2]}`);
check('8-20 관리자 공지 탭 서브탭 2칸 순서 = 전체 공지 | 개별 공지 · cols-2 · sessionStorage manibus.admin.noticesub', JSON.stringify(noticeSubOrder) === JSON.stringify(['all:전체 공지', 'personal:개별 공지']) && noticesPageSrc.includes('className="chip-row sub-tabs cols-2" role="group" aria-label="공지 구분"') && noticesPageSrc.includes("const NOTICE_SUB_KEY = 'manibus.admin.noticesub';") && noticesPageSrc.includes("sessionStorage.getItem(NOTICE_SUB_KEY) === 'personal' ? 'personal' : 'all'") && noticesPageSrc.includes('sessionStorage.setItem(NOTICE_SUB_KEY, next)'), noticeSubOrder.join(' | '));
check('8-21 공지 서브탭별 렌더: personal=PersonalNoticeAdminCard · all=새 공지 + 최근 공지', /sub === 'personal' \? \([\s\S]{0,120}<PersonalNoticeAdminCard \/>/.test(noticesPageSrc) && /\) : \([\s\S]{0,300}<h2>새 공지<\/h2>/.test(noticesPageSrc) && /<h2>최근 공지<\/h2>/.test(noticesPageSrc));
// ── 8c. 탭·서브탭 전환 시 맨 위로 스크롤 (sw v46) ──
const scrollTopSrc = readFileSync(path.join(root, 'src/lib/scrollTop.ts'), 'utf8');
check('8-22 scrollAppToTop 헬퍼: window.scrollTo(0,0) 즉시 + rAF 재실행 · 내부 컨테이너(.app/.app-content/main) 초기화', scrollTopSrc.includes('export function scrollAppToTop()') && scrollTopSrc.includes("window.scrollTo({ top: 0, left: 0, behavior: 'auto' })") && scrollTopSrc.includes('window.requestAnimationFrame(toTop)') && scrollTopSrc.includes("document.querySelectorAll<HTMLElement>('.app, .app-content, main')"));
const savedWin = globalThis.window;
const savedDoc = globalThis.document;
const scrollCalls = [];
const elApp = { scrollTop: 120 };
const elContent = { scrollTop: 40 };
const elMain = { scrollTop: 0 };
const docEl = { scrollTop: 300 };
const bodyEl = { scrollTop: 0 };
const scrollingEl = { scrollTop: 300 };
let rafCount = 0;
globalThis.window = { scrollTo: (...args) => scrollCalls.push(args), requestAnimationFrame: (fn) => { rafCount += 1; fn(); } };
globalThis.document = {
  scrollingElement: scrollingEl,
  documentElement: docEl,
  body: bodyEl,
  querySelectorAll: (sel) => (sel === '.app, .app-content, main' ? [elApp, elContent, elMain] : []),
};
scrollAppToTop();
check(
  '8-23 scrollAppToTop 동작: scrollTo({top:0,left:0,behavior:auto}) · window 내부 컨테이너 scrollTop 전부 0 · rAF 1회',
  scrollCalls.length === 2 &&
    JSON.stringify(scrollCalls[0]) === JSON.stringify([{ top: 0, left: 0, behavior: 'auto' }]) &&
    elApp.scrollTop === 0 && elContent.scrollTop === 0 && elMain.scrollTop === 0 &&
    scrollingEl.scrollTop === 0 && docEl.scrollTop === 0 && rafCount === 1,
  JSON.stringify(scrollCalls),
);
// scrollTo 옵션 미지원 브라우저 폴백: 인자 2개 (0, 0)
const fallbackCalls = [];
globalThis.window = { scrollTo: (...args) => { fallbackCalls.push(args); if (typeof args[0] === 'object') throw new Error('unsupported'); } };
scrollAppToTop();
check('8-24 scrollTo 옵션 미지원 폴백: window.scrollTo(0, 0) 호출', JSON.stringify(fallbackCalls[1]) === JSON.stringify([0, 0]), JSON.stringify(fallbackCalls));
globalThis.window = savedWin;
globalThis.document = savedDoc;
// 하단 탭(기사 5탭·관리자 4탭) + 상단 서브탭 4곳의 전환 함수가 모두 scrollAppToTop을 호출
const tabChangeBlocks = [driverAppSrc, adminAppSrc].map((s) => s.match(/const changeTab = \(id: string\) => \{[\s\S]{0,900}?\};/)?.[0] ?? '');
check('8-25 기사·관리자 하단 탭 전환(같은 탭 재탭 포함) 시 scrollAppToTop 호출', tabChangeBlocks.every((b) => b.includes('scrollAppToTop();') && b.indexOf('setTab(id);') < b.indexOf('scrollAppToTop();')) && driverAppSrc.includes("import { scrollAppToTop } from '../../lib/scrollTop';") && adminAppSrc.includes("import { scrollAppToTop } from '../../lib/scrollTop';"), tabChangeBlocks.map((b) => b.length).join(','));
const subChangeBlocks = [requestsSrc, adminSrc, maintPageSrc, noticesPageSrc].map((s) => s.match(/const changeSub = \(next: [^)]*\) => \{[\s\S]{0,260}?\};/)?.[0] ?? '');
check('8-26 서브탭 4곳(신청 3칸·관리자 배차 3칸·정비 2칸·공지 2칸) 전환 시 scrollAppToTop 호출', subChangeBlocks.every((b) => b.includes('scrollAppToTop();') && b.includes('sessionStorage.setItem(')) && [requestsSrc, adminSrc, maintPageSrc, noticesPageSrc].every((s) => s.includes("from '../../lib/scrollTop'")), subChangeBlocks.map((b) => b.length).join(','));
check('8-6 sw.js 캐시 manibus-shell-v58', swSrc.includes("const CACHE_NAME = 'manibus-shell-v58'"));
// ── 8d. 하단 탭 전환 시 상단 서브탭도 첫 칸으로 (sw v47) · 상단 서브탭 컬러 진하게 ──
const approvalsSrc = readFileSync(path.join(root, 'src/pages/admin/ApprovalsPage.tsx'), 'utf8');
const subTabResetSrc = readFileSync(path.join(root, 'src/lib/subTabReset.ts'), 'utf8');
check('8-27 하단 탭 서브탭 키 목록: 기사 신청(reqsub) 1개 · 관리자 배차/승인/정비/공지 4개', JSON.stringify(DRIVER_SUB_TAB_KEYS) === JSON.stringify(['manibus.driver.reqsub']) && JSON.stringify([...ADMIN_SUB_TAB_KEYS].sort()) === JSON.stringify(['manibus.admin.approvalsub', 'manibus.admin.dispatchsub', 'manibus.admin.maintsub', 'manibus.admin.noticesub']));
const savedSessionStorage = globalThis.sessionStorage;
const subKeyStore = new Map([
  ['manibus.tab.driver', 'requests'],
  ['manibus.tab.admin', 'dispatch'],
  ['manibus.driver.reqsub', 'maint'],
  ['manibus.admin.dispatchsub', 'roster'],
  ['manibus.admin.approvalsub', 'calendar'],
  ['manibus.admin.maintsub', 'active'],
  ['manibus.admin.noticesub', 'personal'],
  ['manibus.navActive', '{"route":"9500"}'],
]);
globalThis.sessionStorage = {
  getItem: (k) => (subKeyStore.has(k) ? subKeyStore.get(k) : null),
  setItem: (k, v) => {
    subKeyStore.set(k, String(v));
  },
  removeItem: (k) => {
    subKeyStore.delete(k);
  },
};
clearSubTabKeys(DRIVER_SUB_TAB_KEYS);
check('8-28 기사 하단 탭 전환: 신청 서브탭 기억 삭제 · 하단 탭 기억·관리자 서브탭·내비 기억은 유지', !subKeyStore.has('manibus.driver.reqsub') && subKeyStore.get('manibus.tab.driver') === 'requests' && subKeyStore.get('manibus.admin.dispatchsub') === 'roster' && subKeyStore.get('manibus.navActive') === '{"route":"9500"}');
clearSubTabKeys(ADMIN_SUB_TAB_KEYS);
check('8-29 관리자 하단 탭 전환: 배차·승인·정비·공지 서브탭 기억 모두 삭제 · 하단 탭 기억은 유지', ['manibus.admin.dispatchsub', 'manibus.admin.approvalsub', 'manibus.admin.maintsub', 'manibus.admin.noticesub'].every((k) => !subKeyStore.has(k)) && subKeyStore.get('manibus.tab.admin') === 'dispatch' && subKeyStore.get('manibus.tab.driver') === 'requests');
check('8-30 서브탭 기억 키가 없으면 각 화면 첫 칸: 신청 내 근무 · 배차 전 노선 배차 · 정비 등록 · 공지 전체 공지 · 승인 승인 목록', requestsSrc.includes("return saved === 'leave' || saved === 'maint' ? saved : 'work';") && adminSrc.includes("return saved === 'edit' || saved === 'roster' || saved === 'complaint' ? saved : 'dispatch';") && maintPageSrc.includes("sessionStorage.getItem(MAINT_SUB_KEY) === 'active' ? 'active' : 'register'") && noticesPageSrc.includes("sessionStorage.getItem(NOTICE_SUB_KEY) === 'personal' ? 'personal' : 'all'") && approvalsSrc.includes("sessionStorage.getItem(SUB_KEY) === 'calendar' ? 'calendar' : 'list'"));
check('8-31 서브탭 기억 키 상수 = 헬퍼 목록과 일치 (신청·배차·승인·정비·공지)', requestsSrc.includes("const SUB_KEY = 'manibus.driver.reqsub';") && adminSrc.includes("const ADMIN_DISPATCH_SUB_KEY = 'manibus.admin.dispatchsub';") && maintPageSrc.includes("const MAINT_SUB_KEY = 'manibus.admin.maintsub';") && noticesPageSrc.includes("const NOTICE_SUB_KEY = 'manibus.admin.noticesub';") && approvalsSrc.includes("const SUB_KEY = 'manibus.admin.approvalsub';") && DRIVER_SUB_TAB_KEYS.every((k) => subTabResetSrc.includes(`'${k}'`)) && ADMIN_SUB_TAB_KEYS.every((k) => subTabResetSrc.includes(`'${k}'`)));
check('8-32 기사 DriverApp: 하단 탭 클릭 시 서브탭 키 삭제 + resetSeq 증가 + RequestsPage key 재마운트(재탭 포함)', driverAppSrc.includes("import { clearSubTabKeys, DRIVER_SUB_TAB_KEYS } from '../../lib/subTabReset';") && driverAppSrc.includes('const [resetSeq, setResetSeq] = useState(0);') && /const changeTab = \(id: string\) => \{[\s\S]{0,900}?clearSubTabKeys\(DRIVER_SUB_TAB_KEYS\);\s*setResetSeq\(\(n\) => n \+ 1\);/.test(driverAppSrc) && driverAppSrc.includes('<RequestsPage key={`requests-${resetSeq}`} />'));
check('8-33 관리자 AdminApp: 하단 탭 클릭 시 서브탭 키 삭제 + resetSeq 증가 + 4개 화면 key 재마운트(재탭 포함)', adminAppSrc.includes("import { ADMIN_SUB_TAB_KEYS, clearSubTabKeys } from '../../lib/subTabReset';") && adminAppSrc.includes('const [resetSeq, setResetSeq] = useState(0);') && /const changeTab = \(id: string\) => \{[\s\S]{0,900}?clearSubTabKeys\(ADMIN_SUB_TAB_KEYS\);\s*setResetSeq\(\(n\) => n \+ 1\);/.test(adminAppSrc) && adminAppSrc.includes('<DispatchAdminPage key={`dispatch-${resetSeq}`} />') && adminAppSrc.includes('<ApprovalsPage key={`approvals-${resetSeq}`} />') && adminAppSrc.includes('<MaintenancePage key={`maintenance-${resetSeq}`} />') && adminAppSrc.includes('<AdminNoticesPage key={`notices-${resetSeq}`} />'));
globalThis.sessionStorage = savedSessionStorage;
check('8-34 CSS: 상단 서브탭 컬러 진하게 (주간 선택=진한 빨강+흰 글자, 미선택=흰 바탕+진한 글자·테두리, 야간 선택·미선택 대비)', /\.sub-tabs \.chip\.active \{[\s\S]{0,200}background: #a01818;[\s\S]{0,80}color: #ffffff;/.test(cssSrc) && /\.sub-tabs \.chip \{[\s\S]{0,260}color: #23272e;[\s\S]{0,80}border: 1\.5px solid #b4bcc7;/.test(cssSrc) && /\.chip-row\.sub-tabs \{[\s\S]{0,220}background: #e7eaef;/.test(cssSrc) && /html\[data-theme='dark'\] \.chip-row\.sub-tabs \{[\s\S]{0,160}background: rgb\(255 255 255 \/ 0\.08\);/.test(cssSrc) && /html\[data-theme='dark'\] \.sub-tabs \.chip \{[\s\S]{0,160}background: #23262d;[\s\S]{0,80}color: #e6e8ec;/.test(cssSrc) && /html\[data-theme='dark'\] \.sub-tabs \.chip\.active \{[\s\S]{0,160}background: #dc2626;[\s\S]{0,80}color: #ffffff;/.test(cssSrc));
// ── 8e. 관리자 편성 관리: 전체 제거 · SP 칩 · 휴무조 순 정렬 · 노선 순서 1000→1400→1500→9500 (sw v47) ──
check('8-35 노선 필터 칩 = 1000 | 1400 | 1500 | 9500 | SP (전체 없음 · 기본 1000 · SP 맨 끝)', JSON.stringify(ROSTER_FILTERS) === JSON.stringify(['1000번', '1400번', '1500번', '9500번', 'SP']) && DEFAULT_ROSTER_FILTER === '1000번' && ROSTER_SP_FILTER === 'SP' && !ROSTER_FILTERS.includes('전체') && rosterCardSrc.includes('ROSTER_FILTERS.map((option) => (') && rosterCardSrc.includes("option === ROSTER_SP_FILTER ? ROSTER_SP_FILTER : option.replace('번', '')") && !rosterCardSrc.includes("['전체', ...ROSTER_ROUTES]"));
const rvBase = [
  { name: '박다', status: '고정', route: '9500번', car: '4559', group: 1, firstShift: '오후', overridden: false, isNew: false },
  { name: '김가', status: '고정', route: '9500번', car: '4559', group: 1, firstShift: '오전', overridden: false, isNew: false },
  { name: '이나', status: '고정', route: '9500번', car: '4550', group: 1, firstShift: '오후', overridden: false, isNew: false },
  { name: '조라', status: '고정', route: '9500번', car: '4501', group: 3, firstShift: '오전', overridden: false, isNew: false },
  { name: '최마', status: '고정', route: '9500번', car: '4530', group: 0, firstShift: '오후', overridden: false, isNew: false },
  { name: '한바', status: '예비', route: '9500번', car: '4600', group: 2, firstShift: '오전', overridden: true, isNew: false },
  { name: '서사', status: '퇴사', route: '9500번', car: '4610', group: 1, firstShift: '오전', overridden: true, isNew: false },
  { name: '강아', status: '예비', route: null, car: null, group: null, firstShift: null, overridden: false, isNew: false },
];
const rvMerged = buildRosterView(rvBase, ['한바', '강아', '새봄', '김가', '  ', '한바']);
check('8-36 buildRosterView: profiles 기준 SP 기사 합치기 · 이름 중복 없음 · 기존 퇴사·고정 상태 유지', rvMerged.length === rvBase.length + 1 && rvMerged.filter((e) => e.name === '한바').length === 1 && rvMerged.find((e) => e.name === '새봄')?.status === '예비' && rvMerged.find((e) => e.name === '새봄')?.route === null && rvMerged.find((e) => e.name === '김가')?.status === '고정' && rvMerged.find((e) => e.name === '서사')?.status === '퇴사', JSON.stringify(rvMerged.map((e) => e.name)));
check('8-37 filterRosterEntries: 9500 = 고정+퇴사(예비 제외) · SP = 예비+노선 없는 퇴사 (노선 있는 퇴사는 SP에서 제외) · 1000 없음', JSON.stringify(filterRosterEntries(rvMerged, '9500번').map((e) => e.name).sort()) === JSON.stringify(['이나', '김가', '박다', '서사', '조라', '최마'].sort()) && JSON.stringify(filterRosterEntries(rvMerged, 'SP').map((e) => e.name).sort()) === JSON.stringify(['강아', '새봄', '한바'].sort()) && filterRosterEntries(rvMerged, '1000번').length === 0, JSON.stringify(filterRosterEntries(rvMerged, 'SP').map((e) => e.name)));
const rvResignedSp = [...rvMerged, { name: '퇴사엠', status: '퇴사', route: null, car: null, group: null, firstShift: null, overridden: true, isNew: false }];
check('8-38 퇴사자 표시: 노선 있는 퇴사는 그 노선 칩에, 노선 없는 퇴사는 SP 칩에 퇴사 표시로 남아 확인·복원 가능', filterRosterEntries(rvResignedSp, '9500번').some((e) => e.name === '서사' && e.status === '퇴사') && !filterRosterEntries(rvResignedSp, 'SP').some((e) => e.name === '서사') && filterRosterEntries(rvResignedSp, 'SP').some((e) => e.name === '퇴사엠' && e.status === '퇴사'));
const sorted9500 = visibleRosterEntries(rvBase, ['새봄'], '9500번');
check('8-39 정렬: 휴무조 0→3(없으면 맨 뒤) → 같은 조 차량번호 오름차순 → 오전 먼저 → 이름 가나다', JSON.stringify(sorted9500.map((e) => e.name)) === JSON.stringify(['최마', '이나', '김가', '박다', '서사', '조라']), sorted9500.map((e) => e.name).join(','));
const sortedSp = visibleRosterEntries(rvBase, ['새봄'], 'SP');
check('8-40 SP 칩 정렬: 휴무조 있는 기사 먼저, 휴무조 없는 SP 기사는 맨 뒤(이름 가나다)', JSON.stringify(sortedSp.map((e) => e.name)) === JSON.stringify(['한바', '강아', '새봄']), sortedSp.map((e) => e.name).join(','));
const tieSort = sortRosterEntries([
  { name: '하나', status: '고정', route: '9500번', car: '4559', group: 1, firstShift: '오전', overridden: false, isNew: false },
  { name: '가나', status: '고정', route: '9500번', car: '4559', group: 1, firstShift: '오전', overridden: false, isNew: false },
]);
check('8-41 정렬 동률: 같은 조·차량·첫 근무면 이름 가나다순', tieSort[0].name === '가나' && tieSort[1].name === '하나');
check('8-42 RosterAdminCard: profiles 기사 명단(listDriverProfiles · role driver) 합쳐 SP 표시 · 필터·정렬은 rosterView · 기본 필터 1000', rosterCardSrc.includes('listDriverProfiles()') && rosterCardSrc.includes("item.role === 'driver'") && rosterCardSrc.includes('visibleRosterEntries(roster, profileNames, routeFilter)') && rosterCardSrc.includes('useState<string>(DEFAULT_ROSTER_FILTER)') && rosterCardSrc.includes('filtered.length}명') && rosterCardSrc.includes("status: isSp ? '예비' : '고정'"));
check('8-43 노선 표시 순서 = 1000 → 1400 → 1500 → 9500 (노선·내비 칩 · 편성 시트 · 시드 배차표 순서)', JSON.stringify(ROUTE_DISPLAY_ORDER) === JSON.stringify(['1000번', '1400번', '1500번', '9500번']) && routePageSrc.includes('ROUTE_DISPLAY_ORDER.map((name) => (') && JSON.stringify(SEED_DISPATCH.routeOrder) === JSON.stringify(['1000번', '1400번', '1500번', '9500번']) && editSrc.includes('ROSTER_ROUTES.map'));
const forecastSrc = readFileSync(path.join(root, 'src/lib/dispatchForecast.ts'), 'utf8');
const dispatchDaySrc = readFileSync(path.join(root, 'src/lib/dispatchDay.ts'), 'utf8');
const seedStoreSrc = readFileSync(path.join(root, 'src/data/seedStore.ts'), 'utf8');
const allDispatchSrc = readFileSync(path.join(root, 'src/pages/driver/AllDispatchPage.tsx'), 'utf8');
check('8-44 공용 노선 순서 전면 통일 = 1000 → 1400 → 1500 → 9500 (ROUTE_NAMES · ROUTE_DISPLAY_ORDER · DAY_ROUTES · FORECAST_ROUTES · 시드 routeOrder · seedStore fallback · 전체 배차 칩)', JSON.stringify(ROUTE_NAMES) === JSON.stringify(['1000번', '1400번', '1500번', '9500번']) && JSON.stringify(ROUTE_DISPLAY_ORDER) === JSON.stringify(ROUTE_NAMES) && dispatchDaySrc.includes("export const DAY_ROUTES = ['1000번', '1400번', '1500번', '9500번'] as const;") && forecastSrc.includes("export const FORECAST_ROUTES: readonly ForecastRoute[] = ['1000번', '1400번', '1500번', '9500번'];") && JSON.stringify(SEED_DISPATCH.routeOrder) === JSON.stringify(['1000번', '1400번', '1500번', '9500번']) && seedStoreSrc.includes("['1000번', '1400번', '1500번', '9500번']") && !allDispatchSrc.includes('driverRouteOrder') && allDispatchSrc.includes('{routeOrder.map((name) => (') && allDispatchSrc.includes('routeOrder={routeOrder}'));
check('8-45 전체 노선 배차표 제목 뒤 괄호 날짜 문구 제거 (기사 전체 배차 · 관리자 전 노선 배차 현황)', allDispatchSrc.includes('<h2>전체 노선 배차표</h2>') && !allDispatchSrc.includes('전체 노선 배차표{') && adminSrc.includes('<h2>전 노선 배차 현황</h2>'));
// ── 8f. 고정↔SP 정확 분류 (2027-01-01~04 밴드 승무지시서 셀 배경색 RGB 판독 · sw v48) ──
// 흰색 칸 = 고정 114명(1000 28 · 1400 30 · 1500 30 · 9500 26) / 연초록 칸 = SP 36명 / profiles 기사 150명 = 114 + 36 (겹침 0)
const VERIFIED_FIXED_114 = ['강대철', '강부근', '강신천', '고지한', '고해창', '구재훈', '권오화', '권현태', '김교일', '김기원', '김남수', '김대행', '김대환', '김덕권', '김병두', '김석봉', '김석주', '김성화', '김수원', '김승범', '김영기', '김영석', '김우섭', '김재우', '김준영', '김지현', '김철', '김필균', '김현태', '김형수', '김희화', '나경채', '문건우', '문명열', '박국관', '박기현', '박세영', '박수성', '박은영', '박준혁', '박철성', '박철희', '박희철', '박희형', '배정민', '백승련', '석성근', '손혜연', '송준석', '신대환', '신원호', '신윤환', '심서준', '오경화', '오현준', '옥현우', '우근제', '우기종', '유선태', '유송현', '유영옥', '유정호', '유희도', '윤경상', '윤병우', '이건희', '이광헌', '이광희', '이상호', '이성은', '이세훈', '이수용', '이시행', '이영인', '이용석', '이우관', '이정제', '이종운', '이준표', '이지윤', '이창근', '이창수', '이창원', '이현우', '이후기', '이흥희', '임병수', '임성호', '전진호', '정기만', '정상오', '정선우', '정연수', '정영석', '정진승', '정진용', '조병배', '조용길', '조큰빛', '조한규', '차익민', '최남규', '최명배', '최민혁', '최석호', '최영현', '최요셉', '최재의', '최준영', '추교안', '한상천', '한승연', '한영익', '홍순헌'];
const VERIFIED_SP_36 = ['강신원', '고효식', '구태준', '김기세', '김병훈', '김봉석', '김성태', '김운', '김제학', '김종식', '김태훈', '김현', '김효철', '박동환', '박영하', '박태민', '배주영', '신범준', '신채완', '이남희', '이세주', '이수동', '이영호', '이일석', '이철범', '임경환', '정완용', '정재현', '조현수', '주득균', '주정호', '최현호', '추성호', '한수홍', '한흥석', '허원'];
const VERIFIED_PROFILES_150 = ['강대철', '강부근', '강신원', '강신천', '고지한', '고해창', '고효식', '구재훈', '구태준', '권오화', '권현태', '김교일', '김기세', '김기원', '김남수', '김대행', '김대환', '김덕권', '김병두', '김병훈', '김봉석', '김석봉', '김석주', '김성태', '김성화', '김수원', '김승범', '김영기', '김영석', '김우섭', '김운', '김재우', '김제학', '김종식', '김준영', '김지현', '김철', '김태훈', '김필균', '김현', '김현태', '김형수', '김효철', '김희화', '나경채', '문건우', '문명열', '박국관', '박기현', '박동환', '박세영', '박수성', '박영하', '박은영', '박준혁', '박철성', '박철희', '박태민', '박희철', '박희형', '배정민', '배주영', '백승련', '석성근', '손혜연', '송준석', '신대환', '신범준', '신원호', '신윤환', '신채완', '심서준', '오경화', '오현준', '옥현우', '우근제', '우기종', '유선태', '유송현', '유영옥', '유정호', '유희도', '윤경상', '윤병우', '이건희', '이광헌', '이광희', '이남희', '이상호', '이성은', '이세주', '이세훈', '이수동', '이수용', '이시행', '이영인', '이영호', '이용석', '이우관', '이일석', '이정제', '이종운', '이준표', '이지윤', '이창근', '이창수', '이창원', '이철범', '이현우', '이후기', '이흥희', '임경환', '임병수', '임성호', '전진호', '정기만', '정상오', '정선우', '정연수', '정영석', '정완용', '정재현', '정진승', '정진용', '조병배', '조용길', '조큰빛', '조한규', '조현수', '주득균', '주정호', '차익민', '최남규', '최명배', '최민혁', '최석호', '최영현', '최요셉', '최재의', '최준영', '최현호', '추교안', '추성호', '한상천', '한수홍', '한승연', '한영익', '한흥석', '허원', '홍순헌'];
const realRoster = listEffectiveRoster();
const realMembers = listFixedRosterMembers();
const realByName = Object.fromEntries(realRoster.map((e) => [e.name, e]));
check(
  '8-46 고정 명부 114명 = 승무지시서 흰색 칸(고정) 114명과 정확히 일치 · 1000 28 / 1400 30 / 1500 30 / 9500 26',
  realRoster.length === 114 && JSON.stringify(realRoster.map((e) => e.name).sort()) === JSON.stringify([...VERIFIED_FIXED_114].sort()) &&
    ['1000번', '1400번', '1500번', '9500번'].map((r) => realRoster.filter((e) => e.route === r).length).join('/') === '28/30/30/26' &&
    realRoster.every((e) => e.status === '고정'),
  `len=${realRoster.length} routes=${['1000번', '1400번', '1500번', '9500번'].map((r) => realRoster.filter((e) => e.route === r).length).join('/')}`,
);
check(
  '8-47 listFixedRosterMembers: 예상 계산 대상 102명(forecast true) + 명부 전용 12명(forecast false) 분리',
  realMembers.length === 114 && realMembers.filter((m) => m.forecast).length === 102 && realMembers.filter((m) => !m.forecast).length === 12 &&
    realMembers.filter((m) => !m.forecast).every((m) => m.route === '1400번' || m.name === '박세영') &&
    Object.keys(ROSTER_ONLY_FIXED_DRIVERS).length === 12,
  `forecast=${realMembers.filter((m) => m.forecast).length} only=${realMembers.filter((m) => !m.forecast).length}`,
);
const only12 = {
  이용석: ['1400번', '1694', 1, '오전'],
  손혜연: ['1400번', '4718', 2, '오전'],
  김병두: ['1400번', '4718', 2, '오후'],
  최민혁: ['1400번', '4726', 2, '오후'],
  이우관: ['1400번', '4732', 0, '오후'],
  이건희: ['1400번', '4732', 0, '오전'],
  박수성: ['1400번', '4738', 1, '오전'],
  유송현: ['1400번', '4740', 0, '오전'],
  조용길: ['1400번', '4743', 1, '오후'],
  강부근: ['1400번', '4744', 3, '오후'],
  이준표: ['1400번', '4759', 0, '오후'],
  박세영: ['1500번', '4599', 2, '오전'],
};
check(
  '8-48 명부 전용 12명(1400번 11명 + 1500번 박세영): 노선·차량·휴무조·첫 근무 = 1/1~1/4 배차 + 1월 고정승무원 명부와 일치',
  Object.entries(only12).every(([name, [route, car, group, firstShift]]) => {
    const e = realByName[name];
    const m = ROSTER_ONLY_FIXED_DRIVERS[name];
    return e && e.route === route && e.car === car && e.group === group && e.firstShift === firstShift && e.status === '고정' && e.isNew === false && m && m.route === route && m.car === car && m.group === group && m.firstShift === firstShift;
  }),
  Object.entries(only12).filter(([name, [route, car, group, firstShift]]) => { const e = realByName[name]; return !e || e.route !== route || e.car !== car || e.group !== group || e.firstShift !== firstShift; }).map(([n]) => n).join(','),
);
const realView = (filter) => visibleRosterEntries(realRoster, VERIFIED_PROFILES_150, filter);
const realSp = realView(ROSTER_SP_FILTER);
check(
  '8-49 실제 profiles 기사 150명으로 편성 관리 칩별 인원 = 1000 28 · 1400 30 · 1500 30 · 9500 26 · SP 36',
  ['1000번', '1400번', '1500번', '9500번'].map((r) => realView(r).length).join('/') === '28/30/30/26' && realSp.length === 36 && 28 + 30 + 30 + 26 + 36 === 150,
  `1000 ${realView('1000번').length} · 1400 ${realView('1400번').length} · 1500 ${realView('1500번').length} · 9500 ${realView('9500번').length} · SP ${realSp.length}`,
);
check(
  '8-50 SP 36명 = 승무지시서 연초록 칸(SP) 36명과 정확히 일치 · 고정 114명과 겹침 0',
  JSON.stringify(realSp.map((e) => e.name).sort()) === JSON.stringify([...VERIFIED_SP_36].sort()) &&
    realSp.every((e) => e.status === '예비' && e.route === null) && realSp.filter((e) => realByName[e.name]).length === 0,
  realSp.map((e) => e.name).filter((n) => !VERIFIED_SP_36.includes(n)).join(','),
);
check(
  '8-51 고정 기사가 SP 탭에 없고(0명) SP 기사가 노선 탭에 없음(0명) · 이전에 SP로 샜던 1400번 11명·박세영은 제 노선 고정으로 표시',
  ['1000번', '1400번', '1500번', '9500번'].every((r) => realView(r).every((e) => VERIFIED_FIXED_114.includes(e.name))) &&
    realSp.every((e) => VERIFIED_SP_36.includes(e.name)) &&
    Object.keys(only12).every((name) => !realSp.some((e) => e.name === name)) &&
    realView('1400번').filter((e) => only12[e.name]).length === 11 && realView('1500번').some((e) => e.name === '박세영'),
  `SP에 남은 고정=${realSp.filter((e) => VERIFIED_FIXED_114.includes(e.name)).length}`,
);
check(
  '8-52 예상 캘린더 분리: 명부 전용 12명은 예상 null(노선 지정/미지정 모두) · 예상 대상 102명은 그대로 계산',
  Object.keys(only12).every((name) => getDispatchForecast(name, '2027-01-05') === null && getDispatchForecast(name, '2027-01-05', only12[name][0]) === null && forecastRouteForDriver(name, only12[name][0]) === null && forecastRouteForDriver(name) === null) &&
    getDispatchForecast('송준석', '2027-01-05') !== null && getDispatchForecast('추교안', '2027-01-05', '1400번') !== null && getDispatchForecast('이창수', '2027-01-05', '1000번') !== null && getDispatchForecast('박희철', '2027-01-05', '1500번') !== null,
);
// ── 8g. SP(예비) 기사 배차표 연초록 강조 (2027-01-02 · sw v49) ──
const spareDefault = buildSpareDriverChecker();
check(
  '8-53 SP 판정 기본(오버라이드 없음): SP 36명(정완용·조현수·김기세·강신원)=SP · 고정 114명(송준석·이흥희·박세영)=고정',
  spareDefault('정완용') === true && spareDefault('조현수') === true && spareDefault('김기세') === true && spareDefault('강신원') === true && spareDefault('송준석') === false && spareDefault('이흥희') === false && spareDefault('박세영') === false && spareDefault('') === false,
  ['정완용', '조현수', '송준석', '이흥희', '박세영'].map((n) => `${n}:${spareDefault(n)}`).join(','),
);
const spareOverrides = {
  정완용: { driverName: '정완용', status: '고정', route: '9500번', car: '4591', groupIdx: 0, firstShift: '오전', refDate: null },
  이흥희: { driverName: '이흥희', status: '예비', route: null, car: null, groupIdx: null, firstShift: null, refDate: null },
  조현수: { driverName: '조현수', status: '퇴사', route: null, car: null, groupIdx: null, firstShift: null, refDate: null },
};
const spareOverride = buildSpareDriverChecker(spareOverrides);
check(
  '8-54 SP 판정 오버라이드 반영: 정완용 고정 전환→흰색 · 이흥희 예비 전환→연초록 · 퇴사(조현수)는 SP 아님 · 무명령 SP(박동환)=연초록',
  spareOverride('정완용') === false && spareOverride('이흥희') === true && spareOverride('조현수') === false && spareOverride('박동환') === true && spareOverride('송준석') === false,
  ['정완용', '이흥희', '조현수', '박동환', '송준석'].map((n) => `${n}:${spareOverride(n)}`).join(','),
);
check(
  '8-55 DispatchBoard: SP 이름 칸 is-spare · SP 근무자 휴무 칩 is-spare · 기사 전체 배차·관리자 전 노선 배차 모두 isSpareName 전달',
  dispatchBoardSrc.includes("dt-name${isSpare ? ' is-spare' : ''}") &&
    dispatchBoardSrc.includes("off-chip is-spare${isMe ? ' is-me' : ''}") &&
    allDispatchSrc.includes('isSpareName={isSpareName}') &&
    adminSrc.includes('isSpareName={isSpareName}') &&
    allDispatchSrc.includes('buildSpareDriverChecker(snapshot.rosterOverrides)') &&
    adminSrc.includes('buildSpareDriverChecker(snapshot.rosterOverrides)'),
  `board=${dispatchBoardSrc.includes('is-spare')} driver=${allDispatchSrc.includes('isSpareName={isSpareName}')} admin=${adminSrc.includes('isSpareName={isSpareName}')}`,
);
check(
  '8-56 SP 색 대비: 주간 #e3eede / #1e3a1e · 야간 rgb(74 163 92 / 0.22) / #c8ecc8 (이름 칸·휴무 칩)',
  /\.dt-name\.is-spare\s*\{[^}]*background:\s*#e3eede;[^}]*color:\s*#1e3a1e;/.test(appCssSrc) &&
    /html\[data-theme='dark'\]\s+\.dt-name\.is-spare\s*\{[^}]*background:\s*rgb\(74 163 92 \/ 0\.22\);[^}]*color:\s*#c8ecc8;/.test(appCssSrc) &&
    /\.off-chip\.is-spare\s*\{[^}]*background:\s*#e3eede;[^}]*color:\s*#1e3a1e;/.test(appCssSrc) &&
    /html\[data-theme='dark'\]\s+\.off-chip\.is-spare\s*\{[^}]*background:\s*rgb\(74 163 92 \/ 0\.22\);[^}]*color:\s*#c8ecc8;/.test(appCssSrc),
);
check(
  '8-57 시드 배차표 기사명 오타 정정: 정원영·정완영 0건 · 정완용 7곳(SP 휴무 명단)',
  !seedDispatchSrc.includes('정원영') && !seedDispatchSrc.includes('정완영') &&
    (seedDispatchSrc.match(/정완용/g) || []).length === 7 &&
    SEED_DISPATCH.dates.some((d) => (d.spOffDuty ?? []).includes('정완용')),
  `정원영=${seedDispatchSrc.includes('정원영')} 정완영=${seedDispatchSrc.includes('정완영')} 정완용=${(seedDispatchSrc.match(/정완용/g) || []).length}`,
);
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

check('8-7 package.json test:roster 스크립트', pkg.scripts && pkg.scripts['test:roster'] === 'node scripts/test-roster-management.mjs');

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
