import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { signInitData, validateInitData } from '../server/telegram.js';
import { parseOsmElement, detectChain, syncStores } from '../server/services/stores.js';
import { seedDemo } from '../server/services/demo.js';

const BOT = '123456:TEST_TOKEN_abcdefghijklmnopqrstuvwxyz';
const config = {
  botToken: BOT, initDataMaxAgeSec: 86400, allowAnonymousWrites: false, adminToken: 'admin-token-1234567890',
  hashSalt: 'salt', corsOrigins: ['https://foodly.example'], priceMaxAgeDays: 60, reportsPerUserPerDay: 3,
  demoPrices: true, serveWeb: false, isProd: false, overpassUrl: 'http://overpass.test', storesBbox: '41,69,42,70',
};
const silent = { info() {}, warn() {}, error() {} };
let db; let app;

const initData = (id = 42) => signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'q', user: JSON.stringify({ id, first_name: 'Тест' }) }, BOT);

before(async () => {
  // TEST_DATABASE_URL=postgresql://... — прогон тех же тестов на Postgres
  const url = process.env.TEST_DATABASE_URL || '';
  db = createDb({ url, sqliteFile: ':memory:' });
  if (url) for (const t of ['price_reports', 'stores', 'meta', 'reminders', 'bot_users']) await db.schema.dropTableIfExists(t);
  await migrate(db);
  await seedDemo(db, silent);
  app = createApp({ db, config, log: silent });
});
after(async () => { await db.destroy(); });

test('initData: valid, tampered, expired', () => {
  const good = initData();
  assert.equal(validateInitData(good, BOT).ok, true);
  assert.equal(validateInitData(good.replace('%D0%A2', '%D0%A3'), BOT).ok, false);
  assert.equal(validateInitData(good, 'other:token').ok, false);
  const old = signInitData({ auth_date: String(Math.floor(Date.now() / 1000) - 90000), user: JSON.stringify({ id: 1 }) }, BOT);
  assert.equal(validateInitData(old, BOT).error, 'expired');
});

test('health', async () => {
  const r = await request(app).get('/api/health').expect(200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.db, process.env.TEST_DATABASE_URL ? 'postgres' : 'sqlite');
});

test('nearby stores sorted by distance with price counts', async () => {
  const r = await request(app).get('/api/stores/nearby?lat=41.3111&lon=69.2797&radius=3000').expect(200);
  assert.ok(r.body.stores.length >= 3);
  const d = r.body.stores.map((s) => s.distance);
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
  assert.ok(r.body.stores[0].priceCount > 0);
});

test('nearby validates input', async () => {
  await request(app).get('/api/stores/nearby?lat=abc&lon=69').expect(400);
});

test('compare returns per-store totals, best single and split', async () => {
  const r = await request(app).post('/api/compare').send({
    lat: 41.3111, lon: 69.2797, radius: 3000,
    items: [{ key: 'salmon', need: { qty: 400, unit: 'g' } }, { key: 'asparagus', need: { qty: 200, unit: 'g' } }, { key: 'lemon', need: { qty: 1, unit: 'pcs' } }, { key: 'salt', need: null }],
  }).expect(200);
  assert.ok(r.body.results.length >= 1);
  const res = r.body.results[0];
  const salmon = res.lines.find((l) => l.key === 'salmon' && l.status === 'ok');
  if (salmon) assert.equal(salmon.packs, 1); // 400 г из упаковки 500 г
  const lemon = r.body.results.flatMap((x) => x.lines).find((l) => l.key === 'lemon' && l.status === 'ok');
  if (lemon) assert.equal(lemon.packs, 1); // 1 шт (110 г) из пачки 1 кг
  assert.ok(r.body.bestSplit.total > 0);
  assert.ok(r.body.noDataKeys.includes('salt'));
  assert.equal(r.body.results[0].demo, true);
});

test('compare rejects unknown-only and oversized payloads', async () => {
  await request(app).post('/api/compare').send({ lat: 41.3, lon: 69.2, items: [{ key: 'unicorn' }] }).expect(400);
  await request(app).post('/api/compare').send({ lat: 41.3, lon: 69.2, items: [] }).expect(400);
});

test('price report requires telegram auth', async () => {
  await request(app).post('/api/prices').send({}).expect(401);
  await request(app).post('/api/prices').set('x-telegram-init-data', 'hash=00').send({}).expect(401);
});

test('price report: valid, outlier rejected, daily limit', async () => {
  const store = await db('stores').first();
  const body = { storeId: store.id, key: 'tomato', price: 18500, packQty: 1000, packUnit: 'g', inStock: true };
  const ok = await request(app).post('/api/prices').set('x-telegram-init-data', initData(7)).send(body).expect(201);
  assert.ok(ok.body.id);
  await request(app).post('/api/prices').set('x-telegram-init-data', initData(7)).send({ ...body, price: 1850000 }).expect(422);
  await request(app).post('/api/prices').set('x-telegram-init-data', initData(7)).send(body).expect(201);
  await request(app).post('/api/prices').set('x-telegram-init-data', initData(7)).send(body).expect(201);
  const lim = await request(app).post('/api/prices').set('x-telegram-init-data', initData(7)).send(body).expect(429);
  assert.equal(lim.body.error, 'daily_limit');
  const mine = await request(app).get('/api/me/reports').set('x-telegram-init-data', initData(7)).expect(200);
  assert.equal(mine.body.count, 3);
});

test('price report validation', async () => {
  const store = await db('stores').first();
  const r = await request(app).post('/api/prices').set('x-telegram-init-data', initData(8))
    .send({ storeId: store.id, key: 'tomato', price: -5, packQty: 0, packUnit: 'kg' }).expect(400);
  assert.equal(r.body.error, 'validation');
  await request(app).post('/api/prices').set('x-telegram-init-data', initData(8))
    .send({ storeId: store.id, key: 'water', price: 1000, packQty: 1000, packUnit: 'ml' }).expect(400);
});

test('admin import CSV requires token and reports row errors', async () => {
  const store = await db('stores').first();
  await request(app).post('/api/admin/import').set('content-type', 'text/csv').send('x').expect(403);
  const csv = `store_id;ingredient_key;product_name;price_uzs;pack_qty;pack_unit;in_stock;expiry_date\n${store.id};milk;"Молоко 3,2%";12 900;1000;ml;1;2026-12-25\n${store.id};unicorn;x;1000;1;pcs;1;\n999;milk;x;1000;1;ml;1;\n`;
  const r = await request(app).post('/api/admin/import').set('authorization', `Bearer ${config.adminToken}`).set('content-type', 'text/csv').send(csv).expect(200);
  assert.equal(r.body.inserted, 1);
  assert.equal(r.body.errors.length, 2);
  const s = await request(app).get(`/api/stores/${store.id}`).expect(200);
  const milk = s.body.offers.find((o) => o.productName === 'Молоко 3,2%');
  assert.equal(milk.price, 12900);
  assert.equal(milk.expiry, '2026-12-25');
});

test('CORS allows configured origin only', async () => {
  const ok = await request(app).get('/api/health').set('origin', 'https://foodly.example');
  assert.equal(ok.headers['access-control-allow-origin'], 'https://foodly.example');
  const bad = await request(app).get('/api/health').set('origin', 'https://evil.example');
  assert.equal(bad.headers['access-control-allow-origin'], undefined);
});

test('unknown api route → 404 json', async () => {
  const r = await request(app).get('/api/nope').expect(404);
  assert.equal(r.body.error, 'not_found');
});

test('webhook rejects without secret', async () => {
  await request(app).post('/tg/webhook').send({}).expect(403);
});

test('OSM parsing and chain detection', () => {
  assert.equal(detectChain({ name: 'Korzinka' }), 'korzinka');
  assert.equal(detectChain({ name: 'Супермаркет Корзинка Smart' }), 'korzinka');
  assert.equal(detectChain({ brand: 'Havas' }), 'havas');
  assert.equal(detectChain({ name: 'Makro' }), 'makro');
  assert.equal(detectChain({ name: 'Olma' }), 'olma');
  assert.equal(detectChain({ name: 'Макромир' }), 'other');
  const s = parseOsmElement({ type: 'way', id: 5, center: { lat: 41.3, lon: 69.2 }, tags: { shop: 'convenience' } });
  assert.equal(s.name, 'Магазин у дома');
  assert.equal(s.osm_ref, 'way/5');
  assert.equal(parseOsmElement({ type: 'node', id: 1, tags: {} }), null);
  const bazaar = parseOsmElement({ type: 'node', id: 2, lat: 41, lon: 69, tags: { amenity: 'marketplace', name: 'Чорсу' } });
  assert.equal(bazaar.kind, 'marketplace');
});

test('store sync upserts and deactivates missing stores', async () => {
  const fake = (elements) => async () => ({ ok: true, json: async () => ({ elements }) });
  const els = [
    { type: 'node', id: 100, lat: 41.32, lon: 69.25, tags: { shop: 'supermarket', name: 'Korzinka' } },
    { type: 'node', id: 101, lat: 41.33, lon: 69.26, tags: { shop: 'supermarket', name: 'Havas' } },
  ];
  assert.equal(await syncStores(db, config, fake(els), silent), 2);
  assert.equal(await syncStores(db, config, fake([{ ...els[0], tags: { shop: 'supermarket', name: 'Korzinka Smart' } }]), silent), 1);
  const a = await db('stores').where({ osm_ref: 'node/100' }).first();
  const b = await db('stores').where({ osm_ref: 'node/101' }).first();
  assert.equal(a.name, 'Korzinka Smart');
  assert.equal(Boolean(b.active), false);
  assert.ok(await db('stores').where({ source: 'demo', active: true }).first(), 'demo stores untouched');
});
