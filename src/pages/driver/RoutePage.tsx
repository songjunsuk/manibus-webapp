import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import {
  useLiveNavigation,
  type NavStop,
} from '../../hooks/useLiveNavigation';
import { useNavWakeLock } from '../../hooks/useNavWakeLock';
import {
  BUS_SOURCE_NOTICE,
  collectActiveBuses,
  collectRouteTrips,
  type ActiveBus,
} from '../../lib/activeBuses';
import { buildNaverRouteCctvUrl, buildNaverStopUrl } from '../../lib/busApi';
import {
  BIS_LIVE_SOURCE_NOTICE,
  BIS_POLL_INTERVAL_MS,
  BIS_RELAY_URL_KEY,
  fetchLiveBusLocations,
  getBisRelayUrl,
  liveBusesToActive,
  mapBusesToNodes,
  seatBadgeText,
  type LiveActiveBus,
  type LiveBusSnapshot,
  type MappedLiveBus,
} from '../../lib/bisClient';
import {
  createSignalPoller,
  signalBadgeParts,
  signalBadgeTitle,
  type SignalPosition,
  type SignalSnapshot,
} from '../../lib/signalClient';
import {
  SEOUL_INCIDENTS_POLL_INTERVAL_MS,
  fetchSeoulIncidents,
  filterIncidentsNearRoutes,
  formatIncidentEnd,
  incidentBannerText,
  type SeoulIncidentsSnapshot,
} from '../../lib/seoulIncidentsClient';
import {
  EX_INCIDENTS_POLL_INTERVAL_MS,
  exIncidentBannerText,
  exIncidentChipSeverity,
  exIncidentSummary,
  fetchExIncidents,
  filterExIncidentsForRoute,
  type ExIncidentsSnapshot,
} from '../../lib/exIncidents';
import { formatClockMinutes, toDateKey } from '../../lib/date';
import { estimateMinutes, formatDistance } from '../../lib/geo';
import {
  cancelSpeech,
  cleanStopName,
  createStopVoiceLog,
  filterVoiceQueue,
  isSpeechSupported,
  loadVoiceEnabled,
  planStopVoice,
  rollbackStopVoice,
  saveVoiceEnabled,
  speakKorean,
  stopLaneWord,
  voicePriority,
  voiceUtterance,
  type NavVoiceStop,
  type StopVoiceLog,
  type VoiceUtterance,
} from '../../lib/voice';
import {
  buildOncomingAnnouncement,
  findOncomingBus,
  isOwnBus,
  loadOncomingEnabled,
  oncomingChipText,
  saveOncomingEnabled,
  type OncomingBus,
  type OncomingOverlapData,
  type OncomingRouteGroup,
} from '../../lib/oncoming';
import { formatStopWithLane, getStopLane, stopLaneClass } from '../../data/stopLanes';
import { ROUTES } from '../../data/routes';
import {
  activeTurnaroundTrip,
  getDriverTurnaroundTrips,
  isAtYangjaeTurnaround,
  isTurnaroundPassed,
  loadTurnaroundFlags,
  markTurnaroundPassed,
  resolveDriverTurnaround,
  TURNAROUND_ROUTE,
} from '../../lib/turnaround';
import {
  decideBupyeongAutoUp,
  decideTravelDirectionSwitch,
  decideTurnaroundAutoDirection,
  INITIAL_DIRECTION_AUTO_STATE,
  INITIAL_TRAVEL_DIRECTION_STATE,
  isAtBupyeongOrigin,
  MANUAL_BEFORE_EVENT,
  manualDirectionState,
  type DirectionAutoState,
  type TravelDirectionState,
} from '../../lib/routeDirectionAuto';
import {
  decideTerminusAutoStop,
  INITIAL_TERMINUS_AUTO_STOP_STATE,
  TERMINUS_SPEECH_SAFETY_MS,
  TERMINUS_SPEECH_TAIL_MS,
  TERMINUS_STOP_GRACE_MS,
  TERMINUS_STOP_TOAST,
  type TerminusAutoStopState,
} from '../../lib/terminusAutoStop';
import {
  collectGuidanceTriggers,
  loadCamerasEnabled,
  loadTurnsEnabled,
  nextCameraInfo,
  nextTurnInfo,
  saveCamerasEnabled,
  saveTurnsEnabled,
  type CameraData,
  type NavRouteData,
} from '../../lib/turnGuidance';
import { ROUTE_DISPLAY_ORDER, ROUTE_NAMES, type RouteName, type RouteStop, type StopLane } from '../../types';

const ROUTE_SESSION_KEY = 'manibus.route';
/** 앱이 열려 있는 동안(탭 전환·새로고침 포함) GPS 내비를 이어서 할 수 있도록 sessionStorage 에 보관 */
const NAV_ACTIVE_KEY = 'manibus.navActive';

type SavedNav = { route: RouteName; direction: 'up' | 'down' };

function loadSavedNav(): SavedNav | null {
  try {
    const raw = sessionStorage.getItem(NAV_ACTIVE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedNav> | null;
    if (
      value &&
      typeof value.route === 'string' &&
      (ROUTE_NAMES as string[]).includes(value.route) &&
      (value.direction === 'up' || value.direction === 'down')
    ) {
      return { route: value.route as RouteName, direction: value.direction };
    }
  } catch {
    // 무시
  }
  return null;
}

function saveNav(route: RouteName, direction: 'up' | 'down'): void {
  try {
    sessionStorage.setItem(NAV_ACTIVE_KEY, JSON.stringify({ route, direction }));
  } catch {
    // 무시
  }
}

function clearSavedNav(): void {
  try {
    sessionStorage.removeItem(NAV_ACTIVE_KEY);
  } catch {
    // 무시
  }
}

/** 음성 안내 중복 방지 기록 (내비 시작·노선/방향 변경 때 초기화) */
interface VoiceLog extends StopVoiceLog {
  /** 회전·단속카메라 안내: 이미 읽은 (종류:번호:거리:단계) 키 */
  announced: Set<string>;
  /** 종점 도착 안내까지 끝났는지 */
  finished: boolean;
  /** 반대편 교행 안내: 이미 안내한 (날짜|차량번호|회차) 키 */
  oncoming: Set<string>;
  /** 직전에 실제로 발화한 시각(ms) — 6초 쿨다운 기준 */
  lastSpokenAt: number;
  /** 직전에 발화한 항목의 최고 우선순위 */
  lastPriority: number;
}

function emptyVoiceLog(): VoiceLog {
  return {
    ...createStopVoiceLog(),
    announced: new Set<string>(),
    finished: false,
    oncoming: new Set<string>(),
    lastSpokenAt: 0,
    lastPriority: -1,
  };
}

/**
 * 정류장 배지·교행 감지에 쓰는 운행 차량 — source 'bis' 면 실시간 BIS(GPS) 위치.
 * remainSeatCnt 는 실시간 BIS 가 실제 잔여좌석을 줄 때만 숫자(시간표 추정 배차에는 없음 → null).
 */
type DisplayBus = ActiveBus & { source?: 'bis' | 'estimated'; remainSeatCnt?: number | null };

interface StopRow {
  node: RouteStop;
  /** 전체 노드(실정차 + 미정차·경유) 속 인덱스 — 차량 배지 위치 */
  nodeIndex: number;
  /** 실정차 정류장 순번 (1부터). 경유 노드는 null */
  stopNo: number | null;
  /** 내비용 실정차 정류장 인덱스. 경유 노드는 null */
  actualIndex: number | null;
}

export function RoutePage() {
  const { profile, notify, snapshot } = useApp();
  const [route, setRoute] = useState<RouteName>(() => {
    try {
      const saved = sessionStorage.getItem(ROUTE_SESSION_KEY);
      if (saved && (ROUTE_NAMES as string[]).includes(saved)) return saved as RouteName;
    } catch {
      // 무시
    }
    return profile?.route ?? '9500번';
  });
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [now, setNow] = useState(() => new Date());
  const [voiceOn, setVoiceOn] = useState<boolean>(() => loadVoiceEnabled());
  const [turnsOn, setTurnsOn] = useState<boolean>(() => loadTurnsEnabled());
  const [camerasOn, setCamerasOn] = useState<boolean>(() => loadCamerasEnabled());
  const [oncomingOn, setOncomingOn] = useState<boolean>(() => loadOncomingEnabled());
  // 실시간 BIS(GPS) 중계 서버 — 주소가 설정된 경우에만 20초 주기로 폴링한다(미설정·오류 시 시간표 추정 폴백)
  const [bisRelayUrl, setBisRelayUrl] = useState<string>(() => getBisRelayUrl());
  const [liveSnapshot, setLiveSnapshot] = useState<LiveBusSnapshot | null>(null);
  // 서울시 실시간 돌발정보(TOPIS) — 현재 노선의 상·하행 경로 300m 이내만 걸러 배지로 표시
  const [seoulIncidents, setSeoulIncidents] = useState<SeoulIncidentsSnapshot | null>(null);
  const [seoulIncidentsOpen, setSeoulIncidentsOpen] = useState(false);
  // 고속도로 돌발(경인·수도권제1순환) — 실시간은 현재 노선 경로 300m 이내, 공사는 지나는 구간만
  const [exIncidents, setExIncidents] = useState<ExIncidentsSnapshot | null>(null);
  const [exIncidentsOpen, setExIncidentsOpen] = useState(false);
  // 실시간 교통안전 신호등 잔여시간 배지 (중계 서버 /api/signals · 내비 실행 중에만)
  const [signalSnapshot, setSignalSnapshot] = useState<SignalSnapshot | null>(null);
  const speechSupported = isSpeechSupported();
  // 사전 생성 턴바이트턴 경로 · 고정식 단속카메라 JSON (정적 파일, 1회 로드)
  const [navRoute, setNavRoute] = useState<NavRouteData | null>(null);
  const [cameraData, setCameraData] = useState<CameraData | null>(null);
  const [navDataError, setNavDataError] = useState<string | null>(null);
  // 9500번 양재꽃시장 회차 완료 플래그 (GPS 회차지 통과 시 날짜·회차별로 localStorage 에 저장)
  const [turnaroundFlags, setTurnaroundFlags] = useState<Record<string, number>>(() =>
    loadTurnaroundFlags(),
  );
  // 회차지 통과 후 하행 전환을 누르면 GPS 내비를 하행으로 이어서 다시 시작하기 위한 신호
  const [restartGpsPending, setRestartGpsPending] = useState(false);
  // 정류장 안내 방향 자동 전환(9500번 회차 완료 → 상행→하행) 상태
  // (방향·자동/수동 모드·마지막 자동 전환 이벤트·수동 선택 이벤트 키)
  const autoDirStateRef = useRef<DirectionAutoState>({ ...INITIAL_DIRECTION_AUTO_STATE });
  // 실제 주행 방향(폴리라인 진행 방향) 보정 상태 · 부평역 기점 반경 안 상태
  const travelDirStateRef = useRef<TravelDirectionState>({ ...INITIAL_TRAVEL_DIRECTION_STATE });
  const lastTravelPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const bupyeongInsideRef = useRef(false);
  // 같은 안내를 두 번 읽지 않기 위한 기록 (내비 시작·노선/방향 변경 때 초기화)
  const voiceRef = useRef<VoiceLog>(emptyVoiceLog());
  const resetVoiceLog = () => {
    voiceRef.current = emptyVoiceLog();
  };

  // ===== 하행 종점 도착 → 종점 안내 음성 뒤 내비 자동 종료 =====
  // - 종점 안내가 중간에 끊기지 않게: 음성이 있으면 speech onend + 짧은 여유(안전 타임아웃 포함),
  //   음성이 없으면(음성 OFF·미지원) 짧은 여유 뒤 종료한다.
  // - 상행(양재 회차지)은 자동 종료하지 않는다(기존 회차 → 하행 자동 전환 유지).
  const terminusAutoStopRef = useRef<TerminusAutoStopState>({ ...INITIAL_TERMINUS_AUTO_STOP_STATE });
  /** 종점 자동 종료 예약 중(안내 음성 대기 포함) — 해제되면 예약된 콜백은 아무 일도 하지 않는다 */
  const terminusArmRef = useRef(false);
  const terminusStopTimerRef = useRef<number | null>(null);

  const clearTerminusStopTimer = () => {
    if (terminusStopTimerRef.current !== null) {
      window.clearTimeout(terminusStopTimerRef.current);
      terminusStopTimerRef.current = null;
    }
  };

  /** 내비 시작·방향/노선 변경·수동 종료 때 종점 자동 종료 예약과 기록을 모두 지운다 */
  const resetTerminusAutoStop = () => {
    clearTerminusStopTimer();
    terminusArmRef.current = false;
    terminusAutoStopRef.current = { ...INITIAL_TERMINUS_AUTO_STOP_STATE };
  };

  /** 내비 자동 종료 실행 — GPS 추적 중지(+ Wake Lock 해제) · 저장된 내비 삭제 · 짧은 토스트 */
  const finishTerminusAutoStop = () => {
    clearTerminusStopTimer();
    terminusArmRef.current = false;
    terminusAutoStopRef.current = { ...INITIAL_TERMINUS_AUTO_STOP_STATE };
    stop(); // GPS watch 중지 + mode idle → useNavWakeLock 이 Wake Lock 을 release 한다
    clearSavedNav(); // sessionStorage('manibus.navActive') 삭제
    resetVoiceLog();
    notify(TERMINUS_STOP_TOAST);
  };

  /** 종점 자동 종료를 delayMs 뒤로 예약한다(예약 중이 아니면 무시 · 기존 예약은 새 예약으로 교체) */
  const scheduleTerminusStop = (delayMs: number) => {
    if (!terminusArmRef.current) return;
    clearTerminusStopTimer();
    terminusStopTimerRef.current = window.setTimeout(() => {
      terminusStopTimerRef.current = null;
      finishTerminusAutoStop();
    }, delayMs);
  };

  // 30초마다 + 화면 복귀 시 현재 시각 기준 운행 차량 위치를 다시 계산
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  // 중계 서버 주소는 빌드 환경변수(VITE_BIS_RELAY_URL) 우선, 없으면 localStorage('manibus.bisRelayUrl').
  // 다른 탭·설정 화면에서 주소를 바꾸거나 창에 포커스가 돌아오면 다시 읽는다.
  useEffect(() => {
    const refresh = () => setBisRelayUrl(getBisRelayUrl());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === BIS_RELAY_URL_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // 실시간 BIS 폴링 — 중계 서버 URL이 있을 때만 20초 주기, 탭이 숨겨지면(document.hidden) 요청을 쉰다.
  // 응답이 없거나 오류·타임아웃이면 liveSnapshot 을 비워 기존 시간표 추정으로 끊김 없이 폴백한다.
  useEffect(() => {
    if (!bisRelayUrl) {
      setLiveSnapshot(null);
      return;
    }
    let cancelled = false;
    let timer: number | null = null;
    const poll = async () => {
      if (document.hidden) return;
      const snap = await fetchLiveBusLocations(route);
      if (cancelled) return;
      if (snap && snap.route === route) setLiveSnapshot(snap);
      else setLiveSnapshot(null);
    };
    setLiveSnapshot(null);
    void poll();
    timer = window.setInterval(() => {
      void poll();
    }, BIS_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [route, bisRelayUrl]);

  // 서울 돌발정보 폴링 — 2분 주기, 탭이 보일 때만. 실패하면 조용히 비워 배지를 숨긴다.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      const snap = await fetchSeoulIncidents();
      if (cancelled) return;
      if (snap) setSeoulIncidents(snap);
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, SEOUL_INCIDENTS_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // 고속도로 돌발정보 폴링 — 2분 주기, 탭이 보일 때만. 실패하면 조용히 비워 배지를 숨긴다.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      const snap = await fetchExIncidents();
      if (cancelled) return;
      if (snap) setExIncidents(snap);
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, EX_INCIDENTS_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const data = ROUTES[route];
  const orderedNodes: RouteStop[] = direction === 'up' ? data.upStops : data.downStops;

  // 실제 주행 방향 판정용: 상행·하행 두 경로 폴리라인을 모두 불러 둔다 (노선이 바뀔 때만)
  const [dirPolylines, setDirPolylines] = useState<{
    up: number[][] | null;
    down: number[][] | null;
  }>({ up: null, down: null });
  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL || '/';
    Promise.all(
      ['up', 'down'].map((dir) =>
        fetch(`${base}routes-nav/${data.routeNumber}-${dir}.json`)
          .then((res) => (res.ok ? res.json() : null))
          .then((json: { polyline?: number[][] } | null) =>
            json && Array.isArray(json.polyline) ? json.polyline : null,
          )
          .catch(() => null),
      ),
    ).then(([up, down]) => {
      if (!cancelled) setDirPolylines({ up, down });
    });
    return () => {
      cancelled = true;
    };
  }, [data.routeNumber]);

  // 교행 안내용 빨간 경로선 겹침 구간 데이터(4개 노선 8개 경로 사전 계산 JSON) — 한 번만 불러 둔다.
  // 아직 로드되지 않았거나 실패하면 null → findOncomingBus 가 기존 방식으로 폴백한다.
  const [oncomingOverlaps, setOncomingOverlaps] = useState<OncomingOverlapData | null>(null);
  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL || '/';
    fetch(`${base}routes-nav/oncoming-overlaps.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: OncomingOverlapData | null) => {
        if (!cancelled && json && json.pairs && typeof json.pairs === 'object') {
          setOncomingOverlaps(json);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  // 노선·방향이 바뀌면 해당 경로의 회전 안내·단속카메라 JSON을 불러온다.
  useEffect(() => {
    let cancelled = false;
    setNavRoute(null);
    setCameraData(null);
    setNavDataError(null);
    const base = import.meta.env.BASE_URL || '/';
    const id = `${data.routeNumber}-${direction}`;
    fetch(`${base}routes-nav/${id}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`경로 안내 데이터 ${res.status}`);
        return res.json();
      })
      .then((json: NavRouteData) => {
        if (!cancelled) setNavRoute(json);
      })
      .catch(() => {
        if (!cancelled) setNavDataError('회전 안내 데이터를 불러오지 못했어요.');
      });
    fetch(`${base}cameras/${id}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`단속카메라 데이터 ${res.status}`);
        return res.json();
      })
      .then((json: CameraData) => {
        if (!cancelled) setCameraData(json);
      })
      .catch(() => {
        if (!cancelled) setCameraData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [data.routeNumber, direction]);

  // 정류장 목록 행: 실정차 정류장은 순번(번호 원)을 매기고, 경유 노드는 번호 없이 개별 행으로 표시
  const rows = useMemo<StopRow[]>(() => {
    let stopNo = 0;
    let actualIndex = -1;
    return orderedNodes.map((node, nodeIndex) => {
      if (node.stops) {
        stopNo += 1;
        actualIndex += 1;
        return { node, nodeIndex, stopNo, actualIndex };
      }
      return { node, nodeIndex, stopNo: null, actualIndex: null };
    });
  }, [orderedNodes]);

  const actualCount = rows.filter((row) => row.actualIndex !== null).length;
  const passCount = rows.length - actualCount;
  const nonStopCount = rows.filter(
    (row) => row.actualIndex === null && row.node.kind !== 'virtual',
  ).length;
  const virtualCount = passCount - nonStopCount;

  // ===== 정류장별 운행 차량 배지 (오늘 실제 배차표의 회차 시간 기준 위치 추정) =====
  const dispatchDates = snapshot?.dispatch.dates ?? [];
  const todayKeyStr = toDateKey(now);
  const prevKeyStr = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const todayDay = dispatchDates.find((d) => d.key === todayKeyStr);
  const prevDay = dispatchDates.find((d) => d.key === prevKeyStr);
  const driverToday = (snapshot?.dispatch.myDates ?? []).find((d) => d.key === todayKeyStr);
  // 내 차량번호 — 오늘 배차 차량 우선, 휴무·미배차면 고정차 (교행 대상에서 본인 차량 제외용)
  const myCar =
    (driverToday && driverToday.car && driverToday.car !== '-' ? driverToday.car : profile?.fixed_car) ??
    '';
  const todayTrips = useMemo(() => collectRouteTrips(todayDay, route), [todayDay, route]);
  const prevTrips = useMemo(() => collectRouteTrips(prevDay, route), [prevDay, route]);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // 실시간 BIS 스냅샷(현재 노선)을 정류장 노드에 매핑하고 오늘 배차표(기사님·순번)와 결합
  // 응답이 왔더라도 운행 차량이 0대이거나(buses: []) 노선 노드에 하나도 붙지 않으면
  // 실시간 모드로 덮지 않고 기존 시간표 추정으로 조용히 폴백한다.
  const hasLiveSnapshot = Boolean(liveSnapshot && liveSnapshot.route === route);
  const liveMapped = useMemo<MappedLiveBus[]>(
    () =>
      hasLiveSnapshot && liveSnapshot
        ? mapBusesToNodes(liveSnapshot.buses, data.upStops, data.downStops)
        : [],
    [hasLiveSnapshot, liveSnapshot, data],
  );
  const liveActiveBuses = useMemo<LiveActiveBus[]>(
    () => liveBusesToActive(liveMapped, todayTrips, prevTrips, data.upStops, data.downStops),
    [liveMapped, todayTrips, prevTrips, data],
  );
  const isLiveBis = hasLiveSnapshot && liveActiveBuses.length > 0;
  // 실시간 BIS 응답이 유효하면 GPS 위치, 아니면 기존 시간표 기준 추정(100% 동일 폴백)
  const estimatedBuses = useMemo<ActiveBus[]>(
    () => collectActiveBuses(todayTrips, nowMinutes, data.upStops, data.downStops, prevTrips),
    [todayTrips, nowMinutes, prevTrips, data],
  );
  const activeBuses: DisplayBus[] = isLiveBis ? liveActiveBuses : estimatedBuses;

  const upBusCount = activeBuses.filter((bus) => bus.direction === 'up').length;
  const downBusCount = activeBuses.filter((bus) => bus.direction === 'down').length;
  // 차량 배지는 실정차 정류장과 미정차·경유 노드 모두에 개별로 붙는다(전체 노드 인덱스 기준).
  const busesByNode = useMemo(() => {
    const map = new Map<number, DisplayBus[]>();
    activeBuses.forEach((bus) => {
      if (bus.direction !== direction) return;
      const list = map.get(bus.nodeIndex) ?? [];
      list.push(bus);
      map.set(bus.nodeIndex, list);
    });
    return map;
  }, [activeBuses, direction]);

  // 정류장 배지 제목(툴팁): 차량번호 뒤 순번은 표시하지 않고, 실제 잔여좌석이 있을 때만 함께 보여 준다.
  const busBadgeTitle = (bus: DisplayBus) => {
    const seat = seatBadgeText(bus.remainSeatCnt);
    if (bus.source === 'bis') {
      const who = [bus.driver, bus.label, seat].filter(Boolean).join(' · ');
      return `실시간 BIS(GPS)${who ? ` · ${who}` : ''} · ${bus.direction === 'up' ? '상행' : '하행'}`;
    }
    return `${bus.driver} · ${bus.label} ${formatClockMinutes(bus.start)}~${formatClockMinutes(bus.end)} · ${bus.direction === 'up' ? '상행' : '하행'}`;
  };

  // GPS 내비는 실정차(stops: true) 정류장의 실제 좌표만 따라 이동합니다.
  // lane: 9500번 실정차 정류장의 중앙차선/가변차선 구분 (미확인·다른 노선은 null)
  const navStops: (NavStop & { lane: StopLane | null })[] = useMemo(
    () =>
      rows
        .filter((row) => row.actualIndex !== null)
        .map(({ node }) => ({
          id: node.id,
          name: node.name,
          lat: node.lat,
          lng: node.lng,
          lane: getStopLane(route, node.id),
        })),
    [rows, route],
  );
  /** 화면 표시용: 정류장 이름 뒤에 중앙차선/가변차선 괄호 (확인된 9500번 정류장만) */
  const stopLabel = (stop: { name: string; lane: StopLane | null } | null | undefined) =>
    stop ? formatStopWithLane(stop.name, stop.lane) : '';
  // 음성 안내용 전체 노드: 실정차 정류장은 isStop=true, 미정차·경유·가상 노드는 isPassThrough=true
  const voiceStops = useMemo<NavVoiceStop[]>(
    () =>
      rows.map(({ node, actualIndex }) => ({
        id: node.id,
        name: node.name,
        lat: node.lat,
        lng: node.lng,
        isStop: actualIndex !== null,
        isPassThrough: actualIndex === null,
        lane: actualIndex !== null ? getStopLane(route, node.id) : null,
      })),
    [rows, route],
  );

  // 실시간 내비 중에는 팝업·토스트·진동·브라우저 알림을 보내지 않는다.
  // (하행 종점 자동 종료 때 내비가 끝난 뒤 띄우는 짧은 종료 토스트만 예외.)
  // 화면의 현재/다음 정류장·거리 표시와 GPS 추적을 갱신하고, 음성이 켜져 있으면 음성 안내만 읽어 준다.
  const { progress, startGps, stop } = useLiveNavigation(navStops, navRoute?.polyline ?? null);

  // GPS 내비가 켜져 있는 동안 화면이 자동으로 꺼지지 않게 Screen Wake Lock 을 잡아 둔다.
  const navActive = progress.mode === 'gps';
  useNavWakeLock(navActive);

  // 내비 상태를 sessionStorage 에 보관: 다른 탭을 보고 돌아오거나 새로고침돼도 이어서 안내한다.
  useEffect(() => {
    if (progress.mode === 'gps') saveNav(route, direction);
  }, [progress.mode, route, direction]);

  // 탭 전환 등으로 화면이 다시 열리면 보관된 내비를 자동으로 이어서 시작한다(최초 1회).
  const navResumeRef = useRef(false);
  useEffect(() => {
    if (navResumeRef.current) return;
    navResumeRef.current = true;
    const saved = loadSavedNav();
    if (!saved || saved.route !== route) {
      if (saved) clearSavedNav();
      return;
    }
    if (saved.direction !== direction) setDirection(saved.direction);
    resetVoiceLog();
    resetTerminusAutoStop();
    startGps();
    if (voiceOn) {
      speakKorean(
        `${route} ${saved.direction === 'up' ? '상행' : '하행'} 실시간 안내를 이어서 시작합니다.`,
        true,
      );
      const log = voiceRef.current;
      log.lastSpokenAt = Date.now();
      log.lastPriority = voicePriority('start');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 실시간 신호등 폴러가 매 틱 읽는 현재 위치·진행 방향 (GPS 내비 중이 아니면 null)
  const signalPosRef = useRef<SignalPosition | null>(null);
  signalPosRef.current = progress.position
    ? { lat: progress.position.lat, lng: progress.position.lng, heading: progress.heading }
    : null;

  // 실시간 신호등 잔여시간 배지 — GPS 내비가 실행 중이고 중계 서버 주소가 있을 때만 3초 주기로 조회한다.
  // 탭이 숨겨지면(document.hidden) 요청을 쉬고, 오류·미지원 교차로면 null → 배지를 조용히 숨긴다.
  // 참고용 화면 배지 전용이며 음성 안내에는 쓰지 않는다.
  useEffect(() => {
    if (progress.mode !== 'gps' || !bisRelayUrl) {
      setSignalSnapshot(null);
      return;
    }
    const poller = createSignalPoller({
      getPosition: () => signalPosRef.current,
      onChange: (snap) => setSignalSnapshot(snap),
    });
    return () => {
      poller.stop();
      setSignalSnapshot(null);
    };
  }, [progress.mode, bisRelayUrl]);

  const changeRoute = (next: RouteName) => {
    if (next === route) return;
    resetTerminusAutoStop();
    stop();
    clearSavedNav();
    cancelSpeech();
    resetVoiceLog();
    setRoute(next);
    try {
      sessionStorage.setItem(ROUTE_SESSION_KEY, next);
    } catch {
      // 무시
    }
  };

  const changeDirection = (next: 'up' | 'down') => {
    if (next === direction) return;
    resetTerminusAutoStop();
    stop();
    cancelSpeech();
    resetVoiceLog();
    setDirection(next);
  };

  // 모바일/PC 판별은 렌더·클릭 시점마다 다시 계산한다(리사이즈·PWA 웹뷰에서도 틀리지 않게).
  // 클릭 시점에 다시 계산한 주소가 href 와 다르면 그 주소로 새 탭을 연다.
  const openNaverLink = (e: ReactMouseEvent<HTMLAnchorElement>, freshUrl: string | null) => {
    if (!freshUrl) return;
    // 안드로이드 네이버지도 앱 직행(intent://) — 새 탭 대신 현재 창에서 실행해 앱으로 넘긴다.
    if (freshUrl.startsWith('intent://')) {
      e.preventDefault();
      window.location.href = freshUrl;
      return;
    }
    if (e.currentTarget.href !== freshUrl) {
      e.preventDefault();
      window.open(freshUrl, '_blank', 'noopener,noreferrer');
    }
  };
  // 서울 돌발 배지 — 현재 노선의 상행·하행 경로 폴리라인 300m 이내 돌발만 (0건이면 배지 숨김 · 종료되면 다음 갱신에 사라짐)
  const seoulRouteLines = useMemo(
    () =>
      [dirPolylines.up, dirPolylines.down].filter(
        (line): line is Array<[number, number]> => Array.isArray(line) && line.length > 0,
      ),
    [dirPolylines],
  );
  const seoulIncidentList = useMemo(
    () =>
      filterIncidentsNearRoutes(seoulIncidents?.incidents ?? [], seoulRouteLines).map(
        (hit) => hit.incident,
      ),
    [seoulIncidents, seoulRouteLines],
  );
  // 고속도로 돌발 배지 — 실시간(SMS)은 현재 노선 상·하행 경로 300m 이내, 공사는 이 노선이 지나는 구간만
  const exIncidentList = useMemo(
    () => filterExIncidentsForRoute(exIncidents?.items ?? [], route, seoulRouteLines),
    [exIncidents, route, seoulRouteLines],
  );

  const isNavigating = progress.mode !== 'idle' && progress.position !== null;
  const currentStop =
    progress.currentIndex !== null ? navStops[progress.currentIndex] : null;
  const nextStop = progress.nextIndex !== null ? navStops[progress.nextIndex] : null;
  const turnInfo = turnsOn ? nextTurnInfo(navRoute, progress.routeDistanceM) : null;
  const cameraInfo = camerasOn ? nextCameraInfo(cameraData, progress.routeDistanceM) : null;
  // CCTV 바로가기: 한 정류장(확대)이 아니라 해당 노선 전체가 한 화면에 보이는 네이버 지도로 연다.
  // (PC=CCTV 레이어 ON + 전체 노선 줌, 모바일=m.map 노선 지도 펼침 #mapExtend)
  const cctvUrl = buildNaverRouteCctvUrl(route);

  // ===== 반대편 교행 차량 (실시간 GPS 내비 중 · 우리 회사 4개 노선 전체) =====
  // 내 노선뿐 아니라 9500·1000·1400·1500번 전 노선의 운행 중 차량을 배차표 기준 추정 위치로 계산해,
  // 내 진행 방향 기준 앞쪽 1km 이내에서 마주 오는 차량(같은 노선은 반대 방향, 다른 노선은 방향 벡터 반대)을 고른다.
  // 본인 차량·본인 이름은 제외하고, 토글 OFF 이면 계산하지 않는다.
  const oncomingRouteGroups = useMemo<OncomingRouteGroup[]>(
    () =>
      ROUTE_NAMES.map((rn) => {
        const rd = ROUTES[rn];
        const tripsToday = rn === route ? todayTrips : collectRouteTrips(todayDay, rn);
        const tripsPrev = rn === route ? prevTrips : collectRouteTrips(prevDay, rn);
        return {
          route: rn,
          upStops: rd.upStops,
          downStops: rd.downStops,
          // 내 노선이 실시간 BIS 모드면 그 노선만 실시간 GPS 위치로 교행을 판정한다(나머지 노선은 시간표 추정)
          buses:
            rn === route && isLiveBis
              ? liveActiveBuses
              : collectActiveBuses(tripsToday, nowMinutes, rd.upStops, rd.downStops, tripsPrev),
        };
      }),
    [todayDay, prevDay, nowMinutes, route, todayTrips, prevTrips, isLiveBis, liveActiveBuses],
  );

  const oncomingBus = useMemo<OncomingBus | null>(() => {
    if (!oncomingOn || progress.mode !== 'gps' || !progress.position) return null;
    return findOncomingBus({
      route,
      direction,
      position: progress.position,
      routes: oncomingRouteGroups,
      overlaps: oncomingOverlaps,
      myPolyline: navRoute?.polyline ?? null,
      myName: profile?.name ?? '',
      myCar,
    });
  }, [
    oncomingOn,
    progress.mode,
    progress.position,
    route,
    direction,
    oncomingRouteGroups,
    oncomingOverlaps,
    navRoute,
    profile?.name,
    myCar,
  ]);

  // ===== 9500번 양재꽃시장 회차 감지 (GPS 회차지 350m 이내 · 시간 기준 복귀 구간) =====
  const turnaroundTrips =
    route === TURNAROUND_ROUTE
      ? getDriverTurnaroundTrips(todayDay, route, driverToday?.type, profile?.name ?? '')
      : [];
  const turnaroundTripForNow = activeTurnaroundTrip(
    turnaroundTrips,
    now.getHours() * 60 + now.getMinutes(),
  );
  const turnaroundNow = resolveDriverTurnaround(
    driverToday,
    todayDay,
    profile?.name ?? '',
    now,
    turnaroundFlags,
  );
  const gpsAtTurnaround =
    route === TURNAROUND_ROUTE && isNavigating && isAtYangjaeTurnaround(progress.position);
  // GPS 내비 중 부평역 기점(반경 350m) 진입 감지 → 하행 안내를 상행으로 자동 전환
  const gpsAtBupyeong =
    route === TURNAROUND_ROUTE && isNavigating && isAtBupyeongOrigin(progress.position);
  const turnaroundPassedNow = Boolean(
    driverToday &&
      turnaroundTripForNow &&
      isTurnaroundPassed(turnaroundFlags, driverToday.key, turnaroundTripForNow.key),
  );
  // 상행(부평→양재) 안내 중 회차지에 닿았거나 복귀 시간대이면 양재 출발·하행 원탭 전환 버튼을 보여 준다.
  const showTurnaroundSwitch =
    route === TURNAROUND_ROUTE &&
    direction === 'up' &&
    (gpsAtTurnaround || turnaroundNow.active || turnaroundPassedNow);

  // ===== 회차 완료 이벤트 → 정류장 안내 상행→하행 자동 전환 =====
  // 이벤트 = GPS 양재꽃시장 350m 진입/통과 또는 시간 기준 양재 출발(복귀) 구간에 들어선 회차.
  // 회차가 끝나면(부평 도착 시각 이후) 이벤트는 종료된다.
  const turnaroundTripOpen = Boolean(
    turnaroundTripForNow &&
      now.getHours() * 60 + now.getMinutes() < turnaroundTripForNow.endMin,
  );
  const turnaroundEventTripKey =
    turnaroundNow.active && turnaroundNow.trip
      ? turnaroundNow.trip.key
      : (gpsAtTurnaround || turnaroundPassedNow) && turnaroundTripOpen && turnaroundTripForNow
        ? turnaroundTripForNow.key
        : null;
  const turnaroundEventKey =
    route === TURNAROUND_ROUTE && driverToday && turnaroundEventTripKey
      ? `${driverToday.key}|${turnaroundEventTripKey}`
      : null;
  const showAutoDownChip =
    route === TURNAROUND_ROUTE && direction === 'down' && Boolean(turnaroundEventKey);
  const autoDownChipText =
    autoDirStateRef.current.mode === 'auto' ? '🔄 회차 완료 · 하행 자동 전환됨' : '🔄 회차 완료 · 하행';

  // GPS 내비 중 회차지 반경 350m 안에 들어오면 그 날짜·회차의 회차 완료 플래그를 저장한다.
  useEffect(() => {
    if (!gpsAtTurnaround || !driverToday || !turnaroundTripForNow) return;
    if (isTurnaroundPassed(turnaroundFlags, driverToday.key, turnaroundTripForNow.key)) return;
    setTurnaroundFlags(markTurnaroundPassed(driverToday.key, turnaroundTripForNow.key));
  }, [gpsAtTurnaround, driverToday, turnaroundTripForNow, turnaroundFlags]);

  // 회차 자동 전환·회차지 통과 후 방향이 하행/상행으로 바뀌었을 때:
  // GPS 내비를 쓰고 있었다면 새 방향 안내를 끊기지 않게 이어서 시작한다.
  useEffect(() => {
    if (!restartGpsPending) return;
    setRestartGpsPending(false);
    resetVoiceLog();
    resetTerminusAutoStop();
    startGps();
    if (voiceOn) {
      speakKorean(
        `${route} ${direction === 'up' ? '상행' : '하행'} 실시간 안내를 시작합니다.`,
        true,
      );
      const log = voiceRef.current;
      log.lastSpokenAt = Date.now();
      log.lastPriority = voicePriority('start');
    }
  }, [restartGpsPending, direction, route, voiceOn, startGps]);

  // 회차 완료 이벤트가 새로 생기면( false → true ) 방향을 자동으로 하행으로 전환한다.
  // - 사용자가 직접 상행/하행 버튼을 누른 선택은 바로 되돌리지 않는다.
  // - 회차 전(이벤트 없음)이고 자동으로 바뀐 하행이면 기본 상행으로 되돌린다.
  // - GPS 내비 중이었다면 새 방향으로 내비를 이어서 다시 시작한다.
  useEffect(() => {
    const cur = autoDirStateRef.current;
    const decision = decideTurnaroundAutoDirection({
      state: { ...cur, direction },
      eventKey: turnaroundEventKey,
      isTurnaroundRoute: route === TURNAROUND_ROUTE,
      isNavigating: progress.mode === 'gps',
    });
    autoDirStateRef.current = decision.state;
    if (!decision.nextDirection) return;
    changeDirection(decision.nextDirection);
    if (decision.restartGps) setRestartGpsPending(true);
    else if (decision.autoSwitchedToDown)
      notify('회차 완료 · 하행(양재→부평) 안내로 자동 전환했어요.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, turnaroundEventKey, direction, progress.mode, notify]);

  // 부평역 기점 반경 350m 로 새로 들어오면(하행 안내 중) 상행(부평→양재)으로 자동 전환한다.
  useEffect(() => {
    const decision = decideBupyeongAutoUp({
      route,
      direction,
      isNavigating,
      atBupyeong: gpsAtBupyeong,
      wasInside: bupyeongInsideRef.current,
    });
    bupyeongInsideRef.current = decision.inside;
    if (!decision.switchTo) return;
    // 하행 종점 자동 종료가 예약된 뒤에는 상행 자동 전환·재시작으로 내비를 되살리지 않는다
    if (terminusArmRef.current) return;
    autoDirStateRef.current = {
      direction: 'up',
      mode: 'auto',
      autoEvent: null,
      manualEvent: null,
    };
    changeDirection('up');
    notify('부평역 도착 · 상행(부평→양재) 안내로 자동 전환했어요.');
    if (isNavigating) setRestartGpsPending(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, direction, isNavigating, gpsAtBupyeong]);

  // 실제 주행 방향 보정: 직전 GPS 위치 → 현재 위치 이동을 상·하행 폴리라인 진행 방향과 대조해
  // 반대 방향 주행이 연속 4회·10초·150m 이상 확인되면 실제 방향으로 자동 전환한다.
  // (수동 선택·회차 이벤트 이력과 무관하게 실제 주행이 우선 · 정지/회전 직전 튐은 히스테리시스로 차단)
  useEffect(() => {
    const decision = decideTravelDirectionSwitch({
      current: direction,
      isNavigating: progress.mode === 'gps',
      prev: lastTravelPosRef.current,
      curr: progress.position,
      upPolyline: dirPolylines.up,
      downPolyline: dirPolylines.down,
      nowMs: Date.now(),
      state: travelDirStateRef.current,
    });
    lastTravelPosRef.current =
      progress.mode === 'gps' && progress.position ? { ...progress.position } : null;
    travelDirStateRef.current = decision.state;
    if (!decision.switchTo) return;
    autoDirStateRef.current = {
      ...autoDirStateRef.current,
      direction: decision.switchTo,
      mode: 'manual',
      manualEvent: turnaroundEventKey ?? MANUAL_BEFORE_EVENT,
    };
    changeDirection(decision.switchTo);
    notify(
      `실제 주행 방향에 맞춰 ${decision.switchTo === 'up' ? '상행(부평→양재)' : '하행(양재→부평)'} 안내로 자동 전환했어요.`,
    );
    if (progress.mode === 'gps') setRestartGpsPending(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.position, progress.mode, direction, dirPolylines, route, notify]);

  // 사용자가 상행/하행 버튼을 직접 누른 경우: 그 선택을 기록해 자동 전환이 덮지 않게 한다.
  // (다음 새 회차 이벤트가 생기면 그때는 다시 자동 전환된다.)
  const selectDirectionManually = (next: 'up' | 'down') => {
    const wasNavigating = progress.mode === 'gps';
    autoDirStateRef.current = manualDirectionState(
      { ...autoDirStateRef.current, direction },
      next,
      turnaroundEventKey,
    );
    if (next !== direction) {
      travelDirStateRef.current = { ...INITIAL_TRAVEL_DIRECTION_STATE };
      lastTravelPosRef.current = null;
      changeDirection(next);
      // GPS 내비 중이었다면 새 방향으로 안내·음성·턴바이트턴·카메라를 이어서 다시 시작한다.
      if (wasNavigating) setRestartGpsPending(true);
    } else {
      setNow(new Date()); // 칩 문구(자동/수동) 갱신용 렌더
    }
  };

  // 회차지에서 양재 출발(하행)로 원탭 전환: 방향을 하행으로 바꾸고 회차 완료를 기록한다.
  const switchToDownFromTurnaround = () => {
    if (turnaroundEventKey) {
      autoDirStateRef.current = {
        ...autoDirStateRef.current,
        direction: 'down',
        mode: 'manual',
        autoEvent: turnaroundEventKey,
        manualEvent: turnaroundEventKey,
      };
    }
    if (direction !== 'down') {
      changeDirection('down');
    }
    if (driverToday && turnaroundTripForNow) {
      setTurnaroundFlags(markTurnaroundPassed(driverToday.key, turnaroundTripForNow.key));
    }
    if (progress.mode === 'gps') {
      setRestartGpsPending(true);
    } else {
      notify('양재 출발 · 하행 안내로 전환했어요.');
    }
  };

  // 내비 시작: 사용자 탭 이벤트 안에서 바로 첫 음성을 읽어 모바일 브라우저의 음성 잠금을 푼다.
  const handleStartGps = () => {
    resetVoiceLog();
    resetTerminusAutoStop();
    saveNav(route, direction);
    startGps();
    if (voiceOn) {
      speakKorean(
        `${route} ${direction === 'up' ? '상행' : '하행'} 실시간 안내를 시작합니다.`,
        true,
      );
      const log = voiceRef.current;
      log.lastSpokenAt = Date.now();
      log.lastPriority = voicePriority('start');
    }
  };

  const handleStopGps = () => {
    resetTerminusAutoStop();
    stop();
    clearSavedNav();
    cancelSpeech();
    resetVoiceLog();
  };

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    saveVoiceEnabled(next);
    if (!next) cancelSpeech();
  };

  const toggleTurns = () => {
    const next = !turnsOn;
    setTurnsOn(next);
    saveTurnsEnabled(next);
    if (!next) cancelSpeech();
  };

  const toggleCameras = () => {
    const next = !camerasOn;
    setCamerasOn(next);
    saveCamerasEnabled(next);
    if (!next) cancelSpeech();
  };

  const toggleOncoming = () => {
    const next = !oncomingOn;
    setOncomingOn(next);
    saveOncomingEnabled(next);
    if (!next) cancelSpeech();
  };

  // 화면을 떠나면 진행 중인 음성 안내를 멈추고 종점 자동 종료 예약도 정리한다.
  useEffect(
    () => () => {
      cancelSpeech();
      clearTerminusStopTimer();
    },
    [],
  );

  // ===== 하행 종점 도착 감지 → 종점 안내 음성 뒤 내비 자동 종료 예약 =====
  // - 하행(direction === 'down')에서 종점 도착 전환 엣지일 때만 1회 예약한다(상행 양재 회차지는 제외).
  // - 종점 근처에서 수동으로 다시 시작한 경우에는 도착 전환 엣지가 없어 바로 종료되지 않는다.
  // - 음성 안내 effect 보다 먼저 선언해 같은 렌더에서 먼저 예약하고, 종점 안내를 실제로 읽으면
  //   voice effect 가 onend·안전 타임아웃 기준으로 예약을 다시 잡는다.
  useEffect(() => {
    const decision = decideTerminusAutoStop({
      direction,
      isNavigating: progress.mode === 'gps',
      hasPosition: progress.position !== null,
      isAtLastStop: progress.isAtLastStop,
      state: terminusAutoStopRef.current,
    });
    terminusAutoStopRef.current = decision.state;
    if (!decision.trigger) return;
    terminusArmRef.current = true;
    scheduleTerminusStop(TERMINUS_STOP_GRACE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, progress.mode, progress.position, progress.isAtLastStop]);

  // ===== 실시간 내비 음성 안내 (2단계 거리 · 6초 쿨다운) =====
  // - 회전·갈림길·정류장 500m → 잠시 후(300m 이내) / 단속카메라 300m 전 → 잠시 후, 각 단계당 1회.
  // - 미정차·경유 구간은 안내하지 않는다 (planStopVoice 가 실정차 정류장만 계산).
  // - 직전 발화 후 6초 동안은 같은 우선순위 이하 안내를 건너뛰고(지연하지 않음),
  //   카메라·갈림길 '잠시 후' 같은 안전 직결 고우선순위만 통과한다.
  useEffect(() => {
    if (!voiceOn || !speechSupported) return;
    if (progress.mode !== 'gps' || !progress.position) return;
    if (progress.currentIndex === null) return;
    const log = voiceRef.current;
    if (log.finished) return;

    const position = progress.position;
    const anchorActual = progress.currentIndex;

    // 1) 종점 도착
    if (progress.isAtLastStop && currentStop) {
      if (!log.arrived.has(anchorActual)) {
        log.arrived.add(anchorActual);
        log.finished = true;
        const laneWord = stopLaneWord(currentStop.lane);
        const arrivalText = `종점 ${cleanStopName(currentStop.name)}${laneWord ? `, ${laneWord}` : ''}에 도착했습니다. 안내를 종료합니다.`;
        const nowMs = Date.now();
        const arrivalRes = filterVoiceQueue(
          [voiceUtterance('arrival', arrivalText)],
          { lastSpokenAt: log.lastSpokenAt, lastPriority: log.lastPriority },
          nowMs,
        );
        if (arrivalRes.speak.length > 0) {
          log.lastSpokenAt = nowMs;
          log.lastPriority = arrivalRes.speak[0].priority;
          // 하행 종점 자동 종료: 안내 음성이 끝난 뒤(또는 안전 타임아웃) 내비를 종료한다
          const autoStopArmed = direction === 'down' && terminusArmRef.current;
          if (autoStopArmed) scheduleTerminusStop(TERMINUS_SPEECH_SAFETY_MS);
          const spoke = speakKorean(
            arrivalText,
            true,
            autoStopArmed ? () => scheduleTerminusStop(TERMINUS_SPEECH_TAIL_MS) : undefined,
          );
          if (autoStopArmed && !spoke) scheduleTerminusStop(TERMINUS_STOP_GRACE_MS);
        }
      }
      return;
    }

    // 2) 2단계 거리 안내 — 실정차 정류장만 (500m → 잠시 후).
    //    미정차·경유 구간(isPassThrough)은 planStopVoice 가 걸러 어떤 음성도 내지 않는다.
    const stopPlan = planStopVoice(voiceStops, { position, anchorActual }, log);

    // 3) 사전 생성 경로의 회전·분기 안내 + 고정식 단속카메라 안내 (2단계)
    const guidance = collectGuidanceTriggers({
      route: navRoute,
      cameras: cameraData,
      progressM: progress.routeDistanceM,
      turnsOn,
      camerasOn,
      announced: log.announced,
    });
    // 회전·갈림길·카메라 키는 실제로 발화된 뒤(쿨다운·3건 제한 통과 후)에만 announced 에 등록한다.
    // 미리 등록하면 6초 쿨다운에 걸린 단계가 다시 안내되지 않고 영구 누락된다.

    // 4) 반대편 교행 차량 안내 (토글 ON · 내 앞쪽 1km 이내 · 한 번 만날 때 1회)
    const oncomingNote = oncomingOn
      ? buildOncomingAnnouncement(oncomingBus, todayKeyStr, log.oncoming)
      : null;
    // 이번 틱에 안내 후보로 삼았으면 쿨다운으로 건너뛰더라도 다시 안내하지 않는다(지연 발화 방지)
    if (oncomingNote) log.oncoming.add(oncomingNote.key);

    // 5) 우선순위 순서(카메라 → 회전 → 교행 → 정류장)로 후보를 모아 6초 쿨다운을 적용한다.
    const items: VoiceUtterance[] = [];
    guidance.forEach((t) => {
      const kind = t.kind === 'camera' ? 'camera' : t.fork ? 'fork' : 'turn';
      items.push({ ...voiceUtterance(kind, t.text, t.stage), key: t.key });
    });
    if (oncomingNote) items.push(voiceUtterance('oncoming', oncomingNote.text));
    stopPlan.stageMessages.forEach((text) => items.push(voiceUtterance('stop', text)));

    const nowMs = Date.now();
    const { speak } = filterVoiceQueue(
      items,
      { lastSpokenAt: log.lastSpokenAt, lastPriority: log.lastPriority },
      nowMs,
    );
    const spoken = speak.slice(0, 3);
    if (spoken.length > 0) {
      log.lastSpokenAt = nowMs;
      log.lastPriority = spoken.reduce((max, item) => Math.max(max, item.priority), -1);
      spoken.forEach((item, i) => {
        if (item.key) log.announced.add(item.key);
        speakKorean(item.text, i === 0);
      });
    }
    // 6초 쿨다운·3건 제한으로 이번 틱에 읽지 못한 정류장 안내는 기록을 되돌려 다음 틱에 다시 안내한다
    // (같은 자리의 단속카메라 안내가 정류장 안내를 삼키지 않도록)
    if (stopPlan.stageMessages.length > 0) {
      const spokenTexts = new Set(spoken.map((item) => item.text));
      const missed = stopPlan.stageMessages.filter((text) => !spokenTexts.has(text));
      if (missed.length > 0) rollbackStopVoice(log, voiceStops, missed);
    }
  }, [
    progress,
    voiceOn,
    speechSupported,
    direction,
    currentStop,
    voiceStops,
    navRoute,
    cameraData,
    turnsOn,
    camerasOn,
    oncomingOn,
    oncomingBus,
    todayKeyStr,
  ]);

  return (
    <>
      <div className="chip-row">
        {ROUTE_DISPLAY_ORDER.map((name) => (
          <button
            key={name}
            type="button"
            className={`chip${route === name ? ' active' : ''}`}
            onClick={() => changeRoute(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {/* 노선·내비: 사고·공사 배너(위) → 인앱 GPS 내비 (외부 노선도 지도 열기 버튼은 2027-01-02 v47 제거) */}
      {seoulIncidentList.length > 0 && (
        <div className="seoul-banner-wrap">
          <button
            type="button"
            className={`seoul-banner${seoulIncidentsOpen ? ' open' : ''}`}
            aria-expanded={seoulIncidentsOpen}
            aria-label={`서울 돌발 ${seoulIncidentList.length}건 ${seoulIncidentsOpen ? '접기' : '자세히 보기'}`}
            onClick={() => setSeoulIncidentsOpen((open) => !open)}
          >
            <span className="seoul-banner-text">{incidentBannerText(seoulIncidentList)}</span>
            <span className="seoul-banner-caret" aria-hidden="true">
              {seoulIncidentsOpen ? '▲' : '▼'}
            </span>
          </button>
          {seoulIncidentsOpen && (
            <ul className="seoul-incident-list seoul-banner-list">
              {seoulIncidentList.map((incident) => (
                <li key={incident.id} className="seoul-incident-item">
                  <span className="tag tag-amber seoul-incident-type">{incident.typeLabel}</span>
                  <span className="seoul-incident-title">{incident.title}</span>
                  {incident.expectedEndAt && (
                    <span className="seoul-incident-end">
                      {formatIncidentEnd(incident.expectedEndAt, now)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {exIncidentList.length > 0 && (
        <div className="seoul-banner-wrap ex-banner-wrap">
          <button
            type="button"
            className={`seoul-banner ex-banner is-${exIncidentChipSeverity(exIncidentList)}${exIncidentsOpen ? ' open' : ''}`}
            aria-expanded={exIncidentsOpen}
            aria-label={`고속도로 사고·공사 ${exIncidentList.length}건 ${exIncidentsOpen ? '접기' : '자세히 보기'}`}
            onClick={() => setExIncidentsOpen((open) => !open)}
          >
            <span className="seoul-banner-text">{exIncidentBannerText(exIncidentList)}</span>
            <span className="seoul-banner-caret" aria-hidden="true">
              {exIncidentsOpen ? '▲' : '▼'}
            </span>
          </button>
          {exIncidentsOpen && (
            <ul className="seoul-incident-list seoul-banner-list">
              {exIncidentList.map((incident) => (
                <li key={incident.id} className="seoul-incident-item">
                  <span className="tag tag-amber seoul-incident-type">{incident.typeLabel}</span>
                  <span className="seoul-incident-title">{exIncidentSummary(incident)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <section className="card card-nav">
        <div className="section-head">
          <h2>{route} 노선·내비</h2>
          <span className="tag tag-neutral">{data.origin} ↔ {data.terminus}</span>
        </div>

        {progress.mode !== 'idle' ? (
          <div className="nav-live">
            <div className="nav-live-top">
              <span className="tag tag-green">실시간 GPS 내비</span>
              {progress.accuracy !== null && (
                <span className="count">±{Math.round(progress.accuracy)}m</span>
              )}
            </div>

            {isNavigating ? (
              <>
                <div className="nav-next-line">
                  <div className="nav-next-main">
                    <div className="nav-next-label">
                      {progress.isAtLastStop ? '종점 도착' : '다음 정류장'}
                    </div>
                    <div
                      className={`nav-next-name ${stopLaneClass(
                        (progress.isAtLastStop ? currentStop : nextStop)?.lane,
                      )}`}
                    >
                      {progress.isAtLastStop
                        ? stopLabel(currentStop) || '종점'
                        : stopLabel(nextStop) || '위치 확인 중…'}
                    </div>
                  </div>
                  <div className="nav-next-meta">
                    {progress.distanceToNextM !== null
                      ? `${formatDistance(progress.distanceToNextM)} · 약 ${estimateMinutes(progress.distanceToNextM)}분`
                      : '도착'}
                  </div>
                </div>
                <div className="nav-current-line">
                  현재{' '}
                  <span className={stopLaneClass(currentStop?.lane)}>
                    {stopLabel(currentStop) || '-'}
                  </span>
                </div>
                {oncomingBus && oncomingBus.source === 'bis' ? (
                  <div
                    className="nav-oncoming-chip"
                    role="status"
                    aria-live="polite"
                    title="실시간 BIS(GPS) 위치 기준"
                  >
                    <span className="nav-oncoming-text">{oncomingChipText(oncomingBus)}</span>
                    <span className="tag tag-live nav-oncoming-badge">실시간 BIS</span>
                  </div>
                ) : oncomingBus ? (
                  <div
                    className="nav-oncoming-chip"
                    role="status"
                    aria-live="polite"
                    title="배차 시간표 기준 위치 추정 · 실시간 BIS 연동 전"
                  >
                    <span className="nav-oncoming-text">{oncomingChipText(oncomingBus)}</span>
                    <span className="tag tag-neutral nav-oncoming-badge">추정</span>
                  </div>
                ) : null}
                {(cameraInfo || turnInfo) && (
                  <div className="nav-guide-card" role="status" aria-live="polite">
                    {cameraInfo && (
                      <div className="nav-guide-row">
                        <span className="nav-guide-icon" aria-hidden="true">📷</span>
                        <div className="nav-guide-body">
                          <div className="nav-guide-title">
                            {formatDistance(cameraInfo.distanceM)} · {cameraInfo.title}
                          </div>
                        </div>
                      </div>
                    )}
                    {turnInfo && (
                      <div className="nav-guide-row">
                        <span className="nav-guide-icon" aria-hidden="true">🧭</span>
                        <div className="nav-guide-body">
                          <div className="nav-guide-title">
                            {formatDistance(turnInfo.distanceM)} · {turnInfo.title}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {signalSnapshot && (
                  <div
                    className="nav-signal-badge"
                    role="status"
                    aria-live="off"
                    title={signalBadgeTitle(signalSnapshot)}
                  >
                    {signalBadgeParts(signalSnapshot).map((part) => (
                      <span key={part.kind} className={`nav-signal-chip is-${part.state}`}>
                        {part.text}
                      </span>
                    ))}
                    <span className="nav-signal-note">참고용</span>
                  </div>
                )}
              </>
            ) : (
              <p className="nav-waiting">GPS 확인 중…</p>
            )}
          </div>
        ) : progress.gpsError ? (
          <p className="form-error">
            <Icon name="alert" size={16} /> {progress.gpsError}
          </p>
        ) : null}

        {showTurnaroundSwitch && (
          <div className="turnaround-box" role="status">
            <div className="turnaround-box-title">🔄 양재꽃시장 회차지</div>
            <p className="caption">
              {gpsAtTurnaround
                ? '회차지 도착 — 양재 출발(하행)로 전환'
                : turnaroundNow.active
                  ? `양재 출발 시간대${turnaroundNow.trip ? ` (${turnaroundNow.trip.label} ${turnaroundNow.trip.yangjaeDep})` : ''} — 하행으로 전환`
                  : '회차지 통과 — 하행으로 전환'}
            </p>
            <button
              type="button"
              className="btn turnaround-switch-btn"
              onClick={switchToDownFromTurnaround}
            >
              🔄 양재 출발 · 하행으로 전환
            </button>
          </div>
        )}

        {showAutoDownChip && (
          <div className="turnaround-done-chip" role="status">
            {autoDownChipText}
          </div>
        )}

        <div className="action-pair">
          {progress.mode === 'gps' ? (
            <button type="button" className="btn btn-red" onClick={handleStopGps}>
              <Icon name="stop" size={15} /> GPS 내비 종료
            </button>
          ) : (
            <button type="button" className="btn btn-key" onClick={handleStartGps}>
              <Icon name="navigation" size={16} /> 실시간 GPS 내비 시작
            </button>
          )}
        </div>

        <div className="nav-dir-seg" role="group" aria-label="운행 방향 수동 전환">
          <button
            type="button"
            className={`nav-dir-btn${direction === 'up' ? ' active' : ''}`}
            aria-pressed={direction === 'up'}
            title={`상행 · ${data.upDirection}`}
            onClick={() => selectDirectionManually('up')}
          >
            상행
          </button>
          <button
            type="button"
            className={`nav-dir-btn${direction === 'down' ? ' active' : ''}`}
            aria-pressed={direction === 'down'}
            title={`하행 · ${data.downDirection}`}
            onClick={() => selectDirectionManually('down')}
          >
            하행
          </button>
        </div>

        <div className="nav-toggle-row">
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${voiceOn && speechSupported ? ' on' : ''}`}
            onClick={toggleVoice}
            disabled={!speechSupported}
            aria-pressed={voiceOn && speechSupported}
            aria-label={speechSupported ? `음성 ${voiceOn ? 'ON' : 'OFF'}` : '음성 미지원'}
          >
            {!speechSupported ? '🔇 음성' : voiceOn ? '🔊 음성' : '🔇 음성'}
          </button>
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${turnsOn ? ' on' : ''}`}
            onClick={toggleTurns}
            aria-pressed={turnsOn}
            aria-label={`회전 안내 ${turnsOn ? 'ON' : 'OFF'}`}
          >
            🧭 회전
          </button>
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${camerasOn ? ' on' : ''}`}
            onClick={toggleCameras}
            aria-pressed={camerasOn}
            aria-label={`단속카메라 안내 ${camerasOn ? 'ON' : 'OFF'}`}
          >
            📷 카메라
          </button>
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${oncomingOn ? ' on' : ''}`}
            onClick={toggleOncoming}
            aria-pressed={oncomingOn}
            aria-label={`반대편 교행 안내 ${oncomingOn ? 'ON' : 'OFF'}`}
          >
            🤝 교행
          </button>
        </div>

        {navDataError && (
          <p className="caption" style={{ marginTop: 6 }}>
            {navDataError}
          </p>
        )}
      </section>

      {/* 실제 정류장 목록 (상행/하행) */}
      <section className="card">
        <div className="section-head">
          <h2>정류장 안내</h2>
          <span className="count">
            {direction === 'up' ? '상행' : '하행'} · 전체 {rows.length}개 (정차 {actualCount} ·
            미정차 {nonStopCount}
            {virtualCount > 0 ? ` · 가상 ${virtualCount}` : ''})
          </span>
        </div>

        {cctvUrl && (
          <div className="cctv-row">
            <a
              className="cctv-btn"
              href={cctvUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${route} 전체 노선 네이버 지도 CCTV 열기`}
              onClick={(e) => {
                openNaverLink(e, buildNaverRouteCctvUrl(route));
                notify(`네이버 지도에서 ${route} 전체 노선을 엽니다. 지도에서 CCTV를 확인하세요.`);
              }}
            >
              <span aria-hidden="true">🎥</span> 전체 노선 · CCTV
              <Icon name="external" size={12} />
            </a>
            <span className="cctv-where">{route} 전체 노선</span>
          </div>
        )}

        <div className="direction-seg" role="tablist" aria-label="운행 방향">
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'up'}
            className={`dir-btn${direction === 'up' ? ' active' : ''}`}
            onClick={() => selectDirectionManually('up')}
          >
            <span className="dir-tag">상행</span>
            <span className="dir-text">{data.upDirection}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'down'}
            className={`dir-btn${direction === 'down' ? ' active' : ''}`}
            onClick={() => selectDirectionManually('down')}
          >
            <span className="dir-tag">하행</span>
            <span className="dir-text">{data.downDirection}</span>
          </button>
        </div>

        {showTurnaroundSwitch && (
          <button
            type="button"
            className="btn turnaround-switch-btn"
            style={{ marginBottom: 12 }}
            onClick={switchToDownFromTurnaround}
          >
            🔄 양재 출발 · 하행으로 전환
          </button>
        )}

        {showAutoDownChip && (
          <div className="turnaround-done-chip inline" role="status">
            {autoDownChipText}
          </div>
        )}

        {/* 운행 차량 위치 출처 — 실시간 BIS(GPS) 또는 시간표 추정 */}
        <div className="bus-source-row">
          {isLiveBis ? (
            <span className="tag tag-live bus-source-chip">🚌 {BIS_LIVE_SOURCE_NOTICE}</span>
          ) : (
            <span className="tag tag-neutral bus-source-chip">{BUS_SOURCE_NOTICE}</span>
          )}
        </div>
        <div
          className={`bus-status${activeBuses.length === 0 ? ' empty' : ''}`}
          role="status"
        >
          {activeBuses.length > 0 ? (
            <span>
              지금 운행 중인 차량 {activeBuses.length}대 · 상행 {upBusCount} · 하행 {downBusCount}
            </span>
          ) : (
            <span>현재 시각 운행 중인 차량 없음</span>
          )}
        </div>

        <div className="stop-legend">
          <span>
            <i className="legend-dot" style={{ background: 'var(--bus-red)' }} />
            실정차 정류장 {actualCount}
          </span>
          {passCount > 0 && (
            <span>
              <i className="legend-dot legend-dot-soft" />
              미정차·가상 경유 노드 {passCount}
            </span>
          )}
        </div>

        <div className="route-list">
          {rows.map(({ node, nodeIndex, stopNo, actualIndex }) => {
            const isCurrent = actualIndex !== null && progress.currentIndex === actualIndex;
            const isPassed =
              actualIndex !== null &&
              progress.currentIndex !== null &&
              actualIndex < progress.currentIndex;
            const isNext =
              actualIndex !== null && progress.nextIndex === actualIndex && !isCurrent;
            const busList = busesByNode.get(nodeIndex) ?? [];

            if (!node.stops) {
              const kindLabel = node.kind === 'virtual' ? '(가상)' : '(미정차)';
              const displayName = node.name.replace(/\s*\((?:미정차|가상)\)\s*$/, '');
              return (
                <div
                  key={`${direction}-${node.seq}-${node.id}`}
                  className={`stop-row stop-node${busList.length > 0 ? ' has-bus' : ''}`}
                >
                  <div className="stop-rail">
                    <div className="stop-line via-line" />
                    <div className="stop-dot" />
                  </div>
                  <div className="stop-main">
                    <div className="stop-name">
                      <span className="stop-name-text">{displayName}</span>
                      {busList.map((bus) => {
                        const seatText = seatBadgeText(bus.remainSeatCnt);
                        return (
                          <span
                            key={`${bus.shift}-${bus.seq}-${bus.car}-${bus.label}`}
                            className={`tag bus-badge${isOwnBus(bus, profile?.name, myCar) ? ' mine' : ''}`}
                            title={busBadgeTitle(bus)}
                          >
                            🚌 {bus.car}
                            {seatText ? ` · ${seatText}` : ''}
                          </span>
                        );
                      })}
                    </div>
                    <div className="stop-meta">
                      정류소 {node.id} · 승하차 불가 경유 노드
                    </div>
                  </div>
                  <div className="stop-badges">
                    <span className="tag tag-soft">{kindLabel}</span>
                  </div>
                </div>
              );
            }

            const stopUrl = buildNaverStopUrl(node);
            const metaParts = [`정류소번호 ${node.id}`];
            if (node.naverId) metaParts.push(`네이버 ${node.naverId}`);
            if (node.naverName) metaParts.push(`네이버 표기 ${node.naverName}`);

            return (
              <a
                key={`${direction}-${node.seq}-${node.id}`}
                className={`stop-row stop-link${isPassed ? ' passed' : ''}`}
                href={stopUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${node.name} (정류소 ${node.id}) — 네이버 지도에서 검색`}
                onClick={(e) => openNaverLink(e, buildNaverStopUrl(node))}
              >
                <div className="stop-rail">
                  <div className="stop-line" />
                  <div className="stop-num">{stopNo}</div>
                </div>
                <div className="stop-main">
                  <div className={`stop-name ${stopLaneClass(getStopLane(route, node.id))}`}>
                    {formatStopWithLane(node.name, getStopLane(route, node.id))}
                    {isNext && <span className="tag tag-neutral">다음</span>}
                    {busList.map((bus) => {
                      const seatText = seatBadgeText(bus.remainSeatCnt);
                      return (
                        <span
                          key={`${bus.shift}-${bus.seq}-${bus.car}-${bus.label}`}
                          className={`tag bus-badge${isOwnBus(bus, profile?.name, myCar) ? ' mine' : ''}`}
                          title={busBadgeTitle(bus)}
                        >
                          🚌 {bus.car}
                          {seatText ? ` · ${seatText}` : ''}
                        </span>
                      );
                    })}
                  </div>
                  <div className="stop-meta">{metaParts.join(' · ')}</div>
                </div>
                <div className="stop-badges">
                  <span className="stop-open" aria-hidden="true">
                    <Icon name="external" size={14} />
                  </span>
                </div>
              </a>
            );
          })}
        </div>

      </section>
    </>
  );
}
