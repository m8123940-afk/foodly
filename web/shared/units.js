// Единицы измерения, масштабирование порций и пересчёт в «покупательские» единицы.
import { ING } from './ingredients.js';

const ML = { tbsp: 15, tsp: 5 };

export const UNIT_LABEL = {
  g: 'г', kg: 'кг', ml: 'мл', l: 'л', pcs: 'шт.', tbsp: 'ст. л.', tsp: 'ч. л.',
  clove: 'зубч.', pinch: 'щепотка', bunch: 'пучок', taste: 'по вкусу',
};

const fmtDec = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
const fmtNum = (n) => {
  if (n === 0.5) return '½';
  if (n === 0.25) return '¼';
  if (n === 1.5) return '1½';
  const r = Math.round(n * 10) / 10;
  return String(r).replace('.', ',');
};

// Округление после масштабирования порций — чтобы не было «2,37 яйца».
export function roundQty(q, u) {
  if (q == null) return q;
  if (u === 'g' || u === 'ml') {
    if (q < 20) return Math.max(1, Math.round(q));
    if (q < 100) return Math.round(q / 5) * 5;
    return Math.round(q / 10) * 10;
  }
  if (u === 'pcs' || u === 'clove' || u === 'bunch') {
    if (q < 1) return q <= 0.3 ? 0.25 : 0.5;
    if (q < 3) return Math.round(q * 2) / 2;
    return Math.round(q);
  }
  if (u === 'tbsp' || u === 'tsp') return Math.max(0.25, Math.round(q * 2) / 2);
  return q;
}

export function scale(q, u, factor) {
  if (q == null || u === 'taste' || u === 'pinch') return q;
  return roundQty(q * factor, u);
}

export function formatQty(q, u) {
  if (u === 'taste') return 'по вкусу';
  if (u === 'pinch') return q && q > 1 ? `${fmtNum(q)} щепотки` : 'щепотка';
  if (q == null) return '';
  if (u === 'g' && q >= 1000) return `${fmtDec(q / 1000)} кг`;
  if (u === 'ml' && q >= 1000) return `${fmtDec(q / 1000)} л`;
  if (u === 'g' || u === 'ml') return `${fmtDec(q)} ${UNIT_LABEL[u]}`;
  return `${fmtNum(q)} ${UNIT_LABEL[u] || u}`;
}

// Перевод количества из рецепта в базовую единицу: g | ml | pcs.
export function toBase(q, u, key) {
  const ing = ING[key] || {};
  switch (u) {
    case 'g': return { qty: q, unit: 'g' };
    case 'kg': return { qty: q * 1000, unit: 'g' };
    case 'ml': return { qty: q, unit: 'ml' };
    case 'l': return { qty: q * 1000, unit: 'ml' };
    case 'pcs': return { qty: q, unit: 'pcs' };
    case 'tbsp':
    case 'tsp': return { qty: q * ML[u], unit: 'ml' };
    case 'clove': return { qty: q * (ing.clove || 5), unit: 'g' };
    case 'bunch': return { qty: q * (ing.bunch || 30), unit: 'g' };
    case 'pinch': return { qty: 0.5 * (q || 1), unit: 'g' };
    default: return null; // по вкусу — количество не определено
  }
}

// Пересчёт между базовыми единицами с учётом плотности и веса штуки.
export function convert(qty, from, to, key) {
  if (from === to) return qty;
  const ing = ING[key] || {};
  const density = ing.density || 1;
  const gpp = ing.gpp;
  let grams;
  if (from === 'g') grams = qty;
  else if (from === 'ml') grams = qty * density;
  else if (from === 'pcs') { if (!gpp) return null; grams = qty * gpp; }
  else return null;
  if (to === 'g') return grams;
  if (to === 'ml') return grams / density;
  if (to === 'pcs') return gpp ? grams / gpp : null;
  return null;
}

// Суммирует несколько потребностей (из разных рецептов) в одну.
// parts: [{q,u}] → { qty, unit } | null (если всё «по вкусу»)
export function sumNeeds(parts, key) {
  const ing = ING[key] || {};
  const target = ing.base || 'g';
  let total = 0; let any = false; let fallback = null;
  for (const p of parts) {
    const b = toBase(p.q, p.u, key);
    if (!b) continue;
    const c = convert(b.qty, b.unit, target, key);
    if (c == null) { fallback = fallback || { qty: 0, unit: b.unit }; if (fallback.unit === b.unit) fallback.qty += b.qty; continue; }
    total += c; any = true;
  }
  if (any) return { qty: Math.round(total * 100) / 100, unit: target };
  return fallback;
}

export function formatBase(need) {
  if (!need) return 'по вкусу';
  const { qty, unit } = need;
  if (unit === 'pcs') return `${fmtNum(qty < 1 ? qty : Math.ceil(qty * 2) / 2)} шт.`;
  return formatQty(roundQty(qty, unit), unit);
}
