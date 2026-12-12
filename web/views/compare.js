// «Где купить продукты» — сравнение магазинов рядом по реальным ценам.
import { icon } from '../icons.js';
import { esc, ingImg, emptyState, topbar, toast, ago, fmtDate, fmtKm, plural } from '../lib/ui.js';
import { ING } from '../shared/ingredients.js';
import { formatSum, formatPack } from '../shared/pricing.js';
import { get, shoppingNeeds, updateSettings, setLocation } from '../lib/state.js';
import { getLocation, openLink, openLocationSettings, haptic } from '../lib/tg.js';
import { api, onWaking } from '../lib/api.js';

const TASHKENT = { lat: 41.3111, lon: 69.2797 };
const RADII = [1000, 3000, 5000, 10000];
const SORTS = { near: 'Ближе', cheap: 'Дешевле', stock: 'Больше в наличии' };

export const routeUrl = (s) => `https://yandex.uz/maps/?rtext=~${s.lat},${s.lon}&rtt=pd`;

let leafletLoading = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletLoading) {
    leafletLoading = new Promise((resolve, reject) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = 'vendor/leaflet/leaflet.js'; s.onload = () => resolve(window.L); s.onerror = reject; document.head.appendChild(s);
    });
  }
  return leafletLoading;
}

import { createStoreMap, webglOk } from '../lib/map3d.js';

export function render(el, { nav }) {
  const settings = get().settings;
  const st = { sort: 'cheap', radius: settings.radius || 3000, view: 'list', loc: null, locNote: '', data: null, error: null, loading: true, open: new Set(), waking: false };
  let abort = null; let map = null; let alive = true;
  const items = () => shoppingNeeds();

  el.innerHTML = `
    ${topbar('Где купить', { actions: `<button class="icon-btn" data-view aria-label="Показать на карте">${icon('map', 20)}</button>` })}
    <div class="page-head"><h1 class="title-serif">Где купить продукты</h1></div>
    <p class="subtitle" style="margin-top:0">Сравнение магазинов рядом</p>
    <div class="selects">
      <label class="select">${icon('map-pin', 18)}<span class="r-label"></span>${icon('chevron-down', 18, 'chev')}
        <select data-radius aria-label="Радиус поиска">${RADII.map((r) => `<option value="${r}">${fmtKm(r)}</option>`).join('')}</select></label>
      <label class="select">${icon('arrow-up-down', 18)}<span class="s-label"></span>${icon('chevron-down', 18, 'chev')}
        <select data-sort aria-label="Сортировка">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    </div>
    <div class="loc-line"></div>
    <div class="body"></div>
    <div class="cta-bar"></div>
  `;
  const body = el.querySelector('.body');
  const cta = el.querySelector('.cta-bar');
  el.querySelector('[data-radius]').value = String(st.radius);
  el.querySelector('[data-sort]').value = st.sort;

  const offWake = onWaking((on) => { st.waking = on; if (st.loading) draw(); });

  function header() {
    el.querySelector('.r-label').textContent = `До ${fmtKm(st.radius)}`;
    el.querySelector('.s-label').textContent = SORTS[st.sort];
    el.querySelector('.loc-line').innerHTML = st.loc
      ? `${icon('navigation', 15)}<span>${esc(st.locNote)}</span>${st.loc.fallback ? '<button type="button" class="link-btn" data-relocate>Определить</button>' : ''}`
      : `<span class="spinner"></span><span>Определяем местоположение…</span>`;
  }

  function sorted(results) {
    const r = [...results];
    if (st.sort === 'near') r.sort((a, b) => a.store.distance - b.store.distance);
    else if (st.sort === 'stock') r.sort((a, b) => (b.covered - a.covered) || (a.store.distance - b.store.distance));
    else r.sort((a, b) => (b.covered - a.covered) || (a.total - b.total));
    return r;
  }

  function storeCard(res, total) {
    const s = res.store;
    const ok = res.lines.filter((l) => l.status === 'ok');
    const full = res.covered === total;
    const open = st.open.has(s.id);
    const expiries = ok.filter((l) => l.offer.expiry);
    return `<article class="store-card">
      <button type="button" class="store-top" data-toggle="${s.id}" aria-expanded="${open}">
        <div class="store-thumbs" aria-hidden="true">${ok.slice(0, 3).map((l) => ingImg(l.key)).join('')}</div>
        <div class="store-main">
          <div class="store-name">${esc(s.name)}${s.chainName ? `<span class="verified" title="Сеть ${esc(s.chainName)}">${icon('check-circle-2', 16)}</span>` : ''}${res.demo ? '<span class="pill demo">ДЕМО</span>' : ''}</div>
          <div class="store-kind">${esc(s.kindLabel)}${s.address ? ` · ${esc(s.address)}` : ''}</div>
          <span class="pill ${full ? 'ok' : 'part'}">${full ? 'Есть всё' : `Есть ${res.covered} из ${total}`}</span>
          <div class="store-total">${formatSum(res.total)}</div>
        </div>
        <div class="store-side"><span>${icon('map-pin', 13)}${fmtKm(s.distance)}</span>${icon(open ? 'chevron-down' : 'chevron-right', 18)}</div>
      </button>
      <div class="fresh">Цены: ${ago(res.newestAt)}${res.oldestAt !== res.newestAt && ago(res.oldestAt) !== ago(res.newestAt) ? ` — ${ago(res.oldestAt)}` : ''}${res.demo ? ' · демонстрационные данные, не реальные цены' : ''}
        ${expiries.length ? `<br>Срок годности указан магазином: ${expiries.map((l) => `${esc(ING[l.key].name.toLowerCase())} — до ${fmtDate(l.offer.expiry)}`).join('; ')}` : ''}</div>
      ${open ? `<div class="store-lines">${res.lines.map((l) => line(l)).join('')}</div>` : ''}
      <div class="store-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-route="${s.id}">${icon('navigation', 16)}Маршрут</button>
        <button type="button" class="btn btn-ghost btn-sm" data-report="${s.id}">${icon('pencil', 16)}Добавить цену</button>
      </div>
    </article>`;
  }

  function line(l) {
    const name = ING[l.key]?.name || l.key;
    if (l.status === 'ok') {
      const o = l.offer;
      return `<div class="pline">${ingImg(l.key)}
        <div class="pline-main"><div>${esc(name)}</div>
          <div class="pline-sub">${esc(o.productName || formatPack(o.packQty, o.packUnit))}${o.productName ? ` · ${formatPack(o.packQty, o.packUnit)}` : ''}${l.packs > 1 ? ` × ${l.packs}` : ''} · ${ago(o.reportedAt)}${l.approx ? ' · количество примерно' : ''}</div></div>
        <div class="pline-price">${formatSum(l.cost)}<small>${formatSum(o.unitPrice.value)}/${o.unitPrice.per}</small></div></div>`;
    }
    return `<div class="pline na">${ingImg(l.key)}<div class="pline-main"><div>${esc(name)}</div>
      <div class="pline-sub">${l.status === 'out_of_stock' ? `нет в наличии (${ago(l.offer.reportedAt)})` : 'нет данных о цене'}</div></div>
      <button type="button" class="link-btn" data-report-key="${l.key}" data-store="">Указать</button></div>`;
  }

  function bestBlock(d, total) {
    const parts = [];
    const single = d.bestSingle && d.results.find((r) => r.store.id === d.bestSingle.storeId);
    const split = d.bestSplit;
    if (split && split.groups.length > 1 && (!single || split.total < single.total || single.covered < total)) {
      parts.push(`<div class="best-row"><span>Дешевле всего — в ${split.groups.length} ${plural(split.groups.length, ['магазине', 'магазинах', 'магазинах'])}<br>
        <span class="muted">${split.groups.map((g) => `${esc(g.store.name)}: ${esc(g.keys.map((k) => ING[k].name.toLowerCase()).join(', '))}`).join('<br>')}</span></span><b>${formatSum(split.total)}</b></div>`);
    }
    if (single) {
      parts.push(`<div class="best-row"><span>Всё в одном месте — ${esc(single.store.name)}<br><span class="muted">${single.covered === total ? 'есть все продукты' : `есть ${single.covered} из ${total}`} · ${fmtKm(single.store.distance)}</span></span><b>${formatSum(single.total)}</b></div>`);
    }
    return parts.length ? `<div class="best"><h3>${icon('sparkles', 18)}Выгодный вариант</h3>${parts.join('')}</div>` : '';
  }

  function draw() {
    header();
    const its = items();
    if (!its.length) {
      body.innerHTML = emptyState({ ic: 'shopping-cart', title: 'Нечего сравнивать', text: 'Добавьте продукты в список покупок — из рецепта или вручную.', actions: '<a class="btn btn-primary" href="#/recipes">Выбрать рецепт</a>' });
      cta.innerHTML = '';
      return;
    }
    if (st.loading) {
      body.innerHTML = `${st.waking ? `<div class="waking"><span class="spinner"></span><span>Сервер просыпается — на бесплатном хостинге это занимает до минуты. Рецепты и список работают и без него.</span></div>` : ''}
        <div class="skeleton sk-card"></div><div class="skeleton sk-card"></div><div class="skeleton sk-card"></div>`;
      cta.innerHTML = '';
      return;
    }
    if (st.error) {
      body.innerHTML = emptyState({ ic: 'alert-circle', title: 'Не удалось загрузить цены', text: esc(st.error), actions: '<button type="button" class="btn btn-primary" data-retry>Повторить</button>' });
      cta.innerHTML = '';
      return;
    }
    const d = st.data;
    const total = its.length;
    const noData = d.noDataKeys.filter((k) => its.some((i) => i.key === k));
    const noDataNote = noData.length ? `<div class="note warn">${icon('info', 16)}<span>Нет данных о ценах рядом: ${esc(noData.map((k) => ING[k].name.toLowerCase()).join(', '))}. Знаете цену? Добавьте её — это поможет всем.</span></div>` : '';

    if (!d.results.length) {
      const storesInfo = d.storesNearby
        ? `Рядом ${d.storesNearby} ${plural(d.storesNearby, ['магазин', 'магазина', 'магазинов'])}, но цен на эти продукты пока никто не добавил. Мы не выдумываем цены: они появляются, когда покупатели или магазины их добавляют.`
        : 'В этом радиусе не нашли продуктовых магазинов. Увеличьте радиус. Если база магазинов только загружается, попробуйте через пару минут.';
      body.innerHTML = `${emptyState({ ic: 'store', title: d.storesNearby ? 'Пока нет цен рядом' : 'Магазины не найдены', text: storesInfo })}
        ${d.withoutData.length ? `<div class="section-head"><h2 class="h2">Магазины рядом</h2></div>
        <div class="rlist">${d.withoutData.map((s) => `<div class="rrow" style="cursor:default">
          <div class="rrow-body"><div class="rrow-title">${esc(s.name)}</div><div class="rrow-status muted">${esc(s.kindLabel)} · ${fmtKm(s.distance)}</div></div>
          <button type="button" class="btn btn-soft btn-sm" data-report="${s.id}">${icon('pencil', 15)}Цена</button></div>`).join('')}</div>` : ''}`;
      cta.innerHTML = '';
      if (st.view === 'map') drawMap(d, []);
      return;
    }

    const results = sorted(d.results);
    if (!st.open.size && results[0]) st.open.add(results[0].store.id);
    body.innerHTML = `${bestBlock(d, total)}${noDataNote}

      ${results.map((r) => storeCard(r, total)).join('')}
      ${d.withoutData.length ? `<p class="small muted pad" style="margin-top:16px">Ещё ${d.withoutData.length} ${plural(d.withoutData.length, ['магазин', 'магазина', 'магазинов'])} рядом без данных о ценах.</p>` : ''}
      <p class="small muted pad" style="margin-top:8px">Цены — из отчётов покупателей и прайсов магазинов. Показываем цены не старше ${d.maxAgeDays} дней. Магазины — OpenStreetMap.</p>`;

    const single = d.bestSingle && d.results.find((r) => r.store.id === d.bestSingle.storeId);
    cta.innerHTML = single ? `<div class="cta-total"><span>Итого <small>в ${esc(single.store.name)}</small></span><span>${formatSum(single.total)}</span></div>
      <button type="button" class="btn btn-primary btn-block" data-route="${single.store.id}">${icon('navigation', 20)}Маршрут до магазина</button>` : '';
    if (st.view === 'map') drawMap(d, results);
  }

  async function drawMap(d, results) {
    let wrap = el.querySelector('.map-wrap');
    if (!wrap) {
      body.insertAdjacentHTML('afterbegin', `<div class="map-wrap"><div class="map" id="map" role="region" aria-label="Карта магазинов"></div>
        <div class="map-mode seg" role="radiogroup" aria-label="Вид карты"><button type="button" class="seg-btn" data-mapmode="2d">2D</button><button type="button" class="seg-btn" data-mapmode="3d">3D</button></div></div>`);
      wrap = el.querySelector('.map-wrap');
    }
    const holder = wrap.querySelector('#map');
    const want = st.mapMode || (webglOk() ? '3d' : '2d');
    wrap.querySelectorAll('[data-mapmode]').forEach((b) => b.classList.toggle('on', b.dataset.mapmode === want));
    const cheapest = results.filter((r) => r.covered).sort((a, b) => a.total - b.total)[0];
    const maxCovered = Math.max(1, ...results.map((r) => r.covered));
    const stores = [
      ...results.map((r) => ({
        id: r.store.id, lat: r.store.lat, lon: r.store.lon, name: r.store.name, label: `${r.covered}/${items().length}`, best: r === cheapest,
        score: r.covered / maxCovered,
        popup: `<b>${esc(r.store.name)}</b><br>Есть ${r.covered} из ${items().length} · ${formatSum(r.total)}<br><button type="button" class="link-btn" data-route="${r.store.id}">Маршрут</button>`,
      })),
      ...d.withoutData.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, name: s.name, label: '?', nodata: true, popup: `<b>${esc(s.name)}</b><br>Нет данных о ценах<br><a class="link-btn" href="#/report?store=${s.id}">Добавить цену</a>` })),
    ];
    if (webglOk()) {
      try {
        if (map) { map.destroy?.(); map.remove?.(); map = null; }
        holder.innerHTML = '';
        map = await createStoreMap(holder, { center: st.loc, radius: st.radius, stores, mode: want, onRoute: (id) => { const s = stores.find((x) => x.id === id); if (s) openLink(routeUrl(s)); } });
        if (!alive) { map.destroy(); return; }
        if (stores.length > 1) map.fit([st.loc, ...stores.slice(0, 12)]);
        return;
      } catch (e) {
        console.warn('3D-карта недоступна, показываю 2D', e);
        holder.innerHTML = '';
      }
    }
    wrap.querySelector('.map-mode').hidden = true;
    try {
      const L = await loadLeaflet();
      if (!alive) return;
      if (map) { map.remove(); map = null; }
      map = L.map(holder, { zoomControl: true, attributionControl: true }).setView([st.loc.lat, st.loc.lon], st.radius > 3000 ? 13 : 14);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© участники OpenStreetMap' }).addTo(map);
      L.marker([st.loc.lat, st.loc.lon], { icon: L.divIcon({ className: '', html: '<div class="map-me"></div>', iconSize: [16, 16] }), keyboard: false }).addTo(map);
      L.circle([st.loc.lat, st.loc.lon], { radius: st.radius, color: '#5b7838', weight: 1, fillOpacity: 0.04 }).addTo(map);
      for (const s of stores) {
        L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div class="map-pin ${s.nodata ? 'nodata' : ''}">${s.nodata ? '?' : s.label.split('/')[0]}</div>`, iconSize: [30, 30] }) }).addTo(map).bindPopup(s.popup);
      }
    } catch {
      holder.innerHTML = '<p class="small muted" style="padding:16px">Не удалось загрузить карту.</p>';
    }
  }

  async function load() {
    abort?.abort(); abort = new AbortController();
    st.loading = true; st.error = null; draw();
    try {
      st.data = await api('/api/compare', { method: 'POST', body: { lat: st.loc.lat, lon: st.loc.lon, radius: st.radius, items: items() }, signal: abort.signal });
    } catch (e) {
      if (e.code === 'aborted') return;
      st.error = e.message;
    }
    st.loading = false;
    if (alive) draw();
  }

  async function locate(force = false) {
    const saved = get().location;
    if (!force && saved && Date.now() - saved.at < 30 * 60 * 1000) {
      st.loc = saved; st.locNote = saved.fallback ? 'Центр Ташкента — геолокация недоступна' : 'Рядом с вами';
    } else {
      st.loc = null; header();
      const r = await getLocation();
      if (r.ok) { st.loc = { lat: r.lat, lon: r.lon }; st.locNote = 'Рядом с вами'; setLocation(st.loc); }
      else {
        st.loc = { ...TASHKENT, fallback: true };
        st.locNote = r.reason === 'denied' ? 'Центр Ташкента — доступ к геолокации запрещён' : 'Центр Ташкента — геолокация недоступна';
        if (r.canOpenSettings) toast('Разрешите доступ к геолокации, чтобы искать магазины рядом', { action: { label: 'Настройки', onClick: openLocationSettings } });
      }
    }
    if (alive && items().length) load(); else draw();
  }

  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-radius]')) { st.radius = Number(e.target.value); updateSettings({ radius: st.radius }); haptic.tap(); load(); }
    if (e.target.matches('[data-sort]')) { st.sort = e.target.value; haptic.tap(); draw(); }
  });
  el.addEventListener('click', (e) => {
    const t = e.target;
    const tog = t.closest('[data-toggle]');
    if (tog) { const id = Number(tog.dataset.toggle); st.open.has(id) ? st.open.delete(id) : st.open.add(id); draw(); return; }
    const route = t.closest('[data-route]');
    if (route) { const s = st.data.results.find((r) => r.store.id === Number(route.dataset.route))?.store; if (s) openLink(routeUrl(s)); return; }
    const rep = t.closest('[data-report]');
    if (rep) { nav(`report?store=${rep.dataset.report}`); return; }
    const repKey = t.closest('[data-report-key]');
    if (repKey) { const card = repKey.closest('.store-card'); const sid = card?.querySelector('[data-report]')?.dataset.report || ''; nav(`report?store=${sid}&key=${repKey.dataset.reportKey}`); return; }
    const mm = t.closest('[data-mapmode]');
    if (mm) { st.mapMode = mm.dataset.mapmode; el.querySelectorAll('[data-mapmode]').forEach((b) => b.classList.toggle('on', b === mm)); if (map?.setMode) map.setMode(st.mapMode); haptic.tap(); return; }
    if (t.closest('[data-view]')) { st.view = st.view === 'map' ? 'list' : 'map'; t.closest('[data-view]').classList.toggle('on', st.view === 'map'); if (st.view === 'list' && map) { (map.destroy || map.remove).call(map); map = null; } draw(); return; }
    if (t.closest('[data-retry]')) { load(); return; }
    if (t.closest('[data-relocate]')) locate(true);
  });

  draw();
  if (items().length) locate();
  return () => { alive = false; abort?.abort(); offWake(); if (map) (map.destroy || map.remove).call(map); };
}

