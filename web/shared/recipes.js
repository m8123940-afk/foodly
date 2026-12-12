// Рецепты Foodly. Данные — data/recipes/*.txt, собираются scripts/build-data.mjs.
// Здесь лёгкий индекс (название, ингредиенты, КБЖУ) — он нужен для поиска и подбора.
// Описание, варианты и шаги подгружаются частями по запросу: loadRecipe(id).
// cost — редакционная оценка бюджета (1 недорого · 2 средне · 3 дороже), НЕ цена.
import { ING } from './ingredients.js';
import INDEX from './recipes-data.js';

const MEAL = (id) => `https://www.themealdb.com/images/media/meals/${id}.jpg`;

export const RECIPE_CATEGORIES = [
  { id: 'breakfast', name: 'Завтраки' },
  { id: 'soup', name: 'Супы' },
  { id: 'main', name: 'Основные' },
  { id: 'side', name: 'Гарниры' },
  { id: 'salad', name: 'Салаты' },
  { id: 'snack', name: 'Закуски' },
  { id: 'baking', name: 'Выпечка' },
  { id: 'dessert', name: 'Десерты' },
  { id: 'drink', name: 'Напитки' },
  { id: 'sauce', name: 'Соусы' },
];

export const DIFFICULTY = { 1: 'Легко', 2: 'Средняя сложность', 3: 'Сложно' };
export const DIFFICULTY_SHORT = { 1: 'Легко', 2: 'Средне', 3: 'Сложно' };
export const COST_LABEL = { 1: 'Недорого', 2: 'Средний бюджет', 3: 'Дороже обычного' };

const unpack = (a) => { const x = { k: a[0], q: a[1], u: a[2] }; if (a[3]) x.opt = true; if (a[4]) x.when = a[4]; if (a[5]) x.absorb = a[5]; return x; };

function enrich(raw) {
  const r = { ...raw, tags: raw.tags || [], ingredients: raw.ingredients.map(unpack) };
  const required = r.ingredients.filter((x) => !x.opt && !x.when);
  const meat = required.some((x) => ING[x.k]?.meat);
  const fish = required.some((x) => ING[x.k]?.fish || ING[x.k]?.fishDerived);
  const pork = required.some((x) => ING[x.k]?.pork);
  const alc = required.some((x) => ING[x.k]?.alc);
  return {
    ...r, img: r.img ? MEAL(r.img) : null, vegetarian: !meat && !fish, hasMeat: meat, hasFish: fish, hasPork: pork, hasAlcohol: alc,
    featured: r.tags.includes('featured'), popular: r.tags.includes('popular'),
  };
}

export const RECIPES = INDEX.map(enrich);
export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
export const CUISINES = [...new Set(RECIPES.map((r) => r.cuisine))].sort((a, b) => a.localeCompare(b, 'ru'));

// ---------- Подгрузка подробностей
let loader = async (ch) => {
  const res = await fetch(new URL(`../data/recipes/${ch}.json`, import.meta.url));
  if (!res.ok) throw new Error(`recipes chunk ${ch}: ${res.status}`);
  return res.json();
};
/** Сервер подменяет загрузчик на чтение с диска. */
export function setDetailLoader(fn) { loader = fn; }

const chunkCache = new Map();
function chunk(ch) {
  if (!chunkCache.has(ch)) chunkCache.set(ch, loader(ch).catch((e) => { chunkCache.delete(ch); throw e; }));
  return chunkCache.get(ch);
}

/** Полный рецепт: индекс + описание, варианты, шаги. */
export async function loadRecipe(id) {
  const r = RECIPE_BY_ID[id];
  if (!r) return null;
  const d = (await chunk(r.ch))[id];
  return { ...r, ...d, desc: d.desc || r.desc };
}

export function validateRecipes() {
  const errors = [];
  for (const r of RECIPES) for (const x of r.ingredients) if (!ING[x.k]) errors.push(`${r.id}: неизвестный ингредиент ${x.k}`);
  return errors;
}
