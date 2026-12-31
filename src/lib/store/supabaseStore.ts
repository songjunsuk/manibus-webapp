import { SEED_DISPATCH } from '../../data/seedDispatch';
import { applyOfficial9500ToDispatch } from '../../data/official9500';
import { buildMyDatesForDriver, INITIAL_PASSWORD } from '../../data/seedStore';
import { MAX_LEAVE_PER_DAY } from '../../types';
import {
  dateKeyToDow,
  daysUntilKey,
  formatShortDateTime,
  LEAVE_CANCEL_MIN_DAYS,
  shortLabel,
} from '../date';
import { getSupabase } from '../supabase';
import type {
  AmendedDispatch,
  DispatchData,
  DispatchRow,
  LeaveKind,
  LeaveRequest,
  LeaveStatus,
  MaintenanceRequest,
  MaintStatus,
  MyDay,
  Notice,
  PersonalNotice,
  Profile,
  PushSubscriptionPayload,
  RouteName,
} from '../../types';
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

function buildDispatchData(
  records: DispatchRecord[],
  profile: Profile,
  reserveRows: ReserveRecord[],
): DispatchData {
  // DB가 비어 있는 새 Supabase 프로젝트에서는 데모 시드 배차표를 보여 준다.
  if (records.length === 0) {
    const seed = applyOfficial9500ToDispatch(
      JSON.parse(JSON.stringify(SEED_DISPATCH)) as DispatchData,
      profile.role === 'driver' ? profile.name : undefined,
    );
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

  const reserves: Record<string, string> = { ...SEED_DISPATCH.reserves };
  reserveRows.forEach((row) => {
    reserves[row.route] = row.car;
  });

  const byDate: Record<string, DispatchRow[]> = {};
  const myDatesMap = new Map<string, MyDay>();
  let latestUpdate = '';

  records.forEach((rec) => {
    const dateKey = rec.service_date.slice(0, 10);
    if (rec.updated_at && rec.updated_at > latestUpdate) latestUpdate = rec.updated_at;

    if (rec.shift === '오전' || rec.shift === '오후') {
      const row: DispatchRow = {
        route: rec.route,
        order: rec.order_no ?? '-',
        driver: rec.driver_name,
        car: rec.car ?? '-',
        shift: rec.shift,
        time: rec.time_range ?? '',
      };
      if (!byDate[dateKey]) byDate[dateKey] = [];
      byDate[dateKey].push(row);
    }

    const isMine =
      (rec.driver_id !== null && rec.driver_id === profile.id) ||
      rec.driver_name === profile.name;
    if (profile.role === 'driver' && isMine) {
      myDatesMap.set(dateKey, {
        key: dateKey,
        label: shortLabel(dateKey),
        dow: dateKeyToDow(dateKey),
        type: rec.shift,
        route: rec.route,
        order: rec.order_no ?? '-',
        car: rec.car ?? '-',
        firstStart: rec.first_start ? rec.first_start.slice(0, 5) : undefined,
        trips: Array.isArray(rec.trips) ? rec.trips : [],
        note: rec.note ?? '',
      });
    }
  });

  const myDates = Array.from(myDatesMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  return {
    updatedAt: latestUpdate ? formatShortDateTime(latestUpdate) : SEED_DISPATCH.updatedAt,
    source: 'Supabase dispatches',
    reserves,
    myDates,
    byDate,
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
      return fetchProfileById(user.id);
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
      const [dispatchRes, reserveRes, closedRes, leaveRes, maintRes, noticeRes, personalRes, deadlineRes] =
        await Promise.all([
          sb.from('dispatches').select('*').order('service_date', { ascending: true }),
          sb.from('route_reserves').select('route, car'),
          sb.from('closed_dates').select('date'),
          sb.from('leave_requests').select('*').order('created_at', { ascending: false }),
          sb.from('maintenance_requests').select('*').order('created_at', { ascending: false }),
          sb.from('notices').select('*').order('created_at', { ascending: false }),
          sb.from('personal_notices').select('*').order('created_at', { ascending: false }),
          sb.from('deadlines').select('*').eq('active', true).order('due_date', { ascending: true }),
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
      ((closedRes.data ?? []) as ClosedDateRecord[]).forEach((row) => {
        closedDates[row.date.slice(0, 10)] = true;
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
        leaves,
        maintenance,
        notices,
        personalNotices,
        deadlines,
        amendedDispatches: readAmended(),
      };
    },

    async setClosedDate(date: string, closed: boolean, closedBy: string): Promise<void> {
      const sb = getSupabase();
      if (closed) {
        const { error } = await sb
          .from('closed_dates')
          .upsert({ date, closed_by: closedBy }, { onConflict: 'date' });
        assertOk(error, '휴무 날짜 마감');
      } else {
        const { error } = await sb.from('closed_dates').delete().eq('date', date);
        assertOk(error, '휴무 날짜 열기');
      }
    },

    async createLeaveRequest(input: CreateLeaveInput): Promise<void> {
      const sb = getSupabase();
      // 제출 직전 10명 정원·중복 신청 확인
      const { count, error: countError } = await sb
        .from('leave_requests')
        .select('id', { count: 'exact', head: true })
        .eq('date', input.date)
        .neq('status', '반려');
      assertOk(countError, '연차·휴무 인원 확인');
      if ((count ?? 0) >= MAX_LEAVE_PER_DAY) {
        throw new Error(`${input.date}는 ${MAX_LEAVE_PER_DAY}명 정원이 마감되었어요. (반려로 자리가 나면 다시 열립니다)`);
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
      const { error } = await sb.from('leave_requests').insert({
        driver_id: input.driver_id,
        driver_name: input.driver_name,
        route: input.route,
        date: input.date,
        kind: input.kind,
        reason: input.reason,
        status: '대기',
      });
      assertOk(error, '연차·휴무 신청');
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
      const { error: deleteError } = await sb.from('leave_requests').delete().eq('id', id);
      assertOk(deleteError, '신청 취소');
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
      const { error } = await sb.from('maintenance_requests').insert({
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
      });
      assertOk(error, '정비 요청 접수');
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
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      );
      assertOk(error, '알람 구독 저장');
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
      const onStorage = (event: StorageEvent) => {
        if (event.key === AMENDED_KEY) onChange();
      };
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('storage', onStorage);
        void sb.removeChannel(channel);
      };
    },
  };
}
