/* 마니버스 PWA Service Worker
 * - 앱 셸 캐시(오프라인에서도 마지막 화면 표시)
 * - Web Push 수신 표시(백그라운드 10분 전 알람 등)
 * - 앱에서 보낸 로컬 알림 표시 메시지 처리
 * - GitHub Pages 하위 경로(/manibus-webapp/) 와 루트 경로 배포를 모두 지원하도록
 *   등록 스코프(self.registration.scope)에서 기준 경로를 계산합니다.
 */
const BASE = (() => {
  try {
    const scopePath = new URL(self.registration.scope).pathname;
    return scopePath.endsWith('/') ? scopePath : `${scopePath}/`;
  } catch (e) {
    return new URL(self.location.href).pathname.replace(/sw\.js$/, '');
  }
})();

const asset = (path) => `${BASE}${path}`;
const ROOT_URL = BASE;
const INDEX_URL = asset('index.html');

const CACHE_NAME = 'manibus-shell-v54';
const ICON_VER = '?v=54';
const SHELL_ASSETS = [
  ROOT_URL,
  INDEX_URL,
  asset('manifest.webmanifest'),
  asset(`favicon.svg${ICON_VER}`),
  asset(`favicon-32.png${ICON_VER}`),
  asset(`icons/icon-192.png${ICON_VER}`),
  asset(`icons/icon-512.png${ICON_VER}`),
  asset(`icons/icon-maskable-512.png${ICON_VER}`),
  asset(`icons/apple-touch-icon.png${ICON_VER}`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE)) return;

  // 화면 이동(navigation): 네트워크 우선, 실패 시 캐시된 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_URL, copy));
          return res;
        })
        .catch(() => caches.match(INDEX_URL).then((cached) => cached || caches.match(ROOT_URL))),
    );
    return;
  }

  // 해시가 붙은 빌드 자산·아이콘·매니페스트·회전/카메라 JSON: 캐시 우선 + 백그라운드 갱신
  if (
    url.pathname.startsWith(asset('assets/')) ||
    url.pathname.startsWith(asset('icons/')) ||
    url.pathname.startsWith(asset('routes-nav/')) ||
    url.pathname.startsWith(asset('cameras/')) ||
    url.pathname === asset('manifest.webmanifest') ||
    url.pathname === asset('favicon.svg') ||
    url.pathname === asset('favicon-32.png')
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});

// Web Push 수신 (Supabase Edge Function / FCM 등에서 보낸 payload)
// 알림을 탭하면 payload.url 로 이동한다. '/' 또는 빈 값이면 앱 첫 화면(ROOT_URL, 하위 경로 포함).
function resolveNotifyUrl(raw) {
  if (!raw || raw === '/' || raw === '.') return ROOT_URL;
  try {
    return new URL(raw, ROOT_URL).href;
  } catch (e) {
    return ROOT_URL;
  }
}

self.addEventListener('push', (event) => {
  let payload = { title: '마니버스', body: '새 알림이 도착했어요.', url: ROOT_URL, tag: 'manibus-push' };
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch (e) {
      payload.body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: asset(`icons/icon-192.png${ICON_VER}`),
      badge: asset(`icons/icon-192.png${ICON_VER}`),
      tag: payload.tag || 'manibus-push',
      data: { url: resolveNotifyUrl(payload.url) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || ROOT_URL;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client) {
            client.navigate(target).catch(() => undefined);
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

// 앱이 열려 있을 때 로컬 타이머로 만든 알림도 Service Worker 를 통해 표시
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SHOW_NOTIFICATION') {
    event.waitUntil(
      self.registration.showNotification(data.title || '마니버스', {
        body: data.body || '',
        icon: asset(`icons/icon-192.png${ICON_VER}`),
        badge: asset(`icons/icon-192.png${ICON_VER}`),
        tag: data.tag || 'manibus-local',
        data: { url: resolveNotifyUrl(data.url) },
      }),
    );
  }
});
