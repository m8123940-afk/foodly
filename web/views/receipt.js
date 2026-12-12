// Цены из чека: сканируем QR-код своего чека (ofd.soliq.uz), сопоставляем позиции с продуктами и подтверждаем.
import { icon } from '../icons.js';
import { esc, topbar, toast, emptyState, fmtKm } from '../lib/ui.js';
import { INGREDIENTS, ING } from '../shared/ingredients.js';
import { get, setLocation } from '../lib/state.js';
import { tg, haptic, getLocation, scanQr } from '../lib/tg.js';
import { api } from '../lib/api.js';
import { formatSum } from '../shared/pricing.js';

export function render(el, { query }) {
  el.innerHTML = `${topbar('Цены из чека')}
    <div class="page-head"><h1 class="title-serif">Цены из чека</h1></div>
    <p class="subtitle" style="margin-top:0">Отсканируйте QR-код на своём чеке — цены попадут в сравнение для всех покупателей рядом</p>
    <div class="pad">
      <button class="btn btn-primary btn-block" data-scan>${icon('scan-line', 20)}Сканировать QR-код чека</button>
      <form class="url-form" style="margin-top:10px"><input class="input" name="u" placeholder="или вставьте ссылку https://ofd.soliq.uz/…" value="${esc(query.get('u') || '')}"><button class="btn btn-soft" type="submit">Открыть</button></form>
      <p class="tiny muted">Мы открываем публичную страницу проверки чека налоговой — ту же, что открывается камерой телефона. Сохраняются только цены и магазин, без данных о вас.</p>
    </div>
    <div class="rc-body"></div>`;
  const body = el.querySelector('.rc-body');
  const inTg = tg.inTelegram || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  async function open(url) {
    body.innerHTML = '<div class="pad"><div class="skeleton sk-card"></div></div>';
    let r;
    try { r = await api('/api/receipt/parse', { method: 'POST', body: { url } }); } catch (e) {
      body.innerHTML = emptyState({ ic: 'alert-circle', title: 'Не удалось открыть чек', text: esc(e.message) }); return;
    }
    if (!r.items.length) { body.innerHTML = emptyState({ ic: 'receipt', title: 'Позиции не распознаны', text: 'Возможно, налоговая изменила формат страницы. Цены можно добавить вручную.', actions: '<a class="btn btn-primary" href="#/report">Добавить цену вручную</a>' }); return; }
    let loc = get().location;
    if (!loc) { const g = await getLocation(); loc = g.ok ? { lat: g.lat, lon: g.lon } : { lat: 41.3111, lon: 69.2797 }; if (g.ok) setLocation(loc); }
    const stores = (await api(`/api/stores/nearby?lat=${loc.lat}&lon=${loc.lon}&radius=5000`).catch(() => ({ stores: [] }))).stores;
    const opts = INGREDIENTS.filter((i) => !i.never_buy).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    body.innerHTML = `<form class="form pad">
      <div class="note">${icon('store', 16)}<span>${esc(r.store || 'Магазин не указан в чеке')}${r.date ? ` · ${esc(r.date)}` : ''}</span></div>
      <div class="field"><label for="rc-store">В каком магазине чек?</label>
        <select id="rc-store" required>${stores.length ? stores.map((s) => `<option value="${s.id}">${esc(s.name)}${s.distance != null ? ` · ${fmtKm(s.distance)}` : ''}</option>`).join('') : '<option value="">Рядом нет магазинов в базе</option>'}</select></div>
      <div class="rc-items">${r.items.map((x, i) => `<div class="rc-item">
        <label class="rc-check"><input type="checkbox" data-i="${i}" ${x.key && x.pack ? 'checked' : ''}><span><b>${esc(x.name)}</b><small>${formatSum(x.price)} сум${x.qty !== 1 ? ` · ×${x.qty}` : ''}</small></span></label>
        <div class="row2">
          <select data-k="${i}" aria-label="Продукт"><option value="">— не продукт для рецептов —</option>${opts.map((o) => `<option value="${o.key}" ${o.key === x.key ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
          <input data-q="${i}" inputmode="decimal" value="${x.pack?.qty || ''}" placeholder="кол-во" aria-label="Размер упаковки">
          <select data-u="${i}" aria-label="Единица">${[['g', 'г'], ['ml', 'мл'], ['pcs', 'шт']].map(([u, l]) => `<option value="${u}" ${(x.pack?.unit || ING[x.key]?.base) === u ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div></div>`).join('')}</div>
      <p class="tiny muted">Отмечены позиции, которые мы сопоставили с продуктом. Проверьте размер упаковки — от него зависит цена за кг/л.</p>
      <button class="btn btn-primary btn-block" type="submit" ${inTg ? '' : 'disabled'}>${icon('check', 20)}${inTg ? 'Сохранить отмеченные цены' : 'Сохранять можно только из Telegram'}</button>
    </form>`;
    body.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const storeId = Number(body.querySelector('#rc-store').value);
      if (!storeId) { toast('Выберите магазин'); return; }
      const rows = [...body.querySelectorAll('[data-i]:checked')].map((c) => Number(c.dataset.i)).map((i) => ({
        key: body.querySelector(`[data-k="${i}"]`).value, packQty: Number(String(body.querySelector(`[data-q="${i}"]`).value).replace(',', '.')),
        packUnit: body.querySelector(`[data-u="${i}"]`).value, price: r.items[i].price, productName: r.items[i].name,
      })).filter((x) => x.key && x.packQty > 0);
      if (!rows.length) { toast('Отметьте хотя бы одну позицию с продуктом и размером упаковки'); return; }
      let ok = 0; const errs = [];
      for (const x of rows) {
        try { await api('/api/prices', { method: 'POST', body: { storeId, ...x, inStock: true, via: 'receipt' } }); ok++; } catch (err) { errs.push(`${ING[x.key].name}: ${err.message}`); }
      }
      haptic.ok();
      body.innerHTML = emptyState({ ic: 'check-circle-2', title: `Сохранено цен: ${ok}`, text: errs.length ? esc(errs.join('; ')) : 'Спасибо! Цены уже видны в сравнении.', actions: '<a class="btn btn-primary" href="#/compare">К сравнению цен</a>' });
    });
  }

  el.querySelector('.url-form').addEventListener('submit', (e) => { e.preventDefault(); const u = e.target.u.value.trim(); if (u) open(u); });
  el.querySelector('[data-scan]').addEventListener('click', async () => {
    const res = await scanQr();
    if (res === undefined) { toast('Сканер доступен в Telegram. Можно отсканировать QR камерой телефона и вставить ссылку.'); return; }
    if (res) open(res);
  });
  if (query.get('u')) open(query.get('u'));
}
