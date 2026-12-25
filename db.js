/* Eingebaute Produktdatenbank: rund 460.000 Produkte in kleinen Paketen, gebaut von
   daten/bauen.mjs. Ein Scan lädt genau ein Paket (wenige KB) von der eigenen Seite – das geht
   auch mit schlechtem Netz und danach offline. Die Live-Abfrage frischt nur noch auf. */
'use strict';

const DB = (() => {
  const PACKS = 4096, FOOD_PACKS = 16, ALT_PACKS = 64;
  const MAIN = ['energy-kcal', 'fat', 'saturated-fat', 'carbohydrates', 'sugars', 'fiber', 'proteins', 'salt'];
  const ANALYSIS = ['en:vegan', 'en:non-vegan', 'en:maybe-vegan', 'en:vegetarian', 'en:non-vegetarian', 'en:maybe-vegetarian', 'en:palm-oil', 'en:may-contain-palm-oil'];
  const KIND = {
    '': ['Open Food Facts', 'https://de.openfoodfacts.org', 'https://images.openfoodfacts.org'],
    b: ['Open Beauty Facts', 'https://de.openbeautyfacts.org', 'https://images.openbeautyfacts.org'],
    p: ['Open Pet Food Facts', 'https://de.openpetfoodfacts.org', 'https://images.openpetfoodfacts.org']
  };

  const canon = (code) => String(code).replace(/^0+/, '');
  function bucket(key, n) {
    let h = 7;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 1000003;
    return h % n;
  }

  function imageURL(code, kind, field, rev, size) {
    if (!rev) return undefined;
    const c = canon(code).padStart(13, '0');
    const path = `${c.slice(0, 3)}/${c.slice(3, 6)}/${c.slice(6, 9)}/${c.slice(9)}`;
    return `${KIND[kind || ''][2]}/images/products/${path}/${field}_${rev}.${size}.jpg`;
  }

  /** Kompakter Datensatz → Produkt in der Form von Open Food Facts. */
  function expand(r, code) {
    const kind = r.k || '', nutriments = {};
    (r.m || []).forEach((v, i) => { if (v !== null) nutriments[MAIN[i] + '_100g'] = v; });
    for (const k in r.x || {}) nutriments[k + '_100g'] = r.x[k];
    const de = !r.il || r.il === 'de';
    const p = {
      code, product_name_de: r.n || '', brands: r.b || '', quantity: r.q || '', generic_name_de: r.g || '',
      [de ? 'ingredients_text_de' : 'ingredients_text']: r.i || '',
      ingredients: r.f ? r.f.map(([text, v, g]) => ({ text, vegan: ['no', 'maybe', 'yes'][v], vegetarian: ['no', 'maybe', 'yes'][g] }))
        : r.at ? [{ text: '' }] : [],
      ingredients_analysis_tags: ANALYSIS.filter((_, i) => (r.at || 0) >> i & 1),
      allergens_tags: r.a || [], traces_tags: r.t || [],
      labels_tags: (r.l || []).map((l) => (/^[a-z]{2}:/.test(l) ? l : 'en:' + l)),
      additives_tags: (r.e || []).map((e) => 'en:e' + e),
      categories_tags: (r.cat || []).map((c) => (/^[a-z]{2}:/.test(c) ? c : 'en:' + c)),
      stores: (r.s || []).join(', '), origins: (r.o || []).join(', '), manufacturing_places: (r.h || []).join(', '),
      nutriments, nutriscore_grade: r.ns || '', nova_group: r.nv, ecoscore_grade: r.es || '', serving_size: r.sv || '',
      last_modified_t: r.lm ? r.lm * 86400 : undefined,
      image_front_small_url: imageURL(code, kind, 'front', r.if, 200),
      image_front_url: imageURL(code, kind, 'front', r.if, 400),
      image_ingredients_url: imageURL(code, kind, 'ingredients', r.ii, 400),
      _ocr: r.oc || undefined,
      _source: KIND[kind] ? KIND[kind][0] : 'Bundeslebensmittelschlüssel', _site: KIND[kind] ? KIND[kind][1] : 'https://blsdb.de', _db: true
    };
    if (kind === 'g') p._generic = true;
    return p;
  }

  /* ---------------------------------------------------------------- Laden */

  const base = typeof DB_VERSION === 'string' ? DB_VERSION : '';
  const memory = new Map();
  /** Ein Paket holen und entpacken; im Speicher bleiben die letzten 24. */
  function load(path) {
    if (memory.has(path)) return memory.get(path);
    const job = (async () => {
      if (typeof DecompressionStream === 'undefined') throw new Error('kein Entpacker');
      const res = await fetch(`db/${path}?v=${base}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
      if (!res.ok) throw new Error('Paket fehlt');
      return new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).text();
    })();
    memory.set(path, job);
    job.catch(() => memory.delete(path));
    if (memory.size > 24) for (const k of memory.keys()) { if (!k.startsWith('s')) { memory.delete(k); break; } }
    return job;
  }

  /** Produkt aus der eingebauten Datenbank; null = nicht enthalten, Fehler = nicht ladbar. */
  async function product(code) {
    const generic = /^BLS/.test(code), key = generic ? code : canon(code);
    const path = generic ? `g/${bucket(key, FOOD_PACKS)}` : `p/${bucket(key, PACKS).toString(16).padStart(3, '0')}`;
    const r = JSON.parse(await load(path))[key];
    return r ? expand(r, code) : null;
  }

  const fold = (s) => s.toLowerCase().replace(/ß/g, 'ss').replace(/[äàáâ]/g, 'a').replace(/[öòóô]/g, 'o').replace(/[üùúû]/g, 'u').replace(/[éèêë]/g, 'e').replace(/ç/g, 'c').replace(/ñ/g, 'n').replace(/[íîï]/g, 'i');
  const VERDICT = { v: 'vegan', l: 'likely', m: 'vegetarian', n: 'no', u: 'unknown' };

  /** Zeile des Suchverzeichnisses → Listeneintrag. */
  function row(line) {
    const [name, brand, code, v, img, qty] = line.split('\t');
    return { code, name, product_name_de: name, brands: brand, quantity: qty, v: VERDICT[v], _generic: /^BLS/.test(code),
      image_front_small_url: imageURL(code, '', 'front', img, 200) };
  }

  const lists = new Map();
  async function list(path) {
    if (!lists.has(path)) {
      const text = await load(path);
      memory.delete(path);
      lists.set(path, { lines: text.split('\n'), folded: fold(text).split('\n') });
    }
    return lists.get(path);
  }

  /** Suche in einem Verzeichnis (nach Beliebtheit sortiert): Alle Wörter müssen vorkommen, Wortanfänge zuerst. */
  async function searchIn(path, terms, max, veganOnly) {
    const words = fold(terms).split(/[^a-z0-9%]+/).filter(Boolean);
    if (!words.length) return [];
    const { lines, folded } = await list(path);
    const starts = words.map((w) => new RegExp(`(^|[^a-z0-9])${w}`));
    const first = [], rest = [], seen = new Set();
    for (let i = 0; i < folded.length && first.length < max; i++) {
      const l = folded[i];
      if (!words.every((w) => l.includes(w))) continue;
      if (veganOnly && !/\t[vl]\t/.test(lines[i])) continue;
      // Dasselbe Produkt steht oft mehrfach da (andere Packungsgröße, doppelter Eintrag)
      const same = l.slice(0, l.indexOf('\t', l.indexOf('\t') + 1));
      if (seen.has(same)) continue;
      seen.add(same);
      if (starts.every((rx) => rx.test(l))) first.push(lines[i]); else if (rest.length < max) rest.push(lines[i]);
    }
    return first.concat(rest).slice(0, max).map(row);
  }

  /** Produkte und Grundnahrungsmittel; das große Verzeichnis nur, wenn das kleine wenig findet. */
  async function search(terms, max = 24) {
    const [top, generic] = await Promise.all([searchIn('s0', terms, max), searchIn('sg', terms, 4).catch(() => [])]);
    const saving = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
    const more = top.length < 8 && !saving ? await searchIn('s1', terms, max - top.length).catch(() => []) : [];
    const list = top.concat(more);
    // „Banane“, „Linsen gekocht“: Grundnahrungsmittel nach oben, sonst ans Ende
    const q = fold(terms).trim(), exact = generic.filter((g) => (fold(g.name) + ' ').startsWith(q + ' '));
    return exact.slice(0, 2).concat(list, generic.filter((g) => !exact.slice(0, 2).includes(g)));
  }

  /** Vegane Alternativen: von der genauesten Kategorie zur allgemeineren. */
  async function alternatives(p, max = 8) {
    const out = new Map();
    for (const cat of [...(p.categories_tags || [])].reverse()) {
      const key = cat.replace(/^en:/, '');
      const hit = JSON.parse(await load(`a/${bucket(key, ALT_PACKS)}`))[key];
      for (const l of hit || []) { const x = row(l); if (x.code !== p.code && !out.has(x.code)) out.set(x.code, x); }
      if (out.size >= max) break;
    }
    return [...out.values()].slice(0, max);
  }

  /** Einstufung gleichnamiger Produkte – nur bei klarer Mehrheit. */
  async function similar(p, words) {
    const rated = (await searchIn('s0', words.join(' '), 24)).filter((x) => x.code !== p.code && x.v !== 'unknown').map((x) => (x.v === 'likely' ? 'vegan' : x.v));
    if (rated.length < 3) return null;
    const counts = {};
    rated.forEach((v) => { counts[v] = (counts[v] || 0) + 1; });
    const [key, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return count / rated.length >= 0.75 ? { key, count, total: rated.length } : null;
  }

  return { fold, product, search, alternatives, similar, expand, bucket, canon, load, ANALYSIS, MAIN, PACKS, FOOD_PACKS, ALT_PACKS };
})();
