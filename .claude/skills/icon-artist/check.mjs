// Visual check for the icon-artist skill: renders icons at 34, 76 and 150 px on light and dark, and screenshots them.
// Usage: node .claude/skills/icon-artist/check.mjs <icons.json|concepts.js> <out-dir> [style]
//   icons.json: { "<id>": "<svg…>", … }
//   concepts.js: a lab file that sets window.CONCEPTS['<set>'] (checks one style, flat by default)
// Writes <out-dir>/check-light.png and check-dark.png. Look at them, fix, and run it again.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [file, out, style = 'flat'] = process.argv.slice(2);
if (!file || !out) { console.error('usage: check.mjs <icons.json|concepts.js> <out-dir> [style]'); process.exit(1); }
let icons;
if (file.endsWith('.json')) icons = JSON.parse(readFileSync(file, 'utf8'));
else {
  const window = { CONCEPTS: {} };
  new Function('window', readFileSync(file, 'utf8'))(window);
  const set = Object.values(window.CONCEPTS)[0];
  icons = set.styles[style] || {};
}
const cells = Object.entries(icons).map(([id, s]) =>
  `<figure>${[34, 76, 150].map((z) => `<span style="width:${z}px;height:${z}px">${s}</span>`).join('')}<figcaption>${id} · ${(s.length / 1024).toFixed(1)} KB</figcaption></figure>`).join('');
const page = (bg, ink) => `<!doctype html><style>body{margin:0;padding:16px;background:${bg};color:${ink};font:12px system-ui;--accent:#ea580c}
figure{display:inline-flex;align-items:end;gap:10px;margin:8px;padding:10px;border:1px dashed ${ink}33}
span{display:inline-block}span svg{width:100%;height:100%;display:block}figcaption{align-self:start}</style>${cells}`;

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1400, height: 800 } })).newPage();
for (const [name, bg, ink] of [['light', '#ffffff', '#16181b'], ['dark', '#1e1a17', '#f6ebdd']]) {
  await p.setContent(page(bg, ink));
  await p.screenshot({ path: `${out}/check-${name}.png`, fullPage: true });
}
await b.close();
console.log(`${Object.keys(icons).length} icons → ${out}/check-light.png, check-dark.png`);
