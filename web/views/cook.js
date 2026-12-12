// Режим готовки: шаг за шагом, 3D-сцена действия, таймер, озвучка, голосовые команды, экран не гаснет.
import { icon } from '../icons.js';
import { esc, toast } from '../lib/ui.js';
import { RECIPE_BY_ID, loadRecipe } from '../shared/recipes.js';
import { ING } from '../shared/ingredients.js';
import { resolve } from '../shared/variants.js';
import { scale, formatQty } from '../shared/units.js';
import { decodeChoices } from './recipe.js';
import { haptic } from '../lib/tg.js';
import { startTimer, timers, onTimers } from '../lib/timer.js';
import { pushHistory } from '../lib/state.js';

const ACTION_LABEL = { chop: 'Нарезка', fry: 'Жарка', boil: 'Варка', simmer: 'Томление', bake: 'Духовка', mix: 'Смешивание', rest: 'Пауза', serve: 'Подача', prep: 'Подготовка', pour: 'Вливаем', blend: 'Блендер', grill: 'Гриль', knead: 'Замес', roll: 'Раскатка', season: 'Специи', shake: 'Шейкер', grate: 'Тёрка' };

function stepIngredients(step, ings) {
  const t = step.t.toLowerCase();
  return ings.filter((x) => {
    const ing = ING[x.k];
    const names = [ing.name, ...(ing.syn || [])].map((s) => s.toLowerCase().split(/[\s(]/)[0]).filter((s) => s.length >= 3);
    return names.some((n) => t.includes(n.slice(0, Math.max(4, n.length - 2))));
  });
}

export function render(el, { params, query, back }) {
  const base = RECIPE_BY_ID[params[0]];
  if (!base) { el.innerHTML = '<div class="empty"><h3>Рецепт не найден</h3></div>'; return; }
  document.body.classList.add('no-tabbar', 'cook-mode');
  el.innerHTML = `<div class="cook"><div class="cook-loading">${icon('chef-hat', 32)}<p>Готовим кухню…</p></div></div>`;
  let cleanup = () => {};
  let alive = true;
  const fail = (text) => { if (alive) el.querySelector('.cook').innerHTML = `<div class="cook-loading">${icon('alert-circle', 32)}<p>${text}</p><button class="btn btn-primary" onclick="location.reload()">Повторить</button></div>`; };
  loadRecipe(base.id).then((r) => {
    if (!alive) return;
    try { cleanup = mount(el.querySelector('.cook'), r, { query, back }) || (() => {}); } catch (e) { console.error('cook mount', e); fail('Ошибка приложения при запуске готовки.'); }
  }).catch((e) => { console.error('cook load', e); fail(navigator.onLine === false ? 'Нет интернета.' : 'Не удалось загрузить рецепт с сервера.'); });
  return () => { alive = false; cleanup(); document.body.classList.remove('no-tabbar', 'cook-mode'); };
}

function mount(root, r, { query, back }) {
  pushHistory(r.id);
  const choices = decodeChoices(query.get('o'));
  const servings = Number(query.get('s')) || r.servings;
  const v = resolve(r, choices);
  const steps = v.steps;
  const factor = servings / r.servings;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const st = { i: Math.min(steps.length - 1, Number(query.get('step')) || 0), speak: false, listen: false, kitchen: null, mode3d: true };
  const actionOf = (s) => s.__a || (s.__a = null);

  root.innerHTML = `
    <header class="cook-top">
      <button class="icon-btn dark" data-exit aria-label="Выйти из режима готовки">${icon('x', 22)}</button>
      <div class="cook-progress" aria-hidden="true">${steps.map((_, i) => `<i data-p="${i}"></i>`).join('')}</div>
      <button class="icon-btn dark" data-speak aria-pressed="false" aria-label="Читать шаги вслух">${icon('volume-2', 20)}</button>
    </header>
    <div class="stage">
      <canvas class="stage-3d" aria-label="Анимация шага"></canvas>
      <div class="stage-2d" hidden aria-hidden="true"></div>
      <div class="stage-chip"></div>
      <button class="stage-full-btn" data-full aria-pressed="false" aria-label="На весь экран">${icon('maximize', 18)}</button>
      <div class="stage-hint">${icon('rotate-3d', 14)}Пальцем — повернуть, двумя — приблизить</div>
      <div class="stage-ings" aria-hidden="true"></div>
    </div>
    <section class="cook-card" aria-live="polite">
      <div class="cook-step-no"></div>
      <p class="cook-text"></p>
      <div class="cook-ings"></div>
      <div class="cook-timer"></div>
    </section>
    <nav class="cook-nav">
      <button class="btn btn-ghost dark" data-prev>${icon('chevron-left', 20)}Назад</button>
      <button class="icon-btn dark" data-mic aria-pressed="false" aria-label="Голосовые команды" ${('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? '' : 'hidden'}>${icon('mic', 20)}</button>
      <button class="btn btn-primary" data-next></button>
    </nav>`;

  const canvas = root.querySelector('.stage-3d');
  const stage2d = root.querySelector('.stage-2d');
  // 3D грузим лениво; без WebGL — 2D-анимация на CSS
  const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
  if (gl) {
    import('../lib/kitchen3d.js').then(({ createKitchen, detectAction }) => {
      if (!root.isConnected) return;
      steps.forEach((s) => { s.__a = detectAction(s.t); });
      st.kitchen = createKitchen(canvas, { reducedMotion: reduced, recipe: { ...r, ingredients: v.ingredients } });
      draw();
    }).catch((e) => { console.error(e); use2d(); });
  } else use2d();
  function use2d() {
    st.mode3d = false; canvas.hidden = true; stage2d.hidden = false; root.querySelector('.stage-hint').hidden = true;
    import('../lib/kitchen3d.js').then(({ detectAction }) => { steps.forEach((s) => { s.__a = detectAction(s.t); }); draw(); }).catch(() => draw());
  }

  // Экран не гаснет, пока открыт режим готовки
  let wake = null;
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* не поддерживается */ } };
  lock();
  const onVis = () => { if (!document.hidden) lock(); };
  document.addEventListener('visibilitychange', onVis);

  function speak(text) {
    if (!st.speak || !window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; u.rate = 1;
    const voice = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('ru')); if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }

  function timerFor(i) {
    const label = `${r.title}: шаг ${i + 1}`;
    return timers().find((t) => t.label === label);
  }

  function draw() {
    const s = steps[st.i];
    const a = actionOf(s) || 'prep';
    root.querySelectorAll('[data-p]').forEach((p, i) => { p.className = i < st.i ? 'done' : i === st.i ? 'on' : ''; });
    root.querySelector('.cook-step-no').textContent = `Шаг ${st.i + 1} из ${steps.length}`;
    root.querySelector('.cook-text').textContent = s.t;
    root.querySelector('.stage-chip').innerHTML = `${icon({ chop: 'utensils', fry: 'flame', boil: 'soup', simmer: 'cooking-pot', bake: 'flame', mix: 'refresh-cw', rest: 'clock', serve: 'sparkles', prep: 'list', pour: 'glass-water', blend: 'blend', grill: 'flame', knead: 'wheat', roll: 'wheat', season: 'sparkles', shake: 'martini', grate: 'utensils' }[a] || 'list', 14)}${ACTION_LABEL[a]}`;
    const ings = stepIngredients(s, v.ingredients);
    root.querySelector('.cook-ings').innerHTML = ings.map((x) => `<span class="ing-pill">${esc(ING[x.k].name)}${x.u !== 'taste' && x.q != null ? ` · ${formatQty(scale(x.q, x.u, factor), x.u)}` : ''}</span>`).join('');
    drawTimer();
    const last = st.i === steps.length - 1;
    root.querySelector('[data-next]').innerHTML = last ? `${icon('check', 20)}Готово` : `Дальше${icon('chevron-right', 20)}`;
    root.querySelector('[data-prev]').disabled = st.i === 0;
    // если в тексте шага продуктов нет — в посуде остаётся то, что положили на прошлых шагах
    let sceneIngs = ings;
    for (let j = st.i - 1; !sceneIngs.length && j >= 0; j--) sceneIngs = stepIngredients(steps[j], v.ingredients);
    if (st.kitchen) st.kitchen.setStep({ action: a, ings: sceneIngs.map((x) => x.k) });
    root.querySelector('.stage-ings').innerHTML = ings.slice(0, 4).map((x) => `<span>${esc(ING[x.k].name)}</span>`).join('');
    if (!st.mode3d) stage2d.className = `stage-2d anim-${a}`;
    history.replaceState(null, '', `#/cook/${r.id}?s=${servings}&o=${encodeURIComponent(query.get('o') || '')}&step=${st.i}`);
  }

  function drawTimer() {
    const s = steps[st.i];
    const box = root.querySelector('.cook-timer');
    if (!s.min) { box.innerHTML = ''; box.dataset.key = ''; return; }
    const t = timerFor(st.i);
    if (!t) {
      const key = `start:${st.i}`;
      if (box.dataset.key !== key) { box.dataset.key = key; box.innerHTML = `<button class="timer-big" data-start>${icon('timer', 22)}<span>Запустить таймер · ${String(s.min).replace('.', ',')} мин</span></button>`; }
      return;
    }
    box.dataset.key = 'run';
    const total = s.min * 60000; const left = Math.max(0, t.end - Date.now()); const p = 1 - left / total;
    const sec = Math.ceil(left / 1000);
    box.innerHTML = `<div class="timer-ring ${t.finished ? 'done' : ''}" style="--p:${Math.min(1, p)}">
      <b>${t.finished ? 'Готово!' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`}</b><span>${t.finished ? 'время вышло' : 'осталось'}</span></div>`;
    st.kitchen?.setProgress(p);
  }
  const tick = setInterval(() => { if (steps[st.i]?.min && timerFor(st.i)) drawTimer(); }, 500);
  const unTimers = onTimers(() => drawTimer());

  function go(d) {
    const n = st.i + d;
    if (n < 0) return;
    if (n >= steps.length) { finish(); return; }
    st.i = n; haptic.tap(); draw(); speak(steps[st.i].t);
  }
  function finish() {
    haptic.ok();
    root.querySelector('.cook-card').innerHTML = `<div class="cook-done">${icon('party-popper', 40)}<h2>Готово! Приятного аппетита</h2><p>«${esc(r.title)}» приготовлено.</p>
      <div class="row-btns"><a class="btn btn-primary" href="#/recipe/${r.id}">К рецепту</a><a class="btn btn-ghost dark" href="#/plan">Отметить в рационе</a></div></div>`;
    root.querySelector('.cook-nav').hidden = true;
    st.kitchen?.setStep({ action: 'serve', ings: [] });
    root.querySelector('.stage-chip').innerHTML = `${icon('sparkles', 14)}Подача`;
    root.querySelector('.stage-ings').innerHTML = '';
  }
  // Полный экран: сцена на весь экран, шаг — поверх снизу
  function toggleFull(force) {
    const on = force ?? !root.classList.contains('full');
    root.classList.toggle('full', on);
    const b = root.querySelector('[data-full]'); b.setAttribute('aria-pressed', on); b.innerHTML = icon(on ? 'minimize' : 'maximize', 18);
    const tg = window.Telegram?.WebApp;
    try {
      if (on) { if (tg?.requestFullscreen && tg.isVersionAtLeast?.('8.0')) tg.requestFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
      else if (tg?.exitFullscreen && tg.isFullscreen) tg.exitFullscreen(); else if (document.fullscreenElement) document.exitFullscreen?.();
    } catch { /* не поддерживается — остаётся просто растянутая сцена */ }
    setTimeout(() => st.kitchen?.resize?.(), 60);
    haptic.tap();
  }

  // Голосовые команды
  let rec = null;
  function toggleListen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (rec) { rec.onend = null; rec.stop(); rec = null; st.listen = false; root.querySelector('[data-mic]').setAttribute('aria-pressed', 'false'); return; }
    rec = new SR(); rec.lang = 'ru-RU'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[e.results.length - 1][0].transcript.toLowerCase();
      if (/дальше|следующ|далее|вперёд|вперед|keyingi/.test(said)) go(1);
      else if (/назад|предыдущ|orqaga/.test(said)) go(-1);
      else if (/таймер|засеки|timer/.test(said)) root.querySelector('[data-start]')?.click();
      else if (/повтор|прочитай|ещё раз/.test(said)) { const was = st.speak; st.speak = true; speak(steps[st.i].t); st.speak = was; }
    };
    rec.onend = () => { if (rec) try { rec.start(); } catch { /* */ } };
    rec.onerror = (e) => { if (e.error === 'not-allowed') { toast('Нет доступа к микрофону'); rec = null; } };
    try { rec.start(); st.listen = true; root.querySelector('[data-mic]').setAttribute('aria-pressed', 'true'); toast('Скажите «дальше», «назад», «таймер» или «повтори»'); } catch { /* */ }
  }

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) return go(1);
    if (e.target.closest('[data-prev]')) return go(-1);
    if (e.target.closest('[data-exit]')) return back();
    if (e.target.closest('[data-mic]')) return toggleListen();
    if (e.target.closest('[data-full]')) return toggleFull();
    if (e.target.closest('[data-speak]')) {
      st.speak = !st.speak; e.target.closest('[data-speak]').setAttribute('aria-pressed', st.speak);
      if (st.speak) speak(steps[st.i].t); else speechSynthesis?.cancel();
      toast(st.speak ? 'Буду читать шаги вслух' : 'Озвучка выключена'); return;
    }
    if (e.target.closest('[data-start]')) { startTimer(steps[st.i].min, `${r.title}: шаг ${st.i + 1}`); drawTimer(); }
  });
  // Свайпы по карточке шага
  let sx = null;
  const card = root.querySelector('.cook-card');
  card.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  card.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); sx = null; });
  const onKey = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'f') toggleFull(); if (e.key === 'Escape' && root.classList.contains('full')) toggleFull(false); };
  document.addEventListener('keydown', onKey);

  draw();
  return () => {
    clearInterval(tick); unTimers(); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis);
    try { wake?.release(); } catch { /* */ }
    if (rec) { rec.onend = null; rec.stop(); }
    window.speechSynthesis?.cancel();
    st.kitchen?.dispose();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
}
