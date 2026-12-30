-- ============================================================
-- 매분 실행: 출발 10분 전 Web Push 발송 Edge Function 호출
-- Supabase Dashboard > Database > Extensions 에서
--   pg_cron, pg_net 활성화 후 SQL Editor 에서 실행하세요.
--
-- 아래 두 값을 본인 프로젝트 값으로 바꾸세요.
--   <PROJECT-REF>        : Supabase 프로젝트 REF
--   <SERVICE_ROLE_KEY>   : Project Settings > API > service_role key
-- (가능하면 Dashboard > Vault 에 service_role key 를 저장하고 vault.decrypted_secrets 에서 읽는 방식을 권장합니다.)
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 기존 스케줄이 있으면 제거
select cron.unschedule('manibus-dispatch-alarm')
where exists (select 1 from cron.job where jobname = 'manibus-dispatch-alarm');

select cron.schedule(
  'manibus-dispatch-alarm',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT-REF>.supabase.co/functions/v1/dispatch-alarm',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);

-- 확인용
-- select jobname, schedule, active from cron.job where jobname = 'manibus-dispatch-alarm';
-- select * from net._http_response order by created desc limit 5;
