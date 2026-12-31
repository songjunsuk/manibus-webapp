// 개별 기사 공지(1:1 공지 + 읽음 확인) · Web Push 구축 단위 테스트
// 실행: npm run test:personal-notice  (node scripts/test-personal-notice.mjs)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-personal-notice');
mkdirSync(tempDir, { recursive: true });
const entryFile = path.join(tempDir, 'entry.ts');
const outFile = path.join(tempDir, 'bundle.mjs');

const join = (rel) => path.join(root, rel).replace(/\\/g, '/');
writeFileSync(
  entryFile,
  [
    `export * from '${join('src/lib/personalNotice.ts')}';`,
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
  PERSONAL_NOTICE_CHIPS,
  normalizePersonalCategory,
  chipForCategory,
  visiblePersonalNotices,
  unreadPersonalNotices,
  readPersonalNotices,
  personalNoticeReadLabel,
  validatePersonalNoticeInput,
  personalNoticePushTitle,
  DEMO_PROFILES,
  createLocalStore,
} = mod;

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. 구분 칩 정규화 ───────────────────────────────────────
check('1-1 구분 칩 4종', PERSONAL_NOTICE_CHIPS.join(',') === '블랙박스 제출,사무실 방문,서류 제출,기타', PERSONAL_NOTICE_CHIPS.join(','));
check('1-2 기타 → 개별 공지', normalizePersonalCategory('기타') === '개별 공지');
check('1-3 빈 값 → 개별 공지', normalizePersonalCategory('  ') === '개별 공지');
check('1-4 블랙박스 제출 유지', normalizePersonalCategory('블랙박스 제출') === '블랙박스 제출');
check('1-5 DB 개별 공지 → 기타 칩', chipForCategory('개별 공지') === '기타');
check('1-6 블랙박스 제출 → 같은 칩', chipForCategory('블랙박스 제출') === '블랙박스 제출');
check('1-7 푸시 제목 [개별 공지] {category}', personalNoticePushTitle('기타') === '[개별 공지] 개별 공지' && personalNoticePushTitle('블랙박스 제출') === '[개별 공지] 블랙박스 제출');

// ── 2. 발송 입력 검증 ───────────────────────────────────────
check('2-1 기사 미선택 차단', validatePersonalNoticeInput({ driver_name: '송준석', title: 'a', body: 'b' }) !== null);
check('2-2 제목 없음 차단', validatePersonalNoticeInput({ driver_id: 'u1', driver_name: '송준석', title: ' ', body: 'b' }) !== null);
check('2-3 내용 없음 차단', validatePersonalNoticeInput({ driver_id: 'u1', driver_name: '송준석', title: 'a', body: '' }) !== null);
check('2-4 정상 입력 통과', validatePersonalNoticeInput({ driver_id: 'u1', driver_name: '송준석', title: 'a', body: 'b' }) === null);

// ── 3. 보임 범위 필터 (다른 기사에게는 절대 안 보임) ────────
const song = DEMO_PROFILES.find((p) => p.name === '송준석');
const kwon = DEMO_PROFILES.find((p) => p.name === '권현태');
const admin = DEMO_PROFILES.find((p) => p.role === 'admin');
const sample = [
  { id: 'n1', driver_id: song.id, driver_name: '송준석', category: '블랙박스 제출', title: '영상 제출', body: '18시까지', created_by: '관리자', created_at: '2026-12-31T12:00:00.000Z', read_at: null },
  { id: 'n2', driver_id: kwon.id, driver_name: '권현태', category: '사무실 방문', title: '방문 요청', body: '내일 오전', created_by: '관리자', created_at: '2026-12-31T12:30:00.000Z', read_at: null },
];
check('3-1 송준석은 본인 것 1건만', visiblePersonalNotices(sample, song).length === 1 && visiblePersonalNotices(sample, song)[0].id === 'n1');
check('3-2 권현태는 송준석 공지가 안 보임', visiblePersonalNotices(sample, kwon).every((n) => n.driver_id !== song.id) && visiblePersonalNotices(sample, kwon).length === 1);
check('3-3 관리자는 전체 2건 (최신순)', visiblePersonalNotices(sample, admin).length === 2 && visiblePersonalNotices(sample, admin)[0].id === 'n2');
check('3-4 로그인 정보 없으면 빈 목록', visiblePersonalNotices(sample, null).length === 0);
const readSample = [
  { ...sample[0], read_at: new Date(2026, 11, 31, 21, 50).toISOString() },
  sample[1],
];
check('3-5 미확인/확인 분리', unreadPersonalNotices(readSample).length === 1 && unreadPersonalNotices(readSample)[0].id === 'n2' && readPersonalNotices(readSample).length === 1);
check('3-6 배지: 미확인', personalNoticeReadLabel(sample[1]) === '미확인', personalNoticeReadLabel(sample[1]));
check('3-7 배지: 확인 완료 · 12/31 21:50', personalNoticeReadLabel(readSample[0]) === '확인 완료 · 12/31 21:50', personalNoticeReadLabel(readSample[0]));

// ── 4. localStore: 저장 · 기사 격리 · 확인 · 삭제 ────────────
const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; },
  clear: () => { Object.keys(memStore).forEach((k) => delete memStore[k]); },
  key: () => null,
  get length() { return Object.keys(memStore).length; },
};
const localStore = createLocalStore();
const driverList = await localStore.listDriverProfiles();
check('4-1 listDriverProfiles → 기사 목록 (관리자 제외)', driverList.length > 0 && driverList.every((p) => p.role === 'driver') && driverList.some((p) => p.id === song.id));

await localStore.createPersonalNotice({
  driver_id: song.id,
  driver_name: '송준석',
  category: '기타',
  title: '[검증용] 블랙박스 제출',
  body: '오늘 18시까지 사무실로 제출해 주세요.',
  created_by: '관리자',
});
const adminSnap = await localStore.fetchSnapshot(admin);
check('4-2 관리자 스냅샷에 1건 (미확인 · 구분 개별 공지)', adminSnap.personalNotices.length === 1 && adminSnap.personalNotices[0].read_at === null && adminSnap.personalNotices[0].category === '개별 공지', JSON.stringify(adminSnap.personalNotices[0]));
const songSnap = await localStore.fetchSnapshot(song);
check('4-3 송준석 화면에 미확인 배너 1건', unreadPersonalNotices(visiblePersonalNotices(songSnap.personalNotices, song)).length === 1);
const kwonSnap = await localStore.fetchSnapshot(kwon);
check('4-4 권현태 화면에는 0건 (절대 안 보임)', kwonSnap.personalNotices.length === 0, `count=${kwonSnap.personalNotices.length}`);

const noticeId = adminSnap.personalNotices[0].id;
await localStore.markPersonalNoticeRead(noticeId);
const adminAfter = await localStore.fetchSnapshot(admin);
check('4-5 확인했어요 → read_at 기록 · 관리자 화면 확인 완료', Boolean(adminAfter.personalNotices[0].read_at) && personalNoticeReadLabel(adminAfter.personalNotices[0]).startsWith('확인 완료 · '), personalNoticeReadLabel(adminAfter.personalNotices[0]));
const songAfter = await localStore.fetchSnapshot(song);
check('4-6 송준석 화면에서 미확인 배너 사라지고 접힌 목록으로', unreadPersonalNotices(visiblePersonalNotices(songAfter.personalNotices, song)).length === 0 && readPersonalNotices(visiblePersonalNotices(songAfter.personalNotices, song)).length === 1);
// 이미 확인한 공지는 다시 눌러도 시각이 바뀌지 않는다
const firstReadAt = adminAfter.personalNotices[0].read_at;
await localStore.markPersonalNoticeRead(noticeId);
const adminAgain = await localStore.fetchSnapshot(admin);
check('4-7 재확인 시 read_at 유지', adminAgain.personalNotices[0].read_at === firstReadAt);

await localStore.deletePersonalNotice(noticeId);
const adminFinal = await localStore.fetchSnapshot(admin);
const songFinal = await localStore.fetchSnapshot(song);
check('4-8 삭제 후 관리자·기사 모두 0건', adminFinal.personalNotices.length === 0 && songFinal.personalNotices.length === 0);

// ── 5. 스키마 · 서비스워커 · Edge Function 정적 확인 ────────
const schema = readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
check('5-1 schema: personal_notices 테이블', /create table if not exists public\.personal_notices/.test(schema));
const cols = ['driver_id uuid not null references public.profiles', 'driver_name text not null', "category text not null default '개별 공지'", 'title text not null', 'body text not null', "created_by text not null default '관리자'", 'created_at timestamptz not null default now()', 'read_at timestamptz'];
check('5-2 schema: 필수 컬럼 8개', cols.every((c) => schema.includes(c)), cols.filter((c) => !schema.includes(c)).join(' | '));
check('5-3 schema: RLS enable + 정책 4종', schema.includes('alter table public.personal_notices enable row level security') && ['personal_notices_select_admin_or_driver', 'personal_notices_insert_admin', 'personal_notices_update_admin_or_driver', 'personal_notices_delete_admin'].every((p) => schema.includes(`create policy "${p}"`)));
check('5-4 schema: select 정책 = is_admin or driver_id = auth.uid', /personal_notices_select_admin_or_driver[\s\S]{0,180}using \(public\.is_admin\(\) or driver_id = auth\.uid\(\)\)/.test(schema));
check('5-5 schema: 확인 RPC mark_personal_notice_read + grant', schema.includes('create or replace function public.mark_personal_notice_read(p_id uuid)') && schema.includes('and driver_id = auth.uid()') && schema.includes('grant execute on function public.mark_personal_notice_read(uuid) to authenticated'));
check('5-6 schema: 실시간 publication 에 personal_notices 포함', /'personal_notices',\s*\n\s*'dispatches'/.test(schema));
check('5-7 schema: 재실행 안전 (drop policy if exists / if not exists)', (schema.match(/drop policy if exists "personal_notices_/g) ?? []).length === 4);

const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('5-8 sw: 캐시 manibus-shell-v10', sw.includes("const CACHE_NAME = 'manibus-shell-v10'"));
check('5-9 sw: push · notificationclick 핸들러', sw.includes("addEventListener('push'") && sw.includes("addEventListener('notificationclick'") && sw.includes('showNotification(payload.title'));
check("5-10 sw: '/' → 앱 첫 화면(하위 경로) 정규화", sw.includes('function resolveNotifyUrl') && sw.includes("raw === '/'") && sw.includes('ROOT_URL'));

const fn = readFileSync(path.join(root, 'supabase/functions/personal-notice-push/index.ts'), 'utf8');
check('5-11 fn: 제목 [개별 공지] {category} · 본문 {title}', fn.includes('title: `[개별 공지] ${row.category}`') && fn.includes('body: row.title'));
check('5-12 fn: notice_id 로 조회 · driver_id 구독 발송 · 404/410 정리', fn.includes('body.notice_id') && fn.includes(".eq('user_id', row.driver_id)") && fn.includes('statusCode === 404 || statusCode === 410'));
check('5-13 fn: 관리자 확인 (profiles.role !== admin → 403)', fn.includes("profile.role !== 'admin'") && fn.includes('403'));
check('5-14 fn: 비밀키 하드코딩 없음 (Deno.env 사용)', fn.includes("Deno.env.get('VAPID_PRIVATE_KEY')") && !/VAPID_PRIVATE_KEY\s*=\s*['"]/.test(fn));

const store = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
check('5-15 supabaseStore: personal_notices 조회·발송·RPC·실시간', store.includes("from('personal_notices')") && store.includes("invoke('personal-notice-push'") && store.includes("rpc('mark_personal_notice_read'") && /'notices',\s*\n\s*'personal_notices',/.test(store) && store.includes('listDriverProfiles'));

const profileModal = readFileSync(path.join(root, 'src/components/ProfileModal.tsx'), 'utf8');
check('5-16 내 정보: 휴대폰 알림 켜기 버튼 + 아이폰 홈 화면 안내', profileModal.includes('휴대폰 알림 켜기') && profileModal.includes('홈 화면에 추가') && profileModal.includes('enablePush'));

const dispatchPage = readFileSync(path.join(root, 'src/pages/driver/DispatchPage.tsx'), 'utf8');
check('5-17 기사 홈: 최상단 개별 공지 배너 + 확인했어요', dispatchPage.indexOf('personal-notice-banner') < dispatchPage.indexOf('date-strip') && dispatchPage.includes('확인했어요') && dispatchPage.includes('visiblePersonalNotices'));
check('5-18 관리자 배차·공지: 개별 공지 발송 카드 포함', readFileSync(path.join(root, 'src/pages/admin/DispatchAdminPage.tsx'), 'utf8').includes('<PersonalNoticeAdminCard />'));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed > 0 ? 1 : 0);
