import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findNearestStopIndex, haversineMeters, interpolatePoint } from '../lib/geo';
import type { GeoPoint } from '../types';

export interface NavStop extends GeoPoint {
  id: string;
  name: string;
}

export type NavMode = 'idle' | 'gps' | 'sim';

export interface NavProgress {
  mode: NavMode;
  position: GeoPoint | null;
  accuracy: number | null;
  /** 현재 위치에서 가장 가까운 정류장 인덱스 */
  currentIndex: number | null;
  distanceToNearestM: number | null;
  /** 다음 정류장 인덱스 (가장 가까운 정류장에 도착한 상태면 그 다음 정류장) */
  nextIndex: number | null;
  distanceToNextM: number | null;
  isAtLastStop: boolean;
  gpsError: string | null;
  lastUpdated: number | null;
}

const ARRIVE_THRESHOLD_M = 150;
/** 데모 재생 틱 간격(ms). 짧을수록 지도 위 버스가 부드럽게 미끄러집니다. */
const SIM_TICK_MS = 450;
/** 데모 재생 틱당 이동 거리(m) — 구간 길이에 비례해 틱 수를 정합니다. */
const SIM_METERS_PER_TICK = 150;
/** 한 구간(경유 노드 사이)에 배정하는 최대 틱 수 */
const SIM_MAX_TICKS_PER_SEGMENT = 14;

/**
 * 인앱 실시간 GPS 내비 훅.
 * - `startGps()`: navigator.geolocation.watchPosition 으로 현재 위치 추적
 * - `startSimulation()`: 권한 거부/PC 환경에서도 동작하는 데모 이동 재생(모의 위치)
 *   `routePath`(전체 노선 노드, 경유 노드 포함)가 있으면 그 폴리라인을 따라 이동하고,
 *   없으면 실정차 정류장 사이를 직선 보간해 이동합니다.
 * - 가장 가까운 정류장·다음 정류장까지 직선 거리와 도착 알림(150m 이내)을 계산
 */
export function useLiveNavigation(
  stops: NavStop[],
  onArrive?: (stop: NavStop, index: number) => void,
  routePath?: GeoPoint[],
) {
  const [mode, setMode] = useState<NavMode>('idle');
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const arrivedRef = useRef<Set<string>>(new Set());
  const onArriveRef = useRef(onArrive);

  useEffect(() => {
    onArriveRef.current = onArrive;
  }, [onArrive]);

  const clearTimers = useCallback(() => {
    if (watchIdRef.current !== null) {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const stop = useCallback(() => {
    clearTimers();
    setMode('idle');
    setPosition(null);
    setAccuracy(null);
    setGpsError(null);
    setLastUpdated(null);
  }, [clearTimers]);

  const stopsKey = stops.map((s) => `${s.id}:${s.lat}:${s.lng}`).join('|');
  const prevStopsKeyRef = useRef(stopsKey);
  useEffect(() => {
    if (prevStopsKeyRef.current !== stopsKey) {
      prevStopsKeyRef.current = stopsKey;
      clearTimers();
      arrivedRef.current = new Set();
      setMode('idle');
      setPosition(null);
      setAccuracy(null);
      setGpsError(null);
      setLastUpdated(null);
    }
  }, [stopsKey, clearTimers]);

  const startGps = useCallback(() => {
    clearTimers();
    setGpsError(null);
    setAccuracy(null);
    setLastUpdated(null);
    setPosition(null);
    arrivedRef.current = new Set();

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setMode('idle');
      setGpsError(
        '이 기기/브라우저는 위치(GPS)를 지원하지 않아요. 데모 이동 재생으로 확인해 주세요.',
      );
      return;
    }

    setMode('gps');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setAccuracy(pos.coords.accuracy ?? null);
        setLastUpdated(Date.now());
        setGpsError(null);
      },
      (err) => {
        let message = '위치를 확인할 수 없어요.';
        if (err.code === 1) {
          message =
            '위치 권한이 거부됐어요. 브라우저 주소창의 위치 권한을 허용하거나 데모 이동 재생을 눌러 주세요.';
        } else if (err.code === 2) {
          message =
            '현재 위치를 확인할 수 없어요. 실내/PC 환경에서는 데모 이동 재생을 눌러 주세요.';
        } else if (err.code === 3) {
          message =
            '위치 확인 시간이 초과됐어요. 잠시 후 다시 시도하거나 데모 이동 재생을 눌러 주세요.';
        }
        clearTimers();
        setMode('idle');
        setGpsError(message);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }, [clearTimers]);

  const startSimulation = useCallback(() => {
    clearTimers();
    if (stops.length === 0) return;
    setGpsError(null);
    setAccuracy(null);
    setMode('sim');
    arrivedRef.current = new Set([stops[0].id]);

    // 전체 노선 폴리라인(경유 노드 포함)을 따라 이동. 없으면 실정차 정류장만 잇습니다.
    const path: GeoPoint[] =
      routePath && routePath.length >= 2
        ? routePath.map((p) => ({ lat: p.lat, lng: p.lng }))
        : stops.map((s) => ({ lat: s.lat, lng: s.lng }));

    interface SimSegment {
      from: GeoPoint;
      to: GeoPoint;
      ticks: number;
    }
    const plan: SimSegment[] = [];
    for (let i = 0; i < path.length - 1; i += 1) {
      const from = path[i];
      const to = path[i + 1];
      const distance = haversineMeters(from, to);
      const ticks = Math.max(
        1,
        Math.min(SIM_MAX_TICKS_PER_SEGMENT, Math.round(distance / SIM_METERS_PER_TICK)),
      );
      plan.push({ from, to, ticks });
    }

    setPosition(path[0]);
    setLastUpdated(Date.now());

    let segment = 0;
    let step = 0;
    simTimerRef.current = window.setInterval(() => {
      if (segment >= plan.length) {
        if (simTimerRef.current !== null) {
          window.clearInterval(simTimerRef.current);
          simTimerRef.current = null;
        }
        return;
      }
      step += 1;
      const seg = plan[segment];
      const fraction = Math.min(1, step / seg.ticks);
      setPosition(interpolatePoint(seg.from, seg.to, fraction));
      setLastUpdated(Date.now());
      if (fraction >= 1) {
        segment += 1;
        step = 0;
      }
    }, SIM_TICK_MS);
  }, [clearTimers, stops, routePath]);

  const progress = useMemo<NavProgress>(() => {
    if (mode === 'idle' || !position || stops.length === 0) {
      return {
        mode,
        position,
        accuracy,
        currentIndex: null,
        distanceToNearestM: null,
        nextIndex: null,
        distanceToNextM: null,
        isAtLastStop: false,
        gpsError,
        lastUpdated,
      };
    }

    const currentIndex = findNearestStopIndex(position, stops);
    const distanceToNearestM = haversineMeters(position, stops[currentIndex]);
    let nextIndex: number | null;
    let distanceToNextM: number | null = null;
    let isAtLastStop = false;

    if (currentIndex === stops.length - 1 && distanceToNearestM <= ARRIVE_THRESHOLD_M) {
      isAtLastStop = true;
      nextIndex = null;
    } else if (distanceToNearestM <= ARRIVE_THRESHOLD_M) {
      nextIndex = currentIndex + 1;
      distanceToNextM = haversineMeters(position, stops[nextIndex]);
    } else {
      nextIndex = currentIndex;
      distanceToNextM = distanceToNearestM;
    }

    return {
      mode,
      position,
      accuracy,
      currentIndex,
      distanceToNearestM,
      nextIndex,
      distanceToNextM,
      isAtLastStop,
      gpsError,
      lastUpdated,
    };
  }, [mode, position, accuracy, gpsError, lastUpdated, stops]);

  // 정류장 150m 이내 진입 시 1회 도착 알림
  useEffect(() => {
    if (mode === 'idle' || !position || stops.length === 0) return;
    if (progress.currentIndex === null || progress.distanceToNearestM === null) return;
    if (progress.distanceToNearestM > ARRIVE_THRESHOLD_M) return;
    const target = stops[progress.currentIndex];
    if (arrivedRef.current.has(target.id)) return;
    arrivedRef.current.add(target.id);
    onArriveRef.current?.(target, progress.currentIndex);
  }, [mode, position, stops, progress.currentIndex, progress.distanceToNearestM]);

  return { progress, startGps, startSimulation, stop };
}
