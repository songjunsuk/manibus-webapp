import { useCallback, useMemo, useState } from 'react';
import { HeadwayGapCard } from '../../components/HeadwayGapCard';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { useLiveNavigation, type NavStop } from '../../hooks/useLiveNavigation';
import {
  BIS_GAP_NOTICE,
  alongPathMeters,
  buildNaverRouteUrl,
  buildNaverStopUrl,
  computeDemoGaps,
  cumulativeDistances,
} from '../../lib/busApi';
import { estimateMinutes, formatDistance } from '../../lib/geo';
import { showLocalNotification } from '../../lib/notifications';
import { ROUTES, ROUTE_RESERVES, ROUTE_SOURCE_LABEL } from '../../data/routes';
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
  const { profile, notify } = useApp();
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
  const isMyRoute = Boolean(
    profile?.fixed_car && profile.role === 'driver' && profile.route === route,
  );

  const isNavigating = progress.mode !== 'idle' && progress.position !== null;
  const currentStop =
    progress.currentIndex !== null ? navStops[progress.currentIndex] : null;
  const nextStop = progress.nextIndex !== null ? navStops[progress.nextIndex] : null;

  // 데모 이동 재생 중 모의 앞차·뒤차 간격 (공식 배차간격을 28km/h로 환산해 같은 경로 위에 배치)
  const stopCum = useMemo(() => cumulativeDistances(navStops), [navStops]);
  const demoGap = useMemo(() => {
    if (progress.mode !== 'sim' || !progress.position || navStops.length === 0) return null;
    const myAlong = alongPathMeters(navStops, stopCum, progress.position);
    return computeDemoGaps(route, navStops, myAlong);
  }, [progress.mode, progress.position, navStops, stopCum, route]);
  const gapAheadIdx =
    demoGap?.ahead &&
    !demoGap.ahead.outOfRange &&
    demoGap.aheadStopIndex !== null &&
    demoGap.aheadStopIndex !== progress.currentIndex
      ? demoGap.aheadStopIndex
      : null;
  const gapBehindIdx =
    demoGap?.behind &&
    !demoGap.behind.outOfRange &&
    demoGap.behindStopIndex !== null &&
    demoGap.behindStopIndex !== progress.currentIndex
      ? demoGap.behindStopIndex
      : null;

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

      {/* 앞차 · 내차 · 뒤차 간격 (기준 배차간격 / 데모 이동 재생 시 모의 간격) */}
      <HeadwayGapCard
        route={route}
        interval={data.interval}
        mode={progress.mode}
        currentStopName={currentStop?.name ?? null}
        carLabel={profile?.fixed_car ?? '-'}
        demoGap={demoGap}
      />

      {/* 노선 정보 (실제 기준 데이터) */}
      <section className="card">
        <div className="section-head">
          <h2>{route} 노선 정보</h2>
          <span className="tag tag-neutral">예비차 {ROUTE_RESERVES[route]}</span>
        </div>

        <div className="route-info">
          <div className="info-row">
            <div className="info-label">기점</div>
            <div className="info-val">{data.origin}</div>
            <div className="info-sub">{data.originDetail}</div>
          </div>
          <div className="info-row">
            <div className="info-label">종점</div>
            <div className="info-val">{data.terminus}</div>
            <div className="info-sub">{data.terminusDetail}</div>
          </div>
          <div className="info-row">
            <div className="info-label">회차</div>
            <div className="info-val">{data.turnaround}</div>
          </div>
          <div className="info-row">
            <div className="info-label">첫차 · 막차</div>
            <div className="info-val">
              기점 {data.firstBus} / {data.lastBus} · 종점 {data.firstBusFromTerminus} /{' '}
              {data.lastBusFromTerminus}
            </div>
          </div>
          <div className="info-row">
            <div className="info-label">배차 간격</div>
            <div className="info-val">{data.interval}</div>
          </div>
          <div className="info-row">
            <div className="info-label">운수사</div>
            <div className="info-val">{data.operator}</div>
            <div className="info-sub">{data.operatorNote}</div>
          </div>
          {isMyRoute && profile?.fixed_car && (
            <div className="info-row">
              <div className="info-label">내 차량</div>
              <div className="info-val">{profile.fixed_car}</div>
            </div>
          )}
        </div>

        <div className="route-meta-row">
          <span className="count">{BIS_GAP_NOTICE}.</span>
        </div>

        <details className="route-notes">
          <summary>노선 참고사항</summary>
          <ul>
            {data.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </details>

        <p className="caption">
          출처: <strong>{ROUTE_SOURCE_LABEL}</strong>
        </p>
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
            const isGapAhead = actualIndex !== null && gapAheadIdx === actualIndex;
            const isGapBehind = actualIndex !== null && gapBehindIdx === actualIndex;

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
                    {isGapAhead && demoGap?.ahead && (
                      <span className="tag gap-badge gap-badge-ahead">
                        앞차 · 약 {demoGap.ahead.minutes}분
                      </span>
                    )}
                    {isGapBehind && demoGap?.behind && (
                      <span className="tag gap-badge gap-badge-behind">
                        뒤차 · 약 {demoGap.behind.minutes}분
                      </span>
                    )}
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
          <strong>{ROUTE_SOURCE_LABEL}</strong>이며, {BIS_GAP_NOTICE}. (데모 이동 재생 중에는{' '}
          <strong>데모</strong> 배지와 함께 모의 앞차·뒤차 간격을 표시합니다)
        </p>
      </section>
    </>
  );
}
