// Профиль: избранное, история, мои цены, настройки.
import { icon } from '../icons.js';
import { esc, topbar } from '../lib/ui.js';
import { RECIPE_BY_ID } from '../shared/recipes.js';
import { get, clearHistory, toggleFavorite, resetAll } from '../lib/state.js';
import { tg, haptic, confirmDialog } from '../lib/tg.js';
import { api } from '../lib/api.js';
import { recipeCard, recipeRow, bindFavorites } from './components.js';

export function render(el) {
  let alive = true;
  function draw(reports = null) {
    const s = get();
    const u = tg.user;
    const name = u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : 'Гость';
    const favs = s.favorites.map((id) => RECIPE_BY_ID[id]).filter(Boolean);
    const hist = s.history.map((h) => RECIPE_BY_ID[h.id]).filter(Boolean).slice(0, 10);
    el.innerHTML = `${topbar('Профиль')}
      <div class="profile-top">
        <div class="avatar" aria-hidden="true">${esc(name.slice(0, 1))}</div>
        <div><h1 class="h2">${esc(name)}</h1><div class="small muted">${tg.inTelegram ? 'Данные синхронизируются через Telegram' : 'Данные хранятся в этом браузере'}</div></div>
      </div>
      <div class="stats">
        <div class="stat"><b>${favs.length}</b><span>избранное</span></div>
        <div class="stat"><b>${s.pantry.length}</b><span>дома</span></div>
        <div class="stat"><b>${s.shopping.filter((x) => !x.checked).length}</b><span>купить</span></div>
        <div class="stat"><b>${reports ?? '—'}</b><span>моих цен</span></div>
      </div>

      <section class="section">
        <div class="section-head"><h2 class="h2">Избранное</h2></div>
        ${favs.length ? `<div class="grid">${favs.map((r) => recipeCard(r)).join('')}</div>`
          : `<p class="small muted pad">Нажмите ${icon('heart', 14)} на карточке рецепта, чтобы сохранить его здесь.</p>`}
      </section>

      <section class="section">
        <div class="section-head"><h2 class="h2">Недавно смотрели</h2>${hist.length ? '<button type="button" class="link-btn" data-clear-hist>Очистить</button>' : ''}</div>
        ${hist.length ? `<div class="rlist">${hist.map((r) => recipeRow(r)).join('')}</div>` : '<p class="small muted pad">Здесь появятся открытые рецепты.</p>'}
      </section>

      <section class="section">
        <div class="menu">
          <a href="#/settings">${icon('settings', 20)}Настройки и питание${icon('chevron-right', 18)}</a>
          <a href="#/about">${icon('info', 20)}Откуда данные${icon('chevron-right', 18)}</a>
          <button type="button" data-reset>${icon('rotate-ccw', 20)}<span class="danger-text">Сбросить мои данные</span></button>
        </div>
      </section>`;
  }
  draw();
  if (tg.inTelegram) api('/api/me/reports').then((r) => alive && draw(r.count)).catch(() => {});

  bindFavorites(el, toggleFavorite, () => { haptic.tap(); });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-clear-hist]')) { clearHistory(); draw(); }
    if (e.target.closest('[data-reset]') && await confirmDialog('Удалить избранное, продукты, список покупок и настройки на всех устройствах?')) { resetAll(); draw(); }
  });
  return () => { alive = false; };
}
