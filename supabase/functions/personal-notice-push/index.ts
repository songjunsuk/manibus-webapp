// ============================================================
// 마니버스 개별 공지 Web Push 발송 (Supabase Edge Function)
//
// 관리자 앱에서 개별 공지(personal_notices)를 등록하면 바로 호출됩니다.
//   body: { "notice_id": "<personal_notices.id>" }
//   Authorization: 관리자(로그인) JWT  ← supabase.functions.invoke 가 자동 첨부
//
// 동작:
//   1) 호출자가 관리자(profiles.role = 'admin')인지 확인
//   2) personal_notices 행 조회
//   3) 해당 기사(driver_id)의 push_subscriptions 전체로 Web Push 즉시 발송
//      - 제목: [개별 공지] {category}
//      - 본문: {title}
//      - tag:  personal-notice-{id}  (같은 공지는 한 번만 표시)
//      - url  : 생략 (서비스 워커가 앱 첫 화면으로 엽니다)
//   4) 404/410(만료된 구독)은 push_subscriptions 에서 삭제
//
// 배포:
//   supabase functions deploy personal-notice-push
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...
// (SUPABASE_URL · SUPABASE_ANON_KEY · SUPABASE_SERVICE_ROLE_KEY 는 Supabase 가 자동 주입)
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
// 새 API 키(SUPABASE_SECRET_KEYS · SUPABASE_PUBLISHABLE_KEYS JSON) 우선, 없으면 레거시 키 사용
function pickKey(jsonEnv: string | undefined, legacy: string | undefined): string {
  if (jsonEnv) {
    try {
      const parsed = JSON.parse(jsonEnv) as Record<string, unknown>;
      const values = Object.values(parsed).filter(
        (value): value is string => typeof value === 'string' && value.length > 0,
      );
      if (values.length > 0) return values[0];
    } catch {
      // JSON 이 아니면 레거시 키로
    }
  }
  return legacy ?? '';
}
const serviceRoleKey = pickKey(
  Deno.env.get('SUPABASE_SECRET_KEYS'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
);
const anonKey = pickKey(
  Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
  Deno.env.get('SUPABASE_ANON_KEY'),
);
const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')!;
const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')!;
const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:dispatch@manibus.example';

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

const admin = createClient(supabaseUrl, serviceRoleKey);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

interface NoticeRow {
  id: string;
  driver_id: string;
  driver_name: string;
  category: string;
  title: string;
  body: string;
}

interface SubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    // 1) 호출자 확인 — 로그인한 관리자만 발송할 수 있다.
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'missing authorization' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (!profile || profile.role !== 'admin') return json({ error: 'forbidden' }, 403);

    // 2) 개별 공지 조회
    const body = (await req.json().catch(() => ({}))) as { notice_id?: string };
    const noticeId = body.notice_id;
    if (!noticeId) return json({ error: 'notice_id required' }, 400);

    const { data: notice, error: noticeError } = await admin
      .from('personal_notices')
      .select('id, driver_id, driver_name, category, title, body')
      .eq('id', noticeId)
      .maybeSingle();
    if (noticeError) throw noticeError;
    if (!notice) return json({ error: 'notice not found' }, 404);
    const row = notice as NoticeRow;

    // 3) 해당 기사님의 모든 푸시 구독으로 즉시 발송
    const { data: subData, error: subError } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', row.driver_id);
    if (subError) throw subError;
    const subs = (subData ?? []) as SubRow[];

    const payload = JSON.stringify({
      title: `[개별 공지] ${row.category}`,
      body: row.title,
      tag: `personal-notice-${row.id}`,
    });

    let sent = 0;
    const staleIds: string[] = [];
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        } else {
          console.error('[personal-notice-push] push 실패:', statusCode, err);
        }
      }
    }

    if (staleIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', staleIds);
    }

    return json({
      ok: true,
      driver: row.driver_name,
      subscriptions: subs.length,
      sent,
      staleRemoved: staleIds.length,
    });
  } catch (error) {
    console.error('[personal-notice-push] 오류:', error);
    return json({ error: String(error) }, 500);
  }
});
