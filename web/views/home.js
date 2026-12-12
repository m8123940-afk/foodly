// Главная: «Что приготовим сегодня?»
import { icon } from '../icons.js';
import { esc, mealImg } from '../lib/ui.js';
import { RECIPES, RECIPE_BY_ID, DIFFICULTY_SHORT, CUISINES } from '../shared/recipes.js';
import { dayItems } from './plan.js';
import { dayKey } from '../lib/state.js';
import { rankByPantry, passesDiet } from '../shared/matching.js';
import { get, pantrySet, staplesSet, toggleFavorite } from '../lib/state.js';
import { haptic } from '../lib/tg.js';
import { recipeCard, bindFavorites } from './components.js';

const LEAF = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`;

export function render(el) {
  const s = get();
  const visible = RECIPES.filter((r) => passesDiet(r, s.settings));
  // Подборка дня меняется ежедневно, но стабильна в течение дня.
  const featuredAll = visible.filter((r) => r.featured);
  const day = Math.floor(Date.now() / 86400000);
  const rest = visible.filter((r) => !r.featured);
  const featured = [...featuredAll, rest[day % Math.max(1, rest.length)]].filter(Boolean).slice(0, 4);
  const popular = visible.filter((r) => r.popular);
  const canCook = s.pantry.length ? rankByPantry(visible, pantrySet(), staplesSet(), s.settings, { maxMissing: 1 }).slice(0, 8) : [];
  const today = dayItems(dayKey());
  const todayKcal = Math.round(today.reduce((a, x) => a + x.n.kcal * x.portion, 0));
  const todayLine = today.length ? `Сегодня ${today.length} ${today.length === 1 ? 'блюдо' : today.length < 5 ? 'блюда' : 'блюд'} · ${todayKcal} из ${s.plan.kcal} ккал` : 'Завтрак, обед, ужин — и разбор полезности';
  const cCount = {}; for (const r of visible) cCount[r.cuisine] = (cCount[r.cuisine] || 0) + 1;
  const topCuisines = Object.entries(cCount).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const recent = s.history.map((h) => RECIPE_BY_ID[h.id]).filter(Boolean).slice(0, 8);

  el.innerHTML = `
    <header class="home-head">
      <div class="logo">${LEAF}<span>Foodly</span></div>
      <button class="icon-btn" data-go="profile" aria-label="Профиль">${icon('user', 20)}</button>
    </header>
    <h1 class="display">Что приготовим<br>сегодня?</h1>
    <button type="button" class="search" data-go="recipes?focus=1" aria-label="Поиск блюда или ингредиента">
      ${icon('search', 20)}<span>Найти блюдо или ингредиент</span>${icon('sliders-horizontal', 20)}
    </button>

    <section class="hero" aria-roledescription="карусель" aria-label="Рецепты дня">
      <div class="hero-track">
        ${featured.map((r, i) => `
        <div class="hero-slide" aria-roledescription="слайд" aria-label="${i + 1} из ${featured.length}">
          <a class="hero-plate" href="#/recipe/${r.id}" tabindex="-1" aria-hidden="true">${mealImg(r, '', 'medium', i === 0)}</a>
          <div class="hero-info">
            <h2 class="hero-title">${esc(r.title)}</h2>
            <div class="meta"><span>${icon('clock', 15)}${r.time} мин</span><span>${icon('chef-hat', 15)}${DIFFICULTY_SHORT[r.diff]}</span></div>
            <a class="btn btn-primary" href="#/recipe/${r.id}">Открыть рецепт ${icon('chevron-right', 18)}</a>
          </div>
        </div>`).join('')}
      </div>
      <div class="hero-dots" aria-hidden="true">${featured.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
    </section>

    <section class="section">
      <div class="feature-grid">
        <a class="feature chef" href="#/chef">${icon('chef-hat', 26)}<b>ИИ-повар</b><span>Спросите что угодно — поймёт даже с ошибками</span></a>
        <a class="feature plan" href="#/plan">${icon('calendar-days', 26)}<b>Рацион</b><span>${todayLine}</span></a>
        <button class="feature roll" data-roll>${icon('dices', 26)}<b>Не знаю, что приготовить</b><span>Случайное блюдо под ваши настройки</span></button>
        <a class="feature tools" href="#/tools">${icon('timer', 26)}<b>Инструменты</b><span>Таймеры, меры, крупы, температуры</span></a>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="h2">Кухни мира</h2><span class="small muted">${RECIPES.length} рецептов · ${CUISINES.length} кухонь</span></div>
      <div class="chips">${topCuisines.map(([c, n]) => `<a class="chip" href="#/recipes?cuisine=${encodeURIComponent(c)}">${esc(c)} <small class="muted">${n}</small></a>`).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="h2">Выбрать по настроению</h2></div>
      <div class="chips">
        <button class="chip" data-go="recipes?mood=fast">${icon('zap', 16)}Быстро</button>
        <button class="chip" data-go="recipes?mood=veg">${icon('leaf', 16)}Без мяса</button>
        <button class="chip" data-go="recipes?mood=cheap">${icon('wallet', 16)}Недорого</button>
        <button class="chip" data-go="pantry">${icon('refrigerator', 16)}Из того, что есть</button>
      </div>
    </section>

    ${canCook.length ? `
    <section class="section">
      <div class="section-head"><h2 class="h2">Из ваших продуктов</h2><a class="link" href="#/pantry">Все ${icon('chevron-right', 16)}</a></div>
      <div class="hscroll">${canCook.map(({ recipe, a }) => recipeCard(recipe, { status: a })).join('')}</div>
    </section>` : `
    <section class="section">
      <button type="button" class="note" data-go="pantry" style="width:calc(100% - 2*var(--pad));text-align:left">
        ${icon('refrigerator', 18)}<span><b style="color:var(--text)">Что есть дома?</b><br>Отметьте продукты — подберём блюда, которые можно приготовить прямо сейчас.</span>
      </button>
    </section>`}

    <section class="section">
      <div class="section-head"><h2 class="h2">Популярные рецепты</h2><a class="link" href="#/recipes">Все ${icon('chevron-right', 16)}</a></div>
      <div class="hscroll">${popular.map((r) => recipeCard(r)).join('')}</div>
    </section>

    ${recent.length ? `
    <section class="section">
      <div class="section-head"><h2 class="h2">Вы смотрели</h2></div>
      <div class="hscroll">${recent.map((r) => recipeCard(r)).join('')}</div>
    </section>` : ''}
  `;

  // Индикатор карусели
  const track = el.querySelector('.hero-track');
  const dots = [...el.querySelectorAll('.hero-dots i')];
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / track.clientWidth);
    dots.forEach((d, j) => d.classList.toggle('on', i === j));
  }, { passive: true });

  bindFavorites(el, toggleFavorite, () => haptic.tap());

  // «Рулетка»: эффектный перебор и остановка на случайном блюде
  el.querySelector('[data-roll]').addEventListener('click', () => {
    const pool = visible.filter((r) => r.cat === 'main' || r.cat === 'soup' || r.cat === 'breakfast' || r.cat === 'salad');
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const ov = document.createElement('div');
    ov.className = 'roll-ov';
    ov.innerHTML = '<div class="roll-card"><div class="roll-title"></div><div class="roll-meta small muted"></div></div>';
    document.body.appendChild(ov);
    const t = ov.querySelector('.roll-title'); const m = ov.querySelector('.roll-meta');
    let i = 0; let delay = 40;
    const spin = () => {
      const r = i++ < 18 ? pool[Math.floor(Math.random() * pool.length)] : pick;
      t.textContent = r.title; m.textContent = `${r.cuisine} · ${r.time} мин`;
      haptic.tap();
      if (r === pick && i > 18) { ov.classList.add('stop'); setTimeout(() => { ov.remove(); location.hash = `#/recipe/${pick.id}`; }, 900); return; }
      delay *= 1.13; setTimeout(spin, delay);
    };
    requestAnimationFrame(() => ov.classList.add('show'));
    spin();
  });
}
