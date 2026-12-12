// Данные пользователя: продукты дома, список покупок, избранное, история, настройки.
// Хранятся локально (мгновенно) и в Telegram CloudStorage (синхронизация между устройствами).
// На сервер эти данные не отправляются.
import { cloud } from './tg.js';
import { DEFAULT_STAPLES } from '../shared/ingredients.js';
import { sumNeeds } from '../shared/units.js';

const LS_PREFIX = 'foodly:';
const CHUNK = 3800; // лимит значения CloudStorage — 4096 символов

const DEFAULTS = {
  pantry: [],
  shopping: [], // [{ k, parts: [{q,u,rid}], checked, manual }]
  favorites: [],
  history: [], // [{ id, at }]
  settings: {
    noMeat: false, noFish: false, noPork: false, noAlcohol: false, exclude: [], staples: DEFAULT_STAPLES,
    servings: null, radius: 3000, boughtToPantry: true, wikiPhotos: true,
  },
  location: null, // { lat, lon, at, manual }
  plan: {
    slots: [
      { id: 'breakfast', label: 'Завтрак', time: '08:00', on: true },
      { id: 'lunch', label: 'Обед', time: '13:00', on: true },
      { id: 'snack', label: 'Перекус', time: '16:30', on: false },
      { id: 'dinner', label: 'Ужин', time: '19:00', on: true },
    ],
    days: {}, // 'YYYY-MM-DD' → { slotId: [{ rid, o, portion, status: 'plan'|'eaten'|'skipped' }] }
    kcal: 2000,
    remind: false,
  },
  chat: [], // [{ role: 'user'|'chef', text, at, via }]
};
const KEYS = Object.keys(DEFAULTS);

const state = structuredClone(DEFAULTS);
const listeners = new Set();
const meta = {}; // key -> updatedAt

function readLocal() {
  for (const k of KEYS) {
    try {
      const raw = localStorage.getItem(LS_PREFIX + k);
      if (!raw) continue;
      const { v, t } = JSON.parse(raw);
      state[k] = k === 'settings' ? { ...DEFAULTS.settings, ...v } : k === 'plan' ? { ...DEFAULTS.plan, ...v } : v;
      meta[k] = t || 0;
    } catch { /* повреждённые данные — используем значения по умолчанию */ }
  }
}

async function readCloud() {
  if (!cloud.available()) return;
  const index = await cloud.get(KEYS.map((k) => `${k}_n`));
  const needed = [];
  for (const k of KEYS) { const n = Number(index[`${k}_n`] || 0); for (let i = 0; i < n; i++) needed.push(`${k}_${i}`); }
  if (!needed.length) { KEYS.forEach((k) => meta[k] && scheduleCloud(k)); return; } // первый запуск в Telegram — выгружаем локальное
  const vals = {};
  for (let i = 0; i < needed.length; i += 20) Object.assign(vals, await cloud.get(needed.slice(i, i + 20)));
  let changed = false;
  for (const k of KEYS) {
    const n = Number(index[`${k}_n`] || 0);
    if (!n) continue;
    try {
      const { v, t } = JSON.parse(Array.from({ length: n }, (_, i) => vals[`${k}_${i}`] || '').join(''));
      if ((t || 0) > (meta[k] || 0)) {
        state[k] = k === 'settings' ? { ...DEFAULTS.settings, ...v } : v;
        meta[k] = t;
        localStorage.setItem(LS_PREFIX + k, JSON.stringify({ v, t }));
        changed = true;
      } else if ((meta[k] || 0) > (t || 0)) scheduleCloud(k);
    } catch { /* пропускаем */ }
  }
  if (changed) emit('*');
}

const timers = {};
function scheduleCloud(k) {
  if (!cloud.available()) return;
  clearTimeout(timers[k]);
  timers[k] = setTimeout(async () => {
    const s = JSON.stringify({ v: state[k], t: meta[k] });
    const parts = [];
    for (let i = 0; i < s.length; i += CHUNK) parts.push(s.slice(i, i + CHUNK));
    for (let i = 0; i < parts.length; i++) await cloud.set(`${k}_${i}`, parts[i]);
    await cloud.set(`${k}_n`, String(parts.length));
  }, 700);
}

function save(k) {
  meta[k] = Date.now();
  try { localStorage.setItem(LS_PREFIX + k, JSON.stringify({ v: state[k], t: meta[k] })); } catch { /* приватный режим */ }
  scheduleCloud(k);
  emit(k);
}

function emit(k) { listeners.forEach((fn) => { try { fn(k); } catch (e) { console.error(e); } }); }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export async function initState() {
  readLocal();
  readCloud().catch(() => {});
}

export const get = () => state;

// --- Продукты дома ---
export const pantrySet = () => new Set(state.pantry);
export const staplesSet = () => new Set(state.settings.staples);
export function togglePantry(k, on) {
  const has = state.pantry.includes(k);
  const want = on ?? !has;
  if (want === has) return;
  state.pantry = want ? [...state.pantry, k] : state.pantry.filter((x) => x !== k);
  save('pantry');
}
export function clearPantry() { state.pantry = []; save('pantry'); }

// --- Список покупок ---
export function addToShopping(items, rid = null) {
  // items: [{k, q, u}]
  const list = state.shopping.map((x) => ({ ...x, parts: [...x.parts] }));
  let added = 0;
  for (const it of items) {
    let row = list.find((x) => x.k === it.k && !x.checked);
    if (!row) { row = { k: it.k, parts: [], checked: false, manual: !rid }; list.push(row); added++; }
    // повторное добавление того же рецепта заменяет его вклад, а не удваивает
    if (rid) row.parts = row.parts.filter((p) => p.rid !== rid);
    row.parts.push({ q: it.q ?? null, u: it.u || 'taste', rid });
  }
  state.shopping = list;
  save('shopping');
  return added;
}
export function toggleBought(k) {
  const row = state.shopping.find((x) => x.k === k);
  if (!row) return;
  row.checked = !row.checked;
  state.shopping = [...state.shopping];
  if (row.checked && state.settings.boughtToPantry) togglePantry(k, true);
  save('shopping');
}
export function removeFromShopping(k) { state.shopping = state.shopping.filter((x) => x.k !== k); save('shopping'); }
export function clearBought() { state.shopping = state.shopping.filter((x) => !x.checked); save('shopping'); }
export function shoppingNeeds({ onlyOpen = true } = {}) {
  return state.shopping.filter((x) => !onlyOpen || !x.checked).slice(0, 60).map((x) => ({ key: x.k, need: sumNeeds(x.parts, x.k) }));
}
export const openShoppingCount = () => state.shopping.filter((x) => !x.checked).length;

// --- Избранное и история ---
export const isFavorite = (id) => state.favorites.includes(id);
export function toggleFavorite(id) {
  state.favorites = isFavorite(id) ? state.favorites.filter((x) => x !== id) : [id, ...state.favorites];
  save('favorites');
  return isFavorite(id);
}
export function pushHistory(id) {
  state.history = [{ id, at: Date.now() }, ...state.history.filter((h) => h.id !== id)].slice(0, 30);
  save('history');
}
export function clearHistory() { state.history = []; save('history'); }

// --- Настройки и местоположение ---
export function updateSettings(patch) { state.settings = { ...state.settings, ...patch }; save('settings'); }
export function setLocation(loc) { state.location = loc ? { ...loc, at: Date.now() } : null; save('location'); }

// --- Рацион ---
export const dayKey = (d = new Date()) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
function planCopy() { return { ...state.plan, slots: state.plan.slots.map((x) => ({ ...x })), days: { ...state.plan.days } }; }
function prunePlan(p) { // храним 60 дней истории
  const keys = Object.keys(p.days).sort();
  while (keys.length > 60) delete p.days[keys.shift()];
}
export function planDay(day) { return state.plan.days[day] || {}; }
export function planAdd(day, slot, item) {
  const p = planCopy();
  const d = { ...(p.days[day] || {}) };
  d[slot] = [...(d[slot] || []), { status: 'plan', portion: 1, ...item }];
  p.days[day] = d; prunePlan(p); state.plan = p; save('plan');
}
export function planUpdate(day, slot, i, patch) {
  const p = planCopy();
  const d = { ...(p.days[day] || {}) };
  d[slot] = (d[slot] || []).map((x, j) => (j === i ? { ...x, ...patch } : x));
  p.days[day] = d; state.plan = p; save('plan');
}
export function planRemove(day, slot, i) {
  const p = planCopy();
  const d = { ...(p.days[day] || {}) };
  d[slot] = (d[slot] || []).filter((_, j) => j !== i);
  if (!d[slot].length) delete d[slot];
  p.days[day] = d; state.plan = p; save('plan');
}
export function planSkipSlot(day, slot, skipped) {
  const p = planCopy();
  const d = { ...(p.days[day] || {}) };
  const skipKey = `_skip_${slot}`;
  if (skipped) d[skipKey] = true; else delete d[skipKey];
  p.days[day] = d; state.plan = p; save('plan');
}
export function planCopyDay(from, toDays) {
  const p = planCopy();
  for (const t of toDays) p.days[t] = JSON.parse(JSON.stringify(p.days[from] || {}), (k, v) => (k === 'status' ? 'plan' : v));
  prunePlan(p); state.plan = p; save('plan');
}
export function planSettings(patch) { state.plan = { ...planCopy(), ...patch }; save('plan'); }

// --- Чат с ИИ-поваром (последние 40 сообщений, только на устройстве и в CloudStorage) ---
export function chatPush(msg) { state.chat = [...state.chat, { at: Date.now(), ...msg }].slice(-40); save('chat'); }
export function chatClear() { state.chat = []; save('chat'); }

export function resetAll() {
  for (const k of KEYS) { state[k] = structuredClone(DEFAULTS[k]); save(k); }
}
