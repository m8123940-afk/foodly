// Поиск по рецептам и ингредиентам: русские словоформы, синонимы, опечатки и латиница («plov»).
import { INGREDIENTS, ING } from './ingredients.js';

// Латиница/узбекская латиница → кириллица (грубая транслитерация для поиска).
const TR = [['shch', 'щ'], ['sh', 'ш'], ['ch', 'ч'], ['zh', 'ж'], ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'], ['kh', 'х'], ['ts', 'ц'], ["o'", 'у'], ["g'", 'г'], ['oʻ', 'у'], ['gʻ', 'г'],
  ['a', 'а'], ['b', 'б'], ['c', 'к'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'], ['h', 'х'], ['i', 'и'], ['j', 'дж'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'к'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['v', 'в'], ['w', 'в'], ['x', 'х'], ['y', 'й'], ['z', 'з']];
export function translit(s) {
  let out = String(s).toLowerCase();
  for (const [a, b] of TR) out = out.split(a).join(b);
  return out;
}

export function norm(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9'ʻ\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Грубый стеммер: «помидорами» → «помидор».
const ENDINGS = ['ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ой', 'ей', 'ий', 'ый', 'ая', 'яя', 'ое', 'ее', 'ов', 'ев', 'ах', 'ях', 'ом', 'ем', 'ам', 'ям', 'ы', 'и', 'а', 'я', 'у', 'ю', 'е', 'о'];
export function stem(w) {
  if (w.length <= 4) return w;
  for (const e of ENDINGS) if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length);
  return w;
}

const STOP = new Set(['с', 'со', 'и', 'в', 'во', 'на', 'из', 'по', 'для', 'без', 'а', 'к', 'что', 'нибудь', 'что-нибудь', 'хочу', 'приготовить', 'рецепт', 'как', 'мне', 'можно', 'есть', 'блюдо']);
const tokens = (s) => {
  let t = norm(s);
  if (/[a-z]/.test(t) && !/[а-я]/.test(t)) t = norm(translit(t));
  return t.split(' ').filter((w) => w && !STOP.has(w)).map(stem);
};

// Расстояние Дамерау — Левенштейна с ограничением (быстро выходит, если больше max).
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length; const n = b.length;
  let prev2 = null; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v); if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}
const allowed = (w) => (w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0);

function wordScore(q, t) {
  let best = 0;
  for (const w of t) {
    if (w === q) return 3;
    if (w.startsWith(q) && q.length >= 2) best = Math.max(best, 2);
    else if (q.length >= 4 && w.includes(q)) best = Math.max(best, 1);
    else if (best < 1.5) {
      const k = allowed(q);
      if (k && editDistance(q, w.slice(0, Math.max(q.length, w.length)), k) <= k) best = Math.max(best, 1.5);
    }
  }
  return best;
}

const tokCache = new Map();
const tok = (text) => { let t = tokCache.get(text); if (!t) { t = tokens(text); tokCache.set(text, t); } return t; };

function textMatchScore(queryTokens, text) {
  const t = tok(text);
  let score = 0;
  for (const q of queryTokens) {
    const s = wordScore(q, t);
    if (!s) return 0; // каждое слово запроса должно что-то найти
    score += s;
  }
  return score;
}

/** Находит ключи ингредиентов по названию и синонимам. */
export function searchIngredients(query, limit = 30) {
  const q = tokens(query);
  if (!q.length) return [];
  const res = [];
  for (const ing of INGREDIENTS) {
    if (ing.never_buy) continue;
    const best = Math.max(textMatchScore(q, ing.name), ...(ing.syn || []).map((s) => textMatchScore(q, s)));
    if (best > 0) res.push({ k: ing.key, score: best + (norm(ing.name).startsWith(norm(query)) ? 2 : 0) });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, limit).map((r) => r.k);
}

/** Распознаёт продукты в свободном тексте: «есть 2 яйца, помидор и сыр» → ['eggs','tomato','cheese']. */
export function extractIngredients(text) {
  const words = tokens(text);
  const found = new Set();
  for (let i = 0; i < words.length; i++) {
    for (const len of [3, 2, 1]) {
      const phrase = words.slice(i, i + len).join(' ');
      if (i + len > words.length || phrase.length < 3) continue;
      const hit = INGREDIENTS.find((ing) => !ing.never_buy && [ing.name, ...(ing.syn || [])].some((s) => {
        const t = tok(s);
        return t.length === len && t.every((w, j) => w === words[i + j] || (allowed(w) && editDistance(w, words[i + j], allowed(w)) <= allowed(w)));
      }));
      if (hit) { found.add(hit.key); i += len - 1; break; }
    }
  }
  return [...found];
}

const CAT_WORDS = {
  soup: 'суп супы первое бульон', breakfast: 'завтрак утро', main: 'основное горячее ужин обед второе', salad: 'салат салаты',
  baking: 'выпечка пирог тесто', dessert: 'десерт сладкое торт', drink: 'напиток пить', sauce: 'соус', snack: 'закуска перекус', side: 'гарнир',
};

/** Поиск рецептов: название, кухня, категория, ингредиенты («что-нибудь с курицей»), опечатки. */
export function searchRecipes(recipes, query) {
  const q = tokens(query);
  if (!q.length) return recipes;
  const scored = [];
  for (const r of recipes) {
    let score = textMatchScore(q, r.title) * 3 + textMatchScore(q, `${r.cuisine || ''} ${CAT_WORDS[r.cat] || ''}`);
    if (!score) {
      const ingTexts = r._ingText || (r._ingText = r.ingredients.filter((x) => !x.when).map((x) => [ING[x.k]?.name, ...(ING[x.k]?.syn || [])].join(' ')).join(' '));
      score = textMatchScore(q, ingTexts);
    }
    if (!score) {
      // смешанный запрос: «итальянский суп», «курица на ужин»
      const all = `${r.title} ${r.cuisine} ${CAT_WORDS[r.cat] || ''} ${r._ingText || ''}`;
      score = textMatchScore(q, all) * 0.5;
    }
    if (score) scored.push({ r, score: score + (r.popular ? 0.3 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.r);
}
