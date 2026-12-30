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
const SIM_TICK_MS = 900;
const SIM_STEPS_PER_SEGMENT = 6;

/**
 * 인앱 실시간 GPS 내비 훅.
 * - `startGps()`: navigator.geolocation.watchPosition 으로 현재 위치 추적
 * - `startSimulation()`: 권한 거부/PC 환경에서도 동작하는 데모 이동 재생(모의 위치)
 * - 가장 가까운 정류장·다음 정류장까지 직선 거리와 도착 알림(150m 이내)을 계산
 */
export function useLiveNavigation(
  stops: NavStop[],
  onArrive?: (stop: NavStop, index: number) => void,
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
    setPosition({ lat: stops[0].lat, lng: stops[0].lng });
    setLastUpdated(Date.now());

    let segment = 0;
    let step = 0;
    simTimerRef.current = window.setInterval(() => {
      if (segment >= stops.length - 1) {
        if (simTimerRef.current !== null) {
          window.clearInterval(simTimerRef.current);
          simTimerRef.current = null;
        }
        return;
      }
      step += 1;
      const fraction = Math.min(1, step / SIM_STEPS_PER_SEGMENT);
      const from = stops[segment];
      const to = stops[segment + 1];
      setPosition(interpolatePoint(from, to, fraction));
      setLastUpdated(Date.now());
      if (fraction >= 1) {
        segment += 1;
        step = 0;
      }
    }, SIM_TICK_MS);
  }, [clearTimers, stops]);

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
