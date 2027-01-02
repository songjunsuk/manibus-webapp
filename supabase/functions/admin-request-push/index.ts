// ============================================================
// 마니버스 관리자 요청 알림 Web Push (Supabase Edge Function)
//
// 기사님이 연차·휴무 신청 또는 정비 요청을 제출하면 관리자(profiles.role = 'admin')
// 계정의 모든 푸시 구독으로 백그라운드 Web Push 를 즉시 보냅니다.
//   body: { "kind": "leave" | "maintenance", "requestId": "<uuid>" }
//   Authorization: 신청한 기사(로그인) JWT  ← supabase.functions.invoke 가 자동 첨부
//
// 동작:
//   1) 호출자 JWT 확인 (로그인한 직원)
//   2) DB(leave_requests / maintenance_requests)에서 실제 행을 조회해 문구를 만든다
//      (클라이언트가 보낸 문구는 신뢰하지 않음)
//      · 행이 없거나 잘못된 id → 200 { ok:true, sent:0, reason:'request_not_found' }
//      · 관리자 직접 대차(direct = true) → 200 { ok:true, sent:0, reason:'admin_direct' }
//      · 기사 호출자는 본인 신청 행만 알림 가능 (다른 사람 행이면 403)
//   3) 관리자 계정의 push_subscriptions 전체로 발송
//      · 제목: 연차 신청 / 휴무 신청 / 정비 요청
//      · 본문: {기사명} · {날짜} ({종류 · 사유}) / {차량} · {기사명} ({분류})
//      · tag:  admin-leave-{id} / admin-maint-{id}  (중복 방지)
//      · icon: .../icons/icon-192.png?v=54
//      · 관리자 구독이 0건이면 200 { ok:true, sent:0, reason:'no_admin_subscriptions' }
//        (기사님 신청 저장 자체를 절대 막지 않음)
//   4) 404/410(만료된 구독)은 push_subscriptions 에서 삭제
//
// 배포:
//   supabase functions deploy admin-request-push
// (SUPABASE_URL · SUPABASE_ANON_KEY · SUPABASE_SERVICE_ROLE_KEY · VAPID_* 는
//  personal-notice-push 와 동일하게 프로젝트에 설정된 시크릿을 사용)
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

const APP_BASE_URL = (Deno.env.get('APP_BASE_URL') ?? 'https://songjunsuk.github.io/manibus-webapp/')
  .replace(/\/?$/, '/');
const ICON_URL = `${APP_BASE_URL}icons/icon-192.png?v=54`;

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

interface LeaveRow {
  id: string;
  driver_id: string;
  driver_name: string;
  route: string | null;
  date: string;
  kind: string;
  reason: string | null;
  status: string;
}

interface MaintenanceRow {
  id: string;
  driver_id: string;
  driver_name: string;
  car: string;
  category: string;
  note: string | null;
  date: string;
  direct: boolean | null;
}

interface SubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** uuid 형식이 아닌 requestId 는 '행 없음'으로 조용히 처리 (신청 저장을 막지 않음) */
function isInvalidUuidError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  return error.code === '22P02' || /invalid input syntax for type uuid/i.test(message);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    // 1) 호출자 확인 — 로그인한 직원(기사 신청자 또는 관리자)만 호출할 수 있다.
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'missing authorization' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);
    const callerId = userData.user.id;

    const { data: callerProfile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', callerId)
      .maybeSingle();
    const callerRole = (callerProfile as { role?: string } | null)?.role ?? '';
    if (!callerRole) return json({ error: 'forbidden' }, 403);

    // 2) 요청 종류 · 신청 행 조회
    const body = (await req.json().catch(() => ({}))) as { kind?: string; requestId?: string };
    const kind = body.kind;
    const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
    if (kind !== 'leave' && kind !== 'maintenance') {
      return json({ error: 'kind must be leave or maintenance' }, 400);
    }
    if (!requestId) return json({ ok: true, sent: 0, reason: 'missing_request_id' });

    let leaveRow: LeaveRow | null = null;
    let maintenanceRow: MaintenanceRow | null = null;

    if (kind === 'leave') {
      const { data, error } = await admin
        .from('leave_requests')
        .select('id, driver_id, driver_name, route, date, kind, reason, status')
        .eq('id', requestId)
        .maybeSingle();
      if (error) {
        if (isInvalidUuidError(error)) {
          return json({ ok: true, sent: 0, reason: 'request_not_found' });
        }
        throw error;
      }
      leaveRow = (data as LeaveRow | null) ?? null;
      if (!leaveRow) return json({ ok: true, sent: 0, reason: 'request_not_found' });
      if (callerRole !== 'admin' && leaveRow.driver_id !== callerId) {
        return json({ error: 'forbidden' }, 403);
      }
    } else {
      const { data, error } = await admin
        .from('maintenance_requests')
        .select('id, driver_id, driver_name, car, category, note, date, direct')
        .eq('id', requestId)
        .maybeSingle();
      if (error) {
        if (isInvalidUuidError(error)) {
          return json({ ok: true, sent: 0, reason: 'request_not_found' });
        }
        throw error;
      }
      maintenanceRow = (data as MaintenanceRow | null) ?? null;
      if (!maintenanceRow) return json({ ok: true, sent: 0, reason: 'request_not_found' });
      if (callerRole !== 'admin' && maintenanceRow.driver_id !== callerId) {
        return json({ error: 'forbidden' }, 403);
      }
      // 관리자가 직접 올린 대차 등록은 관리자에게 알리지 않는다.
      if (isAdminDirectMaintenance(maintenanceRow)) {
        return json({ ok: true, sent: 0, reason: 'admin_direct' });
      }
    }

    // 3) 관리자(role='admin') 계정의 푸시 구독 전체 조회
    const { data: adminProfiles, error: adminError } = await admin
      .from('profiles')
      .select('id')
      .eq('role', 'admin');
    if (adminError) throw adminError;
    const adminIds = ((adminProfiles ?? []) as Array<{ id: string }>)
      .map((row) => row.id)
      .filter(Boolean);
    if (adminIds.length === 0) {
      return json({ ok: true, sent: 0, reason: 'no_admin_subscriptions' });
    }

    const { data: subData, error: subError } = await admin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .in('user_id', adminIds);
    if (subError) throw subError;
    const subs = (subData ?? []) as SubRow[];
    if (subs.length === 0) {
      return json({
        ok: true,
        sent: 0,
        reason: 'no_admin_subscriptions',
        admins: adminIds.length,
        subscriptions: 0,
      });
    }

    const notification =
      kind === 'leave'
        ? buildLeaveNotification(leaveRow as LeaveRow, ICON_URL)
        : buildMaintenanceNotification(maintenanceRow as MaintenanceRow, ICON_URL);
    const payload = JSON.stringify(notification);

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
          console.error('[admin-request-push] push 실패:', statusCode, err);
        }
      }
    }

    if (staleIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', staleIds);
    }

    return json({
      ok: true,
      kind,
      requestId,
      admins: adminIds.length,
      subscriptions: subs.length,
      sent,
      staleRemoved: staleIds.length,
    });
  } catch (error) {
    console.error('[admin-request-push] 오류:', error);
    return json({ error: String(error) }, 500);
  }
});

// ── 순수 함수 (scripts/test-admin-request-push.mjs 에서도 그대로 추출해 검증) ──

/** 'YYYY-MM-DD' → 'M/D' (예: '2027-01-15' → '1/15'). 형식이 다르면 원문 그대로 */
export function formatLeaveDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr ?? '').trim());
  if (!match) return String(dateStr ?? '').trim();
  return `${Number(match[2])}/${Number(match[3])}`;
}

/** 연차는 '연차 신청', 휴무·대체휴무는 '휴무 신청' */
export function leaveRequestTitle(kind: string): string {
  return String(kind ?? '').trim() === '연차' ? '연차 신청' : '휴무 신청';
}

/** 연차·휴무 신청 알림 payload: 제목 '연차 신청' / 본문 '{기사명} · {날짜} ({종류 · 사유})' */
export function buildLeaveNotification(row: LeaveRow, iconUrl: string) {
  const kindLabel = String(row.kind ?? '').trim() || '연차';
  const reason = String(row.reason ?? '').trim();
  const hasReason = reason.length > 0 && reason !== '사유 미입력';
  const detail = hasReason ? `${kindLabel} · ${reason}` : kindLabel;
  return {
    title: leaveRequestTitle(kindLabel),
    body: `${String(row.driver_name ?? '').trim()} · ${formatLeaveDate(row.date)} (${detail})`,
    tag: `admin-leave-${row.id}`,
    icon: iconUrl,
    url: '/',
  };
}

/** 정비 요청 알림 payload: 제목 '정비 요청' / 본문 '{차량} · {기사명} ({분류})' */
export function buildMaintenanceNotification(row: MaintenanceRow, iconUrl: string) {
  const car = String(row.car ?? '').trim() || '차량 미정';
  const category = String(row.category ?? '').trim() || '정비';
  return {
    title: '정비 요청',
    body: `${car} · ${String(row.driver_name ?? '').trim()} (${category})`,
    tag: `admin-maint-${row.id}`,
    icon: iconUrl,
    url: '/',
  };
}

/** 관리자가 직접 등록한 대차(direct = true)는 알림을 보내지 않는다 */
export function isAdminDirectMaintenance(row: { direct?: boolean | null } | null | undefined): boolean {
  return row?.direct === true;
}
