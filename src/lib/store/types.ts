import type {
  AmendedDispatch,
  DayRowInput,
  Deadline,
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
} from '../../types';
import type { PersonalOrderSwap } from '../personalOrderSwap';
import type { RosterOverrideInput, RosterOverrideMap } from '../rosterOverrides';

export type StoreMode = 'local' | 'supabase';

/** 화면이 한 번에 받아 쓰는 스냅샷 */
export interface AppSnapshot {
  dispatch: DispatchData;
  closedDates: Record<string, boolean>;
  /** 날짜별 관리자 설정 허용 인원 (없는 날짜는 제한 없음 · 0이면 마감과 동일) */
  leaveLimits: Record<string, number>;
  leaves: LeaveRequest[];
  maintenance: MaintenanceRequest[];
  notices: Notice[];
  /** 개별 기사 공지 — 관리자는 전체, 기사는 본인 것만 (RLS + 클라이언트 필터) */
  personalNotices: PersonalNotice[];
  deadlines: Deadline[];
  /** 관리자가 올린 수정 배차표 이미지 (localStorage 보관) */
  amendedDispatches: AmendedDispatch[];
  /**
   * 본인 전용 순번 임시 변경 (public.personal_order_swaps · 로그인/새로고침 시 병합).
   * Supabase 모드에서만 채워진다. 없으면(로컬 데모) 병합하지 않는다.
   */
  personalOrderSwaps?: PersonalOrderSwap[];
  /**
   * 기사별 편성 오버라이드 (public.driver_roster_overrides · 없으면 빈 객체).
   * 비어 있으면 dispatchForecast.ts 기본 편성(4개 노선 102명)을 그대로 쓴다.
   */
  rosterOverrides?: RosterOverrideMap;
}

export interface CreateLeaveInput {
  driver_id: string;
  driver_name: string;
  route: string;
  date: string;
  kind: LeaveKind;
  reason: string;
}

export interface CreateMaintenanceInput {
  driver_id: string;
  driver_name: string;
  car: string;
  category: string;
  note: string;
  date: string;
  /** 증상 사진 (압축된 Data URL, 선택) */
  photos?: string[];
  /** 관리자가 직접 등록하는 대차인지 (기본 false = 기사 정비 요청) */
  direct?: boolean;
  /** 생성하면서 바로 반영할 값 (관리자 직접 대차 등록용 · 생략 시 '접수'·빈 대차) */
  status?: MaintStatus;
  replace_car?: string;
  admin_note?: string;
  unread_for_driver?: boolean;
}

export interface MaintenancePatch {
  status?: MaintStatus;
  replace_car?: string;
  admin_note?: string;
  unread_for_driver?: boolean;
}

export interface CreateNoticeInput {
  title: string;
  body: string;
}

export interface CreatePersonalNoticeInput {
  driver_id: string;
  driver_name: string;
  /** 구분 (예: '블랙박스 제출' · '사무실 방문' · '서류 제출' · '기타' → '개별 공지') */
  category: string;
  title: string;
  body: string;
  /** 보낸 사람 표시 (기본 '관리자') */
  created_by?: string;
}

/**
 * 로컬(데모) 저장소와 Supabase 저장소가 공유하는 인터페이스.
 * - `local`: localStorage 기반 즉시 실행 (환경변수 없이 데모)
 * - `supabase`: Supabase Auth + Postgres + Realtime
 */
export interface ManibusStore {
  readonly mode: StoreMode;

  // 인증
  signIn(identifier: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  restoreSession(): Promise<Profile | null>;
  changePassword(profile: Profile, currentPassword: string, nextPassword: string): Promise<Profile>;

  // 데이터
  fetchSnapshot(profile: Profile): Promise<AppSnapshot>;

  // 날짜 마감 · 날짜별 허용 인원 (관리자)
  setClosedDate(date: string, closed: boolean, closedBy: string): Promise<void>;
  /** null 이면 제한 없음(무제한)으로 해제 */
  setLeaveLimit(date: string, maxLeave: number | null, closedBy: string): Promise<void>;

  // 연차·휴무
  createLeaveRequest(input: CreateLeaveInput): Promise<void>;
  updateLeaveStatus(id: string, status: LeaveStatus, adminNote?: string): Promise<void>;
  /** 본인 신청 취소 (대기·승인 상태, 신청일 - 오늘 >= 5일만 허용) */
  cancelLeaveRequest(id: string, requester: { id: string; name: string }): Promise<void>;

  // 정비·대차
  createMaintenanceRequest(input: CreateMaintenanceInput): Promise<void>;
  updateMaintenance(id: string, patch: MaintenancePatch): Promise<void>;
  markMaintenanceRead(id: string): Promise<void>;

  // 공지
  createNotice(input: CreateNoticeInput): Promise<void>;
  updateNotice(id: string, input: CreateNoticeInput): Promise<void>;
  deleteNotice(id: string): Promise<void>;

  // 개별 기사 공지 (1:1 공지 + 읽음 확인)
  createPersonalNotice(input: CreatePersonalNoticeInput): Promise<void>;
  deletePersonalNotice(id: string): Promise<void>;
  /** 기사 본인이 '확인했어요' → read_at 기록 (RLS 대신 RPC mark_personal_notice_read) */
  markPersonalNoticeRead(id: string): Promise<void>;
  /** 관리자 개별 공지 발송용 기사 목록 (Supabase 모드는 실제 profiles UUID) */
  listDriverProfiles(): Promise<Profile[]>;

  // 수정 배차표 이미지 (관리자 업로드 · localStorage 보관)
  addAmendedDispatch(input: { date: string; memo: string; images: string[]; created_by?: string }): Promise<void>;
  deleteAmendedDispatch(id: string): Promise<void>;

  // 수정 배차표 사진 자동 판독 → 전 기사 배차표(DB dispatches) 반영
  /** 관리자가 올린 배차표 사진 1~2장을 AI로 판독해 배차 행으로 돌려준다. (빈 결과면 오류) */
  parseDispatchImage(input: ParseDispatchImageInput): Promise<ParseDispatchImageResult>;
  /** 그 날짜의 dispatches 행을 새 행으로 교체한다. (기사 화면 실시간 반영) */
  replaceDispatchDay(date: string, rows: DayRowInput[]): Promise<void>;

  // 웹 푸시 구독
  savePushSubscription(userId: string, sub: PushSubscriptionPayload): Promise<void>;

  // 기사 본인 전용 순번 임시 변경 (public.personal_order_swaps — 원본 dispatches 는 건드리지 않음)
  /** localStorage 저장에 더해 본인 행을 DB에 upsert (백그라운드 푸시도 바뀐 순번 기준으로) */
  savePersonalOrderSwap(userId: string, swap: PersonalOrderSwap, ownCar: string): Promise<void>;
  /** 되돌리기 — 본인 행을 DB에서 삭제 */
  deletePersonalOrderSwap(userId: string, date: string): Promise<void>;

  // 기사별 편성 (관리자 직접 수정 · public.driver_roster_overrides)
  /** 기사별 상태·노선·고정 차량·휴무조·첫 근무를 한 번에 저장(있으면 덮어쓰기) */
  saveRosterOverrides(inputs: RosterOverrideInput[], updatedBy: string, refDate: string): Promise<void>;
  /** 오버라이드 행 삭제 — 기본 편성(dispatchForecast.ts)으로 되돌리기 */
  deleteRosterOverride(driverName: string): Promise<void>;

  // 실시간 변경 알림(다른 탭/세션 변경 시 콜백)
  subscribe(profile: Profile, onChange: () => void): () => void;
}
