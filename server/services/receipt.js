// Чеки из QR-кода (налоговая Узбекистана, ofd.soliq.uz). Пользователь сканирует СВОЙ чек —
// мы открываем публичную страницу проверки чека и достаём позиции и цены.
// Структуру страницы налоговая может поменять, поэтому разбор «терпимый», а сохранение цен —
// только после подтверждения пользователем (выбор магазина и сопоставление с продуктом).
import { searchIngredients, extractIngredients } from '../../web/shared/search.js';

const HOSTS = new Set(['ofd.soliq.uz', 'my.soliq.uz', 'soliq.uz']);

export function parseReceiptUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s"'<>]+/);
  if (!m) return null;
  try {
    const u = new URL(m[0]);
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) return null;
    if (!/^\/(check|epi)/.test(u.pathname)) return null;
    return u.toString();
  } catch { return null; }
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const textOf = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const num = (s) => { const v = Number(String(s).replace(/\s/g, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '')); return Number.isFinite(v) ? v : null; };

/** Размер упаковки из названия: «Молоко 3,2% 1л», «Сахар 900 гр», «Яйца С1 10 шт». */
export function packFromName(name) {
  const m = String(name).toLowerCase().replace(/,/g, '.').match(/(\d+(?:\.\d+)?)\s*(кг|kg|гр|г|gr|g|lt|л|l|мл|ml|шт|sht|dona|pcs)(?![\p{L}])/u);
  if (!m) return null;
  const q = Number(m[1]); const u = m[2];
  if (['кг', 'kg'].includes(u)) return { qty: q * 1000, unit: 'g' };
  if (['г', 'гр', 'g', 'gr'].includes(u)) return { qty: q, unit: 'g' };
  if (['л', 'l', 'lt'].includes(u)) return { qty: q * 1000, unit: 'ml' };
  if (['мл', 'ml'].includes(u)) return { qty: q, unit: 'ml' };
  return { qty: q, unit: 'pcs' };
}

export function matchIngredient(name) {
  const clean = String(name).replace(/\d+(?:[.,]\d+)?\s*(кг|kg|гр|г|gr|g|л|l|мл|ml|шт|%)(?![\p{L}])/giu, ' ').replace(/[^\p{L}\s']/gu, ' ');
  return extractIngredients(clean)[0] || searchIngredients(clean.split(/\s+/).filter((w) => w.length > 2).slice(0, 2).join(' '), 1)[0] || null;
}

/** Разбор HTML страницы чека. Возвращает позиции { name, qty, price (за единицу, сум), total }. */
export function parseReceiptHtml(html) {
  const items = [];
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const row of rows) {
    const cells = (row.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || []).map(textOf);
    if (cells.length < 3) continue;
    const nameIdx = cells.findIndex((c) => /\p{L}{3,}/u.test(c) && !/^(итого|всего|jami|ндс|qqs|наименование|nomi|товар)/i.test(c));
    if (nameIdx < 0) continue;
    const nums = cells.slice(nameIdx + 1).map(num).filter((v) => v != null && v >= 0);
    if (nums.length < 2) continue;
    // типичный порядок: кол-во, цена, сумма (иногда ещё НДС)
    let [qty, price, total] = nums;
    if (total == null) { total = price; price = qty ? total / qty : total; }
    if (qty > 0 && total > 0 && Math.abs(qty * price - total) > Math.max(5, total * 0.02) && nums[2] != null) {
      // попробуем «цена, кол-во, сумма»
      if (Math.abs(nums[0] * nums[1] - nums[2]) <= Math.max(5, nums[2] * 0.02)) { price = Math.max(nums[0], nums[1]); qty = Math.min(nums[0], nums[1]); total = nums[2]; }
    }
    if (!(price >= 100 && price < 50_000_000)) continue;
    const name = cells[nameIdx].slice(0, 160);
    items.push({ name, qty: qty || 1, price: Math.round(price), total: Math.round(total || price), pack: packFromName(name), key: matchIngredient(name) });
  }
  const plain = textOf(html);
  const store = (plain.match(/(?:ООО|OOO|MCHJ|ЧП|XK|ИП|YaTT)\s*[«"]?[^»",]{2,60}[»"]?/) || [])[0] || null;
  const date = (plain.match(/\d{2}[./]\d{2}[./]\d{4}\s*\d{2}:\d{2}(?::\d{2})?/) || [])[0] || null;
  const tin = (plain.match(/(?:ИНН|STIR|INN)\D{0,5}(\d{9})/) || [])[1] || null;
  return { items: items.slice(0, 80), store, date, tin };
}

export async function fetchReceipt(url, { fetchImpl = fetch } = {}) {
  if (!url) throw new Error('not a receipt url');
  const res = await fetchImpl(url, { headers: { 'user-agent': 'FoodlyBot/1.0 (+receipt check by owner)', accept: 'text/html' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
  if (!res.ok) throw new Error(`soliq ${res.status}`);
  const html = await res.text();
  return { url, ...parseReceiptHtml(html.slice(0, 2_000_000)) };
}
