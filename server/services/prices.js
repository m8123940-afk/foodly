// Цены: хранение отчётов, выбор актуальной цены и сравнение магазинов.
import { ING } from '../../web/shared/ingredients.js';
import { costForNeed, unitPrice } from '../../web/shared/pricing.js';
import { nearbyStores, publicStore } from './stores.js';

/** Последняя активная цена для каждой пары (магазин, продукт, упаковка) не старше maxAgeDays. */
export async function latestOffers(db, storeIds, keys, maxAgeDays) {
  if (!storeIds.length || !keys.length) return [];
  const since = new Date(Date.now() - maxAgeDays * 86400000).toISOString();
  const rows = await db('price_reports')
    .whereIn('store_id', storeIds)
    .whereIn('ingredient_key', keys)
    .andWhere({ status: 'active' })
    .andWhere('created_at', '>=', since)
    .orderBy('created_at', 'desc')
    .limit(5000);
  // Одна запись на (магазин, продукт, название товара, упаковку) — самая свежая.
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const id = `${r.store_id}|${r.ingredient_key}|${(r.product_name || '').toLowerCase()}|${r.pack_qty}${r.pack_unit}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
  }
  return out;
}

const toIso = (d) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

export function publicOffer(r) {
  return {
    id: r.id, storeId: r.store_id, key: r.ingredient_key, productName: r.product_name,
    price: r.price_uzs, packQty: r.pack_qty, packUnit: r.pack_unit, inStock: !!r.in_stock,
    expiry: r.expiry_date || null, source: r.source, reportedAt: toIso(r.created_at),
    unitPrice: unitPrice(r),
  };
}

/**
 * Сравнение магазинов для списка покупок.
 * items: [{ key, need: {qty, unit} | null }]
 */
export async function compareStores(db, { lat, lon, radius, items, maxAgeDays }) {
  const stores = await nearbyStores(db, { lat, lon, radius, limit: 60 });
  const keys = [...new Set(items.map((i) => i.key))];
  const offers = await latestOffers(db, stores.map((s) => s.id), keys, maxAgeDays);
  const byStore = new Map();
  for (const o of offers) {
    if (!byStore.has(o.store_id)) byStore.set(o.store_id, []);
    byStore.get(o.store_id).push(o);
  }

  const results = [];
  for (const s of stores) {
    const list = byStore.get(s.id) || [];
    if (!list.length) continue;
    const lines = items.map((it) => {
      const cands = list.filter((o) => o.ingredient_key === it.key);
      const avail = cands.filter((o) => o.in_stock);
      if (!avail.length) {
        return { key: it.key, status: cands.length ? 'out_of_stock' : 'no_data', offer: cands[0] ? publicOffer(cands[0]) : null };
      }
      let best = null;
      for (const o of avail) {
        const c = costForNeed(it.need, o, it.key);
        if (!best || c.cost < best.c.cost) best = { o, c };
      }
      return { key: it.key, status: 'ok', offer: publicOffer(best.o), packs: best.c.packs, cost: best.c.cost, approx: best.c.approx };
    });
    const ok = lines.filter((l) => l.status === 'ok');
    const dates = list.map((o) => +new Date(o.created_at));
    results.push({
      store: publicStore(s),
      lines,
      covered: ok.length,
      total: ok.reduce((a, l) => a + l.cost, 0),
      demo: list.some((o) => o.source === 'demo'),
      newestAt: new Date(Math.max(...dates)).toISOString(),
      oldestAt: new Date(Math.min(...dates)).toISOString(),
    });
  }

  // Лучший вариант «всё в одном магазине»: максимум позиций, затем минимум суммы, затем ближе.
  const single = [...results].sort((a, b) => (b.covered - a.covered) || (a.total - b.total) || (a.store.distance - b.store.distance))[0] || null;

  // Самая дешёвая «корзина» с разделением по магазинам.
  const split = new Map();
  const uncovered = [];
  for (const it of items) {
    let best = null;
    for (const r of results) {
      const l = r.lines.find((x) => x.key === it.key && x.status === 'ok');
      if (l && (!best || l.cost < best.l.cost || (l.cost === best.l.cost && r.store.distance < best.r.store.distance))) best = { r, l };
    }
    if (!best) { uncovered.push(it.key); continue; }
    const id = best.r.store.id;
    if (!split.has(id)) split.set(id, { store: best.r.store, keys: [], total: 0 });
    const g = split.get(id);
    g.keys.push(it.key);
    g.total += best.l.cost;
  }
  const splitGroups = [...split.values()].sort((a, b) => a.store.distance - b.store.distance);

  const withoutData = stores.filter((s) => !byStore.has(s.id)).slice(0, 15).map(publicStore);

  return {
    storesNearby: stores.length,
    results,
    bestSingle: single ? { storeId: single.store.id, covered: single.covered, total: single.total } : null,
    bestSplit: splitGroups.length ? { groups: splitGroups, total: splitGroups.reduce((a, g) => a + g.total, 0), uncovered } : null,
    noDataKeys: keys.filter((k) => !results.some((r) => r.lines.some((l) => l.key === k && l.status !== 'no_data'))),
    withoutData,
    maxAgeDays,
  };
}

export function isKnownIngredient(key) {
  return !!ING[key] && !ING[key].never_buy;
}
