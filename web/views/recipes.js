// Каталог и поиск рецептов.
import { icon } from '../icons.js';
import { esc, debounce, emptyState, plural } from '../lib/ui.js';
import { RECIPES, RECIPE_CATEGORIES, CUISINES } from '../shared/recipes.js';
import { searchRecipes } from '../shared/search.js';
import { passesDiet } from '../shared/matching.js';
import { get, toggleFavorite } from '../lib/state.js';
import { haptic } from '../lib/tg.js';
import { recipeCard, bindFavorites } from './components.js';

const MOODS = [
  { id: 'fast', label: 'До 30 минут', ic: 'zap', test: (r) => r.time <= 30 },
  { id: 'veg', label: 'Без мяса', ic: 'leaf', test: (r) => r.vegetarian },
  { id: 'cheap', label: 'Недорого', ic: 'wallet', test: (r) => r.cost === 1 },
  { id: 'easy', label: 'Легко', ic: 'chef-hat', test: (r) => r.diff === 1 },
  { id: 'healthy', label: 'Полезно (A–B)', ic: 'heart', test: (r) => r.hs === 'A' || r.hs === 'B' },
  { id: 'light', label: 'До 400 ккал', ic: 'flame', test: (r) => r.nu.kcal <= 400 },
  { id: 'nopork', label: 'Без свинины', ic: 'shield-check', test: (r) => !r.hasPork },
  { id: 'kids', label: 'Детям', ic: 'baby', test: (r) => r.tags.includes('kids') },
  { id: 'custom', label: 'С настройками', ic: 'sliders-horizontal', test: (r) => r.opts > 0 },
  { id: 'bar', label: 'Коктейли', ic: 'martini', test: (r) => r.tags.includes('cocktail') },
  { id: 'coffee', label: 'Кофе и чай', ic: 'coffee', test: (r) => r.cat === 'drink' && (r.tags.includes('coffee') || r.tags.includes('tea') || /кофе|чай|латте|капучин|эспрессо|матча/i.test(r.title)) },
];
const PAGE = 24;

export function render(el, { query }) {
  const settings = get().settings;
  const st = {
    q: query.get('q') || '',
    moods: new Set((query.get('mood') || '').split(',').filter(Boolean)),
    cat: query.get('cat') || '',
    cuisine: query.get('cuisine') || '',
    shown: PAGE,
  };

  el.innerHTML = `
    <div class="page-head" style="padding-top:16px"><h1 class="title-serif">Рецепты</h1></div>
    <label class="search" style="margin-top:12px">
      ${icon('search', 20)}
      <span class="sr-only">Поиск</span>
      <input type="search" enterkeyhint="search" placeholder="Блюдо или ингредиент, например «курица»" value="${esc(st.q)}" autocomplete="off">
      <button type="button" class="clear" aria-label="Очистить" ${st.q ? '' : 'hidden'}>${icon('x', 18)}</button>
    </label>
    <div class="chips" style="margin-top:14px" role="group" aria-label="Фильтры">
      ${MOODS.map((m) => `<button type="button" class="chip sm" data-mood="${m.id}" aria-pressed="false">${icon(m.ic, 15)}${m.label}</button>`).join('')}
    </div>
    <div class="chips" style="margin-top:8px" role="group" aria-label="Категории">
      <button type="button" class="chip sm" data-cat="">Все</button>
      ${RECIPE_CATEGORIES.map((c) => `<button type="button" class="chip sm" data-cat="${c.id}">${c.name}</button>`).join('')}
    </div>
    <div class="filter-row">
      <label class="select-pill">${icon('globe', 16)}<select data-cuisine aria-label="Кухня"><option value="">Все кухни мира · ${CUISINES.length}</option>${CUISINES.map((c) => `<option ${c === st.cuisine ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="select-pill">${icon('arrow-up-down', 16)}<select data-sort aria-label="Сортировка"><option value="">По популярности</option><option value="time">Быстрее</option><option value="kcal">Меньше ккал</option><option value="protein">Больше белка</option><option value="az">По алфавиту</option></select></label>
    </div>
    <div class="results"></div>
  `;

  const input = el.querySelector('input');
  const clearBtn = el.querySelector('.clear');
  const results = el.querySelector('.results');

  function update(keepPage = false) {
    if (!keepPage) st.shown = PAGE;
    el.querySelectorAll('[data-mood]').forEach((b) => { const on = st.moods.has(b.dataset.mood); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    el.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('active', b.dataset.cat === st.cat));
    clearBtn.hidden = !st.q;

    const dietHidden = RECIPES.filter((r) => !passesDiet(r, settings)).length;
    let list = RECIPES.filter((r) => passesDiet(r, settings));
    list = searchRecipes(list, st.q);
    for (const m of MOODS) if (st.moods.has(m.id)) list = list.filter(m.test);
    if (st.cat) list = list.filter((r) => r.cat === st.cat);
    if (st.cuisine) list = list.filter((r) => r.cuisine === st.cuisine);
    const sort = el.querySelector('[data-sort]').value;
    if (sort === 'time') list = [...list].sort((a, b) => a.time - b.time);
    else if (sort === 'kcal') list = [...list].sort((a, b) => a.nu.kcal - b.nu.kcal);
    else if (sort === 'protein') list = [...list].sort((a, b) => b.nu.p - a.nu.p);
    else if (sort === 'az') list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'ru'));
    else if (!st.q) list = [...list].sort((a, b) => (b.popular - a.popular) || (b.featured - a.featured));

    const p = new URLSearchParams();
    if (st.q) p.set('q', st.q);
    if (st.moods.size) p.set('mood', [...st.moods].join(','));
    if (st.cat) p.set('cat', st.cat);
    if (st.cuisine) p.set('cuisine', st.cuisine);
    history.replaceState(null, '', `#/recipes${p.toString() ? `?${p}` : ''}`);

    const cheapNote = st.moods.has('cheap') ? '<div class="note">' + icon('info', 16) + '<span>«Недорого» — оценка редакции по составу. Реальную стоимость покажет сравнение цен в магазинах рядом.</span></div>' : '';
    const dietNote = dietHidden ? `<span>Скрыто по вашим настройкам: ${dietHidden} · <a href="#/settings">изменить</a></span>` : '<span></span>';

    if (!list.length) {
      results.innerHTML = `${cheapNote}${emptyState({
        ic: 'search', title: 'Ничего не нашлось',
        text: st.q ? `По запросу «${esc(st.q)}» нет рецептов с такими фильтрами. Попробуйте другое слово или уберите фильтры.` : 'С такими фильтрами рецептов нет. Попробуйте убрать часть фильтров.',
        actions: `<button class="btn btn-ghost" data-reset>Сбросить фильтры</button><a class="btn btn-soft" href="#/pantry">${icon('refrigerator', 18)}Подобрать по продуктам</a>`,
      })}`;
      return;
    }
    results.innerHTML = `${cheapNote}
      <div class="count-line"><span>${list.length} ${plural(list.length, ['рецепт', 'рецепта', 'рецептов'])}</span>${dietNote}</div>
      <div class="grid">${list.slice(0, st.shown).map((r) => recipeCard(r)).join('')}</div>
      ${list.length > st.shown ? `<div class="more-wrap"><button class="btn btn-ghost" data-more>Показать ещё · осталось ${list.length - st.shown}</button></div>` : ''}`;
    const more = results.querySelector('[data-more]');
    if (more && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); st.shown += PAGE; update(true); } }, { rootMargin: '600px' });
      io.observe(more);
    }
  }

  el.querySelector('[data-cuisine]').addEventListener('change', (e) => { st.cuisine = e.target.value; update(); });
  el.querySelector('[data-sort]').addEventListener('change', () => update());
  input.addEventListener('input', debounce(() => { st.q = input.value.trim(); update(); }, 180));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  clearBtn.addEventListener('click', () => { input.value = ''; st.q = ''; update(); input.focus(); });
  el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mood]');
    if (m) { haptic.tap(); const id = m.dataset.mood; st.moods.has(id) ? st.moods.delete(id) : st.moods.add(id); update(); return; }
    const c = e.target.closest('[data-cat]');
    if (c) { haptic.tap(); st.cat = c.dataset.cat; update(); return; }
    if (e.target.closest('[data-more]')) { st.shown += PAGE; update(true); return; }
    if (e.target.closest('[data-reset]')) { st.q = ''; input.value = ''; st.moods.clear(); st.cat = ''; st.cuisine = ''; el.querySelector('[data-cuisine]').value = ''; update(); }
  });
  bindFavorites(el, toggleFavorite, () => haptic.tap());

  update();
  if (query.get('focus')) setTimeout(() => input.focus(), 60);
}
