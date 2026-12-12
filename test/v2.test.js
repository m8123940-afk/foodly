// Foodly 2.0: варианты, КБЖУ, поиск, ИИ-цепочка, повар без ИИ, чеки, напоминания, бот.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import { RECIPES, RECIPE_BY_ID, loadRecipe, setDetailLoader } from '../web/shared/recipes.js';
import { resolve, defaultChoices } from '../web/shared/variants.js';
import { perServing, healthScore, analyzeDay, roundNut } from '../web/shared/nutrition.js';
import { searchRecipes, extractIngredients, editDistance } from '../web/shared/search.js';
import { localChef } from '../web/shared/chef-local.js';
import { passesDiet } from '../web/shared/matching.js';
import { createAi, buildSlots } from '../server/services/ai.js';
import { askChef, sanitize } from '../server/services/chef.js';
import { parseReceiptUrl, parseReceiptHtml, packFromName } from '../server/services/receipt.js';
import { saveReminders, tickReminders, localParts } from '../server/services/reminders.js';
import { createBot, mdToTelegram } from '../server/bot.js';
import { createDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { signInitData } from '../server/telegram.js';

setDetailLoader(async (ch) => JSON.parse(fs.readFileSync(new URL(`../web/data/recipes/${ch}.json`, import.meta.url), 'utf8')));
const silent = { info() {}, warn() {}, error() {} };

test('каталог: больше 1200 рецептов, у всех КБЖУ и шаги', async () => {
  assert.ok(RECIPES.length >= 1200, `рецептов ${RECIPES.length}`);
  assert.ok(new Set(RECIPES.map((r) => r.cuisine)).size >= 60);
  const r = await loadRecipe('plov');
  assert.ok(r.steps.length >= 5);
  assert.ok(r.nu.kcal > 300);
});

test('варианты: глазунья — твёрдый желток, сыр, переворот', async () => {
  const r = await loadRecipe('fried-eggs');
  const def = resolve(r, {});
  assert.equal(def.choices.yolk, 'runny');
  assert.ok(def.steps.some((s) => /жидким/.test(s.t)));
  assert.ok(!def.steps.some((s) => /сыром/.test(s.t)));
  const hard = resolve(r, { yolk: 'hard', top: 'cheese', side: 'yes', fat: 'oil' });
  assert.ok(hard.steps.some((s) => /твёрдого/.test(s.t) && s.min === 6));
  assert.ok(hard.steps.some((s) => /переверните/i.test(s.t)));
  assert.ok(hard.steps.some((s) => /сыром/.test(s.t)));
  assert.ok(hard.ingredients.some((x) => x.k === 'cheese'));
  assert.ok(!hard.ingredients.some((x) => x.k === 'butter'));
  // КБЖУ меняется от вариантов
  assert.ok(perServing(r, hard.choices).kcal > perServing(r, defaultChoices(r)).kcal);
});

test('варианты: вложенные шаблоны и таймер 0 → без таймера', async () => {
  const eggs = await loadRecipe('boiled-eggs');
  const t = resolve(eggs, { yolk: 'hard', size: 'l' }).steps.find((s) => /Варите/.test(s.t));
  assert.match(t.t, /11 минут/);
  const ch = await loadRecipe('chicken-breast-juicy');
  const oven = resolve(ch, { method: 'oven' }).steps;
  assert.ok(oven.every((s) => s.min !== 0));
});

test('КБЖУ и оценка: салат полезнее жареного', () => {
  const salad = perServing(RECIPE_BY_ID['achichuk']);
  const fried = perServing(RECIPE_BY_ID['cheburek']);
  assert.ok(healthScore(salad).score < healthScore(fried).score);
  const day = analyzeDay([{ title: 'Плов', portion: 1, n: perServing(RECIPE_BY_ID['plov']) }]);
  assert.ok(day.tips.length > 0);
  assert.ok(roundNut(salad).kcal < 120);
});

test('поиск: опечатки, латиница, категории', () => {
  assert.equal(editDistance('плоф', 'плов', 1), 1);
  assert.match(searchRecipes(RECIPES, 'плоф')[0].title, /Плов/);
  assert.match(searchRecipes(RECIPES, 'plov')[0].title, /Плов/);
  assert.match(searchRecipes(RECIPES, 'лагман')[0].title, /агман/);
  assert.ok(searchRecipes(RECIPES, 'суп').every((r, i) => i > 20 || /суп|бульон|soup/i.test(`${r.title} ${r.cat}`)));
  assert.deepEqual(extractIngredients('есть 3 яица, памидоры и смятана').sort(), ['eggs', 'sour_cream', 'tomato']);
});

test('настройки питания: без свинины', () => {
  const pork = RECIPES.filter((r) => r.hasPork);
  assert.ok(pork.length > 5);
  assert.ok(pork.every((r) => !passesDiet(r, { noPork: true })));
  assert.ok(passesDiet(RECIPE_BY_ID['plov'], { noPork: true }));
});

test('повар без ИИ: время варки, замены, подбор', () => {
  assert.match(localChef('сколько варить яица вкрутую').text, /10 мин/);
  assert.match(localChef('чем заменить сметану').text, /йогурт/i);
  const r = localChef('есть курица рис и марковь что сделать');
  assert.match(r.text, /plov-chicken/);
  assert.deepEqual(r.addPantry.sort(), ['carrot', 'chicken', 'rice']);
  assert.equal(localChef('сколько варить яйца').addPantry, undefined); // вопрос — не повод менять «Мои продукты»
});

function fakeFetch(plan) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const step = plan.shift() || { status: 500, body: 'no plan' };
    return { ok: step.status < 300, status: step.status, headers: { get: (h) => (h === 'retry-after' ? step.retryAfter ?? null : null) }, text: async () => (typeof step.body === 'string' ? step.body : JSON.stringify(step.body)) };
  };
  fn.calls = calls;
  return fn;
}
const okBody = (text) => ({ choices: [{ message: { content: text } }] });

test('ИИ: слоты из ключей и моделей, порядок AI_ORDER', () => {
  const s = buildSlots({ GEMINI_API_KEY: 'g1,g2', GROQ_API_KEY: 'q', GEMINI_MODEL: 'm1', AI_ORDER: 'groq,gemini' });
  assert.deepEqual(s.map((x) => x.id), ['groq#1:openai/gpt-oss-120b', 'groq#1:openai/gpt-oss-20b', 'gemini#1', 'gemini#2']);
  assert.equal(buildSlots({}).length, 0);
});

test('ИИ: 429 → перезарядка, ответ от следующего; повторно занятый пропускается', async () => {
  let now = 1_000_000;
  const f = fakeFetch([{ status: 429, body: 'rate', retryAfter: '60' }, { status: 200, body: okBody('<think>x</think>Ответ Groq') }, { status: 200, body: okBody('второй') }]);
  const ai = createAi({ env: { GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gm', GROQ_API_KEY: 'q', GROQ_MODEL: 'qm' }, fetchImpl: f, now: () => now, log: silent });
  const r1 = await ai.chat({ system: 's', messages: [{ role: 'user', content: 'привет' }] });
  assert.equal(r1.provider, 'groq');
  assert.equal(r1.text, 'Ответ Groq');
  assert.match(f.calls[0].url, /generativelanguage/);
  assert.equal(f.calls[0].body.reasoning_effort, 'low');
  const r2 = await ai.chat({ system: 's', messages: [{ role: 'user', content: 'ещё' }] });
  assert.equal(r2.provider, 'groq'); // gemini ещё «перезаряжается»
  assert.equal(f.calls.length, 3);
  now += 61_000;
  assert.equal(ai.status().find((s) => s.id.startsWith('gemini')).ready, true);
});

test('ИИ: все недоступны → понятная ошибка; Anthropic — свой формат', async () => {
  const f = fakeFetch([{ status: 500, body: 'x' }, { status: 401, body: 'bad key' }]);
  const ai = createAi({ env: { GEMINI_API_KEY: 'g', GEMINI_MODEL: 'a', ANTHROPIC_API_KEY: 'k' }, fetchImpl: f, log: silent });
  await assert.rejects(() => ai.chat({ system: 's', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'ai_unavailable' && e.tried.length === 2);
  assert.match(f.calls[1].url, /api\.anthropic\.com\/v1\/messages/);
  assert.equal(f.calls[1].headers['x-api-key'], 'k');
  const g = fakeFetch([{ status: 200, body: { content: [{ type: 'text', text: 'Клод' }] } }]);
  const ai2 = createAi({ env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: g, log: silent });
  assert.equal((await ai2.chat({ system: 's', messages: [{ role: 'user', content: 'x' }] })).text, 'Клод');
});

test('повар: без ключей — ответ без ИИ; ссылки только на существующие рецепты', async () => {
  const ai = createAi({ env: {}, log: silent });
  const r = await askChef(ai, { messages: [{ role: 'user', content: 'что приготовить из яиц и помидоров' }] });
  assert.equal(r.fallback, true);
  assert.match(r.text, /\[\[recipe:/);
  assert.equal(sanitize('см. [[recipe:plov]] и [[recipe:net-takogo]]'), 'см. [[recipe:plov]] и ');
  const f = fakeFetch([{ status: 200, body: okBody('Попробуйте [[recipe:plov]]') }]);
  const ai2 = createAi({ env: { GROQ_API_KEY: 'q', GROQ_MODEL: 'm' }, fetchImpl: f, log: silent });
  const r2 = await askChef(ai2, { messages: [{ role: 'user', content: 'плоф' }], context: { recipe: 'plov', pantry: ['rice'] } });
  assert.equal(r2.provider, 'groq');
  assert.match(f.calls[0].body.messages[0].content, /plov \| Плов по-ташкентски/);
  assert.match(f.calls[0].body.messages[0].content, /Шаги:/);
});

test('чек: только ofd.soliq.uz по https, разбор позиций', () => {
  assert.equal(parseReceiptUrl('смотри https://evil.example/check?t=1'), null);
  assert.equal(parseReceiptUrl('http://ofd.soliq.uz/check?t=1'), null);
  assert.match(parseReceiptUrl('https://ofd.soliq.uz/check?t=EZ1&r=2&c=3&s=4'), /^https:\/\/ofd\.soliq\.uz\/check/);
  assert.deepEqual(packFromName('Молоко 3,2% 1л'), { qty: 1000, unit: 'ml' });
  assert.deepEqual(packFromName('Сахар 900 гр'), { qty: 900, unit: 'g' });
  const html = `<html><body><div>ООО «KORZINKA»</div><div>12.12.2026 10:15</div><table>
    <tr><th>Наименование</th><th>Кол-во</th><th>Цена</th><th>Сумма</th></tr>
    <tr><td>Молоко 3,2% 1л</td><td>2</td><td>13 900,00</td><td>27 800,00</td></tr>
    <tr><td>Яйца С1 10 шт</td><td>1</td><td>19 500,00</td><td>19 500,00</td></tr>
    <tr><td>Итого</td><td></td><td></td><td>47 300,00</td></tr></table></body></html>`;
  const r = parseReceiptHtml(html);
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items[0], { name: 'Молоко 3,2% 1л', qty: 2, price: 13900, total: 27800, pack: { qty: 1000, unit: 'ml' }, key: 'milk' });
  assert.equal(r.items[1].key, 'eggs');
  assert.match(r.store, /KORZINKA/);
  assert.equal(r.date, '12.12.2026 10:15');
});

test('напоминания: приходят один раз в окне времени', async () => {
  const db = createDb({ url: '', sqliteFile: ':memory:' });
  await migrate(db);
  await saveReminders(db, { userHash: 'u1', chatId: 777, enabled: true, tz: 'Asia/Tashkent', slots: [{ id: 'lunch', label: 'Обед', time: '13:00' }], meals: { '2026-12-12': { lunch: ['Плов'] } } });
  const sent = [];
  const send = async (chat, text) => sent.push({ chat, text });
  const at = new Date('2026-12-12T08:05:00Z'); // 13:05 в Ташкенте
  assert.equal(localParts('Asia/Tashkent', at).hm, '13:05');
  assert.equal(await tickReminders(db, send, at, silent), 1);
  assert.equal(await tickReminders(db, send, new Date('2026-12-12T08:06:00Z'), silent), 0);
  assert.match(sent[0].text, /Плов/);
  await saveReminders(db, { userHash: 'u1', enabled: false });
  assert.equal((await db('reminders').count({ n: '*' }).first()).n, 0);
  await db.destroy();
});

test('бот: Markdown → Telegram, /start, рецепт, пошагово, список покупок', async () => {
  const md = mdToTelegram('**Жирно** и [[recipe:plov]] <script>');
  assert.equal(md.html, '<b>Жирно</b> и «Плов по-ташкентски» &lt;script&gt;');
  assert.deepEqual(md.ids, ['plov']);

  const db = createDb({ url: '', sqliteFile: ':memory:' });
  await migrate(db);
  const sent = [];
  const fetchImpl = async (url, init) => { const body = JSON.parse(init.body); sent.push({ method: url.split('/').pop(), body }); return { json: async () => ({ ok: true, result: { message_id: 1 } }) }; };
  const bot = createBot({ db, config: { botToken: 'T', webappUrl: 'https://app.example/' }, ai: createAi({ env: {}, log: silent }), log: silent, fetchImpl });
  const msg = (text) => ({ message: { chat: { id: 5, type: 'private' }, text } });
  await bot.handle(msg('/start'));
  assert.match(sent.at(-1).body.text, /рецепт/);
  assert.equal(sent.at(-1).body.reply_markup.inline_keyboard[0][0].web_app.url, 'https://app.example/');
  await bot.handle({ callback_query: { id: 'c', data: 'r:plov', message: { chat: { id: 5 }, message_id: 9 } } });
  assert.match(sent.find((x) => x.method === 'sendMessage' && /Плов по-ташкентски/.test(x.body.text)).body.text, /Рис/);
  await bot.handle({ callback_query: { id: 'c', data: 'st:plov:1', message: { chat: { id: 5 }, message_id: 9 } } });
  assert.equal(sent.at(-1).method, 'editMessageText');
  assert.match(sent.at(-1).body.text, /Шаг 2 из/);
  await bot.handle(msg('/add молоко 1 л, хлеб'));
  const u = await db('bot_users').where({ chat_id: 5 }).first();
  assert.deepEqual(JSON.parse(u.shopping).map((x) => x.k), ['milk', 'bread']);
  await bot.handle(msg('есть яйца, помидоры и сыр'));
  assert.match(sent.at(-1).body.text, /Что можно приготовить/);
  await bot.handle(msg('как сделать мясо мягким?'));
  assert.match(sent.filter((x) => x.method === 'sendMessage').at(-1).body.text, /поперёк волокон/);
  await db.destroy();
});

test('API: повар, напоминания и чек', async () => {
  const BOT = '1:T';
  const db = createDb({ url: '', sqliteFile: ':memory:' });
  await migrate(db);
  const config = { botToken: BOT, initDataMaxAgeSec: 86400, allowAnonymousWrites: false, hashSalt: 's', corsOrigins: [], isProd: true, priceMaxAgeDays: 60, reportsPerUserPerDay: 5, chefPerUserPerDay: 2, serveWeb: false };
  const app = createApp({ db, config, log: silent, ai: createAi({ env: {}, log: silent }), fetchImpl: async () => ({ ok: false, status: 404, text: async () => '' }) });
  const init = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 99 }) }, BOT);
  await request(app).post('/api/chef').send({ messages: [{ role: 'user', content: 'x' }] }).expect(401);
  const r = await request(app).post('/api/chef').set('x-telegram-init-data', init).send({ messages: [{ role: 'user', content: 'сколько варить гречку' }] }).expect(200);
  assert.equal(r.body.fallback, true);
  assert.match(r.body.text, /15 мин/);
  await request(app).post('/api/chef').set('x-telegram-init-data', init).send({ messages: [{ role: 'user', content: 'y' }] }).expect(200);
  await request(app).post('/api/chef').set('x-telegram-init-data', init).send({ messages: [{ role: 'user', content: 'z' }] }).expect(429);
  await request(app).post('/api/plan/reminders').send({ enabled: true, slots: [] }).expect(401);
  await request(app).post('/api/plan/reminders').set('x-telegram-init-data', init).send({ enabled: true, tz: 'Asia/Tashkent', slots: [{ id: 'lunch', label: 'Обед', time: '13:00' }] }).expect(200);
  assert.equal((await db('reminders').first()).chat_id, 99);
  await request(app).post('/api/receipt/parse').send({ url: 'https://evil.example/check' }).expect(400);
  await request(app).post('/api/receipt/parse').send({ url: 'https://ofd.soliq.uz/check?t=1' }).expect(502);
  await db.destroy();
});
