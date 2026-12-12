// Карта магазинов на MapLibre GL + бесплатные векторные тайлы OpenFreeMap (данные OpenStreetMap, без ключа).
// Режимы: 2D (сверху, плоские дома) и 3D (наклон, объёмные дома, магазины — объёмные столбики).
// Если WebGL нет или стиль не загрузился — вызывающий код откатывается на Leaflet.
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
let libPromise = null;

export function loadMapLibre() {
  if (!libPromise) {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    libPromise = import('../vendor/maplibre/maplibre-gl.mjs').then((m) => m.default || m);
  }
  return libPromise;
}

export const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };

/** Кружок-многоугольник вокруг точки (для объёмного «столбика» магазина и радиуса поиска). */
export function circlePolygon(lat, lon, meters, n = 20) {
  const coords = [];
  const dLat = meters / 111320; const dLon = meters / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; coords.push([lon + Math.cos(a) * dLon, lat + Math.sin(a) * dLat]); }
  return { type: 'Polygon', coordinates: [coords] };
}

/**
 * @param holder — элемент
 * @param opts { center:{lat,lon}, radius, stores:[{id,lat,lon,name,label,best,nodata,score(0..1),popup}], mode:'3d'|'2d', onRoute(id) }
 */
export async function createStoreMap(holder, opts) {
  const maplibregl = await loadMapLibre();
  const { center, radius } = opts;
  let mode = opts.mode || '3d';
  const map = new maplibregl.Map({
    container: holder, style: STYLE, center: [center.lon, center.lat], zoom: radius > 3000 ? 13 : 14.3,
    pitch: mode === '3d' ? 58 : 0, bearing: mode === '3d' ? -18 : 0, maxPitch: 75, attributionControl: { compact: true },
    cooperativeGestures: false, fadeDuration: 150,
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'top-right');
  const markers = [];

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('style timeout')), 15000);
    map.once('load', () => { clearTimeout(t); resolve(); });
    map.once('error', (e) => { if (!map.loaded()) { clearTimeout(t); reject(e.error || new Error('map error')); } });
  });

  // Подписи по-русски, где они есть в OSM
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'symbol' && map.getLayoutProperty(layer.id, 'text-field')) {
      try { map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ru'], ['get', 'name'], ['get', 'name:latin']]); } catch { /* */ }
    }
  }
  const buildingLayers = map.getStyle().layers.filter((l) => l.type === 'fill-extrusion').map((l) => l.id);
  // Дома: мягкие тёплые тона под визуальный стиль Foodly
  for (const id of buildingLayers) {
    try {
      map.setPaintProperty(id, 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, '#ece8df', 30, '#dcd6c9', 80, '#c9c2b2']);
      map.setPaintProperty(id, 'fill-extrusion-opacity', 0.88);
    } catch { /* */ }
  }

  // Радиус поиска
  map.addSource('radius', { type: 'geojson', data: { type: 'Feature', geometry: circlePolygon(center.lat, center.lon, radius, 64) } });
  map.addLayer({ id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': '#5b7838', 'fill-opacity': 0.05 } });
  map.addLayer({ id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': '#5b7838', 'line-width': 1.5, 'line-dasharray': [2, 2] } });

  // Магазины — объёмные столбики (3D). Высота: чем лучше вариант, тем выше.
  const features = opts.stores.map((s) => ({
    type: 'Feature', properties: { id: s.id, h: s.nodata ? 18 : 30 + (s.score || 0) * 90, c: s.best ? '#5b7838' : s.nodata ? '#a7a99f' : '#8aa865' },
    geometry: circlePolygon(s.lat, s.lon, 16, 18),
  }));
  map.addSource('stores3d', { type: 'geojson', data: { type: 'FeatureCollection', features } });
  map.addLayer({ id: 'stores-col', type: 'fill-extrusion', source: 'stores3d', paint: {
    'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.95,
  } });
  map.addLayer({ id: 'stores-cap', type: 'fill-extrusion', source: 'stores3d', paint: {
    'fill-extrusion-color': '#ffffff', 'fill-extrusion-height': ['+', ['get', 'h'], 3], 'fill-extrusion-base': ['get', 'h'], 'fill-extrusion-opacity': 0.95,
  } });

  // HTML-метки (видны в обоих режимах, кликабельны)
  const me = document.createElement('div'); me.className = 'map-me pulse';
  markers.push(new maplibregl.Marker({ element: me }).setLngLat([center.lon, center.lat]).addTo(map));
  for (const s of opts.stores) {
    const elp = document.createElement('button');
    elp.type = 'button'; elp.className = `map-pin3 ${s.best ? 'best' : ''} ${s.nodata ? 'nodata' : ''}`; elp.innerHTML = `<span>${s.label}</span>`;
    elp.setAttribute('aria-label', s.name);
    const popup = new maplibregl.Popup({ offset: 22, closeButton: true, maxWidth: '260px' }).setHTML(s.popup);
    const m = new maplibregl.Marker({ element: elp, anchor: 'bottom' }).setLngLat([s.lon, s.lat]).setPopup(popup).addTo(map);
    markers.push(m);
  }

  function setMode(m, animate = true) {
    mode = m;
    const vis = m === '3d' ? 'visible' : 'none';
    for (const id of [...buildingLayers, 'stores-col', 'stores-cap']) { try { map.setLayoutProperty(id, 'visibility', vis); } catch { /* */ } }
    const cam = m === '3d' ? { pitch: 58, bearing: -18 } : { pitch: 0, bearing: 0 };
    if (animate) map.easeTo({ ...cam, duration: 1100, easing: (t) => 1 - (1 - t) ** 3 }); else map.jumpTo(cam);
  }
  setMode(mode, false);

  // Кинематографичный «облёт» при первом показе 3D (если пользователь не просил меньше анимаций)
  if (mode === '3d' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    map.easeTo({ bearing: 12, duration: 3500, easing: (t) => t * (2 - t) });
  }

  holder.addEventListener('click', (e) => { const b = e.target.closest('[data-route]'); if (b) opts.onRoute?.(Number(b.dataset.route)); });

  return {
    map, setMode, get mode() { return mode; },
    fit(points) {
      if (points.length < 2) return;
      const lons = points.map((p) => p.lon); const lats = points.map((p) => p.lat);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 60, maxZoom: 15.5, duration: 900, pitch: mode === '3d' ? 58 : 0 });
    },
    destroy() { markers.forEach((m) => m.remove()); map.remove(); },
  };
}
