// Добавление цены с ценника. Только из Telegram — это защищает базу от спама.
import { icon } from '../icons.js';
import { esc, topbar, toast, emptyState, fmtKm } from '../lib/ui.js';
import { INGREDIENTS, ING } from '../shared/ingredients.js';
import { get, setLocation } from '../lib/state.js';
import { tg, haptic, getLocation } from '../lib/tg.js';
import { api } from '../lib/api.js';

const UNITS = [['g', 'г'], ['ml', 'мл'], ['pcs', 'шт.']];

export function render(el, { query, back }) {
  const presetStore = Number(query.get('store')) || null;
  const presetKey = query.get('key') || '';
  el.innerHTML = `${topbar('Добавить цену')}
    <div class="page-head"><h1 class="title-serif">Добавить цену</h1></div>
    <p class="subtitle" style="margin-top:0">Перепишите цену с ценника — её увидят все покупатели рядом</p>
    <div class="form-holder"><div class="skeleton sk-card"></div></div>`;
  const holder = el.querySelector('.form-holder');
  let alive = true;

  const devAnon = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!tg.inTelegram && !devAnon) {
    holder.innerHTML = emptyState({ ic: 'info', title: 'Откройте Foodly в Telegram', text: 'Добавлять цены можно только из Telegram: так мы защищаем базу от спама и ботов. Смотреть цены можно где угодно.' });
    return;
  }

  async function init() {
    let loc = get().location;
    if (!loc) {
      const r = await getLocation();
      if (r.ok) { loc = { lat: r.lat, lon: r.lon }; setLocation(loc); } else loc = { lat: 41.3111, lon: 69.2797, fallback: true };
    }
    let stores = [];
    try {
      const r = await api(`/api/stores/nearby?lat=${loc.lat}&lon=${loc.lon}&radius=5000`);
      stores = r.stores;
      if (presetStore && !stores.some((s) => s.id === presetStore)) {
        const one = await api(`/api/stores/${presetStore}`).catch(() => null);
        if (one) stores.unshift(one.store);
      }
    } catch (e) {
      if (!alive) return;
      holder.innerHTML = emptyState({ ic: 'alert-circle', title: 'Не удалось загрузить магазины', text: esc(e.message), actions: '<button type="button" class="btn btn-primary" data-retry>Повторить</button>' });
      holder.querySelector('[data-retry]').onclick = init;
      return;
    }
    if (!alive) return;
    if (!stores.length) {
      holder.innerHTML = emptyState({ ic: 'store', title: 'Рядом нет магазинов в базе', text: 'Магазины берутся из OpenStreetMap. Если вашего магазина там нет, его можно добавить на openstreetmap.org — он появится в Foodly после ближайшего обновления.' });
      return;
    }
    const items = INGREDIENTS.filter((i) => !i.never_buy).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    holder.innerHTML = `<form class="form" novalidate>
      <div class="field"><label for="f-store">Магазин</label>
        <select id="f-store" name="store" required>${stores.map((s) => `<option value="${s.id}" ${s.id === presetStore ? 'selected' : ''}>${esc(s.name)}${s.distance != null ? ` · ${fmtKm(s.distance)}` : ''}</option>`).join('')}</select></div>
      <div class="field"><label for="f-key">Продукт</label>
        <select id="f-key" name="key" required><option value="">Выберите продукт</option>${items.map((i) => `<option value="${i.key}" ${i.key === presetKey ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="f-name">Название на ценнике <span class="muted">(необязательно)</span></label>
        <input id="f-name" name="name" maxlength="160" placeholder="Например, «Молоко Nestle 3,2%»" autocomplete="off"></div>
      <div class="field"><label for="f-price">Цена, сум</label>
        <input id="f-price" name="price" inputmode="numeric" placeholder="12 500" autocomplete="off" required>
        <div class="err" data-err="price" hidden></div></div>
      <div class="field"><span class="label" id="f-pack-l">Упаковка</span>
        <div class="row2"><input name="pack" inputmode="decimal" placeholder="1000" aria-labelledby="f-pack-l" required>
          <div class="seg" role="radiogroup" aria-label="Единица">${UNITS.map(([u, l]) => `<button type="button" role="radio" data-unit="${u}">${l}</button>`).join('')}</div></div>
        <div class="hint">Вес или объём упаковки, как на ценнике. Для развесного товара — цена за 1000 г.</div>
        <div class="err" data-err="pack" hidden></div></div>
      <div class="switch-row" style="padding-top:4px"><div><div class="t" id="f-stock-l">Есть в наличии</div></div>
        <button type="button" class="switch" role="switch" aria-checked="true" aria-labelledby="f-stock-l" data-stock></button></div>
      <div class="field"><label for="f-exp">Срок годности <span class="muted">(если указан на упаковке)</span></label>
        <input id="f-exp" name="expiry" type="date"></div>
      <div class="note">${icon('info', 16)}<span>Цена сохранится с сегодняшней датой и будет видна всем. Ваше имя не показывается.</span></div>
      <button type="submit" class="btn btn-primary btn-block">${icon('check', 20)}Сохранить цену</button>
    </form>`;

    const f = holder.querySelector('form');
    let unit = 'g';
    const setUnit = (u) => { unit = u; f.querySelectorAll('[data-unit]').forEach((b) => { const on = b.dataset.unit === u; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); };
    const syncDefaultUnit = () => { const ing = ING[f.key.value]; if (ing) { setUnit(ing.base); if (!f.pack.value) f.pack.placeholder = ing.base === 'pcs' ? '10' : '1000'; } };
    setUnit('g'); syncDefaultUnit();
    f.key.addEventListener('change', syncDefaultUnit);
    f.addEventListener('click', (e) => {
      const u = e.target.closest('[data-unit]'); if (u) { setUnit(u.dataset.unit); haptic.tap(); }
      const sw = e.target.closest('[data-stock]'); if (sw) sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true');
    });
    f.price.addEventListener('input', () => {
      const digits = f.price.value.replace(/\D/g, '').slice(0, 9);
      f.price.value = digits ? Number(digits).toLocaleString('ru-RU').replace(/ |,/g, ' ') : '';
    });
    const showErr = (name, msg) => { const n = f.querySelector(`[data-err="${name}"]`); n.hidden = !msg; n.textContent = msg || ''; };

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const price = Number(f.price.value.replace(/\D/g, ''));
      const pack = Number(String(f.pack.value).replace(',', '.'));
      showErr('price', price >= 100 ? '' : 'Укажите цену в сумах');
      showErr('pack', pack > 0 ? '' : 'Укажите вес, объём или количество');
      if (!f.key.value) { toast('Выберите продукт', { type: 'error' }); return; }
      if (!(price >= 100) || !(pack > 0)) return;
      const btn = f.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = 'Сохраняем…';
      try {
        await api('/api/prices', { method: 'POST', body: {
          storeId: Number(f.store.value), key: f.key.value, productName: f.name.value.trim(), price, packQty: pack, packUnit: unit,
          inStock: f.querySelector('[data-stock]').getAttribute('aria-checked') === 'true', expiry: f.expiry.value || null,
        } });
        haptic.ok();
        toast('Спасибо! Цена добавлена');
        back();
      } catch (err) {
        haptic.warn();
        toast(err.message, { type: 'error' });
        btn.disabled = false; btn.innerHTML = `${icon('check', 20)}Сохранить цену`;
      }
    });
  }
  init();
  return () => { alive = false; };
}
