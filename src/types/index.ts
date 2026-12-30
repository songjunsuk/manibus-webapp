export type Role = 'driver' | 'admin';

export type RouteName = '9500번' | '1000번' | '1400번' | '1500번';

export const ROUTE_NAMES: RouteName[] = ['9500번', '1000번', '1400번', '1500번'];

export type ShiftType = '오전' | '오후';

export type LeaveKind = '연차' | '휴무' | '대체휴무';
export type LeaveStatus = '대기' | '승인' | '반려';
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
  note?: string;
}

/** 전 노선 배차표 한 줄 */
export interface DispatchRow {
  route: string;
  order: string;
  driver: string;
  car: string;
  shift: ShiftType;
  time: string;
}

export interface DispatchData {
  updatedAt: string;
  source: string;
  reserves: Record<string, string>;
  myDates: MyDay[];
  byDate: Record<string, DispatchRow[]>;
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
}

export interface Notice {
  id: string;
  date: string;
  title: string;
  body: string;
  created_at?: string | null;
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
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** 노선 정류장 기준 데이터. lat/lng 는 대략 좌표(예시)이며 2단계에서 정밀 좌표로 교체합니다. */
export interface RouteStopBase {
  id: string;
  name: string;
  traffic: TrafficLevel;
  bus: BusMarker;
  info: string;
  lat: number;
  lng: number;
  coordsApprox: boolean;
}

export interface RouteLiveBase {
  route: RouteName;
  frontGap: number;
  backGap: number;
  congestion: string;
  myCarLabel: string;
  reserveCar: string;
  stops: RouteStopBase[];
}

export interface RouteLiveStatus {
  route: RouteName;
  updatedAt: string;
  frontGapMin: number;
  backGapMin: number;
  myCarLabel: string;
  congestion: string;
  stops: RouteStopBase[];
  source: 'mock' | 'bis' | 'tmap' | 'kakao';
}
