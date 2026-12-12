// Магазины из OpenStreetMap (данные © участники OpenStreetMap, лицензия ODbL).
// Чтобы соблюдать правила Overpass API, мы НЕ ходим туда на каждый запрос пользователя:
// весь регион загружается одним запросом раз в N дней и хранится в нашей базе.
import { getMeta, setMeta } from '../db.js';

// Целое слово (\b в JS не работает с кириллицей, поэтому — явные границы).
const W = (src) => new RegExp(`(?<![a-zа-яё])(?:${src})(?![a-zа-яё])`);
const CHAINS = [
  { id: 'korzinka', name: 'Korzinka', re: W('korzinka(?:\\.uz)?|корзинка') },
  { id: 'makro', name: 'Makro', re: W('makro|макро') },
  { id: 'havas', name: 'Havas', re: W('havas|хавас') },
  { id: 'olma', name: 'Olma', re: W('olma|олма') },
  { id: 'magnit', name: 'Магнит', re: W('magnit|магнит') },
  { id: 'carrefour', name: 'Carrefour', re: W('carrefour|карфур') },
  { id: 'galmart', name: 'Galmart', re: W('galmart|галмарт') },
  { id: 'baraka', name: 'Baraka Market', re: W('baraka|барака') },
];

export const CHAIN_NAMES = Object.fromEntries(CHAINS.map((c) => [c.id, c.name]));

const KIND_LABEL = {
  supermarket: 'Супермаркет', convenience: 'Магазин у дома', greengrocer: 'Овощи и фрукты',
  grocery: 'Продуктовый магазин', butcher: 'Мясная лавка', dairy: 'Молочный магазин',
  deli: 'Деликатесы', marketplace: 'Рынок (базар)', general: 'Магазин',
};
export const kindLabel = (k) => KIND_LABEL[k] || 'Магазин';

export function detectChain(tags = {}) {
  const hay = [tags.name, tags.brand, tags['brand:en'], tags['name:en'], tags['name:ru'], tags['name:uz'], tags.operator]
    .filter(Boolean).join(' ').toLowerCase();
  return CHAINS.find((c) => c.re.test(hay))?.id || 'other';
}

export function parseOsmElement(el) {
  const tags = el.tags || {};
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) return null;
  const kind = tags.amenity === 'marketplace' ? 'marketplace' : (tags.shop || 'general');
  const chain = detectChain(tags);
  const name = tags.name || tags['name:ru'] || tags['name:uz'] || tags.brand || (chain !== 'other' ? CHAIN_NAMES[chain] : kindLabel(kind));
  const street = tags['addr:street'];
  const house = tags['addr:housenumber'];
  return {
    osm_ref: `${el.type}/${el.id}`,
    name: String(name).slice(0, 200),
    brand: tags.brand ? String(tags.brand).slice(0, 120) : null,
    chain,
    kind,
    lat: Number(lat),
    lon: Number(lon),
    address: street ? `${street}${house ? `, ${house}` : ''}`.slice(0, 300) : null,
    opening_hours: tags.opening_hours ? String(tags.opening_hours).slice(0, 200) : null,
    source: 'osm',
    active: true,
  };
}

export function buildOverpassQuery(bbox) {
  return `[out:json][timeout:90];
(
  nwr["shop"~"^(supermarket|convenience|greengrocer|grocery|butcher|dairy|deli|general)$"](${bbox});
  nwr["amenity"="marketplace"](${bbox});
);
out center tags;`;
}

let syncing = null;

export async function syncStores(db, { overpassUrl, storesBbox }, fetchImpl = fetch, log = console) {
  if (syncing) return syncing;
  syncing = (async () => {
    const started = Date.now();
    const res = await fetchImpl(overpassUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Foodly/1.0 (Telegram Mini App; grocery store finder)' },
      body: `data=${encodeURIComponent(buildOverpassQuery(storesBbox))}`,
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const json = await res.json();
    const rows = (json.elements || []).map(parseOsmElement).filter(Boolean);
    if (!rows.length) throw new Error('Overpass вернул 0 магазинов — оставляем прежние данные');
    const now = new Date().toISOString();
    await db.transaction(async (trx) => {
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200).map((r) => ({ ...r, updated_at: now }));
        await trx('stores').insert(chunk).onConflict('osm_ref').merge(['name', 'brand', 'chain', 'kind', 'lat', 'lon', 'address', 'opening_hours', 'active', 'updated_at']);
      }
      // Магазины, исчезнувшие из OSM, скрываем (не удаляем — к ним могут быть привязаны цены).
      await trx('stores').where({ source: 'osm' }).andWhere('updated_at', '<', now).update({ active: false });
    });
    await setMeta(db, 'stores_synced_at', now);
    await setMeta(db, 'stores_count', String(rows.length));
    log.info?.(`[stores] synced ${rows.length} stores in ${Date.now() - started} ms`);
    return rows.length;
  })().finally(() => { syncing = null; });
  return syncing;
}

export async function maybeSyncStores(db, cfg, log = console) {
  if (cfg.disableStoreSync) return;
  const last = await getMeta(db, 'stores_synced_at');
  const ageDays = last ? (Date.now() - Date.parse(last)) / 86400000 : Infinity;
  if (ageDays < cfg.storesSyncDays) return;
  syncStores(db, cfg, fetch, log).catch(async (e) => {
    log.warn?.(`[stores] sync failed: ${e.message}`);
    await setMeta(db, 'stores_sync_error', `${new Date().toISOString()} ${e.message}`).catch(() => {});
  });
}

export function distanceM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export async function nearbyStores(db, { lat, lon, radius = 3000, limit = 40, kinds = null }) {
  const dLat = radius / 111320;
  const dLon = radius / (111320 * Math.cos((lat * Math.PI) / 180));
  let q = db('stores').where({ active: true })
    .whereBetween('lat', [lat - dLat, lat + dLat])
    .whereBetween('lon', [lon - dLon, lon + dLon]);
  if (kinds) q = q.whereIn('kind', kinds);
  const rows = await q.limit(3000);
  return rows
    .map((s) => ({ ...s, distance: distanceM(lat, lon, s.lat, s.lon) }))
    .filter((s) => s.distance <= radius)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

export function publicStore(s) {
  return {
    id: s.id, name: s.name, chain: s.chain, chainName: CHAIN_NAMES[s.chain] || null,
    kind: s.kind, kindLabel: kindLabel(s.kind), lat: s.lat, lon: s.lon,
    address: s.address, openingHours: s.opening_hours, distance: s.distance ?? null,
    source: s.source,
  };
}
