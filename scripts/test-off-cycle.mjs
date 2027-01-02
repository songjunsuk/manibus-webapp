// 3근 1휴(4일 주기) 정기휴무 + 휴무·연차 신청/승인 자동 반영 단위 테스트
// 실행: node scripts/test-off-cycle.mjs  (npm run test:off)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-off');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');
const join = (rel) => path.join(root, rel).replace(/\\/g, '/');

writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/offCycle.ts')}';`,
    `export { SEED_DISPATCH } from '${join('src/data/seedDispatch.ts')}';`,
    `export { createLocalStore, countLeavesForDate } from '${join('src/lib/store/localStore.ts')}';`,
    `export { todayKey } from '${join('src/lib/date.ts')}';`,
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
  OFF_CYCLE_DAYS,
  offAnchorStorageKey,
  dateKeyToUtcDay,
  isOffCycleDate,
  inferAnchorFromDispatch,
  isDispatchConfirmedOff,
  resolveOffAnchor,
  getOffDayInfo,
  summarizeOffMonth,
  offDayDetailLines,
  shortLeaveKind,
  readStoredOffAnchor,
  writeStoredOffAnchor,
  SEED_DISPATCH,
  createLocalStore,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. 4일 주기 계산 ──────────────────────────────────────────────
check('1-1 주기 상수 4일', OFF_CYCLE_DAYS === 4);
check('1-2 12/29 기준 → 12/25 (과거) 정확', isOffCycleDate('2026-12-29', '2026-12-25'));
check('1-3 12/29 기준 → 12/29 당일', isOffCycleDate('2026-12-29', '2026-12-29'));
check('1-4 12/29 기준 → 1/2', isOffCycleDate('2026-12-29', '2027-01-02'));
check('1-5 12/29 기준 → 1/6', isOffCycleDate('2026-12-29', '2027-01-06'));
check('1-6 12/29 기준 → 1/10', isOffCycleDate('2026-12-29', '2027-01-10'));
check('1-7 12/29 기준 → 12/30 아님', !isOffCycleDate('2026-12-29', '2026-12-30'));
check('1-8 12/29 기준 → 12/31 아님', !isOffCycleDate('2026-12-29', '2026-12-31'));
check('1-9 12/29 기준 → 1/1 아님', !isOffCycleDate('2026-12-29', '2027-01-01'));
check('1-10 12/29 기준 → 1/3 아님', !isOffCycleDate('2026-12-29', '2027-01-03'));
check(
  '1-11 UTC 일수 차 (12/29→1/2 = 4일)',
  dateKeyToUtcDay('2027-01-02') - dateKeyToUtcDay('2026-12-29') === 4,
  String(dateKeyToUtcDay('2027-01-02') - dateKeyToUtcDay('2026-12-29')),
);
check('1-12 잘못된 날짜키는 null', dateKeyToUtcDay('2026-02-30') === null && dateKeyToUtcDay('abc') === null);
check('1-13 기준일 없으면 정기휴무 없음', !isOffCycleDate(null, '2027-01-02') && !isOffCycleDate('', '2027-01-02'));

// ── 2. 1월 정기휴무 일수 (12/29 기준 → 1/2,6,10,14,18,22,26,30 = 8일) ──
const baseOpts = {
  anchor: '2026-12-29',
  driverName: '송준석',
  dates: SEED_DISPATCH.dates,
  myLeaves: [],
};
const jan = summarizeOffMonth(2027, 1, baseOpts);
check('2-1 2027년 1월 정기휴무 8일', jan.regularDays === 8, JSON.stringify(jan));
const dec = summarizeOffMonth(2026, 12, baseOpts);
check('2-2 2026년 12월 정기휴무 8일 (12/1,5,9,13,17,21,25,29)', dec.regularDays === 8, JSON.stringify(dec));
check('2-3 1/2 상세 = 3근1휴 정기휴무 (배차표 확정) — 1/2가 9500번 고정 근무자 휴무로도 올라옴', offDayDetailLines(getOffDayInfo('2027-01-02', baseOpts)).includes('3근1휴 정기휴무 (배차표 확정)'), JSON.stringify(offDayDetailLines(getOffDayInfo('2027-01-02', baseOpts))));

// ── 3. 기준일 자동 추정 / 미설정 ─────────────────────────────────
check('3-1 송준석 기본 기준일 2026-12-29', JSON.stringify(resolveOffAnchor('송준석', SEED_DISPATCH.dates, undefined)) === JSON.stringify({ anchor: '2026-12-29', source: 'default' }));
check('3-2 배차표 추정: 나경채(12/29·12/30·1/2 휴무) → 최근 1/2', inferAnchorFromDispatch('나경채', SEED_DISPATCH.dates) === '2027-01-02', String(inferAnchorFromDispatch('나경채', SEED_DISPATCH.dates)));
check('3-3 배차표 추정: SP 근무자 이철범(12/29·1/1·1/2) → 최근 1/2', inferAnchorFromDispatch('이철범', SEED_DISPATCH.dates) === '2027-01-02', String(inferAnchorFromDispatch('이철범', SEED_DISPATCH.dates)));
check('3-4 배차표에 휴무 기록 없는 기사 미설정 → 기준일 없음', JSON.stringify(resolveOffAnchor('테스트기사', SEED_DISPATCH.dates, undefined)) === JSON.stringify({ anchor: null, source: 'none' }));
const kim = summarizeOffMonth(2027, 1, { anchor: null, driverName: '테스트기사', dates: SEED_DISPATCH.dates, myLeaves: [] });
check('3-5 배차표 기록 없는 기사 미설정 시 1월 정기휴무 0일', kim.regularDays === 0, JSON.stringify(kim));
check('3-6 김현은 12/29 배차표 확정 휴무 없음 (1/1·1/2에는 있음)', !isDispatchConfirmedOff('김현', SEED_DISPATCH.dates, '2026-12-29') && isDispatchConfirmedOff('김현', SEED_DISPATCH.dates, '2027-01-01') && resolveOffAnchor('김현', SEED_DISPATCH.dates, undefined).source === 'dispatch');
check('3-7 배차표 확정 휴무: 송준석 12/29', isDispatchConfirmedOff('송준석', SEED_DISPATCH.dates, '2026-12-29'));
check('3-8 배차표 확정 휴무: 송준석 12/30 없음', !isDispatchConfirmedOff('송준석', SEED_DISPATCH.dates, '2026-12-30'));
const song129 = getOffDayInfo('2026-12-29', baseOpts);
check('3-9 송준석 12/29 상세에 배차표 확정 포함', offDayDetailLines(song129).includes('3근1휴 정기휴무 (배차표 확정)'), offDayDetailLines(song129).join(','));

// ── 4. 기준일 저장/변경/해제 ─────────────────────────────────────
check('4-1 저장 키 형식 manibus.offcycle.<이름>', offAnchorStorageKey('송준석') === 'manibus.offcycle.송준석');
check('4-2 저장 전 읽기 undefined', readStoredOffAnchor('김현') === undefined);
writeStoredOffAnchor('김현', '2027-01-05');
check('4-3 저장 후 읽기', readStoredOffAnchor('김현') === '2027-01-05');
const kimSet = resolveOffAnchor('김현', SEED_DISPATCH.dates, readStoredOffAnchor('김현'));
check('4-4 기준일 변경 적용', kimSet.anchor === '2027-01-05' && kimSet.source === 'saved');
check('4-5 기준일 1/5이면 1/9·1/13 정기휴무, 1/6 아님', isOffCycleDate(kimSet.anchor, '2027-01-09') && isOffCycleDate(kimSet.anchor, '2027-01-13') && !isOffCycleDate(kimSet.anchor, '2027-01-06'));
const kimJan = summarizeOffMonth(2027, 1, { anchor: kimSet.anchor, driverName: '김현', dates: SEED_DISPATCH.dates, myLeaves: [] });
check('4-6 기준일 1/5 → 1월 정기휴무 9일 (3근1휴 8일 + 배차표 확정 1/1)', kimJan.regularDays === 9, JSON.stringify(kimJan));
writeStoredOffAnchor('김현', '');
const kimCleared = resolveOffAnchor('김현', SEED_DISPATCH.dates, readStoredOffAnchor('김현'));
check('4-7 해제 시 기준일 없음', kimCleared.anchor === null && kimCleared.source === 'none');
check('4-8 송준석은 직접 해제해도 정기휴무 0', resolveOffAnchor('송준석', SEED_DISPATCH.dates, '').anchor === null);
check('4-9 송준석 직접 변경 우선', resolveOffAnchor('송준석', SEED_DISPATCH.dates, '2027-01-03').anchor === '2027-01-03');
check('4-10 구분 짧은 이름', shortLeaveKind('대체휴무') === '대체' && shortLeaveKind('연차') === '연차');

// ── 5. 신청(대기)·승인·반려·취소 반영 (localStore 실제 흐름) ─────
createLocalStore(); // 1회성 clean 시드 실행
const store = createLocalStore();
const songProfile = { id: 'u-driver-song', name: '송준석' };
const myLeavesNow = () => JSON.parse(memStore['manibus.v1.leaves'] || '[]');
const optsAt = (dateKey, anchor = '2026-12-29') => ({
  anchor,
  driverName: '송준석',
  dates: SEED_DISPATCH.dates,
  myLeaves: myLeavesNow().filter((l) => l.driver_id === songProfile.id || l.driver_name === songProfile.name),
});
const dPending = '2027-01-14';
const dReject = '2027-01-19';
const dCancel = '2027-02-16';

await store.createLeaveRequest({ driver_id: songProfile.id, driver_name: songProfile.name, route: '9500번', date: dPending, kind: '연차', reason: '테스트' });
let info = getOffDayInfo(dPending, optsAt(dPending));
check('5-1 신청 직후 대기로 표시', info.pending.length === 1 && info.approved.length === 0, JSON.stringify(offDayDetailLines(info)));
check('5-2 대기 상세 문구', offDayDetailLines(info).includes('연차 승인 대기'));
let sum = summarizeOffMonth(2027, 1, optsAt('2027-01-14'));
check('5-3 1월 요약: 대기 1일', sum.pendingDays === 1 && sum.approvedDays === 0, JSON.stringify(sum));

const pendingId = myLeavesNow().find((l) => l.date === dPending).id;
await store.updateLeaveStatus(pendingId, '승인');
info = getOffDayInfo(dPending, optsAt(dPending));
check('5-4 승인 후 승인으로 반영·대기 해제', info.approved.length === 1 && info.pending.length === 0 && info.approved[0].kind === '연차', JSON.stringify(offDayDetailLines(info)));
check('5-5 승인 상세 문구', offDayDetailLines(info).includes('연차 승인됨'));
sum = summarizeOffMonth(2027, 1, optsAt('2027-01-14'));
check('5-6 1월 요약: 승인 1일·대기 0일', sum.approvedDays === 1 && sum.pendingDays === 0, JSON.stringify(sum));

await store.createLeaveRequest({ driver_id: songProfile.id, driver_name: songProfile.name, route: '9500번', date: dReject, kind: '휴무', reason: '테스트' });
const rejectId = myLeavesNow().find((l) => l.date === dReject).id;
await store.updateLeaveStatus(rejectId, '반려');
info = getOffDayInfo(dReject, optsAt(dReject));
check('5-7 반려는 달력에 표시하지 않음', info.approved.length === 0 && info.pending.length === 0 && offDayDetailLines(info).length === 0, JSON.stringify(offDayDetailLines(info)));

await store.createLeaveRequest({ driver_id: songProfile.id, driver_name: songProfile.name, route: '9500번', date: dCancel, kind: '휴무', reason: '테스트' });
const cancelId = myLeavesNow().find((l) => l.date === dCancel).id;
info = getOffDayInfo(dCancel, optsAt(dCancel, '2026-12-29'));
check('5-8 취소 전 대기 표시', info.pending.length === 1);
await store.cancelLeaveRequest(cancelId, songProfile);
info = getOffDayInfo(dCancel, optsAt(dCancel));
check('5-9 취소 후 달력에서 제거', info.pending.length === 0 && info.approved.length === 0);
const feb = summarizeOffMonth(2027, 2, optsAt(dCancel));
check('5-10 2월 요약 대기 0일', feb.pendingDays === 0 && feb.approvedDays === 0, JSON.stringify(feb));

// ── 6. 정기휴무 + 승인 겹침 ──────────────────────────────────────
const overlapInfo = {
  key: '2027-01-14',
  regular: true,
  dispatchOff: false,
  approved: [{ id: 'x', driver_id: 'u-driver-song', driver_name: '송준석', route: '9500번', date: '2027-01-14', kind: '연차', reason: '', status: '승인', created_at: '' }],
  pending: [],
};
const overlapLines = offDayDetailLines(overlapInfo);
check('6-1 정기휴무 + 연차 승인 둘 다 상세 표시', overlapLines.includes('3근1휴 정기휴무') && overlapLines.includes('연차 승인됨'), overlapLines.join(','));

// ── 7. 승인된 연차 반려·취소 + 캘린더 연차 주황색 (sw v56) ──────────
const dApprovedCancel = '2027-02-17';
await store.createLeaveRequest({ driver_id: songProfile.id, driver_name: songProfile.name, route: '9500번', date: dApprovedCancel, kind: '연차', reason: '승인 취소 테스트' });
const approvedCancelId = myLeavesNow().find((l) => l.date === dApprovedCancel).id;
await store.updateLeaveStatus(approvedCancelId, '승인');
info = getOffDayInfo(dApprovedCancel, optsAt(dApprovedCancel));
check('7-1 승인 후 승인 상태', info.approved.length === 1 && info.approved[0].status === '승인');
await store.cancelLeaveRequest(approvedCancelId, songProfile);
info = getOffDayInfo(dApprovedCancel, optsAt(dApprovedCancel));
check(
  '7-2 승인된 연차도 기사 본인 취소 가능',
  !myLeavesNow().some((l) => l.id === approvedCancelId) && info.approved.length === 0,
);

const dApprovedReject = '2027-02-18';
await store.createLeaveRequest({ driver_id: songProfile.id, driver_name: songProfile.name, route: '9500번', date: dApprovedReject, kind: '연차', reason: '승인 반려 테스트' });
const approvedRejectId = myLeavesNow().find((l) => l.date === dApprovedReject).id;
await store.updateLeaveStatus(approvedRejectId, '승인');
await store.updateLeaveStatus(approvedRejectId, '반려');
const rejectedRow = myLeavesNow().find((l) => l.id === approvedRejectId);
info = getOffDayInfo(dApprovedReject, optsAt(dApprovedReject));
check(
  '7-3 승인된 건을 관리자가 다시 반려 가능',
  rejectedRow?.status === '반려' && info.approved.length === 0 && info.pending.length === 0,
);

const approvalsSrc = readFileSync(path.join(root, 'src/pages/admin/ApprovalsPage.tsx'), 'utf8');
check(
  '7-4 관리자 승인 목록: 승인 건에 반려로 변경 버튼(2단계 확인)',
  approvalsSrc.includes("item.status === '승인'") &&
    approvalsSrc.includes('반려로 변경') &&
    approvalsSrc.includes('반려 확인') &&
    approvalsSrc.includes("decide(item.id, '반려', item.driver_name)"),
);
const requestsSrc = readFileSync(path.join(root, 'src/pages/driver/RequestsPage.tsx'), 'utf8');
check(
  '7-5 기사 신청 목록: 대기·승인 모두 같은 5일 기한으로 취소 버튼',
  requestsSrc.includes("item.status === '대기' || item.status === '승인'") &&
    requestsSrc.includes('remainingDays >= LEAVE_CANCEL_MIN_DAYS') &&
    requestsSrc.includes('취소 확인'),
);
const supabaseSrc = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
const cancelBlock = supabaseSrc.slice(
  supabaseSrc.indexOf('async cancelLeaveRequest'),
  supabaseSrc.indexOf('async createMaintenanceRequest'),
);
check(
  '7-6 supabaseStore: 승인 취소 허용 · 삭제 0건(RLS 차단)이면 성공으로 넘기지 않음',
  cancelBlock.includes("row.status !== '대기' && row.status !== '승인'") &&
    cancelBlock.includes('.delete()') &&
    cancelBlock.includes(".eq('id', id)") &&
    cancelBlock.includes(".select('id')") &&
    cancelBlock.includes('deleted.length === 0'),
);
const schemaSrc = readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
check(
  '7-7 schema.sql: 기사 본인 취소 delete 정책이 대기·승인 모두 허용',
  schemaSrc.includes("driver_id = auth.uid() and status in ('대기', '승인')"),
);
const cssSrc = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
check(
  '7-8 연차 주황색(주간): 승인 배지 #ea580c · 셀 #fff3e0 · 대기 #ffedd5/#c2410c 점선',
  cssSrc.includes('.off-badge.approved-leave { background: #ea580c; color: #ffffff; }') &&
    cssSrc.includes('.off-cell.tone-orange { background: #fff3e0; }') &&
    cssSrc.includes('.off-cell.tone-orange-pending { background: #ffedd5; border: 1px dashed #ea580c; }') &&
    cssSrc.includes('.off-badge.pending.pending-leave { background: #ffedd5; color: #c2410c; border-color: #ea580c; }') &&
    !cssSrc.includes('.off-badge.approved-leave { background: var(--blue)'),
);
check(
  '7-9 연차 주황색(야간): 승인 배지 rgb(234 88 12 / 0.25) · 글자 #fdba74',
  cssSrc.includes("html[data-theme='dark'] .off-badge.approved-leave { background: rgb(234 88 12 / 0.25); color: #fdba74; }") &&
    cssSrc.includes("html[data-theme='dark'] .off-cell.tone-orange { background: rgb(234 88 12 / 0.18); }") &&
    cssSrc.includes("html[data-theme='dark'] .off-badge.pending.pending-leave"),
);
const offCardSrc = readFileSync(path.join(root, 'src/components/MyOffCalendarCard.tsx'), 'utf8');
check(
  '7-10 내 근무·휴무 캘린더: 승인 연차 tone-orange · 대기 연차 pending-leave',
  offCardSrc.includes("approvedKind === '연차' ? 'tone-orange' : 'tone-green'") &&
    offCardSrc.includes("item.kind === '연차' ? ' pending-leave'") &&
    offCardSrc.includes("'tone-orange-pending'"),
);
const swSrc = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check(
  '7-11 sw.js 캐시 manibus-shell-v58 · ICON_VER ?v=58',
  swSrc.includes("const CACHE_NAME = 'manibus-shell-v58'") && swSrc.includes("const ICON_VER = '?v=58'"),
);
const indexSrc = readFileSync(path.join(root, 'index.html'), 'utf8');
const manifestSrc = readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8');
const notifSrc = readFileSync(path.join(root, 'src/lib/notifications.ts'), 'utf8');
check(
  '7-12 v58 캐시 무효화: index.html · manifest 3종 · notifications.ts',
  indexSrc.includes('manifest.webmanifest?v=58') &&
    (manifestSrc.match(/\?v=58/g) ?? []).length === 3 &&
    notifSrc.includes('icons/icon-192.png?v=58'),
);

rmSync(tempDir, { recursive: true, force: true });

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL '));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
