// Fügt src/logic.js und src/card.js zu einer einzigen Datei ohne Abhängigkeiten zusammen.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const logic = readFileSync('src/logic.js', 'utf8').replace(/^export /gm, '');
const card = readFileSync('src/card.js', 'utf8').replace(/^import \{[\s\S]*?\} from '\.\/logic\.js';\n/, '');
if (/^import /m.test(card) || /^export /m.test(logic)) throw new Error('Unerwarteter import/export im Quelltext');

mkdirSync('dist', { recursive: true });
writeFileSync('dist/ha-energy-card.js', `/* ha-energy-card – erzeugt aus src/, nicht von Hand ändern */\n(() => {\n${logic}\n${card}\n})();\n`);
console.log('dist/ha-energy-card.js geschrieben');
