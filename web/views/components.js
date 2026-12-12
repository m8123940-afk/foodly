// Повторно используемые фрагменты интерфейса.
import { icon } from '../icons.js';
import { esc, mealImg, plural } from '../lib/ui.js';
import { ING } from '../shared/ingredients.js';
import { isFavorite } from '../lib/state.js';

export function recipeCard(r, { status = null, fav = true } = {}) {
  let badge = '';
  if (status?.canCook) badge = `<span class="rcard-badge">${icon('check', 13)} Можно сейчас</span>`;
  else if (status) badge = `<span class="rcard-badge miss">Не хватает ${status.missing.length}</span>`;
  const on = isFavorite(r.id);
  return `<div class="rcard">
    <a href="#/recipe/${r.id}" class="rcard-link" aria-label="${esc(r.title)}">
      <div class="rcard-img">${mealImg(r, '', 'small')}${badge}${r.opts ? `<span class="rcard-opt" title="Можно настроить">${icon('sliders-horizontal', 12)}</span>` : ''}</div>
      <div class="rcard-title">${esc(r.title)}</div>
      <div class="meta"><span>${icon('clock', 14)}${r.time} мин</span><span>${icon('flame', 14)}${r.nu?.kcal ?? '—'} ккал</span>${r.hs ? `<i class="grade-dot grade-${r.hs}" title="Оценка полезности">${r.hs}</i>` : ''}</div>
    </a>
    ${fav ? `<button type="button" class="rcard-fav ${on ? 'on' : ''}" data-fav="${r.id}" aria-pressed="${on}" aria-label="${on ? 'Убрать из избранного' : 'В избранное'}">${icon('heart', 16)}</button>` : ''}
  </div>`;
}

export function statusLine(a) {
  if (a.canCook) {
    const sub = a.substituted.length ? ` · ${a.substituted.length} ${plural(a.substituted.length, ['замена', 'замены', 'замен'])}` : '';
    return `<div class="rrow-status ok-text">${icon('check-circle-2', 15)}<span>Можно приготовить сейчас${sub}</span></div>`;
  }
  const names = a.missing.map((k) => ING[k]?.name.toLowerCase()).join(', ');
  const n = a.missing.length;
  return `<div class="rrow-status miss-text">${icon('alert-circle', 15)}<span>Не хватает ${n} ${plural(n, ['продукта', 'продуктов', 'продуктов'])}: ${esc(names)}</span></div>`;
}

export function recipeRow(r, a) {
  return `<a class="rrow" href="#/recipe/${r.id}">
    <div class="rrow-img">${mealImg(r, '', 'small')}</div>
    <div class="rrow-body">
      <div class="rrow-title">${esc(r.title)}</div>
      ${a ? statusLine(a) : `<div class="meta" style="margin-top:4px"><span>${icon('clock', 14)}${r.time} мин</span></div>`}
    </div>
    ${icon('chevron-right', 20)}
  </a>`;
}

export function switchRow(id, title, desc, on) {
  return `<div class="switch-row">
    <div><div class="t" id="${id}-l">${esc(title)}</div>${desc ? `<div class="d">${esc(desc)}</div>` : ''}</div>
    <button type="button" class="switch" role="switch" aria-checked="${!!on}" aria-labelledby="${id}-l" data-switch="${id}"></button>
  </div>`;
}

/** Делегированный обработчик кнопки «избранное» внутри контейнера. */
export function bindFavorites(root, toggle, after) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault();
    const on = toggle(b.dataset.fav);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', on ? 'Убрать из избранного' : 'В избранное');
    after?.(on);
  });
}
