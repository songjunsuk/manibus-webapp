import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import {
  useLiveNavigation,
  type NavStop,
} from '../../hooks/useLiveNavigation';
import {
  BUS_SOURCE_NOTICE,
  collectActiveBuses,
  collectRouteTrips,
  type ActiveBus,
} from '../../lib/activeBuses';
import { buildNaverRouteUrl, buildNaverStopUrl } from '../../lib/busApi';
import { formatClockMinutes, toDateKey } from '../../lib/date';
import { estimateMinutes, formatDistance, haversineMeters } from '../../lib/geo';
import {
  cancelSpeech,
  cleanVoiceName,
  isSpeechSupported,
  loadVoiceEnabled,
  saveVoiceEnabled,
  speakKorean,
  stageAnnouncement,
  stageForDistance,
  type VoiceStage,
} from '../../lib/voice';
import { ROUTES, ROUTE_SOURCE_LABEL } from '../../data/routes';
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
  NAV_SAFETY_NOTE,
  NAV_SOURCE_NOTE,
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
import { ROUTE_NAMES, type RouteName, type RouteStop } from '../../types';

const ROUTE_SESSION_KEY = 'manibus.route';

/** 음성 안내 중복 방지 기록 (내비 시작·노선/방향 변경 때 초기화) */
interface VoiceLog {
  /** 마지막으로 "다음 정류장은 …"을 읽은 실정차 정류장 인덱스 */
  nextAnnouncedActual: number | null;
  /** 노드별로 이미 읽은 단계 (500 / 300 / soon) */
  stages: Map<number, Set<VoiceStage>>;
  /** 노드별 직전 직선거리(m) — 가까워질 때만 발화하기 위한 기록 */
  lastDist: Map<number, number>;
  /** 150m 이내 도착을 안내한 실정차 정류장 인덱스 */
  arrived: Set<number>;
  /** 회전·단속카메라 안내: 이미 읽은 (종류:번호:거리:단계) 키 */
  announced: Set<string>;
  /** 종점 도착 안내까지 끝났는지 */
  finished: boolean;
}

function emptyVoiceLog(): VoiceLog {
  return {
    nextAnnouncedActual: null,
    stages: new Map<number, Set<VoiceStage>>(),
    lastDist: new Map<number, number>(),
    arrived: new Set<number>(),
    announced: new Set<string>(),
    finished: false,
  };
}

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
  // 같은 안내를 두 번 읽지 않기 위한 기록 (내비 시작·노선/방향 변경 때 초기화)
  const voiceRef = useRef<VoiceLog>(emptyVoiceLog());
  const resetVoiceLog = () => {
    voiceRef.current = emptyVoiceLog();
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

  const data = ROUTES[route];
  const orderedNodes: RouteStop[] = direction === 'up' ? data.upStops : data.downStops;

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
  const todayTrips = useMemo(() => collectRouteTrips(todayDay, route), [todayDay, route]);
  const prevTrips = useMemo(() => collectRouteTrips(prevDay, route), [prevDay, route]);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const activeBuses = useMemo<ActiveBus[]>(
    () => collectActiveBuses(todayTrips, nowMinutes, data.upStops, data.downStops, prevTrips),
    [todayTrips, nowMinutes, prevTrips, data],
  );

  const upBusCount = activeBuses.filter((bus) => bus.direction === 'up').length;
  const downBusCount = activeBuses.filter((bus) => bus.direction === 'down').length;
  // 차량 배지는 실정차 정류장과 미정차·경유 노드 모두에 개별로 붙는다(전체 노드 인덱스 기준).
  const busesByNode = useMemo(() => {
    const map = new Map<number, ActiveBus[]>();
    activeBuses.forEach((bus) => {
      if (bus.direction !== direction) return;
      const list = map.get(bus.nodeIndex) ?? [];
      list.push(bus);
      map.set(bus.nodeIndex, list);
    });
    return map;
  }, [activeBuses, direction]);

  // GPS 내비는 실정차(stops: true) 정류장의 실제 좌표만 따라 이동합니다.
  const navStops: NavStop[] = useMemo(
    () =>
      rows
        .filter((row) => row.actualIndex !== null)
        .map(({ node }) => ({
          id: node.id,
          name: node.name,
          lat: node.lat,
          lng: node.lng,
        })),
    [rows],
  );
  /** 실정차 인덱스 → 전체 노드 인덱스 (음성 안내 시 현재 기준 노드 찾기용) */
  const nodeIndexByActual = useMemo(
    () => rows.filter((row) => row.actualIndex !== null).map((row) => row.nodeIndex),
    [rows],
  );

  // 실시간 내비 중에는 팝업·토스트·진동·브라우저 알림을 보내지 않는다.
  // 화면의 현재/다음 정류장·거리 표시와 GPS 추적을 갱신하고, 음성이 켜져 있으면 음성 안내만 읽어 준다.
  const { progress, startGps, stop } = useLiveNavigation(navStops, navRoute?.polyline ?? null);

  const changeRoute = (next: RouteName) => {
    if (next === route) return;
    stop();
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
    stop();
    cancelSpeech();
    resetVoiceLog();
    setDirection(next);
  };

  const naverRouteUrl = buildNaverRouteUrl(route);

  const isNavigating = progress.mode !== 'idle' && progress.position !== null;
  const currentStop =
    progress.currentIndex !== null ? navStops[progress.currentIndex] : null;
  const nextStop = progress.nextIndex !== null ? navStops[progress.nextIndex] : null;
  const turnInfo = turnsOn ? nextTurnInfo(navRoute, progress.routeDistanceM) : null;
  const cameraInfo = camerasOn ? nextCameraInfo(cameraData, progress.routeDistanceM) : null;
  const sourceNote = NAV_SOURCE_NOTE(cameraData?.dataDate ?? null);

  // ===== 9500번 양재꽃시장 회차 감지 (GPS 회차지 350m 이내 · 시간 기준 복귀 구간) =====
  const driverToday = (snapshot?.dispatch.myDates ?? []).find((d) => d.key === todayKeyStr);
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

  // GPS 내비 중 회차지 반경 350m 안에 들어오면 그 날짜·회차의 회차 완료 플래그를 저장한다.
  useEffect(() => {
    if (!gpsAtTurnaround || !driverToday || !turnaroundTripForNow) return;
    if (isTurnaroundPassed(turnaroundFlags, driverToday.key, turnaroundTripForNow.key)) return;
    setTurnaroundFlags(markTurnaroundPassed(driverToday.key, turnaroundTripForNow.key));
  }, [gpsAtTurnaround, driverToday, turnaroundTripForNow, turnaroundFlags]);

  // 회차지 통과 후 하행으로 전환했을 때: GPS 내비를 쓰고 있었다면 하행 안내를 이어서 시작한다.
  useEffect(() => {
    if (!restartGpsPending || direction !== 'down') return;
    setRestartGpsPending(false);
    resetVoiceLog();
    startGps();
    if (voiceOn) {
      speakKorean(`${route} 하행 실시간 안내를 시작합니다.`, true);
    }
  }, [restartGpsPending, direction, route, voiceOn, startGps]);

  // 회차지에서 양재 출발(하행)로 원탭 전환: 방향을 하행으로 바꾸고 회차 완료를 기록한다.
  const switchToDownFromTurnaround = () => {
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
    startGps();
    if (voiceOn) {
      speakKorean(
        `${route} ${direction === 'up' ? '상행' : '하행'} 실시간 안내를 시작합니다.`,
        true,
      );
    }
  };

  const handleStopGps = () => {
    stop();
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

  // 화면을 떠나면 진행 중인 음성 안내를 멈춘다.
  useEffect(() => () => cancelSpeech(), []);

  // ===== 실시간 내비 음성 안내 (3단계 거리: 500m → 300m → 잠시 후 · 각 노드·단계당 1회) =====
  useEffect(() => {
    if (!voiceOn || !speechSupported) return;
    if (progress.mode !== 'gps' || !progress.position) return;
    if (progress.currentIndex === null) return;
    const log = voiceRef.current;
    if (log.finished) return;

    const position = progress.position;
    const anchorActual = progress.currentIndex;
    const anchorNodeIndex = nodeIndexByActual[anchorActual] ?? -1;

    // 1) 종점 도착
    if (progress.isAtLastStop && currentStop) {
      if (!log.arrived.has(anchorActual)) {
        log.arrived.add(anchorActual);
        log.finished = true;
        speakKorean(`종점 ${currentStop.name}에 도착했습니다. 안내를 종료합니다.`, true);
      }
      return;
    }

    // 2) 3단계 거리 안내 — 실정차 정류장 + 미정차·경유 지점(IC/JC 등)
    const stageMessages: string[] = [];
    let arrivedNow = false;
    rows.forEach(({ node, nodeIndex, actualIndex }) => {
      const isStop = actualIndex !== null;
      if (isStop) {
        // 이미 지난 정류장은 안내하지 않음
        if (actualIndex < anchorActual) return;
        if (log.arrived.has(actualIndex)) return;
      } else {
        // 가상 정류소(BIS 위치 표시용)는 안내하지 않고, 현재 기준 정류장보다 뒤의 노드도 건너뜀
        if (node.kind === 'virtual') return;
        if (nodeIndex <= anchorNodeIndex) return;
      }

      const distance = haversineMeters(position, node);
      const prev = log.lastDist.get(nodeIndex);
      log.lastDist.set(nodeIndex, distance);
      // 멀어지는 중이면(역주행·이미 지나침) 발화하지 않음
      if (prev !== undefined && distance > prev + 10) return;

      const stage = stageForDistance(distance);
      if (!stage) return;
      const done = log.stages.get(nodeIndex) ?? new Set<VoiceStage>();
      if (done.has(stage)) return;
      done.add(stage);
      log.stages.set(nodeIndex, done);

      const name = cleanVoiceName(node.name);
      if (isStop && actualIndex !== null) {
        if (stage === 'soon') {
          log.arrived.add(actualIndex);
          arrivedNow = true;
        }
        stageMessages.push(stageAnnouncement(name, 'stop', stage));
      } else {
        // 미정차·경유 지점: 좌·우회전 추측 없이 "구간을 통과합니다"만 안내
        stageMessages.push(stageAnnouncement(name, 'waypoint', stage));
      }
    });

    // 3) 다음 실정차 정류장이 바뀔 때 (이미 지난 정류장은 다시 안내하지 않음)
    let nextMessage: string | null = null;
    if (
      nextStop &&
      progress.nextIndex !== null &&
      log.nextAnnouncedActual !== progress.nextIndex &&
      !log.arrived.has(progress.nextIndex)
    ) {
      log.nextAnnouncedActual = progress.nextIndex;
      nextMessage = `다음 정류장은 ${nextStop.name}입니다.`;
    }

    // 4) 사전 생성 경로의 회전·분기 안내 + 고정식 단속카메라 안내 (500m → 300m → 잠시 후)
    const guidance = collectGuidanceTriggers({
      route: navRoute,
      cameras: cameraData,
      progressM: progress.routeDistanceM,
      turnsOn,
      camerasOn,
      announced: log.announced,
    });
    guidance.forEach((t) => log.announced.add(t.key));
    const cameraMessages = guidance.filter((t) => t.kind === 'camera').map((t) => t.text);
    const turnMessages = guidance.filter((t) => t.kind === 'turn').map((t) => t.text);

    // 우선순위: 단속카메라 → 회전 → 정류장(도착 안내 포함) · 짧은 큐(최대 3개)
    const stopMessages = arrivedNow
      ? [...stageMessages, ...(nextMessage ? [nextMessage] : [])]
      : [...(nextMessage ? [nextMessage] : []), ...stageMessages];
    const queue = [...cameraMessages, ...turnMessages, ...stopMessages];
    queue.slice(0, 3).forEach((text, i) => speakKorean(text, i === 0));
  }, [
    progress,
    voiceOn,
    speechSupported,
    currentStop,
    nextStop,
    rows,
    nodeIndexByActual,
    navRoute,
    cameraData,
    turnsOn,
    camerasOn,
  ]);

  return (
    <>
      <div className="chip-row">
        {ROUTE_NAMES.map((name) => (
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

      {/* 노선·내비: 인앱 GPS 내비(위) → 네이버 실제 노선도 버튼(아래) */}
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
                <span className="count">정확도 ±{Math.round(progress.accuracy)}m</span>
              )}
            </div>

            {isNavigating ? (
              <>
                <div className="nav-next-label">
                  {progress.isAtLastStop ? '종점 도착' : '다음 정류장'}
                </div>
                <div className="nav-next-name">
                  {progress.isAtLastStop
                    ? currentStop?.name ?? '종점'
                    : nextStop?.name ?? '위치 확인 중…'}
                </div>
                <div className="nav-live-grid">
                  <div className="stat-tile">
                    <div className="s-label">현재 정류장</div>
                    <div className="s-val small">{currentStop?.name ?? '-'}</div>
                  </div>
                  <div className="stat-tile">
                    <div className="s-label">남은 직선거리</div>
                    <div className="s-val">
                      {progress.distanceToNextM !== null
                        ? formatDistance(progress.distanceToNextM)
                        : '도착'}
                    </div>
                  </div>
                  <div className="stat-tile">
                    <div className="s-label">예상 시간</div>
                    <div className="s-val">
                      {progress.distanceToNextM !== null
                        ? `약 ${estimateMinutes(progress.distanceToNextM)}분`
                        : '도착'}
                    </div>
                  </div>
                </div>
                <p className="caption" style={{ marginTop: 8 }}>
                  직선거리 기준 예상 시간(약 28km/h, 정차·신호 미반영) · GPS 위치가 정류소 150m 이내이면 도착으로 표시합니다.
                  {speechSupported
                    ? voiceOn
                      ? ' 음성 안내가 켜져 있습니다.'
                      : ' 음성 안내가 꺼져 있습니다.'
                    : ' 이 브라우저는 음성 안내를 지원하지 않습니다.'}
                </p>
                {(turnInfo || cameraInfo) && (
                  <div className="nav-guide-card" role="status" aria-live="polite">
                    {cameraInfo && (
                      <div className="nav-guide-row">
                        <span className="nav-guide-icon" aria-hidden="true">📷</span>
                        <div className="nav-guide-body">
                          <div className="nav-guide-label">
                            단속카메라 · {formatDistance(cameraInfo.distanceM)}
                          </div>
                          <div className="nav-guide-title">{cameraInfo.title}</div>
                          <div className="nav-guide-sub">{cameraInfo.sub}</div>
                        </div>
                      </div>
                    )}
                    {turnInfo && (
                      <div className="nav-guide-row">
                        <span className="nav-guide-icon" aria-hidden="true">🧭</span>
                        <div className="nav-guide-body">
                          <div className="nav-guide-label">
                            다음 회전 · {formatDistance(turnInfo.distanceM)}
                          </div>
                          <div className="nav-guide-title">{turnInfo.title}</div>
                          <div className="nav-guide-sub">{turnInfo.sub}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <p className="caption nav-voice-note">
                  음성 안내는 500m → 300m → 잠시 후 3단계입니다. · 우선순위: 단속카메라 → 회전 → 정류장
                  {navDataError ? ` · ${navDataError}` : ''}
                </p>
              </>
            ) : (
              <p className="nav-waiting">
                현재 위치(GPS)를 확인하는 중… 위치 권한을 허용해 주세요.
              </p>
            )}
          </div>
        ) : (
          <div className="nav-idle-box">
            {progress.gpsError ? (
              <p className="form-error">
                <Icon name="alert" size={16} /> {progress.gpsError}
              </p>
            ) : (
              <>
                <p className="nav-hint">
                  <Icon name="navigation" size={16} /> 내비를 시작하면 현재 위치에서 가장 가까운
                  실정차 정류장과 다음 정류장까지 직선 거리·예상 시간·도착 여부(150m 이내)를
                  안내하고, 사전 생성한 도로 경로로 회전·분기와 고정식 단속카메라를 3단계 음성으로
                  알려드립니다. 내비 중에는 팝업·진동·알림 없이 음성 안내만 들려드립니다.
                  {!speechSupported && ' (이 브라우저는 음성 안내를 지원하지 않습니다.)'}
                </p>
                <p className="caption nav-voice-note">
                  음성 안내는 500m → 300m → 잠시 후 3단계입니다. · 우선순위: 단속카메라 → 회전 → 정류장
                  {navDataError ? ` · ${navDataError}` : ''}
                </p>
              </>
            )}
          </div>
        )}

        {showTurnaroundSwitch && (
          <div className="turnaround-box" role="status">
            <div className="turnaround-box-title">
              🔄 양재꽃시장 회차지 · 양재 출발(하행) 구간
            </div>
            <p className="caption">
              {gpsAtTurnaround
                ? '양재꽃시장 회차지 반경 350m 안에 있습니다. 양재에서 출발할 때 누르면 하행(양재→부평) 안내로 이어집니다.'
                : turnaroundNow.active
                  ? `지금은 양재 출발 시간대입니다${
                      turnaroundNow.trip
                        ? ` (${turnaroundNow.trip.label} 양재 출발 ${turnaroundNow.trip.yangjaeDep})`
                        : ''
                    }. 하행(양재→부평)으로 전환하면 회차지부터 안내합니다.`
                  : '회차지 통과가 기록되었습니다. 하행(양재→부평)으로 전환하면 회차지부터 안내합니다.'}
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
          <button
            type="button"
            className={`btn btn-fill nav-voice-btn${voiceOn && speechSupported ? ' on' : ''}`}
            onClick={toggleVoice}
            disabled={!speechSupported}
            aria-pressed={voiceOn && speechSupported}
            title={
              speechSupported
                ? '실시간 내비 음성 안내를 켜거나 끕니다.'
                : '이 브라우저는 음성 안내를 지원하지 않습니다.'
            }
          >
            {!speechSupported ? '🔇 음성 미지원' : voiceOn ? '🔊 음성 ON' : '🔇 음성 OFF'}
          </button>
        </div>

        <div className="nav-toggle-row">
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${turnsOn ? ' on' : ''}`}
            onClick={toggleTurns}
            aria-pressed={turnsOn}
            title="회전·분기 음성 안내를 켜거나 끕니다."
          >
            {turnsOn ? '🧭 회전안내 ON' : '🧭 회전안내 OFF'}
          </button>
          <button
            type="button"
            className={`btn btn-fill nav-toggle-btn${camerasOn ? ' on' : ''}`}
            onClick={toggleCameras}
            aria-pressed={camerasOn}
            title="고정식 단속카메라 음성 안내를 켜거나 끕니다."
          >
            {camerasOn ? '📷 단속카메라 ON' : '📷 단속카메라 OFF'}
          </button>
        </div>

        <p className="caption nav-source-note">
          {sourceNote}
          <br />
          {NAV_SAFETY_NOTE}
        </p>

        <div className="nav-divider" />

        <a
          className="btn btn-naver btn-block"
          href={naverRouteUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => notify(`네이버 지도에서 ${route} 버스 노선도를 엽니다.`)}
        >
          <Icon name="map-pin" size={18} />
          네이버 노선표·지도 열기
          <Icon name="external" size={15} />
        </a>
        <p className="caption">
          네이버 지도 실시간 노선도({data.routeNumber}번 · 노선 ID {data.naverBusId})로
          연결됩니다. 정류장을 누르면 해당 정류장의 네이버 지도 검색이 열려요.
        </p>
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

        <div className="direction-seg" role="tablist" aria-label="운행 방향">
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'up'}
            className={`dir-btn${direction === 'up' ? ' active' : ''}`}
            onClick={() => changeDirection('up')}
          >
            <span className="dir-tag">상행</span>
            <span className="dir-text">{data.upDirection}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'down'}
            className={`dir-btn${direction === 'down' ? ' active' : ''}`}
            onClick={() => changeDirection('down')}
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

        {/* 운행 차량 위치 추정 출처 */}
        <div className="bus-source-row">
          <span className="tag tag-neutral bus-source-chip">{BUS_SOURCE_NOTICE}</span>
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
                      {busList.map((bus) => (
                        <span
                          key={`${bus.shift}-${bus.seq}-${bus.car}-${bus.label}`}
                          className="tag bus-badge"
                          title={`${bus.driver} · ${bus.label} ${formatClockMinutes(bus.start)}~${formatClockMinutes(bus.end)} · ${bus.direction === 'up' ? '상행' : '하행'}`}
                        >
                          🚌 {bus.car} · {bus.seq}번
                        </span>
                      ))}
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
                className={`stop-row stop-link${isCurrent ? ' current' : ''}${isPassed ? ' passed' : ''}`}
                href={stopUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${node.name} (정류소 ${node.id}) — 네이버 지도에서 검색`}
              >
                <div className="stop-rail">
                  <div className="stop-line" />
                  <div className="stop-num">{stopNo}</div>
                </div>
                <div className="stop-main">
                  <div className="stop-name">
                    {node.name}
                    {isCurrent && <span className="tag tag-red">현재</span>}
                    {isNext && <span className="tag tag-neutral">다음</span>}
                    {busList.map((bus) => (
                      <span
                        key={`${bus.shift}-${bus.seq}-${bus.car}-${bus.label}`}
                        className="tag bus-badge"
                        title={`${bus.driver} · ${bus.label} ${formatClockMinutes(bus.start)}~${formatClockMinutes(bus.end)} · ${bus.direction === 'up' ? '상행' : '하행'}`}
                      >
                        🚌 {bus.car} · {bus.seq}번
                      </span>
                    ))}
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

        <p className="caption">
          정류장을 누르면 네이버 지도에서 해당 정류장 검색이 열립니다. · 정류장 목록·좌표는{' '}
          <strong>{ROUTE_SOURCE_LABEL}</strong> 기준입니다. · 운행 중 차량 배지는 오늘 배차표의 회차
          출발~종료 시각으로 위치를 추정한 것이며 실시간 BIS 연동 전입니다.
        </p>
      </section>
    </>
  );
}
