// HTTP-приложение Foodly API. Экспортируется фабрикой, чтобы тесты могли поднимать его с тестовой БД.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { validateInitData, hashUserId } from './telegram.js';
import { createAi } from './services/ai.js';
import { askChef, analyzeDayAi } from './services/chef.js';
import { createBot } from './bot.js';
import { saveReminders } from './services/reminders.js';
import { parseReceiptUrl, fetchReceipt } from './services/receipt.js';
import { nearbyStores, publicStore, syncStores, CHAIN_NAMES } from './services/stores.js';
import { compareStores, latestOffers, publicOffer, isKnownIngredient } from './services/prices.js';
import { importCsv } from './services/import.js';
import { getMeta } from './db.js';
import { unitPrice } from '../web/shared/pricing.js';
import { ING } from '../web/shared/ingredients.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '../web');

class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const latLon = {
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().int().min(200).max(15000).default(3000),
};

const needSchema = z.object({ qty: z.number().positive().max(1e6), unit: z.enum(['g', 'ml', 'pcs']) }).nullable();

const compareSchema = z.object({
  ...latLon,
  items: z.array(z.object({ key: z.string().max(40), need: needSchema.optional().default(null) })).min(1).max(60),
});

const reportSchema = z.object({
  storeId: z.number().int().positive(),
  key: z.string().max(40),
  productName: z.string().trim().max(160).optional().default(''),
  price: z.number().int().min(100).max(50_000_000),
  packQty: z.number().positive().max(100_000),
  packUnit: z.enum(['g', 'ml', 'pcs']),
  inStock: z.boolean().default(true),
  expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  via: z.enum(['tag', 'receipt']).optional().default('tag'),
});

const addStoreSchema = z.object({
  name: z.string().trim().min(2).max(200),
  lat: latLon.lat, lon: latLon.lon,
  kind: z.enum(['supermarket', 'convenience', 'greengrocer', 'grocery', 'marketplace', 'butcher']).default('convenience'),
  address: z.string().trim().max(300).optional(),
});

const chefSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).min(1).max(20),
  context: z.object({
    recipe: z.string().max(60).nullable().optional(),
    pantry: z.array(z.string().max(40)).max(150).optional().default([]),
    settings: z.object({ noMeat: z.boolean().optional(), noFish: z.boolean().optional(), noPork: z.boolean().optional(), noAlcohol: z.boolean().optional(), exclude: z.array(z.string().max(40)).max(60).optional() }).optional().default({}),
    today: z.array(z.object({ slot: z.string().max(30), title: z.string().max(120), kcal: z.number().max(10000), status: z.string().max(10) })).max(20).optional().default([]),
    kcalTarget: z.number().min(800).max(6000).optional(),
  }).optional().default({}),
});
const nut = z.object({ kcal: z.number(), p: z.number(), f: z.number(), c: z.number(), fib: z.number(), sug: z.number(), salt: z.number(), g: z.number().optional() });
const daySchema = z.object({
  items: z.array(z.object({ slot: z.string().max(30), title: z.string().max(120), portion: z.number().min(0.1).max(10), status: z.string().max(10), n: nut, hs: z.string().max(1).nullable().optional() })).min(1).max(30),
  target: z.number().min(800).max(6000).optional(),
  settings: z.object({ noMeat: z.boolean().optional() }).passthrough().optional(),
});
const remindSchema = z.object({
  enabled: z.boolean(),
  tz: z.string().max(60).default('Asia/Tashkent'),
  slots: z.array(z.object({ id: z.string().max(20), label: z.string().max(30), time: z.string().regex(/^\d{2}:\d{2}$/) })).max(8),
  meals: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.record(z.string().max(20), z.array(z.string().max(120)).max(5))).optional(),
});

export function createApp({ db, config, log = console, fetchImpl = fetch, ai = createAi({ log }), bot = null }) {
  bot = bot || createBot({ db, config, ai, log, fetchImpl });
  const app = express();
  app.locals.bot = bot;
  app.locals.ai = ai;
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render стоит за прокси — нужен реальный IP для лимитов

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'", 'https://telegram.org'],
        'img-src': ["'self'", 'data:', 'blob:', 'https://www.themealdb.com', 'https://upload.wikimedia.org', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
        'connect-src': ["'self'", 'https://tiles.openfreemap.org', 'https://ru.wikipedia.org', 'https://en.wikipedia.org', ...config.corsOrigins],
        'worker-src': ["'self'", 'blob:'],
        'frame-ancestors': ["'self'", 'https://web.telegram.org', 'https://*.telegram.org'],
      },
    },
    crossOriginEmbedderPolicy: false,
    frameguard: false, // Mini App открывается во фрейме web.telegram.org — защищаемся через frame-ancestors
  }));

  const corsMw = cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // запросы не из браузера
      if (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
      return cb(null, config.corsOrigins.includes(origin));
    },
    allowedHeaders: ['content-type', 'x-telegram-init-data', 'authorization'],
    maxAge: 86400,
  });
  app.use('/api', corsMw);
  app.use(express.json({ limit: '200kb' }));
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }));

  // --- Авторизация ---
  const tgAuth = (required) => (req, _res, next) => {
    const raw = req.get('x-telegram-init-data');
    if (raw) {
      const v = validateInitData(raw, config.botToken, config.initDataMaxAgeSec);
      if (v.ok) { req.tgUser = v.user; req.userHash = hashUserId(v.user.id, config.hashSalt); return next(); }
      if (required) return next(new HttpError(401, 'auth_invalid', 'Сессия Telegram недействительна. Перезапустите приложение.'));
    }
    if (required && config.allowAnonymousWrites) { req.userHash = 'dev-anonymous'; return next(); }
    if (required) return next(new HttpError(401, 'auth_required', 'Добавлять цены можно только из Telegram.'));
    next();
  };
  const adminAuth = (req, _res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!config.adminToken || token.length < 16 || token !== config.adminToken) return next(new HttpError(403, 'forbidden'));
    next();
  };

  // --- Служебное ---
  app.get('/api/health', wrap(async (_req, res) => {
    await db.raw('select 1');
    res.json({
      ok: true,
      db: db.client.config.client === 'pg' ? 'postgres' : 'sqlite',
      storesSyncedAt: await getMeta(db, 'stores_synced_at'),
      storesCount: Number(await getMeta(db, 'stores_count')) || (await db('stores').where({ active: true }).count({ n: '*' }).first()).n,
      demoPrices: config.demoPrices,
      priceMaxAgeDays: config.priceMaxAgeDays,
    });
  }));

  // --- Магазины ---
  app.get('/api/stores/nearby', wrap(async (req, res) => {
    const q = z.object(latLon).parse(req.query);
    const stores = await nearbyStores(db, { ...q, limit: 60 });
    const counts = stores.length
      ? await db('price_reports').whereIn('store_id', stores.map((s) => s.id)).andWhere({ status: 'active' })
        .andWhere('created_at', '>=', new Date(Date.now() - config.priceMaxAgeDays * 86400000).toISOString())
        .groupBy('store_id').select('store_id').count({ n: '*' })
      : [];
    const byId = Object.fromEntries(counts.map((c) => [c.store_id, Number(c.n)]));
    res.json({ stores: stores.map((s) => ({ ...publicStore(s), priceCount: byId[s.id] || 0 })) });
  }));

  app.get('/api/stores/:id', wrap(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const store = await db('stores').where({ id, active: true }).first();
    if (!store) throw new HttpError(404, 'not_found', 'Магазин не найден');
    const offers = await latestOffers(db, [id], Object.keys(ING), config.priceMaxAgeDays);
    res.json({ store: publicStore(store), offers: offers.map(publicOffer) });
  }));

  // --- Сравнение цен ---
  app.post('/api/compare', wrap(async (req, res) => {
    const body = compareSchema.parse(req.body);
    const items = body.items.filter((i) => isKnownIngredient(i.key));
    if (!items.length) throw new HttpError(400, 'no_items', 'В списке нет продуктов для сравнения');
    const result = await compareStores(db, { ...body, items, maxAgeDays: config.priceMaxAgeDays });
    res.json(result);
  }));

  // --- Отчёт о цене от пользователя ---
  app.post('/api/prices', tgAuth(true), wrap(async (req, res) => {
    const b = reportSchema.parse(req.body);
    if (!isKnownIngredient(b.key)) throw new HttpError(400, 'bad_ingredient', 'Неизвестный продукт');
    const store = await db('stores').where({ id: b.storeId, active: true }).first();
    if (!store) throw new HttpError(404, 'store_not_found', 'Магазин не найден');

    const dayAgo = new Date(Date.now() - 86400000).toISOString();
    const { n } = await db('price_reports').where({ reporter_hash: req.userHash }).andWhere('created_at', '>=', dayAgo).count({ n: '*' }).first();
    if (Number(n) >= config.reportsPerUserPerDay) throw new HttpError(429, 'daily_limit', 'Достигнут дневной лимит отчётов. Спасибо за помощь!');

    // Защита от опечаток: цена за кг/л/шт не должна отличаться от медианы в 8+ раз.
    const recent = await db('price_reports').where({ ingredient_key: b.key, pack_unit: b.packUnit, status: 'active' })
      .orderBy('created_at', 'desc').limit(30).select('price_uzs', 'pack_qty', 'pack_unit');
    if (recent.length >= 3) {
      const ups = recent.map((r) => unitPrice(r).value).sort((x, y) => x - y);
      const median = ups[Math.floor(ups.length / 2)];
      const mine = unitPrice({ price_uzs: b.price, pack_qty: b.packQty, pack_unit: b.packUnit }).value;
      if (median > 0 && (mine > median * 8 || mine < median / 8)) {
        throw new HttpError(422, 'price_outlier', 'Цена сильно отличается от других отчётов. Проверьте сумму и вес упаковки.');
      }
    }
    if (b.expiry) {
      const d = Date.parse(b.expiry);
      if (Number.isNaN(d) || d < Date.now() - 86400000 * 365 || d > Date.now() + 86400000 * 365 * 3) {
        throw new HttpError(400, 'bad_expiry', 'Проверьте срок годности');
      }
    }
    const [row] = await db('price_reports').insert({
      store_id: b.storeId, ingredient_key: b.key, product_name: b.productName || null, price_uzs: b.price,
      pack_qty: b.packQty, pack_unit: b.packUnit, in_stock: b.inStock, expiry_date: b.expiry,
      source: b.via === 'receipt' ? 'receipt' : 'user', reporter_hash: req.userHash, status: 'active', created_at: new Date().toISOString(),
    }).returning('id');
    res.status(201).json({ ok: true, id: typeof row === 'object' ? row.id : row });
  }));

  app.get('/api/me/reports', tgAuth(true), wrap(async (req, res) => {
    const rows = await db('price_reports').where({ reporter_hash: req.userHash }).orderBy('created_at', 'desc').limit(50);
    const storeIds = [...new Set(rows.map((r) => r.store_id))];
    const stores = storeIds.length ? await db('stores').whereIn('id', storeIds) : [];
    const sById = Object.fromEntries(stores.map((s) => [s.id, s.name]));
    res.json({ count: rows.length, reports: rows.map((r) => ({ ...publicOffer(r), storeName: sById[r.store_id] || '' })) });
  }));

  // --- ИИ-повар ---
  // Лимит на пользователя в сутки (в памяти процесса) + общий лимит запросов выше.
  const chefUse = new Map();
  const chefLimit = (req, _res, next) => {
    const who = req.userHash || req.ip;
    const key = `${who}:${new Date().toISOString().slice(0, 10)}`;
    const n = (chefUse.get(key) || 0) + 1;
    if (chefUse.size > 20000) chefUse.clear();
    chefUse.set(key, n);
    if (n > config.chefPerUserPerDay) return next(new HttpError(429, 'chef_limit', 'На сегодня лимит вопросов ИИ-повару исчерпан. Рецепты и подсказки без ИИ работают как обычно.'));
    next();
  };
  app.post('/api/chef', tgAuth(config.isProd && !config.allowAnonymousWrites), chefLimit, wrap(async (req, res) => {
    const b = chefSchema.parse(req.body);
    res.json(await askChef(ai, b));
  }));
  app.post('/api/chef/analyze-day', tgAuth(config.isProd && !config.allowAnonymousWrites), chefLimit, wrap(async (req, res) => {
    const b = daySchema.parse(req.body);
    try { res.json(await analyzeDayAi(ai, b)); } catch (e) {
      throw new HttpError(503, e.code || 'ai_unavailable', e.code === 'ai_not_configured' ? 'ИИ на сервере не настроен.' : 'ИИ-сервисы сейчас перегружены, попробуйте через минуту.');
    }
  }));
  app.get('/api/chef/status', (_req, res) => res.json({ configured: ai.configured(), ready: ai.status().filter((s) => s.ready).length, total: ai.status().length }));

  // --- Напоминания рациона ---
  app.post('/api/plan/reminders', tgAuth(true), wrap(async (req, res) => {
    const b = remindSchema.parse(req.body);
    if (!req.tgUser?.id) throw new HttpError(401, 'auth_required', 'Напоминания работают, когда приложение открыто из Telegram.');
    try { new Intl.DateTimeFormat('en', { timeZone: b.tz }); } catch { b.tz = 'Asia/Tashkent'; }
    res.json(await saveReminders(db, { userHash: req.userHash, chatId: req.tgUser.id, ...b }));
  }));

  // --- Чек из QR-кода ---
  app.post('/api/receipt/parse', tgAuth(false), wrap(async (req, res) => {
    const { url } = z.object({ url: z.string().max(1000) }).parse(req.body);
    const clean = parseReceiptUrl(url);
    if (!clean) throw new HttpError(400, 'not_receipt', 'Это не ссылка на чек налоговой (ofd.soliq.uz).');
    try { res.json(await fetchReceipt(clean, { fetchImpl })); } catch (e) {
      log.warn?.(`[receipt] ${e.message}`);
      throw new HttpError(502, 'receipt_unavailable', 'Сайт налоговой не ответил или чек не найден. Попробуйте позже.');
    }
  }));

  // --- Администрирование ---
  app.get('/api/admin/ai-status', adminAuth, (_req, res) => res.json({ slots: ai.status() }));
  app.post('/api/admin/import', adminAuth, express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }), wrap(async (req, res) => {
    const csv = typeof req.body === 'string' ? req.body : String(req.body?.csv || '');
    res.json(await importCsv(db, csv));
  }));
  app.post('/api/admin/sync-stores', adminAuth, wrap(async (_req, res) => {
    const n = await syncStores(db, config, fetchImpl, log);
    res.json({ ok: true, stores: n });
  }));
  app.post('/api/admin/prices/:id/hide', adminAuth, wrap(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const n = await db('price_reports').where({ id }).update({ status: 'hidden' });
    res.json({ ok: n > 0 });
  }));
  app.post('/api/admin/stores', adminAuth, wrap(async (req, res) => {
    const b = addStoreSchema.parse(req.body);
    const [row] = await db('stores').insert({
      ...b, chain: 'other', source: 'admin', active: true, updated_at: new Date().toISOString(),
    }).returning('id');
    res.status(201).json({ ok: true, id: typeof row === 'object' ? row.id : row });
  }));
  app.get('/api/meta/chains', (_req, res) => res.json(CHAIN_NAMES));

  // --- Telegram webhook ---
  app.post('/tg/webhook', wrap(async (req, res) => {
    if (!config.webhookSecret || req.get('x-telegram-bot-api-secret-token') !== config.webhookSecret) throw new HttpError(403, 'forbidden');
    res.json({ ok: true }); // отвечаем сразу, чтобы Telegram не повторял запрос
    bot.handle(req.body).catch((e) => log.warn?.(`[bot] ${e.message}`));
  }));

  // --- Статика интерфейса (локальная разработка / режим одного сервиса) ---
  if (config.serveWeb) {
    app.use(express.static(WEB_DIR, {
      setHeaders(res, file) {
        if (/\.(woff2|png|svg)$/.test(file) || file.includes(`${path.sep}vendor${path.sep}`)) res.setHeader('cache-control', 'public, max-age=2592000, immutable');
        else res.setHeader('cache-control', 'no-cache');
      },
    }));
  }

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found', 'Не найдено')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'validation', message: 'Проверьте введённые данные', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json', message: 'Некорректный запрос' });
    const status = err.status || 500;
    if (status >= 500) log.error?.(`[error] ${req.method} ${req.path}: ${err.stack || err.message}`);
    res.status(status).json({ error: err.code || 'server_error', message: status >= 500 ? 'Ошибка сервера. Попробуйте позже.' : err.message });
  });

  return app;
}
