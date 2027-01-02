// 연차·정비 신청 시 관리자 Web Push 알림 (admin-request-push · sw v56) 단위 테스트
// 실행: npm run test:admin-push  (node scripts/test-admin-request-push.mjs)
import { transform } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = path.join(root, '.test-tmp-admin-request-push');
mkdirSync(tempDir, { recursive: true });

const results = [];
function check(name, cond, extra) {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== undefined && extra !== '' ? ` :: ${extra}` : ''}`);
}

// ── 1. Edge Function 순수 함수 (admin-request-push) ──────────────────────
const fnSrc = readFileSync(path.join(root, 'supabase/functions/admin-request-push/index.ts'), 'utf8');
const pureStart = fnSrc.indexOf('// ── 순수 함수');
check('1-0 fn: 순수 함수 구역 존재', pureStart > 0);
const pureJs = (await transform(fnSrc.slice(pureStart), { loader: 'ts', format: 'esm' })).code;
const pureFile = path.join(tempDir, 'admin-request-push-pure.mjs');
writeFileSync(pureFile, pureJs);
const pure = await import(pathToFileURL(pureFile).href);
const {
  formatLeaveDate,
  leaveRequestTitle,
  buildLeaveNotification,
  buildMaintenanceNotification,
  isAdminDirectMaintenance,
} = pure;

const ICON = 'https://songjunsuk.github.io/manibus-webapp/icons/icon-192.png?v=54';

check('1-1 날짜 형식: 2027-01-15 → 1/15', formatLeaveDate('2027-01-15') === '1/15', formatLeaveDate('2027-01-15'));
check('1-2 날짜 형식: 앞자리 0 제거 2027-01-05 → 1/5', formatLeaveDate('2027-01-05') === '1/5', formatLeaveDate('2027-01-05'));
check('1-3 날짜 형식이 아니면 원문 그대로', formatLeaveDate('2027/01/15') === '2027/01/15');
check('1-4 제목: 연차 → 연차 신청', leaveRequestTitle('연차') === '연차 신청');
check('1-5 제목: 휴무·대체휴무 → 휴무 신청', leaveRequestTitle('휴무') === '휴무 신청' && leaveRequestTitle('대체휴무') === '휴무 신청');

const leaveNotice = buildLeaveNotification(
  { id: 'l-1', driver_id: 'u1', driver_name: '송준석', route: '9500번', date: '2027-01-15', kind: '연차', reason: '경조사', status: '대기' },
  ICON,
);
check('1-6 연차 알림 제목 = 연차 신청', leaveNotice.title === '연차 신청', leaveNotice.title);
check('1-7 연차 알림 본문 = 기사명 · 날짜 (종류 · 사유)', leaveNotice.body === '송준석 · 1/15 (연차 · 경조사)', leaveNotice.body);
check('1-8 연차 알림 tag = admin-leave-{id}', leaveNotice.tag === 'admin-leave-l-1', leaveNotice.tag);
check('1-9 연차 알림 icon ?v=54 · url /', leaveNotice.icon === ICON && leaveNotice.url === '/');

const leaveNoReason = buildLeaveNotification(
  { id: 'l-2', driver_id: 'u1', driver_name: '권현태', route: '9500번', date: '2027-01-20', kind: '연차', reason: '사유 미입력', status: '대기' },
  ICON,
);
check('1-10 사유 미입력은 본문에서 생략', leaveNoReason.body === '권현태 · 1/20 (연차)', leaveNoReason.body);
const leaveOff = buildLeaveNotification(
  { id: 'l-3', driver_id: 'u2', driver_name: '이흥희', route: '1000번', date: '2027-02-03', kind: '휴무', reason: '병원', status: '대기' },
  ICON,
);
check('1-11 휴무 신청: 제목 휴무 신청 · 본문 (휴무 · 병원)', leaveOff.title === '휴무 신청' && leaveOff.body === '이흥희 · 2/3 (휴무 · 병원)', `${leaveOff.title} / ${leaveOff.body}`);
const leaveEmptyReason = buildLeaveNotification(
  { id: 'l-4', driver_id: 'u2', driver_name: '이흥희', route: '1000번', date: '2027-02-04', kind: '대체휴무', reason: '  ', status: '대기' },
  ICON,
);
check('1-12 빈 사유는 생략', leaveEmptyReason.body === '이흥희 · 2/4 (대체휴무)', leaveEmptyReason.body);

const maintNotice = buildMaintenanceNotification(
  { id: 'm-1', driver_id: 'u1', driver_name: '송준석', car: '4559호', category: '냉방', note: '바람이 안 나와요', date: '2027-01-02', direct: false },
  ICON,
);
check('1-13 정비 알림 제목 = 정비 요청', maintNotice.title === '정비 요청', maintNotice.title);
check('1-14 정비 알림 본문 = 차량 · 기사명 (분류)', maintNotice.body === '4559호 · 송준석 (냉방)', maintNotice.body);
check('1-15 정비 알림 tag = admin-maint-{id}', maintNotice.tag === 'admin-maint-m-1', maintNotice.tag);
check('1-16 정비 알림 icon ?v=54 · url /', maintNotice.icon === ICON && maintNotice.url === '/');
const maintBlank = buildMaintenanceNotification(
  { id: 'm-2', driver_id: 'u1', driver_name: '권현태', car: ' ', category: '', note: '', date: '2027-01-02', direct: false },
  ICON,
);
check('1-17 차량·분류 빈 값 기본 문구', maintBlank.body === '차량 미정 · 권현태 (정비)', maintBlank.body);
check('1-18 관리자 직접 대차(direct=true) 판별', isAdminDirectMaintenance({ direct: true }) === true && isAdminDirectMaintenance({ direct: false }) === false && isAdminDirectMaintenance({ direct: null }) === false && isAdminDirectMaintenance(null) === false);

// ── 2. Edge Function 정적 확인 (인증 · DB 행 조회 · 관리자 구독 · 안전 통과) ──
check('2-1 fn: VAPID 키는 Deno.env 에서 읽음 (하드코딩 없음)', fnSrc.includes("Deno.env.get('VAPID_PRIVATE_KEY')") && fnSrc.includes("Deno.env.get('VAPID_PUBLIC_KEY')") && !/VAPID_PRIVATE_KEY\s*=\s*['"]/.test(fnSrc));
check('2-2 fn: CORS + OPTIONS 처리', fnSrc.includes('Access-Control-Allow-Origin') && fnSrc.includes("req.method === 'OPTIONS'"));
check('2-3 fn: JWT 없으면 401 · 잘못된 JWT 401', fnSrc.includes("json({ error: 'missing authorization' }, 401)") && fnSrc.includes("json({ error: 'unauthorized' }, 401)") && fnSrc.includes('auth.getUser(token)'));
check('2-4 fn: kind 는 leave | maintenance 만 허용 (400)', fnSrc.includes("kind !== 'leave' && kind !== 'maintenance'") && fnSrc.includes("400"));
check('2-5 fn: leave_requests 실제 행 조회', fnSrc.includes(".from('leave_requests')") && fnSrc.includes(".eq('id', requestId)") && fnSrc.includes('driver_name, route, date, kind, reason'));
check('2-6 fn: maintenance_requests 실제 행 조회', fnSrc.includes(".from('maintenance_requests')") && fnSrc.includes('driver_name, car, category') && fnSrc.includes('direct'));
check('2-7 fn: 행 없음/잘못된 id → 200 request_not_found (저장 안 막음)', fnSrc.includes("reason: 'request_not_found'") && fnSrc.includes('isInvalidUuidError'));
check('2-8 fn: 기사 호출자는 본인 신청 행만 (남의 행 403)', (fnSrc.match(/callerRole !== 'admin' && leaveRow\.driver_id !== callerId/g) ?? []).length === 1 && (fnSrc.match(/callerRole !== 'admin' && maintenanceRow\.driver_id !== callerId/g) ?? []).length === 1);
check('2-9 fn: 관리자 직접 대차는 알림 생략 (admin_direct)', fnSrc.includes('isAdminDirectMaintenance(maintenanceRow)') && fnSrc.includes("reason: 'admin_direct'"));
check("2-10 fn: 수신 대상 = profiles.role='admin' 전체의 push_subscriptions", fnSrc.includes(".from('profiles')") && fnSrc.includes(".eq('role', 'admin')") && fnSrc.includes(".from('push_subscriptions')") && fnSrc.includes(".in('user_id', adminIds)"));
check('2-11 fn: 관리자 구독 0건이면 200 ok·sent 0·no_admin_subscriptions', fnSrc.includes("reason: 'no_admin_subscriptions'") && fnSrc.includes('ok: true') && fnSrc.includes('sent: 0'));
check('2-12 fn: 만료 구독 404/410 삭제', fnSrc.includes('statusCode === 404 || statusCode === 410') && fnSrc.includes(".from('push_subscriptions').delete().in('id', staleIds)"));
check('2-13 fn: 웹푸시 발송 · 응답에 sent 포함', fnSrc.includes('webpush.sendNotification(') && fnSrc.includes('sent,') && fnSrc.includes('staleRemoved'));
check('2-14 fn: 아이콘 ?v=54', fnSrc.includes('icons/icon-192.png?v=54') && fnSrc.includes("const ICON_URL = `${APP_BASE_URL}icons/icon-192.png?v=54`"));
check('2-15 fn: 관리자에게만 발송 (driver_id 구독 아님)', fnSrc.includes(".in('user_id', adminIds)") && !fnSrc.includes(".eq('user_id', row.driver_id)"));
check('2-16 fn: 클라이언트 문구를 payload로 쓰지 않음 (DB 행으로 생성)', fnSrc.includes('buildLeaveNotification(leaveRow as LeaveRow, ICON_URL)') && fnSrc.includes('buildMaintenanceNotification(maintenanceRow as MaintenanceRow, ICON_URL)') && !fnSrc.includes('body.title') && !fnSrc.includes('body.text'));

// ── 3. 프론트 연동 (supabaseStore · 관리자 직접 대차 제외 · fire-and-forget) ──
const store = readFileSync(path.join(root, 'src/lib/store/supabaseStore.ts'), 'utf8');
const helperBlock = store.slice(store.indexOf('function notifyAdminRequestPush'), store.indexOf('function isMissingTableError'));
check('3-1 store: notifyAdminRequestPush 헬퍼 존재', helperBlock.length > 0 && helperBlock.includes("invoke('admin-request-push', { body: { kind, requestId } })"));
check('3-2 store: fire-and-forget (await 없는 void invoke + catch로 삼킴)', helperBlock.includes('void sb.functions') && !helperBlock.includes('await sb.functions') && helperBlock.includes('.catch((pushErr) =>') && helperBlock.includes('console.warn'));
const leaveFn = store.slice(store.indexOf('async createLeaveRequest'), store.indexOf('async updateLeaveStatus'));
check('3-3 store: createLeaveRequest 저장 후 insert id 반환', leaveFn.includes(".from('leave_requests')") && leaveFn.includes(".select('id')") && leaveFn.includes('.single();'));
check("3-4 store: createLeaveRequest 성공 직후 kind 'leave' 호출", leaveFn.includes("notifyAdminRequestPush('leave', (createdLeave as { id?: string } | null)?.id)") && leaveFn.indexOf('assertOk(error') < leaveFn.indexOf("notifyAdminRequestPush('leave'"));
const maintFn = store.slice(store.indexOf('async createMaintenanceRequest'), store.indexOf('async updateMaintenance'));
check('3-5 store: createMaintenanceRequest 저장 후 insert id 반환', maintFn.includes(".from('maintenance_requests')") && maintFn.includes(".select('id')") && maintFn.includes('.single();'));
check("3-6 store: 기사 제출(input.direct !== true)만 kind 'maintenance' 호출", maintFn.includes("if (input.direct !== true)") && maintFn.includes("notifyAdminRequestPush('maintenance', (createdMaint as { id?: string } | null)?.id)") && maintFn.indexOf('assertOk(error') < maintFn.indexOf("notifyAdminRequestPush('maintenance'"));
const maintPage = readFileSync(path.join(root, 'src/pages/admin/MaintenancePage.tsx'), 'utf8');
check('3-7 관리자 직접 대차 등록은 모두 direct: true (알림 제외 경로)', (maintPage.match(/direct: true/g) ?? []).length >= 2 && !maintPage.includes('admin-request-push'));
const reqPage = readFileSync(path.join(root, 'src/pages/driver/RequestsPage.tsx'), 'utf8');
check('3-8 기사 신청 화면은 store 메서드만 호출 (직접 invoke 없음)', reqPage.includes('store.createLeaveRequest(') && reqPage.includes('store.createMaintenanceRequest(') && !reqPage.includes('admin-request-push'));

// ── 4. 관리자 알림 켜기 버튼 (공용 ProfileModal) · 문구 ──────────────────
const adminApp = readFileSync(path.join(root, 'src/pages/admin/AdminApp.tsx'), 'utf8');
const shell = readFileSync(path.join(root, 'src/components/AppShell.tsx'), 'utf8');
const profileModal = readFileSync(path.join(root, 'src/components/ProfileModal.tsx'), 'utf8');
check('4-1 관리자 화면도 공용 AppShell → ProfileModal 사용', adminApp.includes('<AppShell') && shell.includes('<ProfileModal') && shell.includes('profileOpen'));
check('4-2 ProfileModal 알림 켜기 버튼은 역할 제한 없음', profileModal.includes('휴대폰 알림 켜기') && profileModal.includes('enablePush') && !/role\s*===\s*'driver'[^\n]*push-card/.test(profileModal));
check('4-3 관리자용 안내 문구에 연차·정비 신청 포함', profileModal.includes("profile.role === 'admin'") && profileModal.includes('연차·정비 신청과 개별 공지'));
const ctx = readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
check('4-4 enablePush 토스트도 관리자용 문구 분기', ctx.includes("profile.role === 'admin'") && ctx.includes('연차·정비 신청·개별 공지가 와요'));

// ── 5. 서비스워커 · 캐시 버전 v57 ────────────────────────────────────────
const sw = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
check('5-1 sw.js 캐시 manibus-shell-v57 · ICON_VER ?v=57', sw.includes("const CACHE_NAME = 'manibus-shell-v57'") && sw.includes("const ICON_VER = '?v=57'"));
check('5-2 sw: push 핸들러가 title/body/tag/url 처리', sw.includes("addEventListener('push'") && sw.includes('showNotification(payload.title') && sw.includes('payload.body') && sw.includes('payload.tag') && sw.includes('resolveNotifyUrl(payload.url)'));
const indexHtml = readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8');
check('5-3 index.html manifest·icon ?v=57', indexHtml.includes('manifest.webmanifest?v=57') && indexHtml.includes('favicon.svg?v=57') && indexHtml.includes('apple-touch-icon.png?v=57'));
check('5-4 manifest 아이콘 3종 ?v=57', (manifest.match(/\?v=57/g) ?? []).length === 3);
const notif = readFileSync(path.join(root, 'src/lib/notifications.ts'), 'utf8');
check('5-5 notifications.ts ICON_URL ?v=57', notif.includes("icons/icon-192.png?v=57") && notif.includes('CACHE_NAME v57'));

rmSync(tempDir, { recursive: true, force: true });

results.forEach((line) => console.log(line));
const failed = results.filter((line) => line.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed > 0 ? 1 : 0);
