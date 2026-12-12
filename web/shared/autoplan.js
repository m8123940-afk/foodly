// «Собрать день за меня»: подбор блюд на приёмы пищи под норму калорий, без ИИ и без выдуманных данных.
// Берёт только рецепты из каталога, учитывает ограничения питания, предпочитает оценку A–C и разнообразие.
import { passesDiet } from './matching.js';

const SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
const POOLS = {
  breakfast: [['breakfast']],
  lunch: [['soup'], ['main']],
  dinner: [['main', 'side'], ['salad']],
  snack: [['snack', 'dessert', 'drink', 'salad']],
};
const GRADE_PEN = { A: 0, B: 0.05, C: 0.15, D: 0.4, E: 0.7 };

export function rng(seed) { let a = 0; for (const ch of String(seed)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) >>> 0); return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * @param recipes каталог
 * @param slots [{id, on}]
 * @param kcal дневная норма
 * @param settings ограничения питания (noMeat, noFish, noPork, noAlcohol, exclude)
 * @param avoid Set id рецептов, которые недавно были (не повторять)
 * @returns { [slotId]: [recipeId] }
 */
export function autoPlanDay({ recipes, slots, kcal = 2000, settings = {}, avoid = new Set(), seed = 'x', maxTime = 75 }) {
  const r = rng(seed);
  const ok = recipes.filter((x) => passesDiet(x, settings) && x.time <= maxTime && !avoid.has(x.id) && x.nu?.kcal > 20 && !x.tags.includes('cocktail'));
  const used = new Set();
  const out = {};
  for (const s of slots) {
    if (!s.on) continue;
    const share = SHARE[s.id] ?? 0.2;
    const pools = POOLS[s.id] || [['main']];
    const target = kcal * share;
    const picks = [];
    let left = target;
    pools.forEach((cats, i) => {
      const part = i === pools.length - 1 ? left : left * (pools.length === 2 ? 0.45 : 1);
      const cand = ok.filter((x) => cats.includes(x.cat) && !used.has(x.id));
      if (!cand.length) return;
      let best = null; let bestScore = Infinity;
      for (const c of cand) {
        const dev = Math.abs(c.nu.kcal - part) / Math.max(150, part);
        const score = dev + (GRADE_PEN[c.hs] ?? 0.3) + r() * 0.35 + (c.popular ? -0.05 : 0);
        if (score < bestScore) { bestScore = score; best = c; }
      }
      if (best) { picks.push(best.id); used.add(best.id); left -= best.nu.kcal; }
    });
    if (picks.length) out[s.id] = picks;
  }
  return out;
}
