// «Что есть дома?» — отметка продуктов и подбор блюд.
import { icon } from '../icons.js';
import { esc, ingImg, debounce, toast, plural, emptyState } from '../lib/ui.js';
import { INGREDIENTS, CATEGORIES, ING } from '../shared/ingredients.js';
import { RECIPES, RECIPE_BY_ID } from '../shared/recipes.js';
import { rankByPantry, bestAdditions } from '../shared/matching.js';
import { searchIngredients } from '../shared/search.js';
import { get, pantrySet, staplesSet, togglePantry, clearPantry, addToShopping, subscribe } from '../lib/state.js';
import { haptic, confirmDialog } from '../lib/tg.js';
import { recipeRow } from './components.js';

export function render(el) {
  const st = { q: '', cat: '' };
  const pickable = INGREDIENTS.filter((i) => !i.never_buy);

  el.innerHTML = `
    <div class="page-head" style="padding-top:16px"><h1 class="title-serif">Что есть дома?</h1></div>
    <p class="subtitle" style="margin-top:0">Отметьте продукты, которые уже есть</p>
    <label class="search">${icon('search', 20)}<span class="sr-only">Найти продукт</span>
      <input type="search" placeholder="Найти продукт" autocomplete="off" enterkeyhint="search"></label>
    <div class="chips" style="margin-top:12px" role="group" aria-label="Категории продуктов">
      <button type="button" class="chip sm" data-cat="">Все</button>
      <button type="button" class="chip sm" data-cat="__mine">${icon('check', 14)}Отмеченные</button>
      ${CATEGORIES.map((c) => `<button type="button" class="chip sm" data-cat="${c.id}">${c.name}</button>`).join('')}
    </div>
    <div class="pantry-bar"></div>
    <div class="tile-grid" role="group" aria-label="Продукты"></div>
    <section class="section results-sec" id="results"></section>
    <div class="cta-bar"></div>
  `;

  const grid = el.querySelector('.tile-grid');
  const bar = el.querySelector('.pantry-bar');
  const results = el.querySelector('#results');
  const cta = el.querySelector('.cta-bar');

  function tiles() {
    const have = pantrySet();
    let list = pickable;
    if (st.q) { const keys = searchIngredients(st.q, 60); list = keys.map((k) => ING[k]); }
    if (st.cat === '__mine') list = list.filter((i) => have.has(i.key));
    else if (st.cat) list = list.filter((i) => i.cat === st.cat);
    el.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('active', b.dataset.cat === st.cat));
    if (!list.length) {
      grid.innerHTML = `<p class="muted small" style="grid-column:1/-1;margin:8px 0">${st.cat === '__mine' ? 'Вы ещё ничего не отметили.' : `Не нашли «${esc(st.q)}». Попробуйте другое название.`}</p>`;
      return;
    }
    grid.innerHTML = list.map((i) => `
      <button type="button" class="tile ${have.has(i.key) ? 'on' : ''}" data-k="${i.key}" role="checkbox" aria-checked="${have.has(i.key)}">
        <span class="tile-check">${icon('check', 14)}</span>
        ${ingImg(i.key)}
        <span class="tile-name">${esc(i.name)}</span>
      </button>`).join('');
  }

  function matches() {
    const s = get();
    const have = pantrySet();
    const n = have.size;
    bar.innerHTML = n
      ? `<span>Отмечено: <b style="color:var(--text)">${n}</b> ${plural(n, ['продукт', 'продукта', 'продуктов'])}</span><button type="button" class="link-btn danger-text" data-clear>Очистить</button>`
      : '<span>Нажмите на продукт, чтобы отметить</span>';
    if (!n) {
      results.innerHTML = `<div class="note">${icon('info', 16)}<span>Соль, перец, вода, растительное масло и сахар считаются базовыми — их отмечать не нужно. <a href="#/settings">Изменить</a></span></div>`;
      cta.innerHTML = '';
      return;
    }
    const ranked = rankByPantry(RECIPES, have, staplesSet(), s.settings, { maxMissing: 3 });
    const now = ranked.filter((x) => x.a.canCook).length;
    const adds = bestAdditions(RECIPES, have, staplesSet(), s.settings, 3);
    results.innerHTML = ranked.length ? `
      <div class="section-head"><h2 class="h2">Подходящие рецепты</h2><span class="small muted">${now ? `${now} — прямо сейчас` : ''}</span></div>
      <div class="rlist">${ranked.slice(0, 20).map(({ recipe, a }) => recipeRow(recipe, a)).join('')}</div>
      ${adds.length ? `
      <div class="section">
        <div class="section-head"><h2 class="h2">Докупить одно — и готово</h2></div>
        <div class="rlist">${adds.map((g) => `
          <div class="rrow" style="cursor:default">
            ${ingImg(g.k)}
            <div class="rrow-body"><div class="rrow-title">${esc(ING[g.k].name)}</div>
              <div class="rrow-status muted">откроет: ${esc(g.recipes.map((id) => RECIPE_BY_ID[id].title).slice(0, 3).join(', '))}</div></div>
            <button type="button" class="btn btn-soft btn-sm" data-add="${g.k}" aria-label="Добавить ${esc(ING[g.k].name)} в список покупок">${icon('plus', 16)}В список</button>
          </div>`).join('')}</div>
      </div>` : ''}`
      : emptyState({ ic: 'chef-hat', title: 'Пока ничего не подходит', text: 'Отметьте ещё несколько продуктов — например, лук, яйца или картофель. Мы показываем рецепты, где не хватает не больше трёх продуктов.' });
    cta.innerHTML = ranked.length ? `<button type="button" class="btn btn-primary btn-block" data-show>Показать рецепты · ${ranked.length}</button>` : '';
  }

  const search = el.querySelector('input');
  search.addEventListener('input', debounce(() => { st.q = search.value.trim(); tiles(); }, 150));

  el.addEventListener('click', async (e) => {
    const tile = e.target.closest('.tile');
    if (tile) {
      haptic.tap();
      const k = tile.dataset.k;
      const on = !tile.classList.contains('on');
      tile.classList.toggle('on', on); tile.setAttribute('aria-checked', on);
      togglePantry(k, on);
      return;
    }
    const c = e.target.closest('[data-cat]');
    if (c) { st.cat = c.dataset.cat; haptic.tap(); tiles(); return; }
    if (e.target.closest('[data-show]')) { results.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (e.target.closest('[data-clear]')) {
      if (await confirmDialog('Снять отметки со всех продуктов?')) { clearPantry(); tiles(); }
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) {
      addToShopping([{ k: add.dataset.add, q: null, u: 'taste' }]);
      haptic.ok();
      toast(`${ING[add.dataset.add].name} — в списке покупок`, { action: { label: 'Открыть', onClick: () => { location.hash = '#/shopping'; } } });
    }
  });

  // Кнопка «Показать рецепты» не нужна, когда список рецептов уже на экране.
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => cta.classList.toggle('hide', en.isIntersecting || en.boundingClientRect.top < 0)) : null;
  io?.observe(results);

  tiles();
  matches();
  const unsub = subscribe((k) => { if (k === 'pantry' || k === 'settings' || k === '*') { matches(); if (k !== 'pantry') tiles(); } });
  return () => { unsub(); io?.disconnect(); };
}
