// 관리자 기사 검색 선택(자동완성) · 구분 칩 제거 단위 테스트
// 실행: npm run test:driver-search  (node scripts/test-driver-search.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-driver-search');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/driverSearch.ts')}';`,
    `export { DEMO_PROFILES } from '${join('src/data/seedStore.ts')}';`,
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
const { toChoseong, searchDrivers, formatDriverLabel, DEMO_PROFILES } = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

const drivers = DEMO_PROFILES.filter((p) => p.role === 'driver');

// ── 1. 초성 변환 ─────────────────────────────────────────────
check('1-1 초성 변환 송준석 → ㅅㅈㅅ', toChoseong('송준석') === 'ㅅㅈㅅ', toChoseong('송준석'));
check('1-2 초성 변환 한글 아닌 글자 유지', toChoseong('김A1') === 'ㄱA1', toChoseong('김A1'));

// ── 2. 검색 매칭 ─────────────────────────────────────────────
const song = drivers.find((d) => d.name === '송준석');
const ids = (list) => list.map((d) => d.name);

const byName = searchDrivers(drivers, '송준석');
check('2-1 이름 완전 일치 → 송준석', ids(byName.matches).includes('송준석') && byName.matches[0].name === '송준석', ids(byName.matches).join(','));

const byPartial = searchDrivers(drivers, '준석');
check('2-2 이름 부분 일치 "준석" → 송준석 포함', ids(byPartial.matches).includes('송준석'), ids(byPartial.matches).join(','));

const byChoseong = searchDrivers(drivers, 'ㅅㅈㅅ');
check('2-3 초성 "ㅅㅈㅅ" → 송준석', byChoseong.matches[0]?.name === '송준석', ids(byChoseong.matches).join(','));

const byRoute = searchDrivers(drivers, '9500', 200);
check('2-4 노선 "9500" → 9500번 기사만', byRoute.total > 0 && byRoute.matches.every((d) => (d.route ?? '').includes('9500')), `total=${byRoute.total}`);

const songCar = (song?.fixed_car ?? '').replace(/[^\d]/g, '');
const byCar = searchDrivers(drivers, songCar, 200);
check(`2-5 차량번호 "${songCar}" → 송준석`, songCar.length === 4 && byCar.matches.some((d) => d.name === '송준석'), ids(byCar.matches).join(','));

const byCarLabel = searchDrivers(drivers, `${songCar}호`, 200);
check('2-6 차량번호 "호" 포함 검색', byCarLabel.matches.some((d) => d.name === '송준석'));

const byRouteLabel = searchDrivers(drivers, '9500번', 200);
check('2-7 노선 "9500번" 검색', byRouteLabel.total === byRoute.total && byRouteLabel.total > 0);

const empty = searchDrivers(drivers, '   ');
check('2-8 빈 검색어 → 결과 없음', empty.matches.length === 0 && empty.total === 0);

const none = searchDrivers(drivers, '없는이름zzz');
check('2-9 일치 없음 → 0명', none.matches.length === 0 && none.total === 0);

const limited = searchDrivers(drivers, '9', 8);
check('2-10 최대 8명 제한 · total 은 전체', limited.matches.length <= 8 && limited.total >= limited.matches.length);

const noId = searchDrivers([{ id: '', name: '송준석', route: '9500번', fixed_car: '4559호' }, ...drivers], '송준석');
check('2-11 id 없는 항목은 선택 대상에서 제외', noId.matches.every((d) => d.id));

// ── 3. 표시 문구 ─────────────────────────────────────────────
check('3-1 선택 표시 "송준석 · 9500번 · 4559호"', formatDriverLabel(song) === '송준석 · 9500번 · 4559호', formatDriverLabel(song));
check('3-2 노선·차량 없으면 이름만', formatDriverLabel({ name: '홍길동' }) === '홍길동');

// ── 4. 화면 소스 연결 확인 ───────────────────────────────────
const picker = readFileSync(path.join(root, 'src/components/DriverSearchSelect.tsx'), 'utf8');
check('4-1 검색 입력 속성 (text · inputMode text · lang ko · placeholder)', picker.includes('type="text"') && picker.includes('inputMode="text"') && picker.includes('lang="ko"') && picker.includes('기사 이름 · 노선 · 차량번호 검색'));
check('4-2 최대 8명 · Enter 1명 선택 · 선택 후 변경/×', picker.includes('searchDrivers(selectable, query, 8)') && picker.includes("event.key === 'Enter'") && picker.includes('matches.length === 1') && picker.includes('변경') && picker.includes('기사 선택 해제'));

const adminCard = readFileSync(path.join(root, 'src/components/PersonalNoticeAdminCard.tsx'), 'utf8');
check('4-3 개별 공지: 기사 검색 선택 사용 · select 없음', adminCard.includes('<DriverSearchSelect') && !adminCard.includes('<select'));
check('4-4 개별 공지: 구분 칩 제거 · 제목·내용만', !adminCard.includes('PERSONAL_NOTICE_CHIPS') && !adminCard.includes('field-label">구분') && adminCard.includes('personal-notice-title') && adminCard.includes('personal-notice-body'));
check('4-5 개별 공지: 구분은 기본값 개별 공지로 저장', adminCard.includes('category: PERSONAL_NOTICE_DEFAULT_CATEGORY'));

const maint = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
check('4-6 직접 대차: 기사 검색 선택 사용 · select 없음', maint.includes('<DriverSearchSelect') && !maint.includes('<select'));

const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('4-7 sw 캐시 manibus-shell-v37', sw.includes("const CACHE_NAME = 'manibus-shell-v37'"));

const dispatchPage = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
check('4-8 기사 배너 배지 "개별 공지" 통일', dispatchPage.includes('>\n                개별 공지\n              </div>') && !dispatchPage.includes('개별 공지 · {notice.category}') && !dispatchPage.includes('[{notice.category}]'));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed > 0 ? 1 : 0);
