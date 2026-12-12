// ДЕМО-данные для проверки интерфейса без реальных цен.
// Включаются только переменной DEMO_PRICES=1. Магазины называются «Демо-магазин …»,
// а каждая цена имеет source='demo' — интерфейс показывает плашку «ДЕМО».
// В продакшене держите DEMO_PRICES выключенным.

const CENTER = { lat: 41.3111, lon: 69.2797 }; // центр Ташкента

const STORES = [
  { name: 'Демо-магазин A', dLat: 0.004, dLon: 0.003, kind: 'supermarket' },
  { name: 'Демо-магазин B', dLat: -0.006, dLon: 0.008, kind: 'supermarket' },
  { name: 'Демо-магазин C', dLat: 0.009, dLon: -0.007, kind: 'convenience' },
  { name: 'Демо-базар', dLat: -0.012, dLon: -0.004, kind: 'marketplace' },
];

// Условные числа — НЕ реальные цены.
const BASE = {
  potato: [1000, 'g', 6000], onion: [1000, 'g', 5000], carrot: [1000, 'g', 6000], tomato: [1000, 'g', 18000],
  cherry_tomato: [250, 'g', 15000], cucumber: [1000, 'g', 14000], eggs: [10, 'pcs', 16000], milk: [1000, 'ml', 12500],
  cheese: [200, 'g', 27900], butter: [180, 'g', 21000], salmon: [500, 'g', 95000], asparagus: [250, 'g', 32000],
  lemon: [1000, 'g', 25000], olive_oil: [500, 'ml', 68000], pasta: [400, 'g', 14000], garlic: [100, 'g', 4000],
  rice: [1000, 'g', 18000], lamb: [1000, 'g', 120000], beef: [1000, 'g', 110000], chicken_breast: [1000, 'g', 52000],
  bell_pepper: [1000, 'g', 22000], mozzarella: [125, 'g', 24000], flour: [1000, 'g', 7000], sour_cream: [400, 'g', 15000],
  cumin: [50, 'g', 6000], basil: [20, 'g', 5000], parmesan: [100, 'g', 38000],
};

export async function seedDemo(db, log = console) {
  const exists = await db('stores').where({ source: 'demo' }).first();
  if (exists) return;
  const now = new Date();
  const ids = [];
  for (const [i, s] of STORES.entries()) {
    const [row] = await db('stores').insert({
      osm_ref: `demo/${i + 1}`, name: s.name, chain: 'other', kind: s.kind, lat: CENTER.lat + s.dLat, lon: CENTER.lon + s.dLon,
      address: 'Демонстрационные данные', source: 'demo', active: true, updated_at: now.toISOString(),
    }).returning('id');
    ids.push(typeof row === 'object' ? row.id : row);
  }
  const rows = [];
  ids.forEach((storeId, si) => {
    let n = 0;
    for (const [key, [qty, unit, price]] of Object.entries(BASE)) {
      n++;
      if ((n + si) % 5 === 0) continue; // в каждом магазине чего-то нет — как в жизни
      const k = 1 + (((n * 7 + si * 13) % 9) - 4) / 40; // ±10% между магазинами
      rows.push({
        store_id: storeId, ingredient_key: key, product_name: null, price_uzs: Math.round((price * k) / 100) * 100,
        pack_qty: qty, pack_unit: unit, in_stock: (n + si) % 11 !== 0, expiry_date: null, source: 'demo',
        reporter_hash: null, status: 'active', created_at: new Date(now - ((n + si) % 6) * 86400000).toISOString(),
      });
    }
  });
  await db('price_reports').insert(rows);
  log.info?.(`[demo] seeded ${ids.length} demo stores and ${rows.length} demo prices`);
}
