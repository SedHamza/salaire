// Kayjib ljdid mn l'internet, w ila ma kaynch kaykhdem b li m9eyed.
const OCR = 'salaire-ocr-1', C = 'salaire-16', FILES = ['./', 'index.html', 'style.css', 'theme.js', 'icons.js', 'logic.js', 'crypto.js', 'i18n.js', 'charts.js', 'receipt.js', 'scan.js', 'sync.js', 'app.js', 'icon.svg', 'icon.png', 'manifest.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('salaire-') && x !== C && x !== OCR).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.url.includes('/ocr/')) { // big files that never change: kept after the first receipt
    e.respondWith(caches.open(OCR).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) await c.put(e.request, r.clone()); return r; }));
    return;
  }
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request)));
});
