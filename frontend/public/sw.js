/* CUni Exam Safe Network-First Service Worker (v2.3.0)
 * - Enables standalone PWA installation ("Add to Home Screen") on Android/iOS/Desktop.
 * - NEVER caches /api/*, SSE streams, or dynamic JSON so live exam & grade updates stay instant.
 * - Uses Cache-First ONLY for immutable Vite hashed /assets/* bundles and offline fallback icons.
 */

const CACHE_VERSION = 'cuni-exam-static-v2.3.0';
const CORE_PRECACHE = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/brand/cmc-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(CORE_PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('cuni-exam-') && key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function buildOfflineHtml() {
  return new Response(
    `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>CUni Exam – Đang ngoại tuyến</title>
    <style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:linear-gradient(140deg,#00204A 0%,#0055B8 55%,#0089D6 100%);color:#fff;box-sizing:border-box}
      .card{max-width:380px;width:100%;background:rgba(11,22,40,0.88);border:1px solid rgba(124,212,255,0.28);border-radius:20px;padding:28px 22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.35)}
      img{width:56px;height:56px;border-radius:14px;margin-bottom:14px}
      h1{font-size:18px;margin:0 0 8px}
      p{font-size:13px;line-height:1.55;color:#cbd5e1;margin:0 0 20px}
      button{appearance:none;border:0;width:100%;padding:12px 16px;border-radius:12px;background:#009FE3;color:#fff;font-weight:700;font-size:14px;cursor:pointer}
    </style>
  </head>
  <body>
    <div class="card">
      <img src="/icons/icon-192.png" alt="CUni Exam" />
      <h1>Không có kết nối Internet</h1>
      <p>CUni Exam cần kết nối mạng để tải đề thi và đồng bộ điểm số mới nhất. Vui lòng kiểm tra Wi-Fi / 4G rồi thử lại.</p>
      <button onclick="window.location.reload()">Thử kết nối lại</button>
    </div>
  </body>
</html>`,
    {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    }
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, SSE streams, Swagger docs, or health checks
  const accept = request.headers.get('accept') || '';
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/swagger/') ||
    url.pathname === '/health' ||
    url.pathname === '/sw.js' ||
    accept.includes('text/event-stream')
  ) {
    return;
  }

  // SPA navigations: strictly Network-First so app updates are always immediate
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || buildOfflineHtml();
        })
    );
    return;
  }

  // Immutable Vite hashed bundles (/assets/*): Cache-First for snappy mobile launches
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // Static icons & manifest: Network-First with cache fallback
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});
