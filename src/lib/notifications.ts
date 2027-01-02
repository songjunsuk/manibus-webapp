import type { PushSubscriptionPayload } from '../types';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

/** 배포 경로(예: GitHub Pages `/manibus-webapp/`)를 반영한 정적 자산 URL */
const BASE_URL = import.meta.env.BASE_URL || '/';
const assetUrl = (path: string) => `${BASE_URL}${path.replace(/^\//, '')}`;
/** 아이콘 캐시 무효화용 버전 쿼리 (sw.js CACHE_NAME v57과 동일) */
const ICON_URL = assetUrl('icons/icon-192.png?v=57');

/** 출발 시각 - leadMinutes 를 실제 Date 로 계산 (자정 넘김 포함) */
export function computeAlarmTime(
  dateKey: string,
  startHHMM: string,
  leadMinutes: number,
): Date | null {
  const [year, month, day] = dateKey.split('-').map((v) => parseInt(v, 10));
  const [hour, minute] = startHHMM.split(':').map((v) => parseInt(v, 10));
  if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) return null;
  const target = new Date(year, month - 1, day, hour, minute, 0, 0);
  target.setMinutes(target.getMinutes() - leadMinutes);
  return target;
}

export function notificationSupport(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission as NotificationPermissionState;
}

export function getVapidPublicKey(): string | undefined {
  const key = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
  return key.length > 0 ? key : undefined;
}

export async function ensureNotificationPermission(): Promise<NotificationPermissionState> {
  const support = notificationSupport();
  if (support === 'unsupported') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return (await Notification.requestPermission()) as NotificationPermissionState;
  } catch {
    return Notification.permission as NotificationPermissionState;
  }
}

async function getActiveRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? null;
  } catch {
    return null;
  }
}

/** 등록된 서비스 워커가 없으면 활성화될 때까지 잠시 기다린다 (앱 첫 로드 직후 '휴대폰 알림 켜기') */
async function getReadyRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

/** 앱이 열려 있을 때의 로컬 알림 (Service Worker 있으면 showNotification, 없으면 Notification) */
export async function showLocalNotification(
  title: string,
  body: string,
  tag: string,
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const reg = await getActiveRegistration();
  if (reg) {
    try {
      await reg.showNotification(title, {
        body,
        tag,
        icon: ICON_URL,
        badge: ICON_URL,
        data: { url: BASE_URL },
      });
      return true;
    } catch {
      // 아래 Notification 폴백 시도
    }
  }
  try {
    new Notification(title, { body, tag, icon: ICON_URL });
    return true;
  } catch {
    return false;
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

/**
 * Web Push 구독(PushManager). VAPID 공개키와 서비스 워커가 준비된 배포 환경에서만 성공합니다.
 * 실패하면 null 을 반환하고, 앱은 열려 있을 때의 로컬 알림으로 계속 동작합니다.
 */
export async function subscribeWebPush(
  vapidPublicKey: string,
): Promise<PushSubscriptionPayload | null> {
  if (typeof window === 'undefined') return null;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  try {
    const reg = await getReadyRegistration();
    if (!reg || !reg.pushManager) return null;
    const existing = await reg.pushManager.getSubscription();
    const subscription =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      }));
    const json = subscription.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!json.endpoint || !p256dh || !auth) return null;
    return { endpoint: json.endpoint, p256dh, auth, alarm_enabled: true, lead_minutes: 10 };
  } catch (error) {
    console.warn('[manibus] Web Push 구독 실패:', error);
    return null;
  }
}
