// ============================================================
// 마니버스 배차 · 출발 10분 전 Web Push 발송 (Supabase Edge Function)
//
// 배포:
//   supabase functions deploy dispatch-alarm --no-verify-jwt
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:dispatch@manibus.example
// 스케줄:
//   `supabase/cron.sql` 의 pg_cron + pg_net 으로 매분 호출
//
// 이 파일은 Deno(Supabase Edge Runtime)에서 실행되는 참고 구현이며,
// 로컬 Vite 앱 빌드(tsc)에는 포함되지 않습니다.
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
// 새 API 키(SUPABASE_SECRET_KEYS JSON) 우선, 없으면 레거시 SUPABASE_SERVICE_ROLE_KEY 사용
function pickSecretKey(): string {
  const jsonEnv = Deno.env.get('SUPABASE_SECRET_KEYS');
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
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
const serviceRoleKey = pickSecretKey();
const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')!;
const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')!;
const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:dispatch@manibus.example';

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

const supabase = createClient(supabaseUrl, serviceRoleKey);

function seoulDateKey(date: Date): string {
  // en-CA 로케일은 YYYY-MM-DD 형식을 돌려줍니다.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

interface DispatchRow {
  id: string;
  service_date: string;
  route: string;
  order_no: string | null;
  driver_id: string | null;
  driver_name: string;
  car: string | null;
  first_start: string | null;
}

interface SubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lead_minutes: number;
}

Deno.serve(async () => {
  try {
    const now = new Date();
    const todayKey = seoulDateKey(now);
    const tomorrowKey = seoulDateKey(new Date(now.getTime() + 24 * 60 * 60 * 1000));

    const { data: dispatchData, error: dispatchError } = await supabase
      .from('dispatches')
      .select('id, service_date, route, order_no, driver_id, driver_name, car, first_start')
      .in('service_date', [todayKey, tomorrowKey])
      .not('first_start', 'is', null)
      .not('driver_id', 'is', null);
    if (dispatchError) throw dispatchError;

    const dispatches = (dispatchData ?? []) as DispatchRow[];
    if (dispatches.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no dispatches' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: subData, error: subError } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth, lead_minutes')
      .eq('alarm_enabled', true);
    if (subError) throw subError;

    const subs = (subData ?? []) as SubRow[];
    const subsByUser = new Map<string, SubRow[]>();
    for (const sub of subs) {
      const list = subsByUser.get(sub.user_id) ?? [];
      list.push(sub);
      subsByUser.set(sub.user_id, list);
    }

    let sent = 0;
    const staleIds: string[] = [];
    const nowMs = now.getTime();
    // Cron 이 매분 실행되므로 "지금부터 70초 안"에 울려야 하는 알람만 발송합니다.
    const WINDOW_MS = 70 * 1000;

    for (const d of dispatches) {
      if (!d.driver_id || !d.first_start) continue;
      const userSubs = subsByUser.get(d.driver_id) ?? [];
      if (userSubs.length === 0) continue;

      const startTime = String(d.first_start).slice(0, 5); // 'HH:MM'
      const startMs = Date.parse(`${d.service_date}T${startTime}:00+09:00`);

      for (const sub of userSubs) {
        const triggerMs = startMs - sub.lead_minutes * 60 * 1000;
        if (triggerMs < nowMs || triggerMs >= nowMs + WINDOW_MS) continue;

        const payload = JSON.stringify({
          title: `${d.route} ${startTime} 출발 ${sub.lead_minutes}분 전`,
          body: `순번 ${d.order_no ?? '-'} · ${d.car ?? '차량 미정'} · 출발 준비해 주세요.`,
          tag: `dispatch-alarm-${d.id}`,
          url: '/',
        });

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
            console.error('[dispatch-alarm] push 실패:', statusCode, err);
          }
        }
      }
    }

    if (staleIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', staleIds);
    }

    return new Response(JSON.stringify({ sent, staleRemoved: staleIds.length }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('[dispatch-alarm] 오류:', error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
