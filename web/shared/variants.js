// Варианты рецепта: «желток жидкий / мягкий / твёрдый», «с сыром / без» и т. п.
// Текст шага может содержать {key|для 1-го варианта|для 2-го|…}; таймер — minBy: [key, [мин по вариантам]].
import { isActive } from './nutrition.js';

export function defaultChoices(recipe) {
  return Object.fromEntries((recipe.options || []).map((o) => [o.key, o.def]));
}

function idx(recipe, key, choices) {
  const o = recipe.options?.find((x) => x.key === key);
  if (!o) return 0;
  const i = o.choices.findIndex((c) => c.id === choices[key]);
  return i < 0 ? o.choices.findIndex((c) => c.id === o.def) : i;
}

export function stepText(recipe, step, choices) {
  let t = step.t; let prev;
  do { // вложенные {a|…{b|…}…}: раскрываем изнутри наружу
    prev = t;
    t = t.replace(/\{(\w+)\|([^{}]*)\}/g, (_, key, alts) => {
      const parts = alts.split('|');
      return (parts[idx(recipe, key, choices)] ?? parts[0]).trim();
    });
  } while (t !== prev);
  return t.replace(/\s{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
}

export function stepMinutes(recipe, step, choices) {
  if (step.min) return step.min;
  if (step.minBy) return step.minBy[1][idx(recipe, step.minBy[0], choices)] || null; // 0 — у этого варианта таймера нет
  return null;
}

/** Шаги и ингредиенты под выбранные варианты. */
export function resolve(recipe, choices) {
  const c = { ...defaultChoices(recipe), ...choices };
  const steps = (recipe.steps || []).filter((s) => isActive(s, c)).map((s) => ({ t: stepText(recipe, s, c), min: stepMinutes(recipe, s, c) }));
  const ingredients = recipe.ingredients.filter((x) => isActive(x, c));
  return { choices: c, steps, ingredients };
}
