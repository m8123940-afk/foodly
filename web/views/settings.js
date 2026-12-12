// Настройки: питание, исключённые продукты, базовые продукты, покупки.
import { icon } from '../icons.js';
import { esc, topbar, ingImg, plural } from '../lib/ui.js';
import { ING, DEFAULT_STAPLES } from '../shared/ingredients.js';
import { searchIngredients } from '../shared/search.js';
import { get, updateSettings } from '../lib/state.js';
import { haptic } from '../lib/tg.js';
import { switchRow } from './components.js';

const STAPLE_CANDIDATES = ['salt', 'black_pepper', 'veg_oil', 'sugar', 'olive_oil', 'flour', 'butter', 'rice', 'cumin', 'paprika', 'bay_leaf', 'soy_sauce', 'tomato_paste', 'onion', 'garlic'];

export function render(el) {
  function draw() {
    const s = get().settings;
    el.innerHTML = `${topbar('Настройки')}
      <div class="page-head"><h1 class="title-serif">Настройки</h1></div>
      <section class="section" style="margin-top:12px">
        <div class="section-head"><h2 class="h2">Питание</h2></div>
        <div class="card">
          ${switchRow('noMeat', 'Без мяса', 'Скрывать рецепты, где мясо обязательно', s.noMeat)}
          ${switchRow('noFish', 'Без рыбы', 'Скрывать рецепты с рыбой', s.noFish)}
          ${switchRow('noPork', 'Без свинины', 'Скрывать рецепты со свининой, беконом и ветчиной', s.noPork)}
          ${switchRow('noAlcohol', 'Без алкоголя', 'Скрывать рецепты, где вино обязательно', s.noAlcohol)}
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h2 class="h2">Картинки</h2></div>
        <div class="card">
          ${switchRow('wikiPhotos', 'Фото блюд из Википедии', 'Настоящие фото со свободной лицензией, если статья о блюде есть. Иначе — 3D-модель', s.wikiPhotos !== false)}
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h2 class="h2">Не ем / аллергия</h2></div>
        <p class="small muted pad" style="margin:-4px 0 10px">Рецепты, где этот продукт обязателен, будут скрыты.</p>
        <div class="chips wrap">${s.exclude.map((k) => `<button type="button" class="chip sm active" data-unexclude="${k}" aria-label="Убрать ${esc(ING[k]?.name)}">${esc(ING[k]?.name)}${icon('x', 14, 'x')}</button>`).join('')}</div>
        <div class="add-row" style="margin-top:10px">
          <label class="search">${icon('plus', 20)}<span class="sr-only">Добавить продукт</span><input type="search" placeholder="Добавить продукт" autocomplete="off" data-excl></label>
          <div class="suggest" hidden></div>
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h2 class="h2">Всегда есть дома</h2></div>
        <p class="small muted pad" style="margin:-4px 0 10px">Эти продукты не попадут в список покупок и считаются «есть» при подборе рецептов.</p>
        <div class="chips wrap">${STAPLE_CANDIDATES.map((k) => `<button type="button" class="chip sm ${s.staples.includes(k) ? 'active' : ''}" data-staple="${k}" aria-pressed="${s.staples.includes(k)}">${esc(ING[k].name)}</button>`).join('')}</div>
        <div class="pad"><button type="button" class="link-btn" data-staples-reset>Вернуть по умолчанию</button></div>
      </section>
      <section class="section">
        <div class="section-head"><h2 class="h2">Покупки</h2></div>
        <div class="card">
          ${switchRow('boughtToPantry', 'Купленное — в «Мои продукты»', 'Отмеченное в списке сразу появляется дома', s.boughtToPantry)}
          <div class="switch-row"><div><div class="t">Порции по умолчанию</div><div class="d">${s.servings ? '' : 'Как в рецепте'}</div></div>
            <div class="stepper"><button type="button" data-serv="-1" aria-label="Меньше">${icon('minus', 16)}</button>
            <output>${s.servings ? `${s.servings} ${plural(s.servings, ['порция', 'порции', 'порций'])}` : 'авто'}</output>
            <button type="button" data-serv="1" aria-label="Больше">${icon('plus', 16)}</button></div></div>
        </div>
      </section>`;
    const inp = el.querySelector('[data-excl]');
    const sug = el.querySelector('.suggest');
    inp.addEventListener('input', () => {
      const keys = searchIngredients(inp.value, 6).filter((k) => !get().settings.exclude.includes(k));
      sug.hidden = !inp.value.trim() || !keys.length;
      sug.innerHTML = keys.map((k) => `<button type="button" data-exclude="${k}">${ingImg(k)}<span>${esc(ING[k].name)}</span></button>`).join('');
    });
  }

  el.addEventListener('click', (e) => {
    const s = get().settings;
    const sw = e.target.closest('[data-switch]');
    if (sw) { haptic.tap(); updateSettings({ [sw.dataset.switch]: !s[sw.dataset.switch] }); draw(); return; }
    const ex = e.target.closest('[data-exclude]');
    if (ex) { updateSettings({ exclude: [...s.exclude, ex.dataset.exclude] }); draw(); return; }
    const un = e.target.closest('[data-unexclude]');
    if (un) { updateSettings({ exclude: s.exclude.filter((k) => k !== un.dataset.unexclude) }); draw(); return; }
    const st = e.target.closest('[data-staple]');
    if (st) { haptic.tap(); const k = st.dataset.staple; updateSettings({ staples: s.staples.includes(k) ? s.staples.filter((x) => x !== k) : [...s.staples, k] }); draw(); return; }
    if (e.target.closest('[data-staples-reset]')) { updateSettings({ staples: DEFAULT_STAPLES }); draw(); return; }
    const sv = e.target.closest('[data-serv]');
    if (sv) {
      const cur = s.servings || 0;
      const next = Math.max(0, Math.min(12, cur + Number(sv.dataset.serv)));
      updateSettings({ servings: next || null }); draw();
    }
  });
  draw();
}
