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
/** 정류장 핀을 이만큼(m) 지나면 통과로 인정 — 지나자마자 다음 정류장으로 즉시 전환 */
export const STOP_PASS_MARGIN_M = 15;
/** GPS 튐으로 앞 정류장으로 되돌아가는 것을 막는 허용 폭(m) — 경로 진행이 이만큼 뒤로 가야만 되돌림 */
export const STOP_REGRESS_RESET_M = 120;

/** 각 정류장의 경로 진행 거리(m) — 폴리라인이 없거나 스냅 실패면 null (순수 함수) */
export function computeStopRouteDistances(
  stops: GeoPoint[],
  polyline: number[][] | null | undefined,
): Array<number | null> | null {
  if (!polyline || polyline.length < 2 || stops.length === 0) return null;
  return stops.map((stop) => {
    const snap = snapToPolyline(polyline, stop);
    return snap ? snap.distanceM : null;
  });
}

/**
 * 현재(또는 다가가는) 정류장 인덱스 (순수 함수).
 * - 경로 폴리라인 진행 거리(routeDistanceM)가 정류장 경로 위치 + 15m 를 넘으면 그 정류장은 통과 → 즉시 다음 정류장.
 * - 인덱스가 한 번에 두 칸 이상 뛰지 않게 가까운 정류장(nearestIndex)+1 로 제한.
 * - GPS 튐으로 뒤로 되돌아가지 않도록, 경로 진행이 120m 이상 뒤로 간 경우에만 되돌림.
 * - 폴리라인 투영을 못 쓰면 가장 가까운 정류장(정류장 150m 안의 튐만 가드).
 */
export function decideCurrentStopIndex(input: {
  stops: GeoPoint[];
  position: GeoPoint;
  routeDistanceM: number | null;
  stopRouteDistances: Array<number | null> | null;
  lastIndex: number | null;
}): number {
  const { stops, position, routeDistanceM, stopRouteDistances, lastIndex } = input;
  const n = stops.length;
  if (n === 0) return 0;
  const nearestIndex = findNearestStopIndex(position, stops);
  const dists =
    stopRouteDistances && stopRouteDistances.length === n && stopRouteDistances.every((d) => d !== null)
      ? (stopRouteDistances as number[])
      : null;
  if (routeDistanceM !== null && Number.isFinite(routeDistanceM) && dists) {
    let passed = 0;
    for (let i = 0; i < n; i += 1) {
      if (routeDistanceM >= dists[i] + STOP_PASS_MARGIN_M) passed = i + 1;
    }
    let candidate = Math.min(passed, n - 1);
    if (candidate > nearestIndex + 1) candidate = nearestIndex + 1;
    if (
      lastIndex !== null &&
      candidate < lastIndex &&
      !(routeDistanceM < dists[lastIndex - 1] - STOP_REGRESS_RESET_M)
    ) {
      // 지나온 정류장 핀에서 120m 넘게 뒤로 간 게 아니면 GPS 튐으로 보고 되돌리지 않는다
      candidate = lastIndex;
    }
    return Math.max(0, Math.min(candidate, n - 1));
  }
  let idx = nearestIndex;
  if (lastIndex !== null && idx < lastIndex) {
    const dToLast = haversineMeters(position, stops[lastIndex]);
    if (dToLast <= ARRIVE_THRESHOLD_M) idx = lastIndex;
  }
  return idx;
}

/** 일시적인 GPS 오류 뒤 다시 위치 추적을 시작하기까지 기다리는 시간(ms) */
const GPS_RETRY_DELAY_MS = 2000;
const GPS_PERMISSION_RETRY_DELAY_MS = 8000;

/**
 * 인앱 실시간 GPS 내비 훅.
 * - `startGps()`: navigator.geolocation.watchPosition 으로 현재 위치 추적
 * - 가장 가까운 정류장·다음 정류장까지 직선 거리와 150m 이내 도착 여부를 계산만 한다.
 * - 내비 실행 중에는 도착 알림·진동·소리·브라우저 Notification 을 보내지 않는다.
 * - 터널·실내 등으로 위치 확인이 잠시 실패해도 내비를 자동 종료하지 않고
 *   오류 문구만 보여 준 뒤 다시 추적한다(종료는 사용자가 직접 누르거나, 하행 종점 도착 안내가
 *   끝난 뒤 RoutePage 의 종점 자동 종료가 `stop()` 을 부를 때만).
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
  /** 직전 현재 정류장 인덱스 — GPS 튐으로 뒤로 되돌아가지 않게 하는 히스테리시스 */
  const lastStopIndexRef = useRef<number | null>(null);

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
    lastStopIndexRef.current = null;
    setMode('idle');
    setPosition(null);
    setAccuracy(null);
    setHeading(null);
    setGpsError(null);
    setLastUpdated(null);
  }, [clearTimers]);

  const startGps = useCallback(() => {
    clearTimers();
    lastStopIndexRef.current = null;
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
    lastStopIndexRef.current = null;
    setPosition(null);
    setAccuracy(null);
    setHeading(null);
    setGpsError(null);
    setLastUpdated(null);
    // 내비 중에 정류장 목록만 갱신된 경우에는 종료하지 않고 추적을 다시 건다.
    if (modeRef.current === 'gps') beginWatch();
  }, [stopsKey, clearTimers, beginWatch]);

  // 각 정류장의 경로 진행 거리(폴리라인 스냅) — 정류장 목록·경로가 바뀔 때만 다시 계산
  const stopRouteDistances = useMemo(
    () => computeStopRouteDistances(stops, routePolyline ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stopsKey, routePolyline],
  );

  const progress = useMemo<NavProgress>(() => {
    if (mode === 'idle' || !position || stops.length === 0) {
      lastStopIndexRef.current = null;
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

    const snap =
      routePolyline && routePolyline.length >= 2 ? snapToPolyline(routePolyline, position) : null;
    const routeDistanceM = snap ? snap.distanceM : null;

    // 폴리라인 진행 거리 기준으로 정류장 핀을 15m 지나면 즉시 다음 정류장으로 전환
    const currentIndex = decideCurrentStopIndex({
      stops,
      position,
      routeDistanceM,
      stopRouteDistances,
      lastIndex: lastStopIndexRef.current,
    });
    lastStopIndexRef.current = currentIndex;

    const nearestIndex = findNearestStopIndex(position, stops);
    const distanceToNearestM = haversineMeters(position, stops[nearestIndex]);
    const distanceToCurrentM = haversineMeters(position, stops[currentIndex]);
    let nextIndex: number | null;
    let distanceToNextM: number | null = null;
    let isAtLastStop = false;
    const lastDist = stopRouteDistances ? stopRouteDistances[stops.length - 1] : null;
    const passedLast =
      routeDistanceM !== null && typeof lastDist === 'number' && routeDistanceM >= lastDist + STOP_PASS_MARGIN_M;

    if (currentIndex === stops.length - 1 && (distanceToCurrentM <= ARRIVE_THRESHOLD_M || passedLast)) {
      isAtLastStop = true;
      nextIndex = null;
    } else if (distanceToCurrentM <= ARRIVE_THRESHOLD_M) {
      nextIndex = currentIndex + 1;
      distanceToNextM = haversineMeters(position, stops[nextIndex]);
    } else {
      nextIndex = currentIndex;
      distanceToNextM = distanceToCurrentM;
    }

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
      routeDistanceM,
      routeOffsetM: snap ? snap.offsetM : null,
      gpsError,
      lastUpdated,
    };
  }, [mode, position, accuracy, heading, gpsError, lastUpdated, stops, routePolyline, stopRouteDistances]);

  return { progress, startGps, stop };
}
