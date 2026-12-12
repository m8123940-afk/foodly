// Клиент API. Учитывает «сон» бесплатного сервера Render: первый запрос может идти до минуты.
import { tg } from './tg.js';

const BASE = String(window.FOODLY_CONFIG?.apiUrl || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(code, message, status = 0, details = null) { super(message); this.code = code; this.status = status; this.details = details; }
}

let awake = false;
const wakeListeners = new Set();
export const onWaking = (fn) => { wakeListeners.add(fn); return () => wakeListeners.delete(fn); };

export async function api(path, { method = 'GET', body, timeout = 75000, signal } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  const slow = awake ? null : setTimeout(() => wakeListeners.forEach((fn) => fn(true)), 2500);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (tg.initData) headers['x-telegram-init-data'] = tg.initData;
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
    awake = true;
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(json?.error || 'http_error', json?.message || `Ошибка ${res.status}`, res.status, json?.issues || null);
    return json;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (signal?.aborted) throw new ApiError('aborted', 'Отменено');
    if (e.name === 'AbortError') throw new ApiError('timeout', 'Сервер не ответил вовремя. Проверьте интернет и попробуйте ещё раз.');
    throw new ApiError('network', 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.');
  } finally {
    clearTimeout(t);
    if (slow) clearTimeout(slow);
    wakeListeners.forEach((fn) => fn(false));
  }
}

// Будим сервер заранее, пока пользователь выбирает рецепт.
export function prewarm() { api('/api/health', { timeout: 90000 }).catch(() => {}); }
