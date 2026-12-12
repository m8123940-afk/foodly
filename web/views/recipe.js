// Страница рецепта: варианты блюда, порции, КБЖУ, ингредиенты («есть дома»), шаги с таймерами.
import { icon } from '../icons.js';
import { esc, mealImg, ingImg, toast, topbar, plural, emptyState } from '../lib/ui.js';
import { RECIPES, RECIPE_BY_ID, DIFFICULTY, COST_LABEL, RECIPE_CATEGORIES, loadRecipe } from '../shared/recipes.js';
import { pairDrinks } from '../shared/pairing.js';
import { ING, SUBSTITUTES } from '../shared/ingredients.js';
import { analyzeRecipe } from '../shared/matching.js';
import { scale, formatQty } from '../shared/units.js';
import { resolve, defaultChoices } from '../shared/variants.js';
import { perServing, roundNut, healthScore, GRADE_TEXT } from '../shared/nutrition.js';
import {
  get, pantrySet, staplesSet, togglePantry, toggleFavorite, isFavorite, pushHistory, addToShopping, subscribe,
} from '../lib/state.js';
import { haptic, shareText } from '../lib/tg.js';
import { startTimer } from '../lib/timer.js';
import { openPlanPicker } from './plan.js';

export const encodeChoices = (c) => Object.entries(c).map(([k, v]) => `${k}:${v}`).join(',');
export const decodeChoices = (s) => Object.fromEntries(String(s || '').split(',').filter(Boolean).map((x) => x.split(':')));
export const unitWord = (r, n) => (r.unit ? plural(n, r.unit) : plural(n, ['порция', 'порции', 'порций']));

export function nutritionCard(n, { title = 'На одну порцию' } = {}) {
  const rn = roundNut(n);
  const hs = healthScore(n);
  return `<div class="nut-card">
    <div class="nut-top">
      <div><div class="nut-kcal">${rn.kcal}<span> ккал</span></div><div class="small muted">${esc(title)} · ~${rn.g} г</div></div>
      ${hs ? `<div class="grade grade-${hs.grade}" title="Упрощённая оценка в духе Nutri-Score"><b>${hs.grade}</b><span>${GRADE_TEXT[hs.grade]}</span></div>` : ''}
    </div>
    <div class="nut-row">
      <div><b>${rn.p}</b><span>белки, г</span></div>
      <div><b>${rn.f}</b><span>жиры, г</span></div>
      <div><b>${rn.c}</b><span>углев., г</span></div>
      <div><b>${String(rn.fib).replace('.', ',')}</b><span>клетч., г</span></div>
      <div><b>${String(rn.salt).replace('.', ',')}</b><span>соль, г</span></div>
    </div>
    <p class="tiny muted">Оценка по справочному составу продуктов, без учёта потерь при готовке.</p>
  </div>`;
}

export function render(el, { params, query, nav }) {
  const base = RECIPE_BY_ID[params[0]];
  if (!base) {
    el.innerHTML = topbar('') + emptyState({ ic: 'book-open', title: 'Рецепт не найден', text: 'Возможно, ссылка устарела.', actions: '<a class="btn btn-primary" href="#/recipes">Все рецепты</a>' });
    return;
  }
  el.innerHTML = `${topbar(base.title)}<div class="recipe-hero">${mealImg(base, '', 'large', true)}</div>
    <div class="pad"><div class="skeleton" style="height:28px;width:70%;margin:18px 0 10px"></div><div class="skeleton" style="height:16px;width:50%"></div></div>`;
  let alive = true;
  let unsub = null;
  const fail = (ic, title, text) => {
    if (!alive) return;
    el.innerHTML = topbar(base.title) + emptyState({ ic, title, text, actions: '<button class="btn btn-primary" onclick="location.reload()">Повторить</button>' });
  };
  loadRecipe(base.id).then((r) => {
    if (!alive) return;
    try { unsub = mount(el, r, { query, nav }); } catch (e) {
      console.error('recipe mount', base.id, e);
      fail('alert-circle', 'Ошибка при показе рецепта', 'Это ошибка приложения, а не интернета. Мы уже знаем, где искать.');
    }
  }).catch((e) => {
    console.error('recipe load', base.id, e);
    // Честно различаем причины: нет сети, нет файла с рецептом на сервере, прочее.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) fail('wifi-off', 'Нет интернета', 'Подключитесь к сети и попробуйте ещё раз.');
    else if (/\b404\b/.test(String(e?.message))) fail('alert-circle', 'Рецепт не найден на сервере', 'Файл с этим рецептом не загружен на сервер. Нужно обновить приложение на Render.');
    else fail('wifi-off', 'Не удалось загрузить рецепт', 'Сервер не ответил. Попробуйте ещё раз через минуту.');
  });
  return () => { alive = false; unsub?.(); };
}

function mount(el, r, { query, nav }) {
  pushHistory(r.id);
  // подпись под фото из Википедии: откуда, ссылка на автора и лицензию
  el.addEventListener('wikiphoto', (e) => {
    if (!e.target.closest('.recipe-hero')) return;
    import('../lib/wikiphoto.js').then(({ fileUrl }) => {
      const ph = e.detail; const cr = el.querySelector('[data-hero-credit]'); const bd = el.querySelector('[data-hero-badge]');
      if (bd) bd.textContent = 'Фото: Википедия';
      if (cr) { cr.hidden = false; cr.innerHTML = `Фото из статьи «<a href="${esc(ph.page)}" target="_blank" rel="noopener">${esc(ph.title)}</a>» (Википедия). <a href="${esc(fileUrl(ph))}" target="_blank" rel="noopener">Автор и лицензия</a>. Иллюстрация блюда, не фото по этому рецепту.`; }
    });
  });
  const st = {
    servings: Number(query.get('s')) || (r.unit ? r.servings : get().settings.servings) || r.servings,
    tab: query.get('tab') === 'steps' ? 'steps' : 'ing',
    choices: { ...defaultChoices(r), ...decodeChoices(query.get('o')), ...(get().settings.noAlcohol && r.options?.some((o) => o.key === 'alc') ? { alc: 'none' } : {}) },
    done: new Set(),
  };
  const cat = RECIPE_CATEGORIES.find((c) => c.id === r.cat)?.name || '';

  el.innerHTML = `
    ${topbar(r.title, { actions: `
      <button class="icon-btn fav ${isFavorite(r.id) ? 'on' : ''}" aria-pressed="${isFavorite(r.id)}" aria-label="В избранное">${icon('bookmark', 20)}</button>
      <button class="icon-btn share" aria-label="Поделиться">${icon('share', 20)}</button>` })}
    <div class="recipe-hero">${mealImg(r, '', 'large', true)}<button class="hero-3d" data-3d aria-label="Посмотреть блюдо в 3D">${icon('rotate-3d', 18)}<span>3D</span></button><span class="hero-badge" data-hero-badge>3D-модель по составу</span></div>
    <p class="hero-credit" data-hero-credit hidden></p>
    <div class="recipe-head">
      <h1 class="title-serif">${esc(r.title)}</h1>
      <div class="meta">
        <span>${icon('clock', 16)}${r.time} мин</span>
        <span>${icon('chef-hat', 16)}${DIFFICULTY[r.diff]}</span>
        <span>${icon('flame', 16)}<span class="kcal-meta"></span></span>
      </div>
      ${r.desc ? `<p class="recipe-desc">${esc(r.desc)}</p>` : ''}
      <div class="tags">
        ${r.vegetarian ? `<span class="tag olive">${icon('leaf', 12)} Без мяса</span>` : ''}
        <span class="tag">${esc(r.cuisine)} кухня</span>
        <span class="tag">${cat}</span>
        <span class="tag" title="Оценка редакции, не цена">${COST_LABEL[r.cost]} · оценка</span>
      </div>
    </div>
    <div class="quick-actions">
      <button class="qa" data-cook>${icon('play', 18)}<span>Режим готовки</span></button>
      <button class="qa" data-plan>${icon('calendar-plus', 18)}<span>В рацион</span></button>
      <button class="qa" data-chef>${icon('message-circle', 18)}<span>Спросить повара</span></button>
      <button class="qa" data-view3d>${icon('cuboid', 18)}<span>3D-блюдо</span></button>
    </div>
    ${r.options?.length ? `<section class="opts" aria-label="Настройте блюдо">
      <div class="opts-title">${icon('sliders-horizontal', 16)} Настройте под себя</div>
      ${r.options.map((o) => `<div class="opt">
        <div class="opt-label">${esc(o.label)}</div>
        <div class="seg" role="radiogroup" aria-label="${esc(o.label)}">${o.choices.filter((c) => !(o.key === 'alc' && c.id === 'alc' && get().settings.noAlcohol)).map((c) => `<button type="button" role="radio" class="seg-btn" data-opt="${o.key}" data-val="${c.id}">${esc(c.label)}</button>`).join('')}</div>
      </div>`).join('')}
    </section>` : ''}
    <div class="servings">
      <span>${r.unit ? `Сколько ${esc(r.unit[2])}` : 'Порции'}</span>
      <div class="stepper">
        <button type="button" data-serv="-1" aria-label="Меньше">${icon('minus', 18)}</button>
        <output aria-live="polite"></output>
        <button type="button" data-serv="1" aria-label="Больше">${icon('plus', 18)}</button>
      </div>
    </div>
    <div class="nut-wrap"></div>
    <div class="have-bar"></div>
    <div class="tabs" role="tablist">
      <button class="tab" role="tab" data-tab="ing">Ингредиенты</button>
      <button class="tab" role="tab" data-tab="steps">Приготовление · ${r.steps.length}</button>
    </div>
    <div class="tab-body"></div>
    ${(() => { const ds = pairDrinks(r, RECIPES); return ds.length ? `<section class="pairing"><h2 class="h3">${icon('glass-water', 18)} Что выпить к блюду</h2><div class="pair-row">${ds.map((d) => `<a class="pair" href="#/recipe/${d.id}"><span class="pair-img">${mealImg(d, '', 'small')}</span><span>${esc(d.title)}</span></a>`).join('')}</div></section>` : ''; })()}
    <p class="attribution">${r.img ? 'Фото: TheMealDB. ' : 'Изображение — 3D-модель по составу, не фото. '}Рецепт: редакция Foodly. КБЖУ — оценка по справочным данным.</p>
    <div class="cta-bar"></div>
  `;

  const body = el.querySelector('.tab-body');
  const cta = el.querySelector('.cta-bar');
  const factor = () => st.servings / r.servings;
  const qtyOf = (x) => formatQty(scale(x.q, x.u, factor()), x.u);
  const view = () => resolve(r, st.choices);
  const syncUrl = () => {
    const p = new URLSearchParams();
    if (st.servings !== r.servings) p.set('s', st.servings);
    if (st.tab === 'steps') p.set('tab', 'steps');
    const enc = encodeChoices(st.choices); if (r.options && enc !== encodeChoices(defaultChoices(r))) p.set('o', enc);
    history.replaceState(null, '', `#/recipe/${r.id}${p.toString() ? `?${p}` : ''}`);
  };

  function renderIngredients(a, ings) {
    const have = pantrySet(); const staples = staplesSet();
    const row = (x) => {
      const ing = ING[x.k];
      const isStaple = (staples.has(x.k) || ing.never_buy) && !have.has(x.k);
      const on = have.has(x.k);
      const sub = a.substituted.find((s) => s.k === x.k);
      const missing = a.missing.includes(x.k);
      const alts = missing ? (SUBSTITUTES[x.k] || []).map((s) => s.note).slice(0, 2).join(' или ') : '';
      let note = '';
      if (sub) note = `<span class="sub-text">Замените: ${esc(sub.note)} (есть дома)</span>`;
      else if (alts) note = `можно заменить: ${esc(alts)}`;
      else if (isStaple) note = 'базовый продукт';
      if (x.absorb) note = `${note ? `${note} · ` : ''}для жарки, впитается ~${Math.round(x.absorb * 100)}%`;
      return `<li class="ing-row">
        ${ingImg(x.k)}
        <div class="ing-main"><div class="ing-name">${esc(ing.name)}</div>${note ? `<div class="ing-note">${note}</div>` : ''}</div>
        <div class="ing-qty">${qtyOf(x)}</div>
        <button type="button" class="check ${on ? 'on' : isStaple ? 'staple' : ''}" data-have="${x.k}" data-staple="${isStaple ? 1 : ''}"
          role="checkbox" aria-checked="${on || isStaple}" aria-label="${esc(ing.name)}: есть дома">${icon('check', 16)}</button>
      </li>`;
    };
    const req = ings.filter((x) => !x.opt);
    const opt = ings.filter((x) => x.opt);
    body.innerHTML = `
      <p class="small muted pad" style="margin:4px 0 0">Отметьте, что уже есть дома — остальное добавим в список покупок.</p>
      <ul class="ing-list">${req.map(row).join('')}</ul>
      ${opt.length ? `<div class="ing-group">По желанию</div><ul class="ing-list">${opt.map(row).join('')}</ul>` : ''}`;
  }

  function renderSteps(steps) {
    body.innerHTML = `<ol class="steps">${steps.map((s, i) => `
      <li class="step ${st.done.has(i) ? 'done' : ''}" style="--i:${i}">
        <div>
          <p class="step-text">${esc(s.t)}</p>
          <div class="step-actions">
            ${s.min ? `<button type="button" class="btn btn-soft btn-sm" data-timer-start="${i}">${icon('timer', 16)}Таймер ${String(s.min).replace('.', ',')} мин</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-done="${i}" aria-pressed="${st.done.has(i)}">${st.done.has(i) ? 'Вернуть' : 'Готово'}</button>
          </div>
        </div>
      </li>`).join('')}</ol>`;
  }

  function update() {
    const v = view();
    const rv = { ...r, ingredients: v.ingredients };
    const a = analyzeRecipe(rv, pantrySet(), staplesSet());
    const nut = perServing(r, st.choices);
    el.querySelectorAll('[data-opt]').forEach((b) => { const on = st.choices[b.dataset.opt] === b.dataset.val; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    el.querySelector('output').textContent = `${st.servings} ${unitWord(r, st.servings)}`;
    el.querySelector('.kcal-meta').textContent = `${Math.round(nut.kcal)} ккал${r.unit ? ` / ${r.unit[0]}` : ''}`;
    el.querySelector('.nut-wrap').innerHTML = nutritionCard(nut, { title: r.unit ? `На 1 ${r.unit[0]}` : 'На одну порцию' });
    el.querySelector('[data-serv="-1"]').disabled = st.servings <= 1;
    el.querySelector('[data-serv="1"]').disabled = st.servings >= 20;
    const haveCount = a.required - a.missing.length;
    el.querySelector('.have-bar').innerHTML = `<div class="small ${a.canCook ? 'ok-text' : 'muted'}">${a.canCook
      ? `${icon('check-circle-2', 14)} Всё необходимое есть дома${a.substituted.length ? ' (с заменами)' : ''}`
      : `Есть дома ${haveCount} из ${a.required} ${plural(a.required, ['продукта', 'продуктов', 'продуктов'])}`}</div>
      <div class="bar"><i style="width:${Math.round((haveCount / Math.max(1, a.required)) * 100)}%"></i></div>`;
    el.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === st.tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    if (st.tab === 'ing') renderIngredients(a, v.ingredients); else renderSteps(v.steps);

    const n = a.missing.length;
    cta.innerHTML = n
      ? `<button type="button" class="btn btn-primary btn-block" data-find>${icon('shopping-cart', 20)}Найти недостающие продукты · ${n}</button>`
      : `<button type="button" class="btn btn-primary btn-block" data-cook>${icon('chef-hat', 20)}Начать готовить</button>`;
    syncUrl();
    return { a, v };
  }

  function missingItems() {
    const v = view();
    const a = analyzeRecipe({ ...r, ingredients: v.ingredients }, pantrySet(), staplesSet());
    return v.ingredients.filter((x) => a.missing.includes(x.k)).map((x) => ({ k: x.k, q: scale(x.q, x.u, factor()), u: x.u }));
  }
  const cookHref = () => `cook/${r.id}?s=${st.servings}&o=${encodeURIComponent(encodeChoices(st.choices))}`;

  el.addEventListener('click', async (e) => {
    const t = e.target;
    const o = t.closest('[data-opt]');
    if (o) { st.choices[o.dataset.opt] = o.dataset.val; haptic.tap(); update(); return; }
    const serv = t.closest('[data-serv]');
    if (serv) { st.servings = Math.min(20, Math.max(1, st.servings + Number(serv.dataset.serv))); haptic.tap(); update(); return; }
    const tab = t.closest('[data-tab]');
    if (tab) { st.tab = tab.dataset.tab; update(); return; }
    const have = t.closest('[data-have]');
    if (have) {
      if (have.dataset.staple) { toast('Это базовый продукт — он считается «всегда есть». Изменить можно в настройках.', { action: { label: 'Настройки', onClick: () => nav('settings') } }); return; }
      haptic.tap(); togglePantry(have.dataset.have); return;
    }
    if (t.closest('[data-find]')) {
      const items = missingItems();
      addToShopping(items, r.id);
      haptic.ok();
      toast(`${items.length} ${plural(items.length, ['продукт добавлен', 'продукта добавлены', 'продуктов добавлены'])} в список покупок`);
      nav('compare');
      return;
    }
    if (t.closest('[data-cook]')) { nav(cookHref()); return; }
    if (t.closest('[data-view3d]') || t.closest('.recipe-hero [data-3d]')) { import('../lib/dishviewer.js').then(({ openDishViewer }) => { const res = resolve(r, st.choices); openDishViewer({ ...r, ingredients: res.ingredients }); }); return; }
    if (t.closest('[data-plan]')) { openPlanPicker({ rid: r.id, choices: st.choices, servings: r.unit ? st.servings / r.servings : 1 }); return; }
    if (t.closest('[data-chef]')) { nav(`chef?r=${r.id}`); return; }
    const ts = t.closest('[data-timer-start]');
    if (ts) { const i = Number(ts.dataset.timerStart); const s = view().steps[i]; startTimer(s.min, `${r.title}: шаг ${i + 1}`); toast(`Таймер на ${String(s.min).replace('.', ',')} мин запущен`); return; }
    const d = t.closest('[data-done]');
    if (d) { const i = Number(d.dataset.done); st.done.has(i) ? st.done.delete(i) : st.done.add(i); haptic.tap(); renderSteps(view().steps); return; }
    if (t.closest('.fav')) {
      const on = toggleFavorite(r.id);
      const b = el.querySelector('.fav'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      haptic.tap(); toast(on ? 'Добавлено в избранное' : 'Убрано из избранного');
      return;
    }
    if (t.closest('.share')) {
      const v = view();
      const text = `${r.title} — ${r.time} мин\n\nНа ${st.servings} ${unitWord(r, st.servings)}:\n${v.ingredients.filter((x) => !x.opt).map((x) => `• ${ING[x.k].name} — ${qtyOf(x)}`).join('\n')}\n\n${v.steps.map((s, i) => `${i + 1}. ${s.t}`).join('\n')}`;
      const res = await shareText(text);
      if (res === 'copied') toast('Рецепт скопирован');
    }
  });

  update();
  return subscribe((k) => { if (k === 'pantry' || k === 'settings' || k === '*') update(); });
}
