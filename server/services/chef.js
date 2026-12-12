// ИИ-повар: собирает контекст (рецепты Foodly, продукты пользователя, рацион) и спрашивает ИИ.
// Модель получает список реальных рецептов и может ссылаться только на них: [[recipe:id]].
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECIPES, RECIPE_BY_ID, loadRecipe, setDetailLoader } from '../../web/shared/recipes.js';
import { ING } from '../../web/shared/ingredients.js';
import { searchRecipes, extractIngredients } from '../../web/shared/search.js';
import { rankByPantry, passesDiet } from '../../web/shared/matching.js';
import { resolve } from '../../web/shared/variants.js';
import { localChef } from '../../web/shared/chef-local.js';
import { DEFAULT_STAPLES } from '../../web/shared/ingredients.js';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/data/recipes');
setDetailLoader(async (ch) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${ch}.json`), 'utf8')));

export const SYSTEM = `Ты — ИИ-повар приложения Foodly (Ташкент, Узбекистан). Опытный шеф и нутрициолог-практик: объясняешь просто, точно и по делу.
Правила:
- Отвечай на языке пользователя (русский или узбекский — латиница/кириллица). Понимай опечатки, сленг, транслит и голосовой ввод — не поправляй пользователя.
- Кратко: обычно 3–8 строк или короткий список. Конкретика: граммы, минуты, температура, огонь.
- Рецепты Foodly упоминай ТОЛЬКО из списка «Рецепты Foodly» ниже и ТОЛЬКО в формате [[recipe:id]]. Не выдумывай id. Если подходящих нет — дай свой короткий рецепт текстом.
- Безопасность еды: курица и фарш — до 74 °C внутри; не советуй сырые яйца детям, беременным и пожилым; предупреждай об аллергенах, если уместно.
- Не ставь диагнозы и не назначай лечебные диеты. При болезнях советуй врача — одной фразой, без нотаций.
- Цены в магазинах не выдумывай: скажи, что их показывает раздел «Сравнить цены», если данные есть.
- Не говори, что ты другая модель или компания; ты — повар Foodly.`;

const brief = (r) => `${r.id} | ${r.title} | ${r.cuisine} | ${r.time} мин | ~${r.nu.kcal} ккал | ${r.ingredients.filter((x) => !x.opt).map((x) => ING[x.k]?.name).join(', ')}`;

export async function buildContext(messages, ctx = {}) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const settings = ctx.settings || {};
  const pool = RECIPES.filter((r) => passesDiet(r, settings));
  const mentioned = extractIngredients(lastUser);
  const pantry = new Set([...(ctx.pantry || []).filter((k) => ING[k]), ...mentioned]);
  const found = new Map();
  searchRecipes(pool, lastUser).slice(0, 8).forEach((r) => found.set(r.id, r));
  if (pantry.size) rankByPantry(pool, pantry, new Set(DEFAULT_STAPLES), settings, { maxMissing: 2 }).slice(0, 8).forEach(({ recipe }) => found.set(recipe.id, recipe));
  if (found.size < 6) pool.filter((r) => r.popular).slice(0, 6 - found.size).forEach((r) => found.set(r.id, r));

  let parts = [`Рецепты Foodly (id | название | кухня | время | ккал на порцию | состав):\n${[...found.values()].slice(0, 14).map(brief).join('\n')}`];
  if (ctx.recipe && RECIPE_BY_ID[ctx.recipe]) {
    const r = await loadRecipe(ctx.recipe);
    const v = resolve(r, {});
    parts.push(`Пользователь сейчас смотрит рецепт [[recipe:${r.id}]] «${r.title}» на ${r.servings} порц.:\nИнгредиенты: ${v.ingredients.map((x) => `${ING[x.k].name} ${x.q ?? ''}${x.u === 'taste' ? 'по вкусу' : x.u}`).join(', ')}\nШаги:\n${v.steps.map((s, i) => `${i + 1}. ${s.t}`).join('\n')}${r.options ? `\nВарианты: ${r.options.map((o) => `${o.label}: ${o.choices.map((c) => c.label).join(' / ')}`).join('; ')}` : ''}`);
  }
  if (pantry.size) parts.push(`Продукты пользователя дома: ${[...pantry].map((k) => ING[k].name).join(', ')}`);
  const diet = [settings.noMeat && 'без мяса', settings.noFish && 'без рыбы', settings.noPork && 'без свинины (халяль)', settings.noAlcohol && 'без алкоголя', settings.exclude?.length && `исключить: ${settings.exclude.map((k) => ING[k]?.name).filter(Boolean).join(', ')}`].filter(Boolean);
  if (diet.length) parts.push(`Ограничения пользователя: ${diet.join('; ')}`);
  if (ctx.today?.length) parts.push(`Рацион на сегодня: ${ctx.today.map((x) => `${x.slot}: ${x.title} (~${x.kcal} ккал, ${x.status === 'eaten' ? 'съел' : 'в плане'})`).join('; ')}. Цель: ${ctx.kcalTarget || 2000} ккал.`);
  return { system: `${SYSTEM}\n\n${parts.join('\n\n')}`, mentioned, lastUser };
}

/** Убираем ссылки на несуществующие рецепты — модель иногда ошибается. */
export function sanitize(text) {
  return String(text).replace(/\[\[recipe:([a-z0-9-]+)\]\]/g, (m, id) => (RECIPE_BY_ID[id] ? m : '')).slice(0, 6000);
}

export async function askChef(ai, { messages, context = {} }) {
  const clean = messages.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) })).filter((m) => m.content.trim());
  const { system, mentioned, lastUser } = await buildContext(clean, context);
  try {
    if (!ai.configured()) throw Object.assign(new Error('not configured'), { code: 'ai_not_configured' });
    const res = await ai.chat({ system, messages: clean });
    return { text: sanitize(res.text), provider: res.provider, addPantry: [] };
  } catch (e) {
    const local = localChef(lastUser, { pantry: new Set(context.pantry || []), settings: context.settings || {}, recipeId: context.recipe });
    return { text: local.text, fallback: true, reason: e.code || 'error', addPantry: (local.addPantry || []).filter((k) => ING[k]) };
  }
}

export async function analyzeDayAi(ai, { items, target = 2000, settings = {} }) {
  const lines = items.map((x) => `${x.slot}: ${x.title} ×${x.portion} — ${x.n.kcal} ккал, Б${x.n.p} Ж${x.n.f} У${x.n.c}, клетчатка ${x.n.fib} г, сахар ${x.n.sug} г, соль ${x.n.salt} г, оценка ${x.hs || '?'} (${x.status === 'eaten' ? 'съел' : x.status === 'skipped' ? 'пропустил' : 'в плане'})`);
  const prompt = `Разбери мой рацион на день (значения — на мою порцию, оценка A–E в духе Nutri-Score). Цель — ${target} ккал.${settings.noMeat ? ' Я не ем мясо.' : ''}
${lines.join('\n')}

Ответь коротко, по пунктам:
1. Насколько день полезен — одной фразой и оценкой по 10-балльной шкале.
2. Самое полезное и самое тяжёлое блюдо — почему.
3. Что добавить (конкретно: продукт и граммы).
4. Что убрать или уменьшить.
5. Одна простая замена, которая сильнее всего улучшит день.
Без медицинских диагнозов.`;
  if (!ai.configured()) throw Object.assign(new Error('ИИ не настроен на сервере'), { code: 'ai_not_configured' });
  const res = await ai.chat({ system: SYSTEM, messages: [{ role: 'user', content: prompt }], maxTokens: 700, temperature: 0.4 });
  return { text: sanitize(res.text), provider: res.provider };
}
