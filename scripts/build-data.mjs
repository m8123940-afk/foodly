// Сборка данных Foodly: data/ingredients.txt + data/recipes/*.txt → web/shared/*-data.js
// Запуск: node scripts/build-data.mjs  (ошибки данных → код выхода 1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warn = [];

// ---------- Ингредиенты
function parseIngredients() {
  const out = [];
  const seen = new Set();
  const lines = fs.readFileSync(path.join(ROOT, 'data/ingredients.txt'), 'utf8').split('\n');
  lines.forEach((line, n) => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;
    const p = line.split('|');
    if (p.length < 7) { errors.push(`ingredients.txt:${n + 1}: мало полей`); return; }
    const [key, name, cat, img, base, opts, nut, syn = ''] = p;
    if (seen.has(key)) errors.push(`ingredients.txt:${n + 1}: дубль ${key}`);
    seen.add(key);
    const o = { key, name, cat, base };
    if (img && img !== '-') o.img = img;
    for (const t of (opts || '').split(';').filter(Boolean)) {
      const [k, v] = t.split('=');
      if (v === undefined) o[k === 'fishflag' ? 'fishDerived' : k] = true;
      else o[k] = Number(v);
    }
    if (cat === 'meat' && !o.meat) o.meat = true;
    if (cat === 'fish') o.fish = true;
    const v = nut.trim().split(/\s+/).map(Number);
    if (v.length !== 7 || v.some(Number.isNaN)) errors.push(`ingredients.txt:${n + 1}: пищевая ценность — нужно 7 чисел`);
    o.n = v; // ккал, б, ж, у, клетчатка, сахар, натрий мг — на 100 г
    o.syn = syn.split(',').map((x) => x.trim()).filter(Boolean);
    if (!['g', 'ml', 'pcs'].includes(base)) errors.push(`ingredients.txt:${n + 1}: base ${base}`);
    out.push(o);
  });
  return out;
}

const UNITS = new Set(['g', 'ml', 'pcs', 'tbsp', 'tsp', 'clove', 'bunch', 'pinch', 'taste', 'kg', 'l']);
const CATS = new Set(['breakfast', 'soup', 'main', 'side', 'salad', 'snack', 'baking', 'dessert', 'drink', 'sauce']);

// ---------- Рецепты
// Формат блока:
// === id | Название | cat | Кухня | минут | сложность 1-3 | порций | бюджет 1-3 [| теги через пробел]
// img: <id фото TheMealDB>         (необязательно)
// d: Описание
// unit: яйцо,яйца,яиц              (необязательно: чем считать порции)
// opt key Заголовок: id1 Подпись* / id2 Подпись / id3 Подпись   (* — по умолчанию)
// i: eggs 2pcs, butter 10g, salt, ?dill 3g, cheese 20g@top=cheese, veg_oil 500ml%10
// - Текст шага {yolk|вариант для 1-го|для 2-го|для 3-го} ~5      (~N — таймер, ~yolk(2,4,6) — по варианту)
// - [top=cheese] Шаг только при выборе
function parseRecipes(ingKeys) {
  const dir = path.join(ROOT, 'data/recipes');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort();
  const recipes = [];
  const ids = new Set();
  for (const f of files) {
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
    let r = null;
    const where = (n) => `${f}:${n + 1}`;
    const finish = () => { if (r) { check(r); recipes.push(r); } r = null; };
    const check = (r) => {
      if (!r.ingredients.length) errors.push(`${r._at}: ${r.id}: нет ингредиентов`);
      if (r.steps.length < (['drink', 'sauce'].includes(r.cat) ? 1 : 2)) errors.push(`${r._at}: ${r.id}: мало шагов`);
      for (const s of r.steps) {
        for (const m of s.t.matchAll(/\{(\w+)\|/g)) if (!r.options?.find((o) => o.key === m[1])) errors.push(`${r._at}: ${r.id}: нет опции ${m[1]}`);
        if (s.when && !r.options?.find((o) => o.key === s.when[0])) errors.push(`${r._at}: ${r.id}: нет опции ${s.when[0]}`);
      }
      for (const x of r.ingredients) if (x.when && !r.options?.find((o) => o.key === x.when[0])) errors.push(`${r._at}: ${r.id}: нет опции ${x.when[0]} у ингредиента`);
      delete r._at;
    };
    lines.forEach((raw, n) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return;
      if (line.startsWith('===')) {
        finish();
        const p = line.slice(3).split('|').map((x) => x.trim());
        const [id, title, cat, cuisine, time, diff, servings, cost, tags = ''] = p;
        if (!/^[a-z0-9-]+$/.test(id)) errors.push(`${where(n)}: плохой id «${id}»`);
        if (ids.has(id)) errors.push(`${where(n)}: дубль id ${id}`);
        ids.add(id);
        if (!CATS.has(cat)) errors.push(`${where(n)}: ${id}: неизвестная категория ${cat}`);
        r = { id, title, cat, cuisine, time: +time, diff: +diff || 1, servings: +servings || 2, cost: +cost || 2, tags: tags.split(/\s+/).filter(Boolean), ingredients: [], steps: [], _at: where(n) };
        if ([r.time, r.servings].some((x) => !x)) errors.push(`${where(n)}: ${id}: время/порции`);
        return;
      }
      if (!r) { errors.push(`${where(n)}: строка вне рецепта`); return; }
      if (line.startsWith('img:')) { r.img = line.slice(4).trim(); return; }
      if (line.startsWith('d:')) { r.desc = line.slice(2).trim(); return; }
      if (line.startsWith('unit:')) { r.unit = line.slice(5).trim().split(',').map((x) => x.trim()); return; }
      if (line.startsWith('opt ')) {
        const m = line.match(/^opt (\w+) ([^:]+):(.+)$/);
        if (!m) { errors.push(`${where(n)}: опция`); return; }
        const choices = m[3].split('/').map((c) => c.trim()).map((c) => {
          const mm = c.match(/^(\w+) (.+?)(\*?)$/);
          if (!mm) errors.push(`${where(n)}: вариант «${c}»`);
          return mm ? { id: mm[1], label: mm[2].trim(), def: !!mm[3] } : { id: 'x', label: c };
        });
        if (!choices.some((c) => c.def)) choices[0].def = true;
        (r.options ||= []).push({ key: m[1], label: m[2].trim(), choices: choices.map(({ id, label }) => ({ id, label })), def: choices.find((c) => c.def).id });
        return;
      }
      if (line.startsWith('i:')) {
        for (let tok of line.slice(2).split(',').map((x) => x.trim()).filter(Boolean)) {
          const it = {};
          if (tok.startsWith('?')) { it.opt = true; tok = tok.slice(1); }
          const w = tok.match(/@(\w+)=([\w|]+)$/);
          if (w) { it.when = [w[1], w[2].split('|')]; tok = tok.slice(0, w.index).trim(); }
          const ab = tok.match(/%(\d+)$/);
          if (ab) { it.absorb = +ab[1] / 100; tok = tok.slice(0, ab.index).trim(); }
          const m = tok.match(/^([a-z_]+)(?:\s+([\d.]+)([a-z]+))?$/);
          if (!m) { errors.push(`${where(n)}: ингредиент «${tok}»`); continue; }
          it.k = m[1];
          if (!ingKeys.has(it.k)) errors.push(`${where(n)}: ${r.id}: неизвестный продукт ${it.k}`);
          if (m[2]) {
            it.q = +m[2]; it.u = m[3];
            if (!UNITS.has(it.u)) errors.push(`${where(n)}: ${r.id}: единица ${it.u}`);
          } else { it.q = null; it.u = 'taste'; }
          r.ingredients.push(it);
        }
        return;
      }
      if (line.startsWith('- ')) {
        let t = line.slice(2).trim();
        const st = {};
        const w = t.match(/^\[(\w+)=([\w|]+)\]\s*/);
        if (w) { st.when = [w[1], w[2].split('|')]; t = t.slice(w[0].length); }
        const tm = t.match(/\s~(?:(\d+(?:\.\d+)?)|(\w+)\(([\d.,]+)\))$/);
        if (tm) {
          if (tm[1]) st.min = +tm[1];
          else st.minBy = [tm[2], tm[3].split(',').map(Number)];
          t = t.slice(0, tm.index).trim();
        }
        st.t = t;
        r.steps.push(st);
        return;
      }
      errors.push(`${where(n)}: непонятная строка «${line.slice(0, 40)}»`);
    });
    finish();
  }
  return recipes;
}

const ingredients = parseIngredients();
const ING = Object.fromEntries(ingredients.map((x) => [x.key, x]));
const recipes = parseRecipes(new Set(Object.keys(ING)));

// Ингредиенты, которые нигде не используются, — не ошибка, просто для справки.
const used = new Set(recipes.flatMap((r) => r.ingredients.map((x) => x.k)));
const unused = ingredients.filter((x) => !used.has(x.key)).map((x) => x.key);

if (errors.length) {
  console.error(errors.slice(0, 80).join('\n'));
  console.error(`\nОшибок: ${errors.length}`);
  process.exit(1);
}

const banner = '// Сгенерировано scripts/build-data.mjs — не редактируйте вручную.\n';
fs.writeFileSync(path.join(ROOT, 'web/shared/ingredients-data.js'), `${banner}export default ${JSON.stringify(ingredients)};\n`);

// Пищевая ценность считается тем же кодом, что и в приложении.
const { perServing, healthScore } = await import('../web/shared/nutrition.js');
const { defaultChoices } = await import('../web/shared/variants.js');
const CHUNK = 60;
const outDir = path.join(ROOT, 'web/data/recipes');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const index = [];
const chunks = [];
recipes.forEach((r, n) => {
  const ch = Math.floor(n / CHUNK);
  const nu = perServing(r, defaultChoices(r));
  const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
  const { desc, options, steps, ...light } = r;
  // Компактная запись ингредиентов: [k, q, u, флаги] — индекс грузится в телефон целиком.
  // В индексе — ингредиенты для вариантов по умолчанию (для подбора и поиска), полный список — в части.
  const defs = defaultChoices(r);
  const active = r.ingredients.filter((x) => !x.when || x.when[1].includes(defs[x.when[0]]));
  light.ingredients = active.map((x) => { const a = [x.k, x.q, x.u]; if (x.opt || x.when || x.absorb != null) a.push(x.opt ? 1 : 0, x.when || 0, x.absorb ?? 0); return a; });
  if (!light.tags.length) delete light.tags;
  index.push({ ...light, ch, opts: options ? options.length : 0, steps: steps.length,
    nu: { kcal: round(nu.kcal), p: round(nu.p, 1), f: round(nu.f, 1), c: round(nu.c, 1), fib: round(nu.fib, 1), sug: round(nu.sug, 1), na: round(nu.na), g: round(nu.g), plant: round(nu.plant) },
    hs: healthScore(nu)?.grade });
  (chunks[ch] ||= {})[r.id] = { desc, options, steps, ...(options ? { ingredients: r.ingredients } : {}) };
});
chunks.forEach((c, i) => fs.writeFileSync(path.join(outDir, `${i}.json`), JSON.stringify(c)));
fs.writeFileSync(path.join(ROOT, 'web/shared/recipes-data.js'), `${banner}export default ${JSON.stringify(index)};\n`);
const size = fs.statSync(path.join(ROOT, 'web/shared/recipes-data.js')).size;
const byCat = {};
for (const r of recipes) byCat[r.cat] = (byCat[r.cat] || 0) + 1;
const cuisines = {};
for (const r of recipes) cuisines[r.cuisine] = (cuisines[r.cuisine] || 0) + 1;
console.log(`ok: продуктов ${ingredients.length}, рецептов ${recipes.length} (индекс ${(size / 1024).toFixed(0)} КБ, частей ${chunks.length}), кухонь ${Object.keys(cuisines).length}, с вариантами ${recipes.filter((r) => r.options).length}`);
if (process.argv.includes('--cuisines')) console.log(JSON.stringify(cuisines));
console.log('по категориям:', JSON.stringify(byCat));
if (process.argv.includes('--unused')) console.log('не используются:', unused.join(' '));
if (warn.length) console.log(warn.join('\n'));
