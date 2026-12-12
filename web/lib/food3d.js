// Процедурная 3D-еда Foodly (Three.js): у каждого продукта своя форма и цвет, посуда — по типу блюда.
// Ничего не загружается: геометрия строится из рецепта. Раскладка проверяет столкновения:
// каждый кусок занимает круг на поверхности, новый кусок ставится только туда, где он ни с чем не пересекается.
// Работает и в браузере, и в Node (без текстур) — так тесты проверяют все рецепты.
import * as THREE from '../vendor/three/three.min.js';
import { buildDessert } from './dessert3d.js';

const HAS_DOM = typeof document !== 'undefined';

/* ---------- Случайность с зерном: одно блюдо всегда выглядит одинаково ---------- */
export function rngFrom(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  const r = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.int = (lo, hi) => Math.floor(r.range(lo, hi + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}

/* ---------- Шум для «живых» форм (мясо, хлеб, картофель) ---------- */
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function noise3(x, y, z) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const xf = x - xi; const yf = y - yi; const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf); const w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}
function displace(geo, amp, freq = 6, seed = 0) {
  const p = geo.attributes.position; const v = new THREE.Vector3();
  // склеиваем совпадающие вершины, чтобы поверхность не «рвалась» по швам
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * freq + seed, v.y * freq + seed * 0.7, v.z * freq - seed) + 0.5 * noise3(v.x * freq * 2.3 + seed, v.y * freq * 2.3, v.z * freq * 2.3);
    const len = v.length() || 1;
    v.multiplyScalar(1 + (n * amp) / len);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ---------- Текстуры (только в браузере) ---------- */
const texCache = new Map();
function canvasTex(key, w, h, draw, repeat = [1, 1]) {
  if (!HAS_DOM) return null;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}
const speckTex = (key, base, specks, n = 500, size = 2) => canvasTex(key, 256, 256, (g, w, hh) => {
  g.fillStyle = base; g.fillRect(0, 0, w, hh);
  const r = rngFrom(key);
  for (let i = 0; i < n; i++) { g.fillStyle = r.pick(specks); g.globalAlpha = 0.25 + r() * 0.6; g.beginPath(); g.arc(r() * w, r() * hh, size * (0.4 + r()), 0, 7); g.fill(); }
  g.globalAlpha = 1;
});
const woodTex = () => tagN(woodTex0(), 'wood');
const woodTex0 = () => canvasTex('wood', 512, 512, (g, w, h) => {
  g.fillStyle = '#b8895a'; g.fillRect(0, 0, w, h);
  const r = rngFrom('wood');
  for (let i = 0; i < 140; i++) {
    const y = r() * h; g.strokeStyle = `rgba(85,50,22,${0.05 + r() * 0.14})`; g.lineWidth = 0.6 + r() * 2.6;
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 60 + i) * 5 + r() * 1.5); g.stroke();
  }
});
const tagN = (t, n) => { if (t) t.userData.n = n; return t; };
const crumbTex = (base) => tagN(speckTex(`crumb${base}`, base, ['#fff6df', '#d9b98a', '#c9a372'], 900, 1.6), 'crumb');
const searTex = (base) => tagN(searTex0(base), 'crust');
const searTex0 = (base) => canvasTex(`sear${base}`, 256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const r = rngFrom(base);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,18,8,${r() * 0.35})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 9, 0, 7); g.fill(); }
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,220,170,${r() * 0.12})`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4, 0, 7); g.fill(); }
});
const grillTex = (base) => tagN(grillTex0(base), 'meat');
const grillTex0 = (base) => canvasTex(`grill${base}`, 256, 256, (g, w, h) => {
  g.drawImage(searTex0(base).image, 0, 0);
  g.strokeStyle = 'rgba(25,10,4,.75)'; g.lineWidth = 9;
  for (let i = -2; i < 8; i++) { g.beginPath(); g.moveTo(i * 44, 0); g.lineTo(i * 44 + 120, h); g.stroke(); }
});
const cucumberTex = (flesh, seeds) => canvasTex(`cuc${flesh}${seeds}`, 256, 256, (g, w, h) => {
  g.fillStyle = flesh; g.fillRect(0, 0, w, h);
  const r = rngFrom(flesh);
  g.fillStyle = seeds; g.globalAlpha = 0.55;
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28; g.beginPath(); g.ellipse(w / 2 + Math.cos(a) * 34, h / 2 + Math.sin(a) * 34, 26, 14, a, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.fillStyle = '#f7f4e3';
  for (let i = 0; i < 18; i++) { const a = r() * 6.28; const d = 22 + r() * 22; g.beginPath(); g.ellipse(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 5, 2.5, a, 0, 7); g.fill(); }
});
const citrusTex = (flesh, pith) => canvasTex(`cit${flesh}`, 256, 256, (g, w, h) => {
  g.fillStyle = pith; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 10; i++) {
    const a0 = (i / 10) * Math.PI * 2 + 0.04; const a1 = a0 + Math.PI * 2 / 10 - 0.08;
    const grd = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, 118); grd.addColorStop(0, '#fffbe8'); grd.addColorStop(0.3, flesh); grd.addColorStop(1, flesh);
    g.fillStyle = grd; g.beginPath(); g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, 112, a0, a1); g.closePath(); g.fill();
  }
});

/* ---------- Рельеф: карта нормалей из карты высот ---------- */
// drawHeight рисует оттенки серого (светлее = выше). Из них считается карта нормалей —
// так поверхность получает микрорельеф (поры бисквита, корочка, волокна, глазурь), не добавляя полигонов.
export function normalTex(key, w, h, drawHeight, { strength = 2, repeat = [1, 1] } = {}) {
  if (!HAS_DOM) return null;
  const k = `n:${key}`;
  if (texCache.has(k)) return texCache.get(k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  drawHeight(g, w, h);
  const src = g.getImageData(0, 0, w, h).data;
  const out = g.createImageData(w, h); const d = out.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength; const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1); const i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  texCache.set(k, t);
  return t;
}
const blobs = (g, w, h, seed, n, rMin, rMax, light = true, alpha = 0.5) => {
  const r = rngFrom(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w; const y = r() * h; const rad = rMin + r() * (rMax - rMin);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const v = light ? 255 : 0; gr.addColorStop(0, `rgba(${v},${v},${v},${alpha * (0.4 + r() * 0.6)})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
};
/** Готовые карты рельефа. */
export const NMAP = {
  // поры бисквита и мякиша: много мелких ямок
  crumb: () => normalTex('crumb', 256, 256, (g, w, h) => { blobs(g, w, h, 'cr1', 1400, 1, 4, false, 0.7); blobs(g, w, h, 'cr2', 300, 2, 6, true, 0.3); }, { strength: 3.2, repeat: [2, 2] }),
  // корочка: бугры и трещинки
  crust: () => normalTex('crust', 256, 256, (g, w, h) => { blobs(g, w, h, 'cu1', 220, 6, 22, true, 0.5); blobs(g, w, h, 'cu2', 500, 1, 4, false, 0.5); const r = rngFrom('cuc'); g.strokeStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 26; i++) { g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); let x = r() * w; let y = r() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 26; y += (r() - 0.5) * 26; g.lineTo(x, y); } g.stroke(); } }, { strength: 2.6 }),
  // жареное мясо: волокна + обжарка
  meat: () => normalTex('meat', 256, 256, (g, w, h) => { const r = rngFrom('mt'); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},.18)`; g.lineWidth = 1 + r() * 3; const y = r() * h; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 30 + i) * 3); g.stroke(); } blobs(g, w, h, 'mt2', 160, 3, 12, true, 0.35); }, { strength: 2.4 }),
  // мелкие точки кожицы фруктов/овощей
  skin: () => normalTex('skin', 256, 256, (g, w, h) => blobs(g, w, h, 'sk', 900, 0.6, 2.2, false, 0.6), { strength: 1.1, repeat: [2, 2] }),
  // крем и глазурь: мягкие волны от лопатки
  cream: () => normalTex('cream', 256, 256, (g, w, h) => { const r = rngFrom('cm'); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(255,255,255,${0.08 + r() * 0.12})`; g.lineWidth = 6 + r() * 14; g.beginPath(); const y = r() * h; g.moveTo(-10, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 60, w * 0.6, y + (r() - 0.5) * 60, w + 10, y + (r() - 0.5) * 30); g.stroke(); } }, { strength: 1.4 }),
  // рисинки, крупа
  grain: () => normalTex('grain', 256, 256, (g, w, h) => { const r = rngFrom('gr'); for (let i = 0; i < 700; i++) { g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 6.28); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(0, 0, 5, 1.8, 0, 0, 7); g.fill(); g.restore(); } }, { strength: 2.2, repeat: [3, 3] }),
  // дерево: волокна
  wood: () => normalTex('woodn', 512, 512, (g, w, h) => { const r = rngFrom('wd'); for (let i = 0; i < 200; i++) { const y = r() * h; g.strokeStyle = `rgba(0,0,0,${0.06 + r() * 0.12})`; g.lineWidth = 0.6 + r() * 2; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 60 + i) * 5); g.stroke(); } }, { strength: 1.6 }),
  // ткань: переплетение нитей
  linen: () => normalTex('linen', 256, 256, (g, w, h) => { const r = rngFrom('ln'); for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(255,255,255,${0.12 + r() * 0.1})`; g.fillRect(0, y, w, 2); } for (let x = 0; x < w; x += 4) { g.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.1})`; g.fillRect(x, 0, 2, h); } }, { strength: 1.3, repeat: [6, 6] }),
  // глазурь керамики: едва заметная «апельсиновая корка»
  glaze: () => normalTex('glaze', 256, 256, (g, w, h) => blobs(g, w, h, 'gl', 300, 4, 14, true, 0.25), { strength: 0.6, repeat: [2, 2] }),
  // жидкость: лёгкая рябь
  ripple: () => normalTex('ripple', 256, 256, (g, w, h) => { for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(255,255,255,${0.05 + i * 0.01})`; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, 12 + i * 14, 0, 7); g.stroke(); } blobs(g, w, h, 'rp', 40, 8, 30, true, 0.15); }, { strength: 0.8 }),
  // камень/сланец
  stone: () => normalTex('stone', 512, 512, (g, w, h) => { blobs(g, w, h, 'st1', 500, 4, 30, true, 0.25); blobs(g, w, h, 'st2', 500, 4, 30, false, 0.25); }, { strength: 1.2, repeat: [2, 2] }),
};

/* ---------- Материалы ---------- */
const matCache = new Map();
function mat(color, o = {}) {
  const key = `${color}|${JSON.stringify(o, (k, v) => (v && v.isTexture ? v.uuid : v))}`;
  if (matCache.has(key)) return matCache.get(key);
  const { tex, physical, nmap, nscale = 1, rmap, ...rest } = o;
  const M = physical || ['clearcoat', 'clearcoatRoughness', 'transmission', 'sheen', 'thickness', 'ior', 'iridescence'].some((x) => x in rest) ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M({ color, roughness: 0.55, metalness: 0, ...rest });
  if (tex) m.map = tex;
  const auto = !nmap && nmap !== false && tex?.userData?.n && NMAP[tex.userData.n];
  if (auto) { m.normalMap = auto(); m.normalScale = new THREE.Vector2(nscale, nscale); }
  if (nmap) { m.normalMap = nmap; m.normalScale = new THREE.Vector2(nscale, nscale); }
  if (rmap) m.roughnessMap = rmap;
  if (m.sheen) { m.sheenColor = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5); m.sheenRoughness = 0.6; }
  matCache.set(key, m);
  return m;
}
const M = {
  ceramic: () => mat('#f7f5ef', { roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
  ceramicDark: () => mat('#2e3134', { roughness: 0.3, clearcoat: 0.6 }),
  glaze: () => mat('#3d5a4a', { roughness: 0.2, clearcoat: 1 }),
  wood: () => mat('#ffffff', { roughness: 0.55, tex: woodTex() || undefined }),
  woodPlain: () => mat('#b8895a', { roughness: 0.6 }),
  glass: () => mat('#ffffff', { physical: true, roughness: 0.03, transmission: 1, thickness: 0.06, ior: 1.5, transparent: true, opacity: 1 }),
  steel: () => mat('#cfd3d8', { roughness: 0.22, metalness: 0.95 }),
  ice: () => mat('#eef8ff', { physical: true, roughness: 0.08, transmission: 0.92, thickness: 0.2, ior: 1.31, transparent: true }),
};

/* ---------- Как выглядит каждый продукт ---------- */
// форма: slice ring wedge cube chunk strip leaf herb floret mushroom berry pea bean nut grain noodle penne sheet
//        egg qegg fillet shrimp mussel dollop sauce drizzle dust seeds crumb grated liquid none clove spear olive sprout
//        bread flatbread biscuit scoop slab sausage stick ribs wing chocolate flakes
const V = {};
const def = (spec) => spec.trim().split('\n').forEach((line) => {
  const [k, s, c, c2] = line.trim().split(/\s+/);
  if (k) V[k] = { s, c, c2 };
});
def(`
potato cube #e9c77c #d79d4a
sweet_potato cube #ef8d3b #c9642a
onion ring #f3e9cf
red_onion ring #b5517b #f1d9e6
spring_onion ring #6fae3f #d9ecc0
leek ring #dce9b2 #8ab45a
shallot ring #e9cdb8
carrot slice #f17a22 #e86a12
yellow_carrot strip #f2b230
garlic clove #f4eedb
tomato wedge #d8321e #f08068
cherry_tomato berry #e43a22
cucumber slice #c8e29a #2f6e2a
bell_pepper strip #e2402a
cabbage strip #dfe9b6
red_cabbage strip #7c2c6c
chinese_cabbage leaf #e9f1c6
broccoli floret #3f7e2c
cauliflower floret #f1ead5
beet cube #8f1d47
radish slice #f6f2f2 #d6355b
daikon slice #f5f3ec #eae6d8
turnip cube #efe6cf
mushrooms mushroom #caa47c
shiitake mushroom #6d4a2e
zucchini slice #ece8ae #3d6c2b
pumpkin cube #f08b23
eggplant cube #e5d5ab #3f2249
asparagus spear #6c9a3a
spinach leaf #2e6a2a
lettuce leaf #8cc25a
arugula leaf #4d8a33
peas pea #7dc040
green_beans spear #5c9a35
corn pea #f4c836
celery slice #b8d78a #8fb85e
celeriac cube #ece4ca
chili ring #d42a1a
jalapeno ring #3f8a2a
avocado wedge #b6cd6a #3c5a1f
okra slice #8eb66a #4f7a2f
artichoke wedge #b9c07a
olives olive #3a3a28
capers pea #6b7a3a
bamboo_shoots strip #ebdda4
bean_sprouts sprout #f3efd8
kale leaf #2f5a2a
dill herb #5a9a3a
parsley herb #3f8a2e
basil leaf #3f8a2e
coriander herb #4f9a38
mint leaf #4caa48
rosemary herb #4a6a3a
thyme herb #5a7a40
sage leaf #8aa27a
tarragon herb #5a8a3a
lemongrass ring #d6e2a0
ginger cube #e8cb8c
lemon slice #f7d834 #f3e08a
lime slice #8cc63f #6aa52a
orange slice #f39a1e #f6b65a
apple wedge #f5e8b9 #c8322a
pear wedge #f3eac0 #b5c25a
banana slice #f6e9ae #e7d07a
strawberry strawberry #d81f2a
raspberry berry #c8203f
blueberry berry #3a3f8a
cherry berry #8a0f1e
grapes berry #8ab84a
pomegranate seeds #c3122e
peach wedge #f6ad5d #e8603a
apricot wedge #f5a542
melon cube #f3d79c
watermelon cube #eb4a5b
mango cube #f7b632
pineapple cube #f6d862
kiwi slice #8db83a #6b4a2a
plum wedge #e8c05a #5a1a42
quince wedge #f0d98a
persimmon wedge #f27a1d
raisins nut #5a2f1e
dried_apricots nut #ea8b2b
prunes nut #2b1b1b
dates nut #6b3a1e
cranberry berry #b31b2b
coconut_milk liquid #f6f2e8
beef chunk #7b3b22
beef_mince crumb #7a3c24
beef_steak slab #6e2e1c #c0423a
beef_ribs ribs #6b2f1a
lamb chunk #7a3a24
lamb_mince crumb #7a3a26
lamb_ribs ribs #6f321c
tail_fat cube #f3e7d0
chicken chunk #d8a25a
chicken_breast slab #e3b26b #f4e2c4
chicken_thighs chunk #c98a44
chicken_wings wing #c8823a
chicken_mince crumb #dcb27c
chicken_liver chunk #5c201a
turkey slab #d9ad74 #f1e0c8
duck slab #8a4020 #d88a7a
pork chunk #b8743e
pork_mince crumb #b9784a
bacon stick #b5503a #f2d3c0
ham slice #ec9f9f #f6d0d0
sausage sausage #a8503a
sausages sausage #c8703a
salami slice #b42f3c #f2d8d8
kazy slice #8a3a2a #f0dccc
veal chunk #8a4a2c
rabbit chunk #d4a67a
salmon fillet #f08a5a #fbd5c2
trout fillet #ef8f6a #f8d8c8
cod fillet #f4f0e6 #e6d2a8
hake fillet #f3efe4 #e3cfa2
tuna fillet #c64a4a #8a2a2a
tuna_can crumb #d9b8a0
carp fillet #efe6d6 #d7c090
mackerel fillet #d2cbb8 #6a7480
herring fillet #c9ccd0 #6a7078
shrimp shrimp #f27b4a
squid ring #f4efe2
mussels mussel #23232f
crab_sticks stick #f4f1ea #e3502a
anchovy fillet #b9b4a8 #5a5e64
smoked_salmon slice #f2875a #fbd0b8
seaweed sheet #1d3a1f
eggs egg #ffffff #ffb21a
quail_eggs qegg #ffffff #ffb21a
milk liquid #f8f6f0
butter cube #f6e08c
ghee drizzle #f2c84a
cheese grated #f2c94a
mozzarella berry #f8f4ea
parmesan grated #f1e2a4
feta cube #f6f4ec
cream_cheese dollop #fbf8f0
mascarpone dollop #fbf6e8
ricotta dollop #f9f6ee
cottage_cheese crumb #f8f6ef
suzma dollop #fbfaf4
qurt berry #f1ecdc
sour_cream dollop #fbf9f3
cream liquid #fbf6ea
cream_light liquid #f8f4ea
yogurt dollop #fbfaf5
kefir liquid #f6f4ee
condensed_milk drizzle #e9d3a2
rice grain #f7f3e8
basmati grain #f6f0de
arborio grain #f4eedc
sushi_rice grain #fafaf4
buckwheat grain #8b5a33
oats porridge #e3cc9b
semolina porridge #f2e7c8
bulgur grain #d9b979
couscous grain #e9cd7a
quinoa grain #e9ddc1
millet grain #f0d160
pearl_barley grain #dac9a8
wheat_grain grain #d4b06a
corn_grits porridge #f3d150
flour none #ffffff
wholewheat_flour none #ffffff
rice_flour none #ffffff
rye_flour none #ffffff
cornstarch none #ffffff
breadcrumbs dust #d9aa5f
pasta penne #f1cf7a
spaghetti noodle #f1d184
fettuccine noodle #efcd7c
lasagna_sheets sheet #f0cf80
vermicelli noodle #f1d79a
egg_noodles noodle #ebc260
rice_noodles noodle #f6f3ea
udon noodle #f8f5ea
ramen_noodles noodle #efd488
lagman_noodles noodle #f3dca0
bread bread #e3b56c #9a5a2a
rye_bread bread #6b4a32 #3a2618
lepeshka flatbread #d99a4e #f3dcae
pita flatbread #efd6a4 #d9aa62
tortilla flatbread #f2dfae #d7b170
puff_pastry flatbread #e9b562 #f7dfa8
yeast none #ffffff
baking_powder none #ffffff
baking_soda none #ffffff
gelatin none #ffffff
cocoa dust #5a3420
dark_chocolate chocolate #3e2318
milk_chocolate chocolate #6e4228
vanilla none #ffffff
sugar none #ffffff
brown_sugar none #ffffff
powdered_sugar dust #fbfbf8
maple_syrup drizzle #b8651e
lentils pea #d0763a
green_lentils pea #6b6a3a
mung pea #5b8a3a
chickpeas bean #e2c18a
beans bean #7b2b1f
white_beans bean #f1eadb
canned_beans bean #7b2b1f
split_peas pea #e9c94a
tofu cube #f4efdc
walnuts nut #a8744a
almonds nut #c89a6a
hazelnuts nut #a8743a
peanuts nut #d2a26a
peanut_butter dollop #c88a46
pistachios nut #9ab85a
cashews nut #e9d0a2
pine_nuts seeds #efdcae
sesame seeds #f2e6c2
sunflower_seeds seeds #6a6a5a
chia seeds #3a3a3a
flax seeds #8a5a2a
tahini drizzle #d9b98a
coconut_flakes flakes #fbfaf4
chopped_tomatoes sauce #c8301e
tomato_paste sauce #b52a18
passata sauce #c4321f
ketchup drizzle #b81c14
pickles slice #8a9a4a #5a6a2a
sauerkraut strip #e9e2aa
canned_peas pea #8ab84a
mayonnaise drizzle #fbf6e2
mustard dollop #d9b02a
soy_sauce sauce #3a1c0e
fish_sauce none #ffffff
oyster_sauce sauce #4a2412
hoisin sauce #4a1a12
teriyaki sauce #5a2a12
worcestershire none #ffffff
sriracha drizzle #d22a14
chili_paste sauce #b8241a
miso none #ffffff
curry_paste sauce #c86a1e
pesto sauce #4f7a2a
vinegar none #ffffff
balsamic drizzle #2a1410
rice_vinegar none #ffffff
mirin none #ffffff
sake none #ffffff
white_wine none #ffffff
red_wine none #ffffff
broth liquid #d9a34a
coconut_cream liquid #f8f4ea
veg_oil none #ffffff
olive_oil drizzle #b8a43a
sesame_oil none #ffffff
lard none #ffffff
salt none #ffffff
black_pepper dust #2a2420
cumin seeds #8a6a3a
coriander_seed seeds #b89a5a
paprika dust #c4301a
chili_flakes flakes #c4281a
turmeric dust #e8a51a
curry_powder dust #d79a2a
garam_masala dust #7a4a2a
cinnamon dust #8a4f2a
nutmeg none #ffffff
cardamom none #ffffff
cloves none #ffffff
star_anise none #ffffff
oregano herb #6a7a3a
dried_herbs herb #6a7a3a
bay_leaf none #ffffff
barberry seeds #b8141e
sumac dust #8a1f2a
saffron none #ffffff
smoked_paprika dust #a8281a
five_spice none #ffffff
khmeli_suneli dust #8a7a3a
adjika sauce #b8301a
horseradish dollop #f4efe0
wasabi dollop #8cb84a
honey drizzle #e7a62a
jam dollop #b81f3a
water liquid #e9f3f6
ice ice #eef8ff
coffee liquid #3a1d10
tea liquid #a8541c
vine_leaves leaf #4a6a2a
matsoni dollop #fbfaf4
suluguni slice #f6efd8 #f0e4c0
adyghe_cheese cube #f8f6ee
pomegranate_molasses drizzle #5a0f14
tkemali sauce #8a9a2a
dried_mint herb #6a8a4a
fenugreek dust #c4a23a
savoiardi biscuit #f0cf86
biscuits biscuit #dca65a
ice_cream scoop #f6eccf
chicken_gizzards chunk #6a2a1e
beef_liver chunk #5a1f1a
soda_water liquid #edf6f8
tonic liquid #f2f7f6
cola liquid #3b1608
ginger_ale liquid #e7c47a
grenadine liquid #c0102a
sugar_syrup none #ffffff
orange_juice liquid #f7a321
pineapple_juice liquid #f5d860
apple_juice liquid #e9b84a
cranberry_juice liquid #b3142a
tomato_juice liquid #c8281a
coconut_water liquid #f2f3e8
matcha liquid #7aa83a
hibiscus liquid #a3122a
rum liquid #c88a3a
vodka liquid #f4f8fa
gin liquid #f4f8fa
tequila liquid #f2e8c0
prosecco liquid #f3e6a0
`);
export function visualOf(k) { return V[k] || { s: 'none', c: '#ffffff' }; }
export const VISUAL_KEYS = Object.keys(V);

/* ---------- Раскладка без столкновений ---------- */
export class Layout {
  constructor({ radius, surface = () => 0, rng, shape = 'circle', halfX = radius, halfZ = radius }) {
    this.radius = radius; this.surface = surface; this.rng = rng; this.items = []; this.shape = shape; this.halfX = halfX; this.halfZ = halfZ;
  }
  inside(x, z, r) {
    if (this.shape === 'rect') return Math.abs(x) + r <= this.halfX && Math.abs(z) + r <= this.halfZ;
    return Math.hypot(x, z) + r <= this.radius;
  }
  free(x, z, r, y0, h, layer) {
    for (const it of this.items) {
      if (it.layer !== layer) continue;
      if (y0 >= it.y0 + it.h || it.y0 >= y0 + h) continue; // по высоте не пересекаются
      if (Math.hypot(x - it.x, z - it.z) < r + it.r) return false;
    }
    return true;
  }
  /** Высота поверхности (с учётом того, что уже лежит) в точке. */
  topAt(x, z, r = 0, layer) {
    let y = this.surface(x, z);
    for (const it of this.items) if ((layer === undefined || it.support) && Math.hypot(x - it.x, z - it.z) < it.r * 0.85 + r * 0.3) y = Math.max(y, it.y0 + it.top);
    return y;
  }
  /** Найти место для круга радиуса r. opts: minD, maxD (кольцо), around [x,z,spread], tries, layer, onTop. */
  place(r, h, opts = {}) {
    const { layer = 0, tries = 60, minD = 0, maxD = this.radius, around = null, onTop = false, support = false, top = h } = opts;
    for (let i = 0; i < tries; i++) {
      let x; let z;
      if (around) { const a = this.rng() * Math.PI * 2; const d = Math.sqrt(this.rng()) * around[2]; x = around[0] + Math.cos(a) * d; z = around[1] + Math.sin(a) * d; }
      else { const a = this.rng() * Math.PI * 2; const d = minD + Math.sqrt(this.rng()) * Math.max(0, Math.min(maxD, this.radius) - r - minD); x = Math.cos(a) * d; z = Math.sin(a) * d; }
      if (!this.inside(x, z, r)) continue;
      const y0 = onTop ? this.topAt(x, z, r, true) : this.surface(x, z);
      if (!this.free(x, z, r, y0, h, layer)) continue;
      const it = { x, z, r, y0, h, top, layer, support };
      this.items.push(it);
      return it;
    }
    return null;
  }
  reserve(x, z, r, h, opts = {}) {
    const it = { x, z, r, y0: opts.y0 ?? this.surface(x, z), h, top: opts.top ?? h, layer: opts.layer ?? 0, support: opts.support ?? true };
    this.items.push(it); return it;
  }
  /** Все пары, которые пересекаются (для тестов). */
  collisions() {
    const out = [];
    for (let i = 0; i < this.items.length; i++) for (let j = i + 1; j < this.items.length; j++) {
      const a = this.items[i]; const b = this.items[j];
      if (a.layer !== b.layer) continue;
      if (a.y0 >= b.y0 + b.h - 1e-6 || b.y0 >= a.y0 + a.h - 1e-6) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < a.r + b.r - 1e-6) out.push([i, j, +(a.r + b.r - d).toFixed(4)]);
    }
    return out;
  }
}

/* ---------- Кирпичики: формы продуктов ---------- */
const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const geoCache = new Map();
const cg = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; return o; };

function leafShape(len, wid, serr = 0) {
  const s = new THREE.Shape(); s.moveTo(0, 0);
  const n = 14;
  for (let i = 1; i <= n; i++) { const t = i / n; const w = Math.sin(t * Math.PI) * wid * (1 + (serr && i % 2 ? serr : 0)); s.lineTo(w, t * len); }
  for (let i = n - 1; i >= 1; i--) { const t = i / n; const w = Math.sin(t * Math.PI) * wid * (1 + (serr && i % 2 ? serr : 0)); s.lineTo(-w, t * len); }
  s.lineTo(0, 0);
  const g = new THREE.ShapeGeometry(s, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); const y = p.getY(i); p.setZ(i, x * x * 2.2 + Math.sin(y * 9) * 0.01); }
  g.rotateX(-Math.PI / 2); g.computeVertexNormals();
  return g;
}

/** Строит один кусок продукта. Возвращает { obj, r (радиус следа), h (высота) }. Нижняя точка — y=0. */
export function piece(k, rng, scale = 1) {
  const v = visualOf(k); const s = scale; const c = v.c; const c2 = v.c2 || c;
  const fresh = (col, o = {}) => mat(col, { roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.4, nmap: NMAP.skin() || undefined, nscale: 0.6, ...o });
  const g = new THREE.Group();
  const add = (o) => { g.add(o); return o; };
  let r = 0.1 * s; let h = 0.05 * s;
  switch (v.s) {
    case 'slice': {
      const rr = (k === 'kiwi' || k === 'lemon' || k === 'lime' || k === 'orange' ? 0.16 : k === 'salami' || k === 'kazy' || k === 'ham' || k === 'suluguni' ? 0.17 : 0.11) * s;
      const t = 0.035 * s;
      const face = /lemon|lime|orange/.test(k) ? citrusTex(c, c2) : /cucumber|zucchini|okra|kiwi|pickles/.test(k) ? cucumberTex(c, c2) : null;
      const top = mesh(cg(`slc${rr}`, () => new THREE.CylinderGeometry(rr * 0.93, rr * 0.93, t, 36)), fresh(face ? '#ffffff' : c, face ? { tex: face } : {}));
      top.position.y = t / 2;
      const rim = mesh(cg(`rim${rr}`, () => new THREE.TorusGeometry(rr * 0.95, t * 0.55, 10, 40)), fresh(c2, { roughness: 0.3 }));
      rim.rotation.x = Math.PI / 2; rim.position.y = t / 2; rim.scale.z = 0.9;
      add(top); add(rim);
      g.rotation.y = rng() * 6.28; g.children.forEach((o) => { o.rotation.z += (rng() - 0.5) * 0.12; });
      r = rr + t * 0.6; h = t * 1.4; break;
    }
    case 'ring': {
      const rr = (k === 'squid' ? 0.08 : k === 'spring_onion' || k === 'chili' || k === 'jalapeno' || k === 'lemongrass' ? 0.035 : 0.1) * s;
      const tube = rr * 0.2;
      const o = add(mesh(cg(`ring${rr}`, () => new THREE.TorusGeometry(rr, tube, 10, 32)), fresh(c, { transmission: /onion|leek|shallot/.test(k) ? 0.25 : 0, thickness: 0.05 })));
      o.rotation.x = Math.PI / 2 + (rng() - 0.5) * 0.15; o.position.y = tube; o.scale.set(1, 1 + rng() * 0.25, 1);
      if (/onion|leek|shallot/.test(k) && rr > 0.05) { const inner = add(mesh(cg(`ringi${rr}`, () => new THREE.TorusGeometry(rr * 0.68, tube * 0.8, 8, 28)), fresh(c2))); inner.rotation.x = Math.PI / 2; inner.position.y = tube * 0.8; }
      r = rr + tube; h = tube * 2.2; break;
    }
    case 'wedge': {
      const rr = (k === 'avocado' ? 0.13 : 0.12) * s;
      const lune = (rad) => { const gg = new THREE.SphereGeometry(rad, 22, 16, -0.55, 1.1, 0, Math.PI); gg.rotateZ(-Math.PI / 2); gg.scale(1, 0.9, 1); return gg; };
      add(mesh(cg(`wedgeo${k}${rr}`, () => lune(rr)), fresh(c2, { side: THREE.DoubleSide })));
      add(mesh(cg(`wedgei${k}${rr}`, () => lune(rr * 0.9)), fresh(c, { side: THREE.DoubleSide, roughness: 0.3 })));
      g.rotation.y = rng() * 6.28; r = rr * 1.05; h = rr * 0.95; break;
    }
    case 'cube': {
      const a = (k === 'tofu' || k === 'feta' || k === 'butter' ? 0.12 : k === 'ginger' ? 0.05 : 0.1) * s * (0.85 + rng() * 0.3);
      const geo = cg(`cube${k}${Math.round(a * 1000)}`, () => displace(new THREE.BoxGeometry(a, a * 0.85, a, 4, 4, 4), a * 0.06, 14, a * 50));
      const o = add(mesh(geo, mat(c, { roughness: /potato|pumpkin|tofu/.test(k) ? 0.5 : 0.35, tex: /potato|pumpkin|sweet/.test(k) ? searTex(c) || undefined : undefined, clearcoat: /beet|melon|watermelon|mango|pineapple/.test(k) ? 0.6 : 0 })));
      o.position.y = a * 0.42; o.rotation.set((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3);
      r = a * 0.75; h = a * 0.95; break;
    }
    case 'chunk': {
      // кусок мяса: скруглённый неровный брусок, корочка темнее на рёбрах (цвет по вершинам)
      const a = 0.11 * s * (0.85 + rng() * 0.35);
      const seed = Math.floor(rng() * 4);
      const geo = cg(`chunk2${k}${Math.round(a * 1000)}${seed}`, () => {
        const gg = new THREE.BoxGeometry(a * 1.5, a * 1.0, a * 1.25, 8, 6, 8);
        const p = gg.attributes.position; const v3 = new THREE.Vector3(); const col = [];
        const base = new THREE.Color(c); const dark = base.clone().multiplyScalar(0.62).lerp(new THREE.Color('#5a2a12'), 0.25); const light = base.clone().lerp(new THREE.Color('#e8a27a'), 0.18);
        for (let i = 0; i < p.count; i++) {
          v3.fromBufferAttribute(p, i);
          const n = v3.clone().normalize(); const len = v3.length();
          v3.lerp(n.multiplyScalar(len), 0.45); // скругляем углы
          const nz = noise3(v3.x * 22 + seed, v3.y * 22, v3.z * 22) + 0.5 * noise3(v3.x * 55, v3.y * 55 + seed, v3.z * 55);
          v3.multiplyScalar(1 + nz * 0.09);
          p.setXYZ(i, v3.x, v3.y, v3.z);
          const edge = Math.min(1, (Math.abs(v3.x) / (a * 0.75) + Math.abs(v3.y) / (a * 0.5) + Math.abs(v3.z) / (a * 0.62)) / 2.2);
          const cc = light.clone().lerp(dark, THREE.MathUtils.clamp(edge * 0.7 + nz * 0.45 - 0.1, 0, 1));
          col.push(cc.r, cc.g, cc.b);
        }
        gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        gg.computeVertexNormals(); return gg;
      });
      const o = add(mesh(geo, mat('#ffffff', { roughness: 0.5, vertexColors: true, clearcoat: 0.35, clearcoatRoughness: 0.5, nmap: NMAP.meat() || undefined, nscale: 1.6 })));
      o.position.y = a * 0.5; o.rotation.set((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3);
      r = a * 0.95; h = a * 1.15; break;
    }
    case 'slab': {
      const L = 0.42 * s; const W = 0.26 * s; const T = 0.08 * s;
      const shape = new THREE.Shape(); const n = 24;
      for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; const rr = 1 + 0.06 * Math.sin(a * 3 + 1); shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * L / 2 * rr, Math.sin(a) * W / 2 * rr); }
      const geo = cg(`slab${k}`, () => { const gg = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: true, bevelThickness: T * 0.35, bevelSize: T * 0.4, bevelSegments: 4, curveSegments: 24 }); gg.rotateX(-Math.PI / 2); gg.translate(0, T * 0.35, 0); return gg; });
      add(mesh(geo, [mat(HAS_DOM ? '#ffffff' : c, { roughness: 0.55, tex: grillTex(c) || undefined, clearcoat: 0.35 }), mat(new THREE.Color(c).multiplyScalar(0.7).getStyle(), { roughness: 0.6, clearcoat: 0.3 })]));
      g.rotation.y = rng() * 6.28; r = L * 0.55; h = T * 1.8; break;
    }
    case 'fillet': {
      const L = 0.44 * s; const W = 0.2 * s; const T = 0.07 * s;
      const shape = new THREE.Shape();
      shape.moveTo(-L / 2, 0); shape.bezierCurveTo(-L / 2, W * 0.7, L * 0.3, W * 0.6, L / 2, W * 0.12); shape.lineTo(L / 2, -W * 0.12); shape.bezierCurveTo(L * 0.3, -W * 0.6, -L / 2, -W * 0.7, -L / 2, 0);
      const geo = cg(`fil${k}`, () => { const gg = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: true, bevelThickness: T * 0.45, bevelSize: T * 0.35, bevelSegments: 5, curveSegments: 20 }); gg.rotateX(-Math.PI / 2); gg.translate(0, T * 0.45, 0); return gg; });
      const flake = canvasTex(`flake${c}`, 256, 128, (gx, w, hh) => { gx.fillStyle = c; gx.fillRect(0, 0, w, hh); gx.strokeStyle = 'rgba(255,255,255,.55)'; gx.lineWidth = 3; for (let i = 0; i < 14; i++) { gx.beginPath(); gx.moveTo(i * 20, 0); gx.quadraticCurveTo(i * 20 + 18, hh / 2, i * 20, hh); gx.stroke(); } });
      add(mesh(geo, [mat(HAS_DOM ? '#ffffff' : c, { roughness: 0.4, tex: flake || undefined, clearcoat: 0.5 }), mat(c2, { roughness: 0.5 })]));
      g.rotation.y = rng() * 6.28; r = L * 0.55; h = T * 1.9; break;
    }
    case 'strip': case 'stick': case 'spear': {
      const L = (v.s === 'spear' ? 0.3 : v.s === 'stick' ? 0.26 : 0.2) * s; const w = (v.s === 'stick' ? 0.045 : v.s === 'spear' ? 0.022 : 0.028) * s;
      const geo = cg(`strip${v.s}${k}`, () => { const gg = new THREE.CapsuleGeometry(w, L, 4, 10); gg.rotateZ(Math.PI / 2); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + (x * x) * 1.4); } gg.computeVertexNormals(); return gg; });
      const o = add(mesh(geo, fresh(c)));
      o.position.y = w; o.rotation.y = rng() * 6.28;
      if (v.s === 'stick' && c2 !== c) { const st = add(mesh(cg(`stripe${k}`, () => { const gg = new THREE.CapsuleGeometry(w * 1.03, L * 0.9, 4, 10, 0, Math.PI); gg.rotateZ(Math.PI / 2); return gg; }), fresh(c2))); st.position.y = w; st.rotation.y = o.rotation.y; }
      if (v.s === 'spear') { const tip = add(mesh(cg(`tip${k}`, () => new THREE.ConeGeometry(w * 1.4, w * 4, 10)), fresh(c))); tip.rotation.z = -Math.PI / 2; tip.position.set(Math.cos(-o.rotation.y) * (L / 2 + w * 2), w, Math.sin(-o.rotation.y) * (L / 2 + w * 2)); }
      r = L / 2 + w * 2.2; h = w * 2.4; break;
    }
    case 'leaf': {
      const L = (k === 'basil' || k === 'mint' || k === 'sage' ? 0.1 : k === 'arugula' ? 0.16 : 0.26) * s;
      const geo = cg(`leaf${k}`, () => leafShape(L, L * (k === 'arugula' ? 0.22 : 0.36), k === 'arugula' || k === 'kale' ? 0.35 : 0));
      const veins = canvasTex(`vein${c}`, 128, 256, (gx, w, hh) => { gx.fillStyle = c; gx.fillRect(0, 0, w, hh); gx.strokeStyle = 'rgba(255,255,230,.35)'; gx.lineWidth = 3; gx.beginPath(); gx.moveTo(w / 2, hh); gx.lineTo(w / 2, 0); gx.stroke(); gx.lineWidth = 1.5; for (let i = 0; i < 9; i++) { const y = hh - i * 26; gx.beginPath(); gx.moveTo(w / 2, y); gx.lineTo(0, y - 30); gx.moveTo(w / 2, y); gx.lineTo(w, y - 30); gx.stroke(); } });
      const o = add(mesh(geo, mat(HAS_DOM ? '#ffffff' : c, { side: THREE.DoubleSide, roughness: 0.42, clearcoat: 0.4, tex: veins || undefined, sheen: 0.3 })));
      o.position.set(0, 0.012, -L / 2); const holder = new THREE.Group(); holder.add(o); g.add(holder); g.remove(o);
      holder.add(o); holder.rotation.y = rng() * 6.28; holder.rotation.z = (rng() - 0.5) * 0.25;
      r = L * 0.55; h = 0.05 * s; break;
    }
    case 'herb': {
      // пучок мелких листиков — веточка
      const n = 5; const m = mat(c, { side: THREE.DoubleSide, roughness: 0.5 });
      const lg = cg(`herb${k}`, () => (k === 'dill' || k === 'rosemary' || k === 'thyme' || k === 'tarragon' ? leafShape(0.05, 0.006) : leafShape(0.04, 0.018)));
      for (let i = 0; i < n; i++) { const o = add(mesh(lg, m)); o.position.set((rng() - 0.5) * 0.04 * s, 0.01, (rng() - 0.5) * 0.04 * s); o.rotation.set(0, rng() * 6.28, (rng() - 0.5) * 0.5); o.scale.setScalar(s); }
      r = 0.05 * s; h = 0.03 * s; break;
    }
    case 'floret': {
      const m = fresh(c, { roughness: 0.7, clearcoat: 0 });
      const stem = add(mesh(cg('fstem', () => new THREE.CylinderGeometry(0.02, 0.028, 0.08, 10)), fresh(k === 'cauliflower' ? '#e9e4c8' : '#7aa85a')));
      stem.position.y = 0.04 * s; stem.scale.setScalar(s);
      const bud = cg('bud', () => displace(new THREE.IcosahedronGeometry(0.03, 2), 0.004, 40));
      for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; const d = i ? 0.035 : 0; const o = add(mesh(bud, m)); o.position.set(Math.cos(a) * d * s, (0.09 + (i ? -0.01 : 0.01)) * s, Math.sin(a) * d * s); o.scale.setScalar(s * (0.9 + rng() * 0.3)); }
      r = 0.075 * s; h = 0.13 * s; break;
    }
    case 'mushroom': {
      const cap = add(mesh(cg(`cap${k}`, () => displace(lathe([[0, 0], [0.07, 0.005], [0.085, 0.02], [0.075, 0.045], [0.04, 0.065], [0, 0.07]], 28), 0.003, 30)), mat(c, { roughness: 0.6 })));
      cap.position.y = 0.045 * s; cap.scale.setScalar(s);
      const gills = add(mesh(cg('gills', () => new THREE.CircleGeometry(0.068, 28)), mat('#9a7a5a', { side: THREE.DoubleSide, roughness: 0.9 })));
      gills.rotation.x = Math.PI / 2; gills.position.y = 0.047 * s; gills.scale.setScalar(s);
      const st = add(mesh(cg('stem', () => new THREE.CylinderGeometry(0.022, 0.028, 0.05, 12)), mat('#efe6d6', { roughness: 0.7 })));
      st.position.y = 0.025 * s; st.scale.setScalar(s);
      r = 0.09 * s; h = 0.12 * s; break;
    }
    case 'berry': case 'strawberry': {
      const rr = (k === 'blueberry' ? 0.03 : k === 'cherry_tomato' ? 0.065 : k === 'mozzarella' ? 0.06 : k === 'qurt' ? 0.045 : k === 'grapes' ? 0.045 : k === 'cranberry' ? 0.025 : 0.05) * s;
      if (v.s === 'strawberry' || k === 'raspberry') {
        const body = add(mesh(cg(`straw${k}`, () => displace(lathe(k === 'raspberry' ? [[0, 0], [0.032, 0.01], [0.042, 0.04], [0.03, 0.068], [0, 0.07]] : [[0, 0], [0.025, 0.01], [0.05, 0.045], [0.052, 0.07], [0.035, 0.09], [0, 0.092]], 28), k === 'raspberry' ? 0.004 : 0.0015, 70)), fresh(c, { clearcoat: 0.8 })));
        body.scale.setScalar(s); body.rotation.z = Math.PI / 2; body.position.y = 0.05 * s;
        if (v.s === 'strawberry') {
          const seedsM = mat('#f4d34a', { roughness: 0.4 });
          const sg = cg('sseed', () => new THREE.SphereGeometry(0.004, 6, 4));
          for (let i = 0; i < 28; i++) { const t = 0.15 + rng() * 0.7; const a = rng() * 6.28; const rad = 0.05 * Math.sin(t * Math.PI) * s; const o = add(mesh(sg, seedsM)); o.position.set((0.09 * t - 0.045) * s * -1 + 0.045 * s, 0.05 * s + Math.cos(a) * rad, Math.sin(a) * rad); }
          const leafM = mat('#3f8a2e', { side: THREE.DoubleSide });
          for (let i = 0; i < 5; i++) { const o = add(mesh(cg('sleaf', () => leafShape(0.04, 0.012)), leafM)); o.position.set(0.092 * s, 0.05 * s, 0); o.rotation.set((i / 5) * 6.28, 0, Math.PI / 2); o.scale.setScalar(s); }
        }
        g.rotation.y = rng() * 6.28; r = 0.06 * s; h = 0.1 * s; break;
      }
      const o = add(mesh(cg(`berry${rr}`, () => new THREE.SphereGeometry(rr, 24, 16)), fresh(c, { clearcoat: 0.9, clearcoatRoughness: 0.15 })));
      o.position.y = rr * 0.95; o.scale.y = k === 'grapes' ? 1.15 : 0.95;
      if (k === 'blueberry' || k === 'cherry_tomato' || k === 'cherry') { const cr = add(mesh(cg('calyx', () => new THREE.CylinderGeometry(0.008, 0.006, 0.012, 6)), mat(k === 'blueberry' ? '#2a2a4a' : '#4a7a2a'))); cr.position.y = rr * 1.95; cr.scale.setScalar(s); }
      r = rr; h = rr * 2; break;
    }
    case 'pea': case 'bean': case 'nut': case 'olive': {
      const sz = { pea: 0.026, bean: 0.04, nut: 0.045, olive: 0.045 }[v.s] * s * (k === 'lentils' || k === 'green_lentils' || k === 'mung' || k === 'capers' ? 0.7 : 1);
      const geo = cg(`${v.s}${k}`, () => { const gg = v.s === 'nut' ? displace(new THREE.IcosahedronGeometry(sz, 2), sz * 0.18, 30) : new THREE.SphereGeometry(sz, 16, 12); if (v.s === 'bean') gg.scale(1.45, 0.8, 0.95); if (v.s === 'olive') gg.scale(1.3, 0.95, 0.95); if (v.s === 'nut') gg.scale(k === 'almonds' || k === 'cashews' || k === 'pistachios' || k === 'dates' ? 1.5 : 1.1, 0.75, 1); return gg; });
      const o = add(mesh(geo, fresh(c, { clearcoat: v.s === 'olive' || v.s === 'pea' ? 0.8 : 0.2 })));
      o.position.y = sz * 0.8; o.rotation.y = rng() * 6.28;
      r = sz * (v.s === 'bean' || v.s === 'nut' || v.s === 'olive' ? 1.5 : 1.05); h = sz * 1.7; break;
    }
    case 'clove': {
      const o = add(mesh(cg('clove', () => { const gg = new THREE.SphereGeometry(0.035, 16, 12, 0, Math.PI * 2, 0, Math.PI); gg.scale(1, 0.75, 1.6); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + Math.max(0, z) * 0.6 * Math.abs(z) * 8); } gg.computeVertexNormals(); return gg; }), fresh(c, { roughness: 0.3, sheen: 0.4 })));
      o.position.y = 0.028 * s; o.scale.setScalar(s); o.rotation.y = rng() * 6.28; r = 0.06 * s; h = 0.06 * s; break;
    }
    case 'shrimp': {
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI * 1.35; return new THREE.Vector3(Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07); }));
      const geo = cg('shrimp', () => { const gg = new THREE.TubeGeometry(curve, 40, 0.028, 12); const p = gg.attributes.position; const n = p.count; for (let i = 0; i < n; i++) { const t = Math.floor(i / 13) / 40; const sc = 1 - t * 0.55; const y = p.getY(i); p.setY(i, y * sc + 0.028); } gg.computeVertexNormals(); return gg; });
      const stripes = canvasTex('shrimpT', 256, 32, (gx, w, hh) => { gx.fillStyle = c; gx.fillRect(0, 0, w, hh); for (let i = 0; i < 8; i++) { gx.fillStyle = 'rgba(255,240,230,.55)'; gx.fillRect(i * 32, 0, 10, hh); } });
      add(mesh(geo, mat(HAS_DOM ? '#ffffff' : c, { roughness: 0.35, clearcoat: 0.7, tex: stripes || undefined })));
      const tail = add(mesh(cg('stail', () => new THREE.ConeGeometry(0.03, 0.05, 3)), mat('#e2502a', { clearcoat: 0.5 })));
      tail.position.set(Math.cos(Math.PI * 1.35) * 0.07, 0.025, Math.sin(Math.PI * 1.35) * 0.07); tail.rotation.set(Math.PI / 2, 0, 0.8);
      g.scale.setScalar(s); g.rotation.y = rng() * 6.28; r = 0.1 * s; h = 0.06 * s; break;
    }
    case 'mussel': {
      const shell = cg('mshell', () => { const gg = new THREE.SphereGeometry(0.06, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2); gg.scale(1.6, 0.5, 0.9); return gg; });
      const a = add(mesh(shell, mat(c, { roughness: 0.25, clearcoat: 1, side: THREE.DoubleSide }))); a.rotation.z = Math.PI; a.position.y = 0.03;
      const meat = add(mesh(cg('mmeat', () => { const gg = new THREE.SphereGeometry(0.045, 16, 10); gg.scale(1.6, 0.35, 0.8); return gg; }), mat('#f2a05a', { clearcoat: 0.6 }))); meat.position.y = 0.03;
      g.scale.setScalar(s); g.rotation.y = rng() * 6.28; r = 0.1 * s; h = 0.05 * s; break;
    }
    case 'egg': case 'qegg': {
      // глазунья: неровный белок + выпуклый желток
      const R0 = (v.s === 'qegg' ? 0.09 : 0.2) * s;
      const shape = new THREE.Shape(); const n = 40; const ph = rng() * 10;
      for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; const rr = R0 * (1 + 0.12 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 7 + ph * 2)); shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
      const wgeo = new THREE.ExtrudeGeometry(shape, { depth: 0.006 * s, bevelEnabled: true, bevelThickness: 0.012 * s, bevelSize: 0.018 * s, bevelSegments: 5, curveSegments: 40 });
      wgeo.rotateX(-Math.PI / 2); wgeo.translate(0, 0.012 * s, 0);
      add(mesh(wgeo, mat('#ffffff', { roughness: 0.25, clearcoat: 0.6, sheen: 0.2 })));
      const yolk = add(mesh(cg(`yolk${v.s}`, () => new THREE.SphereGeometry(R0 * 0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)), mat(v.c2, { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })));
      yolk.scale.set(1, 0.7, 1); yolk.position.set(R0 * 0.08, 0.02 * s, R0 * 0.05);
      r = R0 * 1.15; h = 0.02 * s + R0 * 0.3; break;
    }
    case 'dollop': {
      const geo = cg('dollop', () => { const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([0.08 * (1 - t) ** 0.7, 0.07 * t]); } const gg = lathe(pts, 36); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const y = p.getY(i); const a = Math.atan2(z, x) + y * 60; const k2 = 1 + 0.08 * Math.sin(a * 2); p.setX(i, x * k2); p.setZ(i, z * k2); } gg.computeVertexNormals(); return gg; });
      const o = add(mesh(geo, mat(c, { roughness: 0.25, clearcoat: 0.6, sheen: 0.4 })));
      o.scale.setScalar(s); r = 0.085 * s; h = 0.07 * s; break;
    }
    case 'scoop': {
      const o = add(mesh(cg('scoop', () => displace(new THREE.SphereGeometry(0.1, 32, 20), 0.008, 18)), mat(c, { roughness: 0.55, sheen: 0.5 })));
      o.position.y = 0.085 * s; o.scale.setScalar(s); r = 0.105 * s; h = 0.19 * s; break;
    }
    case 'grated': case 'crumb': case 'seeds': case 'dust': case 'flakes': case 'sprout': {
      // мелочь — обрабатывается посыпкой (sprinkle), сюда попадаем только как кусок-горстка
      const o = add(mesh(cg(`heap${v.s}`, () => displace(new THREE.SphereGeometry(0.07, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.008, 30)), mat(c, { roughness: 0.85 })));
      o.scale.set(s, s * 0.5, s); r = 0.075 * s; h = 0.04 * s; break;
    }
    case 'sausage': {
      const o = add(mesh(cg(`saus${k}`, () => { const gg = new THREE.CapsuleGeometry(0.04, k === 'sausages' ? 0.22 : 0.16, 8, 16); gg.rotateZ(Math.PI / 2); return gg; }), mat(c, { roughness: 0.35, clearcoat: 0.6, tex: searTex(c) || undefined, color: HAS_DOM ? '#ffffff' : c })));
      o.position.y = 0.04 * s; o.scale.setScalar(s); g.rotation.y = rng() * 6.28; r = 0.15 * s; h = 0.08 * s; break;
    }
    case 'ribs': case 'wing': {
      const o = add(mesh(cg(`rib${v.s}`, () => { const gg = new THREE.CapsuleGeometry(0.06, 0.18, 6, 14); gg.rotateZ(Math.PI / 2); return displace(gg, 0.012, 12); }), mat(HAS_DOM ? '#ffffff' : c, { roughness: 0.45, clearcoat: 0.6, tex: searTex(c) || undefined })));
      o.position.y = 0.055 * s; o.scale.setScalar(s);
      const bone = add(mesh(cg('bone', () => new THREE.CylinderGeometry(0.014, 0.016, 0.08, 10)), mat('#f2ead8', { roughness: 0.4 })));
      bone.rotation.z = Math.PI / 2; bone.position.set(0.17 * s, 0.05 * s, 0); bone.scale.setScalar(s);
      g.rotation.y = rng() * 6.28; r = 0.17 * s; h = 0.12 * s; break;
    }
    case 'chocolate': {
      const o = add(mesh(cg('choc', () => new THREE.BoxGeometry(0.06, 0.02, 0.06, 2, 1, 2)), mat(c, { roughness: 0.3, clearcoat: 0.4 })));
      o.position.y = 0.01 * s; o.rotation.set((rng() - 0.5) * 0.4, rng() * 6.28, (rng() - 0.5) * 0.4); o.scale.setScalar(s); r = 0.05 * s; h = 0.04 * s; break;
    }
    case 'biscuit': {
      const o = add(mesh(cg(`bisc${k}`, () => (k === 'savoiardi' ? (() => { const gg = new THREE.CapsuleGeometry(0.03, 0.14, 6, 14); gg.rotateZ(Math.PI / 2); gg.scale(1, 0.6, 1.3); return gg; })() : displace(new THREE.CylinderGeometry(0.07, 0.07, 0.022, 30), 0.004, 20))), mat(c, { roughness: 0.75, tex: crumbTex(c) || undefined, color: HAS_DOM ? '#ffffff' : c })));
      o.position.y = 0.014 * s; o.scale.setScalar(s); g.rotation.y = rng() * 6.28; r = (k === 'savoiardi' ? 0.11 : 0.075) * s; h = 0.035 * s; break;
    }
    default: return null;
  }
  const bb = new THREE.Box3().setFromObject(g);
  if (Number.isFinite(bb.min.y) && Math.abs(bb.min.y) > 1e-4) { const sh = new THREE.Group(); sh.add(g); g.position.y -= bb.min.y; h = Math.max(h, bb.max.y - bb.min.y); return { obj: sh, r, h }; }
  return { obj: g, r, h };
}

/* ---------- Посуда ---------- */
export { mat, mesh, lathe, canvasTex, displace, M as MATS, plate, bowl, board, glass, liquidSurface, sprinkle, roles, blendColor };
// Посуда может быть в разном стиле (ляган, гжель, керамика…). Стиль задаёт table3d.js через setTableware.
let TW = null; let CUR = null;
export function setTableware(provider) { TW = provider; }
export function currentTableware() { return CUR; }
function vesselMat(kind, pts) { return (CUR && CUR.material && CUR.material(kind, pts)) || M.ceramic(); }
function plate(R = 1.15) {
  const g = new THREE.Group();
  const pts = [[0, 0], [R * 0.6, 0], [R * 0.66, 0.012], [R * 0.66, 0.04], [R * 0.86, 0.06], [R, 0.1], [R * 1.005, 0.11], [R * 0.97, 0.112], [R * 0.84, 0.075], [R * 0.66, 0.055], [0, 0.055]];
  const m = mesh(lathe(pts, 128), vesselMat('plate', pts));
  g.add(m);
  // профиль верхней поверхности — для физики (куски скатываются к центру, упираются в бортик)
  const profile = [[R * 0.66, 0.055], [R * 0.84, 0.075], [R * 0.97, 0.112], [R * 1.005, 0.11], [R * 1.2, 0]];
  return { obj: g, radius: R * 0.62, surface: () => 0.055, rim: R, profile, type: 'plate' };
}
function bowl(R = 0.95, depth = 0.55) {
  const g = new THREE.Group();
  const pts = [[0, 0], [R * 0.42, 0], [R * 0.44, 0.03], [R * 0.75, depth * 0.35], [R * 0.97, depth], [R, depth + 0.012], [R * 0.95, depth + 0.012], [R * 0.72, depth * 0.38], [R * 0.4, 0.07], [0, 0.07]];
  const m = mesh(lathe(pts, 128), vesselMat('bowl', pts));
  g.add(m);
  // радиус чаши на высоте y (внутренняя стенка) — чтобы куски не протыкали стенки
  const innerAt = (y) => { const pp = [[0.07, R * 0.4], [depth * 0.38, R * 0.72], [depth, R * 0.95]]; if (y <= pp[0][0]) return pp[0][1]; for (let i = 1; i < pp.length; i++) if (y <= pp[i][0]) { const t = (y - pp[i - 1][0]) / (pp[i][0] - pp[i - 1][0]); return pp[i - 1][1] + t * (pp[i][1] - pp[i - 1][1]); } return pp[pp.length - 1][1]; };
  const floorAt = (d) => { if (d <= R * 0.4) return 0.07; for (let y = 0.07; y <= depth; y += 0.005) if (innerAt(y) >= d) return y; return depth; };
  const profile = [[R * 0.4, 0.07], [R * 0.72, depth * 0.38], [R * 0.95, depth + 0.012], [R * 1.0, depth + 0.012], [R * 1.2, 0]];
  return { obj: g, radius: R * 0.4, depth, innerAt, floorAt, surface: () => 0.07, rim: R, profile, type: 'bowl' };
}
function board(W = 2.4, D = 1.5) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); const r = 0.12;
  shape.moveTo(-W / 2 + r, -D / 2); shape.lineTo(W / 2 - r, -D / 2); shape.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + r); shape.lineTo(W / 2, D / 2 - r); shape.quadraticCurveTo(W / 2, D / 2, W / 2 - r, D / 2); shape.lineTo(-W / 2 + r, D / 2); shape.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - r); shape.lineTo(-W / 2, -D / 2 + r); shape.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + r, -D / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, 0.015, 0);
  g.add(mesh(geo, (CUR && CUR.material && CUR.material('board')) || M.wood()));
  return { obj: g, shape: 'rect', halfX: W / 2 - 0.12, halfZ: D / 2 - 0.12, radius: Math.hypot(W, D) / 2, surface: () => 0.1, rim: Math.hypot(W, D) / 2, type: 'board', W, D };
}
function glass(kind) {
  const g = new THREE.Group();
  const P = {
    highball: { pts: [[0, 0], [0.3, 0], [0.31, 0.06], [0.33, 1.25], [0.31, 1.25], [0.29, 0.08], [0, 0.08]], inner: (y) => 0.29 + (y - 0.08) * 0.017, top: 1.25, base: 0.08 },
    rocks: { pts: [[0, 0], [0.38, 0], [0.39, 0.1], [0.4, 0.62], [0.38, 0.62], [0.36, 0.12], [0, 0.12]], inner: () => 0.36, top: 0.62, base: 0.12 },
    coupe: { pts: [[0, 0], [0.28, 0], [0.28, 0.02], [0.04, 0.05], [0.035, 0.6], [0.12, 0.68], [0.36, 0.8], [0.44, 0.92], [0.42, 0.92], [0.34, 0.8], [0.1, 0.69], [0, 0.66]], inner: (y) => Math.max(0.02, 0.1 + (y - 0.69) * 2.2), top: 0.92, base: 0.69 },
    mug: { pts: [[0, 0], [0.4, 0], [0.42, 0.03], [0.42, 0.78], [0.38, 0.78], [0.37, 0.07], [0, 0.07]], inner: () => 0.37, top: 0.78, base: 0.07, opaque: true },
    cup: { pts: [[0, 0], [0.18, 0], [0.2, 0.03], [0.38, 0.42], [0.42, 0.5], [0.39, 0.5], [0.35, 0.42], [0.17, 0.08], [0, 0.07]], inner: (y) => 0.17 + (y - 0.07) * 0.42, top: 0.5, base: 0.07, opaque: true },
    jar: { pts: [[0, 0], [0.33, 0], [0.35, 0.05], [0.36, 0.95], [0.32, 1.0], [0.33, 1.05], [0.31, 1.05], [0.3, 1.0], [0.33, 0.95], [0.32, 0.08], [0, 0.08]], inner: () => 0.32, top: 1.05, base: 0.08 },
  }[kind];
  const body = mesh(lathe(P.pts, 72), P.opaque ? (kind === 'mug' ? M.glaze() : M.ceramic()) : M.glass());
  body.castShadow = !!P.opaque;
  g.add(body);
  if (kind === 'mug' || kind === 'cup') {
    const hnd = mesh(new THREE.TorusGeometry(kind === 'mug' ? 0.16 : 0.1, 0.035, 12, 32, Math.PI * 1.3), kind === 'mug' ? M.glaze() : M.ceramic());
    hnd.position.set(kind === 'mug' ? 0.47 : 0.4, kind === 'mug' ? 0.4 : 0.3, 0); hnd.rotation.z = -Math.PI * 0.65; g.add(hnd);
  }
  if (kind === 'cup') { const sauc = mesh(lathe([[0, 0], [0.5, 0], [0.62, 0.035], [0.64, 0.05], [0.6, 0.05], [0.45, 0.025], [0, 0.025]], 72), M.ceramic()); sauc.position.y = -0.03; g.add(sauc); }
  return { obj: g, ...P };
}

/* ---------- Сыпучее и жидкое ---------- */
function sprinkle(group, layout, k, n, rng, area = layout.radius, opts = {}) {
  const v = visualOf(k);
  const sizes = { dust: 0.008, seeds: 0.012, flakes: 0.014, herb: 0.02, grated: 0.03, crumb: 0.026, sprout: 0.05 };
  const sz = sizes[v.s] || 0.015;
  let geo;
  if (v.s === 'grated') geo = cg('grate', () => new THREE.BoxGeometry(0.008, 0.006, 0.05));
  else if (v.s === 'sprout') geo = cg('sprout', () => { const gg = new THREE.CapsuleGeometry(0.006, 0.08, 3, 6); gg.rotateZ(Math.PI / 2); return gg; });
  else if (v.s === 'crumb') geo = cg(`crumb${k}`, () => displace(new THREE.IcosahedronGeometry(sz, 1), sz * 0.3, 80));
  else if (v.s === 'herb') geo = cg(`hspeck${k}`, () => leafShape(0.03, 0.01));
  else if (v.s === 'flakes') geo = cg('flake', () => new THREE.BoxGeometry(sz, 0.002, sz * 0.7));
  else geo = cg(`speck${v.s}`, () => { const gg = new THREE.SphereGeometry(sz * 0.5, 6, 4); gg.scale(v.s === 'seeds' ? 1.6 : 1, 0.6, 1); return gg; });
  const im = new THREE.InstancedMesh(geo, mat(v.c, { roughness: v.s === 'crumb' ? 0.7 : 0.6, side: THREE.DoubleSide }), n);
  im.castShadow = v.s === 'crumb' || v.s === 'grated'; im.receiveShadow = true;
  const o = new THREE.Object3D();
  let placed = 0;
  for (let i = 0; i < n * 2 && placed < n; i++) {
    const a = rng() * 6.28; const d = Math.sqrt(rng()) * area * 0.96; const x = Math.cos(a) * d; const z = Math.sin(a) * d;
    if (!layout.inside(x, z, 0)) continue;
    const surf = layout.surface(x, z);
    const y = layout.topAt(x, z, 0, true);
    if (!opts.everywhere && !layout.liquid && y <= surf + 0.001) continue; // на пустую тарелку не сыплем
    o.position.set(x, y + sz * 0.25, z); o.rotation.set((rng() - 0.5) * 0.6, rng() * 6.28, (rng() - 0.5) * 0.6);
    o.scale.setScalar(0.8 + rng() * 0.5); o.updateMatrix(); im.setMatrixAt(placed++, o.matrix);
  }
  im.count = placed; group.add(im);
}
function grainMound(group, layout, k, cx, cz, R, H, rng, mix = [], tint = null) {
  const v = tint ? { ...visualOf(k), c: tint } : visualOf(k);
  const base = mesh(cg(`mound${R}${H}`, () => { const gg = new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2); gg.scale(1, H / R, 1); return gg; }), mat(v.c, { roughness: 0.6 }));
  const y0 = layout.surface(cx, cz);
  base.position.set(cx, y0, cz); group.add(base);
  const long = k === 'basmati' || k === 'rice' || k === 'sushi_rice' || k === 'arborio';
  const gsz = long ? 0.024 : 0.017;
  const geo = cg(`grain${k}`, () => { if (long) { const gg = new THREE.CapsuleGeometry(gsz * 0.42, gsz * (k === 'basmati' ? 2.4 : 1.5), 3, 8); gg.rotateZ(Math.PI / 2); return gg; } const gg = new THREE.IcosahedronGeometry(gsz * 0.6, 1); if (k === 'buckwheat') gg.scale(1, 1.2, 1); return gg; });
  const N = Math.round(R * R * 2600);
  const im = new THREE.InstancedMesh(geo, mat(v.c, { roughness: 0.28, clearcoat: tint ? 0.9 : k === 'sushi_rice' || long ? 0.5 : 0.2, sheen: 0.3 }), N);
  // каждое зерно чуть своего оттенка — горка «живая»
  const baseC = new THREE.Color(v.c); const tmpC = new THREE.Color();
  im.castShadow = true; im.receiveShadow = true;
  const mixIM = mix.map(([mk]) => { const mv = visualOf(mk); return new THREE.InstancedMesh(cg('mixstrip2', () => { const gg = new THREE.BoxGeometry(0.11, 0.016, 0.016, 4, 1, 1); return displace(gg, 0.002, 40); }), mat(mv.c, { roughness: 0.3, clearcoat: 0.7 }), Math.ceil(N * 0.16)); });
  const mixCount = mixIM.map(() => 0);
  const o = new THREE.Object3D(); let n = 0;
  for (let i = 0; i < N; i++) {
    const a = rng() * 6.28; const d = Math.sqrt(rng()) * R * 0.97;
    const hh = H * Math.sqrt(Math.max(0, 1 - (d / R) ** 2));
    const nx = Math.cos(a) * d; const nz = Math.sin(a) * d;
    o.position.set(cx + nx, y0 + hh + gsz * 0.15, cz + nz);
    // зерно лежит по касательной к склону
    o.rotation.set((rng() - 0.5) * 0.8, rng() * 6.28, (rng() - 0.5) * 0.8 + Math.atan2(d, H * 2) * 0.5);
    o.updateMatrix();
    let mi = mix.length && rng() < 0.12 ? Math.floor(rng() * mix.length) : -1;
    if (mi >= 0 && mixCount[mi] >= mixIM[mi].instanceMatrix.count) mi = -1; // не выходим за размер буфера
    if (mi >= 0) { mixIM[mi].setMatrixAt(mixCount[mi]++, o.matrix); continue; }
    tmpC.copy(baseC).offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.08);
    im.setColorAt(n, tmpC);
    im.setMatrixAt(n++, o.matrix);
  }
  im.count = n; group.add(im);
  mixIM.forEach((m, i) => { m.count = mixCount[i]; m.castShadow = true; group.add(m); });
  return layout.reserve(cx, cz, R, H + 0.02, { support: true });
}
function noodleNest(group, layout, k, cx, cz, R, rng, sauceColor = null) {
  const v = visualOf(k);
  const thick = k === 'udon' || k === 'lagman_noodles' ? 0.022 : k === 'fettuccine' ? 0.016 : k === 'vermicelli' || k === 'rice_noodles' ? 0.008 : 0.011;
  const m = mat(sauceColor || v.c, { roughness: 0.3, clearcoat: 0.6, sheen: 0.2, transmission: k === 'rice_noodles' ? 0.3 : 0, thickness: 0.02 });
  const y0 = layout.surface(cx, cz);
  const strands = 22;
  for (let s = 0; s < strands; s++) {
    const pts = []; const turns = 1.2 + rng() * 1.5; const ph = rng() * 6.28; const n = 40;
    for (let i = 0; i <= n; i++) {
      const t = i / n; const a = ph + t * turns * 6.28; const rr = R * (0.15 + 0.8 * Math.abs(Math.sin(t * Math.PI * (1 + rng() * 0.02)))) * (0.75 + 0.25 * Math.sin(a * 0.5));
      const hgt = (R * 0.55) * Math.sqrt(Math.max(0, 1 - (rr / R) ** 2)) + thick + s * 0.0012;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * rr, y0 + hgt, cz + Math.sin(a) * rr));
    }
    const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, thick, k === 'fettuccine' ? 4 : 8);
    if (k === 'fettuccine') tg.scale(1, 0.5, 1);
    const o = mesh(tg, m); group.add(o);
  }
  return layout.reserve(cx, cz, R * 1.02, R * 0.6, { support: true });
}
function penneHeap(group, layout, cx, cz, R, rng, color) {
  const geo = cg('penne', () => { const gg = new THREE.CylinderGeometry(0.03, 0.03, 0.14, 18, 1, true); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + x * 0.6 * Math.sign(p.getY(i))); } gg.computeVertexNormals(); return gg; });
  const m = mat(color, { roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide });
  const local = new Layout({ radius: R, rng, surface: () => layout.surface(cx, cz) });
  for (let level = 0; level < 3; level++) for (let i = 0; i < 26; i++) {
    const it = local.place(0.075, 0.06, { layer: level, maxD: R * (1 - level * 0.25) });
    if (!it) continue;
    const o = mesh(geo, m); o.position.set(cx + it.x, it.y0 + 0.032 + level * 0.055, cz + it.z); o.rotation.set(Math.PI / 2, rng() * 6.28, 0); o.rotateOnAxis(new THREE.Vector3(1, 0, 0), 0); o.rotation.z = rng() * 6.28; group.add(o);
  }
  return layout.reserve(cx, cz, R, 0.2, { support: true });
}
function liquidSurface(group, radius, y, color, o = {}) {
  const geo = new THREE.CircleGeometry(radius, 64);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const d = Math.hypot(x, z) / radius; p.setY(i, d > 0.92 ? (d - 0.92) * 0.25 * radius : 0); } // мениск у стенки
  geo.computeVertexNormals();
  const m = mesh(geo, mat(color, { roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, transmission: o.clear ? 0.85 : 0, thickness: 0.4, transparent: !!o.clear, ior: 1.33, nmap: NMAP.ripple() || undefined, nscale: 0.35, ...o.mat }));
  m.position.y = y; m.castShadow = false; group.add(m);
  if (o.fat) {
    // капли жира на бульоне
    const fr = rngFrom(color); const dg = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
    const dm = mat(new THREE.Color(color).lerp(new THREE.Color('#ffd27a'), 0.45).getStyle(), { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.75 });
    for (let i = 0; i < o.fat; i++) { const a = fr() * 6.28; const d = Math.sqrt(fr()) * radius * 0.85; const dd = mesh(dg, dm); dd.castShadow = false; dd.receiveShadow = false; dd.scale.setScalar(0.008 + fr() * fr() * 0.04); dd.position.set(Math.cos(a) * d, y + 0.002, Math.sin(a) * d); group.add(dd); }
  }
  // «тело» жидкости в прозрачной посуде
  if (o.body) {
    const b = mesh(new THREE.CylinderGeometry(radius * 0.995, o.body.bottomR, y - o.body.base, 64, 1, true), mat(color, { roughness: 0.1, transmission: o.clear ? 0.8 : 0.15, thickness: 0.5, transparent: true, opacity: o.clear ? 0.9 : 0.94, side: THREE.DoubleSide }));
    b.position.y = (y + o.body.base) / 2; group.add(b);
  }
  return m;
}
function sauceBlob(group, layout, color, cx, cz, R, rng, glossy = true) {
  const shape = new THREE.Shape(); const n = 48; const ph = rng() * 10;
  for (let i = 0; i <= n; i++) { const a = (i / n) * 6.28; const rr = R * (1 + 0.1 * Math.sin(a * 3 + ph) + 0.05 * Math.sin(a * 7 + ph)); shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.03, bevelSegments: 6, curveSegments: 48 });
  geo.rotateX(-Math.PI / 2);
  const m = mesh(geo, mat(color, { roughness: glossy ? 0.12 : 0.4, clearcoat: glossy ? 1 : 0.3, clearcoatRoughness: 0.05 }));
  m.position.set(cx, layout.surface(cx, cz) + 0.006, cz); m.castShadow = false; group.add(m);
  return layout.reserve(cx, cz, R * 1.1, 0.02, { layer: -1, support: false });
}
function drizzle(group, layout, color, rng, R) {
  const pts = []; const n = 7 + Math.floor(rng() * 4);
  for (let i = 0; i <= 60; i++) { const t = i / 60; const x = (t - 0.5) * 2 * R * 0.8; const z = Math.sin(t * Math.PI * n) * R * 0.55 * Math.sqrt(1 - (2 * t - 1) ** 2); pts.push(new THREE.Vector3(x, 0, z)); }
  const rot = rng() * 6.28;
  pts.forEach((p) => { const x = p.x * Math.cos(rot) - p.z * Math.sin(rot); const z = p.x * Math.sin(rot) + p.z * Math.cos(rot); p.set(x, layout.topAt(x, z, 0, true) + 0.012, z); });
  const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, 0.011, 8);
  tg.scale(1, 0.55, 1);
  group.add(mesh(tg, mat(color, { roughness: 0.1, clearcoat: 1 })));
}

/* ---------- Что за блюдо ---------- */
const KW = [
  ['plov', /плов|ош\b|pilaf|бирьяни|biryani/],
  ['noodlesoup', /лагман|рамен|ramen|фо бо|pho|удон.*суп|суп.*лапш|лапша.*суп|кесме|шорпа.*лапш|лапша$/],
  ['dumplings', /барак|манты|пельмен|хинкал|чучвар|варени|гёдз|гедза|gyoza|дим.?сам|баоцзы|momo|равиол|тортеллини|ушки|позы|буузы|кундюм|хошан/],
  ['hand-pies', /самса|чебурек|пирожк|эмпанад|кутаб|беляш|хычин|фатаер|кутабы|самоса|samosa|кыстыбый|пянсе/],
  ['skewers', /шашлык|кебаб на|шампур|якитори|сате|сатэ|люля|кабоб|шиш/],
  ['pizza', /пицц|pizza|лахмаджун|пиде/],
  ['burger', /бургер|burger|гамбургер|чизбургер/],
  ['sandwich', /сэндвич|сендвич|бутерброд|тост|брускет|кроке|панини|клаб|сандвич|багет с/],
  ['wrap', /шаурм|шаверм|буррито|ролл с|лаваш с|врап|wrap|кесадиль|тако|taco|фахитас|блинчик с|гёзлеме/],
  ['sushi', /суши|ролл|маки|онигири|кимпаб|гимбап/],
  ['pancakes', /блин|оладь|панкейк|pancake|сырник|драник|латке|креп|вафл|деруны/],
  ['friedeggs', /глазунья|яичница|шакшук|менемен|яйца пашот|яйцо пашот|бенедикт/],
  ['omelette', /омлет|фриттат|тортилья испан|болтунь|скрэмбл|тамагояки/],
  ['boiledeggs', /яйца вкрут|яйцо вкрут|яйца всмят|яйца в мешоч|варёные яйца|фаршированные яйца/],
  ['porridge', /каша|овсян|гранол|мюсли|манн|рисовая молочн|пшённ|кутья|сютлач|congee|конджи/],
  ['pasta', /паста|спагетт|макарон|фетучин|пенне|карбонар|болоньез|лазань|феттуч|лингвин|ньокки|по-флотски/],
  ['rice', /рис|ризотто|паэль|наси|кхао|джамбалая|гречк|булгур|кускус|киноа|перлов/],
  ['steak', /стейк|отбивн|эскалоп|шницел|бифштекс|медальон|филе.*гриль|грудк|котлета по-киев|кордон/],
  ['fish', /рыб|лосос|форел|треск|судак|скумбр|сельд|тунец|дорадо|сибас|хек|минтай|карп|кальмар|кревет|мидии|морепрод/],
  ['patties', /котлет|тефтел|фрикадел|фалафел|биточ|зраз|кюфт|кофт|наггетс|митбол|люля/],
  ['stew', /рагу|гуляш|карри|чили|жаркое|тушен|тушён|азу|димлама|басма|чанахи|чахохбили|оджахури|кавардак|бефстроганов|фрикасе|соте|рататуй|лечо|сациви|хашлама|жаркоп|бограч|тажин|кашкава|ирландск/],
  ['cake', /торт|чизкейк|тирамису|медовик|наполеон|бисквит|брауни|пирожн|рулет сладк|красный бархат|трайфл|захер|эстерхази|павлова|кекс|маффин|капкейк/],
  ['cookies', /печенье|печень|кульча|cookie|макарун|пряник|бискотти|хворост|урама|орешки|меренг|безе|трубочки|эклер|профитрол|чак-чак|пахлав|баклав|халва|парварда|рахат|щербет|нишалда|козинак|конфет|трюфел/],
  ['bread', /хлеб|лепёшк|лепешк|нон\b|багет|фокачч|чиабат|чапати|наан|лаваш$|пита$|батон|булоч|бриош|бублик|бейгл|круассан|катлам|патыр|обинон|гирдача|тандыр/],
  ['pie', /пирог|тарт|киш|кулебяк|ачма|штрудел|шарлотк|галет|крамбл|ватрушк|хачапури|осетинск|пай\b|запеканк|клафути|расстега|курник/],
  ['scoops', /морожен|сорбет|джелато|пломбир/],
  ['cups', /сумаля|сумалак|нишол|нишал|крем\b|ширгуруч|кисел|мусс|пудинг|панна.?котт|желе|крем-брюле|суфле|парфе|кисель|бланманже|трайфл|муhalab|мухаллаби|фирни|шир-брынч|десерт в стакан/],
];
export function classify(recipe) {
  const t = `${recipe.title} ${recipe.id}`.toLowerCase();
  const cat = recipe.cat;
  if (cat === 'drink') {
    if (/чай|tea|каркаде|матча|сбитень|масала|чой/.test(t)) return /холодн|айс|ice/.test(t) ? 'drink-tall' : 'drink-tea';
    if (/кофе|капучин|латте|эспрессо|раф|американо|мокко|флэт/.test(t)) return /холодн|айс|ice|фраппе|глясе/.test(t) ? 'drink-tall' : 'drink-tea';
    if (/какао|горячий шоколад|глинтвейн|сбитень/.test(t)) return 'drink-mug';
    if (/смузи|ласси|коктейль молоч|милкшейк|шейк|айран|кефир|тан\b|боза|кумыс|йогурт/.test(t)) return 'drink-smoothie';
    if (/маргарит|дайкири|космопол|мартини|сауэр|sour|сангрия|беллини|кир|апероль|негрони|шприц/.test(t)) return /апероль|шприц|сангрия/.test(t) ? 'drink-rocks' : 'drink-coupe';
    if (/компот|узвар|морс|лимонад|шарбат|айс|мохито|тоник|пунш|сок|квас|вода|колада|спритц|мул|фреш|сидр|кул/.test(t)) return /компот|морс|узвар|квас/.test(t) ? 'drink-jar' : 'drink-tall';
    return 'drink-tall';
  }
  if (cat === 'sauce') return 'sauce';
  for (const [name, re] of KW) if (re.test(t)) {
    if (name === 'rice' && cat === 'soup') continue;
    if ((name === 'cake' || name === 'cookies' || name === 'scoops' || name === 'cups') && !['dessert', 'baking', 'breakfast', 'snack'].includes(cat)) continue;
    if (name === 'bread' && cat === 'dessert') continue;
    return name;
  }
  if (cat === 'soup') return 'soup';
  if (cat === 'salad') return 'salad';
  if (cat === 'dessert') {
    const baked = (recipe.ingredients || []).some((x) => ['flour', 'wholewheat_flour', 'rice_flour', 'biscuits', 'savoiardi', 'puff_pastry', 'semolina'].includes(x.k));
    return baked ? 'cake' : 'cups';
  }
  if (cat === 'baking') return 'pie';
  if (cat === 'snack') return 'board';
  if (cat === 'side') return 'side';
  if (cat === 'breakfast') return 'porridge-or-plate';
  return 'main';
}

/* ---------- Роли продуктов в блюде ---------- */
const GRAINS = new Set(['rice', 'basmati', 'arborio', 'sushi_rice', 'buckwheat', 'bulgur', 'couscous', 'quinoa', 'millet', 'pearl_barley', 'wheat_grain']);
const NOODLES = new Set(['spaghetti', 'fettuccine', 'vermicelli', 'egg_noodles', 'rice_noodles', 'udon', 'ramen_noodles', 'lagman_noodles']);
const PROTEIN_SHAPES = new Set(['chunk', 'slab', 'fillet', 'shrimp', 'mussel', 'ribs', 'wing', 'sausage', 'crumb']);
function roles(recipe) {
  const ings = (recipe.ingredients || []).filter((x) => !x.when || x.active !== false);
  const grams = (x) => (x.u === 'g' || x.u === 'ml' ? x.q : x.u === 'pcs' ? x.q * 100 : x.u === 'tbsp' ? x.q * 15 : x.u === 'tsp' ? x.q * 5 : x.u === 'clove' ? x.q * 5 : x.u === 'bunch' ? x.q * 40 : 3) || 10;
  const list = ings.map((x) => ({ k: x.k, g: grams(x), v: visualOf(x.k) })).filter((x) => x.v.s !== 'none');
  const by = (pred) => list.filter(pred).sort((a, b) => b.g - a.g);
  return {
    list,
    grain: by((x) => GRAINS.has(x.k))[0],
    noodle: by((x) => NOODLES.has(x.k))[0],
    pasta: by((x) => x.k === 'pasta' || x.k === 'lasagna_sheets')[0],
    protein: by((x) => PROTEIN_SHAPES.has(x.v.s) && x.k !== 'tuna_can' || ['tofu', 'chickpeas', 'beans', 'canned_beans', 'white_beans'].includes(x.k)),
    veg: by((x) => ['slice', 'ring', 'wedge', 'cube', 'strip', 'floret', 'mushroom', 'pea', 'spear', 'clove', 'stick', 'olive', 'bean'].includes(x.v.s) && !PROTEIN_SHAPES.has(x.v.s) && !['tofu', 'chickpeas', 'beans', 'canned_beans', 'white_beans', 'butter'].includes(x.k)),
    leaves: by((x) => x.v.s === 'leaf'),
    fruit: by((x) => ['berry', 'strawberry'].includes(x.v.s) || (['slice', 'wedge', 'cube'].includes(x.v.s) && ['lemon', 'lime', 'orange', 'apple', 'pear', 'banana', 'peach', 'apricot', 'mango', 'pineapple', 'kiwi', 'plum', 'melon', 'watermelon', 'persimmon', 'quince'].includes(x.k))),
    nuts: by((x) => x.v.s === 'nut'),
    liquids: by((x) => x.v.s === 'liquid'),
    sauces: by((x) => x.v.s === 'sauce'),
    dollops: by((x) => x.v.s === 'dollop'),
    drizzles: by((x) => x.v.s === 'drizzle'),
    sprinkles: by((x) => ['herb', 'dust', 'seeds', 'flakes', 'grated', 'crumb', 'sprout'].includes(x.v.s) && !PROTEIN_SHAPES.has(x.v.s)),
    eggs: by((x) => x.v.s === 'egg' || x.v.s === 'qegg')[0],
    has: (k) => list.some((x) => x.k === k),
  };
}
function blendColor(items, fallback) {
  if (!items.length) return new THREE.Color(fallback);
  const c = new THREE.Color(0, 0, 0); let w = 0;
  for (const it of items) { const wt = Math.sqrt(it.g); c.add(new THREE.Color(it.v.c).multiplyScalar(wt)); w += wt; }
  return c.multiplyScalar(1 / w);
}

/* ---------- Сборка блюда ---------- */
/**
 * buildDish(recipe) → { group, layout(s), kind, parts }.
 * recipe: { id, title, cat, ingredients:[{k,q,u}] } (уже с выбранными вариантами).
 */
export function buildDish(recipe) {
  const rng = rngFrom(recipe.id || recipe.title || 'dish');
  const kind = classify(recipe);
  CUR = TW ? TW(recipe, kind) : null;
  const R = roles(recipe);
  const root = new THREE.Group(); root.name = 'dish';
  const layouts = [];
  const usedKeys = new Set();
  const PS = 1.55; // куски крупнее — блюдо выглядит сытным, а не пустым
  const put = (L, k, opts = {}, scale = 1) => {
    const p = piece(k, rng, scale * PS); if (!p) return null;
    const it = L.place(p.r, p.h, opts); if (!it) return null;
    it.loose = true;
    p.obj.position.set(it.x, it.y0, it.z); root.add(p.obj); usedKeys.add(k); p.obj.userData = { k, solid: true, loose: true, r: p.r, h: p.h, liquid: !!L.liquid };
    return it;
  };
  const scatter = (L, k, n, opts = {}, scale = 1) => { let c = 0; for (let i = 0; i < n; i++) if (put(L, k, opts, scale)) c++; return c; };
  const countFor = (g, per = 60, min = 2, max = 12) => Math.max(min + 1, Math.min(max + 4, Math.round((g / per) * 1.6)));
  const garnish = (L, area) => {
    R.dollops.slice(0, 1).forEach((x) => put(L, x.k, { onTop: true, layer: 5, maxD: area * 0.5 }));
    R.drizzles.slice(0, 1).forEach((x) => { drizzle(root, L, x.v.c, rng, area); usedKeys.add(x.k); });
    R.sprinkles.slice(0, 3).forEach((x) => { sprinkle(root, L, x.k, x.v.s === 'grated' ? 90 : x.v.s === 'herb' ? 40 : 120, rng, area); usedKeys.add(x.k); });
  };
  const vessel = (v, y = 0) => { v.obj.position.y = y; v.obj.userData.vessel = true; v.obj.userData.info = { type: v.type, rim: v.rim, profile: v.profile, halfX: v.halfX, halfZ: v.halfZ, surface: v.surface ? v.surface(0, 0) : 0 }; root.add(v.obj); return v; };

  // Десерты — отдельная детальная библиотека (торты, тарты, эклеры, мороженое…)
  let dessertType = null;
  if (recipe.cat === 'dessert' || (recipe.cat === 'baking' && /торт|пирожн|эклер|капкейк|маффин|печенье|тарт|рулет|штрудел|пончик|пахлав|вафл|чизкейк|брауни/.test(recipe.title.toLowerCase()))) {
    dessertType = buildDessert({ recipe, rng, R, root, layouts, usedKeys, vessel, plate, bowl, glass, board, Layout, piece, mat, mesh, lathe, displace, cg, canvasTex, normalTex, NMAP, crumbTex, searTex, speckTex, HAS_DOM });
  }
  if (!dessertType) switch (kind) {
    case 'soup': case 'noodlesoup': {
      const v = vessel(bowl(1.05, 0.6));
      const lvl = v.depth * 0.8;
      const liqAll = R.liquids.length ? R.liquids : [{ k: 'broth', g: 1, v: visualOf('broth') }];
      const liq = liqAll.filter((x) => x.k !== 'water').length ? liqAll.filter((x) => x.k !== 'water') : [{ k: 'broth', g: 1, v: { c: '#e0b56a' } }];
      const tint = [...R.sauces.map((x) => ({ ...x, g: x.g * 6 })), ...R.veg.filter((x) => ['beet', 'tomato', 'pumpkin', 'carrot', 'spinach', 'peas', 'split_peas', 'lentils', 'mushrooms'].includes(x.k)).map((x) => ({ ...x, g: x.g * (x.k === 'beet' ? 30 : x.k === 'lentils' || x.k === 'split_peas' || x.k === 'pumpkin' ? 8 : 2) })), ...R.list.filter((x) => ['paprika', 'turmeric', 'curry_paste', 'curry_powder', 'chili_paste', 'tomato_paste'].includes(x.k)).map((x) => ({ ...x, g: 120 }))];
      R.liquids.forEach((x) => usedKeys.add(x.k));
      const col = blendColor([...liq, ...tint], '#d9a34a');
      if (R.dollops.some((x) => /sour_cream|cream|yogurt|suzma|matsoni/.test(x.k)) && /крем|пюре/.test(recipe.title.toLowerCase())) col.lerp(new THREE.Color('#f4ead2'), 0.5);
      const rad = v.innerAt(lvl);
      liquidSurface(root, rad, lvl, `#${col.getHexString()}`, { mat: { roughness: 0.08 }, fat: /крем|пюре/.test(recipe.title.toLowerCase()) ? 0 : 60 });
      const L = new Layout({ radius: rad * 0.92, rng, surface: () => lvl - 0.025 });
      layouts.push(L); L.liquid = true;
      if (kind === 'noodlesoup' && (R.noodle || R.pasta)) noodleNest(root, L, (R.noodle || R.pasta).k, 0, 0, rad * 0.42, rng);
      for (const x of [...R.protein.slice(0, 2), ...R.veg.slice(0, 4)]) scatter(L, x.k, countFor(x.g, 70, 1, 5), {}, 0.62);
      if (R.eggs) put(L, R.eggs.k === 'quail_eggs' ? 'quail_eggs' : 'eggs', {}, 0.6);
      R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 3, {}, 0.6));
      garnish(L, rad * 0.8);
      break;
    }
    case 'plov': case 'rice': {
      const v = vessel(plate(1.25)); const L = new Layout({ radius: v.radius * 1.32, rng, surface: v.surface }); layouts.push(L);
      const g = R.grain || { k: 'rice' };
      const mix = kind === 'plov' ? R.veg.filter((x) => /carrot/.test(x.k)).map((x) => [x.k]) : R.veg.slice(0, 2).filter((x) => ['strip', 'pea', 'cube', 'slice'].includes(x.v.s)).map((x) => [x.k]);
      grainMound(root, L, g.k, 0, 0, 0.74, 0.4, rng, mix, kind === 'plov' ? '#e2b35e' : null);
      usedKeys.add(g.k); mix.forEach(([k]) => usedKeys.add(k));
      for (const x of R.protein.slice(0, 2)) scatter(L, x.k, countFor(x.g, 90, 3, 7), { onTop: true, layer: 2, maxD: 0.55 }, 0.85);
      if (kind === 'plov') { if (R.has('garlic')) put(L, 'garlic', { onTop: true, layer: 2, maxD: 0.3 }, 1.6); if (R.has('chickpeas')) scatter(L, 'chickpeas', 10, { onTop: true, layer: 3, maxD: 0.6 }); }
      for (const x of R.veg.filter((y) => !usedKeys.has(y.k)).slice(0, 3)) scatter(L, x.k, 4, { minD: 0.72 });
      R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 3, { minD: 0.72 }, 0.8));
      garnish(L, 0.6);
      break;
    }
    case 'pasta': {
      const v = vessel(plate(1.25)); const L = new Layout({ radius: v.radius * 1.3, rng, surface: v.surface }); layouts.push(L);
      const sc = R.sauces[0] || R.liquids.find((x) => /cream/.test(x.k));
      if (sc) { sauceBlob(root, L, sc.v.c, 0, 0, 0.62, rng); usedKeys.add(sc.k); }
      if (R.noodle || /спагетт|лингвин|феттуч|карбонар|болоньез/.test(recipe.title.toLowerCase())) noodleNest(root, L, R.noodle?.k || 'spaghetti', 0, 0, 0.55, rng, sc && /cream/.test(sc.k) ? '#f3e2b0' : null);
      else penneHeap(root, L, 0, 0, 0.55, rng, (R.pasta && visualOf(R.pasta.k).c) || '#f1cf7a');
      if (R.pasta) usedKeys.add(R.pasta.k); if (R.noodle) usedKeys.add(R.noodle.k);
      for (const x of [...R.protein.slice(0, 1), ...R.veg.slice(0, 3)]) scatter(L, x.k, countFor(x.g, 70, 2, 6), { onTop: true, layer: 3, maxD: 0.5 }, 0.8);
      R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 3, { onTop: true, layer: 4, maxD: 0.4 }, 0.8));
      garnish(L, 0.55);
      break;
    }
    case 'salad': {
      const v = vessel(bowl(1.15, 0.42)); const L = new Layout({ radius: v.innerAt(0.3) * 0.95, rng, surface: (x, z) => v.floorAt(Math.hypot(x, z) + 0.1) }); layouts.push(L);
      const leafy = R.leaves.length;
      for (const x of R.leaves.slice(0, 2)) scatter(L, x.k, 7, { layer: 0 });
      const parts = [...R.veg.slice(0, 5), ...R.protein.slice(0, 2), ...R.fruit.slice(0, 2)].filter((x) => !usedKeys.has(x.k));
      parts.forEach((x, i) => scatter(L, x.k, countFor(x.g, 35, 3, 9), { layer: 1 + (i % 2), onTop: leafy > 0 }, 0.85));
      if (R.eggs) scatter(L, R.eggs.k, 2, { layer: 3, onTop: true }, 0.5);
      R.nuts.slice(0, 1).forEach((x) => scatter(L, x.k, 6, { layer: 4, onTop: true }));
      R.dollops.filter((x) => /mayonnaise|sour_cream|yogurt/.test(x.k)).forEach((x) => usedKeys.add(x.k));
      garnish(L, L.radius);
      break;
    }
    case 'dumplings': case 'hand-pies': {
      const v = vessel(plate(1.25)); const L = new Layout({ radius: v.radius * 1.3, rng, surface: v.surface }); layouts.push(L);
      const title = recipe.title.toLowerCase();
      const n = kind === 'hand-pies' ? 4 : /манты|хинкал/.test(title) ? 5 : 10;
      const dough = kind === 'hand-pies' ? '#d9933c' : '#f4ead2';
      const mk = () => {
        const g = new THREE.Group();
        if (kind === 'hand-pies' && /самса|samosa|самос/.test(title)) {
          const sh = new THREE.Shape(); sh.moveTo(0, 0.2); sh.lineTo(-0.2, -0.13); sh.lineTo(0.2, -0.13); sh.closePath();
          const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 6 }); gg.rotateX(-Math.PI / 2); gg.translate(0, 0.05, 0);
          g.add(mesh(gg, mat(dough, { roughness: 0.55, clearcoat: 0.4, tex: searTex(dough) || undefined, color: HAS_DOM ? '#ffffff' : dough })));
          return { g, r: 0.27, h: 0.17 };
        }
        if (kind === 'hand-pies') {
          const sh = new THREE.Shape(); sh.absarc(0, 0, 0.22, 0, Math.PI, false); sh.closePath();
          const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.03, bevelSegments: 6, curveSegments: 32 }); gg.rotateX(-Math.PI / 2); gg.translate(0, 0.05, 0.08);
          g.add(mesh(gg, mat(HAS_DOM ? '#ffffff' : dough, { roughness: 0.5, clearcoat: 0.4, tex: searTex(dough) || undefined })));
          return { g, r: 0.25, h: 0.13 };
        }
        const big = /манты|хинкал/.test(title);
        const s = big ? 2.3 : 1.35;
        const gg = lathe([[0, 0], [0.09, 0.005], [0.12, 0.04], [0.11, 0.09], [0.06, 0.13], [0.02, 0.16], [0.012, big && /хинкал/.test(title) ? 0.2 : 0.165], [0, 0.17]], 40);
        const p = gg.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const y = p.getY(i); const a = Math.atan2(z, x); const k2 = 1 + (y > 0.06 ? 0.13 * Math.sin(a * (/хинкал/.test(title) ? 16 : 8)) * ((y - 0.06) / 0.1) : 0); p.setX(i, x * k2); p.setZ(i, z * k2); }
        gg.computeVertexNormals();
        const o = mesh(gg, mat(dough, { roughness: 0.32, clearcoat: 0.55, sheen: 0.5, transmission: 0.1, thickness: 0.05 }));
        o.scale.setScalar(s); g.add(o);
        return { g, r: 0.125 * s, h: 0.17 * s };
      };
      for (let i = 0; i < n; i++) {
        const d = mk(); const it = L.place(d.r, d.h, { tries: 120 });
        if (!it) continue;
        d.g.position.set(it.x, it.y0, it.z); d.g.rotation.y = rng() * 6.28; d.g.userData = { solid: true }; root.add(d.g);
      }
      if (R.dollops.length) { const sv = new Layout({ radius: 0.2, rng, surface: () => 0 }); const it = L.place(0.24, 0.2, { minD: 0.55, tries: 200 }); if (it) { const sb = bowl(0.24, 0.14); sb.obj.position.set(it.x, it.y0, it.z); root.add(sb.obj); const dl = piece(R.dollops[0].k, rng, 1.3); dl.obj.position.set(it.x, it.y0 + 0.07, it.z); root.add(dl.obj); usedKeys.add(R.dollops[0].k); } sv.items = []; }
      garnish(L, 0.7);
      break;
    }
    case 'skewers': {
      const v = vessel(board(2.6, 1.4)); const L = new Layout({ radius: v.radius, rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); layouts.push(L);
      const meat = R.protein[0]?.k || 'lamb';
      const veg = R.veg.find((x) => ['cube', 'slice', 'wedge', 'mushroom', 'berry', 'ring'].includes(x.v.s))?.k;
      for (let sI = 0; sI < 3; sI++) {
        const z = (sI - 1) * 0.36;
        L.reserve(0, z, 0.15, 0.2, { support: false, layer: 0 }); // шампур — отдельная полоса
        const sk = mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.1, 8), M.steel()); sk.rotation.z = Math.PI / 2; sk.position.set(0, 0.2, z); root.add(sk);
        const ring = mesh(new THREE.TorusGeometry(0.05, 0.01, 8, 20), M.steel()); ring.position.set(1.08, 0.2, z); ring.rotation.y = Math.PI / 2; root.add(ring);
        for (let i = 0; i < 6; i++) {
          const k = veg && i % 3 === 2 ? veg : meat; const p = piece(k, rng, 1.05); if (!p) continue;
          p.obj.position.set(-0.75 + i * 0.26, 0.2 - p.h * 0.5, z); p.obj.rotation.y = rng() * 0.5; root.add(p.obj); usedKeys.add(k);
        }
      }
      const onion = R.veg.find((x) => x.v.s === 'ring');
      if (onion) for (let i = 0; i < 6; i++) { const p = piece(onion.k, rng, 1); p.obj.position.set(-0.9 + i * 0.32, v.surface(), 0.6); root.add(p.obj); }
      break;
    }
    case 'pizza': {
      const v = vessel(board(2.5, 2.5)); v.obj.scale.set(1, 1, 1);
      const base = mesh(lathe([[0, 0], [0.95, 0], [1.0, 0.03], [1.05, 0.08], [1.02, 0.12], [0.94, 0.11], [0.9, 0.06], [0, 0.05]], 96), mat('#ffffff', { roughness: 0.65, tex: searTex('#d99a4a') || undefined, color: HAS_DOM ? '#ffffff' : '#d99a4a' }));
      base.position.y = 0.1; root.add(base);
      const L = new Layout({ radius: 0.88, rng, surface: () => 0.16 }); layouts.push(L);
      const sauce = R.sauces[0]?.v.c || '#c4321f'; sauceBlob(root, L, sauce, 0, 0, 0.84, rng, false);
      const cheeseTex = speckTex('pizzacheese', '#f6dc86', ['#e8b04a', '#d98a2a', '#fff2c0', '#c8742a'], 380, 6);
      const cheese = mesh(cg('pizzaCheese', () => { const sh = new THREE.Shape(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * 6.28; const rr = 0.78 * (1 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11)); sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.03, bevelSegments: 4, curveSegments: 64 }); gg.rotateX(-Math.PI / 2); return gg; }), mat(HAS_DOM ? '#ffffff' : '#f4d97a', { roughness: 0.28, clearcoat: 0.7, sheen: 0.3, tex: cheeseTex || undefined }));
      cheese.position.y = 0.19; root.add(cheese);
      const T = new Layout({ radius: 0.78, rng, surface: () => 0.215 }); layouts.push(T);
      if (R.list.some((x) => x.k === 'mozzarella')) for (let i = 0; i < 7; i++) { const it = T.place(0.13, 0.03, { tries: 80 }); if (!it) continue; const o = mesh(cg('mozz', () => displace(new THREE.CylinderGeometry(0.12, 0.13, 0.025, 28).translate(0, 0.0125, 0), 0.008, 12)), mat('#fbf6e8', { roughness: 0.35, clearcoat: 0.5, sheen: 0.4 })); o.position.set(it.x, it.y0, it.z); root.add(o); }
      for (const x of [...R.protein.slice(0, 2), ...R.veg.slice(0, 3)]) scatter(T, x.k, countFor(x.g, 25, 4, 10), { layer: 2 }, 0.65);
      R.leaves.slice(0, 1).forEach((x) => scatter(T, x.k, 7, { layer: 3 }, 0.8));
      garnish(T, 0.75);
      break;
    }
    case 'burger': case 'sandwich': {
      const v = vessel(board(kind === 'burger' ? 2.0 : 2.7, 1.4)); const L = new Layout({ radius: v.radius, rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); layouts.push(L);
      const stackAt = (cx, cz) => {
        let y = v.surface();
        const layer = (geo, m, h) => { const o = mesh(geo, m); o.position.set(cx, y, cz); root.add(o); y += h; return o; };
        const bun = mat(HAS_DOM ? '#ffffff' : '#d58a3a', { roughness: 0.45, clearcoat: 0.5, tex: searTex('#d58a3a') || undefined });
        if (kind === 'burger') layer(lathe([[0, 0], [0.42, 0], [0.44, 0.04], [0.43, 0.1], [0, 0.11]], 48), bun, 0.1);
        else layer((() => { const gg = new THREE.BoxGeometry(0.8, 0.09, 0.7, 4, 1, 4); gg.translate(0, 0.045, 0); return displace(gg, 0.008, 6); })(), mat(HAS_DOM ? '#ffffff' : '#e3b56c', { roughness: 0.8, tex: crumbTex('#f0d29a') || undefined }), 0.09);
        if (R.leaves[0]) { layer((() => { const gg = new THREE.CircleGeometry(0.5, 40); gg.rotateX(-Math.PI / 2); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const d = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, Math.sin(a * 9) * 0.03 * d); } gg.computeVertexNormals(); return gg; })(), mat(R.leaves[0].v.c, { side: THREE.DoubleSide, clearcoat: 0.5 }), 0.03); usedKeys.add(R.leaves[0].k); }
        const prot = R.protein[0];
        if (prot) { layer(displace(new THREE.CylinderGeometry(0.44, 0.44, 0.13, 40, 3).translate(0, 0.065, 0), 0.012, 9), mat(HAS_DOM ? '#ffffff' : prot.v.c, { roughness: 0.6, tex: searTex(kind === 'burger' ? '#5a2a18' : prot.v.c) || undefined }), 0.13); usedKeys.add(prot.k); }
        if (R.has('cheese') || R.has('suluguni') || R.has('mozzarella')) { const ch = layer(new THREE.BoxGeometry(0.72, 0.02, 0.72).translate(0, 0.01, 0), mat('#f6c13a', { roughness: 0.3, clearcoat: 0.5 }), 0.02); ch.rotation.y = 0.4; }
        const tom = R.veg.find((x) => x.k === 'tomato' || x.k === 'cucumber' || x.k === 'pickles');
        if (tom) { const p = piece(tom.k === 'tomato' ? 'cherry_tomato' : tom.k, rng, 1); const sl = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 40).translate(0, 0.0175, 0), mat(tom.k === 'tomato' ? '#d8321e' : visualOf(tom.k).c, { clearcoat: 0.8, roughness: 0.25 })); sl.position.set(cx, y, cz); root.add(sl); y += 0.035; usedKeys.add(tom.k); void p; }
        if (kind === 'burger') { layer(lathe([[0, 0], [0.45, 0], [0.45, 0.03], [0.4, 0.15], [0.25, 0.24], [0, 0.27]], 48), bun, 0.27); for (let i = 0; i < 40; i++) { const a = rng() * 6.28; const d = Math.sqrt(rng()) * 0.38; const s = mesh(cg('ses', () => new THREE.SphereGeometry(0.012, 6, 4).scale(1.6, 0.6, 1)), mat('#f4e6c0')); const hh = 0.27 * Math.sqrt(Math.max(0, 1 - (d / 0.45) ** 2)); s.position.set(cx + Math.cos(a) * d, y - 0.27 + hh, cz + Math.sin(a) * d); s.rotation.y = a; root.add(s); } }
        else layer((() => { const gg = new THREE.BoxGeometry(0.8, 0.09, 0.7, 4, 1, 4); gg.translate(0, 0.045, 0); return displace(gg, 0.008, 6); })(), mat(HAS_DOM ? '#ffffff' : '#e3b56c', { roughness: 0.8, tex: crumbTex('#f0d29a') || undefined }), 0.09);
        return y;
      };
      const n = kind === 'burger' ? 1 : 2;
      for (let i = 0; i < n; i++) { const cx = n === 1 ? -0.2 : (i - 0.5) * 1.24; const it = L.reserve(cx, 0, 0.55, 0.8); const top = stackAt(cx, 0); it.h = top; }
      const side = R.veg.find((x) => x.k === 'potato');
      if (side) scatter(L, 'potato', 6, { minD: 0.6 });
      break;
    }
    case 'wrap': case 'sushi': {
      const v = vessel(board(2.2, 1.3)); const L = new Layout({ radius: v.radius, rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); layouts.push(L);
      const fill = [...R.protein.slice(0, 1), ...R.veg.slice(0, 2), ...R.fruit.slice(0, 1)].map((x) => x.v.c);
      const n = kind === 'sushi' ? 6 : 2;
      for (let i = 0; i < n; i++) {
        const rad = kind === 'sushi' ? 0.13 : 0.22; const len = kind === 'sushi' ? 0.13 : 0.5;
        const it = L.place(kind === 'sushi' ? rad * 1.05 : len * 0.6, rad * 2, { tries: 150 }); if (!it) continue;
        const g = new THREE.Group();
        const wrapC = kind === 'sushi' ? '#1d2a1d' : R.list.find((x) => x.v.s === 'flatbread')?.v.c || '#efd6a4';
        const body = mesh(new THREE.CylinderGeometry(rad, rad, len, 40, 1, true), mat(wrapC, { roughness: kind === 'sushi' ? 0.7 : 0.6, side: THREE.DoubleSide, tex: kind === 'sushi' ? undefined : searTex(wrapC) || undefined, color: kind === 'sushi' || !HAS_DOM ? wrapC : '#ffffff' }));
        g.add(body);
        // торец: начинка видна
        const face = new THREE.Group();
        const riceRing = mesh(new THREE.CircleGeometry(rad * 0.94, 40), mat(kind === 'sushi' ? '#fafaf4' : fill[1] || '#8cc25a', { roughness: 0.8 }));
        face.add(riceRing);
        fill.forEach((c, j) => { const f = mesh(new THREE.CircleGeometry(rad * (0.45 - j * 0.1), 24), mat(c, { roughness: 0.4, clearcoat: 0.4 })); f.position.set((j - 1) * rad * 0.18, (j % 2) * rad * 0.12, 0.002 * (j + 1)); face.add(f); });
        face.position.y = len / 2 + 0.001; face.rotation.x = -Math.PI / 2; g.add(face);
        if (kind === 'sushi') { g.position.set(it.x, it.y0 + len / 2, it.z); }
        else { g.rotation.z = Math.PI / 2; g.rotation.y = rng() * 6.28; g.position.set(it.x, it.y0 + rad, it.z); }
        root.add(g);
      }
      R.protein.slice(0, 1).concat(R.veg.slice(0, 2)).forEach((x) => usedKeys.add(x.k));
      if (kind === 'sushi') { put(L, 'wasabi', {}, 0.8); put(L, 'ginger', {}, 1.6); }
      break;
    }
    case 'pancakes': {
      const v = vessel(plate(1.2)); const L = new Layout({ radius: v.radius * 1.3, rng, surface: v.surface }); layouts.push(L);
      const syrn = /сырник|драник|оладь|латке|деруны/.test(recipe.title.toLowerCase());
      const col = /драник|латке|деруны/.test(recipe.title.toLowerCase()) ? '#c98a3a' : '#e0a24f';
      if (syrn) {
        for (let i = 0; i < 5; i++) { const it = L.place(0.2, 0.1, { tries: 120 }); if (!it) continue; const o = mesh(cg(`syr${col}`, () => displace(new THREE.CylinderGeometry(0.18, 0.18, 0.09, 32, 2).translate(0, 0.045, 0), 0.01, 10)), mat(HAS_DOM ? '#ffffff' : col, { roughness: 0.55, tex: searTex(col) || undefined, clearcoat: 0.3 })); o.position.set(it.x, it.y0, it.z); root.add(o); it.support = true; it.top = 0.09; }
      } else {
        const it = L.reserve(0, 0, 0.62, 0.4); let y = v.surface();
        for (let i = 0; i < 7; i++) { const o = mesh(cg(`pan${i}`, () => displace(new THREE.CylinderGeometry(0.58, 0.6, 0.035, 64, 1).translate(0, 0.0175, 0), 0.012, 3, i)), mat(HAS_DOM ? '#ffffff' : col, { roughness: 0.6, tex: speckTex(`pck${col}`, col, ['#a8642a', '#f3d08a'], 700, 3) || undefined })); o.position.set((rng() - 0.5) * 0.03, y, (rng() - 0.5) * 0.03); o.rotation.y = rng() * 6.28; root.add(o); y += 0.036; }
        it.top = y - v.surface(); it.h = it.top;
        it.support = true;
      }
      for (const x of R.fruit.slice(0, 2)) scatter(L, x.k, 5, { onTop: true, layer: 2 }, 0.9);
      garnish(L, 0.55);
      break;
    }
    case 'friedeggs': case 'omelette': case 'boiledeggs': {
      const pan = kind === 'friedeggs' && /шакшук|менемен/.test(recipe.title.toLowerCase());
      const v = vessel(pan ? (() => { const g = new THREE.Group(); g.add(mesh(lathe([[0, 0], [0.95, 0], [1.02, 0.05], [1.08, 0.24], [1.04, 0.25], [0.97, 0.07], [0, 0.06]], 80), mat('#2b2b2e', { roughness: 0.4, metalness: 0.7 }))); const hnd = mesh(new THREE.CapsuleGeometry(0.06, 0.8, 4, 10), mat('#1b1b1d')); hnd.rotation.z = Math.PI / 2; hnd.position.set(1.55, 0.2, 0); g.add(hnd); return { obj: g, radius: 0.95, surface: () => 0.06 }; })() : plate(1.2));
      const L = new Layout({ radius: (v.radius || 0.75) * (pan ? 1 : 1.3), rng, surface: v.surface }); layouts.push(L);
      if (pan) { sauceBlob(root, L, '#b8301a', 0, 0, 0.9, rng); }
      const nEggs = Math.max(1, Math.min(4, Math.round((recipe.ingredients.find((x) => x.k === 'eggs')?.q) || 2)));
      if (kind === 'friedeggs') scatter(L, 'eggs', nEggs, { tries: 150, layer: 1 }, pan ? 0.8 : 1);
      else if (kind === 'omelette') {
        const it = L.reserve(0, 0, 0.6, 0.18);
        const o = mesh(cg('omelet', () => { const gg = new THREE.SphereGeometry(0.55, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2); gg.scale(1, 0.25, 0.65); return displace(gg, 0.02, 6); }), mat(HAS_DOM ? '#ffffff' : '#f3cf52', { roughness: 0.45, clearcoat: 0.3, tex: speckTex('omel', '#f4d25a', ['#e5b23a', '#fbe8a0', '#d89a2a'], 600, 4) || undefined }));
        o.position.set(0, v.surface(), 0); root.add(o); it.support = true; it.top = 0.14;
        for (const x of R.veg.slice(0, 2)) scatter(L, x.k, 3, { onTop: true, layer: 3, maxD: 0.35 }, 0.7);
      } else {
        for (let i = 0; i < nEggs * 2; i++) {
          const it = L.place(0.13, 0.1, { tries: 150 }); if (!it) continue;
          const g = new THREE.Group();
          const w = mesh(cg('heW', () => { const gg = new THREE.SphereGeometry(0.1, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); gg.scale(1.3, 0.9, 1); gg.rotateX(Math.PI); return gg; }), mat('#ffffff', { roughness: 0.25, clearcoat: 0.5 }));
          w.position.y = 0.0; const cap = mesh(cg('heC', () => new THREE.CircleGeometry(0.098, 32).scale(1.3, 1, 1).rotateX(-Math.PI / 2)), mat('#ffffff', { roughness: 0.3 }));
          cap.position.y = 0.001; const yk = mesh(cg('heY', () => new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.1, 0.4, 1)), mat(/всмят|мешоч/.test(recipe.title.toLowerCase()) ? '#ffa11a' : '#f6c43a', { roughness: /всмят|мешоч/.test(recipe.title.toLowerCase()) ? 0.1 : 0.7, clearcoat: /всмят|мешоч/.test(recipe.title.toLowerCase()) ? 1 : 0 }));
          yk.position.y = 0.002;
          g.add(w, cap, yk); w.position.y = 0.09; cap.position.y = 0.09; yk.position.y = 0.092; g.position.set(it.x, it.y0, it.z); g.rotation.y = rng() * 6.28; root.add(g);
        }
      }
      usedKeys.add('eggs');
      const side = R.veg.filter((x) => !usedKeys.has(x.k)).slice(0, 2);
      side.forEach((x) => scatter(L, x.k, 3, { layer: 1 }, 0.8));
      R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 2, { layer: 1 }));
      if (R.list.some((x) => x.v.s === 'bread')) { const it = L.place(0.3, 0.06, { minD: 0.4, layer: 1, tries: 100 }); if (it) { const p = breadSlice('#e3b56c', '#9a5a2a'); p.position.set(it.x, it.y0, it.z); p.rotation.y = rng() * 6.28; root.add(p); } }
      garnish(L, 0.6);
      break;
    }
    case 'porridge': case 'porridge-or-plate': case 'cups': case 'scoops': {
      const porridgeBase = R.list.find((x) => ['porridge', 'grain'].includes(x.v.s));
      if (kind === 'porridge-or-plate' && !porridgeBase) { buildMain(); break; }
      const cup = kind === 'cups';
      const v = vessel(cup ? glass('rocks') : bowl(0.95, 0.5));
      const lvl = cup ? 0.5 : v.depth * 0.72;
      const col = kind === 'scoops' ? null : cup ? (/сумаля|сумалак/i.test(recipe.title) ? new THREE.Color('#6b3f1f') : blendColor([...R.fruit, ...R.dollops, ...R.liquids.filter((x) => x.k !== 'water'), ...R.list.filter((x) => ['grain', 'porridge'].includes(x.v.s)), ...R.list.filter((x) => x.v.s === 'chocolate' || x.k === 'cocoa').map((x) => ({ ...x, g: x.g * 4, v: { c: '#5a3420' } })), ...R.drizzles.map((x) => ({ ...x, g: x.g * 2 }))], '#f3e3c3')) : new THREE.Color(porridgeBase ? visualOf(porridgeBase.k).c : '#efe0bd').lerp(new THREE.Color('#fbf3e2'), R.liquids.some((x) => x.k === 'milk') ? 0.35 : 0);
      if (porridgeBase) usedKeys.add(porridgeBase.k);
      const rad = cup ? v.inner(lvl) : v.innerAt(lvl);
      if (col) {
        const surf = mesh(displace(new THREE.CircleGeometry(rad, 64, 0, 6.29).rotateX(-Math.PI / 2), cup ? 0.0 : 0.012, 5), mat(`#${col.getHexString()}`, { roughness: cup ? 0.15 : 0.45, clearcoat: cup ? 1 : 0.4, sheen: 0.3 }));
        surf.position.y = lvl; root.add(surf);
        if (cup) { const b = mesh(new THREE.CylinderGeometry(rad * 0.99, rad * 0.99, lvl - v.base, 64, 1, true), mat(`#${col.getHexString()}`, { roughness: 0.3 })); b.position.y = (lvl + v.base) / 2; root.add(b); }
      }
      const L = kind === 'scoops' ? new Layout({ radius: v.innerAt(0.25) * 0.9, rng, surface: (x, z) => v.floorAt(Math.hypot(x, z) + 0.12) }) : new Layout({ radius: rad * 0.9, rng, surface: () => lvl });
      layouts.push(L); if (kind !== 'scoops') L.liquid = true;
      if (kind === 'scoops') { const ic = R.list.find((x) => x.k === 'ice_cream') ? 'ice_cream' : 'ice_cream'; scatter(L, ic, 3, { tries: 150 }, 1.15); usedKeys.add('ice_cream'); }
      for (const x of R.fruit.slice(0, 3)) scatter(L, x.k, countFor(x.g, 30, 2, 5), { onTop: kind === 'scoops', layer: 2 }, cup ? 0.45 : 0.7);
      R.nuts.slice(0, 2).forEach((x) => scatter(L, x.k, 6, { layer: 3, onTop: true }));
      R.list.filter((x) => x.v.s === 'chocolate').slice(0, 1).forEach((x) => scatter(L, x.k, 6, { layer: 4, onTop: true }, 0.7));
      if (R.leaves.find((x) => x.k === 'mint')) put(L, 'mint', { layer: 6, onTop: true }, 1.2);
      garnish(L, rad * 0.8);
      break;
    }
    case 'cake': case 'pie': case 'bread': case 'cookies': {
      buildBaked(kind);
      break;
    }
    case 'sauce': {
      const v = vessel(bowl(0.6, 0.32)); const lvl = v.depth * 0.75; const rad = v.innerAt(lvl);
      const col = blendColor([...R.sauces, ...R.dollops, ...R.drizzles, ...R.liquids, ...R.veg.slice(0, 2), ...R.leaves.slice(0, 1).map((x) => ({ ...x, g: x.g * 3 }))], '#c4321f');
      liquidSurface(root, rad, lvl, `#${col.getHexString()}`, { mat: { roughness: 0.2 } });
      const L = new Layout({ radius: rad * 0.8, rng, surface: () => lvl }); layouts.push(L); L.liquid = true;
      R.sprinkles.slice(0, 2).forEach((x) => { sprinkle(root, L, x.k, 50, rng, rad * 0.7); usedKeys.add(x.k); });
      // рядом — то, из чего соус
      const B = new Layout({ radius: 1.6, rng, surface: () => 0 }); B.reserve(0, 0, 0.65, 0.4);
      [...R.veg.slice(0, 3), ...R.leaves.slice(0, 1), ...R.fruit.slice(0, 1)].forEach((x) => scatter(B, x.k, 2, { minD: 0.7 }, 1.1));
      layouts.push(B);
      break;
    }
    case 'board': {
      const v = vessel(board(2.4, 1.5)); const L = new Layout({ radius: v.radius, rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); layouts.push(L);
      if (R.list.some((x) => ['bread', 'flatbread'].includes(x.v.s))) for (let i = 0; i < 3; i++) { const it = L.place(0.3, 0.06, { tries: 120 }); if (!it) continue; const b = breadSlice('#e3b56c', '#9a5a2a'); b.position.set(it.x, it.y0, it.z); b.rotation.y = rng() * 6.28; root.add(b); it.support = true; it.top = 0.06; }
      const parts = [...R.protein.slice(0, 2), ...R.veg.slice(0, 4), ...R.fruit.slice(0, 2), ...R.nuts.slice(0, 1)];
      if (R.list.some((x) => ['cheese', 'feta', 'suluguni', 'mozzarella', 'adyghe_cheese'].includes(x.k))) parts.push({ k: R.list.find((x) => ['cheese', 'feta', 'suluguni', 'mozzarella', 'adyghe_cheese'].includes(x.k)).k === 'cheese' ? 'feta' : R.list.find((x) => ['feta', 'suluguni', 'mozzarella', 'adyghe_cheese'].includes(x.k))?.k || 'feta', g: 100 });
      parts.forEach((x) => scatter(L, x.k, countFor(x.g, 30, 3, 8), { onTop: true, layer: 1 }));
      R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 4, { layer: 1 }));
      R.dollops.slice(0, 1).forEach((x) => { const it = L.place(0.2, 0.15, { layer: 1, tries: 120 }); if (it) { const sb = bowl(0.2, 0.12); sb.obj.position.set(it.x, it.y0, it.z); root.add(sb.obj); const d = piece(x.k, rng, 1.1); d.obj.position.set(it.x, it.y0 + 0.07, it.z); root.add(d.obj); usedKeys.add(x.k); } });
      garnish(L, 0.9);
      break;
    }
    default: if (!kind.startsWith('drink-')) buildMain();
  }
  if (kind.startsWith('drink-')) buildDrink(kind);

  function buildMain() {
    const v = vessel(plate(1.25)); const L = new Layout({ radius: v.radius * 1.3, rng, surface: v.surface }); layouts.push(L);
    const title = recipe.title.toLowerCase();
    const isStew = kind === 'stew';
    const sauce = R.sauces[0] || (isStew ? { v: { c: R.dollops[0]?.v.c || '#a8541c' }, k: '_' } : null);
    // гарнир с одной стороны, белок — с другой, овощи — рядом
    const sideG = R.grain || R.noodle || R.pasta || R.list.find((x) => x.k === 'potato' && x.g > 150 && /пюре/.test(title));
    let protC = [0.15, 0];
    if (sideG) {
      if (GRAINS.has(sideG.k)) grainMound(root, L, sideG.k, -0.38, 0.12, 0.38, 0.2, rng);
      else if (NOODLES.has(sideG.k)) noodleNest(root, L, sideG.k, -0.38, 0.12, 0.36, rng);
      else if (sideG.k === 'pasta') penneHeap(root, L, -0.38, 0.12, 0.36, rng, '#f1cf7a');
      else { const o = mesh(cg('mash', () => displace(new THREE.SphereGeometry(0.38, 40, 16, 0, 6.29, 0, Math.PI / 2).scale(1, 0.5, 1), 0.02, 7)), mat('#f2dc9c', { roughness: 0.5, sheen: 0.4 })); o.position.set(-0.38, v.surface(), 0.12); root.add(o); L.reserve(-0.38, 0.12, 0.38, 0.2); }
      usedKeys.add(sideG.k); protC = [0.32, -0.12];
    }
    if (sauce && sauce.k !== '_') usedKeys.add(sauce.k);
    if (sauce) sauceBlob(root, L, sauce.v.c, protC[0], protC[1], isStew ? 0.62 : 0.4, rng);
    const prots = R.protein.slice(0, 2);
    if (!prots.length && R.eggs && !usedKeys.has('eggs')) { scatter(L, 'eggs', 2, { around: [protC[0], protC[1], 0.35], layer: 1, tries: 150 }, 0.9); }
    if (kind === 'patties') {
      const pc = R.protein[0]?.v.c || '#8a4a2a';
      for (let i = 0; i < 3; i++) { const it = L.place(0.2, 0.1, { around: [protC[0], protC[1], 0.3], tries: 150, layer: 1 }); if (!it) continue; const o = mesh(cg(`patty${pc}`, () => displace(new THREE.SphereGeometry(0.17, 32, 16).scale(1.15, 0.5, 0.95), 0.012, 9)), mat(HAS_DOM ? '#ffffff' : pc, { roughness: 0.55, clearcoat: 0.3, tex: searTex(/falafel|фалафел/.test(title) ? '#7a5a2a' : '#6a3420') || undefined })); o.position.set(it.x, it.y0 + 0.08, it.z); o.rotation.y = rng() * 6.28; root.add(o); }
      prots.forEach((x) => usedKeys.add(x.k));
    } else if (prots.length) {
      const big = prots[0].v.s === 'slab' || prots[0].v.s === 'fillet' || kind === 'steak' || kind === 'fish';
      if (big) put(L, prots[0].k, { around: [protC[0], protC[1], 0.15], tries: 150, layer: 1 }, 1.15);
      else scatter(L, prots[0].k, countFor(prots[0].g, 60, 4, 9), { around: [protC[0], protC[1], 0.4], tries: 100, layer: 1 }, 0.95);
      if (prots[1]) scatter(L, prots[1].k, 3, { layer: 1 }, 0.9);
    }
    const veg = R.veg.filter((x) => !usedKeys.has(x.k)).slice(0, isStew ? 4 : 3);
    veg.forEach((x) => scatter(L, x.k, countFor(x.g, 50, 2, 6), { layer: 1, around: isStew ? [protC[0], protC[1], 0.5] : null }, 0.9));
    R.leaves.slice(0, 1).forEach((x) => scatter(L, x.k, 3, { layer: 1 }, 0.9));
    if (kind === 'fish' && !R.fruit.some((x) => x.k === 'lemon')) put(L, 'lemon', { layer: 1 }, 0.8); else R.fruit.slice(0, 1).forEach((x) => put(L, x.k, { layer: 1 }));
    garnish(L, 0.65);
  }

  function breadSlice(crumb, crust) {
    const sh = new THREE.Shape(); sh.moveTo(-0.22, -0.2); sh.lineTo(0.22, -0.2); sh.lineTo(0.22, 0.1); sh.absarc(0.12, 0.12, 0.1, -0.2, Math.PI * 0.6, false); sh.absarc(-0.12, 0.12, 0.1, Math.PI * 0.4, Math.PI * 1.2, false); sh.lineTo(-0.22, -0.2);
    const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.01, bevelSegments: 2, curveSegments: 20 }); gg.rotateX(-Math.PI / 2);
    const o = mesh(gg, [mat(HAS_DOM ? '#ffffff' : crumb, { roughness: 0.85, tex: crumbTex('#f2dcaa') || undefined }), mat(crust, { roughness: 0.6 })]);
    o.position.y = 0.008; const g = new THREE.Group(); g.add(o); return g;
  }

  function buildBaked(kd) {
    const title = recipe.title.toLowerCase();
    const v = vessel(kd === 'bread' ? board(2.4, 1.6) : plate(1.15));
    const L = new Layout({ radius: v.radius * (kd === 'bread' ? 1 : 1.3), rng, surface: v.surface, shape: v.shape || 'circle', halfX: v.halfX, halfZ: v.halfZ }); layouts.push(L);
    const fruitTop = R.fruit.slice(0, 2);
    const choc = R.list.find((x) => x.k === 'cocoa' || x.v.s === 'chocolate');
    if (kd === 'bread') {
      const flat = /лепёш|лепеш|нон\b|обинон|патыр|катлам|чапати|наан|пита|лаваш|гирдача|тандыр/.test(title) || R.list.some((x) => x.k === 'lepeshka');
      if (flat) {
        const it = L.reserve(0, 0, 0.72, 0.2);
        const o = mesh(lathe([[0, 0], [0.62, 0], [0.7, 0.04], [0.72, 0.12], [0.66, 0.18], [0.5, 0.17], [0.42, 0.08], [0, 0.07]], 96), mat(HAS_DOM ? '#ffffff' : '#d99a4e', { roughness: 0.55, clearcoat: 0.35, tex: searTex('#d58f45') || undefined }));
        o.position.y = v.surface(); root.add(o);
        // узор-штамп чекича в центре
        const dot = cg('stampdot', () => new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8));
        for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 6 + ring * 8; i++) { const a = (i / (6 + ring * 8)) * 6.28; const d = 0.06 + ring * 0.08; const m2 = mesh(dot, mat('#8a5220')); m2.position.set(Math.cos(a) * d, v.surface() + 0.072, Math.sin(a) * d); root.add(m2); }
        const ses = cg('sesl', () => new THREE.SphereGeometry(0.01, 6, 4).scale(1.6, 0.6, 1));
        for (let i = 0; i < 160; i++) { const a = rng() * 6.28; const d = 0.48 + rng() * 0.2; const s = mesh(ses, mat(R.has('sesame') || true ? '#f4e6c0' : '#222')); s.position.set(Math.cos(a) * d, v.surface() + 0.15 + Math.sin(((d - 0.42) / 0.3) * Math.PI) * 0.03, Math.sin(a) * d); s.rotation.y = a; root.add(s); }
        it.top = 0.18; it.support = true;
      } else {
        const it = L.reserve(-0.2, 0, 0.6, 0.45);
        const o = mesh(cg('loaf', () => { const gg = new THREE.CapsuleGeometry(0.32, 0.55, 12, 32); gg.rotateZ(Math.PI / 2); gg.scale(1, 0.72, 1); return displace(gg, 0.02, 5); }), mat(HAS_DOM ? '#ffffff' : '#b8722e', { roughness: 0.55, clearcoat: 0.25, tex: searTex('#b8722e') || undefined }));
        o.position.set(-0.2, v.surface() + 0.23, 0); root.add(o);
        for (let i = 0; i < 4; i++) { const cut = mesh(new THREE.BoxGeometry(0.03, 0.02, 0.36), mat('#f0d29a', { roughness: 0.9 })); cut.position.set(-0.55 + i * 0.22, v.surface() + 0.455, 0); cut.rotation.y = 0.5; root.add(cut); }
        for (let i = 0; i < 2; i++) { const s2 = L.place(0.3, 0.06, { minD: 0.55, tries: 150 }); if (s2) { const b = breadSlice('#f0d29a', '#9a5a2a'); b.position.set(s2.x, s2.y0, s2.z); b.rotation.y = rng() * 6.28; root.add(b); } }
        void it;
      }
    } else if (kd === 'cookies') {
      const col = choc ? '#6a4128' : /халв|нишалд|парвард|безе|меренг/.test(title) ? '#f4ecd8' : '#d9a05a';
      for (let i = 0; i < 7; i++) { const it = L.place(0.16, 0.05, { tries: 150 }); if (!it) continue; const o = mesh(cg(`cook${col}`, () => displace(new THREE.CylinderGeometry(0.14, 0.15, 0.045, 36, 2).translate(0, 0.0225, 0), 0.01, 12)), mat(HAS_DOM ? '#ffffff' : col, { roughness: 0.7, tex: crumbTex(col) || undefined })); o.position.set(it.x, it.y0, it.z); root.add(o); if (R.nuts[0] && rng() > 0.4) { const n2 = piece(R.nuts[0].k, rng, 0.7); n2.obj.position.set(it.x, it.y0 + 0.045, it.z); root.add(n2.obj); } }
      R.nuts.slice(0, 1).forEach((x) => usedKeys.add(x.k));
    } else {
      // торт или пирог: круг с вырезанным куском + отдельный кусок на тарелке
      const isCake = kd === 'cake';
      const layers = isCake ? (/медовик|наполеон|красный/.test(title) ? 6 : 3) : 1;
      const tira = /тирамису/.test(title);
      const sponge = tira ? '#c9925a' : choc ? '#5a3420' : /медовик/.test(title) ? '#c8843a' : /красный/.test(title) ? '#a8202a' : isCake ? '#e4b86a' : '#d99a4a';
      const cream = tira ? '#f3e8cf' : choc ? '#7a4a30' : '#fbf6ea';
      const R0 = 0.62; const H = isCake ? 0.42 : 0.22; const cut = 0.9;
      const sector = (r0, h, start, len, m) => { const gg = new THREE.CylinderGeometry(r0, r0, h, 72, 1, false, start, len); gg.translate(0, h / 2, 0); return mesh(gg, m); };
      const whole = new THREE.Group(); let y = 0;
      for (let i = 0; i < layers; i++) {
        const hh = H / layers;
        const sp = sector(R0, hh * 0.72, cut, Math.PI * 2 - cut, mat(HAS_DOM ? '#ffffff' : sponge, { roughness: 0.85, tex: crumbTex(sponge) || undefined })); sp.position.y = y; whole.add(sp);
        const cr = sector(R0 * 0.995, hh * 0.28, cut, Math.PI * 2 - cut, mat(cream, { roughness: 0.4, sheen: 0.4 })); cr.position.y = y + hh * 0.72; whole.add(cr);
        y += hh;
      }
      const topC = tira ? '#5a3420' : choc ? '#3a2014' : !isCake ? '#c97a32' : cream;
      const top = sector(R0 * 1.0, 0.03, cut, Math.PI * 2 - cut, mat(topC, { roughness: 0.15, clearcoat: 1 })); top.position.y = y; whole.add(top);
      // торцы разреза
      [cut, 0].forEach((a) => { const pl = mesh(new THREE.PlaneGeometry(R0, H + 0.03), mat(HAS_DOM ? '#ffffff' : sponge, { roughness: 0.85, tex: crumbTex(sponge) || undefined, side: THREE.DoubleSide })); pl.position.set(Math.sin(a) * R0 / 2, (H + 0.03) / 2, Math.cos(a) * R0 / 2); pl.rotation.y = a + Math.PI / 2; whole.add(pl); });
      if (!isCake) { const crust = mesh(new THREE.TorusGeometry(R0, 0.05, 12, 72, Math.PI * 2 - cut), mat(HAS_DOM ? '#ffffff' : '#c8843a', { roughness: 0.6, tex: searTex('#c8843a') || undefined })); crust.rotation.x = Math.PI / 2; crust.rotation.z = -Math.PI / 2 + cut; crust.position.y = H + 0.01; whole.add(crust); }
      whole.position.set(0, v.surface(), 0); root.add(whole);
      const it = L.reserve(0, 0, R0 + 0.06, H + 0.05, { top: H + 0.03 });
      // украшение сверху — без столкновений, только на круге торта
      const T = new Layout({ radius: R0 * 0.82, rng, surface: () => v.surface() + H + 0.03 }); layouts.push(T);
      T.reserve(Math.sin(cut / 2) * R0 * 0.6, Math.cos(cut / 2) * R0 * 0.6, R0 * 0.35, 1, {}); // над вырезом ничего
      fruitTop.forEach((x) => scatter(T, x.k, 6, {}, 0.8));
      R.nuts.slice(0, 1).forEach((x) => scatter(T, x.k, 6, {}, 0.8));
      if (choc) sprinkle(root, T, 'cocoa', 220, rng, R0 * 0.8, { everywhere: true });
      void it;
    }
    garnish(L, 0.5);
  }

  function buildDrink(kd) {
    const type = kd.slice(6);
    const gk = { tea: 'cup', mug: 'mug', smoothie: 'highball', coupe: 'coupe', rocks: 'rocks', tall: 'highball', jar: 'jar' }[type];
    const v = glass(gk); root.add(v.obj);
    const liq = R.liquids.filter((x) => x.k !== 'water' && x.k !== 'soda_water' && x.k !== 'tonic' || R.liquids.length === 1);
    const dried = R.nuts.filter((x) => ['raisins', 'dried_apricots', 'prunes', 'dates'].includes(x.k));
    const colors = [...liq, ...R.fruit.slice(0, 2).map((x) => ({ ...x, g: x.g * 0.6 })), ...dried.map((x) => ({ ...x, v: { c: '#b8702a' }, g: x.g * 3 })), ...R.list.filter((x) => x.k === 'cocoa' || x.k === 'matcha' || x.k === 'hibiscus' || x.k === 'tea' || x.k === 'coffee').map((x) => ({ ...x, g: 400 }))];
    if (/латте|капучин|раф|флэт|какао/.test(recipe.title.toLowerCase())) colors.push({ k: 'milk', g: 400, v: visualOf('milk') });
    const col = blendColor(colors.length ? colors : [{ g: 1, v: { c: '#e9f3f6' } }], '#e9f3f6');
    R.liquids.forEach((x) => usedKeys.add(x.k));
    const clearish = col.getHSL({}).l > 0.85 || R.liquids.some((x) => ['soda_water', 'tonic', 'water', 'vodka', 'gin'].includes(x.k)) && colors.length <= 2;
    const lvl = v.top - (gk === 'coupe' ? 0.06 : gk === 'cup' ? 0.07 : 0.14);
    const rad = v.inner(lvl);
    liquidSurface(root, rad, lvl, `#${col.getHexString()}`, { clear: clearish, body: gk === 'coupe' || gk === 'cup' || gk === 'mug' ? null : { base: v.base, bottomR: v.inner(v.base) } });
    if (gk === 'coupe') { const b = mesh(lathe([[0, v.base], [0.1, v.base + 0.003], ...Array.from({ length: 8 }, (_, i) => { const y = v.base + ((lvl - v.base) * (i + 1)) / 8; return [v.inner(y) * 0.99, y]; })], 64), mat(`#${col.getHexString()}`, { roughness: 0.1, transmission: 0.5, thickness: 0.3, transparent: true, opacity: 0.92, side: THREE.DoubleSide })); root.add(b); }
    if (gk === 'cup' || gk === 'mug') {
      if (/капучин|латте|раф|флэт|какао/.test(recipe.title.toLowerCase())) { const foam = mesh(displace(new THREE.CircleGeometry(rad * 0.98, 48).rotateX(-Math.PI / 2), 0.006, 9), mat('#f2e6d0', { roughness: 0.7, sheen: 0.6 })); foam.position.y = lvl + 0.006; root.add(foam); const heart = mesh(new THREE.CircleGeometry(rad * 0.35, 32).rotateX(-Math.PI / 2), mat('#c8956a', { roughness: 0.6 })); heart.position.y = lvl + 0.012; heart.scale.set(1, 1, 1.3); root.add(heart); }
      // пар
    }
    const G = new Layout({ radius: rad * 0.9, rng, surface: () => lvl - 0.04 }); layouts.push(G);
    if (R.has('ice')) { usedKeys.add('ice'); for (let i = 0; i < 5; i++) { const it = G.place(0.085, 0.13, { layer: i % 2, tries: 80 }); if (!it) continue; const cube = mesh(cg('icecube', () => displace(new THREE.BoxGeometry(0.13, 0.12, 0.13, 3, 3, 3), 0.006, 20)), M.ice()); cube.castShadow = false; cube.position.set(it.x, lvl - 0.05 + (i % 2) * -0.12, it.z); cube.rotation.set(rng() * 0.6, rng() * 6.28, rng() * 0.6); root.add(cube); } }
    const fizzy = R.liquids.some((x) => ['soda_water', 'tonic', 'cola', 'ginger_ale', 'prosecco'].includes(x.k)) || /лимонад|газ|мохито|шприц/.test(recipe.title.toLowerCase());
    if (fizzy && gk !== 'cup' && gk !== 'mug') { const bg = cg('bub', () => new THREE.SphereGeometry(0.008, 8, 6)); const bm = mat('#ffffff', { roughness: 0, transmission: 0.6, transparent: true, opacity: 0.7, thickness: 0.01 }); for (let i = 0; i < 70; i++) { const y = v.base + 0.04 + rng() * (lvl - v.base - 0.06); const rr = v.inner(y) * 0.95; const a = rng() * 6.28; const b = mesh(bg, bm); b.castShadow = false; b.position.set(Math.cos(a) * rr * Math.sqrt(rng()), y, Math.sin(a) * rr * Math.sqrt(rng())); b.scale.setScalar(0.5 + rng()); root.add(b); } }
    // фрукты внутри (ягоды тонут, дольки плавают)
    R.fruit.filter((x) => ['berry', 'strawberry'].includes(x.v.s)).slice(0, 2).forEach((x) => scatter(G, x.k, 3, { layer: 3 }, 0.6));
    if (dried.length) { const D = new Layout({ radius: v.inner(v.base) * 0.85, rng, surface: () => v.base }); layouts.push(D); dried.slice(0, 3).forEach((x) => scatter(D, x.k, 5, {}, 0.8)); }
    if (R.leaves.find((x) => x.k === 'mint')) { for (let i = 0; i < 4; i++) { const p = piece('mint', rng, 1.4); p.obj.position.set((rng() - 0.5) * rad, lvl + 0.01, (rng() - 0.5) * rad); p.obj.rotation.x = -0.4; root.add(p.obj); } usedKeys.add('mint'); }
    // долька на краю бокала
    const rimFruit = R.fruit.find((x) => ['lemon', 'lime', 'orange'].includes(x.k)) || R.fruit.find((x) => x.v.s === 'slice' || x.v.s === 'wedge');
    if (rimFruit && gk !== 'cup' && gk !== 'mug') { const p = piece(rimFruit.k, rng, 1.25); p.obj.rotation.set(Math.PI / 2, 0, 0); p.obj.rotation.order = 'YXZ'; p.obj.position.set(v.inner(v.top) + 0.01, v.top - 0.08, 0); root.add(p.obj); usedKeys.add(rimFruit.k); }
    if (['highball', 'jar'].includes(gk) && (type === 'tall' || type === 'smoothie')) { const straw = mesh(new THREE.CylinderGeometry(0.025, 0.025, v.top + 0.35, 16, 1, true), mat(type === 'smoothie' ? '#2a8a5a' : '#e9e4d8', { roughness: 0.4, side: THREE.DoubleSide })); straw.position.set(-rad * 0.45, (v.top + 0.35) / 2 + 0.05, 0.05); straw.rotation.z = -0.2; root.add(straw); }
    if (type === 'smoothie') { const foam = mesh(displace(new THREE.SphereGeometry(rad * 0.98, 36, 12, 0, 6.29, 0, Math.PI / 2).scale(1, 0.25, 1), 0.01, 10), mat(`#${col.clone().lerp(new THREE.Color('#ffffff'), 0.25).getHexString()}`, { roughness: 0.5, sheen: 0.5 })); foam.position.y = lvl; root.add(foam); }
    // подставка или ингредиенты рядом
    const B = new Layout({ radius: 1.3, rng, surface: () => 0 }); B.reserve(0, 0, gk === 'cup' ? 0.66 : 0.5, 2); layouts.push(B);
    R.fruit.filter((x) => !usedKeys.has(x.k)).slice(0, 2).forEach((x) => scatter(B, x.k, 2, { minD: 0.6 }, 1.1));
  }

  // финальная нормализация: блюдо стоит на y=0, по центру
  // страховка: если на посуде ничего не оказалось — выкладываем главные продукты рецепта
  const foodCount = root.children.filter((c) => !c.userData?.vessel && (c.isMesh || c.isGroup || c.isInstancedMesh)).length;
  if (foodCount === 0 && !kind.startsWith('drink')) {
    const L = layouts[0] || new Layout({ radius: 0.7, rng, surface: () => 0.06 });
    if (!layouts.length) layouts.push(L);
    const main = [...(R.eggs ? [R.eggs] : []), ...R.protein, ...R.veg, ...R.fruit, ...R.nuts, ...R.list].filter((x, i, a) => a.findIndex((y) => y.k === x.k) === i).slice(0, 3);
    main.forEach((x) => scatter(L, x.k === 'eggs' ? 'eggs' : x.k, x.k === 'eggs' ? 3 : 5, {}, 1));
  }
  const vesselInfo = root.children.find((c) => c.userData?.vessel)?.userData?.info || null;
  root.userData = { kind, dessertType, layouts, used: [...usedKeys], style: CUR?.name || 'white', vessel: vesselInfo };
  return { group: root, kind, dessertType, layouts, used: [...usedKeys], style: CUR?.name || 'white', vessel: vesselInfo };
}

/* ---------- Сцена-студия для просмотра и превью ---------- */
/** Карта окружения для отражений: мягкий бокс со студийными «софтбоксами». */
export function makeEnv(renderer) {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: '#8c877e', side: THREE.BackSide }));
  env.add(room);
  const panel = (w, h, pos, intensity) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.97, 0.92).multiplyScalar(intensity) })); m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m); };
  panel(8, 4, [0, 5.9, 0], 3); panel(5, 5, [-9.9, 2, 3], 2); panel(4, 6, [9.9, 2, -2], 2.2); panel(6, 2, [0, 1, 9.9], 1);
  // окно с переплётом — даёт живые блики на глазури, соусах и стекле
  for (let i = 0; i < 3; i++) panel(1.6, 3.2, [9.85, 2.6, -3.6 + i * 1.8], 4.5);
  const floorM = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: '#5a4636' })); floorM.rotation.x = -Math.PI / 2; floorM.position.y = -5.9; env.add(floorM);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  return tex;
}

export function studio(renderer, { background = '#191715', floor = null } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  scene.environment = makeEnv(renderer);
  scene.environmentIntensity = 0.55;
  // ключевой свет — большое «окно» сбоку: мягкие тени, как на фуд-фото
  const key = new THREE.DirectionalLight('#fff1de', 3.4);
  key.position.set(3.2, 5.2, 2.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 16 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.012; key.shadow.radius = 7; key.shadow.blurSamples = 16;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#dfe8ff', 0.25); fill.position.set(-4, 3, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight('#ffe6c8', 1.6); rim.position.set(-2.5, 3, -4.5); scene.add(rim);
  scene.add(new THREE.HemisphereLight('#fffaf0', '#6a5a44', 0.15));
  const tableTex = canvasTex('table', 1024, 1024, (g, w, h) => { g.fillStyle = '#4a3324'; g.fillRect(0, 0, w, h); const r = rngFrom('table'); for (let i = 0; i < 260; i++) { const y = r() * h; g.strokeStyle = `rgba(${r() > 0.5 ? '20,10,5' : '120,85,55'},${0.06 + r() * 0.16})`; g.lineWidth = 0.8 + r() * 3; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 24) g.lineTo(x, y + Math.sin(x / 90 + i) * 4); g.stroke(); } for (let i = 1; i < 4; i++) { g.fillStyle = 'rgba(10,5,2,.55)'; g.fillRect(0, (h / 4) * i - 2, w, 4); } }, [3, 3]);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 96), new THREE.MeshStandardMaterial({ color: floor || (tableTex ? '#ffffff' : '#4a3324'), map: tableTex || null, roughness: 0.55 }));
  scene.fog = new THREE.Fog(background, 7, 16);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  return { scene, key, ground };
}

/** Кадрирует камеру на объект. */
export function frame(camera, obj, { pitch = 0.62, yaw = 0.5, pad = 1.18, focusFood = false } = {}) {
  let box = new THREE.Box3().setFromObject(obj);
  if (focusFood) {
    const food = new THREE.Box3();
    obj.children.forEach((c) => { if (!c.userData?.vessel) food.expandByObject(c); });
    if (!food.isEmpty()) {
      const all = box; const fs = food.getSize(new THREE.Vector3()); const as = all.getSize(new THREE.Vector3());
      // крупный план еды, но посуда немного видна по краям
      const want = Math.max(Math.max(fs.x, fs.z) * 1.25, Math.max(as.x, as.z) * 0.62);
      const c = food.getCenter(new THREE.Vector3()); c.y = all.min.y;
      box = new THREE.Box3(new THREE.Vector3(c.x - want / 2, all.min.y, c.z - want / 2), new THREE.Vector3(c.x + want / 2, Math.max(food.max.y, all.min.y + 0.2), c.z + want / 2));
    }
  }
  const size = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.z, size.y * 1.2) * 0.5 * pad;
  const dist = r / Math.sin((camera.fov * Math.PI) / 360) * (camera.aspect < 1 ? 1.25 : 1);
  camera.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * dist, c.y + Math.sin(pitch) * dist, c.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(c);
  return { center: c, dist, radius: r };
}

export function disposeTree(obj) {
  obj.traverse((o) => { if (o.isMesh && !o.geometry.userData.cached) { /* общие геометрии кешируются — не трогаем */ } });
}

/* ---------- Продукт отдельно (для карточек продуктов) ---------- */
// Жидкости — в стеклянной банке, сыпучее и специи — горкой в пиале, крупы — зёрнами, остальное — кусочками на доске.
export function buildProduct(k) {
  const rng = rngFrom(`prod-${k}`);
  const v = visualOf(k); const root = new THREE.Group(); const layouts = [];
  const vessel = (o) => { o.obj.userData.vessel = true; root.add(o.obj); return o; };
  if (['liquid', 'sauce', 'drizzle'].includes(v.s)) {
    const g = vessel(glass(v.s === 'liquid' ? 'jar' : 'rocks'));
    const lvl = g.top - 0.18; const rad = g.inner(lvl);
    const clear = new THREE.Color(v.c).getHSL({}).l > 0.88;
    liquidSurface(root, rad, lvl, v.c, { clear, body: { base: g.base, bottomR: g.inner(g.base) } });
  } else if (GRAINS.has(k)) {
    const b = vessel(bowl(0.75, 0.32));
    const L = new Layout({ radius: 0.5, rng, surface: () => 0.18 }); layouts.push(L);
    grainMound(root, L, k, 0, 0, 0.55, 0.2, rng);
    void b;
  } else if (['dust', 'seeds', 'grated', 'crumb', 'flakes', 'none', 'sprout', 'herb'].includes(v.s)) {
    const b = vessel(bowl(0.7, 0.3));
    const heap = mesh(displace(new THREE.SphereGeometry(0.5, 40, 16, 0, 6.29, 0, Math.PI / 2).scale(1, 0.45, 1), 0.02, 18), mat(v.c, { roughness: 0.9, nmap: NMAP.grain() || undefined, nscale: 1.2 }));
    heap.position.y = 0.12; root.add(heap);
    const L = new Layout({ radius: 0.45, rng, surface: () => 0.12 }); L.reserve(0, 0, 0.5, 0.25, { support: true, top: 0.23 }); layouts.push(L);
    if (['herb', 'sprout', 'grated', 'seeds', 'flakes'].includes(v.s)) sprinkle(root, L, k, 160, rng, 0.45);
    void b;
  } else {
    const B = vessel(board(1.25, 0.95));
    const L = new Layout({ radius: B.radius, rng, surface: B.surface, shape: 'rect', halfX: B.halfX, halfZ: B.halfZ }); layouts.push(L);
    const big = ['slab', 'fillet', 'egg', 'qegg', 'ribs', 'wing', 'sausage', 'bread', 'flatbread'].includes(v.s);
    const n = big ? 2 : ['leaf', 'mushroom', 'wedge', 'floret'].includes(v.s) ? 4 : 6;
    const sc = big ? 1.5 : ['leaf', 'herb'].includes(v.s) ? 3.2 : ['pea', 'bean', 'nut', 'berry', 'olive', 'clove'].includes(v.s) ? 2.6 : 2.1;
    let placed = 0;
    for (let i = 0; i < n * 2 && placed < n; i++) { const p = piece(k, rng, sc); if (!p) break; const it = L.place(p.r, p.h, { tries: 120 }); if (!it) continue; p.obj.position.set(it.x, it.y0, it.z); root.add(p.obj); placed++; }
    if (!placed) { const p = piece(k, rng, 1.3); if (p) { p.obj.position.set(0, B.surface(), 0); root.add(p.obj); placed = 1; } }
    if (!placed) {
      // для формы нет отдельного куска (хлеб, лепёшка…) — показываем горку нужного цвета
      root.remove(B.obj);
      vessel(bowl(0.7, 0.3));
      const heap = mesh(displace(new THREE.SphereGeometry(0.5, 40, 16, 0, 6.29, 0, Math.PI / 2).scale(1, 0.5, 1), 0.03, 6), mat(v.c, { roughness: 0.6, nmap: NMAP.crust() || undefined }));
      heap.position.y = 0.12; root.add(heap);
    }
  }
  return { group: root, kind: 'product', layouts };
}
