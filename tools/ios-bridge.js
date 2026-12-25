/* Schnittstelle für die iOS-App: Text (JSON) hinein, Text (JSON) heraus. */
var VC = (() => {
  const read = (s) => (s ? JSON.parse(s) : null);

  /** Angaben des Händlers sind amtlicher als abgetippte: Sie ersetzen Zutaten und Allergene. */
  function withShop(p, r, code) {
    if (!r) return p;
    const shop = { dm: 'dm', alnatura: 'Alnatura', rewe: 'REWE-Liste', rewe23: 'REWE-Liste', buenting: 'myTime', suesses: 'sweets-online', edeka: 'Edeka24' }[r.src];
    const out = p ? Object.assign({}, p) : { code, product_name_de: r.n, _source: shop, _url: r.url || 'https://github.com/L480/rewe-price-data' };
    const fill = (k, v) => { if (v && !out[k]) out[k] = v; };
    if (!out.product_name) fill('product_name_de', r.n);
    if (r.s && !(out.stores || '').toLowerCase().includes(r.s.toLowerCase())) out.stores = [out.stores, r.s].filter(Boolean).join(', ');
    fill('brands', r.b); fill('quantity', r.q); fill('generic_name_de', r.g); fill('manufacturing_places', r.h);
    // Über den Namen zugeordnet (r.nz): füllt nur Lücken, ersetzt nichts
    const use = r.i && !(r.nz && p && (p.ingredients_text_de || p.ingredients_text));
    // Warnungen, die nur im alten Zutatentext stehen, bleiben als Spur erhalten
    const old = use && p ? RULES.allergens(ingredientsText(p)) : null;
    if (use) {
      out.ingredients_text_de = r.i; out.ingredients = []; out.ingredients_analysis_tags = []; out._shop = shop;
      if (r.lm) out.last_modified_t = r.lm * 86400;
    }
    const join = (a, b) => [...new Set([...(a || []), ...(b || [])])];
    const loose = r.nz && !use;
    out.allergens_tags = r.d ? r.a || [] : loose ? out.allergens_tags || [] : join(out.allergens_tags, r.a);
    out.traces_tags = join(join(out.traces_tags, r.t), [...(loose ? r.a || [] : []), ...(old ? [...old.contains, ...old.traces] : [])]).filter((t) => !out.allergens_tags.includes(t));
    if (r.vg) out.labels_tags = join(out.labels_tags, [r.vg === 2 ? 'en:vegan' : 'en:vegetarian']);
    const m = {};
    (r.m || []).forEach((v, i) => { if (v !== null) m[DB.MAIN[i] + '_100g'] = v; });
    out.nutriments = Object.assign({}, out.nutriments, m);
    out._lager = r.la; out._warn = r.wa;
    return out;
  }

  return {
    /** Datensatz der eingebauten Datenbank und Händlerangaben → Produkt */
    product(rec, shop, code) {
      const r = read(rec), p = withShop(r && DB.expand(r, code), read(shop), code);
      return p ? JSON.stringify(p) : '';
    },
    /** Frisches Produkt aus dem Netz, ergänzt um alles, was eingebaut ist */
    merge(fresh, rec, shop, code) {
      const r = read(rec);
      return JSON.stringify(withShop(mergeProducts(read(fresh), r && DB.expand(r, code)), read(shop), code));
    },
    /** Alles, was die Produktseite zeigt */
    describe(json) {
      const p = JSON.parse(json), { verdict, reasons, veganLabel } = assess(p), n = nutritionRows(p);
      return JSON.stringify({
        verdict: verdict.key, title: verdict.title, subtitle: verdict.sub, reasons, veganLabel,
        allergens: allergenSummary(p), labels: labelNames(p), additives: additiveList(p),
        processing: NOVA_TEXT[p.nova_group] || '', nutrition: n.main, moreNutrition: n.more, per: n.per, unit: n.unit,
        facts: facts(p).map(([name, value]) => ({ name, value })), marks: RULES.mark(ingredientsText(p)), signature: signature(p)
      });
    },
    analyze(text) {
      const r = RULES.analyze(text), a = allergenSummary({ ingredients_text_de: text });
      const plant = r.level === 'unknown' && r.hits.every((h) => MOSTLY_PLANT.test(h.note) || MOSTLY_PLANT.test(h.text));
      return JSON.stringify({ verdict: plant ? 'likely' : r.level, hits: r.hits, allergens: a });
    },
    knownWords: (text) => RULES.knownWords(text),
    lexicon: () => JSON.stringify(Object.entries(RULES.E).map(([code, [level, note]]) => ({ text: code, level, note }))),
    version: () => DB_VERSION
  };
})();
