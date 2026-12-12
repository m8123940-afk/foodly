// Подбор блюд по имеющимся продуктам. Чистые функции — тестируются в test/matching.test.js.
import { ING, SUBSTITUTES } from './ingredients.js';

/**
 * Разбирает рецепт относительно продуктов пользователя.
 * @param recipe
 * @param have Set<string> — отмеченные продукты
 * @param staples Set<string> — «всегда есть дома» (соль, вода…)
 */
export function analyzeRecipe(recipe, have, staples = new Set()) {
  const res = { have: [], staple: [], substituted: [], missing: [], optionalMissing: [] };
  for (const x of recipe.ingredients) {
    if (have.has(x.k)) { res.have.push(x.k); continue; }
    if (staples.has(x.k) || ING[x.k]?.never_buy) { res.staple.push(x.k); continue; }
    if (x.opt) { res.optionalMissing.push(x.k); continue; }
    const sub = (SUBSTITUTES[x.k] || []).find((s) => have.has(s.k) || staples.has(s.k));
    if (sub) { res.substituted.push({ k: x.k, by: sub.k, note: sub.note }); continue; }
    res.missing.push(x.k);
  }
  const required = recipe.ingredients.filter((x) => !x.opt && !ING[x.k]?.never_buy).length;
  res.required = required;
  res.canCook = res.missing.length === 0;
  // Сколько продуктов пользователя рецепт задействует (без базовых) — «ничего не пропадёт».
  res.usesFromPantry = res.have.length + res.substituted.filter((x) => have.has(x.by)).length;
  return res;
}

/** Исключение рецептов по пищевым предпочтениям. */
export function passesDiet(recipe, settings = {}) {
  if (settings.noMeat && recipe.hasMeat) return false;
  if (settings.noFish && recipe.hasFish) return false;
  if (settings.noPork && recipe.hasPork) return false;
  if (settings.noAlcohol && recipe.hasAlcohol) return false;
  const exclude = new Set(settings.exclude || []);
  if (exclude.size && recipe.ingredients.some((x) => !x.opt && exclude.has(x.k))) return false;
  return true;
}

/**
 * Ранжирует рецепты для экрана «Что есть дома?».
 * Сначала — то, что можно приготовить прямо сейчас, затем — где не хватает меньше всего,
 * при равенстве — где используется больше ваших продуктов, затем — быстрее.
 */
export function rankByPantry(recipes, have, staples, settings = {}, { maxMissing = 3 } = {}) {
  if (!have.size) return [];
  const out = [];
  for (const r of recipes) {
    if (!passesDiet(r, settings)) continue;
    const a = analyzeRecipe(r, have, staples);
    if (a.usesFromPantry === 0) continue; // рецепт не использует ничего из того, что отмечено
    if (a.missing.length > maxMissing) continue;
    out.push({ recipe: r, a });
  }
  out.sort((x, y) =>
    (y.a.canCook - x.a.canCook) ||
    (x.a.missing.length - y.a.missing.length) ||
    (y.a.usesFromPantry - x.a.usesFromPantry) ||
    (x.a.substituted.length - y.a.substituted.length) ||
    (x.recipe.time - y.recipe.time));
  return out;
}

/**
 * Какие продукты «открывают» больше всего рецептов, если их докупить.
 * Отвечает на вопрос «что одно стоит купить?».
 */
export function bestAdditions(recipes, have, staples, settings = {}, limit = 3) {
  const gain = new Map();
  for (const r of recipes) {
    if (!passesDiet(r, settings)) continue;
    const a = analyzeRecipe(r, have, staples);
    if (a.missing.length === 1 && a.usesFromPantry > 0) {
      const k = a.missing[0];
      const g = gain.get(k) || { k, recipes: [] };
      g.recipes.push(r.id);
      gain.set(k, g);
    }
  }
  return [...gain.values()].sort((a, b) => b.recipes.length - a.recipes.length).slice(0, limit);
}
