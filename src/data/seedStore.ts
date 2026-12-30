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

export const SEED_CLOSED_DATES: Record<string, boolean> = {
  '2027-01-01': true,
  '2027-01-02': true,
  '2027-01-08': true,
  '2027-01-15': true,
  '2027-01-22': true,
};

export const SEED_LEAVES: LeaveRequest[] = [
  {
    id: 'lv1',
    driver_id: 'u-driver-song',
    driver_name: '송준석',
    route: '9500번',
    date: '2026-12-28',
    kind: '연차',
    reason: '가족 일정',
    status: '승인',
    admin_note: null,
    created_at: '2026-12-24T09:00:00+09:00',
    updated_at: '2026-12-24T10:30:00+09:00',
  },
  {
    id: 'lv2',
    driver_id: 'u-driver-lee',
    driver_name: '이*동',
    route: '9500번',
    date: '2027-01-04',
    kind: '대체휴무',
    reason: '병원 진료',
    status: '대기',
    admin_note: null,
    created_at: '2026-12-29T14:10:00+09:00',
    updated_at: '2026-12-29T14:10:00+09:00',
  },
];

export const SEED_MAINTENANCE: MaintenanceRequest[] = [
  {
    id: 'mt1',
    driver_id: 'u-driver-song',
    driver_name: '송준석',
    car: '4559호',
    category: '에어컨·히터',
    note: '앞쪽 송풍구 히터 바람이 약합니다.',
    date: '2026-12-29',
    status: '점검 중',
    replace_car: '4613호(예비차)',
    admin_note: '히터 점검으로 금일 9500 예비차(4613호) 대차 운행 바랍니다.',
    unread_for_driver: false,
    updated_at: '2026-12-30T05:10:00+09:00',
    created_at: '2026-12-29T18:20:00+09:00',
  },
  {
    id: 'mt2',
    driver_id: 'u-driver-lee',
    driver_name: '이*동',
    car: '4591호',
    category: '전기·등화',
    note: '우측 방향지시등 간헐 점멸 확인 필요',
    date: '2026-12-30',
    status: '접수',
    replace_car: '',
    admin_note: '',
    unread_for_driver: false,
    updated_at: '2026-12-30T08:20:00+09:00',
    created_at: '2026-12-30T08:20:00+09:00',
  },
];

export const SEED_DEADLINES: Deadline[] = [
  {
    id: 'dl1',
    title: '근로자 안전보건 온라인 교육',
    due: '2026-12-31',
    desc: '연말 마감 전 이수 완료 필요',
  },
  {
    id: 'dl2',
    title: '동절기 타이어·체인 점검표 확인',
    due: '2027-01-05',
    desc: '눈 예보 시 출발 전 필수 확인',
  },
  {
    id: 'dl3',
    title: '건강검진 결과통보서 제출 확인',
    due: '2027-01-10',
    desc: '총무과 또는 앱 업로드(예시)',
  },
];

export const SEED_NOTICES: Notice[] = [
  {
    id: 'nt1',
    date: '12/30',
    title: '12/31(목) 오후 눈·비 및 1/1(금) 강추위 안내',
    body: '새벽 출차 시 노면 결빙과 에어탱크 수분 동결에 유의해 주세요.',
    created_at: '2026-12-30T09:00:00+09:00',
  },
  {
    id: 'nt2',
    date: '12/28',
    title: '정비휴차 변동 사항은 공지방 동시 확인',
    body: '밴드 배차표와 정비휴차 반영 시차가 있을 수 있어 실시간 알림 연동 예정입니다.',
    created_at: '2026-12-28T11:00:00+09:00',
  },
];
