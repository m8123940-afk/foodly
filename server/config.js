// Конфигурация из переменных окружения. Все секреты — только через env, не в коде.
const env = process.env;

const bool = (v) => v === '1' || v === 'true';

export const config = {
  port: Number(env.PORT || 3000),
  nodeEnv: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',

  // Telegram
  botToken: env.BOT_TOKEN || '',
  webappUrl: env.WEBAPP_URL || '', // адрес интерфейса (Render Static Site)
  publicApiUrl: env.PUBLIC_API_URL || '', // адрес этого API (для вебхука бота)
  webhookSecret: env.WEBHOOK_SECRET || '',
  initDataMaxAgeSec: Number(env.INITDATA_MAX_AGE_SEC || 24 * 3600),

  // Только для локальной разработки: разрешить запись без Telegram.
  allowAnonymousWrites: bool(env.DEV_ALLOW_ANON) && env.NODE_ENV !== 'production',

  // База данных: Postgres (Neon) в продакшене, SQLite-файл локально.
  databaseUrl: env.DATABASE_URL || '',
  sqliteFile: env.SQLITE_FILE || './data/foodly.sqlite',

  // Администрирование (импорт цен, синхронизация магазинов)
  adminToken: env.ADMIN_TOKEN || '',
  hashSalt: env.HASH_SALT || 'foodly-dev-salt',

  // CORS: адрес интерфейса. Несколько — через запятую.
  corsOrigins: (env.CORS_ORIGINS || env.WEBAPP_URL || '').split(',').map((s) => s.trim()).filter(Boolean),

  // Магазины: OpenStreetMap / Overpass
  overpassUrl: env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
  // Ташкент и ближайшие пригороды: south,west,north,east
  storesBbox: env.STORES_BBOX || '41.16,69.08,41.45,69.48',
  storesSyncDays: Number(env.STORES_SYNC_DAYS || 7),
  disableStoreSync: bool(env.DISABLE_STORE_SYNC),

  // Цены
  priceMaxAgeDays: Number(env.PRICE_MAX_AGE_DAYS || 60),
  reportsPerUserPerDay: Number(env.REPORTS_PER_USER_PER_DAY || 40),

  // Демо-цены для проверки интерфейса. В интерфейсе помечаются «ДЕМО». По умолчанию выключены.
  demoPrices: bool(env.DEMO_PRICES),

  // ИИ-повар: вопросов на пользователя в сутки (ключи ИИ — см. docs/AI_KEYS.md)
  chefPerUserPerDay: Number(env.CHEF_PER_USER_PER_DAY || 60),

  serveWeb: env.SERVE_WEB !== '0',
};
