-- ============================================================
-- 마니버스 배차 웹앱(PWA) · Supabase 스키마
-- Supabase Dashboard > SQL Editor 에 통째로 붙여넣고 실행하세요.
-- (재실행해도 안전하도록 drop ... if exists / if not exists 를 사용합니다.)
--
-- 로그인 정책
--   · 아이디 = 각자 이름 (예: 송준석, 관리자), 초기 비밀번호 = 0000
--   · Supabase Auth 는 이메일 계정만 지원하므로
--     관리자가 `{사번소문자}@manibus.app` 같은 이메일로 계정을 만들고,
--     아래 `resolve_login_email(이름)` 함수가 이름 → 이메일을 찾아 로그인합니다.
--     (동명이인이 있으면 employee_no 로도 로그인할 수 있습니다.)
-- ============================================================

create extension if not exists pgcrypto;

-- 공통: updated_at 자동 갱신 ---------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1) 직원 프로필 ---------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,                       -- 로그인 아이디 (예: 송준석, 관리자)
  employee_no text not null unique,
  phone text,
  role text not null default 'driver' check (role in ('driver', 'admin')),
  route text,                               -- 예: '9500번'
  fixed_car text,                           -- 예: '4559호'
  password_changed boolean not null default false, -- 초기 0000 → 본인 변경 여부
  created_at timestamptz not null default now()
);

create index if not exists profiles_name_idx on public.profiles (name);

-- 2) 배차표 ---------------------------------------------------
-- 한 줄이 "날짜 + 노선 + 순번 + 기사님" 배차 (오전/오후/휴무/대기 포함)
create table if not exists public.dispatches (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  route text not null,
  order_no text not null default '-',
  driver_id uuid references public.profiles (id) on delete set null,
  driver_name text not null,
  car text not null default '-',
  shift text not null check (shift in ('오전', '오후', '휴무', '대기')),
  time_range text not null default '',      -- 예: '05:30~12:10'
  first_start time,                         -- 예: '05:30' (10분 전 알람 기준)
  trips jsonb not null default '[]'::jsonb, -- 예: ["1회차 05:30~07:40","2회차 09:50~12:10"]
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists dispatches_date_idx on public.dispatches (service_date);
create index if not exists dispatches_driver_idx on public.dispatches (driver_id, service_date);
create index if not exists dispatches_name_idx on public.dispatches (driver_name, service_date);

-- 노선별 예비차 (4613호 등) -----------------------------------
create table if not exists public.route_reserves (
  route text primary key,
  car text not null,
  updated_at timestamptz not null default now()
);

-- 3) 휴무·연차 마감 날짜 -------------------------------------
create table if not exists public.closed_dates (
  date date primary key,
  reason text,
  closed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  closed boolean not null default true,   -- true = 마감 / false = 열림(허용 인원만 설정)
  max_leave integer                        -- 날짜별 허용 인원 (null = 제한 없음 · 0 = 신청 불가)
);

-- 이미 만든 DB용: 날짜별 허용 인원 컬럼 추가 (여러 번 실행해도 안전)
alter table public.closed_dates
  add column if not exists closed boolean not null default true;
alter table public.closed_dates
  add column if not exists max_leave integer;

-- 4) 연차·휴무 신청 ------------------------------------------
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles (id) on delete cascade,
  driver_name text not null,
  route text not null default '9500번',
  date date not null,
  kind text not null default '연차' check (kind in ('연차', '휴무', '대체휴무')),
  reason text not null default '',
  status text not null default '대기' check (status in ('대기', '승인', '반려')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leave_requests_driver_idx on public.leave_requests (driver_id, date);
create index if not exists leave_requests_date_idx on public.leave_requests (date);

-- 5) 차량 정비 요청 · 대차 배정 ------------------------------
create table if not exists public.maintenance_requests (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles (id) on delete cascade,
  driver_name text not null,
  car text not null,
  category text not null default '기타',
  note text not null default '',
  date date not null default current_date,
  status text not null default '접수' check (status in ('접수', '점검 중', '완료')),
  replace_car text not null default '',     -- 대차 차량번호 (예비차)
  admin_note text not null default '',      -- 안내 / 완료 메모
  unread_for_driver boolean not null default false, -- 정비 완료 알림 배너 표시 여부
  direct boolean not null default false,     -- 관리자가 기사 요청 없이 직접 등록한 대차 (지정 날짜에만 적용)
  photos text[] not null default '{}',       -- 증상 사진 (압축 JPEG Data URL 문자열 배열, 최대 3장)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 이미 만든 DB용: 관리자 직접 대차 컬럼 추가 (여러 번 실행해도 안전)
alter table public.maintenance_requests
  add column if not exists direct boolean not null default false;

-- 이미 만든 DB용: 정비 증상 사진 컬럼 추가 (여러 번 실행해도 안전)
alter table public.maintenance_requests
  add column if not exists photos text[] not null default '{}';

create index if not exists maintenance_driver_idx on public.maintenance_requests (driver_id, date);

-- 6) 공지 ----------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  published_on date not null default current_date,
  title text not null,
  body text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 6-1) 개별 기사 공지 (1:1 개인 공지 + 읽음 확인) ----------
-- 특정 기사 1명에게만 보이는 공지. read_at 이 null 이면 미확인, 시각이 있으면 '확인 완료'.
create table if not exists public.personal_notices (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles (id) on delete cascade,
  driver_name text not null,
  category text not null default '개별 공지',   -- 예: '블랙박스 제출', '사무실 방문', '서류 제출', '개별 공지'
  title text not null,
  body text not null,
  created_by text not null default '관리자',
  created_at timestamptz not null default now(),
  read_at timestamptz                            -- null = 미확인
);

create index if not exists personal_notices_driver_idx on public.personal_notices (driver_id, created_at desc);
create index if not exists personal_notices_created_idx on public.personal_notices (created_at desc);

-- 7) 교육·행정 마감 일정 -------------------------------------
create table if not exists public.deadlines (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  due_date date not null,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 8) 웹 푸시 구독 (출발 10분 전 백그라운드 알람) --------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  alarm_enabled boolean not null default true,
  lead_minutes integer not null default 10 check (lead_minutes between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_user_idx on public.push_subscriptions (user_id);

-- 이미 만든 DB용: 알람 시점 다중 선택(10분 전·5분 전) 컬럼 추가 (여러 번 실행해도 안전)
-- 예: {10}, {5}, {10,5}. null 이면 dispatch-alarm 이 기존 lead_minutes 하나를 사용합니다.
alter table public.push_subscriptions
  add column if not exists lead_minutes_list integer[] default array[10]::integer[];

-- 9) 기사 본인 전용 순번 임시 변경 (2027-01-02 · sw v41) --------------
-- 기사끼리 합의로 그날 순번을 바꿨을 때 "내 화면·내 알람(앱 꺼졌을 때 푸시 포함)"만
-- 바뀐 순번 기준으로 보여 주기 위한 본인 전용 행. 원본 public.dispatches 는 절대 건드리지 않는다.
-- car 는 "그날 내가 실제로 타는 차"(순번·시간만 = 본인 원래 차 / 차량까지 같이 = 상대 차).
create table if not exists public.personal_order_swaps (
  user_id uuid not null references public.profiles(id) on delete cascade,
  service_date text not null,
  route text not null,
  order_no integer not null,
  shift text not null,
  car text not null,
  time_range text not null,
  first_start text not null,
  trips text[] not null default '{}',
  partner_name text not null default '',
  mode text not null default 'time_only',
  updated_at timestamptz not null default now(),
  primary key (user_id, service_date)
);

create index if not exists personal_order_swaps_date_idx on public.personal_order_swaps (service_date);

-- 10) 기사별 편성 오버라이드 (2027-01-02 · sw v44) ------------------
-- 관리자가 `기사별 편성 관리`에서 기사 1명의 상태(고정/예비/퇴사) · 노선 · 고정 차 · 휴무조(0~3) ·
-- 첫 근무(오전/오후)를 바꾼 값. 행이 없으면 src/lib/dispatchForecast.ts 의 기본 편성(102명)을 그대로 쓴다.
-- 퇴사는 과거 배차·정비·연차 기록을 절대 지우지 않고 예상 근무·로그인·출발 알람에서만 뺀다.
create table if not exists public.driver_roster_overrides (
  driver_name text primary key,
  status text not null default '고정' check (status in ('고정', '예비', '퇴사')),
  route text,                       -- '9500번' | '1000번' | '1400번' | '1500번'
  car text,                         -- 고정 차량번호 숫자 (예: '4559')
  group_idx integer check (group_idx is null or (group_idx between 0 and 3)),
  first_shift text check (first_shift is null or first_shift in ('오전', '오후')),
  ref_date date,                    -- 이 편성이 기준으로 삼은 배차 날짜
  updated_at timestamptz not null default now(),
  updated_by text
);

-- updated_at 트리거 ------------------------------------------
drop trigger if exists trg_dispatches_updated on public.dispatches;
create trigger trg_dispatches_updated
  before update on public.dispatches
  for each row execute function public.set_updated_at();

drop trigger if exists trg_leave_updated on public.leave_requests;
create trigger trg_leave_updated
  before update on public.leave_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_maint_updated on public.maintenance_requests;
create trigger trg_maint_updated
  before update on public.maintenance_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_push_updated on public.push_subscriptions;
create trigger trg_push_updated
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_reserves_updated on public.route_reserves;
create trigger trg_reserves_updated
  before update on public.route_reserves
  for each row execute function public.set_updated_at();

drop trigger if exists trg_order_swap_updated on public.personal_order_swaps;
create trigger trg_order_swap_updated
  before update on public.personal_order_swaps
  for each row execute function public.set_updated_at();

drop trigger if exists trg_roster_override_updated on public.driver_roster_overrides;
create trigger trg_roster_override_updated
  before update on public.driver_roster_overrides
  for each row execute function public.set_updated_at();

-- ============================================================
-- 인증 보조 함수
-- ============================================================

-- 새 Auth 사용자가 생기면 profiles 에 자동 생성
-- (email: m-09503@manibus.app → employee_no 'M-09503', name 은 관리자가 수정)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, employee_no, phone, role, route, fixed_car)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(
      new.raw_user_meta_data ->> 'employee_no',
      upper(split_part(new.email, '@', 1))
    ),
    new.raw_user_meta_data ->> 'phone',
    coalesce(new.raw_user_meta_data ->> 'role', 'driver'),
    new.raw_user_meta_data ->> 'route',
    new.raw_user_meta_data ->> 'fixed_car'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 관리자 여부
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- 이름(또는 사번) → 로그인 이메일. 로그인 전(anon)에도 호출 가능.
create or replace function public.resolve_login_email(p_name text)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.email
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.name = p_name or p.employee_no = p_name
  limit 1;
$$;

-- 본인 비밀번호 변경 완료 표시 (초기 0000 안내 배너 해제)
create or replace function public.mark_password_changed()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set password_changed = true where id = auth.uid();
$$;

-- 기사님이 "정비 완료 알림 확인" 을 눌렀을 때 읽음 처리 (RLS 우회 대신 전용 함수)
create or replace function public.mark_maintenance_read(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.maintenance_requests
     set unread_for_driver = false
   where id = p_id
     and driver_id = auth.uid();
$$;

-- 기사님이 '확인했어요' 를 탭했을 때 본인 개별 공지만 읽음 처리 (RLS 우회 대신 전용 함수)
create or replace function public.mark_personal_notice_read(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.personal_notices
     set read_at = now()
   where id = p_id
     and driver_id = auth.uid()
     and read_at is null;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;
grant execute on function public.mark_password_changed() to authenticated;
grant execute on function public.mark_maintenance_read(uuid) to authenticated;
grant execute on function public.mark_personal_notice_read(uuid) to authenticated;

-- ============================================================
-- 기본 데이터
-- ============================================================
insert into public.route_reserves (route, car)
values
  ('9500번', '4613호'),
  ('1000번', '4588호'),
  ('1400번', '4752호'),
  ('1500번', '4577호')
on conflict (route) do nothing;

-- 2026-12-30 초기 운영 리셋: 마감 일정·연차/휴무·정비/대차·공지·마감일 기본값은 비워 둡니다.
-- (실제 운영하면서 관리자/기사님이 화면에서 등록·신청한 내용만 채워집니다.)

-- ============================================================
-- 행 수준 보안 (RLS)
-- ============================================================
alter table public.profiles enable row level security;
alter table public.dispatches enable row level security;
alter table public.route_reserves enable row level security;
alter table public.closed_dates enable row level security;
alter table public.leave_requests enable row level security;
alter table public.maintenance_requests enable row level security;
alter table public.notices enable row level security;
alter table public.personal_notices enable row level security;
alter table public.deadlines enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.personal_order_swaps enable row level security;
alter table public.driver_roster_overrides enable row level security;

-- profiles: 본인 또는 관리자만 조회, 수정은 관리자만 (권한 승격 방지)
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles
  for insert to authenticated
  with check (public.is_admin());

-- dispatches / route_reserves / closed_dates / notices / deadlines: 조회는 전체, 쓰기는 관리자
drop policy if exists "dispatches_select_all" on public.dispatches;
create policy "dispatches_select_all" on public.dispatches
  for select to authenticated using (true);

drop policy if exists "dispatches_admin_write" on public.dispatches;
create policy "dispatches_admin_write" on public.dispatches
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "reserves_select_all" on public.route_reserves;
create policy "reserves_select_all" on public.route_reserves
  for select to authenticated using (true);

drop policy if exists "reserves_admin_write" on public.route_reserves;
create policy "reserves_admin_write" on public.route_reserves
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "closed_select_all" on public.closed_dates;
create policy "closed_select_all" on public.closed_dates
  for select to authenticated using (true);

drop policy if exists "closed_admin_write" on public.closed_dates;
create policy "closed_admin_write" on public.closed_dates
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "notices_select_all" on public.notices;
create policy "notices_select_all" on public.notices
  for select to authenticated using (true);

drop policy if exists "notices_admin_write" on public.notices;
create policy "notices_admin_write" on public.notices
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "deadlines_select_all" on public.deadlines;
create policy "deadlines_select_all" on public.deadlines
  for select to authenticated using (true);

drop policy if exists "deadlines_admin_write" on public.deadlines;
create policy "deadlines_admin_write" on public.deadlines
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- personal_notices: 관리자는 전체, 기사는 본인 것만 조회. 쓰기는 관리자만.
-- (기사 본인의 '확인했어요' 읽음 처리는 mark_personal_notice_read() RPC 로 한다)
drop policy if exists "personal_notices_select_admin_or_driver" on public.personal_notices;
create policy "personal_notices_select_admin_or_driver" on public.personal_notices
  for select to authenticated
  using (public.is_admin() or driver_id = auth.uid());

drop policy if exists "personal_notices_insert_admin" on public.personal_notices;
create policy "personal_notices_insert_admin" on public.personal_notices
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists "personal_notices_update_admin_or_driver" on public.personal_notices;
create policy "personal_notices_update_admin_or_driver" on public.personal_notices
  for update to authenticated
  using (public.is_admin() or driver_id = auth.uid())
  with check (public.is_admin() or driver_id = auth.uid());

drop policy if exists "personal_notices_delete_admin" on public.personal_notices;
create policy "personal_notices_delete_admin" on public.personal_notices
  for delete to authenticated
  using (public.is_admin());

-- leave_requests: 본인 것만 조회/신청, 승인·반려는 관리자
drop policy if exists "leave_select_own_or_admin" on public.leave_requests;
create policy "leave_select_own_or_admin" on public.leave_requests
  for select to authenticated
  using (driver_id = auth.uid() or public.is_admin());

drop policy if exists "leave_insert_own" on public.leave_requests;
create policy "leave_insert_own" on public.leave_requests
  for insert to authenticated
  with check (driver_id = auth.uid() and status = '대기');

drop policy if exists "leave_update_admin" on public.leave_requests;
create policy "leave_update_admin" on public.leave_requests
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 기사 본인 취소: 대기·승인 모두 허용 (5일 전 기한은 앱에서 확인), 반려는 관리자만
drop policy if exists "leave_delete_own_pending_or_admin" on public.leave_requests;
create policy "leave_delete_own_pending_or_admin" on public.leave_requests
  for delete to authenticated
  using (public.is_admin() or (driver_id = auth.uid() and status in ('대기', '승인')));

-- maintenance_requests: 본인 것만 조회/접수, 대차·완료 처리는 관리자
-- (기사님의 완료 알림 "확인" 은 mark_maintenance_read() 함수로 처리)
drop policy if exists "maint_select_own_or_admin" on public.maintenance_requests;
create policy "maint_select_own_or_admin" on public.maintenance_requests
  for select to authenticated
  using (driver_id = auth.uid() or public.is_admin());

drop policy if exists "maint_insert_own" on public.maintenance_requests;
create policy "maint_insert_own" on public.maintenance_requests
  for insert to authenticated
  with check (
    (driver_id = auth.uid()
      and status = '접수'
      and unread_for_driver = false
      and direct = false)
    or public.is_admin()
  );

drop policy if exists "maint_update_admin" on public.maintenance_requests;
create policy "maint_update_admin" on public.maintenance_requests
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- push_subscriptions: 본인 구독만 관리
drop policy if exists "push_select_own" on public.push_subscriptions;
create policy "push_select_own" on public.push_subscriptions
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "push_insert_own" on public.push_subscriptions;
create policy "push_insert_own" on public.push_subscriptions
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "push_update_own" on public.push_subscriptions;
create policy "push_update_own" on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_delete_own" on public.push_subscriptions;
create policy "push_delete_own" on public.push_subscriptions
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- personal_order_swaps: push_subscriptions 와 같은 패턴 — 본인 행만 조회·쓰기(관리자는 조회·삭제 가능)
drop policy if exists "order_swap_select_own" on public.personal_order_swaps;
create policy "order_swap_select_own" on public.personal_order_swaps
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "order_swap_insert_own" on public.personal_order_swaps;
create policy "order_swap_insert_own" on public.personal_order_swaps
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "order_swap_update_own" on public.personal_order_swaps;
create policy "order_swap_update_own" on public.personal_order_swaps
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "order_swap_delete_own" on public.personal_order_swaps;
create policy "order_swap_delete_own" on public.personal_order_swaps
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- driver_roster_overrides: 조회는 로그인한 전체(기사 캘린더 예상 계산용), 쓰기는 관리자만
drop policy if exists "roster_override_select_all" on public.driver_roster_overrides;
create policy "roster_override_select_all" on public.driver_roster_overrides
  for select to authenticated
  using (true);

drop policy if exists "roster_override_admin_write" on public.driver_roster_overrides;
create policy "roster_override_admin_write" on public.driver_roster_overrides
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================
-- Realtime 게시 (관리자 변경이 기사님 화면에 즉시 반영)
-- ============================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'leave_requests',
    'maintenance_requests',
    'closed_dates',
    'notices',
    'personal_notices',
    'dispatches',
    'route_reserves',
    'deadlines',
    'driver_roster_overrides'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
    end;
  end loop;
end
$$;
