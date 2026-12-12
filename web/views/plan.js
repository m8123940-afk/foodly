// Рацион: приёмы пищи со своим временем, блюда на каждый, «съел / пропустил», разбор дня.
import { icon } from '../icons.js';
import { esc, toast, sheet, plural, debounce, mealImg, emptyState } from '../lib/ui.js';
import { RECIPES, RECIPE_BY_ID } from '../shared/recipes.js';
import { searchRecipes } from '../shared/search.js';
import { passesDiet } from '../shared/matching.js';
import { autoPlanDay } from '../shared/autoplan.js';
import { perServing, analyzeDay, healthScore, roundNut, DAILY, GRADE_TEXT } from '../shared/nutrition.js';
import { decodeChoices, encodeChoices } from './recipe.js';
import {
  get, dayKey, planDay, planAdd, planUpdate, planRemove, planSkipSlot, planCopyDay, planSettings, subscribe, addToShopping,
} from '../lib/state.js';
import { haptic } from '../lib/tg.js';
import { api } from '../lib/api.js';
import { renderMarkdown } from '../lib/markdown.js';

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const SLOT_HINT = { breakfast: 'breakfast', lunch: 'soup main salad', snack: 'snack dessert drink salad', dinner: 'main salad side' };

export function itemNutrition(it) {
  const r = RECIPE_BY_ID[it.rid];
  if (!r) return null;
  return perServing(r, typeof it.o === 'string' ? decodeChoices(it.o) : it.o || {});
}

export function dayItems(day, { onlyEaten = false } = {}) {
  const d = planDay(day);
  const out = [];
  for (const slot of get().plan.slots) {
    if (!slot.on || d[`_skip_${slot.id}`]) continue;
    (d[slot.id] || []).forEach((it, i) => {
      if (it.status === 'skipped') return;
      if (onlyEaten && it.status !== 'eaten') return;
      const n = itemNutrition(it);
      if (n) out.push({ slot: slot.id, slotLabel: slot.label, i, rid: it.rid, title: RECIPE_BY_ID[it.rid].title, portion: it.portion || 1, n, status: it.status });
    });
  }
  return out;
}

/** Шторка «Добавить в рацион» с экрана рецепта. */
export function openPlanPicker({ rid, choices = {}, servings = 1 }) {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const slots = get().plan.slots.filter((s) => s.on);
  const st = { day: dayKey(today), slot: guessSlot(RECIPE_BY_ID[rid], slots) };
  const s = sheet(`
    <div class="small muted" style="margin-bottom:8px">${esc(RECIPE_BY_ID[rid].title)}</div>
    <div class="day-strip">${days.map((d) => `<button class="day-btn" data-day="${dayKey(d)}"><span>${WD[d.getDay()]}</span><b>${d.getDate()}</b></button>`).join('')}</div>
    <div class="seg" style="margin:14px 0">${slots.map((x) => `<button class="seg-btn" data-slot="${x.id}">${esc(x.label)}<small>${x.time}</small></button>`).join('')}</div>
    <button class="btn btn-primary btn-block" data-add>${icon('calendar-plus', 18)}Добавить</button>`, { title: 'В рацион' });
  const paint = () => {
    s.root.querySelectorAll('[data-day]').forEach((b) => b.classList.toggle('on', b.dataset.day === st.day));
    s.root.querySelectorAll('[data-slot]').forEach((b) => b.classList.toggle('on', b.dataset.slot === st.slot));
  };
  s.root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-day]'); if (d) { st.day = d.dataset.day; paint(); return; }
    const sl = e.target.closest('[data-slot]'); if (sl) { st.slot = sl.dataset.slot; paint(); return; }
    if (e.target.closest('[data-add]')) {
      planAdd(st.day, st.slot, { rid, o: encodeChoices(choices), portion: Math.round(servings * 4) / 4 || 1 });
      haptic.ok(); s.close();
      toast('Добавлено в рацион', { action: { label: 'Открыть', onClick: () => { location.hash = `#/plan?d=${st.day}`; } } });
    }
  });
  paint();
}

function guessSlot(r, slots) {
  const h = new Date().getHours();
  const want = r?.cat === 'breakfast' ? 'breakfast' : r?.cat === 'dessert' || r?.cat === 'snack' || r?.cat === 'drink' ? 'snack' : h < 15 ? 'lunch' : 'dinner';
  return (slots.find((s) => s.id === want) || slots[0])?.id;
}

function openRecipeSearch(slot, onPick) {
  const settings = get().settings;
  const pool = RECIPES.filter((r) => passesDiet(r, settings));
  const s = sheet(`
    <label class="search">${icon('search', 20)}<input type="search" placeholder="Блюдо, продукт или кухня" autocomplete="off"></label>
    <div class="pick-list"></div>`, { title: `Добавить: ${slot.label.toLowerCase()}` });
  const list = s.root.querySelector('.pick-list');
  const input = s.root.querySelector('input');
  const draw = () => {
    const q = input.value.trim();
    let res = q ? searchRecipes(pool, q) : pool.filter((r) => (SLOT_HINT[slot.id] || '').includes(r.cat)).sort((a, b) => (b.popular - a.popular) || (a.time - b.time));
    res = res.slice(0, 40);
    list.innerHTML = res.length ? res.map((r) => `<button class="pick" data-rid="${r.id}">
      <span class="pick-img">${mealImg(r, '', 'small')}</span>
      <span class="pick-body"><b>${esc(r.title)}</b><small>${r.nu.kcal} ккал · ${r.time} мин · ${esc(r.cuisine)}</small></span>
      ${r.hs ? `<i class="grade-dot grade-${r.hs}">${r.hs}</i>` : ''}</button>`).join('') : '<p class="muted small" style="padding:16px 0">Ничего не нашлось — попробуйте другое слово.</p>';
  };
  input.addEventListener('input', debounce(draw, 150));
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-rid]'); if (b) { onPick(b.dataset.rid); s.close(); } });
  draw();
}

export function render(el, { query, nav }) {
  const st = { day: query.get('d') || dayKey(), aiText: '', aiBusy: false };

  function header() {
    const base = new Date(`${st.day}T12:00:00`);
    const days = Array.from({ length: 7 }, (_, i) => addDays(base, i - 3));
    const today = dayKey();
    return `
      <div class="page-head" style="padding-top:16px;display:flex;justify-content:space-between;align-items:center">
        <h1 class="title-serif">Рацион</h1>
        <button class="icon-btn" data-settings aria-label="Настроить приёмы пищи">${icon('settings', 20)}</button>
      </div>
      <div class="day-strip pad" role="tablist">${days.map((d) => { const k = dayKey(d); return `<button class="day-btn ${k === st.day ? 'on' : ''} ${k === today ? 'today' : ''}" data-day="${k}" role="tab" aria-selected="${k === st.day}"><span>${WD[d.getDay()]}</span><b>${d.getDate()}</b>${Object.keys(planDay(k)).some((x) => !x.startsWith('_')) ? '<i></i>' : ''}</button>`; }).join('')}</div>`;
  }

  function slotBlock(slot, d) {
    const skipped = !!d[`_skip_${slot.id}`];
    const items = d[slot.id] || [];
    const kcal = items.filter((x) => x.status !== 'skipped').reduce((a, it) => a + (itemNutrition(it)?.kcal || 0) * (it.portion || 1), 0);
    return `<section class="slot ${skipped ? 'skipped' : ''}">
      <header class="slot-head">
        <div><h3>${esc(slot.label)}</h3><button class="slot-time" data-time="${slot.id}" aria-label="Время: ${slot.time}">${icon('clock', 13)}${slot.time}</button></div>
        <div class="slot-tools">
          ${!skipped && kcal ? `<span class="small muted">${Math.round(kcal)} ккал</span>` : ''}
          <button class="btn btn-ghost btn-sm" data-skip="${slot.id}" aria-pressed="${skipped}">${skipped ? 'Вернуть' : 'Не ем'}</button>
        </div>
      </header>
      ${skipped ? '<p class="small muted slot-empty">Пропускаете этот приём пищи — он не учитывается в итогах.</p>' : `
      ${items.map((it, i) => {
        const r = RECIPE_BY_ID[it.rid]; if (!r) return '';
        const n = itemNutrition(it);
        return `<div class="meal ${it.status}" data-slot="${slot.id}" data-i="${i}">
          <a class="meal-img" href="#/recipe/${r.id}${it.o ? `?o=${encodeURIComponent(it.o)}` : ''}">${mealImg(r, '', 'small')}</a>
          <div class="meal-body">
            <a class="meal-title" href="#/recipe/${r.id}${it.o ? `?o=${encodeURIComponent(it.o)}` : ''}">${esc(r.title)}</a>
            <div class="small muted">${Math.round(n.kcal * (it.portion || 1))} ккал · Б ${Math.round(n.p * (it.portion || 1))} · Ж ${Math.round(n.f * (it.portion || 1))} · У ${Math.round(n.c * (it.portion || 1))}</div>
            <div class="meal-tools">
              <button class="mini ${it.status === 'eaten' ? 'on' : ''}" data-eaten aria-pressed="${it.status === 'eaten'}">${icon('check', 14)}Съел</button>
              <button class="mini ${it.status === 'skipped' ? 'on warn' : ''}" data-skipped aria-pressed="${it.status === 'skipped'}">${icon('x', 14)}Пропустил</button>
              <span class="portion"><button data-portion="-0.25" aria-label="Меньше">−</button><b>${String(it.portion || 1).replace('.', ',')}</b><button data-portion="0.25" aria-label="Больше">+</button></span>
              <button class="mini" data-del aria-label="Убрать">${icon('trash-2', 14)}</button>
            </div>
          </div>
        </div>`;
      }).join('')}
      <button class="add-meal" data-add="${slot.id}">${icon('plus', 16)}Добавить блюдо</button>`}
    </section>`;
  }

  function summary() {
    const items = dayItems(st.day);
    const target = { ...DAILY, kcal: get().plan.kcal || DAILY.kcal };
    if (!items.length) return `<section class="auto-cta">
      <div class="auto-ic">${icon('sparkles', 22)}</div>
      <div><b>Собрать день за меня</b><p class="small muted">Подберу завтрак, обед и ужин под ${get().plan.kcal || 2000} ккал с учётом ваших ограничений — без повторов с соседними днями.</p></div>
      <button class="btn btn-primary btn-sm" data-auto>${icon('dices', 16)}Собрать</button>
    </section>`;
    const a = analyzeDay(items, target);
    const pct = (v, t) => Math.min(100, Math.round((v / t) * 100));
    const bar = (label, v, t, unit) => `<div class="macro"><div class="macro-top"><span>${label}</span><b>${Math.round(v)} / ${t} ${unit}</b></div><div class="bar"><i style="width:${pct(v, t)}%"></i></div></div>`;
    const best = a.ranked[0]; const worst = a.ranked[a.ranked.length - 1];
    return `<section class="day-sum">
      <h2 class="h2">Итог дня</h2>
      <div class="ring-row">
        <div class="ring" style="--p:${pct(a.sum.kcal, target.kcal)}"><b>${Math.round(a.sum.kcal)}</b><span>из ${target.kcal} ккал</span></div>
        <div class="macros">${bar('Белки', a.sum.p, target.p, 'г')}${bar('Жиры', a.sum.f, target.f, 'г')}${bar('Углеводы', a.sum.c, target.c, 'г')}${bar('Клетчатка', a.sum.fib, target.fib, 'г')}</div>
      </div>
      <ul class="tips">${a.tips.map((t) => `<li class="tip ${t.kind}">${icon(t.kind === 'warn' ? 'alert-circle' : t.kind === 'add' ? 'plus' : t.kind === 'ok' ? 'check-circle-2' : 'info', 16)}<span>${esc(t.text)}</span></li>`).join('')}</ul>
      ${a.ranked.length > 1 ? `<div class="bw">
        <div class="bw-card good"><small>Полезнее всего</small><b>${esc(best.title)}</b><span>${best.hs ? `${best.hs.grade} · ${GRADE_TEXT[best.hs.grade]}` : ''}</span></div>
        <div class="bw-card bad"><small>Тяжелее всего</small><b>${esc(worst.title)}</b><span>${worst.hs ? `${worst.hs.grade} · ${GRADE_TEXT[worst.hs.grade]}` : ''}</span></div>
      </div>` : ''}
      <div class="ai-box">
        <button class="btn btn-soft btn-block" data-ai ${st.aiBusy ? 'disabled' : ''}>${icon('sparkles', 18)}${st.aiBusy ? 'Повар думает…' : 'Разбор от ИИ-повара'}</button>
        ${st.aiText ? `<div class="ai-text md">${renderMarkdown(st.aiText)}</div>` : ''}
      </div>
      <div class="row-btns">
        <button class="btn btn-ghost btn-sm" data-shop>${icon('shopping-cart', 16)}Продукты дня в покупки</button>
        <button class="btn btn-ghost btn-sm" data-repeat>${icon('rotate-ccw', 16)}Повторить на неделю</button>
        <button class="btn btn-ghost btn-sm" data-auto>${icon('dices', 16)}Подобрать заново</button>
      </div>
      <p class="tiny muted">Оценка по справочным данным и рекомендациям ВОЗ для взрослых. Это не медицинская рекомендация: при заболеваниях и особых диетах ориентируйтесь на врача.</p>
    </section>`;
  }

  function draw() {
    const d = planDay(st.day);
    const slots = get().plan.slots.filter((s) => s.on);
    const any = slots.some((s) => (d[s.id] || []).length);
    el.innerHTML = `${header()}
      ${!any ? `<div class="note" style="margin-top:12px">${icon('info', 16)}<span>Добавьте блюда на завтрак, обед и ужин — посчитаем калории и подскажем, что добавить или убрать. Время приёмов пищи меняется нажатием на часы.</span></div>` : ''}
      <div class="slots">${slots.map((s) => slotBlock(s, d)).join('')}</div>
      ${summary()}
      <div style="height:24px"></div>`;
    history.replaceState(null, '', `#/plan?d=${st.day}`);
  }

  function openSettings() {
    const p = get().plan;
    const s = sheet(`
      <div class="form">
        ${p.slots.map((x) => `<div class="slot-set">
          <button class="switch" role="switch" aria-checked="${x.on}" data-on="${x.id}" aria-label="${esc(x.label)}"></button>
          <input class="input" data-label="${x.id}" value="${esc(x.label)}" maxlength="20" aria-label="Название">
          <input class="input time" type="time" data-t="${x.id}" value="${x.time}" aria-label="Время">
        </div>`).join('')}
        <label class="field"><span>Цель калорий в день</span><input class="input" type="number" min="1000" max="5000" step="50" data-kcal value="${p.kcal}"></label>
        <div class="switch-row"><div><div class="t">Напоминания в Telegram</div><div class="d">Бот напишет в чат перед каждым приёмом пищи.</div></div>
          <button class="switch" role="switch" aria-checked="${p.remind}" data-remind></button></div>
        <button class="btn btn-primary btn-block" data-save>Сохранить</button>
      </div>`, { title: 'Приёмы пищи' });
    s.root.addEventListener('click', async (e) => {
      const sw = e.target.closest('.switch'); if (sw && !e.target.closest('[data-save]')) { sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true'); return; }
      if (!e.target.closest('[data-save]')) return;
      const slots = p.slots.map((x) => ({
        ...x,
        on: s.root.querySelector(`[data-on="${x.id}"]`).getAttribute('aria-checked') === 'true',
        label: s.root.querySelector(`[data-label="${x.id}"]`).value.trim() || x.label,
        time: s.root.querySelector(`[data-t="${x.id}"]`).value || x.time,
      }));
      const kcal = Math.min(5000, Math.max(1000, Number(s.root.querySelector('[data-kcal]').value) || 2000));
      const remind = s.root.querySelector('[data-remind]').getAttribute('aria-checked') === 'true';
      planSettings({ slots, kcal, remind });
      s.close(); haptic.ok();
      syncReminders();
    });
  }

  el.addEventListener('click', async (e) => {
    const t = e.target;
    const day = t.closest('[data-day]'); if (day) { st.day = day.dataset.day; st.aiText = ''; haptic.tap(); draw(); return; }
    if (t.closest('[data-settings]') || t.closest('[data-time]')) { openSettings(); return; }
    const sk = t.closest('[data-skip]'); if (sk) { planSkipSlot(st.day, sk.dataset.skip, !planDay(st.day)[`_skip_${sk.dataset.skip}`]); haptic.tap(); return; }
    const add = t.closest('[data-add]');
    if (add) { const slot = get().plan.slots.find((x) => x.id === add.dataset.add); openRecipeSearch(slot, (rid) => { planAdd(st.day, slot.id, { rid }); haptic.ok(); }); return; }
    const meal = t.closest('.meal');
    if (meal) {
      const slot = meal.dataset.slot; const i = Number(meal.dataset.i); const it = planDay(st.day)[slot][i];
      if (t.closest('[data-eaten]')) { planUpdate(st.day, slot, i, { status: it.status === 'eaten' ? 'plan' : 'eaten' }); haptic.tap(); return; }
      if (t.closest('[data-skipped]')) { planUpdate(st.day, slot, i, { status: it.status === 'skipped' ? 'plan' : 'skipped' }); haptic.tap(); return; }
      const pb = t.closest('[data-portion]'); if (pb) { planUpdate(st.day, slot, i, { portion: Math.min(4, Math.max(0.25, (it.portion || 1) + Number(pb.dataset.portion))) }); return; }
      if (t.closest('[data-del]')) { planRemove(st.day, slot, i); return; }
    }
    if (t.closest('[data-shop]')) {
      const items = dayItems(st.day);
      let n = 0;
      for (const it of items) {
        const r = RECIPE_BY_ID[it.rid];
        const want = r.ingredients.filter((x) => !x.opt && !x.when && x.u !== 'taste');
        addToShopping(want.map((x) => ({ k: x.k, q: x.q ? (x.q / r.servings) * it.portion : null, u: x.u })), `${r.id}@${st.day}`);
        n += want.length;
      }
      toast(`Продукты на день добавлены в покупки (${n})`, { action: { label: 'Открыть', onClick: () => nav('shopping') } });
      return;
    }
    if (t.closest('[data-auto]')) {
      const p = get().plan;
      const avoid = new Set();
      const base = new Date(`${st.day}T12:00:00`);
      for (let i = -3; i <= 3; i++) if (i) { const dd = planDay(dayKey(addDays(base, i))); Object.entries(dd).forEach(([k, v]) => { if (!k.startsWith('_')) v.forEach((x) => avoid.add(x.rid)); }); }
      const cur = planDay(st.day);
      Object.entries(cur).forEach(([k, v]) => { if (!k.startsWith('_')) v.forEach((x) => avoid.add(x.rid)); });
      const plan = autoPlanDay({ recipes: RECIPES, slots: p.slots.filter((x) => x.on && !cur[`_skip_${x.id}`]), kcal: p.kcal || 2000, settings: get().settings, avoid, seed: `${st.day}-${Date.now()}` });
      for (const sl of p.slots) (cur[sl.id] || []).forEach(() => planRemove(st.day, sl.id, 0));
      let n = 0;
      for (const [slot, ids] of Object.entries(plan)) for (const rid of ids) { planAdd(st.day, slot, { rid }); n++; }
      haptic.success?.();
      toast(n ? `Подобрано ${n} ${plural(n, ['блюдо', 'блюда', 'блюд'])} под ${p.kcal || 2000} ккал. Меняйте как хотите.` : 'Не нашлось подходящих блюд — проверьте ограничения в настройках');
      return;
    }
    if (t.closest('[data-repeat]')) {
      const base = new Date(`${st.day}T12:00:00`);
      planCopyDay(st.day, Array.from({ length: 6 }, (_, i) => dayKey(addDays(base, i + 1))));
      toast('Меню скопировано на следующие 6 дней'); return;
    }
    if (t.closest('[data-ai]')) {
      st.aiBusy = true; draw();
      try {
        const items = dayItems(st.day).map((x) => ({ slot: x.slotLabel, title: x.title, portion: x.portion, status: x.status, n: roundNut(x.n), hs: healthScore(x.n)?.grade }));
        const res = await api('/api/chef/analyze-day', { method: 'POST', body: { items, target: get().plan.kcal, settings: get().settings }, timeout: 90000 });
        st.aiText = res.text;
      } catch (err) {
        st.aiText = `Не получилось получить ответ ИИ: ${err.message} Подсказки выше посчитаны без ИИ и остаются верными.`;
      }
      st.aiBusy = false; draw();
    }
  });

  draw();
  return subscribe((k) => { if (k === 'plan' || k === '*') draw(); });
}

/** Отправляет на сервер расписание напоминаний (только время и названия блюд на сегодня/завтра). */
export async function syncReminders() {
  const p = get().plan;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tashkent';
  const days = [dayKey(), dayKey(addDays(new Date(), 1))];
  const meals = {};
  for (const d of days) {
    const day = planDay(d);
    meals[d] = Object.fromEntries(p.slots.filter((s) => s.on && !day[`_skip_${s.id}`]).map((s) => [s.id, (day[s.id] || []).filter((x) => x.status !== 'skipped').map((x) => RECIPE_BY_ID[x.rid]?.title).filter(Boolean).slice(0, 3)]));
  }
  try {
    await api('/api/plan/reminders', { method: 'POST', body: { enabled: p.remind, tz, slots: p.slots.filter((s) => s.on).map(({ id, label, time }) => ({ id, label, time })), meals } });
    if (p.remind) toast('Напоминания включены: бот напишет в Telegram');
  } catch (e) {
    if (p.remind) toast(e.status === 401 ? 'Напоминания работают, когда приложение открыто из Telegram' : `Не удалось включить напоминания: ${e.message}`);
  }
}
