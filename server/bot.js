// Telegram-бот Foodly. Работает и без мини-приложения: рецепты, пошаговая готовка с таймерами,
// «что приготовить из…», список покупок, ИИ-повар, чеки, напоминания о еде.
import { RECIPES, RECIPE_BY_ID, loadRecipe } from '../web/shared/recipes.js';
import { ING } from '../web/shared/ingredients.js';
import { searchRecipes, extractIngredients, searchIngredients } from '../web/shared/search.js';
import { rankByPantry } from '../web/shared/matching.js';
import { resolve } from '../web/shared/variants.js';
import { scale, formatQty } from '../web/shared/units.js';
import { DEFAULT_STAPLES } from '../web/shared/ingredients.js';
import { askChef } from './services/chef.js';
import { parseReceiptUrl, fetchReceipt } from './services/receipt.js';

export const COMMANDS = [
  { command: 'start', description: 'Начать' },
  { command: 'recipe', description: 'Найти рецепт: /recipe плов' },
  { command: 'cook', description: 'Что приготовить из продуктов: /cook яйца, сыр' },
  { command: 'list', description: 'Список покупок' },
  { command: 'add', description: 'Добавить в покупки: /add молоко, хлеб' },
  { command: 'random', description: 'Случайный рецепт' },
  { command: 'timer', description: 'Таймер: /timer 10' },
  { command: 'help', description: 'Что умеет бот' },
];

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const plural = (n, [a, b, c]) => { const x = Math.abs(n) % 100; const y = x % 10; return x > 10 && x < 20 ? c : y > 1 && y < 5 ? b : y === 1 ? a : c; };

/** Markdown ответа ИИ → HTML Telegram + список упомянутых рецептов. */
export function mdToTelegram(text) {
  const ids = [];
  let html = esc(text)
    .replace(/\[\[recipe:([a-z0-9-]+)\]\]/g, (m, id) => { if (!RECIPE_BY_ID[id]) return ''; ids.push(id); return `«${esc(RECIPE_BY_ID[id].title)}»`; })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,4}\s+(.*)$/gm, '<b>$1</b>')
    .replace(/^\s*[-*]\s+/gm, '• ');
  return { html: html.slice(0, 4000), ids: [...new Set(ids)].slice(0, 6) };
}

export function createBot({ db, config, ai, log = console, fetchImpl = fetch }) {
  const token = config.botToken;
  const appUrl = config.webappUrl;
  const timers = new Map(); // chatId → [Timeout]
  const aiUse = new Map(); // `${chat}:${day}` → count
  const AI_PER_DAY = Number(process.env.CHEF_PER_USER_PER_DAY || 60);

  async function tg(method, body) {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    if (!json.ok) throw new Error(`${method}: ${json.description || res.status}`);
    return json.result;
  }
  const send = (chat, text, extra = {}) => tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
  const openBtn = (hash = '', text = 'Открыть в приложении') => (appUrl ? { text, web_app: { url: `${appUrl}${hash ? `#/${hash}` : ''}` } } : null);

  // --- хранилище пользователя бота
  async function user(chat) {
    const row = await db('bot_users').where({ chat_id: chat }).first();
    const parse = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };
    return { shopping: parse(row?.shopping, []), pantry: parse(row?.pantry, []), dialog: parse(row?.dialog, []), cook: parse(row?.cook, null), exists: !!row };
  }
  async function saveUser(chat, u) {
    const data = { shopping: JSON.stringify(u.shopping.slice(0, 80)), pantry: JSON.stringify(u.pantry.slice(0, 120)), dialog: JSON.stringify(u.dialog.slice(-10)), cook: JSON.stringify(u.cook), updated_at: new Date() };
    if (u.exists) await db('bot_users').where({ chat_id: chat }).update(data);
    else { await db('bot_users').insert({ chat_id: chat, ...data }); u.exists = true; }
  }

  // --- карточки
  const recipeLine = (r) => `${esc(r.title)} · ${r.time} мин · ~${r.nu.kcal} ккал`;
  const listButtons = (rs) => rs.map((r) => [{ text: `${r.title} · ${r.time} мин`.slice(0, 60), callback_data: `r:${r.id}` }]);

  async function sendRecipe(chat, id) {
    const r = await loadRecipe(id);
    if (!r) return send(chat, 'Рецепт не найден.');
    const v = resolve(r, {});
    const ings = v.ingredients.filter((x) => !x.opt).map((x) => `• ${esc(ING[x.k].name)} — ${formatQty(x.q, x.u)}`).join('\n');
    const opts = r.options?.length ? `\n\n<i>В приложении можно настроить: ${esc(r.options.map((o) => o.label.toLowerCase()).join(', '))}.</i>` : '';
    const text = `<b>${esc(r.title)}</b>\n${esc(r.cuisine)} кухня · ${r.time} мин · ~${r.nu.kcal} ккал/порц.\n${r.desc ? `\n${esc(r.desc)}\n` : ''}\n<b>На ${r.servings} ${r.unit ? plural(r.servings, r.unit) : plural(r.servings, ['порцию', 'порции', 'порций'])}:</b>\n${ings}${opts}`;
    const kb = [[{ text: '▶ Готовить по шагам', callback_data: `st:${r.id}:0` }], [{ text: '🛒 В список покупок', callback_data: `sl:${r.id}` }, { text: '💬 Спросить повара', callback_data: `ask:${r.id}` }]];
    const ob = openBtn(`recipe/${r.id}`); if (ob) kb.push([ob]);
    return send(chat, text.slice(0, 4000), { reply_markup: { inline_keyboard: kb } });
  }

  async function sendStep(chat, id, n, messageId = null) {
    const r = await loadRecipe(id);
    const steps = resolve(r, {}).steps;
    n = Math.max(0, Math.min(steps.length - 1, n));
    const s = steps[n];
    const bar = '●'.repeat(n + 1) + '○'.repeat(steps.length - n - 1);
    const text = `<b>${esc(r.title)}</b>\nШаг ${n + 1} из ${steps.length}  ${bar}\n\n${esc(s.t)}`;
    const row = [];
    if (n > 0) row.push({ text: '◀ Назад', callback_data: `st:${id}:${n - 1}` });
    if (n < steps.length - 1) row.push({ text: 'Далее ▶', callback_data: `st:${id}:${n + 1}` });
    else row.push({ text: '✅ Готово!', callback_data: `done:${id}` });
    const kb = [row];
    if (s.min) kb.unshift([{ text: `⏱ Таймер ${String(s.min).replace('.', ',')} мин`, callback_data: `tm:${s.min}:${id}:${n}` }]);
    const body = { chat_id: chat, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } };
    if (messageId) return tg('editMessageText', { ...body, message_id: messageId }).catch(() => tg('sendMessage', body));
    return tg('sendMessage', body);
  }

  function startTimer(chat, minutes, label) {
    const list = (timers.get(chat) || []).filter((t) => !t._done);
    if (list.length >= 5) return false;
    const t = setTimeout(() => { t._done = true; send(chat, `⏰ <b>Время вышло!</b>\n${esc(label)}`).catch(() => {}); }, minutes * 60000);
    t.unref?.();
    list.push(t); timers.set(chat, list);
    return true;
  }

  async function sendList(chat, u, messageId = null) {
    const open = u.shopping;
    const text = open.length
      ? `<b>Список покупок</b> (${open.filter((x) => !x.done).length} из ${open.length})\n\n${open.map((x) => `${x.done ? '✅' : '⬜️'} ${esc(x.name)}${x.qty ? ` — ${esc(x.qty)}` : ''}`).join('\n')}\n\n<i>Нажмите на продукт, чтобы отметить.</i>`
      : 'Список покупок пуст.\nДобавьте: <code>/add молоко, яйца 10 шт, хлеб</code> или кнопкой «В список покупок» у рецепта.';
    const kb = open.slice(0, 40).map((x, i) => [{ text: `${x.done ? '✅' : '⬜️'} ${x.name}`.slice(0, 60), callback_data: `l:t:${i}` }]);
    if (open.length) kb.push([{ text: '🧹 Убрать купленное', callback_data: 'l:c' }, { text: '🗑 Очистить всё', callback_data: 'l:x' }]);
    const body = { chat_id: chat, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } };
    if (messageId) return tg('editMessageText', { ...body, message_id: messageId }).catch(() => {});
    return tg('sendMessage', body);
  }

  function addItems(u, items) {
    for (const it of items) {
      const ex = u.shopping.find((x) => x.name.toLowerCase() === it.name.toLowerCase() && !x.done);
      if (ex) { if (it.qty) ex.qty = it.qty; continue; }
      u.shopping.push({ ...it, done: false });
    }
  }
  const parseFree = (text) => text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, 30).map((s) => {
    const m = s.match(/^(.*?)(\s+[\d.,]+\s*(кг|г|л|мл|шт|пачк\w*|бут\w*)?\.?)?$/i);
    const name = (m?.[1] || s).trim();
    const k = searchIngredients(name, 1)[0] || null;
    return { k, name: k ? ING[k].name : name.slice(0, 60), qty: m?.[2]?.trim() || '' };
  });

  async function cookFrom(chat, text) {
    const keys = extractIngredients(text);
    const u = await user(chat);
    const have = new Set([...keys, ...u.pantry]);
    if (!keys.length && !u.pantry.length) return send(chat, 'Напишите продукты через запятую, например:\n<code>/cook яйца, помидоры, сыр</code>');
    u.pantry = [...new Set([...u.pantry, ...keys])]; await saveUser(chat, u);
    const ranked = rankByPantry(RECIPES, have, new Set(DEFAULT_STAPLES), {}, { maxMissing: 2 }).slice(0, 8);
    if (!ranked.length) return send(chat, `Понял продукты: ${esc(keys.map((k) => ING[k].name).join(', ') || '—')}.\nПодходящих рецептов не нашлось — добавьте ещё пару продуктов.`);
    const lines = ranked.map(({ recipe, a }) => `• ${recipeLine(recipe)}${a.missing.length ? `\n   не хватает: ${esc(a.missing.map((k) => ING[k].name.toLowerCase()).join(', '))}` : ' ✅'}`);
    return send(chat, `<b>Что можно приготовить</b>\nПродукты: ${esc([...have].map((k) => ING[k].name.toLowerCase()).join(', '))}\n\n${lines.join('\n')}`, { reply_markup: { inline_keyboard: [...listButtons(ranked.map((x) => x.recipe).slice(0, 6)), [{ text: '🧺 Забыть мои продукты', callback_data: 'p:clear' }]] } });
  }

  async function chef(chat, text, recipeId = null) {
    const day = new Date().toISOString().slice(0, 10);
    const key = `${chat}:${day}`;
    const used = aiUse.get(key) || 0;
    if (used >= AI_PER_DAY) return send(chat, 'На сегодня лимит вопросов ИИ-повару исчерпан. Рецепты, поиск и список покупок работают как обычно.');
    aiUse.set(key, used + 1);
    if (aiUse.size > 5000) aiUse.clear();
    tg('sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
    const u = await user(chat);
    const messages = [...u.dialog, { role: 'user', content: text }];
    const res = await askChef(ai, { messages, context: { pantry: u.pantry, recipe: recipeId } });
    u.dialog = [...messages, { role: 'assistant', content: res.text }].slice(-10);
    await saveUser(chat, u);
    const { html, ids } = mdToTelegram(res.text);
    const kb = listButtons(ids.map((id) => RECIPE_BY_ID[id]));
    return send(chat, `${html}${res.fallback ? '\n\n<i>Ответ без ИИ: ИИ-сервисы сейчас недоступны.</i>' : ''}`, kb.length ? { reply_markup: { inline_keyboard: kb } } : {});
  }

  async function onMessage(msg) {
    const chat = msg.chat.id;
    const text = String(msg.text || msg.caption || '').trim();
    if (!text) return send(chat, 'Пока я понимаю текст. Напишите блюдо, продукты или вопрос о готовке.');
    const [cmd, ...rest] = text.split(/\s+/);
    const arg = rest.join(' ');
    const c = cmd.toLowerCase().replace(/@\w+$/, '');

    const receipt = parseReceiptUrl(text);
    if (receipt) return handleReceipt(chat, text);

    switch (c) {
      case '/start': {
        const kb = [[{ text: '🍳 Что приготовить?', callback_data: 'h:cook' }, { text: '🎲 Случайный рецепт', callback_data: 'h:random' }], [{ text: '🛒 Список покупок', callback_data: 'h:list' }, { text: '💬 ИИ-повар', callback_data: 'h:chef' }]];
        const ob = openBtn('', 'Открыть Foodly'); if (ob) kb.unshift([ob]);
        return send(chat, `<b>Привет! Я Foodly — повар в Telegram.</b>\n\nВ базе ${RECIPES.length} ${plural(RECIPES.length, ['рецепт', 'рецепта', 'рецептов'])} кухонь мира. Я умею:\n• найти рецепт — просто напишите блюдо, например «плов»\n• подобрать блюдо из продуктов — «/cook яйца, помидоры»\n• вести по шагам с таймерами\n• вести список покупок — «/add молоко, хлеб»\n• ответить на любой вопрос о готовке — пишите как удобно, можно с ошибками\n\nВ приложении — ещё карта магазинов, сравнение цен и рацион.`, { reply_markup: { inline_keyboard: kb } });
      }
      case '/help': return onMessage({ ...msg, text: '/start' });
      case '/recipe': case '/r': {
        if (!arg) return send(chat, 'Напишите блюдо: <code>/recipe лагман</code>');
        const res = searchRecipes(RECIPES, arg).slice(0, 8);
        if (!res.length) return chef(chat, `Рецепт: ${arg}`);
        if (res.length === 1) return sendRecipe(chat, res[0].id);
        return send(chat, `Нашёл по запросу «${esc(arg)}»:`, { reply_markup: { inline_keyboard: listButtons(res) } });
      }
      case '/cook': return cookFrom(chat, arg);
      case '/random': { const r = RECIPES[Math.floor(Math.random() * RECIPES.length)]; return sendRecipe(chat, r.id); }
      case '/list': return sendList(chat, await user(chat));
      case '/add': {
        if (!arg) return send(chat, 'Что добавить? Например: <code>/add молоко 1 л, яйца 10 шт, хлеб</code>');
        const u = await user(chat); addItems(u, parseFree(arg)); await saveUser(chat, u);
        return sendList(chat, u);
      }
      case '/timer': {
        const min = Number(String(arg).replace(',', '.'));
        if (!(min > 0 && min <= 600)) return send(chat, 'Укажите минуты от 1 до 600: <code>/timer 12</code>');
        return send(chat, startTimer(chat, min, `Таймер на ${min} мин`) ? `⏱ Таймер на ${min} мин запущен. Я напишу, когда время выйдет.` : 'Уже работает 5 таймеров — дождитесь, пока какой-то закончится.');
      }
      default: break;
    }
    if (c.startsWith('/')) return send(chat, 'Не знаю такой команды. /help — что я умею.');

    // Свободный текст: короткое название блюда → рецепт; продукты → подбор; иначе — ИИ-повар.
    const words = text.split(/\s+/).length;
    const lower = text.toLowerCase();
    if (/^(рецепт|как (приготовить|сделать))\s+/.test(lower) && words <= 6) {
      const q = text.replace(/^(рецепт|как (приготовить|сделать))\s+/i, '');
      const res = searchRecipes(RECIPES, q).slice(0, 6);
      if (res.length) return send(chat, `Рецепты «${esc(q)}»:`, { reply_markup: { inline_keyboard: listButtons(res) } });
    }
    if (words <= 3 && !/[?]/.test(text)) {
      const res = searchRecipes(RECIPES, text).filter((r) => r.title.toLowerCase().includes(lower.split(' ')[0].slice(0, 4))).slice(0, 6);
      if (res.length) return send(chat, `Нашёл рецепты «${esc(text)}»:`, { reply_markup: { inline_keyboard: [...listButtons(res), [{ text: '💬 Спросить повара', callback_data: `q:${text.slice(0, 50)}` }]] } });
    }
    if (/^(есть|у меня|из)\s/.test(lower) || /что (приготовить|сделать) из/.test(lower)) return cookFrom(chat, text);
    return chef(chat, text);
  }

  async function handleReceipt(chat, text) {
    try {
      const r = await fetchReceipt(parseReceiptUrl(text), { fetchImpl });
      if (!r.items.length) return send(chat, 'Чек открылся, но позиции распознать не удалось. Откройте Foodly → «Добавить цену», чтобы ввести вручную.');
      const lines = r.items.slice(0, 30).map((x) => `• ${esc(x.name)} — ${x.qty ?? 1} × ${x.price.toLocaleString('ru-RU')} сум${x.key ? ` → ${esc(ING[x.key].name)}` : ''}`);
      const kb = []; const ob = openBtn(`receipt?u=${encodeURIComponent(r.url)}`, 'Сохранить цены в Foodly'); if (ob) kb.push([ob]);
      return send(chat, `<b>Чек${r.store ? `: ${esc(r.store)}` : ''}</b>${r.date ? `\n${esc(r.date)}` : ''}\n\n${lines.join('\n')}\n\n<i>Чтобы цены попали в сравнение, подтвердите их в приложении: там выбирается магазин на карте.</i>`, kb.length ? { reply_markup: { inline_keyboard: kb } } : {});
    } catch (e) {
      log.warn?.(`[bot] receipt: ${e.message}`);
      return send(chat, 'Не удалось открыть чек на сайте налоговой. Попробуйте позже или введите цены вручную в приложении.');
    }
  }

  async function onCallback(q) {
    const chat = q.message?.chat?.id; const mid = q.message?.message_id;
    const data = String(q.data || '');
    const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
    if (!chat) return answer();
    const [a, b, c2, d] = data.split(':');
    try {
      if (a === 'r') { await answer(); return sendRecipe(chat, b); }
      if (a === 'st') { await answer(); return sendStep(chat, b, Number(c2), mid); }
      if (a === 'tm') {
        const min = Number(b); const r = RECIPE_BY_ID[c2];
        const ok = startTimer(chat, min, `${r?.title || 'Рецепт'}: шаг ${Number(d) + 1}`);
        return answer(ok ? `Таймер на ${String(min).replace('.', ',')} мин запущен` : 'Слишком много таймеров');
      }
      if (a === 'done') { await answer('Приятного аппетита!'); return send(chat, `🍽 Готово! Приятного аппетита.\nПонравилось? Сохраните «${esc(RECIPE_BY_ID[b]?.title || '')}» в избранное в приложении.`); }
      if (a === 'sl') {
        const r = await loadRecipe(b); const u = await user(chat);
        addItems(u, resolve(r, {}).ingredients.filter((x) => !x.opt && !ING[x.k].never_buy && !DEFAULT_STAPLES.includes(x.k)).map((x) => ({ k: x.k, name: ING[x.k].name, qty: x.u === 'taste' ? '' : formatQty(scale(x.q, x.u, 1), x.u) })));
        await saveUser(chat, u); await answer('Добавлено в список покупок');
        return sendList(chat, u);
      }
      if (a === 'ask') { await answer(); return send(chat, `Задайте вопрос про «${esc(RECIPE_BY_ID[b]?.title || '')}» — просто напишите его следующим сообщением.`); }
      if (a === 'q') { await answer(); return chef(chat, data.slice(2)); }
      if (a === 'l') {
        const u = await user(chat);
        if (b === 't') { const it = u.shopping[Number(c2)]; if (it) it.done = !it.done; }
        if (b === 'c') u.shopping = u.shopping.filter((x) => !x.done);
        if (b === 'x') u.shopping = [];
        await saveUser(chat, u); await answer();
        return sendList(chat, u, mid);
      }
      if (a === 'p' && b === 'clear') { const u = await user(chat); u.pantry = []; await saveUser(chat, u); return answer('Продукты забыты'); }
      if (a === 'h') {
        await answer();
        if (b === 'cook') return send(chat, 'Напишите, какие продукты есть, через запятую. Например: <code>яйца, помидоры, сыр, лук</code>');
        if (b === 'random') return onMessage({ chat: { id: chat }, text: '/random' });
        if (b === 'list') return sendList(chat, await user(chat));
        if (b === 'chef') return send(chat, 'Спрашивайте что угодно: «как пожарить стейк medium», «чем заменить сливки», «что приготовить на ужин за 20 минут».');
      }
      return answer();
    } catch (e) {
      log.warn?.(`[bot] callback ${data}: ${e.message}`);
      return answer('Ошибка, попробуйте ещё раз');
    }
  }

  async function handle(update) {
    if (!token) return;
    try {
      if (update.callback_query) return await onCallback(update.callback_query);
      const msg = update.message;
      if (msg?.chat?.id && msg.chat.type === 'private') return await onMessage(msg);
    } catch (e) {
      log.warn?.(`[bot] ${e.message}`);
      if (update.message?.chat?.id) send(update.message.chat.id, 'Что-то пошло не так. Попробуйте ещё раз.').catch(() => {});
    }
  }

  async function setup() {
    if (!token) return;
    try {
      if (appUrl) await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Foodly', web_app: { url: appUrl } } });
      await tg('setMyCommands', { commands: COMMANDS });
      await tg('setMyDescription', { description: `Foodly — повар в Telegram: ${RECIPES.length} рецептов кухонь мира, подбор блюд из ваших продуктов, пошаговая готовка с таймерами, список покупок и ИИ-повар.` }).catch(() => {});
      if (config.publicApiUrl && config.webhookSecret) {
        await tg('setWebhook', { url: `${config.publicApiUrl.replace(/\/$/, '')}/tg/webhook`, secret_token: config.webhookSecret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false });
      }
      log.info?.('[bot] команды, кнопка меню и вебхук настроены');
    } catch (e) { log.warn?.(`[bot] setup failed: ${e.message}`); }
  }

  return { handle, setup, send, tg, startTimer };
}
