import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findNearestStopIndex, haversineMeters } from '../lib/geo';
import { snapToPolyline } from '../lib/turnGuidance';
import type { GeoPoint } from '../types';

export interface NavStop extends GeoPoint {
  id: string;
  name: string;
}

export type NavMode = 'idle' | 'gps';

export interface NavProgress {
  mode: NavMode;
  position: GeoPoint | null;
  accuracy: number | null;
  /** GPS 진행 방향(도, 0=북·시계방향). 기기가 진행 방향을 주지 않으면 null */
  heading: number | null;
  /** 현재 위치에서 가장 가까운 정류장 인덱스 */
  currentIndex: number | null;
  distanceToNearestM: number | null;
  /** 다음 정류장 인덱스 (가장 가까운 정류장에 도착한 상태면 그 다음 정류장) */
  nextIndex: number | null;
  distanceToNextM: number | null;
  isAtLastStop: boolean;
  /** 사전 생성 경로 폴리라인에 투영한 진행 거리(m) — 회전·단속카메라 안내 기준 */
  routeDistanceM: number | null;
  /** 경로 폴리라인에서 벗어난 거리(m) */
  routeOffsetM: number | null;
  gpsError: string | null;
  lastUpdated: number | null;
}

export const ARRIVE_THRESHOLD_M = 150;

/** 일시적인 GPS 오류 뒤 다시 위치 추적을 시작하기까지 기다리는 시간(ms) */
const GPS_RETRY_DELAY_MS = 2000;
const GPS_PERMISSION_RETRY_DELAY_MS = 8000;

/**
 * 인앱 실시간 GPS 내비 훅.
 * - `startGps()`: navigator.geolocation.watchPosition 으로 현재 위치 추적
 * - 가장 가까운 정류장·다음 정류장까지 직선 거리와 150m 이내 도착 여부를 계산만 한다.
 * - 내비 실행 중에는 도착 알림·진동·소리·브라우저 Notification 을 보내지 않는다.
 * - 터널·실내 등으로 위치 확인이 잠시 실패해도 내비를 자동 종료하지 않고
 *   오류 문구만 보여 준 뒤 다시 추적한다(종료는 사용자가 직접 누를 때만).
 */
export function useLiveNavigation(stops: NavStop[], routePolyline?: number[][] | null) {
  const [mode, setMode] = useState<NavMode>('idle');
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const modeRef = useRef<NavMode>('idle');
  const mountedRef = useRef(true);

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
    }
  }, []);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    clearRetry();
    clearWatch();
  }, [clearRetry, clearWatch]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const beginWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('이 기기/브라우저는 위치(GPS)를 지원하지 않아요.');
      return;
    }
    clearWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setAccuracy(pos.coords.accuracy ?? null);
        setHeading(
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : null,
        );
        setLastUpdated(Date.now());
        setGpsError(null);
      },
      (err) => {
        let message = '위치를 확인할 수 없어요.';
        if (err.code === 1) {
          message = '위치 권한이 거부됐어요. 브라우저 주소창의 위치 권한을 허용해 주세요.';
        } else if (err.code === 2) {
          message = '현재 위치를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
        } else if (err.code === 3) {
          message = '위치 확인 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.';
        }
        setGpsError(message);
        // 내비가 켜져 있는 동안은 일시 오류로 종료하지 않고 잠시 뒤 다시 추적한다.
        if (modeRef.current !== 'gps') return;
        clearWatch();
        clearRetry();
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          if (mountedRef.current && modeRef.current === 'gps') beginWatch();
        }, err.code === 1 ? GPS_PERMISSION_RETRY_DELAY_MS : GPS_RETRY_DELAY_MS);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }, [clearWatch, clearRetry]);

  const stop = useCallback(() => {
    clearTimers();
    modeRef.current = 'idle';
    setMode('idle');
    setPosition(null);
    setAccuracy(null);
    setHeading(null);
    setGpsError(null);
    setLastUpdated(null);
  }, [clearTimers]);

  const startGps = useCallback(() => {
    clearTimers();
    setGpsError(null);
    setAccuracy(null);
    setHeading(null);
    setLastUpdated(null);
    setPosition(null);

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      modeRef.current = 'idle';
      setMode('idle');
      setGpsError('이 기기/브라우저는 위치(GPS)를 지원하지 않아요.');
      return;
    }

    modeRef.current = 'gps';
    setMode('gps');
    beginWatch();
  }, [clearTimers, beginWatch]);

  const stopsKey = stops.map((s) => `${s.id}:${s.lat}:${s.lng}`).join('|');
  const prevStopsKeyRef = useRef(stopsKey);
  useEffect(() => {
    if (prevStopsKeyRef.current === stopsKey) return;
    prevStopsKeyRef.current = stopsKey;
    clearTimers();
    setPosition(null);
    setAccuracy(null);
    setHeading(null);
    setGpsError(null);
    setLastUpdated(null);
    // 내비 중에 정류장 목록만 갱신된 경우에는 종료하지 않고 추적을 다시 건다.
    if (modeRef.current === 'gps') beginWatch();
  }, [stopsKey, clearTimers, beginWatch]);

  const progress = useMemo<NavProgress>(() => {
    if (mode === 'idle' || !position || stops.length === 0) {
      return {
        mode,
        position,
        accuracy,
        heading,
        currentIndex: null,
        distanceToNearestM: null,
        nextIndex: null,
        distanceToNextM: null,
        isAtLastStop: false,
        routeDistanceM: null,
        routeOffsetM: null,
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

    const snap =
      routePolyline && routePolyline.length >= 2 ? snapToPolyline(routePolyline, position) : null;

    return {
      mode,
      position,
      accuracy,
      heading,
      currentIndex,
      distanceToNearestM,
      nextIndex,
      distanceToNextM,
      isAtLastStop,
      routeDistanceM: snap ? snap.distanceM : null,
      routeOffsetM: snap ? snap.offsetM : null,
      gpsError,
      lastUpdated,
    };
  }, [mode, position, accuracy, heading, gpsError, lastUpdated, stops, routePolyline]);

  return { progress, startGps, stop };
}
