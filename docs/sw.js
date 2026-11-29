/* عامل الخدمة: يجعل البرنامج قابلاً للتثبيت ويفتح الواجهة بدون اتصال.
 * البيانات لا تُخزَّن هنا أبداً: طلبات الخادم (Google) تمر مباشرة دائماً.
 * الواجهة تُجلب من الشبكة أولاً، فيصل أي تحديث منشور فوراً، والنسخة المخزنة احتياط عند انقطاع الشبكة.
 */
const CACHE = 'pdc-shell-v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});
