// Небольшие помощники интерфейса.
import { ING, ingredientImage } from '../shared/ingredients.js';
import { icon } from '../icons.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100; const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export function ago(iso) {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  if (d <= 0) return 'сегодня';
  if (d === 1) return 'вчера';
  if (d < 7) return `${d} ${plural(d, ['день', 'дня', 'дней'])} назад`;
  if (d < 30) { const w = Math.floor(d / 7); return `${w} ${plural(w, ['неделю', 'недели', 'недель'])} назад`; }
  const m = Math.floor(d / 30); return `${m} ${plural(m, ['месяц', 'месяца', 'месяцев'])} назад`;
}

export const fmtDate = (iso) => { const [y, m, d] = String(iso).split('-'); return `${d}.${m}.${y}`; };
export const fmtKm = (m) => (m == null ? '' : m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1).replace('.', ',')} км`);

// Картинка с цепочкой запасных адресов и аккуратной заглушкой.
export function imgFallbacks(srcs, alt, cls = '', { eager = false, letter = '' } = {}) {
  const list = srcs.filter(Boolean);
  if (!list.length) return `<span class="img-ph ${cls}" aria-hidden="true">${esc(letter || alt.slice(0, 1))}</span>`;
  return `<img class="${cls}" src="${esc(list[0])}" data-alt-src="${esc(list.slice(1).join('|'))}" data-letter="${esc(letter || alt.slice(0, 1))}" alt="${esc(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
}

export function ingImg(key, cls = 'ing-img') {
  const ing = ING[key];
  if (!ing) return '';
  const n = ing.img;
  // сначала фото из TheMealDB (если у них есть такой продукт), иначе — наша 3D-модель продукта: картинка есть у каждого
  const srcs = [
    n && ingredientImage(ing, 'small'),
    n && ingredientImage(ing, 'full'),
    `img/ing/${key}.webp`,
  ];
  return imgFallbacks(srcs, ing.name, cls);
}

export function mealImg(recipe, cls = '', size = 'medium', eager = false) {
  // нет фото — показываем отрендеренную 3D-модель блюда (это модель по составу, а не фотография)
  // data-wiki: когда карточка появится на экране, 3D-превью заменится фото из Википедии (если оно есть)
  const w = { large: 960, medium: 480, small: 320 }[size] || 480;
  if (!recipe.img) return `<img class="${cls} dish-render" src="img/dish/${esc(recipe.id)}.webp" data-wiki="${esc(recipe.id)}" data-wiki-w="${w}" data-letter="${esc(recipe.title.slice(0, 1))}" alt="${esc(recipe.title)} — 3D-модель" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
  return imgFallbacks([`${recipe.img}/${size}`, recipe.img, `img/dish/${recipe.id}.webp`], recipe.title, cls, { eager });
}

// Глобальный обработчик ошибок загрузки изображений (делегирование, работает для всех экранов).
export function installImageFallback() {
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const rest = (img.dataset.altSrc || '').split('|').filter(Boolean);
    if (rest.length) { img.dataset.altSrc = rest.slice(1).join('|'); img.src = rest[0]; return; }
    const ph = document.createElement('span');
    ph.className = `img-ph ${img.className}`;
    ph.setAttribute('aria-hidden', 'true');
    ph.textContent = img.dataset.letter || '';
    img.replaceWith(ph);
  }, true);
  document.addEventListener('load', (e) => { if (e.target instanceof HTMLImageElement) e.target.classList.add('loaded'); }, true);
}

let toastTimer;
export function toast(msg, { type = 'info', action = null } = {}) {
  const el = document.getElementById('toast');
  el.className = `toast show ${type}`;
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn" type="button">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { action.onClick(); el.className = 'toast'; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, action ? 5000 : 2800);
}

export function topbar(title = '', { back = true, actions = '' } = {}) {
  return `<header class="topbar">
    ${back ? `<button class="icon-btn" data-action="back" aria-label="Назад">${icon('chevron-left', 22)}</button>` : '<span class="topbar-spacer"></span>'}
    <div class="topbar-title">${esc(title)}</div>
    <div class="topbar-actions">${actions || '<span class="topbar-spacer"></span>'}</div>
  </header>`;
}

export function emptyState({ ic = 'sparkles', title, text = '', actions = '' }) {
  return `<div class="empty">
    <div class="empty-ic">${icon(ic, 28)}</div>
    <h3>${esc(title)}</h3>
    ${text ? `<p>${text}</p>` : ''}
    ${actions ? `<div class="empty-actions">${actions}</div>` : ''}
  </div>`;
}

export function debounce(fn, ms = 200) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const skeletonCards = (n = 3) => Array.from({ length: n }, () => '<div class="skeleton sk-card"></div>').join('');

// Нижняя шторка (bottom sheet). Возвращает { root, close }.
export function sheet(html, { title = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grip" aria-hidden="true"></div>
      ${title ? `<header class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Закрыть">${icon('x', 20)}</button></header>` : ''}
      <div class="sheet-body">${html}</div>
    </section>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const prevFocus = document.activeElement;
  const close = () => {
    wrap.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => wrap.remove(), 280);
    prevFocus?.focus?.();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  setTimeout(() => wrap.querySelector('input, button:not([data-close])')?.focus?.(), 300);
  return { root: wrap.querySelector('.sheet'), close };
}

// Заглушка для блюда без фото: иллюстрация по категории (не ИИ-картинка).
const CAT_IC = { breakfast: 'egg', soup: 'soup', main: 'utensils', side: 'wheat', salad: 'salad', snack: 'sandwich', baking: 'croissant', dessert: 'cake-slice', drink: 'cup-soda', sauce: 'cooking-pot' };
export function dishPlaceholder(r, cls = '') {
  return `<span class="dish-ph cat-${r.cat} ${cls}" aria-hidden="true">${icon(CAT_IC[r.cat] || 'utensils', 44)}<small>${esc(r.cuisine || '')}</small></span>`;
}
