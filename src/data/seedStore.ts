import type {
  Deadline,
  LeaveRequest,
  MaintenanceRequest,
  Notice,
  Profile,
} from '../types';

/**
 * 로컬(데모) 모드에서 처음 열었을 때 채워지는 기본 데이터.
 * - 로그인: 아이디는 각자 이름, 초기 비밀번호는 모두 0000
 *   · 송준석 / 0000  (9500번 기사님, 고정차 4559호)
 *   · 이*동 / 0000   (9500번 데모 샘플 기사님 · 배차 명단 마스킹 그대로)
 *   · 관리자 / 0000  (배차·정비 관리자 · '배차관리자'로도 로그인 가능)
 * - 다른 기사님 성함은 `*` 마스킹 정책을 유지합니다.
 * - 정비 담당자 개인 전화번호 등 민감 정보는 넣지 않습니다.
 * - 2026-12-30 초기 운영 리셋: 마감일·연차/휴무·정비/대차·공지·마감 일정은 모두 비워 둡니다.
 *   (실제 운영하면서 관리자/기사님이 화면에서 등록·신청한 내용만 쌓입니다.)
 */
export const INITIAL_PASSWORD = '0000';

export const DEMO_PROFILES: Profile[] = [
  {
    id: 'u-driver-song',
    name: '송준석',
    employee_no: 'M-09503',
    phone: '010-****-8415',
    role: 'driver',
    route: '9500번',
    fixed_car: '4559호',
    password_changed: false,
  },
  {
    id: 'u-driver-lee',
    name: '이*동',
    employee_no: 'M-09501',
    role: 'driver',
    route: '9500번',
    fixed_car: '4591호',
    password_changed: false,
  },
  {
    id: 'u-admin-dispatch',
    name: '관리자',
    employee_no: 'M-00001',
    role: 'admin',
    password_changed: false,
  },
];

/** 관리자 로그인 시 함께 허용하는 이름 */
export const ADMIN_LOGIN_ALIASES = ['배차관리자'];

/** 기본 마감일: 없음 (전 날짜 열림) */
export const SEED_CLOSED_DATES: Record<string, boolean> = {};

/** 기본 휴무·연차 신청: 없음 */
export const SEED_LEAVES: LeaveRequest[] = [];

/** 기본 정비·대차 신청: 없음 (가짜 대차·완료 알림 없음) */
export const SEED_MAINTENANCE: MaintenanceRequest[] = [];

/** 기본 마감 일정: 없음 (관리자/운영에서 등록) */
export const SEED_DEADLINES: Deadline[] = [];

/** 기본 공지: 없음 */
export const SEED_NOTICES: Notice[] = [];
