// Setzt VERSION in sw.js auf eine Prüfsumme aller Dateien der App-Hülle.
// Vor jedem Veröffentlichen aufrufen (aus web/): node tools/version.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..'), file = join(web, 'sw.js');
const sw = readFileSync(file, 'utf8');
const shell = eval(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1]).filter((f) => f !== './');
const h = createHash('sha256').update(sw.replace(/const VERSION = '.*?'/, ''));
for (const f of shell) h.update(readFileSync(join(web, f)));
const v = h.digest('hex').slice(0, 10);
writeFileSync(file, sw.replace(/const VERSION = '.*?'/, `const VERSION = '${v}'`));
console.log('VERSION', v);
