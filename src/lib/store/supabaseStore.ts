import { SEED_DISPATCH } from '../../data/seedDispatch';
import { applyOfficial9500ToDispatch } from '../../data/official9500';
import { buildMyDatesForDriver, INITIAL_PASSWORD } from '../../data/seedStore';
import {
  daysUntilKey,
  formatShortDateTime,
  LEAVE_CANCEL_MIN_DAYS,
  shortLabel,
} from '../date';
import { getSupabase } from '../supabase';
import type {
  AmendedDispatch,
  DayRowInput,
  DispatchData,
  LeaveKind,
  LeaveRequest,
  LeaveStatus,
  MaintenanceRequest,
  MaintStatus,
  Notice,
  ParseDispatchImageInput,
  ParseDispatchImageResult,
  PersonalNotice,
  Profile,
  PushSubscriptionPayload,
  RouteName,
} from '../../types';
import {
  applyDayRowOverrides,
  normalizeOrder,
  parseTripStrings,
  sanitizeDayRows,
  tripRangeLabel,
  tripStrings,
} from '../dispatchDay';
import type {
  AppSnapshot,
  CreateLeaveInput,
  CreateMaintenanceInput,
  CreateNoticeInput,
  CreatePersonalNoticeInput,
  MaintenancePatch,
  ManibusStore,
} from './types';
import { normalizePersonalCategory, visiblePersonalNotices } from '../personalNotice';
import {
  buildPersonalOrderSwapRow,
  personalOrderSwapFromRow,
  type PersonalOrderSwap,
  type PersonalOrderSwapDbRow,
} from '../personalOrderSwap';
import {
  buildRosterOverrideRow,
  RESIGNED_LOGIN_MESSAGE,
  rosterOverridesFromRows,
  type RosterOverrideDbRow,
  type RosterOverrideInput,
  type RosterOverrideMap,
} from '../rosterOverrides';

interface ProfileRecord {
  id: string;
  name: string;
  employee_no: string;
  phone: string | null;
  role: string;
  route: string | null;
  fixed_car: string | null;
  password_changed: boolean | null;
}

interface DispatchRecord {
  service_date: string;
  route: string;
  order_no: string | null;
  driver_id: string | null;
  driver_name: string;
  car: string | null;
  shift: string;
  time_range: string | null;
  first_start: string | null;
  trips: string[] | null;
  note: string | null;
  updated_at: string | null;
}

interface ReserveRecord {
  route: string;
  car: string;
}

interface ClosedDateRecord {
  date: string;
  closed?: boolean | null;
  max_leave?: number | null;
}

interface LeaveRecord {
  id: string;
  driver_id: string;
  driver_name: string;
  route: string;
  date: string;
  kind: string;
  reason: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  updated_at: string | null;
}

interface MaintRecord {
  id: string;
  driver_id: string;
  driver_name: string;
  car: string;
  category: string;
  note: string;
  date: string;
  status: string;
  replace_car: string | null;
  admin_note: string | null;
  unread_for_driver: boolean | null;
  updated_at: string | null;
  created_at: string | null;
  direct?: boolean | null;
  photos?: string[] | null;
}

interface NoticeRecord {
  id: string;
  published_on: string | null;
  title: string;
  body: string | null;
  created_at: string | null;
}

interface PersonalNoticeRecord {
  id: string;
  driver_id: string;
  driver_name: string;
  category: string | null;
  title: string;
  body: string | null;
  created_by: string | null;
  created_at: string | null;
  read_at: string | null;
}

interface DeadlineRecord {
  id: string;
  title: string;
  due_date: string;
  description: string | null;
}

function assertOk(error: { message: string } | null, action: string): void {
  if (error) throw new Error(`${action} 실패: ${error.message}`);
}

function mapProfile(row: ProfileRecord): Profile {
  return {
    id: row.id,
    name: row.name,
    employee_no: row.employee_no,
    phone: row.phone ?? undefined,
    role: row.role === 'admin' ? 'admin' : 'driver',
    route: (row.route as RouteName | null) ?? undefined,
    fixed_car: row.fixed_car ?? undefined,
    password_changed: Boolean(row.password_changed),
  };
}

function mapLeave(row: LeaveRecord): LeaveRequest {
  return {
    id: row.id,
    driver_id: row.driver_id,
    driver_name: row.driver_name,
    route: row.route,
    date: row.date.slice(0, 10),
    kind: row.kind as LeaveKind,
    reason: row.reason,
    status: row.status as LeaveStatus,
    admin_note: row.admin_note,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapMaint(row: MaintRecord): MaintenanceRequest {
  return {
    id: row.id,
    driver_id: row.driver_id,
    driver_name: row.driver_name,
    car: row.car,
    category: row.category,
    note: row.note,
    date: row.date.slice(0, 10),
    status: row.status as MaintStatus,
    replace_car: row.replace_car ?? '',
    admin_note: row.admin_note ?? '',
    unread_for_driver: Boolean(row.unread_for_driver),
    direct: Boolean(row.direct),
    photos: Array.isArray(row.photos) ? row.photos : [],
    updated_at: row.updated_at ?? row.created_at ?? '',
    created_at: row.created_at,
  };
}

function mapNotice(row: NoticeRecord): Notice {
  const day = row.published_on
    ? shortLabel(row.published_on.slice(0, 10))
    : row.created_at
      ? formatShortDateTime(row.created_at).split(' ')[0]
      : '';
  return {
    id: row.id,
    date: day,
    title: row.title,
    body: row.body ?? '',
    created_at: row.created_at,
  };
}

function mapPersonalNotice(row: PersonalNoticeRecord): PersonalNotice {
  return {
    id: row.id,
    driver_id: row.driver_id,
    driver_name: row.driver_name,
    category: normalizePersonalCategory(row.category),
    title: row.title,
    body: row.body ?? '',
    created_by: row.created_by ?? '관리자',
    created_at: row.created_at ?? '',
    read_at: row.read_at ?? null,
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 기사님이 연차·휴무 신청 또는 정비 요청을 저장한 직후 관리자 폰으로 Web Push 를 조용히 요청한다.
 * fire-and-forget — 호출·발송이 실패해도 신청 저장과 화면 흐름은 절대 막지 않는다.
 */
function notifyAdminRequestPush(
  kind: 'leave' | 'maintenance',
  requestId: string | undefined,
): void {
  if (!requestId) return;
  try {
    const sb = getSupabase();
    void sb.functions
      .invoke('admin-request-push', { body: { kind, requestId } })
      .then(({ error }) => {
        if (error) {
          console.warn(`[manibus] 관리자 푸시 알림 요청 실패(${kind}, 신청은 저장됨):`, error.message);
        }
      })
      .catch((pushErr) => {
        console.warn(`[manibus] 관리자 푸시 알림 호출 실패(${kind}, 신청은 저장됨):`, pushErr);
      });
  } catch (pushErr) {
    console.warn(`[manibus] 관리자 푸시 알림 호출 실패(${kind}, 신청은 저장됨):`, pushErr);
  }
}

/** personal_notices 테이블이 아직 없을 때(스키마 적용 전)만 빈 배열로 대체하기 위한 판별 */
function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /Could not find the table|does not exist/i.test(message)
  );
}

/**
 * 퇴사 처리된 기사 이름 (public.driver_roster_overrides.status = '퇴사').
 * 표가 아직 없거나 조회에 실패하면 빈 목록으로 두어 로그인을 막지 않는다.
 */
async function fetchResignedDriverNames(): Promise<Set<string>> {
  try {
    const sb = getSupabase();
    const { data, error } = await sb
      .from('driver_roster_overrides')
      .select('driver_name, status')
      .eq('status', '퇴사');
    if (error) {
      if (!isMissingTableError(error)) {
        console.warn('[manibus] 퇴사 명단을 확인하지 못했습니다:', error.message);
      }
      return new Set();
    }
    return new Set(
      ((data ?? []) as Array<{ driver_name?: string | null }>)
        .map((row) => String(row.driver_name ?? '').trim())
        .filter(Boolean),
    );
  } catch (error) {
    console.warn('[manibus] 퇴사 명단 확인 실패:', error);
    return new Set();
  }
}

function recordToDayRow(rec: DispatchRecord): DayRowInput {
  const shift: DayRowInput['shift'] =
    rec.shift === '오전' || rec.shift === '오후' || rec.shift === '휴무' || rec.shift === '대기'
      ? (rec.shift as DayRowInput['shift'])
      : '오전';
  const trips = parseTripStrings(rec.trips, rec.first_start);
  if (trips.length === 0 && rec.time_range) {
    const [start = '', end = ''] = String(rec.time_range).split('~');
    const parsed = parseTripStrings([`1회차 ${start}${end ? `~${end}` : ''}`]);
    trips.push(...parsed);
  }
  return {
    route: rec.route,
    shift,
    order: normalizeOrder(rec.order_no ?? '-'),
    driverName: rec.driver_name,
    car: rec.car ?? '-',
    trips,
    note: rec.note ?? '',
  };
}

function buildDispatchData(
  records: DispatchRecord[],
  profile: Profile,
  reserveRows: ReserveRecord[],
): DispatchData {
  const driverName = profile.role === 'driver' ? profile.name : undefined;
  // 시드 배차표(9500 공식 시간표 보강)를 기본으로 깔고, DB에 행이 있는 날짜만 DB 값으로 덮어쓴다.
  const seed = applyOfficial9500ToDispatch(
    JSON.parse(JSON.stringify(SEED_DISPATCH)) as DispatchData,
    driverName,
  );

  if (records.length === 0) {
    return {
      ...seed,
      myDates:
        profile.role === 'driver'
          ? profile.name === '송준석'
            ? seed.myDates
            : buildMyDatesForDriver(profile.name, seed.dates)
          : [],
      source: '시드 데이터 (Supabase dispatches 비어 있음)',
    };
  }

  const reserves: Record<string, string> = { ...seed.reserves };
  reserveRows.forEach((row) => {
    reserves[row.route] = row.car;
  });

  const overrides: Record<string, DayRowInput[]> = {};
  let latestUpdate = '';
  records.forEach((rec) => {
    const dateKey = rec.service_date.slice(0, 10);
    if (rec.updated_at && rec.updated_at > latestUpdate) latestUpdate = rec.updated_at;
    if (!overrides[dateKey]) overrides[dateKey] = [];
    overrides[dateKey].push(recordToDayRow(rec));
  });

  const merged = applyDayRowOverrides(seed, overrides, driverName);
  // DB dispatches 행으로 덮어쓴 평일 9500번에도 공식 평일 시간표(양재 도착·부평 도착) 보강을 유지한다.
  const synced = applyOfficial9500ToDispatch(merged, driverName);
  return {
    ...synced,
    updatedAt: latestUpdate ? formatShortDateTime(latestUpdate) : seed.updatedAt,
    source: 'Supabase dispatches',
    reserves,
  };
}

// 정비 증상 사진: 최대 3장, Data URL 문자열 총 길이 상한 (약 1.5MB 원본 이하)
const MAX_MAINT_PHOTOS = 3;
const MAX_MAINT_PHOTOS_CHARS = 2_000_000;

export function createSupabaseStore(): ManibusStore {
  const AMENDED_KEY = 'manibus.v1.amended_dispatches';
  const readAmended = (): AmendedDispatch[] => {
    try {
      const raw = localStorage.getItem(AMENDED_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AmendedDispatch[]) : [];
    } catch {
      return [];
    }
  };
  async function fetchProfileById(userId: string): Promise<Profile | null> {
    const sb = getSupabase();
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error || !data) return null;
    return mapProfile(data as ProfileRecord);
  }

  async function resolveLoginEmail(name: string): Promise<string | null> {
    const sb = getSupabase();
    const { data, error } = await sb.rpc('resolve_login_email', { p_name: name });
    if (error || !data) return null;
    return String(data);
  }

  return {
    mode: 'supabase',

    async signIn(identifier: string, password: string): Promise<Profile> {
      const sb = getSupabase();
      const key = identifier.trim();
      let email = key;
      if (!key.includes('@')) {
        const resolved = await resolveLoginEmail(key);
        if (!resolved) throw new Error('등록되지 않은 이름이에요. 예: 송준석, 관리자');
        email = resolved;
      }
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) throw new Error('이름 또는 비밀번호가 일치하지 않아요.');
      const profile = await fetchProfileById(data.user.id);
      if (!profile) {
        await sb.auth.signOut();
        throw new Error('직원 프로필을 찾을 수 없어요. 관리자에게 문의해 주세요.');
      }
      // 퇴사 처리된 계정은 로그인할 수 없다 (과거 배차·정비·연차 기록은 그대로 보존)
      const resigned = await fetchResignedDriverNames();
      if (resigned.has(profile.name)) {
        await sb.auth.signOut();
        throw new Error(RESIGNED_LOGIN_MESSAGE);
      }
      return profile;
    },

    async signOut(): Promise<void> {
      await getSupabase().auth.signOut();
    },

    async restoreSession(): Promise<Profile | null> {
      const sb = getSupabase();
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (!user) return null;
      const profile = await fetchProfileById(user.id);
      if (!profile) return null;
      // 퇴사 처리된 계정의 남은 세션은 로그아웃시킨다
      const resigned = await fetchResignedDriverNames();
      if (resigned.has(profile.name)) {
        await sb.auth.signOut();
        return null;
      }
      return profile;
    },

    async changePassword(
      profile: Profile,
      currentPassword: string,
      nextPassword: string,
    ): Promise<Profile> {
      const sb = getSupabase();
      const email = await resolveLoginEmail(profile.name);
      if (email) {
        const { error: verifyError } = await sb.auth.signInWithPassword({
          email,
          password: currentPassword,
        });
        if (verifyError) throw new Error('현재 비밀번호가 일치하지 않아요.');
      }
      const { error } = await sb.auth.updateUser({ password: nextPassword });
      assertOk(error, '비밀번호 변경');
      const { error: markError } = await sb.rpc('mark_password_changed');
      if (markError) console.warn('[manibus] password_changed 표시 실패:', markError.message);
      return { ...profile, password_changed: nextPassword !== INITIAL_PASSWORD };
    },

    async fetchSnapshot(profile: Profile): Promise<AppSnapshot> {
      const sb = getSupabase();
      const [
        dispatchRes,
        reserveRes,
        closedRes,
        leaveRes,
        maintRes,
        noticeRes,
        personalRes,
        deadlineRes,
        swapRes,
        rosterRes,
      ] = await Promise.all([
        sb.from('dispatches').select('*').order('service_date', { ascending: true }),
        sb.from('route_reserves').select('route, car'),
        sb.from('closed_dates').select('date, closed, max_leave'),
        sb.from('leave_requests').select('*').order('created_at', { ascending: false }),
        sb.from('maintenance_requests').select('*').order('created_at', { ascending: false }),
        sb.from('notices').select('*').order('created_at', { ascending: false }),
        sb.from('personal_notices').select('*').order('created_at', { ascending: false }),
        sb.from('deadlines').select('*').eq('active', true).order('due_date', { ascending: true }),
        sb.from('personal_order_swaps').select('*').eq('user_id', profile.id),
        sb.from('driver_roster_overrides').select('*'),
      ]);

      // personal_notices 는 이번에 추가된 테이블 — 스키마 적용 전에만 빈 목록으로 대체한다.
      let personalRows: PersonalNoticeRecord[] = [];
      if (personalRes.error && isMissingTableError(personalRes.error)) {
        console.warn('[manibus] personal_notices 테이블이 아직 없습니다 (schema.sql 실행 필요):', personalRes.error.message);
      } else if (personalRes.error) {
        throw new Error(`데이터를 불러오지 못했어요: ${personalRes.error.message}`);
      } else {
        personalRows = (personalRes.data ?? []) as PersonalNoticeRecord[];
      }

      // personal_order_swaps 도 이번에 추가된 테이블 — 스키마 적용 전에만 빈 목록으로 대체한다.
      let personalOrderSwaps: PersonalOrderSwap[] = [];
      if (swapRes.error && isMissingTableError(swapRes.error)) {
        console.warn('[manibus] personal_order_swaps 테이블이 아직 없습니다 (schema.sql 실행 필요):', swapRes.error.message);
      } else if (swapRes.error) {
        console.warn('[manibus] personal_order_swaps 를 불러오지 못했습니다:', swapRes.error.message);
      } else {
        personalOrderSwaps = ((swapRes.data ?? []) as PersonalOrderSwapDbRow[])
          .map((row) => personalOrderSwapFromRow(row, profile.name))
          .filter((swap): swap is PersonalOrderSwap => Boolean(swap));
      }

      // driver_roster_overrides 도 새 테이블 — 스키마 적용 전에만 빈 맵(기본 편성)으로 대체한다.
      let rosterOverrides: RosterOverrideMap = {};
      if (rosterRes.error && isMissingTableError(rosterRes.error)) {
        console.warn('[manibus] driver_roster_overrides 테이블이 아직 없습니다 (schema.sql 실행 필요):', rosterRes.error.message);
      } else if (rosterRes.error) {
        console.warn('[manibus] driver_roster_overrides 를 불러오지 못했습니다:', rosterRes.error.message);
      } else {
        rosterOverrides = rosterOverridesFromRows(rosterRes.data as RosterOverrideDbRow[]);
      }

      const firstError = [
        dispatchRes.error,
        reserveRes.error,
        closedRes.error,
        leaveRes.error,
        maintRes.error,
        noticeRes.error,
        deadlineRes.error,
      ].find(Boolean);
      if (firstError) {
        throw new Error(`데이터를 불러오지 못했어요: ${firstError.message}`);
      }

      const closedDates: Record<string, boolean> = {};
      const leaveLimits: Record<string, number> = {};
      ((closedRes.data ?? []) as ClosedDateRecord[]).forEach((row) => {
        const key = row.date.slice(0, 10);
        if (row.closed !== false) closedDates[key] = true;
        if (typeof row.max_leave === 'number' && !Number.isNaN(row.max_leave)) {
          leaveLimits[key] = row.max_leave;
        }
      });

      const leaves = ((leaveRes.data ?? []) as LeaveRecord[]).map(mapLeave);
      const maintenance = ((maintRes.data ?? []) as MaintRecord[]).map(mapMaint);
      const notices = ((noticeRes.data ?? []) as NoticeRecord[]).map(mapNotice);
      const personalNotices = visiblePersonalNotices(
        personalRows.map(mapPersonalNotice),
        profile,
      );
      const deadlines = ((deadlineRes.data ?? []) as DeadlineRecord[]).map((row) => ({
        id: row.id,
        title: row.title,
        due: row.due_date.slice(0, 10),
        desc: row.description ?? '',
      }));

      return {
        dispatch: buildDispatchData(
          (dispatchRes.data ?? []) as DispatchRecord[],
          profile,
          (reserveRes.data ?? []) as ReserveRecord[],
        ),
        closedDates,
        leaveLimits,
        leaves,
        maintenance,
        notices,
        personalNotices,
        deadlines,
        amendedDispatches: readAmended(),
        personalOrderSwaps,
        rosterOverrides,
      };
    },

    async setClosedDate(date: string, closed: boolean, closedBy: string): Promise<void> {
      const sb = getSupabase();
      const { data: existing, error: readError } = await sb
        .from('closed_dates')
        .select('max_leave')
        .eq('date', date)
        .maybeSingle();
      assertOk(readError, '휴무 날짜 확인');
      const maxLeave = (existing as { max_leave?: number | null } | null)?.max_leave ?? null;
      if (!closed && maxLeave === null) {
        const { error } = await sb.from('closed_dates').delete().eq('date', date);
        assertOk(error, '휴무 날짜 열기');
        return;
      }
      const { error } = await sb
        .from('closed_dates')
        .upsert({ date, closed, closed_by: closedBy }, { onConflict: 'date' });
      assertOk(error, closed ? '휴무 날짜 마감' : '휴무 날짜 열기');
    },

    async setLeaveLimit(date: string, maxLeave: number | null, closedBy: string): Promise<void> {
      const sb = getSupabase();
      const value =
        maxLeave === null || Number.isNaN(maxLeave)
          ? null
          : Math.max(0, Math.floor(Number(maxLeave)));
      const { data: existing, error: readError } = await sb
        .from('closed_dates')
        .select('closed')
        .eq('date', date)
        .maybeSingle();
      assertOk(readError, '날짜 설정 확인');
      const isClosed = existing ? (existing as { closed?: boolean | null }).closed !== false : false;
      if (value === null && !isClosed) {
        const { error } = await sb.from('closed_dates').delete().eq('date', date);
        assertOk(error, '인원 제한 해제');
        return;
      }
      const { error } = await sb
        .from('closed_dates')
        .upsert(
          { date, closed: isClosed, max_leave: value, closed_by: closedBy },
          { onConflict: 'date' },
        );
      assertOk(error, '허용 인원 저장');
    },

    async createLeaveRequest(input: CreateLeaveInput): Promise<void> {
      const sb = getSupabase();
      // 제출 직전 날짜 마감·날짜별 허용 인원(없으면 제한 없음)·중복 신청 확인
      const { data: dayRule, error: ruleError } = await sb
        .from('closed_dates')
        .select('closed, max_leave')
        .eq('date', input.date)
        .maybeSingle();
      assertOk(ruleError, '날짜 설정 확인');
      const rule = dayRule as { closed?: boolean | null; max_leave?: number | null } | null;
      if (rule && rule.closed !== false) {
        throw new Error(`${input.date}는 관리자가 마감한 날짜예요.`);
      }
      const limit = typeof rule?.max_leave === 'number' ? rule.max_leave : null;
      const { count, error: countError } = await sb
        .from('leave_requests')
        .select('id', { count: 'exact', head: true })
        .eq('date', input.date)
        .neq('status', '반려');
      assertOk(countError, '연차·휴무 인원 확인');
      if (limit !== null && (count ?? 0) >= limit) {
        throw new Error(
          limit === 0
            ? `${input.date}는 신청을 받지 않는 날짜예요.`
            : `${input.date}는 ${limit}명 정원이 마감되었어요. (반려로 자리가 나면 다시 열립니다)`,
        );
      }
      const { data: mine } = await sb
        .from('leave_requests')
        .select('id')
        .eq('date', input.date)
        .neq('status', '반려')
        .or(`driver_id.eq.${input.driver_id},driver_name.eq.${input.driver_name}`)
        .limit(1);
      if (mine && mine.length > 0) {
        throw new Error(`${input.date}에는 이미 신청한 내역이 있어요.`);
      }
      const { data: createdLeave, error } = await sb
        .from('leave_requests')
        .insert({
          driver_id: input.driver_id,
          driver_name: input.driver_name,
          route: input.route,
          date: input.date,
          kind: input.kind,
          reason: input.reason,
          status: '대기',
        })
        .select('id')
        .single();
      assertOk(error, '연차·휴무 신청');
      // 신청 저장 성공 직후 관리자 폰으로 푸시 알림 (실패해도 신청은 그대로 저장됨)
      notifyAdminRequestPush('leave', (createdLeave as { id?: string } | null)?.id);
    },

    async updateLeaveStatus(id: string, status: LeaveStatus, adminNote?: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb
        .from('leave_requests')
        .update({
          status,
          admin_note: adminNote ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      assertOk(error, '신청 처리');
    },

    async cancelLeaveRequest(id: string, requester: { id: string; name: string }): Promise<void> {
      const sb = getSupabase();
      const { data, error } = await sb.from('leave_requests').select('*').eq('id', id).maybeSingle();
      assertOk(error, '신청 취소 확인');
      if (!data) throw new Error('신청 내역을 찾을 수 없어요.');
      const row = data as LeaveRecord;
      if (row.driver_id !== requester.id && row.driver_name !== requester.name) {
        throw new Error('본인 신청만 취소할 수 있어요.');
      }
      if (row.status !== '대기' && row.status !== '승인') {
        throw new Error('대기·승인 상태의 신청만 취소할 수 있어요.');
      }
      const remaining = daysUntilKey(row.date.slice(0, 10));
      if (remaining < LEAVE_CANCEL_MIN_DAYS) {
        throw new Error(
          `취소 불가 (5일 전 마감) · ${row.date.slice(0, 10)}까지 ${Math.max(0, remaining)}일 남았어요.`,
        );
      }
      // 삭제된 행을 돌려받아 0건(RLS 차단 등)이면 성공으로 넘기지 않는다
      const { data: deleted, error: deleteError } = await sb
        .from('leave_requests')
        .delete()
        .eq('id', id)
        .select('id');
      assertOk(deleteError, '신청 취소');
      if (!deleted || deleted.length === 0) {
        throw new Error('신청 취소가 반영되지 않았어요. 잠시 후 다시 시도해 주세요.');
      }
    },

    async createMaintenanceRequest(input: CreateMaintenanceInput): Promise<void> {
      const sb = getSupabase();
      // 관리자 직접 대차 등록 화면은 데모 프로필(u-driver-… 등 UUID가 아닌 id)로 기사 목록을 만든다.
      // Supabase 모드에서는 이름으로 실제 profiles.id(UUID)를 찾아 넣어야 FK·RLS를 통과한다.
      let driverId = input.driver_id;
      if (!UUID_PATTERN.test(driverId)) {
        const { data: profile, error: lookupError } = await sb
          .from('profiles')
          .select('id')
          .eq('name', input.driver_name)
          .limit(1)
          .maybeSingle();
        assertOk(lookupError, '기사 프로필 확인');
        if (!profile) {
          throw new Error(`${input.driver_name}님의 직원 프로필을 찾을 수 없어요.`);
        }
        driverId = (profile as { id: string }).id;
      }
      // 증상 사진: 압축된 Data URL 문자열 배열만 저장 (최대 3장 · 과도한 페이로드 방지 가드)
      const maintPhotos = (Array.isArray(input.photos) ? input.photos : [])
        .filter((src): src is string => typeof src === 'string' && src.startsWith('data:image/'))
        .slice(0, MAX_MAINT_PHOTOS);
      if (maintPhotos.reduce((sum, src) => sum + src.length, 0) > MAX_MAINT_PHOTOS_CHARS) {
        throw new Error('첨부 사진 용량이 너무 커요. 사진 수를 줄여 다시 시도해 주세요.');
      }
      const { data: createdMaint, error } = await sb
        .from('maintenance_requests')
        .insert({
          driver_id: driverId,
          driver_name: input.driver_name,
          car: input.car,
          category: input.category,
          note: input.note,
          date: input.date,
          status: input.status ?? '접수',
          replace_car: input.replace_car ?? '',
          admin_note: input.admin_note ?? '',
          unread_for_driver: input.unread_for_driver ?? false,
          direct: input.direct ?? false,
          photos: maintPhotos,
        })
        .select('id')
        .single();
      assertOk(error, '정비 요청 접수');
      // 기사 본인 제출만 관리자에게 푸시 알림 (관리자 직접 대차 등록 direct=true 는 제외)
      if (input.direct !== true) {
        notifyAdminRequestPush('maintenance', (createdMaint as { id?: string } | null)?.id);
      }
    },

    async updateMaintenance(id: string, patch: MaintenancePatch): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb
        .from('maintenance_requests')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
      assertOk(error, '정비 요청 처리');
    },

    async markMaintenanceRead(id: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.rpc('mark_maintenance_read', { p_id: id });
      assertOk(error, '정비 완료 알림 확인');
    },

    async createNotice(input: CreateNoticeInput): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.from('notices').insert({
        title: input.title,
        body: input.body,
      });
      assertOk(error, '공지 등록');
    },

    async updateNotice(id: string, input: CreateNoticeInput): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb
        .from('notices')
        .update({ title: input.title, body: input.body })
        .eq('id', id);
      assertOk(error, '공지 수정');
    },

    async deleteNotice(id: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.from('notices').delete().eq('id', id);
      assertOk(error, '공지 삭제');
    },

    async createPersonalNotice(input: CreatePersonalNoticeInput): Promise<void> {
      const sb = getSupabase();
      // 데모 프로필 id(u-driver-…)처럼 UUID 가 아니면 이름으로 실제 profiles.id 를 찾아 넣는다.
      let driverId = input.driver_id;
      if (!UUID_PATTERN.test(driverId)) {
        const { data: profile, error: lookupError } = await sb
          .from('profiles')
          .select('id')
          .eq('name', input.driver_name)
          .limit(1)
          .maybeSingle();
        assertOk(lookupError, '기사 프로필 확인');
        if (!profile) {
          throw new Error(`${input.driver_name}님의 직원 프로필을 찾을 수 없어요.`);
        }
        driverId = (profile as { id: string }).id;
      }
      const { data, error } = await sb
        .from('personal_notices')
        .insert({
          driver_id: driverId,
          driver_name: input.driver_name,
          category: normalizePersonalCategory(input.category),
          title: input.title.trim(),
          body: input.body.trim(),
          created_by: input.created_by?.trim() || '관리자',
        })
        .select('id')
        .single();
      assertOk(error, '개별 공지 발송');
      const noticeId = (data as { id?: string } | null)?.id;
      if (noticeId) {
        // 해당 기사님 휴대폰으로 Web Push 즉시 발송 (실패해도 공지 등록은 유지)
        try {
          const { error: pushError } = await sb.functions.invoke('personal-notice-push', {
            body: { notice_id: noticeId },
          });
          if (pushError) {
            console.warn('[manibus] 개별 공지 푸시 발송 실패(공지는 등록됨):', pushError.message);
          }
        } catch (pushErr) {
          console.warn('[manibus] 개별 공지 푸시 호출 실패(공지는 등록됨):', pushErr);
        }
      }
    },

    async deletePersonalNotice(id: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.from('personal_notices').delete().eq('id', id);
      assertOk(error, '개별 공지 삭제');
    },

    async markPersonalNoticeRead(id: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.rpc('mark_personal_notice_read', { p_id: id });
      assertOk(error, '개별 공지 확인');
    },

    async listDriverProfiles(): Promise<Profile[]> {
      const sb = getSupabase();
      const { data, error } = await sb
        .from('profiles')
        .select('id, name, employee_no, phone, role, route, fixed_car, password_changed')
        .eq('role', 'driver')
        .order('name', { ascending: true });
      if (error) {
        console.warn('[manibus] 기사 목록 조회 실패:', error.message);
        return [];
      }
      return ((data ?? []) as ProfileRecord[])
        .map(mapProfile)
        .sort((a, b) => (a.route ?? '').localeCompare(b.route ?? '') || a.name.localeCompare(b.name, 'ko'));
    },

    async addAmendedDispatch(input: {
      date: string;
      memo: string;
      images: string[];
      created_by?: string;
    }): Promise<void> {
      const item: AmendedDispatch = {
        id: `ad_${Date.now()}`,
        date: input.date,
        memo: input.memo,
        images: input.images,
        created_at: new Date().toISOString(),
        created_by: input.created_by,
      };
      try {
        localStorage.setItem(AMENDED_KEY, JSON.stringify([item, ...readAmended()]));
      } catch {
        throw new Error(
          '저장 공간이 부족해요. 이미지를 더 작게 올리거나 기존 수정 배차표를 삭제해 주세요.',
        );
      }
    },

    async deleteAmendedDispatch(id: string): Promise<void> {
      try {
        localStorage.setItem(
          AMENDED_KEY,
          JSON.stringify(readAmended().filter((item) => item.id !== id)),
        );
      } catch {
        // 저장이 막힌 환경에서는 조용히 무시
      }
    },

    async parseDispatchImage(input: ParseDispatchImageInput): Promise<ParseDispatchImageResult> {
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('parse-dispatch-image', {
        body: {
          date: input.date,
          images: input.images,
          routeHint: input.routeHint,
        },
      });
      if (error) {
        let message = error.message || '사진 분석에 실패했어요.';
        try {
          const context = (error as { context?: Response }).context;
          if (context && typeof context.json === 'function') {
            const body = (await context.json()) as { error?: string };
            if (body?.error) message = body.error;
          }
        } catch {
          // 응답 본문을 읽지 못하면 기본 메시지를 그대로 보여 준다.
        }
        throw new Error(message);
      }
      const result = (data ?? {}) as { ok?: boolean; error?: string; rows?: unknown; model?: string; warnings?: unknown };
      if (result.error) throw new Error(result.error);
      const { rows } = sanitizeDayRows(result.rows);
      // 안전 가드: 판독 결과가 비면 기존 배차표를 건드리지 않고 오류로 끝낸다.
      if (rows.length === 0) {
        throw new Error('사진에서 배차 정보를 찾지 못했어요. 기존 배차표는 그대로 유지됩니다.');
      }
      const warnings = Array.isArray(result.warnings)
        ? result.warnings.filter((item): item is string => typeof item === 'string')
        : [];
      return { rows, model: result.model, warnings };
    },

    async replaceDispatchDay(date: string, rows: DayRowInput[]): Promise<void> {
      const sb = getSupabase();
      const { rows: clean } = sanitizeDayRows(rows);
      if (clean.length === 0) {
        throw new Error('반영할 배차 행이 없어요. 기존 배차표는 그대로 유지됩니다.');
      }
      const { data: profiles, error: profileError } = await sb
        .from('profiles')
        .select('id, name')
        .eq('role', 'driver');
      assertOk(profileError, '기사 명단 확인');
      const idByName = new Map<string, string>();
      ((profiles ?? []) as Array<{ id: string; name: string }>).forEach((row) => {
        if (!idByName.has(row.name)) idByName.set(row.name, row.id);
      });
      const records = clean.map((row) => ({
        service_date: date,
        route: row.route,
        order_no: row.order,
        driver_id: idByName.get(row.driverName) ?? null,
        driver_name: row.driverName,
        car: row.car === '-' ? '-' : row.car,
        shift: row.shift,
        time_range: tripRangeLabel(row.trips),
        first_start: row.trips.find((trip) => Boolean(trip.start))?.start || null,
        trips: tripStrings(row.trips),
        note: row.note ?? '',
      }));
      const { error: deleteError } = await sb.from('dispatches').delete().eq('service_date', date);
      assertOk(deleteError, '기존 배차표 정리');
      for (let index = 0; index < records.length; index += 100) {
        const chunk = records.slice(index, index + 100);
        const { error: insertError } = await sb.from('dispatches').insert(chunk);
        if (insertError) {
          throw new Error(`배차표 반영에 실패했어요: ${insertError.message}`);
        }
      }
    },

    async savePushSubscription(userId: string, sub: PushSubscriptionPayload): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb.from('push_subscriptions').upsert(
        {
          user_id: userId,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          alarm_enabled: sub.alarm_enabled,
          lead_minutes: sub.lead_minutes,
          lead_minutes_list: sub.lead_minutes_list ?? [sub.lead_minutes],
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      );
      assertOk(error, '알람 구독 저장');
    },

    /**
     * 본인 전용 순번 임시 변경을 public.personal_order_swaps 에 upsert.
     * 원본 public.dispatches 는 건드리지 않는다 (dispatch-alarm 이 앱 꺼졌을 때도 이 행을 읽음).
     */
    async savePersonalOrderSwap(
      userId: string,
      swap: PersonalOrderSwap,
      ownCar: string,
    ): Promise<void> {
      const sb = getSupabase();
      const row = buildPersonalOrderSwapRow(swap, ownCar, userId);
      const { error } = await sb
        .from('personal_order_swaps')
        .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id,service_date' });
      assertOk(error, '순번 변경 저장');
    },

    /** 되돌리기 — 본인 행을 public.personal_order_swaps 에서 삭제 */
    async deletePersonalOrderSwap(userId: string, date: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb
        .from('personal_order_swaps')
        .delete()
        .eq('user_id', userId)
        .eq('service_date', date);
      assertOk(error, '순번 변경 되돌리기');
    },

    /**
     * 기사별 편성(상태·노선·고정 차량·휴무조·첫 근무) 저장 — public.driver_roster_overrides upsert.
     * 원본 public.dispatches · 정비 · 연차 기록은 절대 건드리지 않는다.
     * 저장되면 재배포 없이 전 기사 예상 근무 캘린더에 바로 반영된다.
     */
    async saveRosterOverrides(
      inputs: RosterOverrideInput[],
      updatedBy: string,
      refDate: string,
    ): Promise<void> {
      const sb = getSupabase();
      const rows = (Array.isArray(inputs) ? inputs : [])
        .filter((item) => item && String(item.driverName ?? '').trim() !== '')
        .map((item) => buildRosterOverrideRow(item, updatedBy, refDate));
      if (rows.length === 0) return;
      const { error } = await sb
        .from('driver_roster_overrides')
        .upsert(rows, { onConflict: 'driver_name' });
      assertOk(error, '기사 편성 저장');
    },

    /** 오버라이드 행 삭제 — 기본 편성으로 되돌리기 */
    async deleteRosterOverride(driverName: string): Promise<void> {
      const sb = getSupabase();
      const { error } = await sb
        .from('driver_roster_overrides')
        .delete()
        .eq('driver_name', driverName);
      assertOk(error, '기사 편성 되돌리기');
    },

    subscribe(profile: Profile, onChange: () => void): () => void {
      const sb = getSupabase();
      const tables = [
        'leave_requests',
        'maintenance_requests',
        'closed_dates',
        'notices',
        'personal_notices',
        'dispatches',
        'route_reserves',
        'deadlines',
      ];
      let channel = sb.channel(`manibus-realtime-${profile.id}-${Date.now()}`);
      tables.forEach((table) => {
        channel = channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          () => onChange(),
        );
      });
      channel.subscribe();
      // 편성 오버라이드 표는 아직 없을 수 있어(스키마 적용 전) 별도 채널로 구독한다.
      let rosterChannel = sb.channel(`manibus-roster-${profile.id}-${Date.now()}`);
      rosterChannel = rosterChannel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'driver_roster_overrides' },
        () => onChange(),
      );
      rosterChannel.subscribe();
      const onStorage = (event: StorageEvent) => {
        if (event.key === AMENDED_KEY) onChange();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('storage', onStorage);
        void sb.removeChannel(channel);
        void sb.removeChannel(rosterChannel);
      };
    },
  };
}
