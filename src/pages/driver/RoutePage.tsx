import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { useLiveNavigation, type NavStop } from '../../hooks/useLiveNavigation';
import {
  buildNaverRouteUrl,
  buildNaverStopUrl,
  busApi,
} from '../../lib/busApi';
import { pad2 } from '../../lib/date';
import { estimateMinutes, formatDistance } from '../../lib/geo';
import { showLocalNotification } from '../../lib/notifications';
import { ROUTE_DIRECTIONS, ROUTE_LIVE_BASE } from '../../data/routes';
import { ROUTE_NAMES, type RouteLiveStatus, type RouteName } from '../../types';

const ROUTE_SESSION_KEY = 'manibus.route';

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
  const [live, setLive] = useState<RouteLiveStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const loadLive = useCallback(
    async (target: RouteName, showToast = false) => {
      setLoading(true);
      try {
        const data = await busApi.getRouteStatus(target);
        setLive(data);
        if (showToast) notify(`${target} 앞뒤차 위치를 새로고침했어요. (예시 데이터)`);
      } catch (error) {
        console.warn('[manibus] 노선 정보 조회 실패:', error);
        notify('노선 정보를 불러오지 못했어요.');
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadLive(route);
  }, [route, loadLive]);

  const base = ROUTE_LIVE_BASE[route];
  const apiStops = live && live.route === route ? live.stops : base.stops;

  // 상행(기점→종점) / 하행(종점→기점)
  const orderedStops = useMemo(() => {
    const stops = direction === 'up' ? apiStops : [...apiStops].reverse();
    return stops.map((stop) => ({ ...stop }));
  }, [apiStops, direction]);

  const navStops: NavStop[] = useMemo(
    () =>
      orderedStops.map((stop) => ({
        id: stop.id,
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
      })),
    [orderedStops],
  );

  const handleArrive = useCallback(
    (stop: NavStop) => {
      notify(`${stop.name} 정류장 도착(150m 이내)`);
      void showLocalNotification(
        '정류장 도착 안내',
        `${stop.name} 정류장 150m 이내입니다.`,
        `stop-arrive-${stop.id}`,
      );
    },
    [notify],
  );

  const { progress, startGps, startSimulation, stop } = useLiveNavigation(
    navStops,
    handleArrive,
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

  const frontGapMin = live && live.route === route ? live.frontGapMin : base.frontGap;
  const backGapMin = live && live.route === route ? live.backGapMin : base.backGap;
  const congestion = live && live.route === route ? live.congestion : base.congestion;
  const myCarLabel =
    route === '9500번' && profile?.fixed_car
      ? profile.fixed_car.replace(/호$/, '')
      : live && live.route === route
        ? live.myCarLabel
        : base.myCarLabel;

  const updatedLabel =
    live && live.route === route
      ? (() => {
          const d = new Date(live.updatedAt);
          return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        })()
      : '';

  const naverRouteUrl = buildNaverRouteUrl(route);
  const directionInfo = ROUTE_DIRECTIONS[route];

  const isNavigating = progress.mode !== 'idle' && progress.position !== null;
  const currentStop =
    progress.currentIndex !== null ? orderedStops[progress.currentIndex] : null;
  const nextStop = progress.nextIndex !== null ? orderedStops[progress.nextIndex] : null;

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

      {/* 노선·내비: 네이버 노선표 기준 단일 버튼 + 인앱 GPS 내비 */}
      <section className="card card-nav">
        <div className="section-head">
          <h2>{route} 노선·내비</h2>
          <span className="tag tag-neutral">네이버 노선표 기준</span>
        </div>

        <a
          className="btn btn-naver btn-block"
          href={naverRouteUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => notify(`네이버 지도에서 ${route} 버스 노선표를 엽니다.`)}
        >
          <Icon name="map-pin" size={18} />
          네이버 노선표·지도 열기
          <Icon name="external" size={15} />
        </a>
        <p className="caption">
          네이버 지도에서 {route} 버스 노선도·정류장을 확인합니다. (새 창으로 열림 · 정류장을
          누르면 해당 정류장 위치도 네이버 지도로 열려요)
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
                    ? '데모 재생은 예시 정류장 좌표를 순서대로 이동합니다.'
                    : 'GPS 위치가 정류장 150m 이내이면 도착 알림을 보냅니다.'}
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
                정류장과 다음 정류장까지 직선 거리·예상 시간·도착 알림을 안내합니다.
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

      {/* 앞뒤차 현황 */}
      <section className="card">
        <div className="section-head">
          <h2>{route} 운행·도로 현황</h2>
          <span className="tag tag-amber">{congestion}</span>
        </div>
        <div className="route-summary">
          <div className="stat-tile">
            <div className="s-label">앞차 간격</div>
            <div className="s-val" style={{ color: 'var(--blue)' }}>
              {frontGapMin}분
            </div>
          </div>
          <div className="stat-tile">
            <div className="s-label">내 차량</div>
            <div className="s-val">{myCarLabel}</div>
          </div>
          <div className="stat-tile">
            <div className="s-label">뒤차 간격</div>
            <div className="s-val" style={{ color: 'var(--green)' }}>
              {backGapMin}분
            </div>
          </div>
        </div>
        <div className="route-meta-row">
          <span className="tag tag-neutral">예비차 {base.reserveCar}</span>
          <span className="count">
            {updatedLabel ? `${updatedLabel} 갱신 · ` : ''}
            예시 데이터
          </span>
        </div>
        <button
          type="button"
          className="btn btn-fill btn-sm btn-block"
          disabled={loading}
          onClick={() => void loadLive(route, true)}
        >
          <Icon name="rotate" size={16} /> {loading ? '새로고침 중…' : '앞뒤차 위치 새로고침'}
        </button>
      </section>

      {/* 네이버 버스 노선표 스타일 정류장 목록 */}
      <section className="card">
        <div className="section-head">
          <h2>정류장 안내</h2>
          <span className="count">
            {direction === 'up' ? '상행' : '하행'} · {orderedStops.length}개 정류장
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
            <span className="dir-text">{directionInfo.up}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'down'}
            className={`dir-btn${direction === 'down' ? ' active' : ''}`}
            onClick={() => changeDirection('down')}
          >
            <span className="dir-tag">하행</span>
            <span className="dir-text">{directionInfo.down}</span>
          </button>
        </div>

        <div className="stop-legend">
          <span>
            <i className="legend-dot" style={{ background: 'var(--bus-red)' }} />
            현재 정류장
          </span>
          <span>
            <i className="legend-dot" style={{ background: 'var(--blue)' }} />
            앞차
          </span>
          <span>
            <i className="legend-dot" style={{ background: 'var(--key)' }} />
            내 차
          </span>
          <span>
            <i className="legend-dot" style={{ background: 'var(--green)' }} />
            뒤차
          </span>
        </div>

        <div className="route-list">
          {orderedStops.map((stopItem, index) => {
            const isCurrent = progress.currentIndex === index;
            const isPassed =
              progress.currentIndex !== null && index < progress.currentIndex;
            const isNext = progress.nextIndex === index && !isCurrent;

            // GPS/데모 재생 중에는 '내 차' 마커를 현재 위치(가장 가까운 정류장)로 이동
            let marker = stopItem.bus;
            if (progress.mode !== 'idle') {
              if (marker === 'me') marker = null;
              if (isCurrent) marker = 'me';
            }

            const markerClass = marker ? ` marker-${marker}` : '';
            let badge: ReactNode;
            if (marker === 'front') {
              badge = <span className="tag tag-blue">앞차 {frontGapMin}분</span>;
            } else if (marker === 'back') {
              badge = <span className="tag tag-green">뒤차 {backGapMin}분</span>;
            } else if (marker === 'me') {
              badge = (
                <span className="tag tag-dark">
                  {progress.mode === 'idle' ? '내 차' : '현재 위치'}
                </span>
              );
            } else if (stopItem.traffic === 'heavy') {
              badge = <span className="tag tag-red">정체</span>;
            } else if (stopItem.traffic === 'slow') {
              badge = <span className="tag tag-amber">서행</span>;
            } else {
              badge = <span className="tag tag-green">원활</span>;
            }

            const stopUrl = buildNaverStopUrl(stopItem);

            return (
              <a
                key={stopItem.id}
                className={`stop-row stop-link${isCurrent ? ' current' : ''}${isPassed ? ' passed' : ''}`}
                href={stopUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${stopItem.name} — 네이버 지도에서 위치 보기`}
              >
                <div className="stop-rail">
                  <div className={`stop-line traffic-${stopItem.traffic}`} />
                  <div className={`stop-num${markerClass}`}>{index + 1}</div>
                </div>
                <div className="stop-main">
                  <div className="stop-name">
                    {stopItem.name}
                    {isCurrent && <span className="tag tag-red">현재</span>}
                    {isNext && <span className="tag tag-neutral">다음</span>}
                  </div>
                  <div className="stop-meta">{stopItem.info}</div>
                </div>
                <div className="stop-badges">
                  {badge}
                  <span className="stop-open" aria-hidden="true">
                    <Icon name="external" size={14} />
                  </span>
                </div>
              </a>
            );
          })}
        </div>

        <p className="caption">
          정류장을 누르면 네이버 지도에서 해당 위치가 열립니다. · 정류장 목록·좌표는{' '}
          <strong>대략 좌표(예시)</strong>이며, 실제 노선표·정류장은 위 ‘네이버 노선표·지도 열기’에서 확인하세요.
          실제 정류장 ID·정밀 노선 경로·실시간 교통은 2단계에서 공공데이터 BIS·지도 API(
          <code>src/lib/busApi.ts</code>)로 연결합니다.
        </p>
      </section>
    </>
  );
}
