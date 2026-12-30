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
