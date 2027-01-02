export type Role = 'driver' | 'admin';

export type RouteName = '9500번' | '1000번' | '1400번' | '1500번';

/** 정류장 차로 구분: 중앙차선(중앙차로 정류장) / 가변차선(가로변 정류장) */
export type StopLane = 'center' | 'curb';

/** 공용 노선 순서 — 숫자 오름차순 1000 → 1400 → 1500 → 9500 (2027-01-02 sw v47 · 화면·배차표·예상 편성 모두 이 순서) */
export const ROUTE_NAMES: RouteName[] = ['1000번', '1400번', '1500번', '9500번'];

/** 화면의 노선 선택 칩·목록 표시 순서 (ROUTE_NAMES 와 동일: 1000 → 1400 → 1500 → 9500) */
export const ROUTE_DISPLAY_ORDER: RouteName[] = ['1000번', '1400번', '1500번', '9500번'];

export type ShiftType = '오전' | '오후';

export type LeaveKind = '연차' | '휴무' | '대체휴무';
export type LeaveStatus = '대기' | '승인' | '반려';

/** (참고) 예전 고정 정원 값. 지금은 날짜별 관리자 설정(max_leave)이 없으면 제한 없음 */
export const MAX_LEAVE_PER_DAY = 10;
export type MaintStatus = '접수' | '점검 중' | '완료';
export type TrafficLevel = 'good' | 'slow' | 'heavy';
export type BusMarker = 'front' | 'me' | 'back' | null;

/** 직원 프로필. 초기 비밀번호는 0000 이며 본인 변경 시 password_changed = true */
export interface Profile {
  id: string;
  name: string;
  employee_no: string;
  phone?: string;
  role: Role;
  route?: RouteName;
  fixed_car?: string;
  password_changed: boolean;
}

/** 기사님 본인 배차 요약 (날짜 칩 + 히어로 카드) */
export interface MyDay {
  key: string;
  label: string;
  dow: string;
  type: string;
  route: string;
  order: string;
  car: string;
  firstStart?: string;
  trips: string[];
  /**
   * 마지막 회차의 회차지(9500번은 양재) 출발 시각 HH:MM (예: "10:50" · 자정 넘김은 "24:30").
   * trips 문자열의 끝 시각은 9500번 평일 공식 시간표에서 부평 도착(returnArrive)이라,
   * 다음 일정 자동 전환 기준(마지막 회차 양재 출발 + 2시간)은 이 값(trip.end)으로 계산한다.
   */
  lastTurnaroundDep?: string;
  note?: string;
}

/** 전 노선 배차표 한 줄 (호환용 평탄 행) */
export interface DispatchRow {
  route: string;
  order: string;
  driver: string;
  car: string;
  shift: ShiftType;
  time: string;
}

/** 회차 시간 한 칸 (밴드 시간표 원본: 1회차·2회차 …) */
export interface DispatchTrip {
  label: string;
  /** 부평 출발 시각 HH:MM (빈 칸이면 "") */
  start: string;
  /** 양재 출발 시각 HH:MM (원본에 없으면 "") — 밴드 회차 시간표의 두 번째 시각 */
  end: string;
  /** 9500번 공식 평일 시간표: 양재 도착 HH:MM (원본 '-' 이면 "") */
  upArrive?: string;
  /** 9500번 공식 평일 시간표: 부평 도착 HH:MM (양재→부평 도착 = 회차 최종 종료 시각) */
  returnArrive?: string;
  /** 9500번 공식 평일 시간표 회차명 (예: "오전 1회차") */
  officialRound?: string;
  /** 9500번 공식 평일 시간표 번호 (1~13) */
  officialNo?: number;
}

/** 밴드 회차 시간표의 기사님 한 줄 (순번·차량·성함·회차들) */
export interface DispatchDetailRow {
  seq: string;
  car: string;
  driver: string;
  /** 1번째 회차 칸 문자열 (예: "05:00~06:50", 도착 시각 없으면 "06:00", 빈 칸은 "") */
  t1: string;
  /** 2번째 회차 칸 문자열 */
  t2: string;
  /** 3번째 회차 칸 문자열 (5회차 등 3열이 있는 노선만) */
  t3?: string;
  trips: DispatchTrip[];
}

export interface DispatchShiftDetail {
  tripLabels: string[];
  rows: DispatchDetailRow[];
}

export interface DispatchRouteDay {
  route: string;
  reserve: string;
  /**
   * 예비차량 중 원본에 '정비휴차'로 표시된 차량 (운행 불가 · 예: 1/1 9500번 4602·4585·4613).
   * 원본에 표시가 없으면 생략한다. 화면에는 예비차 자체를 표시하지 않으므로(사용자 요청으로 제거) 데이터 보존용.
   */
  reserveOffDuty?: string[];
  offDuty: string[];
  notes: string[];
  shifts: Partial<Record<ShiftType, DispatchShiftDetail>>;
}

/** 날짜 하나의 전 노선 밴드 원본 배차표 (예비차·오전/오후·고정 근무자 휴무) */
export interface DispatchDay {
  key: string;
  label: string;
  dow: string;
  reserves: Record<string, string>;
  spOffDuty: string[];
  routes: Record<string, DispatchRouteDay>;
}

export interface DispatchData {
  updatedAt: string;
  source: string;
  reserves: Record<string, string>;
  myDates: MyDay[];
  byDate: Record<string, DispatchRow[]>;
  routeOrder?: string[];
  chargeNotes?: string[];
  dates?: DispatchDay[];
}

export interface LeaveRequest {
  id: string;
  driver_id: string;
  driver_name: string;
  route: string;
  date: string;
  kind: LeaveKind;
  reason: string;
  status: LeaveStatus;
  admin_note?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface MaintenanceRequest {
  id: string;
  driver_id: string;
  driver_name: string;
  car: string;
  category: string;
  note: string;
  date: string;
  status: MaintStatus;
  replace_car: string;
  admin_note: string;
  unread_for_driver: boolean;
  updated_at: string;
  created_at?: string | null;
  /** 증상 사진 (Canvas 리사이즈·JPEG 압축 Data URL, 최대 3장) */
  photos?: string[];
  /**
   * 관리자가 기사 요청 없이 직접 등록한 대차 (2026-12-31 추가).
   * true 이면 date 에 지정한 그 날짜 배차에만 적용하고, 기사가 올린 정비 요청(false/없음)은
   * 기존처럼 정비 완료 전까지 유지한다.
   */
  direct?: boolean;
}

export interface Notice {
  id: string;
  /** 공지 날짜 (예: 12/31) */
  date: string;
  title: string;
  body: string;
  /** 홈 상단 중요 공지 요약 바에 보여 줄 1~2줄 요점 (없으면 본문 첫 줄을 자동 축약) */
  summary?: string;
  created_at?: string | null;
  /** 공지 구분 (선택 · 예: '안전/공지', '공지') — 없으면 표시하지 않는다 */
  category?: string;
}

/**
 * 개별 기사 공지 (관리자 → 특정 기사 1명에게만 보이는 1:1 공지 · 읽음 확인).
 * DB: public.personal_notices · read_at 이 null 이면 미확인.
 */
export interface PersonalNotice {
  id: string;
  driver_id: string;
  driver_name: string;
  /** 구분 (예: '블랙박스 제출', '사무실 방문', '서류 제출', '개별 공지') */
  category: string;
  title: string;
  body: string;
  /** 보낸 사람 (예: '관리자' · '관리자 송준석') */
  created_by: string;
  created_at: string;
  /** null 이면 미확인, 시각이 있으면 기사님이 '확인했어요'를 누른 시각 */
  read_at: string | null;
}

/** 회차 한 칸 (사진 판독 · DB dispatches 저장용) */
export interface DayRowTrip {
  label: string;
  start: string;
  end: string;
}

/**
 * 사진 판독으로 읽거나 DB dispatches 에서 되돌린 배차 한 줄.
 * (Supabase public.dispatches 의 한 행에 대응)
 */
export interface DayRowInput {
  route: string;
  shift: '오전' | '오후' | '휴무' | '대기';
  order: string;
  driverName: string;
  car: string;
  trips: DayRowTrip[];
  note?: string;
}

export interface ParseDispatchImageInput {
  date: string;
  images: Array<{ imageBase64: string; mimeType: string }>;
  routeHint?: string;
}

export interface ParseDispatchImageResult {
  rows: DayRowInput[];
  model?: string;
  warnings: string[];
}

/** 관리자가 직접 올린 수정 배차표 이미지 (Canvas 리사이즈·JPEG 압축 Data URL) */
export interface AmendedDispatch {
  id: string;
  /** 적용 날짜 YYYY-MM-DD */
  date: string;
  /** 한 줄 메모 (선택) */
  memo: string;
  /** 압축된 JPEG Data URL 목록 */
  images: string[];
  created_at: string;
  created_by?: string;
}

export interface Deadline {
  id: string;
  title: string;
  due: string;
  desc: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  p256dh: string;
  auth: string;
  alarm_enabled: boolean;
  lead_minutes: number;
  /** 알람 시점 다중 선택(예: [10, 5]) — 백그라운드 푸시(dispatch-alarm)가 이 목록으로 발송한다 */
  lead_minutes_list?: number[];
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** 정류장 노드 종류: 실정차 / 고속도로·IC 경유(미정차) / 서울 BIS 위치표시용 가상정류소 */
export type RouteStopKind = 'stop' | 'nonStop' | 'virtual';

/** 실제 노선 정류장(또는 경유 노드) 한 개. 좌표는 TAGO/인천 BIS 실좌표입니다. */
export interface RouteStop {
  /** 방향 내 순번 (1부터) */
  seq: number;
  /** TAGO 원본 순번 (기점 1부터) */
  bisOrder: number;
  /** 정류소 번호 (TAGO/인천 BIS) */
  id: string;
  /** 네이버 지도 실시간 노선도 정류소 번호 (TAGO와 다를 때만) */
  naverId?: string;
  name: string;
  /** 네이버 지도 표기 이름 (다를 때만) */
  naverName?: string;
  lat: number;
  lng: number;
  /** 실정차(승하차 가능) 여부 */
  stops: boolean;
  kind: RouteStopKind;
}

/** 노선 메타데이터 + 상행/하행 실제 정류장 목록 */
export interface RouteData {
  route: RouteName;
  routeNumber: string;
  routeName: string;
  operator: string;
  operatorNote: string;
  origin: string;
  originDetail: string;
  terminus: string;
  terminusDetail: string;
  turnaround: string;
  firstBus: string;
  lastBus: string;
  firstBusFromTerminus: string;
  lastBusFromTerminus: string;
  interval: string;
  upDirection: string;
  downDirection: string;
  sourceUrl: string;
  sourceUrls: string[];
  naverBusId: string;
  tagoRouteId: string;
  checkedAt: string;
  notes: string[];
  upStops: RouteStop[];
  downStops: RouteStop[];
}

export interface RouteLiveStatus {
  route: RouteName;
  updatedAt: string;
  reserveCar: string;
  source: 'static' | 'bis' | 'tmap' | 'kakao';
}
