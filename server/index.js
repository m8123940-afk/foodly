// Точка входа: БД → миграции → магазины → HTTP.
import { config } from './config.js';
import { createDb, migrate } from './db.js';
import { createApp } from './app.js';
import { maybeSyncStores } from './services/stores.js';
import { seedDemo } from './services/demo.js';
import { tickReminders } from './services/reminders.js';

const log = { info: console.log, warn: console.warn, error: console.error };

async function main() {
  if (config.isProd) {
    const missing = ['BOT_TOKEN', 'DATABASE_URL', 'ADMIN_TOKEN', 'HASH_SALT', 'WEBAPP_URL'].filter((k) => !process.env[k]);
    if (missing.length) log.warn(`[config] не заданы переменные: ${missing.join(', ')}`);
    if (!config.databaseUrl) log.warn('[config] DATABASE_URL не задан — данные будут в SQLite и пропадут при перезапуске Render Free.');
  }
  const db = createDb();
  await migrate(db);
  if (config.demoPrices) await seedDemo(db, log);

  const app = createApp({ db, config, log });
  const server = app.listen(config.port, () => log.info(`[foodly] API на порту ${config.port}`));

  maybeSyncStores(db, config, log);
  setInterval(() => maybeSyncStores(db, config, log), 6 * 3600 * 1000).unref();
  // Не даём бесплатному Render усыпить сервис: раз в 10 минут обращаемся к своему публичному адресу.
  const selfUrl = process.env.PUBLIC_API_URL;
  if (selfUrl && process.env.KEEP_ALIVE !== '0') {
    setInterval(() => fetch(`${selfUrl.replace(/\/$/, '')}/api/health`).catch(() => {}), 10 * 60 * 1000).unref();
  }
  const { bot, ai } = app.locals;
  bot.setup();
  log.info(`[ai] слотов ИИ: ${ai.status().length}${ai.configured() ? '' : ' — ключи не заданы, повар отвечает без ИИ (см. docs/AI_KEYS.md)'}`);
  if (config.botToken) {
    setInterval(() => tickReminders(db, (chat, text) => bot.send(chat, text), new Date(), log).catch((e) => log.warn(`[remind] ${e.message}`)), 60 * 1000).unref();
  }

  const shutdown = () => { server.close(() => db.destroy().finally(() => process.exit(0))); setTimeout(() => process.exit(0), 8000).unref(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => { log.error(e); process.exit(1); });
