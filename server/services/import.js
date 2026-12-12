// Ручной импорт цен из CSV (прайс магазина, выгрузка партнёра, собранные вручную данные).
// Колонки (первая строка — заголовок):
//   store_id | osm_ref, ingredient_key, product_name, price_uzs, pack_qty, pack_unit, in_stock, expiry_date, source
import { isKnownIngredient } from './prices.js';

export function parseCsv(text) {
  const rows = [];
  let row = []; let field = ''; let q = false;
  const src = String(text || '').replace(/^﻿/, '');
  const sep = (src.split('\n')[0].match(/;/g) || []).length > (src.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const SOURCES = new Set(['import', 'store', 'admin']);

export async function importCsv(db, text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, inserted: 0, errors: [{ line: 1, error: 'Пустой файл или нет строк с данными' }] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  if (col('ingredient_key') < 0 || col('price_uzs') < 0 || col('pack_qty') < 0 || col('pack_unit') < 0 || (col('store_id') < 0 && col('osm_ref') < 0)) {
    return { ok: false, inserted: 0, errors: [{ line: 1, error: 'Нужны колонки: store_id или osm_ref, ingredient_key, price_uzs, pack_qty, pack_unit' }] };
  }
  const errors = []; const toInsert = [];
  const now = new Date().toISOString();
  const storeCache = new Map();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]; const line = i + 1;
    const get = (n) => (col(n) >= 0 ? String(r[col(n)] ?? '').trim() : '');
    let storeId = Number(get('store_id')) || null;
    const osmRef = get('osm_ref');
    if (!storeId && osmRef) {
      if (!storeCache.has(osmRef)) storeCache.set(osmRef, (await db('stores').where({ osm_ref: osmRef }).first())?.id || null);
      storeId = storeCache.get(osmRef);
    } else if (storeId && !storeCache.has(`id:${storeId}`)) {
      storeCache.set(`id:${storeId}`, !!(await db('stores').where({ id: storeId }).first()));
      if (!storeCache.get(`id:${storeId}`)) storeId = null;
    } else if (storeId && !storeCache.get(`id:${storeId}`)) storeId = null;
    if (!storeId) { errors.push({ line, error: 'Магазин не найден' }); continue; }
    const key = get('ingredient_key');
    if (!isKnownIngredient(key)) { errors.push({ line, error: `Неизвестный продукт: ${key}` }); continue; }
    const price = Math.round(Number(get('price_uzs').replace(/\s/g, '')));
    const packQty = Number(get('pack_qty').replace(',', '.'));
    const packUnit = get('pack_unit');
    if (!(price >= 100 && price <= 50_000_000)) { errors.push({ line, error: 'Некорректная цена' }); continue; }
    if (!(packQty > 0 && packQty <= 100000) || !['g', 'ml', 'pcs'].includes(packUnit)) { errors.push({ line, error: 'Некорректная упаковка (pack_qty / pack_unit: g, ml, pcs)' }); continue; }
    const expiry = get('expiry_date');
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) { errors.push({ line, error: 'expiry_date должен быть в формате ГГГГ-ММ-ДД' }); continue; }
    const inStockRaw = get('in_stock').toLowerCase();
    const source = SOURCES.has(get('source')) ? get('source') : 'import';
    toInsert.push({
      store_id: storeId, ingredient_key: key, product_name: get('product_name').slice(0, 160) || null, price_uzs: price,
      pack_qty: packQty, pack_unit: packUnit, in_stock: !['0', 'false', 'нет', 'no'].includes(inStockRaw),
      expiry_date: expiry || null, source, reporter_hash: null, status: 'active', created_at: now,
    });
  }
  for (let i = 0; i < toInsert.length; i += 200) await db('price_reports').insert(toInsert.slice(i, i + 200));
  return { ok: errors.length === 0, inserted: toInsert.length, errors: errors.slice(0, 200) };
}
