// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
const CACHE = 'smart-schedule-v1';
const ASSETS = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/schedule.js', 'js/storage.js', 'js/ui.js', 'js/kwgt.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// Сначала кэш, в фоне обновление: приложение открывается офлайн, а новая версия подхватывается при следующем запуске.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit || c.match('index.html'));
    return hit || net;
  }));
});
