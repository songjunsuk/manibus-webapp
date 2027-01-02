// 익일 정상 배차 시 정비 자동 완료(오발송 방지 가드 포함) · v40 부가 보강 단위 테스트
// 실행: npm run test:auto-complete-maintenance  (node scripts/test-auto-complete-maintenance.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-auto-complete-maint');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/autoCompleteMaintenance.ts')}';`,
    `export * from '${join('src/lib/dispatchDay.ts')}';`,
    `export * from '${join('src/lib/directSwap.ts')}';`,
    `export { applyOfficial9500ToDispatch, lookupOfficial9500 } from '${join('src/data/official9500.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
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
  findAutoCompleteCandidates,
  buildAutoCompleteAdminNote,
  autoCompleteNoteSuffix,
  autoCompleteToast,
  buildDispatchDay,
  applyDayRowOverrides,
  applyOfficial9500ToDispatch,
  lookupOfficial9500,
  SEED_DISPATCH,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const seedDay = (key) => clone(SEED_DISPATCH.dates.find((day) => day.key === key));

// 테스트용 기준 배차표: 1/3 9500번에 4585가 정상(오전 09·오후 09)으로 들어 있는 시드
const jan3 = seedDay('2027-01-03');
const jan1 = seedDay('2027-01-01');
const jan2 = seedDay('2027-01-02');

check('0-1 시드 1/3 에 4585 정상 행 존재', ['오전', '오후'].every((shift) =>
  jan3.routes['9500번'].shifts[shift].rows.some((row) => String(row.car) === '4585')));
check('0-2 시드 1/1 9500 정비휴차(reserveOffDuty)에 4585 포함', (jan1.routes['9500번'].reserveOffDuty ?? []).includes('4585'));

const maint = (over = {}) => ({
  id: over.id ?? 'm-1',
  driver_id: 'd-1',
  driver_name: '석성근',
  car: '4585호',
  category: '정비 대차',
  note: '정비 대차',
  date: '2027-01-02',
  status: '점검 중',
  replace_car: '4574호',
  admin_note: '정비 대차',
  unread_for_driver: false,
  updated_at: '2027-01-02T00:00:00.000Z',
  direct: true,
  ...over,
});

const ids = (list) => list.map((m) => m.id).join(',') || '(none)';

// ── 1. 정상 배차 시 매칭 ────────────────────────────────────
const normal = findAutoCompleteCandidates([maint()], jan3, '2027-01-03');
check('1-1 1/2 정비(4585→4574) 건이 1/3 정상 배차표에서 자동 완료 후보로 매칭', normal.length === 1 && normal[0].id === 'm-1', ids(normal));

// 시드 1/3 배차표: 4585가 정상 행 → 매칭. 시드 1/2 배차표: m.date === targetDate → 제외
const sameDay = findAutoCompleteCandidates([maint()], jan2, '2027-01-02');
check('1-2 같은 날짜(m.date === targetDate) 건은 제외', sameDay.length === 0, ids(sameDay));

// 정비일이 배차일보다 나중(미래)인 건 제외
const future = findAutoCompleteCandidates([maint({ id: 'm-future', date: '2027-01-04' })], jan3, '2027-01-03');
check('1-3 정비일이 배차일보다 이후(m.date > targetDate)인 건 제외', future.length === 0, ids(future));

// ── 2. 완료 건 제외 ─────────────────────────────────────────
const done = findAutoCompleteCandidates([maint({ status: '완료' })], jan3, '2027-01-03');
check('2-1 이미 완료인 건은 제외', done.length === 0, ids(done));

// ── 3. reserveOffDuty(정비휴차) 제외 ─────────────────────────
const dayWithOff = clone(jan3);
dayWithOff.routes['9500번'].reserveOffDuty = ['4585'];
const off = findAutoCompleteCandidates([maint()], dayWithOff, '2027-01-03');
check('3-1 targetDate reserveOffDuty 에 원차가 있으면 제외', off.length === 0, ids(off));
// 실제 시드 1/1: 4585가 정상 행에는 없고 reserveOffDuty 에만 있어 어느 조건으로든 제외
const jan1Check = findAutoCompleteCandidates([maint({ date: '2026-12-31' })], jan1, '2027-01-01');
check('3-2 시드 1/1(정비휴차 4585)에서는 자동 완료되지 않음', jan1Check.length === 0, ids(jan1Check));

// ── 4. targetDate 에 같은 원차의 대차가 또 있으면 제외 ─────────
const otherSwapOnDay = maint({ id: 'm-other', driver_name: '권현태', date: '2027-01-03', car: '4585호', replace_car: '4574호' });
const withDirect = findAutoCompleteCandidates([maint(), otherSwapOnDay], jan3, '2027-01-03');
check('4-1 targetDate 에 같은 원차(4585) 직접 대차 건이 있으면 제외', withDirect.length === 0, ids(withDirect));

const otherUsingAsLoaner = maint({ id: 'm-loan', driver_name: '김철', date: '2027-01-02', car: '4602호', replace_car: '4585호' });
const asLoaner = findAutoCompleteCandidates([maint(), otherUsingAsLoaner], jan3, '2027-01-03');
check('4-2 다른 활성 건이 m.car 를 대차 차량(replace_car)으로 쓰는 중이면 그 건(m-1)은 제외',
  !asLoaner.some((m) => m.id === 'm-1'), ids(asLoaner));

// ── 5. 메모에 정비휴차·휴차·점검·입고 표시가 있으면 제외 ─────────
for (const [label, marker] of [['정비휴차', '정비휴차'], ['휴차', '휴차'], ['점검', '점검'], ['입고', '입고']]) {
  const dayNote = clone(jan3);
  dayNote.routes['9500번'].notes = [`4585 ${marker}`];
  const r1 = findAutoCompleteCandidates([maint()], dayNote, '2027-01-03');
  check(`5-1 노선 메모에 '${label}' 표시가 있으면 제외`, r1.length === 0, ids(r1));
}
const rowNoteRows = [
  { route: '9500번', shift: '오전', order: '09', driverName: '권현태', car: '4585', trips: [], note: '4585 정비휴차' },
];
const r2 = findAutoCompleteCandidates([maint()], jan3, '2027-01-03', { rows: rowNoteRows });
check('5-2 저장한 행 메모에 정비휴차 표시가 있으면 제외', r2.length === 0, ids(r2));
const cleanRows = [
  { route: '9500번', shift: '오전', order: '09', driverName: '권현태', car: '4585', trips: [], note: '' },
];
const r3 = findAutoCompleteCandidates([maint()], jan3, '2027-01-03', { rows: cleanRows });
check('5-3 행 메모가 비어 있으면 정상 매칭 유지', r3.length === 1, ids(r3));

// ── 6. 원차가 없으면(다른 차량만 배차) 제외 ────────────────────
const noCarDay = clone(jan3);
Object.values(noCarDay.routes).forEach((rd) => {
  (['오전', '오후']).forEach((shift) => {
    const d = rd.shifts?.[shift];
    if (!d) return;
    d.rows.forEach((row) => {
      if (String(row.car) === '4585') row.car = '4574';
    });
  });
});
const missing = findAutoCompleteCandidates([maint()], noCarDay, '2027-01-03');
check('6-1 다른 차량만 배차돼 있고 원차(4585)가 없으면 제외', missing.length === 0, ids(missing));

// ── 7. 차량번호 정규화 매칭 ───────────────────────────────────
for (const [label, car] of [
  ['숫자만 "4585"', '4585'],
  ['"4585호"', '4585호'],
  ['"경기70바4585"', '경기70바4585'],
  ['" 4585 호 "', ' 4585 호 '],
]) {
  const r = findAutoCompleteCandidates([maint({ car })], jan3, '2027-01-03');
  check(`7-1 원차 표기 정규화 매칭: ${label}`, r.length === 1, ids(r));
}
const rowNormalizedDay = clone(jan3);
Object.values(rowNormalizedDay.routes).forEach((rd) => {
  (['오전', '오후']).forEach((shift) => {
    rd.shifts?.[shift]?.rows.forEach((row) => {
      if (String(row.car) === '4585') row.car = '4585호';
    });
  });
});
check('7-2 배차표 행이 "4585호" 표기여도 숫자 기준 매칭', findAutoCompleteCandidates([maint({ car: '4585' })], rowNormalizedDay, '2027-01-03').length === 1);

// ── 8. 여러 건 중 조건 맞는 건만 ──────────────────────────────
const mixed = [
  maint({ id: 'ok-1', car: '4585호', date: '2027-01-02' }),
  maint({ id: 'no-1', car: '9999호', date: '2027-01-02' }),
  maint({ id: 'no-2', car: '7777호', date: '2027-01-03' }),
  maint({ id: 'no-3', car: '4585호', date: '2027-01-01', status: '완료' }),
];
const mixedOut = findAutoCompleteCandidates(mixed, jan3, '2027-01-03');
check('8-1 조건을 만족하는 건(ok-1)만 골라냄', mixedOut.length === 1 && mixedOut[0].id === 'ok-1', ids(mixedOut));

// 진입 가드: 배차표 없음·빈 입력
check('8-2 dispatchDay 없음·targetDate 없음이면 빈 배열', findAutoCompleteCandidates([maint()], null, '2027-01-03').length === 0 && findAutoCompleteCandidates([maint()], jan3, '').length === 0);

// ── 9. buildDispatchDay 로 저장 직후 만든 배차표로 검사 ─────────
const jan3Base = clone(jan3);
const savedRows = jan3.routes['9500번'].shifts['오전'].rows.map((row, index) => ({
  route: '9500번',
  shift: '오전',
  order: row.seq,
  driverName: row.driver,
  car: row.car,
  trips: jan3.routes['9500번'].shifts['오전'].tripLabels
    .map((label, ti) => ({ label, ...row.trips[ti] }))
    .filter((trip) => trip.start)
    .map((trip) => ({ label: trip.label, start: trip.start, end: trip.end })),
  note: '',
}));
savedRows.forEach((row, i) => { if (String(row.car) === '4585') savedRows[i].car = '4585호'; });
const savedDay = buildDispatchDay('2027-01-03', savedRows, jan3Base);
const viaSave = findAutoCompleteCandidates([maint()], savedDay, '2027-01-03', { rows: savedRows });
check('9-1 저장 직후 buildDispatchDay 결과로도 4585 정상 배차 매칭', viaSave.length === 1, ids(viaSave));
// 저장본(오전·오후)에서 4585를 빼고 4574 대차만 남긴 저장본 → 완료 아님
const savedRowsBoth = ['오전', '오후'].flatMap((shift) => {
  const detail = jan3.routes['9500번'].shifts[shift];
  return detail.rows.map((row) => ({
    route: '9500번',
    shift,
    order: row.seq,
    driverName: row.driver,
    car: String(row.car) === '4585' ? '4574' : row.car,
    trips: detail.tripLabels
      .map((label, ti) => ({ label, ...row.trips[ti] }))
      .filter((trip) => trip.start)
      .map((trip) => ({ label: trip.label, start: trip.start, end: trip.end })),
    note: '',
  }));
});
const stillSwappedDay = buildDispatchDay('2027-01-03', savedRowsBoth, jan3Base);
check('9-2 저장본에 여전히 4574(대차)만 있고 4585가 없으면 완료 안 함',
  findAutoCompleteCandidates([maint()], stillSwappedDay, '2027-01-03', { rows: savedRowsBoth }).length === 0);

// ── 10. 완료 메모·토스트 문구 ────────────────────────────────
check('10-1 자동 완료 메모 문구', autoCompleteNoteSuffix('2027-01-03') === '1/3 배차표 정상 배차 확인 · 자동 완료', autoCompleteNoteSuffix('2027-01-03'));
check('10-2 기존 메모가 있으면 줄바꿈으로 보존',
  buildAutoCompleteAdminNote('정비 대차', '2027-01-03') === '정비 대차\n1/3 배차표 정상 배차 확인 · 자동 완료',
  buildAutoCompleteAdminNote('정비 대차', '2027-01-03'));
check('10-3 기존 메모가 비면 자동 완료 문구만',
  buildAutoCompleteAdminNote('', '2027-01-03') === '1/3 배차표 정상 배차 확인 · 자동 완료' && buildAutoCompleteAdminNote(null, '2027-01-03') === '1/3 배차표 정상 배차 확인 · 자동 완료');
check('10-4 같은 문구가 이미 있으면 중복으로 붙이지 않음',
  buildAutoCompleteAdminNote('정비 대차\n1/3 배차표 정상 배차 확인 · 자동 완료', '2027-01-03') === '정비 대차\n1/3 배차표 정상 배차 확인 · 자동 완료');
check('10-5 관리자 토스트 문구', autoCompleteToast('2027-01-03', 2) === '1/3 정상 배차 확인 · 2건 자동 완료 알림 발송했어요.', autoCompleteToast('2027-01-03', 2));

// ── 11. 연결 지점(소스) 가드 ────────────────────────────────
const adminSrc = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
const maintSrc = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
check('11-1 배차표 확정 반영(replaceDispatchDay) 직후에만 자동 완료 실행',
  adminSrc.includes('await store.replaceDispatchDay(preview.date, clean)') &&
  adminSrc.indexOf('findAutoCompleteCandidates(') > adminSrc.indexOf('await store.replaceDispatchDay(preview.date, clean)'));
check('11-2 기존 완료 버튼과 같은 경로(status 완료·unread_for_driver true·replace_car 비움)',
  adminSrc.includes("status: '완료'") && adminSrc.includes('unread_for_driver: true') && adminSrc.includes("replace_car: '',") &&
  maintSrc.includes('정비 완료 알림 보내기') && maintSrc.includes('unread_for_driver: true'));
check('11-3 페이지 로드·정비 탭에서 자동 완료를 호출하지 않음(오발송 방지)',
  !maintSrc.includes('findAutoCompleteCandidates') && !adminSrc.includes('useEffect(() => {\n    void') && (adminSrc.match(/findAutoCompleteCandidates\(/g) ?? []).length === 1);
const autoSrc = readFileSync(path.join(root, 'src/lib/autoCompleteMaintenance.ts'), 'utf8');
check('11-4 자동 완료 모듈은 순수 함수(React·supabase·fetch 없음)', !/from 'react'|supabase|fetch\(|window\.|localStorage/.test(autoSrc));
check('11-5 기존 완료 알림 버튼은 personal_notices/푸시를 보내지 않음(자동 완료도 동일 경로)',
  !maintSrc.includes('createPersonalNotice') && !maintSrc.includes('personal-notice-push'));

// ── 12. v40 부가 보강 (다중 백그라운드 푸시 lead_minutes_list · 평일 9500 보강) ──
const typesSrc = readFileSync(path.join(root, 'src/types/index.ts'), 'utf8');
const storeSrc = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
const ctxSrc = readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
check('12-1 PushSubscriptionPayload 에 lead_minutes_list?: number[]', /lead_minutes_list\?: number\[\];/.test(typesSrc));
check('12-2 supabaseStore.savePushSubscription upsert 에 lead_minutes_list 저장',
  storeSrc.includes('lead_minutes_list: sub.lead_minutes_list ?? [sub.lead_minutes]'));
const ctxListCalls = (ctxSrc.match(/lead_minutes_list:/g) ?? []).length;
check('12-3 AppContext savePushSubscription 호출 3곳 모두 lead_minutes_list 전달',
  ctxListCalls === 3 && ctxSrc.includes('lead_minutes_list: on.leadMinutesList') &&
  ctxSrc.includes('lead_minutes_list: prefs.leadMinutesList') && ctxSrc.includes('lead_minutes_list: alarm.leadMinutesList'),
  `count=${ctxListCalls}`);
check('12-4 buildDispatchData: overrides 적용 후 applyOfficial9500ToDispatch 재적용',
  /const merged = applyDayRowOverrides\(seed, overrides, driverName\);[\s\S]{0,400}applyOfficial9500ToDispatch\(merged, driverName\)/.test(storeSrc));

// 평일 1/4 9500번: DB 행(양재 출발 종료)으로 덮어쓴 뒤에도 공식 부평 도착 시각이 유지돼야 함
const jan4 = seedDay('2027-01-04');
const detail = jan4.routes['9500번'].shifts['오후'];
const sample = detail.rows.find((row) => row.trips.some((trip) => trip.end)) ?? detail.rows[0];
const sampleTrip = sample.trips.find((trip) => trip.start && trip.end);
const official = lookupOfficial9500(sampleTrip.start, sampleTrip.end);
const dbLikeRow = {
  route: '9500번',
  shift: '오후',
  order: sample.seq,
  driverName: sample.driver,
  car: sample.car,
  trips: [{ label: sampleTrip.label, start: sampleTrip.start, end: sampleTrip.end }],
  note: '',
};
const overridden = applyDayRowOverrides(clone(SEED_DISPATCH), { '2027-01-04': [dbLikeRow] }, sample.driver);
const jan4After = overridden.dates.find((d) => d.key === '2027-01-04');
const rowAfter = jan4After.routes['9500번'].shifts['오후'].rows.find((r) => r.seq === sample.seq);
check('12-5 (대조) applyDayRowOverrides 직후에는 공식 returnArrive 가 비어 있음', Boolean(official) && !rowAfter.trips[0].returnArrive, JSON.stringify(rowAfter.trips[0]));
applyOfficial9500ToDispatch(overridden, sample.driver);
const rowFixed = jan4After.routes['9500번'].shifts['오후'].rows.find((r) => r.seq === sample.seq);
check('12-6 applyOfficial9500ToDispatch 재적용 후 공식 부평 도착(returnArrive)이 복원',
  rowFixed.trips[0].returnArrive === official.returnArrive, `${JSON.stringify(rowFixed.trips[0])} vs ${official.returnArrive}`);
const driverJan4 = overridden.myDates.find((d) => d.key === '2027-01-04');
check('12-7 평일 1/4 기사 myDates 회차 끝 시각이 부평 도착 기준으로 보강됨',
  Boolean(driverJan4) && driverJan4.route === '9500번' &&
  driverJan4.trips.some((t) => t.includes(sampleTrip.start) && t.includes(official.returnArrive)),
  driverJan4 ? driverJan4.trips[driverJan4.trips.length - 1] : 'no row');
const weekendData = applyOfficial9500ToDispatch(clone(SEED_DISPATCH), '송준석');
const hasReturnArrive = (key) => weekendData.dates.find((d) => d.key === key).routes['9500번'].shifts['오전'].rows.some((row) => row.trips.some((t) => t.returnArrive));
check('12-8 1/1(공휴일)·1/3(주말) 9500번에는 공식 시간표가 덮이지 않음', !hasReturnArrive('2027-01-01') && !hasReturnArrive('2027-01-03'));

// ── 13. 서비스워커 캐시 v41 ──────────────────────────────────
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('13-1 sw.js 캐시 manibus-shell-v51', swSrc.includes("const CACHE_NAME = 'manibus-shell-v51'"));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
