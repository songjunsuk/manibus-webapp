import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { useLiveNavigation, type NavStop } from '../../hooks/useLiveNavigation';
import {
  BUS_SOURCE_NOTICE,
  advancePreviewMinute,
  collectActiveBuses,
  collectRouteTrips,
  tripMinuteRange,
  type ActiveBus,
} from '../../lib/activeBuses';
import { buildNaverRouteUrl, buildNaverStopUrl } from '../../lib/busApi';
import { formatClockMinutes, toDateKey } from '../../lib/date';
import { estimateMinutes, formatDistance } from '../../lib/geo';
import { showLocalNotification } from '../../lib/notifications';
import { ROUTES, ROUTE_SOURCE_LABEL } from '../../data/routes';
import { ROUTE_NAMES, type RouteName, type RouteStop } from '../../types';

const ROUTE_SESSION_KEY = 'manibus.route';

interface StopRow {
  node: RouteStop;
  /** 실정차 정류장 순번 (1부터). 경유 노드는 null */
  stopNo: number | null;
  /** 내비·데모 재생용 실정차 정류장 인덱스. 경유 노드는 null */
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
  const [showPassNodes, setShowPassNodes] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [preview, setPreview] = useState<{ active: boolean; minute: number }>({
    active: false,
    minute: 0,
  });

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

  // 정류장 목록 행: 실정차 정류장은 순번(번호 원)을 매기고, 경유 노드는 번호 없이 표시
  const rows = useMemo<StopRow[]>(() => {
    let stopNo = 0;
    let actualIndex = -1;
    return orderedNodes.map((node) => {
      if (node.stops) {
        stopNo += 1;
        actualIndex += 1;
        return { node, stopNo, actualIndex };
      }
      return { node, stopNo: null, actualIndex: null };
    });
  }, [orderedNodes]);

  const actualCount = rows.filter((row) => row.actualIndex !== null).length;
  const passCount = rows.length - actualCount;

  // ===== 정류장별 운행 차량 배지 (오늘 실제 배차표의 회차 시간 기준 위치 추정) =====
  const dispatchDates = snapshot?.dispatch.dates ?? [];
  const todayKeyStr = toDateKey(now);
  const prevKeyStr = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const todayDay = dispatchDates.find((d) => d.key === todayKeyStr);
  const prevDay = dispatchDates.find((d) => d.key === prevKeyStr);
  const todayTrips = useMemo(() => collectRouteTrips(todayDay, route), [todayDay, route]);
  const prevTrips = useMemo(() => collectRouteTrips(prevDay, route), [prevDay, route]);
  // 시간표 미리보기는 오늘 배차표가 없으면 가장 최근 배차일을 사용
  const previewDay = todayDay ?? dispatchDates[dispatchDates.length - 1];
  const previewTrips = useMemo(() => collectRouteTrips(previewDay, route), [previewDay, route]);
  const previewRange = useMemo(() => tripMinuteRange(previewTrips), [previewTrips]);

  useEffect(() => {
    if (!preview.active) return undefined;
    const timer = window.setInterval(() => {
      setPreview((prev) =>
        prev.active
          ? { active: true, minute: advancePreviewMinute(prev.minute, previewTrips, 4) }
          : prev,
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [preview.active, previewTrips]);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const activeBuses = useMemo<ActiveBus[]>(() => {
    if (preview.active) {
      return collectActiveBuses(previewTrips, preview.minute, data.upStops, data.downStops, []);
    }
    return collectActiveBuses(todayTrips, nowMinutes, data.upStops, data.downStops, prevTrips);
  }, [preview.active, preview.minute, previewTrips, todayTrips, nowMinutes, prevTrips, data]);

  const upBusCount = activeBuses.filter((bus) => bus.direction === 'up').length;
  const downBusCount = activeBuses.filter((bus) => bus.direction === 'down').length;
  const busesByStop = useMemo(() => {
    const map = new Map<number, ActiveBus[]>();
    activeBuses.forEach((bus) => {
      if (bus.direction !== direction) return;
      const list = map.get(bus.stopIndex) ?? [];
      list.push(bus);
      map.set(bus.stopIndex, list);
    });
    return map;
  }, [activeBuses, direction]);

  const togglePreview = () => {
    if (preview.active) {
      setPreview({ active: false, minute: 0 });
      return;
    }
    if (!previewRange) {
      notify('오늘 이 노선의 배차표가 없어 시간표 미리보기를 열 수 없어요.');
      return;
    }
    setPreview({ active: true, minute: previewRange.min });
  };

  // GPS 내비·데모 재생은 실정차(stops: true) 정류장의 실제 좌표만 따라 이동합니다.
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

  const handleArrive = useCallback(
    (stop: NavStop) => {
      notify(`${stop.name} 정류소 도착(150m 이내)`);
      void showLocalNotification(
        '정류소 도착 안내',
        `${stop.name} 정류소 150m 이내입니다.`,
        `stop-arrive-${stop.id}`,
      );
    },
    [notify],
  );

  // 데모 재생은 전체 노선 폴리라인(경유 노드 포함)을 따라 이동하고, 거리·도착 계산은 실정차 정류장 기준입니다.
  const { progress, startGps, startSimulation, stop } = useLiveNavigation(
    navStops,
    handleArrive,
    orderedNodes,
  );

  const changeRoute = (next: RouteName) => {
    if (next === route) return;
    stop();
    setPreview({ active: false, minute: 0 });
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
    setDirection(next);
  };

  const naverRouteUrl = buildNaverRouteUrl(route);

  const isNavigating = progress.mode !== 'idle' && progress.position !== null;
  const currentStop =
    progress.currentIndex !== null ? navStops[progress.currentIndex] : null;
  const nextStop = progress.nextIndex !== null ? navStops[progress.nextIndex] : null;

  // 데모 이동 재생 중 모의 앞차·뒤차 간격 계산은 정류장별 운행 차량 배지로 대체되었습니다.
  const displayedRows = showPassNodes ? rows : rows.filter((row) => row.node.stops);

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

      {/* 노선·내비: 네이버 실제 노선도 버튼 + 인앱 GPS 내비 */}
      <section className="card card-nav">
        <div className="section-head">
          <h2>{route} 노선·내비</h2>
          <span className="tag tag-neutral">{data.origin} ↔ {data.terminus}</span>
        </div>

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

        <div className="nav-divider" />

        {progress.mode !== 'idle' ? (
          <div className="nav-live">
            <div className="nav-live-top">
              <span
                className={`tag ${progress.mode === 'gps' ? 'tag-green' : 'tag-amber'}`}
              >
                {progress.mode === 'gps' ? '실시간 GPS 내비' : '데모 이동 재생(모의 위치)'}
              </span>
              {progress.mode === 'gps' && progress.accuracy !== null && (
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
                  직선거리 기준 예상 시간(약 28km/h, 정차·신호 미반영) ·{' '}
                  {progress.mode === 'sim'
                    ? '데모 재생은 실정차 정류장의 실제 좌표를 순서대로 이동합니다.'
                    : 'GPS 위치가 정류소 150m 이내이면 도착 알림을 보냅니다.'}
                </p>
              </>
            ) : (
              <p className="nav-waiting">
                {progress.mode === 'gps'
                  ? '현재 위치(GPS)를 확인하는 중… 위치 권한을 허용해 주세요.'
                  : '데모 이동을 준비하는 중…'}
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
              <p className="nav-hint">
                <Icon name="navigation" size={16} /> 내비를 시작하면 현재 위치에서 가장 가까운
                실정차 정류장과 다음 정류장까지 직선 거리·예상 시간·도착 알림(150m 이내)을
                안내합니다.
              </p>
            )}
          </div>
        )}

        <div className="action-pair">
          {progress.mode === 'gps' ? (
            <button type="button" className="btn btn-red" onClick={stop}>
              <Icon name="stop" size={15} /> GPS 내비 종료
            </button>
          ) : (
            <button type="button" className="btn btn-key" onClick={startGps}>
              <Icon name="navigation" size={16} /> 실시간 GPS 내비 시작
            </button>
          )}
          {progress.mode === 'sim' ? (
            <button type="button" className="btn btn-red" onClick={stop}>
              <Icon name="stop" size={15} /> 데모 재생 정지
            </button>
          ) : (
            <button type="button" className="btn btn-fill" onClick={startSimulation}>
              <Icon name="play" size={16} /> 데모 이동 재생
            </button>
          )}
        </div>
      </section>

      {/* 실제 정류장 목록 (상행/하행) */}
      <section className="card">
        <div className="section-head">
          <h2>정류장 안내</h2>
          <span className="count">
            {direction === 'up' ? '상행' : '하행'} · 실정차 {actualCount}개
            {passCount > 0 ? ` · 경유 노드 ${passCount}개` : ''}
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

        {/* 운행 차량 위치 추정 출처 + 시간표 기준 미리보기 */}
        <div className="bus-source-row">
          <span className="tag tag-neutral bus-source-chip">{BUS_SOURCE_NOTICE}</span>
          {previewRange ? (
            <button
              type="button"
              className={`btn btn-sm ${preview.active ? 'btn-red' : 'btn-fill'}`}
              onClick={togglePreview}
            >
              <Icon name={preview.active ? 'stop' : 'play'} size={14} />{' '}
              {preview.active
                ? `미리보기 정지 (${formatClockMinutes(preview.minute)})`
                : '시간표 기준 미리보기'}
            </button>
          ) : null}
        </div>
        <div
          className={`bus-status${activeBuses.length === 0 && !preview.active ? ' empty' : ''}`}
          role="status"
        >
          {preview.active ? (
            <>
              <span className="tag tag-amber">미리보기 · 실제 시각 아님</span>
              <span>
                {formatClockMinutes(preview.minute)} 시간표 기준 · 운행 {activeBuses.length}대
                (상행 {upBusCount} · 하행 {downBusCount})
              </span>
            </>
          ) : activeBuses.length > 0 ? (
            <span>
              지금 운행 중인 차량 {activeBuses.length}대 · 상행 {upBusCount} · 하행 {downBusCount}
            </span>
          ) : (
            <span>현재 시각 운행 중인 차량 없음</span>
          )}
        </div>
        {activeBuses.length === 0 && !preview.active && previewRange ? (
          <p className="caption bus-empty-hint">
            운행 시간 외입니다. 「시간표 기준 미리보기」를 누르면 오늘 배차표의 차량들이
            정류장마다 움직이는 모습을 확인할 수 있어요.
          </p>
        ) : null}

        <div className="stop-legend">
          <span>
            <i className="legend-dot" style={{ background: 'var(--bus-red)' }} />
            실정차 정류장 {actualCount}
          </span>
          <span>
            <i className="legend-dot legend-dot-soft" />
            미정차·가상 경유 노드 {passCount}
          </span>
          {passCount > 0 && (
            <button
              type="button"
              className="link-btn stop-toggle"
              onClick={() => setShowPassNodes((prev) => !prev)}
            >
              {showPassNodes ? '경유 노드 숨기기' : `경유 노드 보기 (${passCount})`}
            </button>
          )}
        </div>

        <div className="route-list">
          {displayedRows.map(({ node, stopNo, actualIndex }) => {
            const isCurrent = actualIndex !== null && progress.currentIndex === actualIndex;
            const isPassed =
              actualIndex !== null &&
              progress.currentIndex !== null &&
              actualIndex < progress.currentIndex;
            const isNext =
              actualIndex !== null && progress.nextIndex === actualIndex && !isCurrent;
            const busList = actualIndex !== null ? busesByStop.get(actualIndex) ?? [] : [];

            if (!node.stops) {
              const kindLabel = node.kind === 'virtual' ? '(가상)' : '(미정차)';
              const displayName = node.name.replace(/\s*\((?:미정차|가상)\)\s*$/, '');
              return (
                <div
                  key={`${direction}-${node.seq}-${node.id}`}
                  className="stop-row stop-node"
                >
                  <div className="stop-rail">
                    <div className="stop-line" />
                    <div className="stop-dot" />
                  </div>
                  <div className="stop-main">
                    <div className="stop-name">{displayName}</div>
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
