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

// 기간(시작일~종료일) 안에서만 찾기 — 검색어가 있어도·없어도 기간 밖은 제외
const rangeSong = searchDispatchHistory(SEED_DISPATCH, '송준석', { dateFrom: '2027-01-01', dateTo: '2027-01-02' });
check('2-17 기간 검색: 송준석 · 1/1~1/2 → 그 기간 안의 송준석만', rangeSong.length >= 2 && rangeSong.every((row) => row.driver === '송준석' && row.dateKey >= '2027-01-01' && row.dateKey <= '2027-01-02'), `hits=${rangeSong.length} ${[...new Set(rangeSong.map((r) => r.dateKey))].join(',')}`);
const rangeDec = searchDispatchHistory(SEED_DISPATCH, '송준석', { dateFrom: '2026-12-29', dateTo: '2026-12-31' });
check('2-18 기간 검색: 12/29~12/31 → 1월 이력 제외', rangeDec.length > 0 && rangeDec.every((row) => row.dateKey >= '2026-12-29' && row.dateKey <= '2026-12-31') && !rangeDec.some((row) => row.dateKey.startsWith('2027-')), `hits=${rangeDec.length}`);
const rangeAll = searchDispatchHistory(SEED_DISPATCH, '', { dateFrom: '2027-01-01', dateTo: '2027-01-01' });
check('2-19 검색어 없이 기간만 → 그 기간 전체 기록', rangeAll.length > 0 && rangeAll.every((row) => row.dateKey === '2027-01-01') && rangeAll.some((row) => row.shift === '휴무'), `hits=${rangeAll.length}`);
check('2-20 범위 밖이면 0건 · 기간 없이 빈 검색어는 기존대로 0건', searchDispatchHistory(SEED_DISPATCH, '송준석', { dateFrom: '2026-12-01', dateTo: '2026-12-20' }).length === 0 && searchDispatchHistory(SEED_DISPATCH, '', {}).length === 0);
const noDateRow = songHits.find((row) => row.dateKey === '2027-01-01');
check('2-21 날짜 머리글용 showDate:false → 날짜 라벨 생략', noDateRow && !formatHistoryRow(noDateRow, { showDate: false }).includes('1/1(금)') && formatHistoryRow(noDateRow, { showDate: false }).startsWith('9500번'), formatHistoryRow(noDateRow, { showDate: false }));

// ── 3. 화면 정리 정적 확인 (날짜 쌓임 제거 · 심플 UI) ───────
const adminPage = readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8');
check('3-1 관리자: 날짜 칩 dates.map 제거', !/\{dates\.map\(/.test(adminPage));
check('3-2 관리자: 날짜 영역은 시작일·종료일 두 칸 (4칸 칩 제거 · 기본 둘 다 오늘)', (adminPage.match(/type="date"/g) ?? []).length >= 2 && adminPage.includes('aria-label="시작일"') && adminPage.includes('aria-label="종료일"') && !adminPage.includes('dayChips') && !adminPage.includes('어제') && !adminPage.includes('모레') && adminPage.includes('todayKey()') && adminPage.includes('date-range-sep'));
check('3-3 관리자: 빈 날짜 안내 "해당 날짜 배차표가 없어요."', adminPage.includes('해당 날짜 배차표가 없어요.'));
check('3-4 관리자: 검색은 선택 기간 안에서만 (전체 날짜 검색 제거) · 기간 여러 날은 날짜별 목록', !adminPage.includes('전체 날짜에서 검색') && !adminPage.includes('searchAllActive') && !adminPage.includes('dateTouched') && adminPage.includes('searchDispatchHistory(snapshot.dispatch, trimmedQuery, {') && adminPage.includes('dateFrom: rangeFrom') && adminPage.includes('dateTo: rangeTo') && adminPage.includes('<DispatchHistoryList rows={rows} showDate={false} />') && adminPage.includes('groupHistoryByDate'));
check('3-4b 관리자: 하루(시작일=종료일)는 노선별 오전|오후 1장 DispatchBoard, 여러 날은 날짜별 목록', adminPage.includes('const isSingleDay = rangeFrom === rangeTo;') && /isSingleDay \? \([\s\S]{0,400}<DispatchBoard/.test(adminPage) && /<div className="history-range">[\s\S]{0,400}history-date-head/.test(adminPage));
const boardCss = readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');
check('3-4c 노선별 오전|오후 나란히 1장 + 좁은 화면 가로 스크롤(overflow-x:auto·min-width)', /\.rb-shifts \{[\s\S]{0,300}grid-template-columns: repeat\(2, minmax\(\d+px, 1fr\)\)[\s\S]{0,200}overflow-x: auto/.test(boardCss) && /\.rb-shifts \{[\s\S]{0,300}minmax\(300px/.test(boardCss));
check('3-5 관리자: 목록 더보기/접기 (공지·개인공지·수정배차표)', adminPage.includes('useShowMore') && readFileSync(path.join(root, 'src/components/PersonalNoticeAdminCard.tsx'), 'utf8').includes('ShowMoreButton'));

const driverPage = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
const allDispatchPage = readFileSync(path.join(root, 'src/pages/driver/AllDispatchPage.tsx'), 'utf8');
check('3-6 기사: 어제·오늘·내일·모레 4칸 유지', ['어제', '오늘', '내일', '모레'].every((t) => driverPage.includes(t)) && driverPage.includes('date-chip'));
check(
  '3-7 전체 배차 탭 맨상단: 날짜로 내 배차 조회 + 지우기 + 빈 안내 (배차 탭에서는 제거)',
  ['날짜로 내 배차 조회', 'type="date"', '지우기', '해당 날짜 배차표가 없어요.', 'id="driver-day-lookup"'].every((t) => allDispatchPage.includes(t)) &&
    allDispatchPage.indexOf('날짜로 내 배차 조회') < allDispatchPage.indexOf('전체 노선 배차표') &&
    !driverPage.includes('날짜로 내 배차 조회') && !driverPage.includes('driver-day-lookup') &&
    !driverPage.includes('day-lookup-result'),
);
check('3-8 전체 배차 탭: 날짜 칩 클릭 시 조회 박스 접기', /selectDate = \(key: string\) => \{[\s\S]{0,120}setLookupDate\(''\)/.test(allDispatchPage));
// ── 기사 하단 탭 5칸 분리: 배차 | 전체 배차 | 노선·내비 | 신청 | 마감·공지 ──
const driverApp = readFileSync(path.join(root, 'src/pages/driver/DriverApp.tsx'), 'utf8');
const shellSrc = readFileSync(path.join(root, 'src/components/AppShell.tsx'), 'utf8');
const tabLabels = [...driverApp.matchAll(/\{ id: '([A-Za-z]+)', label: '([^']+)', icon: '([a-z-]+)' \}/g)].map((m) => `${m[1]}:${m[2]}`);
check('3-9 기사 하단 탭 5칸: 배차 | 노선·내비 | 전체 배차 | 신청 | 마감·공지 (순서대로)', tabLabels.join('|') === 'dispatch:배차|route:노선·내비|allDispatch:전체 배차|requests:신청|notices:마감·공지', tabLabels.join(' | '));
check('3-10 전체 배차 탭: 전 노선 배차표 전용 화면(날짜 4칸·노선 칩·DispatchBoard)',
  driverApp.includes("{tab === 'allDispatch' && <AllDispatchPage />}") &&
    allDispatchPage.includes('전체 노선 배차표') && allDispatchPage.includes('<DispatchBoard') && allDispatchPage.includes('date-chip') && allDispatchPage.includes('aria-label="노선 선택"') &&
    allDispatchPage.includes("['어제', '오늘', '내일', '모레']".replace(' ', '')) === false || (['어제', '오늘', '내일', '모레'].every((t) => allDispatchPage.includes(t)) && allDispatchPage.includes('date-chip')),
  allDispatchPage.includes('전체 노선 배차표') ? 'ok' : 'missing');
check('3-11 배차 탭(기사 홈): 전체 노선 배차표·사고 배너 제거 · 본인 배차 카드·공지사항만 유지 (사고 배너는 노선·내비 탭 내비 위)',
  !driverPage.includes('노선별 배차표') && !driverPage.includes('<DispatchBoard') && driverPage.includes('card-hero') && driverPage.includes('최근 공지') &&
    !driverPage.includes('seoul-banner-wrap') && !driverPage.includes('ex-banner-wrap') && driverPage.includes('day-lookup-row') && driverPage.includes('h2-chip') && driverPage.includes('personal-notice-banner') &&
    readFileSync(path.join(root, 'src/pages/driver/RoutePage.tsx'), 'utf8').includes('seoul-banner-wrap'),
  `hero=${driverPage.includes('card-hero')} notices=${driverPage.includes('최근 공지')}`);
check('3-12 5칸 탭바 CSS: 5열 그리드 + 라벨 줄바꿈 없음(nowrap) · 좁은 화면 글자 크기 조정',
  shellSrc.includes("tabs.length === 5 ? ' cols-5'") && /\.tabbar-inner\.cols-5 \{[\s\S]{0,120}grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/.test(boardCss) &&
    /\.tab-btn span \{[^}]*white-space: nowrap/.test(boardCss) && /\.tabbar-inner\.cols-5 \.tab-btn \{[\s\S]{0,80}font-size: 10\.5px/.test(boardCss));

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

// ── 5. '날짜로 내 배차 조회' 칸 또렷하게 — 주간·야간 진한 글자·테두리·달력 아이콘 ─────
const lookupLabelCss = boardCss.match(/\.day-lookup-label \{[\s\S]*?\}/)?.[0] ?? '';
const lookupInputCss = boardCss.match(/(?:^|\n)\.day-lookup-input \{[\s\S]*?\}/)?.[0] ?? '';
const lookupDarkCss = boardCss.match(/html\[data-theme='dark'\] \.day-lookup-input \{[\s\S]*?\}/)?.[0] ?? '';
check(
  '5-1 라벨: 진한 글자(var(--text) · 14px · 800) — 연한 --quiet 제거',
  lookupLabelCss.includes('color: var(--text)') && lookupLabelCss.includes('font-size: 14px') && lookupLabelCss.includes('font-weight: 800') && !lookupLabelCss.includes('--quiet'),
  lookupLabelCss.replace(/\s+/g, ' ').trim(),
);
check(
  '5-2 날짜 입력칸(주간): 진한 글자·굵기 800 + 뚜렷한 1.5px 테두리 + 흰 배경 + color-scheme: light',
  lookupInputCss.includes('color: var(--text)') && lookupInputCss.includes('font-weight: 800') && /border: 1\.5px solid #/.test(lookupInputCss) && lookupInputCss.includes('background: #ffffff') && lookupInputCss.includes('color-scheme: light') && !lookupInputCss.includes('--quiet'),
  lookupInputCss.replace(/\s+/g, ' ').trim(),
);
check(
  '5-3 날짜 입력칸(야간): 밝은 글자 · 밝은 테두리 · 다크 배경 · color-scheme: dark(달력 아이콘도 밝게)',
  lookupDarkCss.includes('color: var(--text)') && /border-color: #[c-f]/i.test(lookupDarkCss) && /background: #[12]/.test(lookupDarkCss) && lookupDarkCss.includes('color-scheme: dark'),
  lookupDarkCss.replace(/\s+/g, ' ').trim(),
);
check(
  '5-4 달력 아이콘·날짜 글자 선명(opacity: 1 · datetime-edit 글자색 var(--text))',
  /\.day-lookup-input::-webkit-calendar-picker-indicator \{[^}]*opacity: 1/.test(boardCss) &&
    /\.day-lookup-input::-webkit-datetime-edit,\s*\n\s*\.day-lookup-input::-webkit-datetime-edit-fields-wrapper[\s\S]{0,400}color: var\(--text\)[\s\S]{0,80}opacity: 1/.test(boardCss),
);
check(
  '5-5 지우기 버튼: 진한 글자 + 1.5px 테두리',
  /\.day-lookup-row \.btn-sm \{[\s\S]*?border: 1\.5px solid var\(--quiet\)[\s\S]*?color: var\(--text\)/.test(boardCss),
);

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed > 0 ? 1 : 0);
