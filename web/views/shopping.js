// Список покупок: сумма количеств из разных рецептов, отметка купленного, отправка списка.
import { icon } from '../icons.js';
import { esc, ingImg, toast, emptyState, plural } from '../lib/ui.js';
import { ING, CATEGORIES } from '../shared/ingredients.js';
import { RECIPE_BY_ID } from '../shared/recipes.js';
import { sumNeeds, formatBase } from '../shared/units.js';
import { searchIngredients } from '../shared/search.js';
import { get, addToShopping, toggleBought, removeFromShopping, clearBought, subscribe } from '../lib/state.js';
import { haptic, shareText } from '../lib/tg.js';

const qtyText = (row) => {
  const need = sumNeeds(row.parts, row.k);
  return need ? formatBase(need) : '';
};

export function render(el, { nav }) {
  el.innerHTML = `
    <div class="page-head" style="padding-top:16px;display:flex;justify-content:space-between;align-items:center;gap:10px">
      <h1 class="title-serif">Покупки</h1>
      <button class="icon-btn" data-share aria-label="Отправить список">${icon('share', 20)}</button>
    </div>
    <div class="add-row" style="margin-top:12px">
      <label class="search">${icon('plus', 20)}<span class="sr-only">Добавить продукт</span>
        <input type="search" placeholder="Добавить продукт" autocomplete="off" enterkeyhint="done" aria-autocomplete="list"></label>
      <div class="suggest" hidden role="listbox"></div>
    </div>
    <div class="list"></div>
    <div class="cta-bar"></div>
  `;
  const list = el.querySelector('.list');
  const cta = el.querySelector('.cta-bar');
  const input = el.querySelector('input');
  const suggest = el.querySelector('.suggest');

  function row(x) {
    const ing = ING[x.k];
    const rids = [...new Set(x.parts.map((p) => p.rid).filter(Boolean))];
    const from = rids.map((id) => RECIPE_BY_ID[id]?.title).filter(Boolean).join(', ');
    return `<div class="shop-row ${x.checked ? 'done' : ''}">
      <button type="button" class="check ${x.checked ? 'on' : ''}" data-buy="${x.k}" role="checkbox" aria-checked="${x.checked}" aria-label="${esc(ing.name)}: куплено">${icon('check', 16)}</button>
      ${ingImg(x.k)}
      <div class="ing-main"><div class="ing-name">${esc(ing.name)}</div>${from ? `<div class="ing-note">для: ${esc(from)}</div>` : ''}</div>
      <div class="ing-qty">${esc(qtyText(x))}</div>
      <button type="button" class="del" data-del="${x.k}" aria-label="Удалить ${esc(ing.name)}">${icon('x', 18)}</button>
    </div>`;
  }

  function update() {
    const items = get().shopping;
    const open = items.filter((x) => !x.checked);
    const done = items.filter((x) => x.checked);
    if (!items.length) {
      list.innerHTML = emptyState({
        ic: 'shopping-cart', title: 'Список пуст',
        text: 'Откройте рецепт и нажмите «Найти недостающие продукты» — сюда попадёт только то, чего нет дома.',
        actions: '<a class="btn btn-primary" href="#/recipes">Выбрать рецепт</a><a class="btn btn-ghost" href="#/pantry">Что есть дома?</a>',
      });
      cta.innerHTML = '';
      return;
    }
    const groups = CATEGORIES.map((c) => ({ c, rows: open.filter((x) => ING[x.k]?.cat === c.id) })).filter((g) => g.rows.length);
    list.innerHTML = `
      ${groups.map((g) => `<div class="shop-group">${g.c.name}</div>${g.rows.map(row).join('')}`).join('')}
      ${!open.length ? '<div class="note">' + icon('check-circle-2', 16) + '<span>Всё куплено! Купленные продукты отмечены в «Мои продукты».</span></div>' : ''}
      ${done.length ? `<div class="shop-group" style="display:flex;justify-content:space-between;align-items:center">Куплено · ${done.length}
        <button type="button" class="link-btn" data-clear-done style="text-transform:none;letter-spacing:0">Убрать</button></div>${done.map(row).join('')}` : ''}`;
    cta.innerHTML = open.length
      ? `<button type="button" class="btn btn-primary btn-block" data-compare>${icon('map-pin', 20)}Где купить · ${open.length} ${plural(open.length, ['продукт', 'продукта', 'продуктов'])}</button>`
      : '';
  }

  function showSuggest() {
    const q = input.value.trim();
    if (!q) { suggest.hidden = true; return; }
    const keys = searchIngredients(q, 6);
    suggest.innerHTML = keys.length
      ? keys.map((k) => `<button type="button" role="option" data-pick="${k}">${ingImg(k)}<span>${esc(ING[k].name)}</span></button>`).join('')
      : `<div class="small muted" style="padding:12px 14px">Такого продукта нет в каталоге. Мы сравниваем цены только по продуктам каталога.</div>`;
    suggest.hidden = false;
  }
  input.addEventListener('input', showSuggest);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = suggest.querySelector('[data-pick]'); if (first) first.click(); }
    if (e.key === 'Escape') suggest.hidden = true;
  });
  document.addEventListener('click', function outside(e) {
    if (!el.isConnected) { document.removeEventListener('click', outside); return; }
    if (!e.target.closest('.add-row')) suggest.hidden = true;
  });

  el.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { addToShopping([{ k: pick.dataset.pick, q: null, u: 'taste' }]); haptic.ok(); input.value = ''; suggest.hidden = true; return; }
    const buy = e.target.closest('[data-buy]');
    if (buy) { haptic.tap(); toggleBought(buy.dataset.buy); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      const k = del.dataset.del;
      const snapshot = get().shopping.find((x) => x.k === k);
      removeFromShopping(k);
      toast(`${ING[k].name} удалён`, { action: { label: 'Вернуть', onClick: () => { snapshot.parts.forEach((p) => addToShopping([{ k, q: p.q, u: p.u }], p.rid)); } } });
      return;
    }
    if (e.target.closest('[data-clear-done]')) { clearBought(); return; }
    if (e.target.closest('[data-compare]')) { nav('compare'); return; }
    if (e.target.closest('[data-share]')) {
      const open = get().shopping.filter((x) => !x.checked);
      if (!open.length) { toast('В списке нет продуктов'); return; }
      const text = `Список покупок (Foodly):\n${open.map((x) => `☐ ${ING[x.k].name}${qtyText(x) ? ` — ${qtyText(x)}` : ''}`).join('\n')}`;
      const res = await shareText(text);
      if (res === 'copied') toast('Список скопирован — вставьте его в любой чат');
      if (res === 'failed') toast('Не удалось поделиться', { type: 'error' });
    }
  });

  update();
  return subscribe((k) => { if (k === 'shopping' || k === '*') update(); });
}
