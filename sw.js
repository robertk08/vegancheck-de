/* Offline zuerst: Die App startet aus dem Speicher, auch ohne Netz. Eine neue Fassung wird im
   Hintergrund vollständig geladen und gilt ab dem nächsten Start – nie ein Mischmasch aus Alt
   und Neu. VERSION setzt tools/version.mjs aus dem Inhalt der Dateien; ohne neue VERSION
   sehen Besucher keine Änderung. */
const VERSION = '5fe130a6af';
const SHELL_CACHE = 'vegancheck-' + VERSION, DB_CACHE = 'vegancheck-db', IMG_CACHE = 'vegancheck-bilder', LIB_CACHE = 'vegancheck-ocr';
const SHELL = [
  './', 'index.html', 'styles.css', 'namen.js', 'rules.js', 'verdict.js', 'db.js', 'details.js', 'app.js',
  'icon.svg', 'manifest.webmanifest', 'vendor/zxing-0.21.3.min.js'
];

self.addEventListener('install', (e) => {
  // 'reload' umgeht den HTTP-Speicher; addAll ist alles oder nichts
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  const keep = [SHELL_CACHE, DB_CACHE, IMG_CACHE, LIB_CACHE];
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('vegancheck') && !keep.includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Speicher begrenzen: die ältesten Einträge zuerst. */
async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}

/** Aus dem Speicher, sonst aus dem Netz – und dann für später behalten. */
async function cacheFirst(e, name, max, { request = e.request, sameFile = false } = {}) {
  const c = await caches.open(name);
  const hit = await c.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil((async () => {
        if (sameFile) await c.delete(request, { ignoreSearch: true });     // ältere Fassung desselben Pakets
        await c.put(request, copy);
        if (Math.random() < 0.1) await trim(name, max);
      })().catch(() => {}));
    }
    return res;
  } catch (err) {
    const old = sameFile && await c.match(request, { ignoreSearch: true });
    if (old) return old;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    if (/\/db\//.test(url.pathname)) { e.respondWith(cacheFirst(e, DB_CACHE, 700, { sameFile: true })); return; }
    e.respondWith((async () => {
      const c = await caches.open(SHELL_CACHE);
      return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await c.match('index.html'))) || fetch(req);
    })());
    return;
  }
  // Produktfotos ändern unter derselben Adresse nie ihren Inhalt (Fassung steht im Namen)
  if (/^images\.open(food|beauty|petfood|products)facts\.org$/.test(url.hostname)) {
    e.respondWith(cacheFirst(e, IMG_CACHE, 400, { request: new Request(req.url, { mode: 'cors', credentials: 'omit' }) }));
    return;
  }
  if (url.hostname === 'cdn.jsdelivr.net' && /tesseract/.test(url.pathname)) e.respondWith(cacheFirst(e, LIB_CACHE, 20));
});
