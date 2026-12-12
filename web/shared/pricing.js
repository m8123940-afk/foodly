// Расчёт стоимости покупки по реальным ценам. Используется и сервером, и интерфейсом.
import { convert } from './units.js';

/**
 * Сколько упаковок нужно и сколько это стоит.
 * need: { qty, unit } | null (null — «по вкусу», берём одну упаковку)
 * offer: { price_uzs, pack_qty, pack_unit }
 */
export function costForNeed(need, offer, key) {
  const pack = Number(offer.pack_qty) || 1;
  const unit = offer.pack_unit;
  let packs = 1; let approx = false;
  if (need && need.qty > 0) {
    const inPackUnits = convert(need.qty, need.unit, unit, key);
    if (inPackUnits == null) approx = true; // нельзя пересчитать (например, шт ↔ г без веса штуки)
    else packs = Math.max(1, Math.ceil(inPackUnits / pack - 1e-9));
  }
  return { packs, cost: packs * offer.price_uzs, approx, unitPrice: unitPrice(offer) };
}

/** Цена за кг / л / шт — для честного сравнения разных упаковок. */
export function unitPrice(offer) {
  const q = Number(offer.pack_qty) || 1;
  if (offer.pack_unit === 'g') return { value: Math.round((offer.price_uzs / q) * 1000), per: 'кг' };
  if (offer.pack_unit === 'ml') return { value: Math.round((offer.price_uzs / q) * 1000), per: 'л' };
  return { value: Math.round(offer.price_uzs / q), per: 'шт.' };
}

export function formatSum(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')} сум`;
}

export function formatPack(qty, unit) {
  const q = Number(qty);
  if (unit === 'g') return q >= 1000 ? `${String(q / 1000).replace('.', ',')} кг` : `${q} г`;
  if (unit === 'ml') return q >= 1000 ? `${String(q / 1000).replace('.', ',')} л` : `${q} мл`;
  return `${q} шт.`;
}
