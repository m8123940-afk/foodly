// ИИ-повар: чат, который понимает опечатки и разговорную речь, знает рецепты Foodly и ваши продукты.
import { icon } from '../icons.js';
import { esc, toast, topbar } from '../lib/ui.js';
import { renderMarkdown } from '../lib/markdown.js';
import { RECIPE_BY_ID } from '../shared/recipes.js';
import { get, chatPush, chatClear, subscribe, pantrySet, togglePantry } from '../lib/state.js';
import { api } from '../lib/api.js';
import { haptic, tg } from '../lib/tg.js';
import { localChef } from '../shared/chef-local.js';
import { dayItems } from './plan.js';
import { dayKey } from '../lib/state.js';
import { roundNut } from '../shared/nutrition.js';

const SUGGEST = [
  'Что приготовить из того, что есть дома?',
  'Как пожарить яйцо с жидким желтком?',
  'Чем заменить сметану?',
  'Быстрый ужин до 20 минут',
  'Сколько калорий в плове?',
  'Как сделать мясо мягким?',
];

export function render(el, { query }) {
  const ctxRecipe = RECIPE_BY_ID[query.get('r')] || null;
  let busy = false;

  el.innerHTML = `
    ${topbar('ИИ-повар', { actions: `<button class="icon-btn" data-clear aria-label="Очистить чат">${icon('trash-2', 20)}</button>` })}
    <div class="chat" aria-live="polite"></div>
    <form class="chat-input">
      ${ctxRecipe ? `<div class="chat-ctx">${icon('book-open', 14)}Про рецепт: ${esc(ctxRecipe.title)}</div>` : ''}
      <div class="chat-row">
        <button type="button" class="icon-btn mic" data-mic aria-label="Сказать голосом" ${('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? '' : 'hidden'}>${icon('mic', 20)}</button>
        <textarea rows="1" placeholder="Спросите что угодно о готовке…" maxlength="1500" aria-label="Сообщение"></textarea>
        <button type="submit" class="send" aria-label="Отправить">${icon('send', 20)}</button>
      </div>
    </form>`;
  document.body.classList.add('no-tabbar');
  const chat = el.querySelector('.chat');
  const form = el.querySelector('form');
  const ta = el.querySelector('textarea');

  function bubble(m) {
    return `<div class="msg ${m.role}">
      ${m.role === 'chef' ? `<div class="avatar">${icon('chef-hat', 18)}</div>` : ''}
      <div class="bubble">${m.role === 'chef' ? renderMarkdown(m.text) : `<p>${esc(m.text)}</p>`}
        ${m.via ? `<div class="via">${esc(m.via)}</div>` : ''}</div>
    </div>`;
  }
  function draw() {
    const msgs = get().chat;
    chat.innerHTML = `
      <div class="msg chef"><div class="avatar">${icon('chef-hat', 18)}</div><div class="bubble"><p>Привет! Я ИИ-повар Foodly. Спросите про рецепт, замену продукта, время варки или что приготовить из того, что есть. Можно с ошибками — я пойму.</p></div></div>
      ${msgs.map(bubble).join('')}
      ${busy ? `<div class="msg chef"><div class="avatar">${icon('chef-hat', 18)}</div><div class="bubble typing"><i></i><i></i><i></i></div></div>` : ''}
      ${!msgs.length && !busy ? `<div class="suggest-chips">${(ctxRecipe ? [`Как упростить «${ctxRecipe.title}»?`, 'Чем можно заменить ингредиенты?', 'Как сделать это блюдо полезнее?', 'С чем подать?'] : SUGGEST).map((s) => `<button class="chip sm" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}`;
    requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
  }

  function context() {
    const s = get();
    const today = dayItems(dayKey()).map((x) => ({ slot: x.slotLabel, title: x.title, kcal: Math.round(x.n.kcal * x.portion), status: x.status }));
    return {
      recipe: ctxRecipe?.id || null,
      pantry: s.pantry.slice(0, 60),
      settings: { noMeat: s.settings.noMeat, noFish: s.settings.noFish, noPork: s.settings.noPork, noAlcohol: s.settings.noAlcohol, exclude: s.settings.exclude },
      today,
      kcalTarget: s.plan.kcal,
    };
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    chatPush({ role: 'user', text });
    busy = true; draw(); haptic.tap();
    const history = get().chat.slice(-12).map((m) => ({ role: m.role === 'chef' ? 'assistant' : 'user', content: m.text }));
    try {
      const res = await api('/api/chef', { method: 'POST', body: { messages: history, context: context() }, timeout: 90000 });
      chatPush({ role: 'chef', text: res.text, via: res.fallback ? 'Ответ без ИИ: все ИИ-сервисы сейчас недоступны' : null });
      if (res.addPantry?.length) res.addPantry.forEach((k) => togglePantry(k, true));
    } catch (e) {
      // Нет связи с сервером — отвечаем локально по базе рецептов, честно помечая.
      const local = localChef(text, { pantry: pantrySet(), settings: get().settings, recipeId: ctxRecipe?.id });
      chatPush({ role: 'chef', text: local.text, via: `Ответ без ИИ (${e.code === 'network' || e.code === 'timeout' ? 'нет связи с сервером' : e.message})` });
    }
    busy = false; draw();
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); const v = ta.value; ta.value = ''; ta.style.height = ''; send(v); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
  el.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]'); if (q) { send(q.dataset.q); return; }
    if (e.target.closest('[data-clear]')) { chatClear(); toast('Чат очищен'); return; }
    if (e.target.closest('[data-mic]')) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SR(); rec.lang = 'ru-RU'; rec.interimResults = false;
      rec.onresult = (ev) => { ta.value = ev.results[0][0].transcript; ta.dispatchEvent(new Event('input')); };
      rec.onerror = () => toast('Не удалось распознать речь');
      rec.start(); toast('Говорите…');
    }
  });

  draw();
  const unsub = subscribe((k) => { if (k === 'chat' || k === '*') draw(); });
  return () => { unsub(); document.body.classList.remove('no-tabbar'); };
}
void tg;
