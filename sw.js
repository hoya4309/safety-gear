// 앱 화면 파일을 캐시해 설치형 앱처럼 빠르게 열리게 합니다.
// 데이터(Firebase)는 캐시하지 않고 항상 실시간으로 받아옵니다.
const CACHE = 'safety-gear-v3601';
const SHELL = [
  './',
  './index.html',
  './config.js',
  './features-v3.js',
  './features-v3.2-additions.js',
  './features-v3.3-additions.js',
  './features-v3.4-recipient-target.js',
  './features-v3.5-serial-inventory.js',
  './features-v3.6-partner-ui.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const LIBS = ['cdnjs.cloudflare.com', 'www.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;

  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
  } else if (LIBS.includes(url.hostname) && /\.js$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(r => r || fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return res;
      }))
    );
  }
});
