import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { NavProgress } from '../hooks/useLiveNavigation';
import { buildNaverStopUrl } from '../lib/busApi';
import { haversineMeters } from '../lib/geo';
import type { GeoPoint, RouteStop } from '../types';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const ROUTE_COLOR = '#C62828';
const ROUTE_CASING_COLOR = '#7f1d1d';
const FOLLOW_MIN_ZOOM = 14;

export interface RouteLiveMapProps {
  /** 노선 이름 (예: 9500번) */
  routeLabel: string;
  /** 운행 방향 */
  direction: 'up' | 'down';
  /** 선택된 노선·방향의 전체 노드(실정차 + 미정차/가상 경유 노드, 실제 좌표) */
  nodes: RouteStop[];
  /** useLiveNavigation 의 진행 상태 (위치·현재/다음 정류장 인덱스) */
  progress: NavProgress;
  /** 경유 노드 마커 표시 여부 (정류장 목록의 '경유 노드' 토글과 연동) */
  showPassNodes: boolean;
}

type StopState = 'normal' | 'current' | 'next' | 'passed';

interface StopMarkerEntry {
  marker: L.Marker;
  stopNo: number;
  actualIndex: number;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/** a → b 방향의 진행 방위각(도, 북쪽 0° · 시계 방향) */
function bearingDeg(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
}

function stopDivIcon(stopNo: number, state: StopState): L.DivIcon {
  const size = state === 'current' ? 34 : state === 'next' ? 30 : 22;
  return L.divIcon({
    className: 'lm-stop-icon',
    html: `<div class="lm-stop lm-stop-${state}"><span class="lm-stop-num">${stopNo}</span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function passDivIcon(kind: RouteStop['kind']): L.DivIcon {
  return L.divIcon({
    className: 'lm-pass-icon',
    html: `<div class="lm-pass-dot lm-pass-${kind}"></div>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function busDivIcon(heading: number): L.DivIcon {
  return L.divIcon({
    className: 'lm-bus-icon',
    html: `<div class="lm-bus-rot" style="transform: rotate(${heading.toFixed(1)}deg)">
      <svg class="lm-bus-svg" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        <circle cx="24" cy="24" r="17.5" fill="#ffffff" fill-opacity="0.95" stroke="#C62828" stroke-width="2.4"/>
        <path d="M24 1.2 L30.4 9.8 L17.6 9.8 Z" fill="#C62828" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
        <rect x="16.4" y="14.2" width="15.2" height="22.4" rx="4.4" fill="#C62828"/>
        <rect x="18.9" y="17" width="10.2" height="5.4" rx="1.5" fill="#ffffff" fill-opacity="0.94"/>
        <rect x="18.9" y="24.4" width="10.2" height="2.1" rx="1" fill="#ffffff" fill-opacity="0.55"/>
        <circle cx="19.7" cy="31.6" r="1.5" fill="#ffffff"/>
        <circle cx="28.3" cy="31.6" r="1.5" fill="#ffffff"/>
      </svg>
    </div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

function buildStopPopupHtml(node: RouteStop, stopNo: number): string {
  const naverUrl = buildNaverStopUrl(node);
  const naverName =
    node.naverName && node.naverName !== node.name
      ? `<div class="lm-popup-sub">네이버 표기 ${escapeHtml(node.naverName)}</div>`
      : '';
  return `<div class="lm-popup">
    <div class="lm-popup-title">${stopNo}. ${escapeHtml(node.name)}</div>
    <div class="lm-popup-sub">정류소 번호 ${escapeHtml(node.id)}</div>
    ${naverName}
    <a class="lm-popup-link" href="${naverUrl}" target="_blank" rel="noopener noreferrer">네이버 지도에서 검색</a>
  </div>`;
}

/**
 * 실시간 이동 지도 (Leaflet + OpenStreetMap 무료 타일).
 * - 전체 노선 폴리라인(실정차 + 경유 노드 162개 실제 좌표)
 * - 실정차 정류장 번호 마커 + 현재/다음 강조 마커
 * - GPS 내비 / 데모 이동 재생 위치에 빨간 버스 마커를 실시간 이동·자동 추적
 * react-leaflet 없이 L.map 을 직접 사용해 React 18 StrictMode 에서도 안전합니다.
 */
export function RouteLiveMap({
  routeLabel,
  direction,
  nodes,
  progress,
  showPassNodes,
}: RouteLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const passLayerRef = useRef<L.LayerGroup | null>(null);
  const stopEntriesRef = useRef<StopMarkerEntry[]>([]);
  const busMarkerRef = useRef<L.Marker | null>(null);
  const prevPosRef = useRef<GeoPoint | null>(null);
  const headingRef = useRef<number>(0);
  const followRef = useRef<boolean>(true);
  const flyingUntilRef = useRef<number>(0);
  const [mapReady, setMapReady] = useState(false);
  const [follow, setFollow] = useState(true);
  const [dragNotice, setDragNotice] = useState(false);
  const [zooming, setZooming] = useState(false);
  const prevModeRef = useRef(progress.mode);

  // 내비(GPS·데모)를 새로 시작하면 자동 따라가기를 다시 켭니다.
  useEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = progress.mode;
    if (prev === 'idle' && progress.mode !== 'idle') {
      followRef.current = true;
      setFollow(true);
      setDragNotice(false);
    }
  }, [progress.mode]);

  // 1) 지도·타일 초기화 (마운트 시 1회)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const first = nodes[0];
    const map = L.map(el, {
      center: first ? [first.lat, first.lng] : [37.5, 127.0],
      zoom: 10,
      minZoom: 6,
      maxZoom: 19,
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    L.tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map);

    const handleDragStart = () => {
      if (followRef.current) {
        followRef.current = false;
        setFollow(false);
        setDragNotice(true);
      }
    };
    const handleZoomStart = () => setZooming(true);
    const handleZoomEnd = () => setZooming(false);
    map.on('dragstart', handleDragStart);
    map.on('zoomstart', handleZoomStart);
    map.on('zoomend', handleZoomEnd);

    mapRef.current = map;
    setMapReady(true);

    return () => {
      map.off('dragstart', handleDragStart);
      map.off('zoomstart', handleZoomStart);
      map.off('zoomend', handleZoomEnd);
      map.remove();
      mapRef.current = null;
      passLayerRef.current = null;
      stopEntriesRef.current = [];
      busMarkerRef.current = null;
      prevPosRef.current = null;
      setMapReady(false);
      setZooming(false);
    };
    // 초기 중심 좌표만 쓰므로 마운트 시 1회만 실행합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) 노선·방향 변경: 전체 경로 폴리라인 + 정류장 마커 다시 그리기 + 전체 노선 보기
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    followRef.current = true;
    setFollow(true);
    setDragNotice(false);

    const group = L.layerGroup().addTo(map);

    if (nodes.length === 0) {
      return () => {
        map.removeLayer(group);
      };
    }

    const latlngs = nodes.map((n) => [n.lat, n.lng] as L.LatLngTuple);
    // 외곽선(살짝 투명한 진한 테두리) + 빨간 광역버스 본선
    L.polyline(latlngs, {
      color: ROUTE_CASING_COLOR,
      weight: 11,
      opacity: 0.22,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(group);
    L.polyline(latlngs, {
      color: ROUTE_COLOR,
      weight: 5,
      opacity: 0.92,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(group);

    const entries: StopMarkerEntry[] = [];
    let stopNo = 0;
    nodes.forEach((node) => {
      if (!node.stops) return;
      stopNo += 1;
      const actualIndex = stopNo - 1;
      const marker = L.marker([node.lat, node.lng], {
        icon: stopDivIcon(stopNo, 'normal'),
        keyboard: false,
        title: `${stopNo}. ${node.name}`,
        zIndexOffset: 200,
      });
      marker.bindPopup(buildStopPopupHtml(node, stopNo), { maxWidth: 260 });
      marker.addTo(group);
      entries.push({ marker, stopNo, actualIndex });
    });
    stopEntriesRef.current = entries;

    // 경유 노드(미정차·가상)는 경로선에만 포함하고, 마커는 토글에 따라 아주 작은 점으로 표시
    const passGroup = L.layerGroup();
    nodes.forEach((node) => {
      if (node.stops) return;
      L.marker([node.lat, node.lng], {
        icon: passDivIcon(node.kind),
        interactive: false,
        keyboard: false,
      }).addTo(passGroup);
    });
    passLayerRef.current = passGroup;
    if (showPassNodes) passGroup.addTo(map);

    if (busMarkerRef.current) {
      map.removeLayer(busMarkerRef.current);
      busMarkerRef.current = null;
    }
    prevPosRef.current = null;
    flyingUntilRef.current = 0;
    headingRef.current = nodes.length >= 2 ? bearingDeg(nodes[0], nodes[1]) : 0;

    map.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28], maxZoom: FOLLOW_MIN_ZOOM });

    return () => {
      map.removeLayer(group);
      if (map.hasLayer(passGroup)) map.removeLayer(passGroup);
      stopEntriesRef.current = [];
      passLayerRef.current = null;
    };
    // showPassNodes 는 아래 별도 효과에서 처리합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, nodes]);

  // 3) 경유 노드 점 표시 토글
  useEffect(() => {
    const map = mapRef.current;
    const layer = passLayerRef.current;
    if (!map || !layer) return;
    if (showPassNodes) {
      if (!map.hasLayer(layer)) layer.addTo(map);
    } else if (map.hasLayer(layer)) {
      map.removeLayer(layer);
    }
  }, [showPassNodes, mapReady, nodes]);

  // 4) 현재/다음/지나간 정류장 마커 강조
  useEffect(() => {
    const entries = stopEntriesRef.current;
    if (entries.length === 0) return;
    const curIdx = progress.mode === 'idle' ? null : progress.currentIndex;
    const nextIdx = progress.mode === 'idle' ? null : progress.nextIndex;
    entries.forEach(({ marker, stopNo, actualIndex }) => {
      let state: StopState = 'normal';
      if (curIdx !== null && actualIndex === curIdx) state = 'current';
      else if (nextIdx !== null && actualIndex === nextIdx) state = 'next';
      else if (curIdx !== null && actualIndex < curIdx) state = 'passed';
      marker.setIcon(stopDivIcon(stopNo, state));
      marker.setZIndexOffset(state === 'current' || state === 'next' ? 650 : 200);
    });
  }, [progress.currentIndex, progress.nextIndex, progress.mode, mapReady, nodes]);

  // 5) 실시간 내 버스 마커 이동 + 자동 추적
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pos = progress.position;

    if (progress.mode === 'idle' || !pos) {
      if (busMarkerRef.current) {
        map.removeLayer(busMarkerRef.current);
        busMarkerRef.current = null;
      }
      prevPosRef.current = null;
      return;
    }

    const prev = prevPosRef.current;
    const isFirst = prev === null;
    if (prev) {
      const moved = haversineMeters(prev, pos);
      if (moved >= 0.5) headingRef.current = bearingDeg(prev, pos);
    }
    prevPosRef.current = { lat: pos.lat, lng: pos.lng };

    if (!busMarkerRef.current) {
      busMarkerRef.current = L.marker([pos.lat, pos.lng], {
        icon: busDivIcon(headingRef.current),
        interactive: false,
        keyboard: false,
        zIndexOffset: 1200,
      }).addTo(map);
    } else {
      busMarkerRef.current.setLatLng([pos.lat, pos.lng]);
      const rot = busMarkerRef.current
        .getElement()
        ?.querySelector<HTMLElement>('.lm-bus-rot');
      if (rot) rot.style.transform = `rotate(${headingRef.current.toFixed(1)}deg)`;
    }

    if (!followRef.current) return;

    if (isFirst) {
      flyingUntilRef.current = Date.now() + 900;
      map.flyTo([pos.lat, pos.lng], Math.max(map.getZoom(), FOLLOW_MIN_ZOOM), {
        animate: true,
        duration: 0.8,
      });
      return;
    }
    if (Date.now() < flyingUntilRef.current) return;

    const point = map.latLngToContainerPoint([pos.lat, pos.lng]);
    const size = map.getSize();
    if (
      Math.abs(point.x - size.x / 2) > size.x * 0.22 ||
      Math.abs(point.y - size.y / 2) > size.y * 0.22
    ) {
      map.panTo([pos.lat, pos.lng], { animate: true, duration: 0.45, easeLinearity: 0.4 });
    }
  }, [mapReady, progress.position, progress.mode]);

  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map || nodes.length === 0) return;
    map.fitBounds(
      L.latLngBounds(nodes.map((n) => [n.lat, n.lng] as L.LatLngTuple)),
      { padding: [28, 28], maxZoom: FOLLOW_MIN_ZOOM },
    );
  }, [nodes]);

  const toggleFollow = useCallback(() => {
    const next = !followRef.current;
    followRef.current = next;
    setFollow(next);
    setDragNotice(false);
    const map = mapRef.current;
    const pos = progress.position;
    if (next && map && pos) {
      flyingUntilRef.current = Date.now() + 800;
      map.flyTo([pos.lat, pos.lng], Math.max(map.getZoom(), FOLLOW_MIN_ZOOM), {
        animate: true,
        duration: 0.7,
      });
    }
  }, [progress.position]);

  const isLive = progress.mode !== 'idle' && progress.position !== null;
  const statusText = dragNotice
    ? '지도를 직접 움직여 자동 따라가기가 해제됐어요.'
    : follow
      ? isLive
        ? '버스를 따라 지도가 자동으로 이동합니다.'
        : '내비를 시작하면 버스를 자동으로 따라갑니다.'
      : '자동 따라가기 꺼짐 · 버스는 지도 위에서 계속 움직입니다.';

  return (
    <section className="card card-live-map">
      <div className="section-head">
        <h2>실시간 이동 지도</h2>
        <span className="tag tag-neutral">
          {routeLabel} · {direction === 'up' ? '상행' : '하행'}
        </span>
      </div>

      <div
        className={`live-map-wrap${progress.mode === 'sim' ? ' is-sim' : ''}${
          zooming ? ' is-zooming' : ''
        }`}
      >
        <div
          ref={containerRef}
          className="live-map"
          role="application"
          aria-label={`${routeLabel} ${direction === 'up' ? '상행' : '하행'} 실시간 이동 지도`}
        />
        {isLive && (
          <span className="live-map-badge" aria-hidden="true">
            <i className="live-map-badge-dot" /> 실시간 추적 중
          </span>
        )}
      </div>

      <div className="live-map-tools">
        <button
          type="button"
          className={`btn btn-sm ${follow ? 'btn-key' : 'btn-fill'}`}
          onClick={toggleFollow}
          aria-pressed={follow}
        >
          지도 따라가기 {follow ? 'ON' : 'OFF'}
        </button>
        <button type="button" className="btn btn-sm btn-fill" onClick={fitAll}>
          전체 노선 보기
        </button>
      </div>
      <p className="live-map-status">{statusText}</p>

      <div className="live-map-legend">
        <span>
          <i className="legend-dot" style={{ background: 'var(--bus-red)' }} /> 실정차 정류장
        </span>
        <span>
          <i className="legend-dot legend-dot-soft" /> 경유 노드(경로선 포함)
        </span>
        <span>
          <i className="legend-bus" /> 내 버스(GPS·데모)
        </span>
      </div>
      <p className="caption">
        OpenStreetMap 무료 지도 타일 · 빨간 선은 전체 운행 경로(미정차·가상 경유 노드 포함) ·
        정류장을 누르면 정류소 번호와 네이버 지도 검색이 열려요. 지도는 온라인일 때 표시됩니다.
      </p>
    </section>
  );
}
