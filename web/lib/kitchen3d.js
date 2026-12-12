// 3D-кухня для режима готовки (Three.js). Всё процедурное, без загружаемых моделей.
// Для каждого действия — своя сцена и своя анимация с физикой:
//   нарезка (ломтики отваливаются от ножа), жарка (подбрасывание в сковороде, брызги масла),
//   варка (кипение, продукты всплывают), томление (крышка подпрыгивает), смешивание (воронка венчика),
//   замес и раскатка теста, тёрка (стружка сыплется), блендер (воронка), гриль (щипцы переворачивают),
//   вливание из кувшина, специи щепоткой, шейкер, духовка (дверца, подъём теста), подача (продукты ложатся на тарелку).
// Рука повара — риг из суставов (кисть, 5 пальцев по 2–3 фаланги), пальцы обхватывают инструмент.
import * as THREE from '../vendor/three/three.min.js';
import { piece, buildDish, Layout, rngFrom, visualOf, mat, mesh, lathe, canvasTex, makeEnv, liquidSurface, NMAP, displace } from './food3d.js';
import './table3d.js'; // стиль посуды для подачи
import { World, radialProfile, dishWorld } from './physics3d.js';

const C = { skin: '#e8b48e', sleeve: '#f4f4f1', board: '#c99a62' };

/** Где что стоит на столешнице: x, z, радиус «следа». Ничего не пересекается (см. stationsLayout). */
export const STATIONS = {
  hob: { x: -3.5, z: -0.3, r: 1.45 },
  board: { x: 2.9, z: 0.25, r: 1.15, w: 3.4, d: 2.1 },
  bowl: { x: 2.9, z: -2.75, r: 1.15 },
  plate: { x: -0.35, z: 2.45, r: 1.32 },
  jars: { x: -0.4, z: -3.3, r: 0.95 },
};
export function stationsLayout() {
  const L = new Layout({ radius: 9, rng: rngFrom('st'), shape: 'rect', halfX: 6.8, halfZ: 4.1 });
  for (const [k, s] of Object.entries(STATIONS)) {
    if (k === 'board') { // доска — прямоугольник: проверяем четырьмя кругами
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) L.reserve(s.x + dx * (s.w / 2 - s.d / 4), s.z + dz * s.d / 4, Math.hypot(s.d / 4, s.d / 4) + 0.01, 1, { layer: 0 }).owner = k;
    } else L.reserve(s.x, s.z, s.r, 1, { layer: 0 }).owner = k;
  }
  return L;
}
/** Пары станций, которые пересекаются (должно быть пусто). */
export function stationCollisions() {
  const L = stationsLayout();
  return L.collisions().filter(([i, j]) => L.items[i].owner !== L.items[j].owner).map(([i, j, d]) => [L.items[i].owner, L.items[j].owner, d]);
}

/** Действие шага по тексту. */
export function detectAction(text = '') {
  const t = text.toLowerCase();
  const has = (re) => re.test(t);
  if (has(/шейкер|взболтайте|встряхните со льдом/)) return 'shake';
  if (has(/блендер|пюрируйте|погружн|измельчите до однород|взбейте в блендер/)) return 'blend';
  if (has(/запек|духовк|выпека|в разогрет\S* духов/)) return 'bake';
  if (has(/грил|мангал|на углях|шампур|решётк|решетк/)) return 'grill';
  if (has(/натр|тёрк|терк/)) return 'grate';
  if (has(/раскат|скалк/)) return 'roll';
  if (has(/замес|вымес/)) return 'knead';
  if (has(/нарез|нареж|порежь|режьте|нашинк|шинку|наруб|порубит|рубите|очист|разрежь|кубик|соломк|кольцам|ломтик/)) return 'chop';
  if (has(/взбе|взбив|смеша|перемеша|размеша|соедин/)) return 'mix';
  if (has(/влейте|налейте|залейте|вливайте|подлейте|долейте/)) return 'pour';
  if (has(/вскипят|закип|отвар|варит|варите|бланш|кипящ|сварит/)) return 'boil';
  if (has(/туш|томит|прогрей|убавьте огонь|на слабом огне|под крышкой/)) return 'simmer';
  if (has(/обжар|жарь|жарит|пожар|пассер|растоп|разогрейте сковород|на сковород|на масле/)) return 'fry';
  if (has(/посолит|поперч|приправ|специи|посыпьте солью/)) return 'season';
  if (has(/остуд|постоя|настаива|охлад|холодильник|отдох|набух|подним/)) return 'rest';
  if (has(/подавай|выложите на|украс|посыпьте|полейте/)) return 'serve';
  return 'prep';
}

/* ---------- Материалы кухни ---------- */
const marbleTex = () => canvasTex('marble', 1024, 1024, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ecebe6'); gr.addColorStop(1, '#dedcd5'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = rngFrom('marble');
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(${90 + r() * 40},${90 + r() * 40},${100 + r() * 40},${0.08 + r() * 0.22})`; g.lineWidth = 0.6 + r() * (i < 6 ? 5 : 1.6);
    let x = r() * w; let y = r() * h; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 40; k++) { x += (r() - 0.35) * 46; y += (r() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
}, [2, 1]);
const tileTex = () => canvasTex('ktile', 512, 512, (g, w, h) => {
  g.fillStyle = '#cfc9bd'; g.fillRect(0, 0, w, h);
  const r = rngFrom('tile'); const cw = w / 4; const ch = h / 8;
  for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) {
    const ox = (y % 2) * cw / 2; const tone = 236 + Math.floor(r() * 14);
    const gr = g.createLinearGradient(0, y * ch, 0, y * ch + ch); gr.addColorStop(0, `rgb(${tone},${tone - 3},${tone - 10})`); gr.addColorStop(1, `rgb(${tone - 12},${tone - 15},${tone - 22})`);
    g.fillStyle = gr; g.fillRect(x * cw + ox + 3, y * ch + 3, cw - 6, ch - 6);
  }
}, [4, 2]);
const steelBrushed = () => mat('#d8dbe0', { roughness: 0.3, metalness: 1, clearcoat: 0.2 });
const castIron = () => mat('#232427', { roughness: 0.5, metalness: 0.6, nmap: NMAP.stone() || undefined, nscale: 0.4 });
const woodM = (c = '#b8895a') => mat(c, { roughness: 0.55, nmap: NMAP.wood() || undefined, nscale: 0.8 });
const skinM = () => mat(C.skin, { roughness: 0.55, sheen: 0.6, clearcoat: 0.08 });

/* ---------- Посуда и инструменты ---------- */
function pan() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [1.0, 0], [1.08, 0.05], [1.18, 0.26], [1.15, 0.27], [1.05, 0.08], [0, 0.07]], 96), mat('#26272b', { roughness: 0.38, metalness: 0.7, clearcoat: 0.3 }));
  const bottom = mesh(lathe([[0, 0], [1.0, 0], [1.0, -0.03], [0, -0.03]], 64), steelBrushed());
  const handle = mesh(new THREE.CapsuleGeometry(0.075, 1.25, 6, 14), woodM('#3a2a1e'));
  handle.rotation.z = Math.PI / 2 + 0.12; handle.position.set(-1.95, 0.28, 0);
  const rivet = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 16), steelBrushed()); rivet.rotation.z = Math.PI / 2; rivet.position.set(-1.2, 0.2, 0);
  g.add(body, bottom, handle, rivet);
  return { obj: g, inner: 0.98, floor: 0.07, ground: radialProfile([[0, 0.07], [0.98, 0.07], [1.12, 0.26], [1.2, 0.27]], { outside: 0.27 }) };
}
function grillPan() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [1.05, 0], [1.1, 0.04], [1.12, 0.16], [1.08, 0.17], [1.04, 0.06], [0, 0.06]], 4), castIron()); body.rotation.y = Math.PI / 4; body.scale.set(1, 1, 1);
  g.add(body);
  for (let i = -6; i <= 6; i++) { const r = mesh(new THREE.BoxGeometry(1.35, 0.05, 0.045), castIron()); r.position.set(0, 0.085, i * 0.11); g.add(r); }
  const handle = mesh(new THREE.CapsuleGeometry(0.07, 1.1, 6, 14), castIron()); handle.rotation.z = Math.PI / 2; handle.position.set(-1.6, 0.14, 0); g.add(handle);
  return { obj: g, ground: (x, z) => (Math.abs(x) < 0.72 && Math.abs(z) < 0.72 ? 0.11 : 0.17) };
}
function pot() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [1.0, 0], [1.03, 0.03], [1.03, 1.15], [1.08, 1.18], [1.06, 1.2], [0.98, 1.16], [0.98, 0.06], [0, 0.06]], 96), steelBrushed());
  const handles = [-1, 1].map((s) => { const h = mesh(new THREE.TorusGeometry(0.17, 0.04, 10, 24, Math.PI), mat('#1b1b1d')); h.position.set(s * 1.12, 1.0, 0); h.rotation.set(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0); return h; });
  const lid = new THREE.Group();
  const lidG = mesh(lathe([[0, 0.16], [0.12, 0.16], [0.14, 0.11], [1.06, 0.0], [1.06, -0.03], [0, 0.07]], 96), mat('#e8eef0', { physical: true, roughness: 0.04, transmission: 0.85, thickness: 0.03, transparent: true }));
  const rim = mesh(new THREE.TorusGeometry(1.06, 0.025, 8, 96), steelBrushed()); rim.rotation.x = Math.PI / 2;
  const knob = mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 20), mat('#1b1b1d')); knob.position.y = 0.22;
  lid.add(lidG, rim, knob); lid.position.y = 1.2;
  g.add(body, ...handles, lid);
  return { obj: g, lid, inner: 0.96, floor: 0.06, level: 0.85, ground: radialProfile([[0, 0.06], [0.96, 0.06], [0.97, 1.2]], { outside: 1.2 }) };
}
function mixingBowl() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.45, 0], [0.5, 0.04], [0.85, 0.36], [1.1, 0.78], [1.13, 0.8], [1.08, 0.8], [0.82, 0.4], [0.45, 0.09], [0, 0.09]], 96), steelBrushed()));
  return { obj: g, levelR: (y) => 0.45 + (y - 0.09) * 0.88, level: 0.42, ground: radialProfile([[0, 0.09], [0.45, 0.09], [0.82, 0.4], [1.08, 0.8]], { outside: 0.8 }) };
}
function cuttingBoard(w, d) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); const r = 0.18;
  shape.moveTo(-w / 2 + r, -d / 2); shape.lineTo(w / 2 - r, -d / 2); shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r); shape.lineTo(w / 2, d / 2 - r); shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); shape.lineTo(-w / 2 + r, d / 2); shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); shape.lineTo(-w / 2, -d / 2 + r); shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const hole = new THREE.Path(); hole.absarc(w / 2 - 0.35, 0, 0.12, 0, Math.PI * 2, true); shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, 0.025, 0);
  const woodT = canvasTex('kboard', 512, 512, (gx, W, H) => { gx.fillStyle = C.board; gx.fillRect(0, 0, W, H); const rr = rngFrom('kb'); for (let i = 0; i < 120; i++) { const y = rr() * H; gx.strokeStyle = `rgba(110,70,35,${0.05 + rr() * 0.16})`; gx.lineWidth = 0.5 + rr() * 2.5; gx.beginPath(); gx.moveTo(0, y); for (let x = 0; x <= W; x += 20) gx.lineTo(x, y + Math.sin(x / 70 + i) * 3); gx.stroke(); } for (let i = 0; i < 40; i++) { gx.strokeStyle = 'rgba(80,50,25,.12)'; gx.lineWidth = 1; const x = rr() * W; const y = rr() * H; gx.beginPath(); gx.moveTo(x, y); gx.lineTo(x + 30 + rr() * 60, y + (rr() - 0.5) * 8); gx.stroke(); } });
  g.add(mesh(geo, mat(woodT ? '#ffffff' : C.board, { roughness: 0.6, tex: woodT || undefined, nmap: NMAP.wood() || undefined, nscale: 0.6 })));
  return { obj: g, top: 0.17, ground: (x, z) => (Math.abs(x) < w / 2 - 0.05 && Math.abs(z) < d / 2 - 0.05 ? 0.17 : 0) };
}
function blender() {
  const g = new THREE.Group();
  const base = mesh(lathe([[0, 0], [0.62, 0], [0.66, 0.05], [0.6, 0.55], [0.5, 0.6], [0, 0.6]], 6), mat('#2b2d31', { roughness: 0.35, metalness: 0.4, clearcoat: 0.6 })); base.rotation.y = Math.PI / 6; g.add(base);
  const knob = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24), steelBrushed()); knob.rotation.x = Math.PI / 2; knob.position.set(0, 0.3, 0.6); g.add(knob);
  const jar = mesh(lathe([[0, 0.6], [0.45, 0.6], [0.5, 0.7], [0.62, 2.1], [0.6, 2.12], [0.47, 0.72], [0, 0.72]], 8), mat('#ffffff', { physical: true, roughness: 0.04, transmission: 0.95, thickness: 0.05, transparent: true })); jar.castShadow = false; g.add(jar);
  const lid = mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.12, 32), mat('#1d1e21', { roughness: 0.5 })); lid.position.y = 2.17; g.add(lid);
  const blade = new THREE.Group(); for (let i = 0; i < 4; i++) { const b = mesh(new THREE.BoxGeometry(0.4, 0.01, 0.06), steelBrushed()); b.rotation.y = (i * Math.PI) / 2; b.rotation.z = i % 2 ? 0.25 : -0.25; blade.add(b); } blade.position.y = 0.8; g.add(blade);
  return { obj: g, blade, innerAt: (y) => 0.47 + (y - 0.72) * 0.104, floor: 0.75 };
}
function jug() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [0.4, 0], [0.42, 0.04], [0.46, 0.5], [0.38, 1.0], [0.36, 1.12], [0.34, 1.12], [0.36, 1.0], [0.43, 0.5], [0.39, 0.06], [0, 0.06]], 64), mat('#ffffff', { physical: true, roughness: 0.04, transmission: 0.92, thickness: 0.06, transparent: true }));
  body.castShadow = false; g.add(body);
  const spout = mesh(new THREE.ConeGeometry(0.1, 0.25, 16, 1, true), mat('#ffffff', { physical: true, roughness: 0.04, transmission: 0.92, transparent: true, side: THREE.DoubleSide })); spout.rotation.z = -Math.PI / 2 - 0.4; spout.position.set(0.42, 1.08, 0); g.add(spout);
  const hd = mesh(new THREE.TorusGeometry(0.28, 0.045, 10, 28, Math.PI * 1.1), mat('#ffffff', { physical: true, roughness: 0.05, transmission: 0.8, transparent: true })); hd.position.set(-0.48, 0.62, 0); hd.rotation.z = Math.PI / 2 + 0.15; g.add(hd);
  return { obj: g, spout: new THREE.Vector3(0.55, 1.1, 0) };
}
function shaker() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.3, 0], [0.32, 0.04], [0.36, 0.9], [0.3, 1.0], [0.22, 1.12], [0.2, 1.25], [0.12, 1.32], [0, 1.33]], 64), mat('#e3e6ea', { roughness: 0.12, metalness: 1 })));
  const band = mesh(new THREE.TorusGeometry(0.35, 0.015, 8, 48), mat('#b8bcc2', { roughness: 0.2, metalness: 1 })); band.rotation.x = Math.PI / 2; band.position.y = 0.9; g.add(band);
  return { obj: g };
}
function grater() {
  const g = new THREE.Group();
  const holes = canvasTex('grater', 128, 256, (gx, w, h) => { gx.fillStyle = '#d9dce0'; gx.fillRect(0, 0, w, h); gx.fillStyle = '#2a2c30'; for (let y = 10; y < h; y += 16) for (let x = 8 + (y / 16 % 2) * 8; x < w; x += 16) { gx.beginPath(); gx.ellipse(x, y, 4, 2.5, 0, 0, 7); gx.fill(); } });
  const side = mat(holes ? '#ffffff' : '#d9dce0', { roughness: 0.25, metalness: 0.9, tex: holes || undefined, side: THREE.DoubleSide });
  const geo = new THREE.CylinderGeometry(0.28, 0.42, 1.3, 4, 1, true); geo.rotateY(Math.PI / 4);
  const body = mesh(geo, side); body.position.y = 0.65; g.add(body);
  const top = mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20, Math.PI), mat('#2b2b2e')); top.position.y = 1.42; g.add(top);
  return { obj: g };
}
function rollingPin() {
  const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 32), woodM('#d2a873')); body.rotation.z = Math.PI / 2; g.add(body);
  [-1, 1].forEach((s) => { const h = mesh(new THREE.CapsuleGeometry(0.07, 0.3, 6, 12), woodM('#b8895a')); h.rotation.z = Math.PI / 2; h.position.x = s * 0.98; g.add(h); });
  return { obj: g };
}
function pepperMill() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.16, 0], [0.18, 0.1], [0.13, 0.4], [0.16, 0.6], [0.14, 0.75], [0.06, 0.8], [0.03, 0.86], [0, 0.86]], 32), woodM('#3a2618')));
  return { obj: g };
}
function timerProp() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.28, 0], [0.3, 0.05], [0.3, 0.2], [0.26, 0.24], [0, 0.24]], 40), mat('#e8473a', { roughness: 0.3, clearcoat: 0.8 })));
  const dial = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 40), mat('#f6f2ea', { roughness: 0.4 })); dial.position.y = 0.26; g.add(dial);
  const hand = mesh(new THREE.BoxGeometry(0.02, 0.02, 0.17), mat('#202020')); hand.position.set(0, 0.29, 0.07); const pivot = new THREE.Group(); pivot.add(hand); pivot.position.y = 0; g.add(pivot);
  return { obj: g, pivot };
}

/* ---------- Инструменты в руке (ручка вдоль оси X, в обхвате пальцев) ---------- */
function chefKnife() {
  const g = new THREE.Group();
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.72, 0.0); sh.quadraticCurveTo(0.8, 0.02, 0.86, 0.12); sh.lineTo(0.0, 0.14); sh.closePath();
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.006, bevelSegments: 2, curveSegments: 16 });
  bg.translate(0, 0, -0.006); bg.rotateY(Math.PI); // лезвие уходит в −X
  const blade = mesh(bg, mat('#eef1f4', { roughness: 0.22, metalness: 0.75, clearcoat: 0.6 })); blade.position.set(-0.12, -0.16, 0); g.add(blade);
  const handle = mesh(new THREE.CapsuleGeometry(0.045, 0.3, 6, 16), woodM('#2a1d16')); handle.rotation.z = Math.PI / 2; handle.position.x = 0.1; handle.position.y = -0.09; handle.scale.set(1, 1, 0.8); g.add(handle);
  for (const x of [0.02, 0.16]) { const r = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 10), steelBrushed()); r.rotation.x = Math.PI / 2; r.position.set(x, -0.09, 0); g.add(r); }
  const bolster = mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.06, 16), steelBrushed()); bolster.rotation.z = Math.PI / 2; bolster.position.set(-0.08, -0.09, 0); g.add(bolster);
  return g;
}
function spatula() {
  const g = new THREE.Group();
  const sh = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 12), woodM()); sh.rotation.z = Math.PI / 2; sh.position.set(-0.3, -0.08, 0); g.add(sh);
  const head = mesh(displace(new THREE.BoxGeometry(0.26, 0.02, 0.22, 4, 1, 4), 0.004, 10), woodM()); head.position.set(-0.85, -0.12, 0); head.rotation.z = 0.25; g.add(head);
  return g;
}
function whisk() {
  const g = new THREE.Group();
  const h = mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.4, 14), mat('#1d1e21', { roughness: 0.4 })); h.rotation.z = Math.PI / 2; h.position.set(0.02, -0.08, 0); g.add(h);
  for (let i = 0; i < 8; i++) { const loop = mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 30, Math.PI), steelBrushed()); loop.scale.set(1.9, 1, 1); loop.rotation.set((i / 8) * Math.PI, 0, Math.PI / 2); loop.position.set(-0.18, -0.08, 0); const w = new THREE.Group(); w.add(loop); w.rotation.x = (i / 8) * Math.PI; w.position.y = 0; g.add(w); }
  return g;
}
function ladle() {
  const g = new THREE.Group();
  const sh = mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.2, 10), steelBrushed()); sh.rotation.z = Math.PI / 2; sh.position.set(-0.45, -0.08, 0); g.add(sh);
  const cup = mesh(new THREE.SphereGeometry(0.16, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#d8dbe0', { roughness: 0.2, metalness: 1, side: THREE.DoubleSide })); cup.position.set(-1.05, -0.1, 0); g.add(cup);
  return g;
}
function tongs() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const arm = mesh(new THREE.BoxGeometry(0.9, 0.02, 0.05), steelBrushed()); arm.position.set(-0.35, -0.08 + s * 0.05, 0); arm.rotation.z = s * 0.06; arm.name = s > 0 ? 'upper' : 'lower'; g.add(arm); const tip = mesh(new THREE.BoxGeometry(0.12, 0.03, 0.08), steelBrushed()); tip.position.set(-0.8, -0.08 + s * 0.02, 0); g.add(tip); }
  return g;
}
const TOOL_MAKERS = { knife: chefKnife, spatula, whisk, ladle, tongs };

/* ---------- Рука: кисть с суставами ---------- */
function buildHand() {
  const skin = skinM(); const nail = mat('#f1cdbd', { roughness: 0.25, clearcoat: 0.8 });
  const root = new THREE.Group(); // запястье
  const palmGeo = (() => { const gg = new THREE.BoxGeometry(0.34, 0.11, 0.36, 8, 4, 8); const p = gg.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize().multiplyScalar(v.length()); v.lerp(n, 0.35); p.setXYZ(i, v.x, v.y, v.z); } gg.computeVertexNormals(); gg.translate(0, 0, 0.18); return gg; })();
  const palm = mesh(palmGeo, skin); root.add(palm);
  const fingers = [];
  const specs = [[-0.115, [0.12, 0.08, 0.065], 0.031], [-0.04, [0.13, 0.085, 0.07], 0.032], [0.035, [0.125, 0.08, 0.065], 0.03], [0.105, [0.1, 0.065, 0.055], 0.027]];
  for (const [x, lens, rad] of specs) {
    const joints = []; let parent = root; let z = 0.36;
    lens.forEach((L, j) => {
      const joint = new THREE.Group(); joint.position.set(j === 0 ? x : 0, j === 0 ? 0.005 : 0, j === 0 ? z : lens[j - 1]); parent.add(joint);
      const seg = mesh(new THREE.CapsuleGeometry(rad * (1 - j * 0.1), L, 4, 10), skin); seg.rotation.x = Math.PI / 2; seg.position.z = L / 2; joint.add(seg);
      if (j === lens.length - 1) { const n = mesh(new THREE.SphereGeometry(rad * 0.75, 10, 6).scale(0.9, 0.35, 1.2), nail); n.position.set(0, rad * 0.75, L * 0.6); joint.add(n); }
      joints.push(joint); parent = joint;
    });
    fingers.push(joints);
  }
  // большой палец
  const tBase = new THREE.Group(); tBase.position.set(-0.17, -0.02, 0.12); tBase.rotation.set(0.3, -0.75, 0.35); root.add(tBase);
  const thumb = []; let par = tBase;
  [0.11, 0.085].forEach((L, j) => { const jn = new THREE.Group(); jn.position.z = j === 0 ? 0 : 0.11; par.add(jn); const s = mesh(new THREE.CapsuleGeometry(0.036 - j * 0.004, L, 4, 10), skin); s.rotation.x = Math.PI / 2; s.position.z = L / 2; jn.add(s); if (j === 1) { const n = mesh(new THREE.SphereGeometry(0.026, 10, 6).scale(0.9, 0.35, 1.2), nail); n.position.set(0, 0.026, L * 0.6); jn.add(n); } thumb.push(jn); par = jn; });
  // предплечье и рукав (ориентируются к «плечу» каждый кадр)
  const arm = new THREE.Group();
  const fore = mesh(new THREE.CylinderGeometry(0.13, 0.17, 2.4, 24, 6), skin); fore.rotation.x = Math.PI / 2; fore.position.z = -1.2; arm.add(fore);
  const sleeve = mesh(new THREE.CylinderGeometry(0.24, 0.27, 2.6, 24, 1), mat(C.sleeve, { roughness: 0.9, sheen: 0.7, nmap: NMAP.linen() || undefined })); sleeve.rotation.x = Math.PI / 2; sleeve.position.z = -2.75; arm.add(sleeve);
  const cuff = mesh(new THREE.TorusGeometry(0.245, 0.04, 10, 30), mat(C.sleeve, { roughness: 0.9 })); cuff.position.z = -1.45; arm.add(cuff);
  const toolMount = new THREE.Group(); toolMount.position.set(0, -0.02, 0.27); root.add(toolMount);
  /** grip: 0 — раскрытая ладонь, 1 — кулак вокруг ручки. */
  function setGrip(gr, spread = 0) {
    fingers.forEach((js, i) => { js[0].rotation.x = gr * 1.35; js[1].rotation.x = gr * 1.45; js[2].rotation.x = gr * 1.0; js[0].rotation.y = (i - 1.5) * spread * 0.12; });
    thumb[0].rotation.x = gr * 0.5; thumb[1].rotation.x = gr * 0.7;
  }
  setGrip(1);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  arm.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, arm, toolMount, setGrip, fingers, thumb };
}

/* ---------- Кухня ---------- */
export function createKitchen(canvas, { reducedMotion = false, recipe = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#15140f');
  scene.environment = makeEnv(renderer); scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog('#15140f', 16, 30);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

  scene.add(new THREE.HemisphereLight('#fff4e4', '#3a3020', 0.25));
  const key = new THREE.DirectionalLight('#fff0dc', 2.8);
  key.position.set(4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6, near: 1, far: 25 }); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#c6d6ff', 0.7); rim.position.set(-6, 5, -5); scene.add(rim);
  [-4, 0, 4].forEach((x) => { const l = new THREE.PointLight('#ffcf8a', 3, 6, 2); l.position.set(x, 3.2, -4.2); scene.add(l); });

  // Столешница, фартук, шкафы
  const counter = mesh(new THREE.BoxGeometry(14, 0.35, 8.6), mat(marbleTex() ? '#ffffff' : '#e6e4de', { roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.2, tex: marbleTex() || undefined, nmap: NMAP.glaze() || undefined }));
  counter.position.set(0, -0.175, -0.2); scene.add(counter);
  const edge = mesh(new THREE.BoxGeometry(14, 0.05, 0.05), steelBrushed()); edge.position.set(0, -0.02, 4.1); scene.add(edge);
  const front = mesh(new THREE.BoxGeometry(14, 3, 0.2), mat('#2f3a2c', { roughness: 0.5, clearcoat: 0.3 })); front.position.set(0, -1.85, 4.05); scene.add(front);
  const wall = mesh(new THREE.PlaneGeometry(20, 8), mat(tileTex() ? '#ffffff' : '#ebe7dd', { roughness: 0.25, clearcoat: 0.5, tex: tileTex() || undefined }));
  wall.position.set(0, 3.6, -4.5); scene.add(wall);
  const cab = mesh(new THREE.BoxGeometry(14, 1.6, 1.6), mat('#2f3a2c', { roughness: 0.5, clearcoat: 0.3 })); cab.position.set(0, 6.8, -3.7); scene.add(cab);

  // Газовая варочная панель: решётки и живое пламя
  const S = STATIONS;
  const hob = mesh(new THREE.BoxGeometry(3.6, 0.06, 3.2), mat('#1a1b1e', { roughness: 0.25, metalness: 0.5, clearcoat: 0.8 })); hob.position.set(S.hob.x, 0.03, S.hob.z); scene.add(hob);
  const burner = mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.08, 40), mat('#2a2a2c', { roughness: 0.35, metalness: 0.8 })); burner.position.set(S.hob.x, 0.08, S.hob.z); scene.add(burner);
  for (let i = 0; i < 4; i++) { const bar = mesh(new THREE.BoxGeometry(2.6, 0.06, 0.08), castIron()); bar.position.set(S.hob.x, 0.12, S.hob.z); bar.rotation.y = (i * Math.PI) / 4; scene.add(bar); }
  const flameTex = canvasTex('flame', 64, 128, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(60,110,255,1)'); gr.addColorStop(0.5, 'rgba(120,170,255,.8)'); gr.addColorStop(0.85, 'rgba(255,190,120,.35)'); gr.addColorStop(1, 'rgba(255,200,140,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 0); g.quadraticCurveTo(w, h * 0.7, w / 2, h); g.quadraticCurveTo(0, h * 0.7, w / 2, 0); g.fill(); });
  const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
  const flames = new THREE.Group(); flames.position.set(S.hob.x, 0.12, S.hob.z); scene.add(flames);
  for (let i = 0; i < 28; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.2), flameMat); const a = (i / 28) * 6.28; f.position.set(Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45); f.rotation.y = -a; f.userData.ph = Math.random() * 6; flames.add(f); }
  const hobGlow = new THREE.PointLight('#6a9aff', 0, 3); hobGlow.position.set(S.hob.x, 0.4, S.hob.z); scene.add(hobGlow);

  const PAN = pan(); PAN.obj.position.set(S.hob.x, 0.12, S.hob.z); scene.add(PAN.obj);
  const POT = pot(); POT.obj.position.set(S.hob.x, 0.12, S.hob.z); scene.add(POT.obj);
  const GRILL = grillPan(); GRILL.obj.position.set(S.hob.x, 0.12, S.hob.z); scene.add(GRILL.obj);
  const BOARD = cuttingBoard(S.board.w, S.board.d); BOARD.obj.position.set(S.board.x, 0, S.board.z); scene.add(BOARD.obj);
  const BOWL = mixingBowl(); BOWL.obj.position.set(S.bowl.x, 0, S.bowl.z); scene.add(BOWL.obj);
  const BLEND = blender(); BLEND.obj.position.set(S.bowl.x, 0, S.bowl.z); scene.add(BLEND.obj);
  const JUG = jug(); scene.add(JUG.obj);
  const SHAKER = shaker(); scene.add(SHAKER.obj);
  const GRATER = grater(); GRATER.obj.position.set(S.board.x - 0.5, 0.17, S.board.z); scene.add(GRATER.obj);
  const PIN = rollingPin(); scene.add(PIN.obj);
  const MILL = pepperMill(); scene.add(MILL.obj);
  const TIMER = timerProp(); TIMER.obj.position.set(S.plate.x + 1.6, 0, S.plate.z - 0.3); scene.add(TIMER.obj);
  // баночки со специями и бутылка масла у стены
  const jars = new THREE.Group(); jars.position.set(S.jars.x, 0, S.jars.z); scene.add(jars);
  [['#c4301a', -0.55], ['#e8a51a', 0], ['#3a3a28', 0.55]].forEach(([c, x]) => { const j = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 32), mat('#ffffff', { physical: true, roughness: 0.05, transmission: 0.9, thickness: 0.1, transparent: true })); j.position.set(x, 0.3, 0.25); const f = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 32), mat(c, { roughness: 0.9 })); f.position.set(x, 0.17, 0.25); const l = mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.1, 32), steelBrushed()); l.position.set(x, 0.65, 0.25); jars.add(j, f, l); });
  const bottle = mesh(lathe([[0, 0], [0.28, 0], [0.3, 0.05], [0.3, 1.0], [0.12, 1.3], [0.09, 1.6], [0.1, 1.62], [0, 1.62]], 48), mat('#b8a43a', { physical: true, roughness: 0.05, transmission: 0.7, thickness: 0.3, transparent: true })); bottle.position.set(0.1, 0, -0.45); jars.add(bottle);

  // Духовка-колонна справа: дверца на петлях
  const oven = new THREE.Group(); oven.position.set(8.4, 0, -1.6); scene.add(oven);
  const ovenBody = mesh(new THREE.BoxGeometry(2.8, 5, 2.4), mat('#2a2c30', { roughness: 0.35, metalness: 0.6 })); ovenBody.position.y = 1.2; oven.add(ovenBody);
  const ovenInside = mesh(new THREE.BoxGeometry(2.2, 1.6, 2.0), mat('#3a2a1c', { roughness: 0.8, side: THREE.BackSide, emissive: '#ff6a1a', emissiveIntensity: 0 })); ovenInside.position.set(0, 1.4, 0.15); oven.add(ovenInside);
  const doorHinge = new THREE.Group(); doorHinge.position.set(0, 0.6, 1.21); oven.add(doorHinge);
  const door = mesh(new THREE.BoxGeometry(2.4, 1.6, 0.08), mat('#1a130c', { roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.55 })); door.position.set(0, 0.8, 0); doorHinge.add(door);
  const handleBar = mesh(new THREE.CylinderGeometry(0.05, 0.05, 2, 16), steelBrushed()); handleBar.rotation.z = Math.PI / 2; handleBar.position.set(0, 1.5, 0.15); doorHinge.add(handleBar);
  const ovenLight = new THREE.PointLight('#ff8a2a', 0, 4, 2); ovenLight.position.set(0, 1.6, 0.4); oven.add(ovenLight);
  const tray = new THREE.Group(); tray.position.set(0, 0.75, 0.2); oven.add(tray);
  const trayM = mesh(new THREE.BoxGeometry(2.0, 0.05, 1.7), mat('#3a3b3f', { roughness: 0.4, metalness: 0.7 })); tray.add(trayM);

  // Пар, дым, искры, частицы
  const steamTex = canvasTex('steam', 128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const steam = []; for (let i = 0; i < 34; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.ph = Math.random(); scene.add(s); steam.push(s); }
  const sparkMat = new THREE.SpriteMaterial({ map: steamTex, color: '#ffd28a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = []; for (let i = 0; i < 40; i++) { const s = new THREE.Sprite(sparkMat); s.scale.setScalar(0.05); s.visible = false; s.userData = { v: new THREE.Vector3(), life: 0 }; scene.add(s); sparks.push(s); }
  // частицы-крупинки (соль, мука, стружка): instanced с простой гравитацией
  const grainsMax = 260;
  const grainsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.018, 0.018), mat('#ffffff', { roughness: 0.4 }), grainsMax); grainsIM.count = 0; grainsIM.frustumCulled = false; scene.add(grainsIM);
  const grains = []; const tmpO = new THREE.Object3D();
  function emitGrain(pos, vel, color, life = 1.4, size = 1, ground = null) { if (grains.length >= grainsMax) grains.shift(); grains.push({ p: pos.clone(), v: vel.clone(), life, size, c: new THREE.Color(color), ground }); }

  // Кипение: пузыри поднимаются со дна
  const bubbles = []; const bubG = new THREE.SphereGeometry(0.035, 10, 8); const bubM = mat('#ffffff', { roughness: 0.05, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 70; i++) { const b = new THREE.Mesh(bubG, bubM); b.userData.ph = Math.random(); b.userData.a = Math.random() * 6.28; b.userData.d = Math.sqrt(Math.random()) * 0.85; POT.obj.add(b); bubbles.push(b); }

  // Рука
  const hand = buildHand();
  hand.root.scale.setScalar(1.3); hand.arm.scale.setScalar(1.3);
  scene.add(hand.root); scene.add(hand.arm);
  const tools = Object.fromEntries(Object.entries(TOOL_MAKERS).map(([k, f]) => { const t = f(); t.visible = false; hand.toolMount.add(t); return [k, t]; }));

  // Содержимое шага
  const content = new THREE.Group(); scene.add(content);
  const st = { action: 'prep', progress: 0, ings: [], t0: performance.now(), raf: 0, running: false, drag: null, cam: { yaw: 0.2, pitch: 0.7, dist: 9, target: new THREE.Vector3() }, camGoal: { yaw: 0.2, pitch: 0.7, dist: 9, target: new THREE.Vector3() }, scene: null };
  const solidKeys = (keys) => keys.filter((k) => !['none', 'liquid', 'dust', 'seeds', 'herb', 'flakes', 'grated', 'drizzle', 'sauce'].includes(visualOf(k).s));
  const liquidKey = (keys) => keys.find((k) => ['liquid', 'sauce'].includes(visualOf(k).s));
  const browning = [];
  const brown = new THREE.Color('#6a3a14');

  /** Кусок продукта в мировых координатах + тело физики. */
  function spawn(world, k, rng, x, y, z, scale = 1.4, { browns = false, body = true } = {}) {
    const p = piece(k, rng, scale); if (!p) return null;
    p.obj.position.set(x, y, z); content.add(p.obj);
    if (browns) p.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.userData.base = o.material.color.clone(); browning.push(o.material); } });
    const b = body && world ? world.add(p.obj, { r: p.r, h: p.h, mass: Math.max(0.3, p.r * 6) }) : null;
    return { ...p, body: b };
  }
  const offsetGround = (fn, ox, oy, oz) => (x, z) => fn(x - ox, z - oz) + oy;

  const VIEW = {
    prep: { at: [S.board.x, 0.3, S.board.z], yaw: 0.15, pitch: 0.75, dist: 6.4 },
    chop: { at: [S.board.x, 0.3, S.board.z], yaw: 0.35, pitch: 0.62, dist: 5.2 },
    grate: { at: [S.board.x - 0.4, 0.6, S.board.z], yaw: 0.35, pitch: 0.45, dist: 5.4 },
    knead: { at: [S.board.x, 0.3, S.board.z], yaw: 0.3, pitch: 0.65, dist: 5.4 },
    roll: { at: [S.board.x, 0.3, S.board.z], yaw: 0.2, pitch: 0.8, dist: 5.6 },
    fry: { at: [S.hob.x, 0.4, S.hob.z], yaw: 0.35, pitch: 0.72, dist: 6.0 },
    grill: { at: [S.hob.x, 0.4, S.hob.z], yaw: 0.35, pitch: 0.7, dist: 5.8 },
    season: { at: [S.hob.x, 0.5, S.hob.z], yaw: 0.3, pitch: 0.6, dist: 6.0 },
    boil: { at: [S.hob.x, 1.0, S.hob.z], yaw: 0.3, pitch: 0.75, dist: 6.4 },
    simmer: { at: [S.hob.x, 1.0, S.hob.z], yaw: 0.3, pitch: 0.55, dist: 6.6 },
    pour: { at: [S.hob.x + 0.4, 1.2, S.hob.z], yaw: 0.45, pitch: 0.4, dist: 7.0 },
    mix: { at: [S.bowl.x, 0.5, S.bowl.z], yaw: 0.2, pitch: 0.85, dist: 5.8 },
    blend: { at: [S.bowl.x, 1.2, S.bowl.z], yaw: 0.25, pitch: 0.3, dist: 6.4 },
    shake: { at: [S.plate.x, 1.2, S.plate.z], yaw: 0.3, pitch: 0.3, dist: 6.4 },
    bake: { at: [8.4, 1.4, -0.4], yaw: 0.0, pitch: 0.18, dist: 7.6 },
    rest: { at: [S.plate.x + 0.5, 0.4, S.plate.z], yaw: 0.35, pitch: 0.75, dist: 6.0 },
    serve: { at: [S.plate.x, 0.4, S.plate.z], yaw: 0.35, pitch: 0.72, dist: 5.6 },
  };

  const SC = {}; // конструкторы сцен: каждая возвращает { world, tick(dt, t, p), tool, hand(t) }

  // Подготовка: продукты разложены по стеклянным мисочкам (mise en place) и падают в них
  SC.prep = (rng, keys) => {
    const list = keys.slice(0, 4).length ? keys.slice(0, 4) : ['onion'];
    const cups = []; const n = Math.max(1, list.length);
    const grounds = [];
    list.forEach((k, i) => {
      const x = S.board.x - 1.1 + (i * 2.2) / Math.max(1, n - 1 || 1) * (n > 1 ? 1 : 0) + (n === 1 ? 1.1 : 0); const z = S.board.z + (i % 2 ? 0.35 : -0.25);
      const c = mesh(lathe([[0, 0], [0.32, 0], [0.4, 0.06], [0.48, 0.3], [0.45, 0.3], [0.37, 0.07], [0, 0.06]], 48), mat('#ffffff', { physical: true, roughness: 0.03, transmission: 0.95, thickness: 0.04, transparent: true }));
      c.castShadow = false; c.position.set(x, 0.17, z); content.add(c); cups.push({ x, z, k });
      grounds.push({ x, z, fn: radialProfile([[0, 0.23], [0.37, 0.24], [0.46, 0.47]], { cx: x, cz: z, outside: 0.17 }) });
      const vs = visualOf(k).s;
      if (vs === 'liquid' || vs === 'sauce') { const lq = mesh(new THREE.CircleGeometry(0.38, 32).rotateX(-Math.PI / 2), mat(visualOf(k).c, { roughness: 0.05, clearcoat: 1 })); lq.position.set(x, 0.38, z); content.add(lq); }
      else if (!solidKeys([k]).length || !piece(k, rng, 1)) { const hp = mesh(displace(new THREE.SphereGeometry(0.34, 28, 12, 0, 6.29, 0, Math.PI / 2).scale(1, 0.45, 1), 0.012, 30), mat(visualOf(k).c || '#eee', { roughness: 0.8, nmap: NMAP.grain() || undefined, nscale: 1.4 })); hp.position.set(x, 0.24, z); content.add(hp); }
    });
    const ground = (x, z) => { for (const g of grounds) if (Math.hypot(x - g.x, z - g.z) < 0.5) return g.fn(x, z); return BOARD.ground(x - S.board.x, z - S.board.z); };
    const world = new World({ ground });
    cups.forEach(({ x, z, k }) => { if (!solidKeys([k]).length) return; for (let i = 0; i < 5; i++) spawn(world, k, rng, x + (rng() - 0.5) * 0.3, 0.25, z + (rng() - 0.5) * 0.3, 0.9); });
    world.bodies.forEach((b) => { b.home.copy(b.p); }); world.dropAll({ height: [0.8, 1.8], jitter: 0.1, stagger: 0.04 });
    return { world, tick() {} };
  };

  // Нарезка: «целый» продукт из плотно стоящих ломтиков (ряд к камере); нож опускается — ломтик отваливается и падает
  SC.chop = (rng, keys) => {
    const k = solidKeys(keys)[0] || 'onion';
    const ox = S.board.x - 0.2; const oz = S.board.z;
    const world = new World({ ground: offsetGround(BOARD.ground, S.board.x, 0, S.board.z), restitution: 0.2 });
    const flat = ['slice', 'ring'].includes(visualOf(k).s);
    let row = []; let cut = 0; let cycle = 0;
    function build() {
      row.forEach((r) => { content.remove(r.obj); if (r.body) world.remove(r.body); }); row = []; cut = 0;
      let z = oz - 0.75;
      for (let i = 0; i < 9; i++) {
        const p = piece(k, rng, 1.5); if (!p) break;
        const th = flat ? p.h : p.r * 1.3;
        const g = new THREE.Group(); g.add(p.obj);
        if (flat) { p.obj.rotation.x = Math.PI / 2; p.obj.position.y = p.r; }
        g.position.set(ox, 0.17, z); content.add(g); z += th * 1.04;
        row.push({ obj: g, p, body: null });
      }
    }
    build();
    const knifeZ = () => (row[cut] ? row[cut].obj.position.z + 0.04 : oz + 0.5);
    return {
      world, tool: 'knife',
      tick(dt) {
        cycle += dt;
        const period = 0.55; const ph = (cycle % period) / period;
        if (cycle >= period) {
          cycle -= period;
          const r = row[cut];
          if (r && !r.body) {
            const ang = flat ? Math.PI / 2 : 0;
            r.obj.children[0].rotation.set(0, 0, 0); r.obj.children[0].position.y = 0;
            r.body = world.add(r.obj, { r: r.p.r, h: r.p.h, mass: 0.5 });
            r.body.q.setFromEuler(new THREE.Euler(ang, 0, 0)); r.body.p.y = 0.17 + (flat ? r.p.r * 0.4 : 0);
            r.body.impulse((rng() - 0.5) * 0.3, 0.4, 0.8 + rng() * 0.5, 5); cut++;
          }
          if (cut >= row.length) { cycle = -1.6; const self = this; setTimeout(() => { if (st.scene === self) build(); }, 1500); }
        }
        return ph;
      },
      hand(t, ph = 0) {
        const down = Math.max(0, Math.sin(Math.min(1, Math.max(0, ph)) * Math.PI));
        return { pos: new THREE.Vector3(ox + 0.95, 0.3 + 0.5 * (1 - down) + 0.1, knifeZ()), rot: new THREE.Euler(0, 0, -0.05 - (1 - down) * 0.22), grip: 1 };
      },
    };
  };

  // Тёрка: продукт трётся о тёрку, стружка сыплется горкой
  SC.grate = (rng, keys) => {
    const k = solidKeys(keys)[0] || keys[0] || 'cheese';
    const col = visualOf(k).c || '#f2d36b';
    const gx = S.board.x - 0.5; const gz = S.board.z;
    const block = mesh(displace(new THREE.BoxGeometry(0.35, 0.5, 0.3, 4, 6, 4), 0.01, 10), mat(col, { roughness: 0.5, nmap: NMAP.crumb() || undefined, nscale: 0.5 })); content.add(block);
    const pile = mesh(displace(new THREE.SphereGeometry(0.35, 30, 12, 0, 6.29, 0, Math.PI / 2).scale(1, 0.4, 1), 0.03, 30), mat(col, { roughness: 0.6, nmap: NMAP.grain() || undefined })); pile.position.set(gx, 0.17, gz); pile.scale.setScalar(0.05); content.add(pile);
    return {
      world: null, tool: null,
      tick(dt, t, p) {
        const s = Math.sin(t * 7); block.position.set(gx + 0.48, 0.95 + s * 0.35, gz); block.rotation.z = -0.35;
        if (Math.abs(s) < 0.6 && Math.random() < 0.7) for (let i = 0; i < 3; i++) emitGrain(new THREE.Vector3(gx + 0.05 + Math.random() * 0.2, 0.9 + s * 0.3, gz + (Math.random() - 0.5) * 0.3), new THREE.Vector3(-0.3 - Math.random() * 0.4, -0.2, (Math.random() - 0.5) * 0.3), col, 1.2, 1.2, 0.2);
        const g = Math.min(1, 0.15 + p * 0.85 + (t % 8) * 0.05); pile.scale.setScalar(Math.max(0.05, g));
      },
      hand(t) { const s = Math.sin(t * 7); return { pos: new THREE.Vector3(gx + 0.8, 1.05 + s * 0.35, gz + 0.05), rot: new THREE.Euler(0, Math.PI / 2, -1.2), grip: 0.75 }; },
    };
  };

  // Замес: шар теста приплющивается под ладонью, мука пылит
  SC.knead = () => {
    const dx = S.board.x; const dz = S.board.z;
    const dough = mesh(displace(new THREE.SphereGeometry(0.5, 48, 32), 0.03, 4), mat('#f1e1bd', { roughness: 0.7, sheen: 0.6, nmap: NMAP.crumb() || undefined, nscale: 0.3 })); dough.position.set(dx, 0.17 + 0.4, dz); content.add(dough);
    const flour = mesh(new THREE.CircleGeometry(1.2, 48).rotateX(-Math.PI / 2), mat('#fbf8f0', { roughness: 1, transparent: true, opacity: 0.55 })); flour.position.set(dx, 0.172, dz); content.add(flour);
    let lastPress = 0;
    return {
      world: null, tool: null,
      tick(dt, t) {
        const press = Math.max(0, Math.sin(t * 3.2)); const sq = press * 0.35;
        dough.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.6); dough.position.y = 0.17 + 0.4 * (1 - sq);
        dough.rotation.y = Math.floor(t * 3.2 / Math.PI) * 0.7;
        if (press > 0.97 && t - lastPress > 0.6) { lastPress = t; for (let i = 0; i < 14; i++) emitGrain(new THREE.Vector3(dx + (Math.random() - 0.5) * 0.8, 0.25, dz + (Math.random() - 0.5) * 0.8), new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.8 + Math.random(), (Math.random() - 0.5) * 0.8), '#fbf8f0', 0.9, 0.7, 0.17); }
      },
      hand(t) { const press = Math.max(0, Math.sin(t * 3.2)); return { pos: new THREE.Vector3(dx + 0.05, 0.98 - press * 0.3, dz + 0.25), rot: new THREE.Euler(-0.2 + press * 0.3, 0, 0), grip: 0.1 }; },
    };
  };

  // Раскатка: скалка катается, пласт теста становится шире
  SC.roll = () => {
    const dx = S.board.x; const dz = S.board.z;
    const sheet = mesh(displace(new THREE.CylinderGeometry(0.7, 0.7, 0.04, 64, 1).translate(0, 0.02, 0), 0.012, 3), mat('#f1e1bd', { roughness: 0.75, sheen: 0.5, nmap: NMAP.crumb() || undefined, nscale: 0.3 })); sheet.position.set(dx, 0.17, dz); content.add(sheet);
    PIN.obj.visible = true;
    return {
      world: null, tool: null,
      tick(dt, t, p) { const s = Math.sin(t * 2.4); PIN.obj.position.set(dx, 0.17 + 0.04 + 0.16, dz + s * 0.55); PIN.obj.children[0].rotation.x = -s * 3.4; const k = 0.75 + p * 0.5 + (1 - Math.cos(t * 0.3)) * 0.12; sheet.scale.set(k, 1, k * 1.15); },
      hand(t) { const s = Math.sin(t * 2.4); return { pos: new THREE.Vector3(dx + 0.65, 0.62, dz + s * 0.55 + 0.25), rot: new THREE.Euler(-0.4, 0, 0), grip: 0.45 }; },
    };
  };

  // Жарка: масло, куски в сковороде; периодический «подброс», лопатка шевелит, брызги
  SC.fry = (rng, keys) => {
    const hx = S.hob.x; const hy = 0.12; const hz = S.hob.z;
    const world = new World({ ground: offsetGround(PAN.ground, hx, hy, hz), bounds: { cx: hx, cz: hz, radius: 1.0, rim: hy + 0.6 }, restitution: 0.25 });
    const eggs = keys.includes('eggs') || keys.includes('quail_eggs');
    const list = eggs ? ['eggs'] : (solidKeys(keys).slice(0, 3).length ? solidKeys(keys).slice(0, 3) : ['onion']);
    list.forEach((k) => { for (let i = 0; i < (eggs ? 2 : 7); i++) { const a = rng() * 6.28; const d = Math.sqrt(rng()) * 0.7; spawn(world, k, rng, hx + Math.cos(a) * d, hy + 0.5 + rng() * 0.8, hz + Math.sin(a) * d, 1.35, { browns: !eggs }); } });
    world.bodies.forEach((b) => b.wake());
    const oil = mesh(new THREE.CircleGeometry(0.96, 48).rotateX(-Math.PI / 2), mat('#e1c35a', { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.22, nmap: NMAP.ripple() || undefined, nscale: 0.3 })); oil.position.set(hx, hy + 0.078, hz); oil.renderOrder = 2; content.add(oil);
    let toss = 0; const tip = new THREE.Vector3();
    return {
      world, tool: eggs ? 'spatula' : 'spatula', heat: 1,
      tick(dt, t) {
        oil.material.normalMap && (oil.material.normalMap.offset.x = t * 0.05);
        toss += dt; PAN.obj.rotation.z = 0; PAN.obj.position.y = hy;
        if (!eggs && toss > 3.2) { toss = 0; world.shake(0.95, { up: 1.25, spin: 12 }); }
        if (!eggs && toss < 0.25) { const k = Math.sin((toss / 0.25) * Math.PI); PAN.obj.rotation.z = -k * 0.12; PAN.obj.position.y = hy + k * 0.08; }
        // лопатка толкает куски, мимо которых проходит
        tip.set(hx + Math.cos(t * 1.6) * 0.5, hy + 0.12, hz + Math.sin(t * 1.6) * 0.5);
        for (const b of world.bodies) { const d = Math.hypot(b.p.x - tip.x, b.p.z - tip.z); if (d < 0.22 && b.p.y < hy + 0.3) { b.wake(); b.v.x += -Math.sin(t * 1.6) * 1.2 * dt * 8; b.v.z += Math.cos(t * 1.6) * 1.2 * dt * 8; } }
        // брызги масла
        if (Math.random() < 0.35) { const s = sparks.find((x) => !x.visible); if (s) { s.visible = true; s.position.set(hx + (Math.random() - 0.5) * 1.4, hy + 0.12, hz + (Math.random() - 0.5) * 1.4); s.userData.v.set((Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5); s.userData.life = 0.5; } }
      },
      hand(t) { return { pos: new THREE.Vector3(hx + Math.cos(t * 1.6) * 0.5 + 0.9, hy + 0.75, hz + Math.sin(t * 1.6) * 0.5 + 0.15), rot: new THREE.Euler(0.1, Math.PI / 2 - 0.2, 0.55), grip: 1 }; },
    };
  };

  // Гриль: рифлёная сковорода, щипцы переворачивают кусок, дым
  SC.grill = (rng, keys) => {
    const hx = S.hob.x; const hy = 0.12; const hz = S.hob.z;
    const world = new World({ ground: offsetGround(GRILL.ground, hx, hy, hz), restitution: 0.15 });
    const list = solidKeys(keys).slice(0, 2).length ? solidKeys(keys).slice(0, 2) : ['chicken'];
    list.forEach((k) => { for (let i = 0; i < 4; i++) spawn(world, k, rng, hx - 0.45 + (i % 2) * 0.9 + (rng() - 0.5) * 0.1, hy + 0.4, hz - 0.35 + Math.floor(i / 2) * 0.7 + (list.indexOf(k) ? 0.15 : 0), 1.6, { browns: true }); });
    let flipT = 0; let target = 0;
    return {
      world, tool: 'tongs', heat: 1, smoke: true,
      tick(dt) { flipT += dt; if (flipT > 2.2 && world.bodies.length) { flipT = 0; const b = world.bodies[target++ % world.bodies.length]; b.impulse(0, 1.6 * b.mass, 0); b.w.set(14, 0, 0); } },
      hand() { const b = world.bodies[(target) % Math.max(1, world.bodies.length)]; const p = b ? b.p : new THREE.Vector3(hx, hy, hz); return { pos: new THREE.Vector3(p.x + 0.95, hy + 0.6 + Math.max(0, 0.6 - flipT) * 0.3, p.z + 0.2), rot: new THREE.Euler(0, Math.PI / 2, 0.45), grip: 0.8 }; },
    };
  };

  // Специи: щепотка над сковородой или перечная мельница
  SC.season = (rng, keys) => {
    const base = SC.fry(rng, keys.filter((k) => !['salt', 'black_pepper', 'pepper'].includes(k)).length ? keys : ['onion']);
    const pepper = keys.some((k) => /pepper|перец/.test(k)) && !keys.includes('salt');
    MILL.obj.visible = pepper;
    const hx = S.hob.x; const hz = S.hob.z;
    return {
      ...base, tool: null,
      tick(dt, t) {
        base.tick(dt, t);
        const px = hx + Math.sin(t * 0.8) * 0.3; const pz = hz + Math.cos(t * 0.8) * 0.3;
        if (pepper) { MILL.obj.position.set(px, 1.3, pz); MILL.obj.rotation.set(Math.PI, t * 4, 0); }
        if (Math.random() < 0.8) emitGrain(new THREE.Vector3(px + (Math.random() - 0.5) * 0.08, pepper ? 1.28 : 1.25, pz + (Math.random() - 0.5) * 0.08), new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.5, (Math.random() - 0.5) * 0.3), pepper ? '#2a2420' : '#ffffff', 1.4, 0.6, 0.2);
      },
      hand(t) { const px = hx + Math.sin(t * 0.8) * 0.3; const pz = hz + Math.cos(t * 0.8) * 0.3; const rub = Math.sin(t * 14) * 0.03; return pepper ? { pos: new THREE.Vector3(px + 0.05, 2.25, pz + 0.12), rot: new THREE.Euler(Math.PI / 2, t * 4, 0), grip: 0.85 } : { pos: new THREE.Vector3(px + rub, 1.55, pz - 0.3), rot: new THREE.Euler(1.1, 0, 0), grip: 0.62 }; },
    };
  };

  // Варка: прозрачная кипящая вода, продукты всплывают и кружатся от половника
  SC.boil = (rng, keys, simmer = false) => {
    const hx = S.hob.x; const hy = 0.12; const hz = S.hob.z;
    const lk = liquidKey(keys); const col = lk ? visualOf(lk).c : simmer ? '#c9822f' : '#a9cad6';
    const surf = liquidSurface(POT.obj, POT.inner, POT.level, col, { clear: !lk && !simmer }); surf.name = 'potLiquid';
    const world = new World({ ground: offsetGround(POT.ground, hx, hy, hz), liquid: { level: hy + POT.level - 0.02, density: 1.18 }, bounds: { cx: hx, cz: hz, radius: 0.92, rim: hy + 1.3 } });
    solidKeys(keys).slice(0, 3).forEach((k) => { for (let i = 0; i < 5; i++) { const a = rng() * 6.28; const d = Math.sqrt(rng()) * 0.6; spawn(world, k, rng, hx + Math.cos(a) * d, hy + 1.4 + rng() * 0.8, hz + Math.sin(a) * d, 1.2); } });
    const center = new THREE.Vector3(hx, 0, hz);
    world.forces.push((b, dt) => {
      if (b.p.y > hy + POT.level + 0.1) return;
      const dx = b.p.x - center.x; const dz = b.p.z - center.z;
      b.v.x += -dz * dt * (simmer ? 0.6 : 2.2); b.v.z += dx * dt * (simmer ? 0.6 : 2.2); // течение по кругу
      if (!simmer && Math.random() < dt * 1.2) { b.v.y += 0.8 + Math.random() * 0.7; b.w.set((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6); } // кипение подбрасывает
      b.sleeping = false;
    });
    POT.lid.visible = simmer;
    return {
      world, tool: simmer ? null : 'ladle', heat: simmer ? 0.5 : 1, boiling: simmer ? 0.35 : 1, steamAt: [hx, hy + 1.35, hz],
      tick(dt, t) { POT.lid.position.y = 1.2 + (simmer ? Math.abs(Math.sin(t * 5)) * 0.02 : 0); POT.lid.rotation.z = simmer ? Math.sin(t * 9) * 0.01 : 0; if (surf.material.normalMap) surf.material.normalMap.rotation = t * 0.3; },
      hand(t) { return { pos: new THREE.Vector3(hx + Math.cos(t * 1.3) * 0.35 + 1.0, hy + 1.75, hz + Math.sin(t * 1.3) * 0.35 + 0.1), rot: new THREE.Euler(0, Math.PI / 2, 1.05), grip: 1 }; },
    };
  };
  SC.simmer = (rng, keys) => SC.boil(rng, keys, true);

  // Вливаем: кувшин наклоняется, струя льётся в кастрюлю, уровень растёт
  SC.pour = (rng, keys) => {
    const hx = S.hob.x; const hy = 0.12; const hz = S.hob.z;
    const lk = liquidKey(keys) || 'water'; const col = visualOf(lk).c || '#cfe6ee';
    const surf = liquidSurface(POT.obj, POT.inner, 0.3, col, { clear: lk === 'water' || lk === 'broth' }); surf.name = 'potLiquid';
    const inJug = mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.7, 32), mat(col, { roughness: 0.05, transmission: 0.4, thickness: 0.5, transparent: true, opacity: 0.85 })); inJug.position.y = 0.42; JUG.obj.add(inJug);
    const stream = mesh(new THREE.CylinderGeometry(0.045, 0.035, 1, 16, 1, true), mat(col, { roughness: 0.02, clearcoat: 1, transmission: lk === 'water' ? 0.7 : 0.1, transparent: true, opacity: 0.9 })); content.add(stream);
    JUG.obj.visible = true;
    const spoutW = new THREE.Vector3();
    return {
      world: null, tool: null,
      tick(dt, t, p) {
        const tilt = 0.9 + Math.sin(t * 0.7) * 0.08;
        JUG.obj.position.set(hx + 1.25, hy + 1.6, hz); JUG.obj.rotation.set(0, Math.PI, 0); JUG.obj.rotateZ(-tilt);
        JUG.obj.updateMatrixWorld(); spoutW.copy(JUG.spout).applyMatrix4(JUG.obj.matrixWorld);
        const lvl = 0.3 + Math.min(1, p + (t % 12) / 30) * 0.55; surf.position.y = lvl;
        const bottomY = hy + lvl; const len = Math.max(0.05, spoutW.y - bottomY);
        stream.scale.set(1, len, 1); stream.position.set(spoutW.x, bottomY + len / 2, spoutW.z);
        stream.rotation.z = Math.sin(t * 13) * 0.01;
        inJug.scale.y = Math.max(0.15, 1 - p * 0.8);
      },
      hand() { return { pos: new THREE.Vector3(hx + 1.95, 2.35, hz + 0.05), rot: new THREE.Euler(0, -Math.PI / 2, -0.9), grip: 0.85 }; },
      boiling: 0.15,
    };
  };

  // Смешивание: тесто/крем в миске, венчик рисует воронку, продукты затягивает
  SC.mix = (rng, keys) => {
    const bx = S.bowl.x; const bz = S.bowl.z;
    const y = BOWL.level; const R = BOWL.levelR(y);
    const blend = keys.filter((k) => ['liquid', 'dollop', 'sauce', 'drizzle'].includes(visualOf(k).s));
    const col = new THREE.Color(blend.length ? visualOf(blend[0]).c : '#f0d49a');
    if (keys.includes('flour')) col.lerp(new THREE.Color('#f4ead2'), 0.6);
    if (keys.includes('eggs')) col.lerp(new THREE.Color('#f5c94a'), 0.35);
    if (keys.includes('cocoa')) col.lerp(new THREE.Color('#5a3420'), 0.7);
    const swirlTex = canvasTex(`swirl${col.getHexString()}`, 256, 256, (g, w, h) => { g.fillStyle = `#${col.getHexString()}`; g.fillRect(0, 0, w, h); g.strokeStyle = `#${col.clone().multiplyScalar(0.86).getHexString()}`; g.lineWidth = 5; for (let k = 0; k < 4; k++) { g.beginPath(); for (let a = 0; a < 12; a += 0.05) { const rr = a * 9; g.lineTo(w / 2 + Math.cos(a + k * 1.57) * rr, h / 2 + Math.sin(a + k * 1.57) * rr); } g.stroke(); } });
    if (swirlTex) { swirlTex.center.set(0.5, 0.5); }
    const batter = mesh(displace(new THREE.CircleGeometry(R, 64).rotateX(-Math.PI / 2), 0.0, 1), mat(swirlTex ? '#ffffff' : `#${col.getHexString()}`, { roughness: 0.25, clearcoat: 0.7, tex: swirlTex || undefined }));
    // воронка: центр чуть ниже краёв
    const pp = batter.geometry.attributes.position; for (let i = 0; i < pp.count; i++) { const d = Math.hypot(pp.getX(i), pp.getZ(i)) / R; pp.setY(i, -0.06 * (1 - d) ** 2); } batter.geometry.computeVertexNormals();
    batter.position.set(bx, y, bz); content.add(batter);
    const world = new World({ ground: offsetGround(BOWL.ground, bx, 0, bz), liquid: { level: y + 0.01, density: 1.25 } });
    solidKeys(keys).filter((k) => !['eggs', 'quail_eggs', 'flour'].includes(k)).slice(0, 2).forEach((k) => { for (let i = 0; i < 4; i++) spawn(world, k, rng, bx + (rng() - 0.5) * 0.8, y + 1 + rng(), bz + (rng() - 0.5) * 0.8, 1.0); });
    world.forces.push((b, dt) => { const dx = b.p.x - bx; const dz = b.p.z - bz; const d = Math.hypot(dx, dz) || 1; b.v.x += (-dz / d * 2.5 - dx * 1.5) * dt; b.v.z += (dx / d * 2.5 - dz * 1.5) * dt; b.sleeping = false; });
    if (keys.includes('flour')) for (let i = 0; i < 30; i++) emitGrain(new THREE.Vector3(bx + (Math.random() - 0.5), y + 0.1, bz + (Math.random() - 0.5)), new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.6 + Math.random(), (Math.random() - 0.5) * 0.6), '#fbf8f0', 1.2, 0.8, y);
    return {
      world, tool: 'whisk',
      tick(dt, t) { if (swirlTex) swirlTex.rotation = -t * 4; },
      hand(t) { const a = t * 6.5; return { pos: new THREE.Vector3(bx + Math.cos(a) * 0.32 + 0.55, y + 0.95, bz + Math.sin(a) * 0.32 + 0.1), rot: new THREE.Euler(0, Math.PI / 2, 1.25 + Math.sin(a) * 0.08), grip: 1 }; },
    };
  };

  // Блендер: стеклянная чаша, воронка, куски кружатся и измельчаются
  SC.blend = (rng, keys) => {
    const bx = S.bowl.x; const bz = S.bowl.z;
    const cols = keys.map((k) => visualOf(k).c).filter(Boolean);
    const col = cols.length ? cols.reduce((a, c) => a.lerp(new THREE.Color(c), 0.4), new THREE.Color(cols[0])) : new THREE.Color('#e8a0b0');
    const lvl = 1.55;
    const vortex = mesh(lathe(Array.from({ length: 14 }, (_, i) => { const t = i / 13; return [t * BLEND.innerAt(lvl) * 0.98, lvl - 0.45 * (1 - t) ** 2]; }), 64), mat(`#${col.getHexString()}`, { roughness: 0.15, clearcoat: 0.8, side: THREE.DoubleSide }));
    vortex.position.set(bx, 0, bz); content.add(vortex);
    const body = mesh(new THREE.CylinderGeometry(BLEND.innerAt(lvl) * 0.98, BLEND.innerAt(0.75) * 0.98, lvl - 0.75, 40, 1, true), mat(`#${col.getHexString()}`, { roughness: 0.3, transparent: true, opacity: 0.9, side: THREE.DoubleSide })); body.position.set(bx, (lvl + 0.75) / 2, bz); content.add(body);
    const world = new World({ ground: (x, z) => 0.78, bounds: { cx: bx, cz: bz, radius: 0.5, rim: 2.2 }, liquid: { level: lvl, density: 1.0 } });
    solidKeys(keys).slice(0, 3).forEach((k) => { for (let i = 0; i < 3; i++) spawn(world, k, rng, bx + (rng() - 0.5) * 0.4, 1.2 + rng(), bz + (rng() - 0.5) * 0.4, 0.8); });
    world.forces.push((b, dt) => { const dx = b.p.x - bx; const dz = b.p.z - bz; b.v.x += -dz * 18 * dt; b.v.z += dx * 18 * dt; b.v.y += (Math.random() - 0.3) * 6 * dt; b.sleeping = false; });
    return {
      world, tool: null,
      tick(dt, t, p) { BLEND.blade.rotation.y = t * 40; vortex.rotation.y = -t * 8; BLEND.obj.position.x = bx + Math.sin(t * 60) * 0.004; world.bodies.forEach((b) => { const s = Math.max(0.35, 1 - p * 0.65); b.obj.scale.setScalar(s); }); },
      hand() { return { pos: new THREE.Vector3(bx + 0.2, 2.45, bz + 0.25), rot: new THREE.Euler(-0.1, 0, 0), grip: 0.15 }; },
    };
  };

  // Шейкер: трясём со льдом, рядом готовый напиток
  SC.shake = (rng) => {
    const px = S.plate.x; const pz = S.plate.z;
    if (recipe) { const d = buildDish(recipe); d.group.position.set(px - 0.6, 0, pz); d.group.scale.setScalar(0.9); content.add(d.group); }
    SHAKER.obj.visible = true;
    return {
      world: null, tool: null,
      tick(dt, t) { const s = Math.sin(t * 14); SHAKER.obj.position.set(px + 0.9 + s * 0.12, 1.6 + Math.abs(s) * 0.25, pz); SHAKER.obj.rotation.set(0, 0, -0.5 + s * 0.35); },
      hand(t) { const s = Math.sin(t * 14); return { pos: new THREE.Vector3(px + 1.2 + s * 0.12, 1.95 + Math.abs(s) * 0.25, pz + 0.2), rot: new THREE.Euler(0, -Math.PI / 2, -0.5 + s * 0.35), grip: 0.7 }; },
    };
  };

  // Духовка: дверца открывается, противень с блюдом въезжает, тесто поднимается и румянится
  SC.bake = () => {
    if (recipe) { const d = buildDish(recipe); d.group.scale.setScalar(0.62); d.group.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.userData.base = o.material.color.clone(); browning.push(o.material); } }); tray.add(d.group); st.bakeDish = d.group; }
    return {
      world: null, tool: null, oven: true,
      tick(dt, t, p) {
        const cyc = t % 10; const open = cyc < 1.2 ? cyc / 1.2 : cyc < 2.6 ? 1 : cyc < 3.6 ? 1 - (cyc - 2.6) : 0;
        doorHinge.rotation.x = open * 1.35;
        tray.position.z = 0.2 + open * 1.1;
        if (st.bakeDish) st.bakeDish.scale.y = 0.62 * (0.85 + Math.min(1, p * 1.2) * 0.15);
      },
    };
  };

  // Пауза: блюдо, таймер тикает, пар постепенно уходит
  SC.rest = () => {
    if (recipe) { const d = buildDish(recipe); d.group.position.set(S.plate.x, 0, S.plate.z); content.add(d.group); }
    TIMER.obj.visible = true;
    return { world: null, tool: null, steamAt: [S.plate.x, 0.6, S.plate.z], steamK: 0.2, tick(dt, t) { TIMER.pivot.rotation.y = -t * 0.6; } };
  };

  // Подача: всё «падает» на тарелку и укладывается
  SC.serve = () => {
    if (!recipe) return { world: null, tick() {} };
    const d = buildDish(recipe); d.group.position.set(S.plate.x, 0, S.plate.z); content.add(d.group);
    const world = dishWorld({ ...d, group: d.group });
    // мир блюда в своих координатах — сдвигаем куски в локальные координаты группы (они уже там)
    if (world.bodies.length && !reducedMotion) world.dropAll({ height: [0.8, 1.8], stagger: 0.02 });
    return { world, tool: null, steamAt: [S.plate.x, 0.6, S.plate.z], steamK: ['soup', 'main', 'side'].includes(recipe.cat) ? 0.3 : 0 };
  };

  function clearScene() {
    while (content.children.length) content.remove(content.children[0]);
    browning.length = 0; grains.length = 0; st.bakeDish = null;
    tray.children.slice(1).forEach((c) => tray.remove(c));
    const pl = POT.obj.getObjectByName('potLiquid'); if (pl) POT.obj.remove(pl);
    JUG.obj.children.slice(3).forEach((c) => JUG.obj.remove(c));
    [JUG, SHAKER, PIN, MILL, TIMER].forEach((x) => { x.obj.visible = false; });
    sparks.forEach((s) => { s.visible = false; });
  }

  function applyLayout() {
    clearScene();
    const a = st.action;
    const rng = rngFrom(`${recipe?.id || 'r'}-${a}-${st.ings.join(',')}`);
    st.scene = (SC[a] || SC.prep)(rng, st.ings);
    const sc = st.scene;
    PAN.obj.visible = ['fry', 'season'].includes(a);
    GRILL.obj.visible = a === 'grill';
    POT.obj.visible = ['boil', 'simmer', 'pour'].includes(a);
    POT.lid.visible = a === 'simmer';
    BLEND.obj.visible = a === 'blend';
    BOWL.obj.visible = a !== 'blend';
    GRATER.obj.visible = a === 'grate';
    Object.entries(tools).forEach(([k, t]) => { t.visible = k === sc.tool; });
    const showHand = !reducedMotion && !!sc.hand;
    hand.root.visible = showHand; hand.arm.visible = showHand;
    const L = VIEW[a] || VIEW.prep;
    st.camGoal.target.set(...L.at); st.camGoal.yaw = L.yaw; st.camGoal.pitch = L.pitch; st.camGoal.dist = L.dist;
  }

  const shoulder = new THREE.Vector3(); const right = new THREE.Vector3();
  function poseHand(time, ph) {
    const sc = st.scene; if (!hand.root.visible || !sc.hand) return;
    const pose = sc.hand(reducedMotion ? 0 : time, ph);
    hand.root.position.copy(pose.pos); hand.root.rotation.copy(pose.rot);
    hand.setGrip(pose.grip ?? 1, pose.grip < 0.3 ? 1 : 0);
    // предплечье тянется к «плечу» справа-сзади от камеры
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    shoulder.copy(pose.pos).addScaledVector(right, 2.6).add(new THREE.Vector3(0, 2.2, 0)).addScaledVector(camera.position.clone().sub(pose.pos).setY(0).normalize(), 1.8);
    hand.arm.position.copy(pose.pos); hand.arm.lookAt(shoulder); hand.arm.rotateY(Math.PI);
  }

  function update(dt, time) {
    const a = st.action; const p = st.progress; const sc = st.scene;
    const ph = sc.tick ? sc.tick(reducedMotion ? 0 : dt, time, p) : 0;
    if (sc.world && !reducedMotion) sc.world.step(dt);
    const heat = sc.heat ?? (['fry', 'boil', 'grill', 'season'].includes(a) ? 1 : a === 'simmer' ? 0.5 : 0);
    flameMat.opacity = heat * 0.9; hobGlow.intensity = heat * 2.5;
    flames.children.forEach((f) => { f.scale.y = heat * (0.7 + 0.35 * Math.sin(time * 18 + f.userData.ph)); f.scale.x = 0.8 + 0.2 * Math.sin(time * 11 + f.userData.ph); f.visible = heat > 0; });
    browning.forEach((m) => { m.color.copy(m.userData.base).lerp(brown, Math.min(0.55, p * 0.6 + (a === 'grill' ? 0.15 : 0))); });
    const boiling = POT.obj.visible ? (sc.boiling ?? (a === 'boil' ? 1 : 0.35)) : 0;
    const lvl = POT.obj.getObjectByName('potLiquid')?.position.y ?? POT.level;
    bubbles.forEach((b) => { b.visible = boiling > 0; if (!b.visible) return; b.userData.ph = (b.userData.ph + dt * (0.4 + boiling * 1.6)) % 1; const q = b.userData.ph; const yb = 0.1 + q * (lvl - 0.1); b.position.set(Math.cos(b.userData.a + q * 2) * b.userData.d, yb, Math.sin(b.userData.a + q * 2) * b.userData.d); b.scale.setScalar(0.3 + q * 1.1 * boiling); });
    // духовка
    const baking = !!sc.oven; ovenLight.intensity = baking ? 6 + Math.sin(time * 2) * 0.4 : 0; ovenInside.material.emissiveIntensity = baking ? 0.35 : 0;
    if (!baking) { doorHinge.rotation.x = 0; tray.position.z = 0.2; }
    // пар и дым
    const src = sc.steamAt || (POT.obj.visible ? [S.hob.x, 1.4, S.hob.z] : PAN.obj.visible || GRILL.obj.visible ? [S.hob.x, 0.5, S.hob.z] : null);
    const steamK = sc.steamK ?? (POT.obj.visible ? (a === 'boil' ? 0.45 : 0.25) : (PAN.obj.visible || GRILL.obj.visible) && p > 0.02 ? 0.22 : 0);
    steam.forEach((s, i) => { s.userData.ph = (s.userData.ph + dt * 0.2) % 1; const q = s.userData.ph; if (!src) { s.material.opacity = 0; return; } s.position.set(src[0] + Math.sin(i * 7.3 + time * 0.7) * 0.5 * (0.3 + q), src[1] + q * 3.2, src[2] + Math.cos(i * 3.1) * 0.4); s.scale.setScalar(0.4 + q * 1.2); s.material.color.set(sc.smoke ? '#9a9590' : '#ffffff'); s.material.opacity = Math.sin(q * Math.PI) * steamK * (sc.smoke ? 1.4 : 1); });
    // искры
    sparks.forEach((s) => { if (!s.visible) return; s.userData.life -= dt; s.userData.v.y -= 9 * dt; s.position.addScaledVector(s.userData.v, dt); if (s.userData.life <= 0) s.visible = false; });
    // крупинки
    let n = 0;
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i]; g.life -= dt;
      if (g.life <= 0) { grains.splice(i, 1); continue; }
      if (g.ground != null && g.p.y <= g.ground) { g.p.y = g.ground; g.v.set(0, 0, 0); } else { g.v.y -= 6 * dt; g.p.addScaledVector(g.v, dt); }
    }
    for (const g of grains) { tmpO.position.copy(g.p); tmpO.rotation.set(g.p.x * 9, g.p.z * 7, 0); tmpO.scale.setScalar(g.size); tmpO.updateMatrix(); grainsIM.setMatrixAt(n, tmpO.matrix); grainsIM.setColorAt(n, g.c); n++; }
    grainsIM.count = n; grainsIM.instanceMatrix.needsUpdate = true; if (grainsIM.instanceColor) grainsIM.instanceColor.needsUpdate = true;
    poseHand(time, ph);
  }

  function updateCamera(dt) {
    const c = st.cam; const g = st.camGoal; const k = 1 - Math.pow(0.015, dt);
    if (!st.drag) { c.yaw += (g.yaw + (reducedMotion ? 0 : Math.sin(performance.now() / 5000) * 0.05) - c.yaw) * k; c.pitch += (g.pitch - c.pitch) * k; }
    c.dist += (g.dist * (st.zoom || 1) - c.dist) * k; c.target.lerp(g.target, k);
    camera.position.set(c.target.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, c.target.y + Math.sin(c.pitch) * c.dist, c.target.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
    camera.lookAt(c.target);
    camera.updateMatrixWorld();
  }

  let last = performance.now();
  function frame(now) { if (!st.running) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; updateCamera(dt); update(dt, (now - st.t0) / 1000); renderer.render(scene, camera); st.raf = requestAnimationFrame(frame); }
  function resize() { const w = canvas.clientWidth || 360; const h = canvas.clientHeight || 300; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 46 : 36; camera.updateProjectionMatrix(); }
  const pts = new Map();
  const onDown = (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture?.(e.pointerId); if (pts.size === 1) st.drag = { x: e.clientX, y: e.clientY, yaw: st.cam.yaw, pitch: st.cam.pitch, t: performance.now() }; else { const [a, b] = [...pts.values()]; st.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: st.zoom || 1 }; st.drag = null; } };
  const onMove = (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (st.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; st.zoom = THREE.MathUtils.clamp(st.pinch.z * st.pinch.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), 0.5, 1.8); return; } if (!st.drag) return; st.cam.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.008; st.cam.pitch = THREE.MathUtils.clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.005, 0.1, 1.35); };
  const onUp = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) st.pinch = null;
    if (!pts.size && st.drag) {
      // короткое касание — встряхнуть то, что лежит в посуде
      if (performance.now() - st.drag.t < 250 && Math.hypot(e.clientX - st.drag.x, e.clientY - st.drag.y) < 8) st.scene?.world?.shake(0.7, { up: 1 });
      st.drag = null; st.camGoal.yaw = st.cam.yaw; st.camGoal.pitch = st.cam.pitch;
    }
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  const onWheel = (e) => { e.preventDefault(); st.zoom = THREE.MathUtils.clamp((st.zoom || 1) * (1 + e.deltaY * 0.001), 0.5, 1.8); };
  canvas.addEventListener('wheel', onWheel, { passive: false });
  const onVis = () => { if (document.hidden) stop(); else start(); };
  document.addEventListener('visibilitychange', onVis);
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  function start() { if (st.running) return; st.running = true; last = performance.now(); st.raf = requestAnimationFrame(frame); }
  function stop() { st.running = false; cancelAnimationFrame(st.raf); }

  resize(); applyLayout();
  Object.assign(st.cam, { yaw: st.camGoal.yaw, pitch: st.camGoal.pitch, dist: st.camGoal.dist }); st.cam.target.copy(st.camGoal.target);
  start();

  return {
    setStep({ action, ings = [] }) { st.action = VIEW[action] ? action : 'prep'; st.ings = ings; st.progress = 0; applyLayout(); },
    setAction(action) { st.action = VIEW[action] ? action : 'prep'; applyLayout(); },
    setProgress(p) { st.progress = THREE.MathUtils.clamp(p, 0, 1); },
    resetView() { st.zoom = 1; const L = VIEW[st.action]; st.camGoal.yaw = L.yaw; st.camGoal.pitch = L.pitch; },
    /** Прогнать анимацию на время t (для проверок и превью). */
    simulate(seconds = 2, fps = 30) { for (let i = 0; i < seconds * fps; i++) { updateCamera(1 / fps); update(1 / fps, i / fps); } renderer.render(scene, camera); },
    renderOnce(time = 1) { updateCamera(1); update(0.016, time); renderer.render(scene, camera); },
    resize,
    start, stop,
    dispose() { stop(); ro.disconnect(); document.removeEventListener('visibilitychange', onVis); canvas.removeEventListener('wheel', onWheel); renderer.dispose(); },
    get action() { return st.action; },
    hand,
  };
}
