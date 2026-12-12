// Пищевая ценность блюд и оценка полезности. Чистые функции — работают и в браузере, и на сервере.
// Значения продуктов — справочные (на 100 г сырого продукта), поэтому всё здесь — оценка.
import { ING } from './ingredients.js';

const TASTE_G = { salt: 0.8, black_pepper: 0.2 }; // «по вкусу» на одну порцию
const ML = { tbsp: 15, tsp: 5 };

/** Граммы ингредиента в рецепте (null — не определить). */
export function gramsOf(x, factor = 1) {
  const ing = ING[x.k];
  if (!ing) return null;
  const d = ing.density || 1;
  const q = x.q == null ? null : x.q * factor;
  switch (x.u) {
    case 'g': return q;
    case 'kg': return q * 1000;
    case 'ml': return q * d;
    case 'l': return q * 1000 * d;
    case 'tbsp': case 'tsp': return q * ML[x.u] * d;
    case 'pcs': return q * (ing.gpp || 50);
    case 'clove': return q * (ing.clove || 5);
    case 'bunch': return q * (ing.bunch || 30);
    case 'pinch': return 0.4 * (q || 1);
    default: return null;
  }
}

/** Активен ли ингредиент/шаг при выбранных вариантах. */
export function isActive(item, choices = {}) {
  if (!item.when) return true;
  return item.when[1].includes(choices[item.when[0]]);
}

export const ZERO = () => ({ kcal: 0, p: 0, f: 0, c: 0, fib: 0, sug: 0, na: 0, g: 0, plant: 0 });
const KEYS = ['kcal', 'p', 'f', 'c', 'fib', 'sug', 'na'];
const PLANT = new Set(['veg', 'greens', 'fruit']);
const LEGUME = new Set(['lentils', 'green_lentils', 'mung', 'chickpeas', 'beans', 'white_beans', 'canned_beans', 'split_peas', 'tofu']);

/**
 * Пищевая ценность одной порции.
 * @param recipe — с полями ingredients, servings
 * @param choices — выбранные варианты { key: choiceId }
 * @param withOptional — учитывать «по желанию»
 */
export function perServing(recipe, choices = {}, withOptional = false) {
  const tot = ZERO();
  for (const x of recipe.ingredients) {
    if (x.opt && !withOptional) continue;
    if (!isActive(x, choices)) continue;
    const ing = ING[x.k];
    if (!ing?.n) continue;
    let g = gramsOf(x);
    if (g == null) g = (TASTE_G[x.k] ?? 0.3) * recipe.servings;
    if (x.absorb != null) g *= x.absorb; // масло для фритюра впитывается частично
    const n = ing.n;
    KEYS.forEach((k, i) => { tot[k] += (n[i] * g) / 100; });
    tot.g += g;
    if (PLANT.has(ing.cat) || LEGUME.has(x.k)) tot.plant += g;
  }
  const s = recipe.servings || 1;
  const out = {};
  for (const k of [...KEYS, 'g', 'plant']) out[k] = tot[k] / s;
  return out;
}

export function roundNut(n) {
  return { kcal: Math.round(n.kcal), p: Math.round(n.p), f: Math.round(n.f), c: Math.round(n.c), fib: Math.round(n.fib * 10) / 10, sug: Math.round(n.sug), salt: Math.round((n.na * 2.5) / 100) / 10, g: Math.round(n.g) };
}

/**
 * Упрощённая оценка в духе Nutri-Score (A — полезнее, E — менее полезно) на 100 г блюда.
 * Это не официальная маркировка: у нас нет данных о насыщенных жирах, поэтому берём общий жир с весом.
 */
export function healthScore(n) {
  if (!n.g) return null;
  const per = (v) => (v * 100) / n.g;
  const kj = per(n.kcal) * 4.184;
  const pts = (v, steps) => steps.filter((t) => v > t).length;
  const neg = pts(kj, [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350])
    + pts(per(n.sug), [4.5, 9, 13.5, 18, 22.5, 27, 31, 36, 40, 45])
    + pts(per(n.f) * 0.35, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    + pts(per(n.na), [90, 180, 270, 360, 450, 540, 630, 720, 810, 900]);
  const fv = (n.plant / n.g) * 100;
  const posFv = fv > 80 ? 5 : fv > 60 ? 2 : fv > 40 ? 1 : 0;
  const posFib = pts(per(n.fib), [0.9, 1.9, 2.8, 3.7, 4.7]);
  const posP = pts(per(n.p), [1.6, 3.2, 4.8, 6.4, 8.0]);
  const score = neg - (neg >= 11 && posFv < 5 ? posFv + posFib : posFv + posFib + posP);
  const grade = score <= -1 ? 'A' : score <= 2 ? 'B' : score <= 10 ? 'C' : score <= 18 ? 'D' : 'E';
  return { score, grade };
}

export const GRADE_TEXT = { A: 'очень сбалансировано', B: 'сбалансировано', C: 'умеренно', D: 'тяжеловато', E: 'лучше изредка' };

// Ориентиры на день для взрослого (ВОЗ / EFSA, усреднённо). Пользователь меняет цель калорий в рационе.
export const DAILY = { kcal: 2000, p: 75, f: 70, c: 260, fib: 25, sug: 50, salt: 5 };

/** Разбор дня: суммы и подсказки без ИИ (правила). */
export function analyzeDay(items, target = DAILY) {
  const sum = { kcal: 0, p: 0, f: 0, c: 0, fib: 0, sug: 0, salt: 0, plant: 0, g: 0 };
  for (const it of items) {
    const n = it.n; const k = it.portion || 1;
    sum.kcal += n.kcal * k; sum.p += n.p * k; sum.f += n.f * k; sum.c += n.c * k;
    sum.fib += n.fib * k; sum.sug += n.sug * k; sum.salt += ((n.na * 2.5) / 1000) * k; sum.plant += n.plant * k; sum.g += n.g * k;
  }
  const tips = [];
  const pct = (v, t) => Math.round((v / t) * 100);
  if (!items.length) return { sum, tips, ranked: [] };
  if (sum.kcal > target.kcal * 1.15) tips.push({ kind: 'warn', text: `Калорий ${pct(sum.kcal, target.kcal)}% от цели — можно уменьшить порцию самого калорийного блюда.` });
  else if (sum.kcal < target.kcal * 0.6) tips.push({ kind: 'info', text: `Калорий только ${pct(sum.kcal, target.kcal)}% от цели — добавьте перекус или сытный гарнир.` });
  if (sum.p < target.p * 0.7) tips.push({ kind: 'add', text: 'Мало белка — добавьте яйца, творог, курицу, рыбу, чечевицу или нут.' });
  if (sum.fib < target.fib * 0.6) tips.push({ kind: 'add', text: 'Мало клетчатки — добавьте овощной салат, фрукты, гречку или бобовые.' });
  if (sum.plant < 400) tips.push({ kind: 'add', text: `Овощей и фруктов около ${Math.round(sum.plant)} г, ВОЗ советует от 400 г в день.` });
  if (sum.salt > target.salt) tips.push({ kind: 'warn', text: `Соли около ${Math.round(sum.salt * 10) / 10} г — больше 5 г, рекомендованных ВОЗ. Меньше солите или замените соленья.` });
  if (sum.sug > target.sug) tips.push({ kind: 'warn', text: `Сахара около ${Math.round(sum.sug)} г — выше ориентира ${target.sug} г.` });
  if (sum.f > target.f * 1.3) tips.push({ kind: 'warn', text: 'Много жира — попробуйте запекать вместо жарки.' });
  if (!tips.length) tips.push({ kind: 'ok', text: 'День выглядит сбалансированным.' });
  const ranked = items.map((it) => ({ ...it, hs: healthScore(it.n) })).sort((a, b) => (a.hs?.score ?? 0) - (b.hs?.score ?? 0));
  return { sum, tips, ranked };
}
