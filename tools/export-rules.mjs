// Bündelt die Bewertung der Website zu einer Datei für die iOS-App, damit beide immer gleich
// urteilen. Nach jeder Änderung an namen.js, rules.js, verdict.js, db.js oder details.js aufrufen:
//   node tools/export-rules.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, '../../ios/VeganCheck/Daten/bewertung.js');
const files = ['../namen.js', '../rules.js', '../verdict.js', '../db.js', '../details.js', 'ios-bridge.js'];
writeFileSync(out, '/* Erzeugt von web/tools/export-rules.mjs – nicht von Hand ändern. */\n' + files.map((f) => readFileSync(join(here, f), 'utf8')).join('\n'));
console.log('geschrieben:', out);
