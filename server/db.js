// Слой базы данных. knex позволяет одинаково работать с Postgres (Neon) и SQLite.
import fs from 'node:fs';
import path from 'node:path';
import knexFactory from 'knex';
import { config } from './config.js';

export function createDb({ url = config.databaseUrl, sqliteFile = config.sqliteFile } = {}) {
  if (url) {
    return knexFactory({
      client: 'pg',
      connection: {
        connectionString: url,
        ssl: /sslmode=disable/.test(url) ? false : { rejectUnauthorized: false },
      },
      pool: { min: 0, max: 5, idleTimeoutMillis: 30000 },
    });
  }
  if (sqliteFile !== ':memory:') fs.mkdirSync(path.dirname(sqliteFile), { recursive: true });
  return knexFactory({
    client: 'better-sqlite3',
    connection: { filename: sqliteFile },
    useNullAsDefault: true,
    pool: { afterCreate: (conn, done) => { conn.pragma('journal_mode = WAL'); conn.pragma('foreign_keys = ON'); done(); } },
  });
}

export async function migrate(db) {
  if (!(await db.schema.hasTable('stores'))) {
    await db.schema.createTable('stores', (t) => {
      t.increments('id').primary();
      t.string('osm_ref', 40).unique(); // 'node/123' | 'way/456' | null для добавленных вручную
      t.string('name', 200).notNullable();
      t.string('brand', 120);
      t.string('chain', 40).notNullable().defaultTo('other');
      t.string('kind', 40).notNullable(); // supermarket | convenience | greengrocer | marketplace | ...
      t.double('lat').notNullable();
      t.double('lon').notNullable();
      t.string('address', 300);
      t.string('opening_hours', 200);
      t.string('source', 20).notNullable().defaultTo('osm'); // osm | admin
      t.boolean('active').notNullable().defaultTo(true);
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      t.index(['lat', 'lon']);
    });
  }
  if (!(await db.schema.hasTable('price_reports'))) {
    await db.schema.createTable('price_reports', (t) => {
      t.increments('id').primary();
      t.integer('store_id').notNullable().references('id').inTable('stores').onDelete('CASCADE');
      t.string('ingredient_key', 40).notNullable();
      t.string('product_name', 160);
      t.integer('price_uzs').notNullable();
      t.double('pack_qty').notNullable();
      t.string('pack_unit', 8).notNullable(); // g | ml | pcs
      t.boolean('in_stock').notNullable().defaultTo(true);
      t.string('expiry_date', 10); // YYYY-MM-DD, только если указано на упаковке/магазином
      t.string('source', 16).notNullable(); // user | store | import | admin | demo
      t.string('reporter_hash', 64);
      t.string('status', 12).notNullable().defaultTo('active'); // active | hidden
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['store_id', 'ingredient_key']);
      t.index(['ingredient_key', 'created_at']);
      t.index(['reporter_hash', 'created_at']);
    });
  }
  // Напоминания о еде: хранится Telegram id (нужен, чтобы бот мог написать) — только если пользователь включил напоминания.
  if (!(await db.schema.hasTable('reminders'))) {
    await db.schema.createTable('reminders', (t) => {
      t.string('user_hash', 64).primary();
      t.bigInteger('chat_id').notNullable();
      t.string('tz', 60).notNullable().defaultTo('Asia/Tashkent');
      t.text('slots').notNullable(); // JSON [{id,label,time}]
      t.text('meals'); // JSON { 'YYYY-MM-DD': { slotId: [названия] } }
      t.text('sent'); // JSON { 'YYYY-MM-DD:slotId': true }
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
    });
  }
  // Состояние бота для работы без мини-приложения: список покупок, продукты, история диалога.
  if (!(await db.schema.hasTable('bot_users'))) {
    await db.schema.createTable('bot_users', (t) => {
      t.bigInteger('chat_id').primary();
      t.text('shopping'); // JSON [{ k|null, name, done }]
      t.text('pantry'); // JSON [keys]
      t.text('dialog'); // JSON последние сообщения для ИИ
      t.text('cook'); // JSON { rid, step, o }
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
    });
  }
  if (!(await db.schema.hasTable('meta'))) {
    await db.schema.createTable('meta', (t) => {
      t.string('key', 60).primary();
      t.text('value');
    });
  }
}

export async function getMeta(db, key) {
  const row = await db('meta').where({ key }).first();
  return row ? row.value : null;
}

export async function setMeta(db, key, value) {
  const exists = await db('meta').where({ key }).first();
  if (exists) await db('meta').where({ key }).update({ value });
  else await db('meta').insert({ key, value });
}
