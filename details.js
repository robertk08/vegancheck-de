/* Alles, was über ein Produkt bekannt ist, in lesbarer Form: Nährwerte mit Tagesbedarf,
   Zusatzstoffe, Siegel, Herkunft. Reine Datenaufbereitung – das Markup steht in app.js. */
'use strict';

const NUTRIENTS = [
  ['energy-kcal', 'Energie', 'kcal'], ['fat', 'Fett', 'g'], ['saturated-fat', 'davon gesättigte Fettsäuren', 'g'],
  ['carbohydrates', 'Kohlenhydrate', 'g'], ['sugars', 'davon Zucker', 'g'], ['fiber', 'Ballaststoffe', 'g'],
  ['proteins', 'Eiweiß', 'g'], ['salt', 'Salz', 'g']
];
// [Schlüssel, Name, Einheit, Faktor von Gramm, Tagesbedarf in der Einheit (LMIV Anhang XIII)]
const MORE_NUTRIENTS = [
  ['monounsaturated-fat', 'Einfach ungesättigte Fettsäuren', 'g', 1], ['polyunsaturated-fat', 'Mehrfach ungesättigte Fettsäuren', 'g', 1],
  ['omega-3-fat', 'Omega-3-Fettsäuren', 'g', 1], ['starch', 'Stärke', 'g', 1], ['lactose', 'Laktose', 'g', 1], ['polyols', 'Mehrwertige Alkohole', 'g', 1],
  ['water', 'Wasser', 'g', 1], ['cholesterol', 'Cholesterin', 'mg', 1e3], ['alcohol', 'Alkohol', '', 1], ['caffeine', 'Koffein', 'mg', 1e3],
  ['vitamin-a', 'Vitamin A', 'µg', 1e6, 800], ['vitamin-d', 'Vitamin D', 'µg', 1e6, 5], ['vitamin-e', 'Vitamin E', 'mg', 1e3, 12], ['vitamin-k', 'Vitamin K', 'µg', 1e6, 75],
  ['vitamin-c', 'Vitamin C', 'mg', 1e3, 80], ['vitamin-b1', 'Vitamin B1', 'mg', 1e3, 1.1], ['vitamin-b2', 'Vitamin B2', 'mg', 1e3, 1.4], ['vitamin-pp', 'Niacin', 'mg', 1e3, 16],
  ['vitamin-b6', 'Vitamin B6', 'mg', 1e3, 1.4], ['vitamin-b9', 'Folsäure', 'µg', 1e6, 200], ['vitamin-b12', 'Vitamin B12', 'µg', 1e6, 2.5], ['biotin', 'Biotin', 'µg', 1e6, 50],
  ['pantothenic-acid', 'Pantothensäure', 'mg', 1e3, 6], ['calcium', 'Calcium', 'mg', 1e3, 800], ['iron', 'Eisen', 'mg', 1e3, 14], ['magnesium', 'Magnesium', 'mg', 1e3, 375],
  ['zinc', 'Zink', 'mg', 1e3, 10], ['potassium', 'Kalium', 'mg', 1e3, 2000], ['phosphorus', 'Phosphor', 'mg', 1e3, 700], ['iodine', 'Jod', 'µg', 1e6, 150],
  ['selenium', 'Selen', 'µg', 1e6, 55], ['fluoride', 'Fluorid', 'mg', 1e3, 3.5]
];
// Ampel je 100 g: [wenig bis, viel ab]; für Getränke gilt die Hälfte.
const LIGHTS = { fat: [3, 17.5], 'saturated-fat': [1.5, 5], sugars: [5, 22.5], salt: [0.3, 1.5] };
const NOVA_TEXT = { 1: 'Unverarbeitet', 2: 'Küchenzutat', 3: 'Verarbeitet', 4: 'Hochverarbeitet' };

const isDrink = (p) => /\d\s*(ml|cl|l|liter)\b/i.test(p.quantity || '') && !(p.categories_tags || []).some((c) => /sauce|oil|cream|soup|vinegar|ice/.test(c))
  || (p.categories_tags || []).some((c) => /^en:(beverages|waters|juices|soft-drinks|beers|teas|coffees|milks|.*-(drinks|juices|waters|milks))$/.test(c));

/** Portionsgröße in Gramm oder ml aus „1 Riegel (30 g)“. */
function portion(p) {
  const all = [...String(p.serving_size || '').replace(',', '.').matchAll(/(\d+(?:\.\d+)?)\s*(g|ml)\b/gi)];
  const m = all[all.length - 1];
  return m && +m[1] > 0 && +m[1] < 1000 && +m[1] !== 100 ? { amount: +m[1], unit: m[2].toLowerCase() } : null;
}

function nutritionRows(p) {
  const n = p.nutriments || {}, per = portion(p), drink = isDrink(p);
  const val = (k) => (typeof n[k + '_100g'] === 'number' ? n[k + '_100g'] : null);
  const main = NUTRIENTS.filter(([k]) => val(k) !== null).map(([k, name, unit]) => {
    const v = val(k), lim = LIGHTS[k], half = drink ? 0.5 : 1;
    return { key: k, name, unit, value: v, portion: per ? v * per.amount / 100 : null,
      light: !lim ? '' : v <= lim[0] * half ? 'low' : v > lim[1] * half ? 'high' : 'mid' };
  });
  const more = MORE_NUTRIENTS.map(([k, name, unit, f, need]) => {
    const v = val(k);
    if (!v) return null;
    if (k === 'alcohol' && v < 0.05) return null;          // Spuren in reifem Obst
    if (k === 'alcohol') return { name, value: v, unit: p._generic ? 'g' : '% vol' };
    const x = v * f;
    // Unplausible Einträge (falsche Einheit) lieber weglassen
    if (need && x > need * 60) return null;
    return { name, value: x, unit, percent: need ? Math.round(x / need * 100) : null };
  }).filter(Boolean);
  return { main, more, per, unit: drink ? 'ml' : 'g' };
}

function additiveList(p) {
  return [...new Set((p.additives_tags || []).map((t) => t.replace(/^[a-z]{2}:/, '')))].filter((t) => /^e\d/i.test(t)).map((t) => {
    const id = t.slice(1).toLowerCase(), num = 'E' + id.replace(/[^\d].*$/, ''), rule = RULES.E[num];
    return { code: 'E ' + id, name: NAMEN.additives[id] || NAMEN.additives[id.replace(/[^\d].*$/, '')] || (rule ? rule[1] : ''), level: rule ? rule[0] : '' };
  }).slice(0, 24);
}

function labelNames(p) {
  const tags = (p.labels_tags || []).map((t) => t.toLowerCase());
  const names = [...new Set(tags.map((t) => NAMEN.labels[t]).filter(Boolean))];
  // Das Genauere ersetzt das Allgemeine
  return names.filter((n) => !(n === 'Bio' && names.some((x) => /Bioland|Naturland|Demeter|EU-Bio/.test(x))) && !(n === 'Vegetarisch' && names.includes('Vegan')) && !(n === 'Glutenfrei-Siegel' && names.includes('Glutenfrei')));
}

/** „enthält / Spuren“ als Namen, Nüsse und Getreide einzeln. */
function allergenSummary(p) {
  const { contains, traces, known } = allergenInfo(p);
  const names = (ids) => ids.map((id) => ALLERGEN_INFO[id].name);
  return { contains: names(contains), traces: names(traces), known };
}

const palmOil = (p) => ((p.ingredients_analysis_tags || []).includes('en:palm-oil') || /palm(öl|fett|kern|oil)|huile de palme/i.test(ingredientsText(p)) || /\bpalm[a-z]*[,)]/i.test(ingredientsText(p)));

/** Läden, Herkunft, Portion, Stand … als [Name, Wert]. */
function facts(p) {
  const clean = (s) => String(s || '').split(',').map((x) => x.replace(/^[a-z]{2}:/, '').trim()).filter(Boolean);
  const uniq = (l) => [...new Map(l.map((x) => [x.toLowerCase(), x])).values()].slice(0, 5).join(', ');
  const day = p.last_modified_t ? new Date(p.last_modified_t * 1000) : null;
  return [
    ['Bezeichnung', p.generic_name_de && p.generic_name_de !== p.product_name_de ? p.generic_name_de : ''],
    ['Portion', portion(p) ? `${portion(p).amount.toLocaleString('de-DE')} ${portion(p).unit}` : ''],
    ['Gibt es bei', uniq(clean(p.stores))],
    ['Zutaten aus', uniq(clean(p.origins))],
    ['Hergestellt in', uniq(clean(p.manufacturing_places))],
    ['Palmöl', palmOil(p) ? 'Enthalten' : ''],
    ['Aufbewahrung', p._lager || ''],
    ['Hinweis', p._warn || ''],
    ['Zutaten laut', p._shop || ''],
    ['Angaben von', day ? day.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : '']
  ].filter(([, v]) => v);
}

/** Ergänzt frische Netzdaten um das, was nur die eingebaute Datenbank weiß. */
function mergeProducts(fresh, known) {
  if (!known) return fresh;
  if (!fresh) return known;
  const out = Object.assign({}, known);
  const filled = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
  for (const k in fresh) if (filled(fresh[k])) out[k] = fresh[k];
  // Zutaten, Analyse und Allergene gehören zusammen – nie alte und neue mischen
  if (filled(fresh.ingredients_text_de) || filled(fresh.ingredients_text)) {
    for (const k of ['ingredients_text_de', 'ingredients_text', 'ingredients', 'ingredients_analysis_tags', 'allergens_tags', 'traces_tags', 'additives_tags']) out[k] = fresh[k] || (/text/.test(k) ? '' : []);
  }
  if (known.stores) out.stores = known.stores;
  delete out._db;
  return out;
}

/** Was man auf dem Schirm sieht – ändert sich das nicht, wird auch nichts neu gezeichnet. */
function signature(p) {
  const n = nutritionRows(p);
  return JSON.stringify([assess(p).verdict.key, productTitle(p), ingredientsText(p), allergenSummary(p), n.main.map((r) => r.value), p.nutriscore_grade || '']);
}
