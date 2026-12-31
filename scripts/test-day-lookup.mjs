// 날짜로 내 배차 조회 · 관리자 전체 날짜 검색 · 날짜 선택 UI 정리 단위 테스트
// 실행: npm run test:day-lookup  (node scripts/test-day-lookup.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-day-lookup');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/dayLookup.ts')}';`,
    `export * from '${join('src/lib/dispatchSearch.ts')}';`,
    `export * from '${join('src/lib/offCycle.ts')}';`,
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
  findMyDayForDate,
  summarizeMyDay,
  estimateDayNote,
  parseDispatchQuery,
  searchDispatchHistory,
  formatHistoryRow,
  collectHistoryRows,
  SEED_DISPATCH,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. 날짜로 내 배차 조회 (본인 기록만) ────────────────────
const jan1 = findMyDayForDate(SEED_DISPATCH, '송준석', '2027-01-01');
check('1-1 1/1 송준석 기록 찾기', Boolean(jan1) && jan1.key === '2027-01-01');
const jan1Summary = jan1 ? summarizeMyDay(jan1) : null;
check(
  '1-2 근무일 요약 형식: 1/1(금) · 9500번 · 오전 순번 06 · 차량 4559호 · 07:05~09:20',
  jan1Summary?.line === '1/1(금) · 9500번 · 오전 순번 06 · 차량 4559호 · 07:05~09:20',
  jan1Summary?.line,
);
check('1-3 회차 상세 포함', Boolean(jan1Summary?.detail && jan1Summary.detail.includes('1회차')), jan1Summary?.detail);

const jan2 = findMyDayForDate(SEED_DISPATCH, '송준석', '2027-01-02');
const jan2Summary = jan2 ? summarizeMyDay(jan2) : null;
check('1-4 1/2(토) · 휴무', jan2Summary?.line === '1/2(토) · 휴무' && jan2Summary?.isOff === true, jan2Summary?.line);

const feb = findMyDayForDate(SEED_DISPATCH, '송준석', '2027-02-01');
check('1-5 배차표 없는 날짜 → null', feb === null);

const kwonJan1 = findMyDayForDate(SEED_DISPATCH, '권현태', '2027-01-01');
check('1-6 다른 기사(권현태) 기록도 각자 본인 것만 찾음', Boolean(kwonJan1) && kwonJan1.car.includes('4516'), kwonJan1?.car);

const estOff = estimateDayNote({ dateKey: '2027-01-02', anchor: '2026-12-29', myLeaves: [] });
check('1-7 배차표 없는 날 추정 문구: 3근1휴 휴무 (추정 명시)', estOff.startsWith('추정: ') && estOff.includes('휴무') && estOff.includes('3근 1휴'), estOff);
const estWork = estimateDayNote({ dateKey: '2027-01-01', anchor: '2026-12-29', myLeaves: [] });
check('1-8 3근1휴 근무 추정', estWork.includes('근무'), estWork);
const estLeave = estimateDayNote({
  dateKey: '2027-01-03',
  anchor: '2026-12-29',
  myLeaves: [{ id: 'l1', driver_id: 'x', driver_name: '송준석', route: '9500번', date: '2027-01-03', kind: '연차', reason: '', status: '승인', created_at: '' }],
});
check('1-9 승인 연차 반영', estLeave.includes('연차 승인됨'), estLeave);

// ── 2. 관리자 전체 날짜 검색 ────────────────────────────────
const parsedDate = parseDispatchQuery('12/29');
check('2-1 12/29 → 월/일 날짜 토큰', parsedDate.monthDays.length === 1 && parsedDate.monthDays[0].month === 12 && parsedDate.monthDays[0].day === 29 && parsedDate.terms.length === 0);
const parsedFull = parseDispatchQuery('2026-12-29 송준석');
check('2-2 2026-12-29 + 이름 토큰 분리', parsedFull.exactDates[0] === '2026-12-29' && parsedFull.terms[0] === '송준석');
check('2-3 빈 검색어', parseDispatchQuery('   ').isEmpty === true);

const allRows = collectHistoryRows(SEED_DISPATCH);
check('2-4 전 날짜 이력 수집 (byDate + dates 상세·휴무)', allRows.length > 300, `rows=${allRows.length}`);
check('2-5 휴무 이력 포함', allRows.some((row) => row.shift === '휴무'));

const songHits = searchDispatchHistory(SEED_DISPATCH, '송준석');
check('2-6 "송준석" → 본인 이력만, 여러 날짜', songHits.length >= 4 && songHits.every((row) => row.driver === '송준석'), `hits=${songHits.length}`);
const songDates = songHits.map((row) => row.dateKey);
check('2-7 최신순 정렬 (내림차순)', songDates.every((d, i) => i === 0 || songDates[i - 1] >= d), songDates.join(','));
check('2-8 1/2(토) 휴무 이력 포함', songHits.some((row) => row.dateKey === '2027-01-02' && row.shift === '휴무'));
check(
  '2-9 송준석 이력 표시 예: 1/1(금) · 9500번 · 오전 순번 06 · 4559호 · 07:05~09:20 · 송준석',
  songHits.some((row) => row.dateKey === '2027-01-01' && formatHistoryRow(row).includes('1/1(금) · 9500번 · 오전 순번 06 · 4559호')),
  songHits.filter((row) => row.dateKey === '2027-01-01').map(formatHistoryRow).join(' | '),
);

const carHits = searchDispatchHistory(SEED_DISPATCH, '4559');
check('2-10 "4559" → 4559호 차량 이력', carHits.length > 0 && carHits.every((row) => row.car === '4559호'), `hits=${carHits.length}`);
const carHitsFull = searchDispatchHistory(SEED_DISPATCH, '4559호');
check('2-11 "4559호" → 동일 결과', carHitsFull.length === carHits.length);
const tailHits = searchDispatchHistory(SEED_DISPATCH, '59');
check('2-12 "59" → 끝번호 59 차량(4559 등) 이력', tailHits.length > 0 && tailHits.every((row) => row.car.replace(/\D/g, '').endsWith('59')), `hits=${tailHits.length}`);

const dateHits = searchDispatchHistory(SEED_DISPATCH, '12/29');
check('2-13 "12/29" → 그 날짜 전체 이력', dateHits.length > 0 && dateHits.every((row) => row.dateKey === '2026-12-29'), `hits=${dateHits.length}`);
const combo = searchDispatchHistory(SEED_DISPATCH, '2026-12-31 송준석');
check('2-14 "2026-12-31 송준석" → 그 날짜·그 기사만', combo.length > 0 && combo.every((row) => row.dateKey === '2026-12-31' && row.driver === '송준석'), `hits=${combo.length} ${combo.map(formatHistoryRow).join(' | ')}`);
const dateOnly = searchDispatchHistory(SEED_DISPATCH, '송준석', { dateKey: '2027-01-01' });
check('2-15 날짜 선택 + 검색어 → 그 날짜에서만', dateOnly.length > 0 && dateOnly.every((row) => row.dateKey === '2027-01-01' && row.driver === '송준석'), `hits=${dateOnly.length}`);
check('2-16 검색어 없으면 빈 결과', searchDispatchHistory(SEED_DISPATCH, '').length === 0);

// ── 3. 화면 정리 정적 확인 (날짜 쌓임 제거 · 심플 UI) ───────
const adminPage = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
check('3-1 관리자: 날짜 칩 dates.map 제거', !/\{dates\.map\(/.test(adminPage));
check('3-2 관리자: 날짜 선택 date 칸 1개 (4칸 칩 제거 · 기본 당일)', adminPage.includes('type="date"') && !adminPage.includes('dayChips') && !adminPage.includes('어제') && !adminPage.includes('모레') && adminPage.includes('todayKey()'));
check('3-3 관리자: 빈 날짜 안내 "해당 날짜 배차표가 없어요."', adminPage.includes('해당 날짜 배차표가 없어요.'));
check('3-4 관리자: 검색어 입력 시 전체 날짜 이력 목록 (토글 제거)', !adminPage.includes('전체 날짜에서 검색') && adminPage.includes('<DispatchHistoryList') && adminPage.includes('searchAllActive'));
check('3-5 관리자: 목록 더보기/접기 (공지·개인공지·수정배차표)', adminPage.includes('useShowMore') && readFileSync(path.join(root, 'src/components/PersonalNoticeAdminCard.tsx'), 'utf8').includes('ShowMoreButton'));

const driverPage = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
check('3-6 기사: 어제·오늘·내일·모레 4칸 유지', ['어제', '오늘', '내일', '모레'].every((t) => driverPage.includes(t)) && driverPage.includes('date-chip'));
check('3-7 기사: 날짜로 내 배차 조회 + 지우기 + 빈 안내', ['날짜로 내 배차 조회', 'type="date"', '지우기', '해당 날짜 배차표가 없어요.'].every((t) => driverPage.includes(t)));
check('3-8 기사: 날짜 칩 클릭 시 조회 박스 접기', /selectDate = \(key: string\) => \{[\s\S]{0,120}setLookupDate\(''\)/.test(driverPage));

for (const [file, label] of [
  ['src/pages/admin/ApprovalsPage.tsx', '승인 목록'],
  ['src/pages/admin/MaintenancePage.tsx', '정비 관리'],
  ['src/pages/driver/RequestsPage.tsx', '신청 내역'],
  ['src/pages/driver/NoticesPage.tsx', '마감·공지'],
]) {
  const src = readFileSync(path.join(root, file), 'utf8');
  check(`3-9 ${label}: 기록 목록 더보기/접기 적용`, src.includes('ShowMore') || (src.includes('LIST_PREVIEW_COUNT') && src.includes('ShowMoreButton')));
}


// ── 4. 비밀번호 변경 안내 문구만 제거(변경 칸은 유지) · 헤더 두 줄 ────────────────
const profileModal = readFileSync(path.join(root, 'src/components/ProfileModal.tsx'), 'utf8');
check('4-1 내 정보: 비밀번호 변경 입력칸은 유지 · 초기 비밀번호 안내 문구는 제거', profileModal.includes('현재 비밀번호') && profileModal.includes('새 비밀번호') && profileModal.includes('비밀번호 변경') && profileModal.includes('changePassword') && !profileModal.includes('pw-warning') && !profileModal.includes('pw-ok') && !profileModal.includes('초기 비밀번호(0000)를 사용 중') && profileModal.includes('내 정보'));
const appShell = readFileSync(path.join(root, 'src/components/AppShell.tsx'), 'utf8');
check('4-2 헤더: 보안 변경 배너 제거', !appShell.includes('보안을 위해 본인 비밀번호') && !appShell.includes('pw-notice'));
check('4-3 헤더: 노선·이름 두 줄(brand-sub-two) 분리', appShell.includes('brand-sub-two') && appShell.includes("subtitle.split(' · ')") && appShell.includes('brand-line1') && appShell.includes('brand-line2'));
const loginPage = readFileSync(path.join(root, 'src/pages/LoginPage.tsx'), 'utf8');
check('4-4 로그인 화면: 비밀번호 변경 안내 문구 제거', !loginPage.includes('비밀번호를 변경하세요') && !loginPage.includes('내 정보에서'));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed > 0 ? 1 : 0);
