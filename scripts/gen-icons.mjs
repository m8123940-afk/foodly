// Генерирует web/icons.js из lucide-static: берёт только иконки, которые реально используются в коде.
// Запуск: node scripts/gen-icons.mjs <папка lucide-static/icons>
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const used = new Set();
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (!['vendor', 'data', 'fonts'].includes(f.name)) walk(p); } else if (p.endsWith('.js') && !p.endsWith('icons.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?:icon\(\s*|\bic:\s*)'([a-z0-9-]+)'/g)) used.add(m[1]); } };
walk(path.join(root, 'web'));
for (const m of fs.readFileSync(path.join(root, 'web/icons-extra.txt'), 'utf8').matchAll(/[a-z0-9-]+/g)) used.add(m[0]);
const map = {}; const missing = [];
for (const n of [...used].sort()) {
  const f = `${dir}/${n}.svg`;
  if (!fs.existsSync(f)) { missing.push(n); continue; }
  map[n] = fs.readFileSync(f, 'utf8').replace(/<!--.*?-->/s, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '');
}
fs.writeFileSync(path.join(root, 'web/icons.js'), `// Icons: Lucide (ISC license) — https://lucide.dev. Сгенерировано scripts/gen-icons.mjs\nconst P = ${JSON.stringify(map)};\nexport function icon(name, size = 20, cls = '') {\n  const p = P[name] || '';\n  return \`<svg class="ic \${cls}" width="\${size}" height="\${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">\${p}</svg>\`;\n}\nexport const ICON_NAMES = Object.keys(P);\n`);
console.log(`icons: ${Object.keys(map).length}${missing.length ? ` · нет в lucide: ${missing.join(', ')}` : ''}`);
