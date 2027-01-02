// ============================================================
// 마니버스 배차 · 출발 전 Web Push 발송 (Supabase Edge Function)
//
// v8 (2027-01-02 · sw v44): 퇴사 처리된 기사 제외
// - public.driver_roster_overrides 에서 status = '퇴사' 인 기사 이름을 읽어, 그 이름의
//   배차 행은 출발 알람(푸시) 발송을 건너뛴다(응답의 resignedSkipped 로 확인).
// - 표가 아직 없을 때(스키마 적용 전)는 빈 목록으로 두고 기존처럼 동작한다.
// - 원본 public.dispatches 는 읽기만 하며 절대 수정하지 않는다.
//
// v7 (2027-01-02): 기사 본인 전용 순번 임시 변경(public.personal_order_swaps) 반영
// - 오늘·내일 분량의 personal_order_swaps 를 함께 읽어, (driver_id, service_date) 에
//   매칭되는 행이 있으면 그 행의 route · car · trips · first_start 로 덮어서 알람 창 검사·발송
//   (앱이 꺼져 있을 때 오는 푸시도 바뀐 순번의 출발 시각 기준으로 온다)
// - 원본 public.dispatches 는 읽기만 하며 절대 수정하지 않는다.
//
// - push_subscriptions.lead_minutes_list (예: {10,5}) 우선, 없으면 lead_minutes 사용
// - dispatches.trips 의 모든 회차 문자열(예: "1회차 07:05~09:20")에서 HH:MM 출발 시각을 모두 뽑고
//   (없으면 first_start), 각 출발 시각 × 각 lead 분 전이 [now, now+70초) 창에 들어오면 발송
// - 태그: dispatch-alarm-{dispatchId}-{startTime}-{lead} → 10분 전·5분 전 알림이 서로 덮어쓰지 않음
//
// 배포:
//   supabase functions deploy dispatch-alarm --no-verify-jwt
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:dispatch@manibus.example
// 스케줄:
//   pg_cron + pg_net 으로 매분 호출 (`manibus-dispatch-alarm`)
//
// 이 파일은 Deno(Supabase Edge Runtime)에서 실행되는 구현이며,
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
  trips: unknown;
}

interface SubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lead_minutes: number;
  lead_minutes_list: number[] | null;
}

interface OrderSwapRow {
  user_id: string;
  service_date: string;
  route: string;
  car: string | null;
  first_start: string | null;
  trips: string[] | null;
}

interface RosterOverrideRow {
  driver_name: string;
  status: string | null;
}

/** personal_order_swaps 테이블이 아직 없을 때(스키마 적용 전)만 빈 목록으로 대체하기 위한 판별 */
function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /Could not find the table|does not exist/i.test(message)
  );
}

const MIN_LEAD = 1;
const MAX_LEAD = 120;

/** 유효한 알람 시점(양의 정수, 1~120분) 배열인지 */
function validLeadList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const value of raw) {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(n) || n < MIN_LEAD || n > MAX_LEAD) continue;
    seen.add(n);
  }
  return Array.from(seen).sort((a, b) => b - a);
}

/**
 * 이 구독에 울릴 알람 시점(분 전) 목록.
 * - lead_minutes_list 가 유효한 양의 정수 배열이면 그것을 우선 사용한다.
 * - 없으면 기존 lead_minutes 하나를 사용한다 ([lead_minutes]).
 * - v39 프론트엔드 호환: 칩을 바꾸면 대표값 lead_minutes(10 또는 5)만 갱신하고
 *   lead_minutes_list 는 아직 쓰지 않는다. 그래서 목록이 단일 값 [10] 인데
 *   lead_minutes 가 5 로 바뀌어 있으면(5분만 선택) 낡은 목록이므로 lead_minutes 를 따른다.
 */
function resolveLeads(sub: SubRow): number[] {
  const list = validLeadList(sub.lead_minutes_list);
  const legacy =
    typeof sub.lead_minutes === 'number' &&
    Number.isInteger(sub.lead_minutes) &&
    sub.lead_minutes >= MIN_LEAD &&
    sub.lead_minutes <= MAX_LEAD
      ? sub.lead_minutes
      : 10;
  if (list.length > 0) {
    if (list.length === 1 && !list.includes(legacy)) return [legacy];
    return list;
  }
  return [legacy];
}

/** 서울 날짜(YYYY-MM-DD) + 'HH:MM'(24시 이상 허용) → epoch ms */
function seoulStartMs(dateKey: string, hm: { h: number; m: number }): number {
  const dayStart = Date.parse(`${dateKey}T00:00:00+09:00`);
  return dayStart + (hm.h * 60 + hm.m) * 60 * 1000;
}

Deno.serve(async () => {
  try {
    const now = new Date();
    const todayKey = seoulDateKey(now);
    const tomorrowKey = seoulDateKey(new Date(now.getTime() + 24 * 60 * 60 * 1000));

    const { data: dispatchData, error: dispatchError } = await supabase
      .from('dispatches')
      .select('id, service_date, route, order_no, driver_id, driver_name, car, first_start, trips')
      .in('service_date', [todayKey, tomorrowKey])
      .not('driver_id', 'is', null);
    if (dispatchError) throw dispatchError;

    const dispatches = (dispatchData ?? []) as DispatchRow[];
    if (dispatches.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no dispatches', swaps: 0 }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 퇴사 처리된 기사 (driver_roster_overrides.status = '퇴사') — 출발 알람 발송 대상에서 제외
    const { data: rosterData, error: rosterError } = await supabase
      .from('driver_roster_overrides')
      .select('driver_name, status')
      .eq('status', '퇴사');
    let resignedNames: string[] = [];
    if (rosterError && isMissingTableError(rosterError)) {
      console.warn('[dispatch-alarm] driver_roster_overrides 테이블 없음(schema.sql 필요):', rosterError.message);
    } else if (rosterError) {
      throw rosterError;
    } else {
      resignedNames = ((rosterData ?? []) as RosterOverrideRow[])
        .map((row) => String(row?.driver_name ?? '').trim())
        .filter(Boolean);
    }
    const { active: activeDispatches, skipped: resignedSkipped } = filterResignedDispatches(
      dispatches,
      resignedNames,
    );

    // 기사 본인 전용 순번 임시 변경 (오늘·내일) — 있으면 배차 행을 그 순번 기준으로 덮어쓴다.
    const { data: swapData, error: swapError } = await supabase
      .from('personal_order_swaps')
      .select('user_id, service_date, route, car, first_start, trips')
      .in('service_date', [todayKey, tomorrowKey]);
    let swapRows: OrderSwapRow[] = [];
    if (swapError && isMissingTableError(swapError)) {
      console.warn('[dispatch-alarm] personal_order_swaps 테이블 없음(schema.sql 필요):', swapError.message);
    } else if (swapError) {
      throw swapError;
    } else {
      swapRows = (swapData ?? []) as OrderSwapRow[];
    }
    const swapByKey = new Map<string, OrderSwapRow>();
    for (const swap of swapRows) {
      if (!swap || !swap.user_id || !swap.service_date) continue;
      swapByKey.set(`${swap.user_id}::${String(swap.service_date).slice(0, 10)}`, swap);
    }

    const { data: subData, error: subError } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth, lead_minutes, lead_minutes_list')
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
    let due = 0;
    let swaps = 0;
    const staleIds: string[] = [];
    const nowMs = now.getTime();
    // Cron 이 매분 실행되므로 "지금부터 70초 안"에 울려야 하는 알람만 발송합니다.
    const WINDOW_MS = 70 * 1000;

    for (const d of activeDispatches) {
      if (!d.driver_id) continue;
      const userSubs = subsByUser.get(d.driver_id) ?? [];
      if (userSubs.length === 0) continue;

      // 본인 전용 순번 임시 변경이 있으면 route · car · trips · first_start 를 그 행 기준으로 덮어쓴다.
      const swap = swapByKey.get(`${d.driver_id}::${String(d.service_date).slice(0, 10)}`);
      const row: DispatchRow = swap ? applyOrderSwapOverride(d, swap) : d;
      if (swap) swaps += 1;

      const startTimes = extractStartTimes(row);
      if (startTimes.length === 0) continue;

      for (const startTime of startTimes) {
        const hm = parseHm(startTime);
        if (!hm) continue;
        const startMs = seoulStartMs(String(row.service_date).slice(0, 10), hm);

        for (const sub of userSubs) {
          for (const lead of resolveLeads(sub)) {
            const triggerMs = startMs - lead * 60 * 1000;
            if (triggerMs < nowMs || triggerMs >= nowMs + WINDOW_MS) continue;
            due += 1;

            const payload = JSON.stringify({
              title: `[마니버스] ${row.route} 출발 ${lead}분 전`,
              body: `${startTime} · ${row.car ?? '차량 미정'} · 출발 준비해 주세요.`,
              tag: `dispatch-alarm-${row.id}-${startTime}-${lead}`,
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
      }
    }

    if (staleIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', staleIds);
    }

    return new Response(
      JSON.stringify({
        sent,
        due,
        staleRemoved: staleIds.length,
        dispatches: dispatches.length,
        subscriptions: subs.length,
        swaps,
        resignedSkipped,
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    console.error('[dispatch-alarm] 오류:', error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

// ── 순수 함수 (scripts/test-personal-order-swap.mjs 에서도 그대로 추출해 검증) ──

/** 'HH:MM' 문자열 하나를 { h, m } 로 (유효하지 않으면 null) */
export function parseHm(text: string): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h > 30 || m > 59) return null;
  return { h, m };
}

/**
 * 배차 행의 출발 시각들 ('HH:MM').
 * trips 의 각 회차 문자열에서 나오는 HH:MM 을 모두 모으고(예: "1회차 07:05~09:20" → 07:05, 09:20),
 * 하나도 없으면 first_start 를 쓴다.
 */
export function extractStartTimes(d: DispatchRow): string[] {
  const found = new Set<string>();
  const trips = Array.isArray(d.trips) ? d.trips : [];
  for (const value of trips) {
    const text = String(value ?? '');
    const regex = /(\d{1,2}):(\d{2})/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const hm = parseHm(`${match[1]}:${match[2]}`);
      if (!hm) continue;
      found.add(`${String(hm.h).padStart(2, '0')}:${String(hm.m).padStart(2, '0')}`);
    }
  }
  if (found.size === 0 && d.first_start) {
    const hm = parseHm(String(d.first_start).slice(0, 5));
    if (hm) found.add(`${String(hm.h).padStart(2, '0')}:${String(hm.m).padStart(2, '0')}`);
  }
  return Array.from(found);
}

/**
 * 기사 본인 전용 순번 임시 변경(personal_order_swaps) 행을 배차 행에 덮어쓴다.
 * route · car · trips · first_start 를 그 행 기준으로 교체하며 원본 dispatch 행은 mutate 하지 않는다.
 */
export function applyOrderSwapOverride(d: DispatchRow, swap: OrderSwapRow | null | undefined): DispatchRow {
  if (!swap) return d;
  return {
    ...d,
    route: swap.route || d.route,
    car: swap.car ?? d.car,
    first_start: swap.first_start ?? d.first_start,
    trips: Array.isArray(swap.trips) ? swap.trips : [],
  };
}

/**
 * 퇴사 처리된 기사(driver_roster_overrides.status = '퇴사')의 배차 행을 출발 알람 발송에서 뺀다.
 * 원본 배열은 mutate 하지 않는다.
 */
export function filterResignedDispatches(
  dispatches: DispatchRow[],
  resignedNames: Iterable<string>,
): { active: DispatchRow[]; skipped: number } {
  const resigned = new Set(
    Array.from(resignedNames ?? [], (name) => String(name ?? '').trim()).filter(Boolean),
  );
  const active: DispatchRow[] = [];
  for (const d of dispatches) {
    if (resigned.has(String(d?.driver_name ?? '').trim())) continue;
    active.push(d);
  }
  return { active, skipped: dispatches.length - active.length };
}
