// Luôn ưu tiên bản mới trên mạng; mất mạng thì dùng bản đã lưu.
const NAME = 'mindmap-studio-v2', FILES = ['./', 'app.css', 'app.js', 'core.js', 'drive.js', 'stickers.js', 'store.js', 'icon.svg', 'manifest.webmanifest'];
const plain = u => u.split(/[?#]/)[0];   // mỗi tệp chỉ giữ một bản, là bản mới nhất
self.addEventListener('install', e => { e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('mindmap-studio-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = plain(e.request.url);
  e.respondWith(fetch(e.request.mode === 'navigate' ? key : e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(NAME).then(x => x.put(key, c)); } return r; }).catch(() => caches.match(key)));
});
