# VeganCheck

Barcode scannen und sofort sehen, ob ein Produkt **vegan** ist – und wenn nicht, ob es
wenigstens **vegetarisch** ist.

## Funktionen

- **Scannen** – Barcode per Kamera (jede Ausrichtung, Taschenlampe, Dauerscan) oder Nummer eintippen
- **Eingebaute Datenbank** – über 460.000 Produkte und 7.000 Grundnahrungsmittel; ein Scan lädt nur ein Paket von rund 13 KB und geht danach offline
- **Allergene und Spuren** bei jedem Produkt, Nüsse und Getreide einzeln
- **Suchen** – nach Name, Marke oder Laden („lidl joghurt“), ohne Wartezeit
- **Vegane Alternativen** – zu jedem nicht-veganen Produkt passende vegane Produkte derselben Kategorie
- **Nutri-Score, NOVA, Eco-Score, Allergene und Spuren** auf einen Blick
- **Verlauf** mit bis zu 300 Einträgen, Favoriten, Filter, Statistik und CSV-Export
- **Zutaten-Check** – beliebige Zutatenliste einfügen, offline geprüft, inkl. E-Nummern-Lexikon
- **Teilen** – Ergebnis als Link (`?code=…`) teilen
- Eigene Auswertung des Zutatentexts, wenn Open Food Facts keine Analyse hat
- **Mehr Treffer:** fünfte Stufe „Wahrscheinlich vegan“ (nur Aroma, Lecithin & Co. unklar),
  Rückfall auf die Produktkategorie, Kosmetik/Tierfutter/sonstige Produkte über
  Open Beauty, Pet Food und Products Facts, automatische Wiederholung bei überlasteter API

**Live:** https://robertk08.github.io/vegancheck-de/

## Wie es funktioniert

1. Kamera öffnen, Strichcode ins Bild halten (oder die EAN eintippen).
2. Die Nummer wird bei [Open Food Facts](https://de.openfoodfacts.org) nachgeschlagen.
3. Ergebnis in vier Stufen:

| Ergebnis | Bedeutung |
| --- | --- |
| **Vegan** | Vegan-Siegel bzw. alle Zutaten pflanzlich |
| **Nicht vegan, aber vegetarisch** | z. B. Milch, Ei, Honig – mit Nennung der Zutat |
| **Nicht vegan und nicht vegetarisch** | Fleisch, Fisch, Gelatine, Schmalz … |
| **Unklar** | Zutaten wie „Aroma“ oder „Mono- und Diglyceride“ sind nicht eindeutig, oder es fehlt eine Zutatenliste |

Unter „Alle Daten“ stehen zusätzlich die Nährwerte je 100 g (Energie in kcal, Fett,
gesättigte Fettsäuren, Kohlenhydrate, Zucker, Ballaststoffe, Eiweiß, Salz) und die
vollständige Zutatenliste.

Siegel schlagen die automatische Zutatenanalyse: Ist ein Produkt als vegan gekennzeichnet,
gilt das als verlässlicher als die Auswertung des Zutatentexts.

## Technik

Reine statische Seite, kein Backend, kein Build-Schritt, keine Tracker.

- **Scanner:** `BarcodeDetector` des Browsers, wo vorhanden (Chrome/Android);
  sonst [ZXing](https://github.com/zxing-js/library) als Fallback, lokal eingebunden
  und erst bei Bedarf nachgeladen. Formate: EAN-13, EAN-8, UPC-A, UPC-E, Code 128.
- **Jede Ausrichtung:** zeilenweise Leser sehen nur ungefähr waagerechte Codes.
  Die Scanschleife legt den Frame deshalb reihum in vier Lagen vor – 0°, 90°, 45°,
  135° – und deckt mit der Toleranz von rund ±20° je Lage den vollen Kreis ab.
- **Daten:** zuerst die eingebaute Datenbank (`db/`, 4.096 gepackte Pakete), dann leise die
  Open Food Facts API v2 (`lc=de&cc=de`) für Aktualisierungen. Antwortet ein Server nicht
  zügig, fragt der zweite parallel.
- **PWA:** startet immer aus dem Speicher, auch ohne Netz. `sw.js` lädt eine neue Fassung im
  Hintergrund; sie gilt ab dem nächsten Start.
- **Privatsphäre:** keine Analyse, keine Cookies, keine Server. Verlauf und Cache liegen
  nur im `localStorage` des Geräts.

| Datei | Zweck |
| --- | --- |
| `index.html` | Seitengerüst |
| `app.js` | Scanner, Abfrage, Suche, Einstufung, Verlauf |
| `rules.js` | Lokale Zutatenprüfung, Allergene und E-Nummern |
| `verdict.js` | Einstufung |
| `db.js`, `db/`, `namen.js` | Eingebaute Datenbank (erzeugt) |
| `details.js` | Nährwerte, Zusatzstoffe, Siegel, Herkunft aufbereiten |
| `styles.css` | Gestaltung inkl. Dunkelmodus |
| `sw.js`, `manifest.webmanifest` | PWA und Offline-Hülle |
| `vendor/` | ZXing (Apache-2.0), lokal eingebunden |

## Vor dem Veröffentlichen

```sh
node tools/version.mjs        # neue Fassung für den Service Worker – sonst sieht niemand die Änderung
node tools/export-rules.mjs   # Bewertung für die iOS-App bündeln
```

## Datenquellen

Open Food Facts, Open Beauty Facts, Open Pet Food Facts (ODbL); die Datenbank unter `db/` ist daraus
abgeleitet und steht ebenfalls unter der [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
Grundnahrungsmittel: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0.
Deutsche Nährstoffdatenbank. Karlsruhe. DOI 10.25826/Data20251217-134202-0 (CC BY 4.0, gekürzt und eingestuft).

## Lokal starten

```sh
python3 -m http.server 8000
# http://localhost:8000
```

Die Kamera braucht `localhost` oder HTTPS.

## Hinweise

- Angaben ohne Gewähr: Rezepturen ändern sich, Datenbankeinträge können falsch oder
  unvollständig sein. Im Zweifel die Verpackung lesen.
- Produktdaten stehen unter der [ODbL](https://opendatacommons.org/licenses/odbl/) von
  Open Food Facts; fehlende Produkte lassen sich dort direkt ergänzen.
- Vor einem kommerziellen Betrieb in Deutschland gehört noch ein Impressum
  (§ 5 DDG) und eine Datenschutzerklärung auf die Seite.
