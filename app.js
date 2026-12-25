/* VeganCheck – Barcode scannen, sofort sehen: vegan, vegetarisch oder keins von beidem.
   Zuerst antwortet die eingebaute Datenbank (db.js), das Netz frischt nur auf.
   Daten: Open Food Facts & Schwesterprojekte (ODbL), USDA FoodData Central.
   Läuft vollständig im Browser; Verlauf und Zwischenspeicher bleiben auf dem Gerät. */
'use strict';

/* ================================================================== Daten */

const FIELDS = [
  'code', 'product_name', 'product_name_de', 'brands', 'quantity',
  'image_front_small_url', 'image_front_url',
  'labels_tags', 'ingredients_analysis_tags', 'ingredients',
  'ingredients_text_de', 'ingredients_text',
  'nutriments', 'allergens_tags', 'traces_tags',
  'nutriscore_grade', 'nova_group', 'categories_tags', 'categories_hierarchy',
  'image_ingredients_url', 'generic_name', 'generic_name_de',
  'additives_tags', 'stores', 'origins', 'manufacturing_places', 'ecoscore_grade', 'serving_size', 'last_modified_t'
].join(',');
const LIST_FIELDS = 'code,product_name,product_name_de,brands,quantity,image_front_small_url,labels_tags,ingredients_analysis_tags';

// Lebensmittel zuerst; die anderen nur, wenn dort nichts liegt.
const FOOD = { hosts: ['https://world.openfoodfacts.org', 'https://de.openfoodfacts.org'], name: 'Open Food Facts', site: 'https://de.openfoodfacts.org' };
const OTHER_SOURCES = [
  { hosts: ['https://world.openbeautyfacts.org'], name: 'Open Beauty Facts', site: 'https://de.openbeautyfacts.org' },
  { hosts: ['https://world.openpetfoodfacts.org'], name: 'Open Pet Food Facts', site: 'https://de.openpetfoodfacts.org' },
  { hosts: ['https://world.openproductsfacts.org'], name: 'Open Products Facts', site: 'https://de.openproductsfacts.org' }
];
// USDA FoodData Central: Markenprodukte aus den USA (Importware), mit Zutatenliste.
// DEMO_KEY ist stark limitiert – eigener kostenloser Schlüssel: https://fdc.nal.usda.gov/api-key-signup
const USDA_KEY = 'DEMO_KEY';
// Ältere Suche von Open Food Facts; die Server lehnen unter Last oft ab, daher mehrere.
const SEARCH_HOSTS = ['https://world.openfoodfacts.org', 'https://de.openfoodfacts.org'];

const HISTORY_KEY = 'vc.history.v2';
const CACHE_KEY = 'vc.p6.';
const CACHE_TTL = 7 * 24 * 3600 * 1000;
const HISTORY_MAX = 300;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = (ms) => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

/* Zwischenspeicher: ein Schlüssel je Produkt, damit ein Lesezugriff nicht alles entpackt.
   Abgelaufenes bleibt liegen – offline ist es besser als nichts. */
const CACHE_MAX = 400;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} }
};
function cacheEntry(code) { return store.get(CACHE_KEY + code); }
function cacheRead(code) { const e = cacheEntry(code); return e && e.p; }
function cacheWrite(code, product) {
  const codes = (store.get(CACHE_KEY) || []).filter((c) => c !== code);
  codes.push(code);
  while (codes.length > CACHE_MAX) store.del(CACHE_KEY + codes.shift());
  // Speicher voll? Älteste Hälfte räumen und noch einmal versuchen
  if (!store.set(CACHE_KEY + code, { t: Date.now(), p: product })) {
    codes.splice(0, codes.length >> 1).forEach((c) => store.del(CACHE_KEY + c));
    store.set(CACHE_KEY + code, { t: Date.now(), p: product });
  }
  store.set(CACHE_KEY, codes);
}

/** Langsames oder teures Netz: nichts ungefragt nachladen. */
const slowNet = () => { const c = navigator.connection; return !!c && (c.saveData || /2g/.test(c.effectiveType || '')); };

class Busy extends Error {}

/** Eine Open-*-Facts-Quelle. Antwortet der erste Server nicht zügig, fragt der zweite schon parallel. */
async function offLookup(source, code) {
  const ask = async (host, ms) => {
    const res = await fetch(`${host}/api/v2/product/${code}.json?lc=de&cc=de&fields=${FIELDS}`, { signal: timeout(ms) });
    if (res.status === 404) return false;
    if (!res.ok) throw new Busy(source.name);
    const data = await res.json();
    if (!data || data.status === 0 || !data.product) return false;
    return Object.assign(data.product, { code: data.product.code || code, _source: source.name, _site: source.site });
  };
  const [one, two = one] = source.hosts;
  for (const wait of [0, 600, 1600]) {
    if (wait) await sleep(wait);
    if (navigator.onLine === false) break;
    try {
      let answered = false;
      const first = ask(one, 9000).then((r) => { answered = true; return r; });
      const second = (async () => {
        await Promise.race([first.catch(() => {}), sleep(1500)]);
        return answered ? first : ask(two, 9000);
      })();
      return (await Promise.any([first, second])) || null;
    } catch (_) { /* beide überlastet: kurz warten */ }
  }
  throw new Busy(source.name);
}

/** USDA: sucht im Feld gtinUpc; dort liegen Codes mal mit, mal ohne führende Nullen. */
async function usdaLookup(code) {
  const bare = code.replace(/^0+/, '');
  const forms = [...new Set([bare.padStart(12, '0'), bare.padStart(13, '0'), bare.padStart(14, '0'), bare])];
  const q = forms.map((f) => `gtinUpc:${f}`).join(' OR ');
  const res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?dataType=Branded&pageSize=1&api_key=${USDA_KEY}&query=${encodeURIComponent(q)}`, { signal: timeout(7000) });
  if (!res.ok) throw new Busy('USDA');
  const f = ((await res.json()).foods || [])[0];
  if (!f || f.gtinUpc.replace(/^0+/, '') !== bare) return null;
  const title = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
  return {
    code, product_name: title(f.description), brands: title(f.brandName || f.brandOwner),
    quantity: f.packageWeight || '', ingredients_text: (f.ingredients || '').toLowerCase(),
    categories_tags: [], _source: 'USDA FoodData Central', _site: `https://fdc.nal.usda.gov/food-details/${f.fdcId}/details`
  };
}

/** Codes, unter denen dasselbe Produkt liegen kann (UPC-A ↔ EAN-13, führende Nullen). */
function variants(code) {
  const v = new Set([code]);
  if (code.length === 12) v.add('0' + code);
  if (/^0/.test(code) && code.length >= 13) v.add(code.slice(1));
  if (code.length === 8) v.add(code.padStart(13, '0'));
  return [...v];
}

/** Erstes Ergebnis ≠ null aus mehreren parallel laufenden Abfragen. */
function firstFound(promises) {
  return new Promise((resolve, reject) => {
    let pending = promises.length, failed = 0;
    if (!pending) resolve(null);
    for (const p of promises) {
      p.then((r) => { if (r) resolve(r); }, () => { failed++; })
        .finally(() => { if (--pending === 0) failed === promises.length ? reject(new Busy('alle')) : resolve(null); });
    }
  });
}

const inflight = new Map();

/** Alle Quellen im Netz: erst Open Food Facts, dann alle anderen gleichzeitig. */
async function fetchOnline(code) {
  let busy = false;
  try {
    const p = await offLookup(FOOD, code);
    if (p) return p;
  } catch (_) { busy = true; }
  const more = [
    ...variants(code).slice(1).map((c) => offLookup(FOOD, c)),
    ...OTHER_SOURCES.map((s) => offLookup(s, code)),
    usdaLookup(code)
  ];
  try {
    const p = await firstFound(more);
    if (p || !busy) return p;
  } catch (_) { /* alles überlastet */ }
  throw new Busy('offline');
}

/** Produkt zu einem Barcode: Zwischenspeicher, eingebaute Datenbank, dann das Netz. */
function fetchProduct(code) {
  const cached = cacheRead(code);
  if (cached) return Promise.resolve(cached);
  if (inflight.has(code)) return inflight.get(code);
  const job = (async () => {
    const local = DB.product(code).catch(() => { throw new Busy('Paket'); });
    // Lädt das Paket langsam, darf das Netz gleichzeitig loslaufen – der Schnellere gewinnt.
    const quick = await Promise.race([local.then((p) => ({ p }), () => ({ p: null })), sleep(2500)]);
    if (quick && quick.p) return quick.p;
    if (quick) return fetchOnline(code);
    const online = fetchOnline(code), must = (p) => { if (!p) throw new Busy('leer'); return p; };
    return Promise.any([local.then(must), online.then(must)]).catch(() => online);
  })();
  inflight.set(code, job);
  job.then((p) => { if (p && !p._db) cacheWrite(code, p); }, () => {}).finally(() => inflight.delete(code));
  return job;
}

/** Leise auffrischen: höchstens einmal am Tag je Produkt, nie im Sparmodus. Liefert nur echte Änderungen. */
const refreshed = new Set();
async function refresh(code, shown) {
  const entry = cacheEntry(code);
  if (shown._generic || refreshed.has(code) || slowNet() || navigator.onLine === false || (entry && Date.now() - entry.t < CACHE_TTL)) return null;
  if (shown._source && shown._source !== FOOD.name) return null;
  refreshed.add(code);
  const fresh = await offLookup(FOOD, code);
  if (!fresh) return null;
  const p = mergeProducts(fresh, await DB.product(code).catch(() => null));
  for (const k of ['_ocr', '_ocrTried']) if (shown[k] && !ingredientsText(p)) p[k] = shown[k];
  cacheWrite(code, p);
  return signature(p) !== signature(shown) ? p : null;
}
/** Prüfziffer von EAN-8/13, UPC-A und GTIN-14 – fängt Lesefehler der Kamera ab. */
function validCode(code) {
  if (![8, 12, 13, 14].includes(code.length)) return false;
  const d = [...code].reverse().map(Number);
  return (10 - d.slice(1).reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === d[0];
}

/** Suche im Netz: der schnelle Suchdienst, sonst die alte Suche über mehrere Server. */
const searchCache = new Map();
async function searchOnline(terms, signal) {
  if (searchCache.has(terms)) return searchCache.get(terms);
  const words = terms.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !/^(and|or|not)$/.test(w));
  if (!words.length) return [];
  const get = async (url, ms, pick) => {
    const ctl = new AbortController(), stop = () => ctl.abort(), timer = setTimeout(stop, ms);
    if (signal) signal.addEventListener('abort', stop, { once: true });
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Busy('Suche');
      return pick(await res.json()) || [];
    } finally { clearTimeout(timer); }
  };
  const tries = [
    () => get(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(words.join(' AND ') + ' AND countries:"en:germany"')}&page_size=24&langs=de&sort_by=-unique_scans_n&fields=${LIST_FIELDS},labels`, 6000,
      (d) => (d.hits || []).map((h) => Object.assign(h, { labels_tags: h.labels, brands: [].concat(h.brands || []).map((b) => b.replace(/^[a-z]{2}:/, '')).join(', ') }))),
    ...SEARCH_HOSTS.slice(0, 2).map((host) => () => get(`${host}/cgi/search.pl?action=process&json=1&page_size=24&sort_by=unique_scans_n&fields=${LIST_FIELDS}&search_simple=1&search_terms=${encodeURIComponent(terms)}&tagtype_0=countries&tag_contains_0=contains&tag_0=en:germany`, 6000, (d) => d.products))
  ];
  for (const t of tries) {
    if (signal && signal.aborted) throw new DOMException('abgebrochen', 'AbortError');
    try { const list = await t(); searchCache.set(terms, list); return list; } catch (_) { /* nächster Server */ }
  }
  throw new Busy('Suche');
}

/* ================================================================ Verlauf */

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (_) { return []; }
}
function saveHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX))); } catch (_) {}
  renderRecent();
}
function addHistory(code, product, v) {
  const all = loadHistory();
  const prev = all.find((e) => e.code === code);
  saveHistory([{
    code, name: productTitle(product), v, t: Date.now(), fav: !!(prev && prev.fav),
    brand: (product.brands || '').split(',')[0].trim(), img: product.image_front_small_url || ''
  }, ...all.filter((e) => e.code !== code)]);
}
const isFav = (code) => loadHistory().some((e) => e.code === code && e.fav);
function toggleFav(code) {
  const list = loadHistory();
  const e = list.find((x) => x.code === code);
  if (!e) return false;
  e.fav = !e.fav;
  saveHistory(list);
  return e.fav;
}

/* =========================================================== Bausteine */

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NUM = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const NUM2 = new Intl.NumberFormat('de-DE', { maximumSignificantDigits: 2 });
const REL = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });
const DATE = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

function when(t) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'gerade';
  if (d < 3600) return REL.format(-Math.round(d / 60), 'minute');
  if (d < 86400) return REL.format(-Math.round(d / 3600), 'hour');
  if (d < 7 * 86400) return REL.format(-Math.round(d / 86400), 'day');
  return DATE.format(t);
}

const PH = '<svg viewBox="0 0 24 24"><path d="M6 8h12l-1 11H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
/** In Listen reicht das kleinste Foto – ein Drittel der Daten. */
const smaller = (url) => String(url).replace(/\.200\.jpg$/, '.100.jpg');
const thumb = (url, cls = 'thumb') => url
  ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" decoding="async">`
  : `<span class="${cls} thumb-ph">${PH}</span>`;

const ICON = {
  star: '<svg viewBox="0 0 24 24"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.8M8 7.4l4-3.9 4 3.9"/><path d="M8.5 10.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5a2 2 0 0 0-2-2h-1.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  seal: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10"/></svg>'
};

function heroMarkup(v, title, sub, extra = '') {
  return `<div class="hero anim ${v.cls}" role="status">
    <div class="glyph"><svg viewBox="0 0 24 24" aria-hidden="true">${v.glyph}</svg></div>
    <h3>${esc(title)}</h3>${sub ? `<p class="sub">${sub}</p>` : ''}${extra}</div>`;
}

const SHORT = { vegan: 'Vegan', likely: 'Wahrscheinlich vegan', vegetarian: 'Vegetarisch', no: 'Nicht vegetarisch', unknown: 'Unklar' };

function productRow(p, v, withTime = false) {
  const verdict = VERDICTS[v] || VERDICTS.unknown;
  return `<li><button type="button" class="row" data-code="${esc(p.code)}">
    ${thumb(smaller(p.image_front_small_url || p.img || ''))}
    <span class="row-text"><span>${p.fav ? '<span class="star">★</span> ' : ''}${esc(p.name || productTitle(p))}</span>
      <small><span class="t-${v}">${esc(SHORT[v] || verdict.title)}</span>${p.brands || p.brand ? ' · ' + esc((p.brands || p.brand).split(',')[0]) : ''}${p.t && withTime ? ' · ' + esc(when(p.t)) : ''}</small></span>
    <span class="chev"></span>
  </button></li>`;
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2000);
}
const haptic = (ms = 12) => { if (navigator.vibrate) navigator.vibrate(ms); };

/* ================================================================= Sheet */

const sheet = $('#sheet');
const sheetBody = $('#sheet-body');
const stack = [];       // Ansichten im Sheet (für „Zurück“)

function showView(view) {
  $('#sheet-title').textContent = view.title || '';
  $('#sheet-actions').innerHTML = view.actions || '';
  $('#sheet-back').hidden = stack.length < 2;
  sheetBody.scrollTop = 0;
  sheetBody.innerHTML = '';
  view.render(sheetBody, view);
}

/* Zwei Arten: modal (normal) oder halbhoch über der laufenden Kamera –
   dann bleibt der Scanner aktiv und ein neuer Code ersetzt den Inhalt. */
function openSheet(view, { push = false, half = false } = {}) {
  if (!push) stack.length = 0;
  stack.push(view);
  showView(view);
  const wantModal = !half;
  if (sheet.open && sheet.classList.contains('half') === wantModal) {
    sheet.close();                       // Art wechseln
  }
  sheet.classList.toggle('half', half);
  document.body.classList.toggle('has-result', half);
  if (!sheet.open) {
    sheet.classList.remove('closing');
    if (half) sheet.show(); else sheet.showModal();
    document.body.classList.toggle('sheet-open', !half);
  }
}

function closeSheet() {
  if (!sheet.open || sheet.classList.contains('closing')) return;
  sheet.classList.add('closing');
  const done = () => {
    sheet.classList.remove('closing');
    sheet.style.transform = '';
    sheet.close();
    sheet.classList.remove('half', 'expanded');
    document.body.classList.remove('sheet-open', 'has-result');
    shownCode = '';
    stack.length = 0;
    if (location.search) history.replaceState(null, '', location.pathname);
  };
  matchMedia('(prefers-reduced-motion: reduce)').matches ? done() : setTimeout(done, 280);
}

$('#sheet-close').addEventListener('click', closeSheet);
// Tippen auf die Titelleiste schaltet das halbe Sheet zwischen halb und groß
$('.sheet-bar').addEventListener('click', (e) => {
  if (!e.target.closest('button') && sheet.classList.contains('half')) sheet.classList.toggle('expanded');
});
$('#sheet-back').addEventListener('click', () => { stack.pop(); showView(stack[stack.length - 1]); });
sheet.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

// Nach unten ziehen schließt – wie unter iOS.
(() => {
  let startY = null, dy = 0;
  const begin = (y) => { startY = y; dy = 0; sheet.classList.add('dragging'); };
  const move = (y) => {
    if (startY === null) return;
    dy = Math.max(0, y - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  };
  const end = () => {
    if (startY === null) return;
    sheet.classList.remove('dragging');
    startY = null;
    if (sheet.classList.contains('half') && sheet.classList.contains('expanded') && dy > 110) {
      sheet.classList.remove('expanded');          // groß → halb
      sheet.style.transform = '';
      return;
    }
    if (dy > 110) closeSheet();
    else { sheet.style.transition = 'transform .35s var(--ease)'; sheet.style.transform = ''; setTimeout(() => { sheet.style.transition = ''; }, 360); }
  };
  for (const el of [$('.sheet-grabber'), $('.sheet-bar')]) {
    el.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) begin(e.touches[0].clientY); }, { passive: true });
  }
  sheetBody.addEventListener('touchstart', (e) => { if (sheetBody.scrollTop <= 0) begin(e.touches[0].clientY); }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    // Nach oben ziehen vergrößert das halbe Sheet
    if (sheet.classList.contains('half') && startY - e.touches[0].clientY > 50) {
      sheet.classList.add('expanded'); sheet.classList.remove('dragging'); startY = null; return;
    }
    if (e.touches[0].clientY < startY && dy === 0) { sheet.classList.remove('dragging'); startY = null; return; }
    move(e.touches[0].clientY);
  }, { passive: true });
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
})();

/* ============================================================== Ergebnis */

/** Zutatentext mit hervorgehobenen Tierzutaten und Allergenen. */
const ingredientMarkup = (text) => RULES.mark(text).map(({ t, mark }) =>
  (mark ? `<b${mark === 'allergen' ? '' : ` class="t-${mark === 'no' ? 'no' : 'vegetarian'}"`}>${esc(t)}</b>` : esc(t))).join('');

const kv = (k, v, cls = '') => `<li><div class="static kv${cls}"><span class="k">${esc(k)}</span><span class="v">${v}</span></div></li>`;
const amount = (v, unit) => `${(v < 1 ? NUM2 : NUM).format(v)}${unit ? ' ' + unit : ''}`;

/** Eine Zeile, immer sichtbar: Was steckt drin, was könnte in Spuren drin sein? Nie „frei von“. */
function allergenMarkup(p) {
  const a = allergenSummary(p);
  const none = a.known ? 'Keine angegeben' : 'Keine Angaben';
  return `<ul class="list allergens">
    ${kv('Allergene', a.contains.length ? `<b>${esc(a.contains.join(', '))}</b>` : none)}
    ${kv('Spuren', a.traces.length ? esc(a.traces.join(', ')) : none)}</ul>`;
}

function detailsMarkup(p) {
  const { main, more, per, unit } = nutritionRows(p);
  const ns = (p.nutriscore_grade || '').toLowerCase(), es = (p.ecoscore_grade || '').toLowerCase();
  const scores = [
    /^[a-e]$/.test(ns) ? `<span class="score ns-${ns}">Nutri-Score <b>${ns.toUpperCase()}</b></span>` : '',
    /^([a-f]|a-plus)$/.test(es) ? `<span class="score ns-${es[0] === 'f' ? 'e' : es[0]}">Umwelt <b>${es === 'a-plus' ? 'A+' : es.toUpperCase()}</b></span>` : '',
    NOVA_TEXT[p.nova_group] ? `<span class="score">${NOVA_TEXT[p.nova_group]}</span>` : '',
    ...labelNames(p).slice(0, 10).map((l) => `<span class="score">${esc(l)}</span>`)
  ].join('');
  const text = ingredientsText(p), additives = additiveList(p), about = facts(p);
  if (!main.length && !scores && !text && !about.length) return '';
  const title = text ? 'Zutaten, Nährwerte & mehr' : main.length ? 'Nährwerte & mehr' : 'Mehr zum Produkt';

  return `<details class="disclosure">
    <summary class="row"><span class="row-text"><span>${title}</span></span><span class="chev"></span></summary>
    ${scores ? `<div class="chips-row divided">${scores}</div>` : ''}
    ${text ? `<div class="sub-head">Zutaten</div><p class="prose">${ingredientMarkup(text)}</p>` : ''}
    ${additives.length ? `<div class="sub-head">Zusatzstoffe</div><ul class="list">${additives.map((a) =>
      kv(a.code, `${esc(a.name)}${a.level === 'no' || a.level === 'veg' ? ` · <span class="t-${a.level === 'no' ? 'no' : 'vegetarian'}">tierisch</span>` : ''}`)).join('')}</ul>` : ''}
    ${main.length ? `<div class="sub-head">Nährwerte je 100 ${unit}${per ? ` · je Portion (${NUM.format(per.amount)} ${per.unit})` : ''}</div><ul class="list">${main.map((r) =>
      kv(r.name, `${r.light ? `<i class="light l-${r.light}" title="${{ low: 'wenig', mid: 'mittel', high: 'viel' }[r.light]}"></i>` : ''}${amount(r.value, r.unit)}${r.portion !== null ? ` <small>· ${amount(r.portion, r.unit)}</small>` : ''}`,
        r.name.startsWith('davon') ? ' sub' : '')).join('')}</ul>` : ''}
    ${more.length ? `<details class="more"><summary class="row"><span class="row-text"><span>Vitamine, Mineralstoffe & Fettsäuren</span></span><span class="chev"></span></summary><ul class="list">${more.map((r) =>
      kv(r.name, `${amount(r.value, r.unit)}${r.percent !== null && r.percent !== undefined ? ` <small>· ${r.percent} % Tagesbedarf</small>` : ''}`)).join('')}</ul></details>` : ''}
    ${about.length ? `<div class="sub-head">Produkt</div><ul class="list">${about.map(([k, v]) => kv(k, esc(v))).join('')}</ul>` : ''}
  </details>`;
}

function skeleton(body) {
  body.innerHTML = `
    <div class="hero"><div class="sk sk-circle"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>
    <div class="product-card"><div class="product-head"><div class="sk sk-thumb"></div><div class="sk-text"><div class="sk"></div><div class="sk"></div></div></div></div>`;
}

function productView(code) {
  return {
    title: '',
    render(body, view) {
      const top = () => stack[stack.length - 1] === view;
      const show = (p) => {
        renderProduct(body, view, code, p);
        // Schon angezeigt – jetzt leise nachsehen, ob es Neueres gibt
        refresh(code, p).then((fresh) => { if (fresh && top()) renderProduct(body, view, code, fresh, true); }, () => {});
      };
      const cached = cacheRead(code);
      if (cached) { show(cached); return; }
      // Aus der eingebauten Datenbank meist in Millisekunden: Platzhalter nur, wenn es dauert
      const wait = setTimeout(() => { if (top()) skeleton(body); }, 120);
      fetchProduct(code).then((p) => {
        clearTimeout(wait);
        if (!top()) return;                                // inzwischen weiter navigiert
        if (p) show(p); else renderNotFound(body, code);
      }, () => {
        clearTimeout(wait);
        if (!top()) return;
        view.offline = true;
        body.innerHTML = heroMarkup(VERDICTS.unknown, 'Keine Verbindung',
          'Geht automatisch weiter, sobald wieder Netz da ist.', `<div><button class="btn" type="button" data-retry="${esc(code)}">Erneut versuchen</button></div>`);
      });
    }
  };
}

function renderProduct(body, view, code, p, quiet = false) {
  const open = quiet ? [...body.querySelectorAll('details')].map((d) => d.open) : [], scroll = body.scrollTop;
  view.offline = false;
  const { verdict, reasons, veganLabel } = assess(p);
  const meta = [p.brands && p.brands.split(',')[0], p.quantity].filter(Boolean).join(' · ');
  const sourceNote = p._source && p._source !== 'Open Food Facts' ? `<br><small>Quelle: ${esc(p._source)}</small>` : '';
  $('#sheet-title').textContent = productTitle(p);
  if (!quiet) haptic(verdict.key === 'vegan' || verdict.key === 'likely' ? 15 : [20, 60, 20]);

  body.innerHTML = `
    ${heroMarkup(verdict, verdict.title, esc(verdict.sub), veganLabel ? `<div><span class="seal">${ICON.seal}Vegan-Siegel</span></div>` : '')}
    <div class="product-card anim">
      <div class="product-head">${thumb(p.image_front_small_url || p.image_front_url)}
        <div><div class="name">${esc(productTitle(p))}</div><div class="meta">${esc(meta || (p._generic ? 'Lebensmittel allgemein' : 'Barcode ' + code))}${sourceNote}</div></div>
      </div>
      ${reasons.length ? `<ul class="reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${allergenMarkup(p)}
    </div>
    ${verdict.key === 'unknown' ? `<div class="btn-col">${photoButton('Zutatenliste fotografieren und prüfen')}</div><div id="photo-result"></div>` : ''}
    <div class="actions">
      <button type="button" class="action" data-fav="${esc(code)}" aria-pressed="${isFav(code)}">${ICON.star}<span>${isFav(code) ? 'Gemerkt' : 'Merken'}</span></button>
      <button type="button" class="action" data-share="${esc(code)}">${ICON.share}<span>Teilen</span></button>
      ${p._generic ? '' : `<a class="action" href="${esc(p._site || 'https://de.openfoodfacts.org')}${p._source === 'USDA FoodData Central' ? '' : '/produkt/' + encodeURIComponent(code)}" target="_blank" rel="noopener">${ICON.edit}<span>${p._source === 'USDA FoodData Central' ? 'Quelle' : 'Korrigieren'}</span></a>`}
    </div>
    ${detailsMarkup(p)}
    <section id="alts-wrap" hidden><span class="section-title">Vegane Alternativen</span><div class="alts" id="alts"></div></section>
    <p class="footnote">Ohne Gewähr – Rezepturen ändern sich. Im Zweifel die Verpackung lesen.</p>`;

  if (quiet) { body.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; }); body.scrollTop = scroll; body.querySelectorAll('.anim').forEach((e) => e.classList.remove('anim')); }
  addHistory(code, p, verdict.key);
  view.product = p;
  if (p._generic) { if (verdict.key !== 'vegan' && verdict.key !== 'likely') loadAlternatives(p, view); return; }
  if (!slowNet() && !ingredientsText(p) && !(p.ingredients || []).length && p.image_ingredients_url && !p._ocrTried) readPhoto(code, p, view);
  else if (verdict.key === 'unknown' && !p._similar && !p._similarTried) askSimilar(code, p, view);
  if (verdict.key !== 'vegan' && verdict.key !== 'likely') loadAlternatives(p, view);
}

/* Viele Produkte haben ein Foto der Zutatenliste, aber keinen abgetippten Text.
   Dann liest Tesseract es direkt im Browser – erst bei Bedarf geladen. */
let ocrWorker = null;
async function readPhoto(code, p, view) {
  const card = $('.product-card', sheetBody);
  const note = document.createElement('p');
  note.className = 'ocr-note';
  note.innerHTML = '<span class="spinner"></span>Lese das Foto der Zutatenliste …';
  if (card) card.appendChild(note);
  p._ocrTried = true;
  try {
    if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
    if (!ocrWorker) ocrWorker = await Tesseract.createWorker(['deu', 'eng', 'fra']);
    // Erst das mittlere Foto (400 px, schnell); nur wenn das nichts Brauchbares ergibt, das große.
    for (const url of [p.image_ingredients_url, p.image_ingredients_url.replace(/\.\d+\.jpg$/, '.full.jpg')]) {
      const { data } = await ocrWorker.recognize(url);
      const text = cleanOcr(data.text || '');
      if (text && plausibleOcr(text)) { p._ocr = text; cacheWrite(code, p); break; }
    }
  } catch (_) { /* Foto nicht lesbar – Ergebnis bleibt */ }
  if (stack[stack.length - 1] !== view) return;
  if (p._ocr) renderProduct(sheetBody, view, code, p);
  else { note.remove(); if (assess(p).verdict.key === 'unknown') askSimilar(code, p, view); }
}

/** Immer noch unklar? Gleichnamige Produkte befragen – nur bei klarer Mehrheit. */
async function askSimilar(code, p, view) {
  p._similarTried = true;
  const stop = new Set(['bio', 'mit', 'und', 'der', 'die', 'das', 'von', 'für']);
  const words = productTitle(p).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 3 && !stop.has(w)).slice(0, 3);
  if (!words.length) return;
  try {
    const hint = await DB.similar(p, words);
    if (!hint) return;
    p._similar = hint;
    if (stack[stack.length - 1] === view) renderProduct(sheetBody, view, code, p, true);
  } catch (_) { /* Verzeichnis nicht ladbar – bleibt „Unklar“ */ }
}

/** Sieht der Text nach einer Zutatenliste aus – oder nach Kauderwelsch aus einer fremden Schrift? */
function plausibleOcr(text) {
  const commas = (text.match(/,/g) || []).length;
  const words = text.split(/[^\p{L}]+/u).filter((w) => w.length >= 3);
  const vowelish = words.filter((w) => /[aeiouäöüy]/i.test(w));
  return commas >= 2 && words.length >= 4 && vowelish.length / words.length > 0.8 && RULES.knownWords(text) >= 2;
}

/** Nur den Teil ab „Zutaten:“ behalten, Nährwerte usw. abschneiden. */
function cleanOcr(raw) {
  let t = raw.replace(/\s+/g, ' ');
  // Ohne Überschrift „Zutaten:“ ist es meist die Nährwerttabelle – dann lieber nichts.
  const start = t.search(/(zutaten|ingredients|ingrédients|ingredienti)\s*:/i);
  if (start < 0) return '';
  t = t.slice(start).replace(/^[^:]*:/, '');
  const end = t.search(/(nährwert|durchschnittlich|nutrition|mindestens haltbar|kann spuren)/i);
  if (end > 0) t = t.slice(0, end);
  t = t.trim();
  return t.length >= 8 ? t : '';
}

async function loadAlternatives(p, view) {
  try {
    const items = await DB.alternatives(p);
    if (!items.length || stack[stack.length - 1] !== view) return;
    $('#alts').innerHTML = items.map((x) => `
      <button type="button" class="alt" data-code="${esc(x.code)}">
        ${x.image_front_small_url ? `<img src="${esc(x.image_front_small_url)}" alt="" loading="lazy">` : '<span class="ph"></span>'}
        <span class="t">${esc(productTitle(x))}</span><small>${esc((x.brands || '').split(',')[0])}</small>
      </button>`).join('');
    $('#alts-wrap').hidden = false;
  } catch (_) { /* Alternativen sind nur ein Extra */ }
}

/** Kamera-Knopf, der ein Foto der Zutatenliste aufnimmt und auf dem Gerät prüft. */
const photoButton = (label = 'Zutatenliste fotografieren') => `
  <label class="btn wide photo-btn">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.4"/></svg>
    ${label}
    <input type="file" accept="image/*" capture="environment" data-photo hidden>
  </label>`;

function renderNotFound(body, code) {
  $('#sheet-title').textContent = 'Noch nicht erfasst';
  body.innerHTML = `
    ${heroMarkup(VERDICTS.unknown, 'Noch nicht erfasst',
      'Dieses Produkt kennt noch keine Datenbank. Fotografiere die Zutatenliste – VeganCheck prüft sie sofort.')}
    <div class="btn-col">
      ${photoButton()}
      <a class="btn secondary wide" href="https://de.openfoodfacts.org/cgi/product.pl?type=add&code=${encodeURIComponent(code)}" target="_blank" rel="noopener">Produkt für alle eintragen</a>
    </div>
    <div id="photo-result"></div>
    <p class="footnote">Gesucht in Open Food Facts, Open Beauty Facts, Open Pet Food Facts, Open Products Facts und USDA FoodData Central.</p>`;
  haptic([20, 60, 20]);
}

/** Foto aufgenommen: lesen, prüfen, Ergebnis direkt im Sheet zeigen. */
async function checkPhoto(file) {
  const box = $('#photo-result') || (() => {
    const d = document.createElement('div'); d.id = 'photo-result';
    (document.querySelector('.photo-btn') || sheetBody.firstChild).insertAdjacentElement('afterend', d); return d;
  })();
  box.innerHTML = '<div class="searching"><span class="spinner"></span>Lese die Zutatenliste …</div>';
  try {
    if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
    if (!ocrWorker) ocrWorker = await Tesseract.createWorker(['deu', 'eng', 'fra']);
    const { data } = await ocrWorker.recognize(file);
    // Beim eigenen Foto kann die Überschrift fehlen – dann den ganzen Text nehmen.
    const text = cleanOcr(data.text || '') || (data.text || '').replace(/\s+/g, ' ').trim();
    if (!text || RULES.knownWords(text) < 2) {
      box.innerHTML = '<p class="empty"><b>Nicht lesbar</b>Halte die Kamera näher und gerade auf die Zutatenliste und versuche es noch einmal.</p>';
      return;
    }
    box.innerHTML = '';
    const holder = document.createElement('div');
    box.appendChild(holder);
    renderIngredientResult(text, holder);
    box.insertAdjacentHTML('beforeend', `<p class="footnote" style="margin-top:10px">Gelesen: „${esc(text.slice(0, 160))}${text.length > 160 ? '…' : ''}“</p>`);
    haptic(15);
  } catch (_) {
    box.innerHTML = '<p class="empty"><b>Foto konnte nicht gelesen werden</b>Bitte noch einmal versuchen.</p>';
  }
}

document.addEventListener('change', (e) => {
  if (e.target.matches('[data-photo]') && e.target.files[0]) checkPhoto(e.target.files[0]);
});

let shownCode = '';

function check(code) {
  $('#q').blur();
  shownCode = code;
  history.replaceState(null, '', `${location.pathname}?code=${code}`);
  // Läuft die Kamera, bleibt sie an: Ergebnis halbhoch darüber.
  openSheet(productView(code), { half: !!stream });
}

/* ========================================================= Weitere Sheets */

let historyFilter = 'all';
function historyView() {
  return {
    title: 'Verlauf',
    render(body) {
      const all = loadHistory();
      if (!all.length) {
        body.innerHTML = `<div class="empty"><b>Noch nichts geprüft</b>Gescannte Produkte erscheinen hier.</div>`;
        return;
      }
      const counts = (k) => all.filter((e) => e.v === k).length;
      const vegan = counts('vegan') + counts('likely');
      const shown = historyFilter === 'fav' ? all.filter((e) => e.fav)
        : historyFilter === 'vegan' ? all.filter((e) => e.v === 'vegan' || e.v === 'likely') : all;
      body.innerHTML = `
        <div class="segmented" role="group" aria-label="Filter">
          ${[['all', `Alle (${all.length})`], ['vegan', `Vegan (${vegan})`], ['fav', `Favoriten (${all.filter((e) => e.fav).length})`]]
            .map(([k, l]) => `<button type="button" data-filter="${k}" aria-pressed="${historyFilter === k}">${l}</button>`).join('')}
        </div>
        ${shown.length ? `<ul class="list thumbs">${shown.map((e) => productRow(e, e.v, true)).join('')}</ul>`
          : `<div class="empty">${historyFilter === 'fav' ? 'Tippe im Ergebnis auf „Merken“, um Produkte hier zu sammeln.' : 'Keine Einträge.'}</div>`}
        <div class="btn-col"><button type="button" class="btn secondary wide" data-clear style="color:var(--red-ink)">Verlauf löschen</button></div>`;
    }
  };
}

const LEVEL_TEXT = { no: 'nicht vegetarisch', veg: 'nicht vegan', maybe: 'unklar' };
const LEVEL_DOT = { no: 'no', veg: 'vegetarian', maybe: 'unknown' };

function ingredientsView() {
  return {
    title: 'Zutatenliste prüfen',
    render(body) {
      body.innerHTML = `
        <textarea id="ing-text" class="textarea" placeholder="Zutaten einfügen oder abtippen, z. B. Weizenmehl, Zucker, Vollmilchpulver, E471"></textarea>
        <p class="footnote">Tipp fürs iPhone: lange ins Feld tippen → „Text scannen“ und die Kamera auf die Verpackung halten. Geprüft wird auf dem Gerät, auch ohne Netz.</p>
        <div id="ing-result"></div>
        <details class="disclosure">
          <summary class="row"><span class="row-text"><span>E-Nummern tierischen Ursprungs</span></span><span class="chev"></span></summary>
          <ul class="list">${Object.entries(RULES.E)
            .sort((a, b) => 'nvm'.indexOf(a[1][0][0]) - 'nvm'.indexOf(b[1][0][0]) || parseInt(a[0].slice(1)) - parseInt(b[0].slice(1)))
            .map(([k, [lvl, name]]) => `<li><div class="static"><span class="dot d-${LEVEL_DOT[lvl]}"></span>
              <span class="row-text"><span>${k}</span><small>${esc(name)}</small></span><span class="row-meta">${LEVEL_TEXT[lvl]}</span></div></li>`).join('')}
          </ul>
        </details>`;
      const ta = $('#ing-text', body);
      ta.addEventListener('input', () => renderIngredientResult(ta.value));
      setTimeout(() => ta.focus({ preventScroll: true }), 350);
    }
  };
}

function renderIngredientResult(text, target) {
  const box = target || $('#ing-result');
  if (!text.trim()) { box.innerHTML = ''; return; }
  let { level, hits } = RULES.analyze(text);
  if (level === 'unknown' && hits.every((h) => MOSTLY_PLANT.test(h.text) || MOSTLY_PLANT.test(h.note))) level = 'likely';
  const v = VERDICTS[level];
  box.innerHTML = `<div class="hero ${v.cls}"><div class="glyph"><svg viewBox="0 0 24 24">${v.glyph}</svg></div>
      <h3>${esc(v.title)}</h3><p class="sub">${hits.length ? hits.length + ' auffällige Zutat' + (hits.length > 1 ? 'en' : '') : 'Keine tierischen Zutaten gefunden'}</p></div>
    ${hits.length ? `<ul class="list" style="margin-top:16px">${hits.map((h) => `
      <li><div class="static"><span class="dot d-${LEVEL_DOT[h.level]}"></span>
        <span class="row-text"><span>${esc(h.text)}</span><small>${esc(h.note)}</small></span></div></li>`).join('')}</ul>` : ''}
    <div class="product-card" style="margin-top:16px">${allergenMarkup({ ingredients_text_de: text })}</div>`;
}

function infoView() {
  return {
    title: 'Über VeganCheck',
    render(body) {
      body.innerHTML = `
        <section><span class="section-title">Ergebnisse</span><ul class="list">
          ${['vegan', 'likely', 'vegetarian', 'no', 'unknown'].map((k) => `<li><div class="static"><span class="dot d-${k}"></span>
            <span class="row-text"><span>${SHORT[k]}</span><small>${{
              vegan: 'Siegel oder alle Zutaten pflanzlich', likely: 'Nur Aroma, Lecithin & Co. offen',
              vegetarian: 'Enthält z. B. Milch, Ei oder Honig', no: 'Fleisch, Fisch, Gelatine …', unknown: 'Zu wenige Angaben'
            }[k]}</small></span></div></li>`).join('')}
        </ul></section>
        <section><span class="section-title">Daten</span><ul class="list"><li><p class="prose" style="color:var(--label)">
          Über 460.000 Produkte sind eingebaut (Stand ${DB_VERSION.replace(/(\d{4})(\d\d)(\d\d).*/, '$3.$2.$1')}) und werden bei Verbindung aufgefrischt.
          Open Food Facts, Open Beauty Facts, Open Pet Food Facts, Open Products Facts (ODbL), USDA FoodData Central.
          Grundnahrungsmittel: Max Rubner-Institut (2025), Bundeslebensmittelschlüssel 4.0 (CC BY 4.0, gekürzt und eingestuft).</p></li></ul></section>
        <section><span class="section-title">Allergene</span><ul class="list"><li><p class="prose">
          Nüsse und Getreide stehen einzeln da. „Keine angegeben“ heißt nicht „frei von“: Manche Einträge sind unvollständig,
          und Spuren müssen Hersteller nicht nennen.</p></li></ul></section>
        <section><span class="section-title">Hinweise</span><ul class="list"><li><p class="prose">
          Keine Garantie: Rezepturen ändern sich, Einträge können fehlerhaft sein. Im Zweifel die Verpackung lesen – besonders bei Allergien.
          Keine Tracker, keine Cookies. Verlauf und Zwischenspeicher bleiben auf diesem Gerät.</p></li></ul></section>
        <p class="footnote">Tipp: „Teilen → Zum Home-Bildschirm“ macht VeganCheck zur App.</p>`;
    }
  };
}

/* ============================================================ Startseite */

function renderRecent() {
  const list = loadHistory();
  $('#recent-wrap').hidden = !list.length;
  $('#recent').className = 'list thumbs';
  $('#recent').innerHTML = list.slice(0, 5).map((e) => productRow(e, e.v)).join('');
}

/* Ein Feld für alles: Ziffern → Barcode prüfen, Text → Suche. */
const q = $('#q');
let searchCtl = null, searchTimer = null;

function setSearchMode(on) {
  $('#home').hidden = on;
  $('#search').hidden = !on;
  // Wie unter iOS: beim Suchen rückt das Feld nach oben, die Kamera macht Platz.
  if (on) closeScanner();
  camera.classList.toggle('collapsed', on);
  $('#btn-clear').hidden = !q.value;
}

function onQuery(immediate) {
  const value = q.value.trim();
  clearTimeout(searchTimer);
  if (searchCtl) searchCtl.abort();
  setSearchMode(!!value);
  if (!value) return;
  const box = $('#search');
  const digits = value.replace(/[\s-]/g, '');

  if (/^\d+$/.test(digits)) {
    box.innerHTML = `<ul class="list icons"><li><button type="button" class="row" data-code="${esc(digits)}" ${digits.length < 8 || digits.length > 14 ? 'disabled style="opacity:.5"' : ''}>
      <span class="row-icon ri-green">${ICON.scan}</span>
      <span class="row-text"><span>Barcode ${esc(digits)} prüfen</span><small>${digits.length < 8 || digits.length > 14 ? 'Barcodes haben 8 bis 14 Ziffern' : 'Eingabetaste oder tippen'}</small></span>
      <span class="chev"></span></button></li></ul>`;
    if (immediate && digits.length >= 8 && digits.length <= 14) check(digits);
    return;
  }

  // Treffer aus dem eigenen Verlauf sofort zeigen
  const needle = value.toLowerCase();
  const local = loadHistory().filter((e) => (e.name + ' ' + (e.brand || '')).toLowerCase().includes(needle)).slice(0, 4);
  const localHtml = local.length ? `<div class="group-head" style="padding-top:0"><h2>Im Verlauf</h2></div>
    <ul class="list thumbs">${local.map((e) => productRow(e, e.v)).join('')}</ul>` : '';
  if (value.length < 2) { box.innerHTML = localHtml; return; }

  box.innerHTML = localHtml + `<div class="group-head" style="padding-top:${local.length ? 22 : 0}px"><h2>Produkte</h2></div>
    <div id="remote" class="list"><div class="searching"><span class="spinner"></span>Suche …</div></div>`;

  const show = (html) => { const remote = $('#remote'); if (remote) remote.outerHTML = html; };
  const listHtml = (items) => `<ul class="list thumbs" id="remote">${items.map((p) => productRow(p, p.v || quickVerdict(p))).join('')}</ul>`;
  searchTimer = setTimeout(async () => {
    const ctl = searchCtl = new AbortController();
    let found = [];
    // Eingebautes Verzeichnis zuerst: ohne Netz, ohne Wartezeit
    try { found = await DB.search(value); } catch (_) { /* noch nicht geladen */ }
    if (ctl !== searchCtl) return;
    if (found.length) show(listHtml(found));
    if (found.length >= 8) return;
    try {
      const have = new Set(found.map((p) => DB.canon(p.code)));
      const items = found.concat((await searchOnline(value, ctl.signal)).filter((p) => !have.has(DB.canon(p.code))));
      if (ctl !== searchCtl) return;
      show(items.length ? listHtml(items) : `<div class="list" id="remote"><div class="empty"><b>Keine Treffer</b>Anders schreiben oder den Barcode scannen.</div></div>`);
    } catch (err) {
      if (ctl !== searchCtl || found.length) return;
      show(`<div class="list" id="remote"><div class="empty"><b>Suche nicht erreichbar</b>
        Barcode scannen klappt weiterhin.<br><br>
        <button type="button" class="btn secondary" data-research>Erneut suchen</button></div></div>`);
    }
  }, immediate ? 0 : 120);
}

q.addEventListener('input', () => onQuery(false));
q.addEventListener('focus', () => DB.search('a', 1).catch(() => {}), { once: true });   // Verzeichnis vorladen
$('#query-form').addEventListener('submit', (e) => { e.preventDefault(); onQuery(true); });
$('#btn-clear').addEventListener('click', () => { q.value = ''; onQuery(false); q.focus(); });

/* ================================================================ Klicks */

document.addEventListener('click', (e) => {
  const t = e.target;
  let el;
  if ((el = t.closest('[data-code]'))) {
    const inSheet = sheet.contains(el);
    if (inSheet) { openSheet(productView(el.dataset.code), { push: true }); return; }
    check(el.dataset.code);
  } else if ((el = t.closest('[data-open]'))) {
    const view = { ingredients: ingredientsView, history: historyView, info: infoView }[el.dataset.open]();
    openSheet(view, { push: sheet.open });
  } else if ((el = t.closest('[data-fav]'))) {
    const on = toggleFav(el.dataset.fav);
    el.setAttribute('aria-pressed', on);
    el.querySelector('span').textContent = on ? 'Gemerkt' : 'Merken';
    haptic();
    toast(on ? 'Gemerkt' : 'Nicht mehr gemerkt');
  } else if ((el = t.closest('[data-share]'))) {
    share(el.dataset.share);
  } else if ((el = t.closest('[data-retry]'))) {
    showView(stack[stack.length - 1]);
  } else if (t.closest('[data-research]')) {
    searchCache.clear();
    onQuery(true);
  } else if ((el = t.closest('[data-filter]'))) {
    historyFilter = el.dataset.filter;
    showView(stack[stack.length - 1]);
  } else if (t.closest('[data-clear]')) {
    if (confirm('Gesamten Verlauf inklusive Favoriten löschen?')) { saveHistory([]); showView(stack[stack.length - 1]); }
  }
});

$('#btn-all').addEventListener('click', () => openSheet(historyView()));
$('#btn-info').addEventListener('click', () => openSheet(infoView()));

async function share(code) {
  const view = stack[stack.length - 1];
  const p = view && view.product;
  const url = `${location.origin}${location.pathname}?code=${code}`;
  const text = p ? `${productTitle(p)}: ${assess(p).verdict.title}` : 'VeganCheck';
  try {
    if (navigator.share) await navigator.share({ title: 'VeganCheck', text, url });
    else { await navigator.clipboard.writeText(`${text} – ${url}`); toast('Link kopiert'); }
  } catch (_) {}
}

// Kleine Titelleiste erscheint, sobald die große Überschrift wegscrollt.
const navbar = $('#navbar');
addEventListener('scroll', () => navbar.classList.toggle('show', scrollY > 52), { passive: true });

/* =============================================================== Scanner */

const camera = $('#camera');
const video = $('#video');
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'];
// Zeilenweise Leser sehen nur ungefähr waagerechte Codes. Die meisten liegen
// waagerecht, also kommt 0° jedes zweite Mal dran; 90°/45°/135° decken den Rest.
const ANGLES = [0, 90, 0, 45, 0, 135];
let stream = null, loop = null, torchTrack = null;
const frame = document.createElement('canvas');

function grab(angle) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return null;
  // Nur den Bereich um den Rahmen lesen – schneller und weniger Fehltreffer.
  // Bei offenem Ergebnis sitzt der Rahmen in der oberen Hälfte.
  const upper = document.body.classList.contains('has-result');
  const cw = vw * 0.86, ch = vh * (upper ? 0.42 : 0.6), sx = (vw - cw) / 2, sy = upper ? vh * 0.04 : (vh - ch) / 2;
  const scale = Math.min(1, 720 / Math.max(cw, ch));
  const w = Math.round(cw * scale), h = Math.round(ch * scale);
  frame.width = angle === 90 ? h : w;
  frame.height = angle === 90 ? w : h;
  const ctx = frame.getContext('2d', { willReadFrequently: true });
  ctx.save();
  ctx.translate(frame.width / 2, frame.height / 2);
  ctx.rotate(-angle * Math.PI / 180);
  ctx.drawImage(video, sx, sy, cw, ch, -w / 2, -h / 2, w, h);
  ctx.restore();
  return frame;
}

function setStatus(text) {
  let el = $('.camera-status', camera);
  if (!el) { el = document.createElement('div'); el.className = 'camera-status'; camera.appendChild(el); }
  el.textContent = text;
}

function closeScanner() {
  const wasLive = !!stream;
  camera.classList.remove('live', 'hit');
  document.body.classList.remove('scanning');
  if (wasLive && sheet.open && sheet.classList.contains('half')) {
    // Ergebnis bleibt offen, jetzt als normales Sheet
    sheet.close(); sheet.classList.remove('half');
    document.body.classList.remove('has-result');
    sheet.showModal(); document.body.classList.add('sheet-open');
  }
  $('#btn-torch').hidden = true;
  torchTrack = null;
  if (loop) { clearTimeout(loop); loop = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  video.srcObject = null;
}

let lastHit = { code: '', t: 0 };

/** Treffer: Ergebnis zeigen, Kamera läuft weiter. Gibt nie „stopp“ zurück. */
function detected(raw) {
  const code = String(raw || '').replace(/\D/g, '');
  if (code.length < 8 || code === shownCode || !validCode(code)) return false;
  if (code === lastHit.code && Date.now() - lastHit.t < 2500) return false;
  lastHit = { code, t: Date.now() };
  camera.classList.add('hit');
  setTimeout(() => camera.classList.remove('hit'), 450);
  haptic(40);
  fetchProduct(code).catch(() => {});       // Abfrage sofort starten
  setTimeout(() => check(code), 120);
  return false;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function zxingLoop() {
  if (!window.ZXing) await loadScript('vendor/zxing-0.21.3.min.js');
  const Z = window.ZXing;
  const reader = new Z.MultiFormatReader();
  reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [
    Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E,
    Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.ITF]]]));
  let turn = 0;
  const tick = () => {
    if (!stream) return;
    {
      const c = grab(ANGLES[turn]);
      if (c) {
        try {
          const hit = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c))));
          if (hit && detected(hit.getText())) return;
        } catch (_) { /* kein Code in diesem Bild */ } finally { reader.reset(); }
      }
      turn = (turn + 1) % ANGLES.length;
    }
    loop = setTimeout(tick, 40);
  };
  loop = setTimeout(tick, 40);
}

async function nativeLoop() {
  const supported = await BarcodeDetector.getSupportedFormats();
  const formats = FORMATS.filter((f) => supported.includes(f));
  if (!formats.length) return zxingLoop();
  const detector = new BarcodeDetector({ formats });
  let turn = 0;
  const tick = async () => {
    if (!stream) return;
    try {
      const angle = ANGLES[turn];
      const hits = await detector.detect(angle === 0 ? video : grab(angle));
      if (hits.length && detected(hits[0].rawValue)) return;
    } catch (_) {}
    turn = (turn + 1) % ANGLES.length;
    if (stream) loop = setTimeout(tick, 40);
  };
  loop = setTimeout(tick, 40);
}

async function openScanner() {
  if (stream) return;
  const hint = $('#cam-hint');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !isSecureContext) {
    hint.textContent = 'Kamera nicht verfügbar – Nummer unten eintippen';
    return;
  }
  hint.textContent = 'Kamera wird gestartet …';
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, focusMode: 'continuous' },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    camera.classList.add('live');
    document.body.classList.add('scanning');
    setStatus('Barcode in den Rahmen halten');
    hint.textContent = 'Tippen, um die Kamera zu starten';
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    torchTrack = 'torch' in caps ? track : null;
    $('#btn-torch').hidden = !torchTrack;
    if ('BarcodeDetector' in window) await nativeLoop(); else await zxingLoop();
  } catch (err) {
    closeScanner();
    hint.textContent = err && err.name === 'NotAllowedError'
      ? 'Kein Kamerazugriff – in den Einstellungen erlauben oder Nummer eintippen'
      : 'Kamera nicht verfügbar – Nummer unten eintippen';
  }
}

$('#btn-start').addEventListener('click', openScanner);
$('#btn-stop').addEventListener('click', closeScanner);
$('#btn-torch').addEventListener('click', async () => {
  if (!torchTrack) return;
  const btn = $('#btn-torch');
  const on = btn.getAttribute('aria-pressed') !== 'true';
  try { await torchTrack.applyConstraints({ advanced: [{ torch: on }] }); btn.setAttribute('aria-pressed', on); } catch (_) {}
});
document.addEventListener('visibilitychange', () => { if (document.hidden) closeScanner(); });

/* ================================================================= Start */

renderRecent();

// Kamera schon einmal erlaubt? Dann direkt scannen – kein zusätzlicher Tipp im Laden.
(async () => {
  try {
    const perm = await navigator.permissions.query({ name: 'camera' });
    if (perm.state === 'granted' && !new URLSearchParams(location.search).get('code') && !location.hash) openScanner();
  } catch (_) { /* Safari ohne Permissions-API: Tippen genügt */ }
})();

function route() {
  const code = new URLSearchParams(location.search).get('code');
  if (code && /^(\d{6,14}|BLS[A-Z]\d{4,8})$/.test(code)) check(code);
  else if (location.hash === '#history') openSheet(historyView());
  else if (location.hash === '#ingredients') openSheet(ingredientsView());
  else return;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}
route();
addEventListener('hashchange', route);

// Netz wieder da: offene Fehlermeldung von selbst auflösen
addEventListener('online', () => {
  const view = stack[stack.length - 1];
  if (view && view.offline) showView(view);
});

// Alter Zwischenspeicher aus früheren Fassungen
try { localStorage.removeItem('vc.products.v5'); } catch (_) {}

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
