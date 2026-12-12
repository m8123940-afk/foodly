// 3D-кухня для режима готовки (Three.js). Всё процедурное, без загружаемых моделей.
// Станции (плита, доска, миска, тарелка, духовка) стоят на своих местах и не пересекаются — это проверяет тест.
// В каждом шаге на сцене — продукты именно этого шага (из библиотеки food3d), на подаче — само готовое блюдо.
// Рука повара — SkinnedMesh на скелете из 4 костей; инструмент меняется по действию шага.
import * as THREE from '../vendor/three/three.min.js';
import { piece, buildDish, Layout, rngFrom, visualOf, mat, mesh, lathe, canvasTex, makeEnv, liquidSurface, MATS } from './food3d.js';

const C = { skin: '#e9b892', sleeve: '#f5f5f2', olive: '#5b7838', board: '#c99a62' };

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

/** Рука на скелете: плечо → локоть → запястье → кисть. */
function buildArm(mat, sleeveMat) {
  const LEN = [0.95, 0.85, 0.22];
  const total = LEN[0] + LEN[1] + LEN[2];
  const geo = new THREE.CylinderGeometry(0.07, 0.105, total, 20, 30, false);
  geo.translate(0, -total / 2, 0); // вершины от 0 вниз до -total
  const pos = geo.attributes.position;
  const skinIndex = []; const skinWeight = [];
  const v = new THREE.Vector3();
  const b1 = -LEN[0]; const b2 = -(LEN[0] + LEN[1]);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const y = v.y;
    // плавные веса возле суставов — так сгиб выглядит мягко, а не «ломается»
    const blend = (y0, w) => THREE.MathUtils.clamp((y0 - y) / w + 0.5, 0, 1);
    const a = blend(b1, 0.22); const b = blend(b2, 0.12);
    if (y > b1 + 0.11) { skinIndex.push(0, 1, 0, 0); skinWeight.push(1 - a, a, 0, 0); }
    else if (y > b2 + 0.06) { skinIndex.push(0, 1, 2, 0); skinWeight.push(Math.max(0, 1 - a), a * (1 - b), a * b, 0); }
    else { skinIndex.push(1, 2, 3, 0); skinWeight.push(1 - b, b * 0.6, b * 0.4, 0); }
    // плечо в рукаве шире, к кисти — тоньше
    const t = -y / total;
    const k = 1 + (y > b1 ? 0.35 : 0) - t * 0.15;
    pos.setX(i, v.x * k); pos.setZ(i, v.z * k);
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geo.computeVertexNormals();

  const shoulder = new THREE.Bone(); const elbow = new THREE.Bone(); const wrist = new THREE.Bone(); const hand = new THREE.Bone();
  shoulder.add(elbow); elbow.add(wrist); wrist.add(hand);
  elbow.position.y = -LEN[0]; wrist.position.y = -LEN[1]; hand.position.y = -LEN[2];
  const skeleton = new THREE.Skeleton([shoulder, elbow, wrist, hand]);

  // Рукав (верхняя часть) — отдельный материал через группы
  geo.clearGroups();
  const idx = geo.index.count;
  geo.addGroup(0, idx, 0);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(shoulder); mesh.bind(skeleton);
  mesh.castShadow = true;

  // Рукав-манжета и кисть
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.125, 0.32, 20), sleeveMat);
  cuff.position.y = -0.12; cuff.castShadow = true; shoulder.add(cuff);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), mat);
  palm.scale.set(1, 0.75, 1.25); palm.castShadow = true; hand.add(palm);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.08, 4, 8), mat);
  thumb.position.set(0.09, -0.02, 0.05); thumb.rotation.z = -0.9; hand.add(thumb);
  const toolMount = new THREE.Group(); toolMount.position.set(0, -0.05, 0.02); hand.add(toolMount);
  return { mesh, bones: { shoulder, elbow, wrist, hand }, toolMount };
}

function buildTools(mats) {
  const tools = {};
  // Нож
  const knife = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.55), mats.steel);
  blade.position.z = 0.36; blade.scale.set(1, 1, 1);
  const bladeTip = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.05, 0.12, 3), mats.steel);
  bladeTip.rotation.x = Math.PI / 2; bladeTip.position.z = 0.68;
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.18, 4, 10), mats.handle);
  handle.rotation.x = Math.PI / 2; handle.position.z = 0;
  knife.add(blade, bladeTip, handle); knife.rotation.set(Math.PI / 2, 0, 0); knife.position.y = -0.05;
  tools.knife = knife;
  // Лопатка
  const spatula = new THREE.Group();
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.6, 10), mats.handle);
  sh.position.y = -0.3;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.16), mats.olive);
  head.position.y = -0.64; head.rotation.x = 0.25;
  spatula.add(sh, head); tools.spatula = spatula;
  // Венчик
  const whisk = new THREE.Group();
  const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 10), mats.handle);
  wh.position.y = -0.15; whisk.add(wh);
  for (let i = 0; i < 6; i++) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 6, 24, Math.PI), mats.steel);
    loop.rotation.y = (i / 6) * Math.PI; loop.position.y = -0.3; loop.rotation.z = Math.PI;
    whisk.add(loop);
  }
  tools.whisk = whisk;
  // Ложка
  const spoon = new THREE.Group();
  const ss = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.6, 10), mats.wood);
  ss.position.y = -0.3;
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.wood);
  bowl.scale.set(1, 0.4, 1.4); bowl.position.y = -0.63; bowl.rotation.x = Math.PI;
  spoon.add(ss, bowl); tools.spoon = spoon;
  return tools;
}

export function detectAction(text = '') {
  const t = text.toLowerCase();
  const has = (re) => re.test(t);
  if (has(/запек|духовк|выпека|в разогрет\S* духов/)) return 'bake';
  if (has(/нарез|нареж|порежь|режьте|нашинк|шинку|наруб|порубит|рубите|натр|очист|разрежь|кубик|соломк|кольцам/)) return 'chop';
  if (has(/взбе|взбив|смеша|перемеша|замес|размеша|соедин/)) return 'mix';
  if (has(/вскипят|закип|отвар|варит|варите|бланш|кипящ|сварит/)) return 'boil';
  if (has(/туш|томит|прогрей|убавьте огонь|на слабом огне|под крышкой/)) return 'simmer';
  if (has(/обжар|жарь|жарит|пожар|пассер|растоп|разогрейте сковород|на сковород|на масле/)) return 'fry';
  if (has(/остуд|постоя|настаива|охлад|холодильник|отдох|набух|подним/)) return 'rest';
  if (has(/подавай|выложите на|украс|посыпьте|полейте/)) return 'serve';
  return 'prep';
}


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
const steelBrushed = () => mat('#d8dbe0', { roughness: 0.32, metalness: 1, clearcoat: 0.2 });

function pan() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [1.0, 0], [1.08, 0.05], [1.18, 0.26], [1.15, 0.27], [1.05, 0.08], [0, 0.07]], 96), mat('#26272b', { roughness: 0.38, metalness: 0.7, clearcoat: 0.3 }));
  const bottom = mesh(lathe([[0, 0], [1.0, 0], [1.0, -0.03], [0, -0.03]], 64), steelBrushed());
  const handle = mesh(new THREE.CapsuleGeometry(0.075, 1.25, 6, 14), mat('#1b1b1d', { roughness: 0.55 }));
  handle.rotation.z = Math.PI / 2 + 0.12; handle.position.set(-1.95, 0.28, 0);
  const rivet = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 16), steelBrushed()); rivet.rotation.z = Math.PI / 2; rivet.position.set(-1.2, 0.2, 0);
  g.add(body, bottom, handle, rivet);
  return { obj: g, inner: 0.98, floor: 0.07 };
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
  return { obj: g, lid, inner: 0.96, floor: 0.06, level: 0.85 };
}
function mixingBowl() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.45, 0], [0.5, 0.04], [0.85, 0.36], [1.1, 0.78], [1.13, 0.8], [1.08, 0.8], [0.82, 0.4], [0.45, 0.09], [0, 0.09]], 96), steelBrushed()));
  return { obj: g, levelR: (y) => 0.45 + (y - 0.09) * 0.88, level: 0.42 };
}
function cuttingBoard(w, d) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); const r = 0.18;
  shape.moveTo(-w / 2 + r, -d / 2); shape.lineTo(w / 2 - r, -d / 2); shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r); shape.lineTo(w / 2, d / 2 - r); shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); shape.lineTo(-w / 2 + r, d / 2); shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); shape.lineTo(-w / 2, -d / 2 + r); shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const hole = new THREE.Path(); hole.absarc(w / 2 - 0.35, 0, 0.12, 0, Math.PI * 2, true); shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, 0.025, 0);
  const woodT = canvasTex('kboard', 512, 512, (gx, W, H) => { gx.fillStyle = C.board; gx.fillRect(0, 0, W, H); const rr = rngFrom('kb'); for (let i = 0; i < 120; i++) { const y = rr() * H; gx.strokeStyle = `rgba(110,70,35,${0.05 + rr() * 0.16})`; gx.lineWidth = 0.5 + rr() * 2.5; gx.beginPath(); gx.moveTo(0, y); for (let x = 0; x <= W; x += 20) gx.lineTo(x, y + Math.sin(x / 70 + i) * 3); gx.stroke(); } for (let i = 0; i < 40; i++) { gx.strokeStyle = 'rgba(80,50,25,.12)'; gx.lineWidth = 1; const x = rr() * W; const y = rr() * H; gx.beginPath(); gx.moveTo(x, y); gx.lineTo(x + 30 + rr() * 60, y + (rr() - 0.5) * 8); gx.stroke(); } });
  g.add(mesh(geo, mat(woodT ? '#ffffff' : C.board, { roughness: 0.6, tex: woodT || undefined })));
  return { obj: g, top: 0.17 };
}

export function createKitchen(canvas, { reducedMotion = false, recipe = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#15140f');
  scene.environment = makeEnv(renderer); scene.environmentIntensity = 0.6;
  scene.fog = new THREE.Fog('#15140f', 16, 30);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

  scene.add(new THREE.HemisphereLight('#fff4e4', '#3a3020', 0.35));
  const key = new THREE.DirectionalLight('#fff0dc', 2.3);
  key.position.set(4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6, near: 1, far: 25 }); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#c6d6ff', 0.55); rim.position.set(-6, 5, -5); scene.add(rim);
  // подсветка под шкафами — тёплые пятна на фартуке
  [-4, 0, 4].forEach((x) => { const l = new THREE.PointLight('#ffcf8a', 3, 6, 2); l.position.set(x, 3.2, -4.2); scene.add(l); });

  // Столешница из мрамора, фартук-плитка, шкафы
  const counter = mesh(new THREE.BoxGeometry(14, 0.35, 8.6), mat(marbleTex() ? '#ffffff' : '#e6e4de', { roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.2, tex: marbleTex() || undefined }));
  counter.position.set(0, -0.175, -0.2); scene.add(counter);
  const edge = mesh(new THREE.BoxGeometry(14, 0.05, 0.05), steelBrushed()); edge.position.set(0, -0.02, 4.1); scene.add(edge);
  const front = mesh(new THREE.BoxGeometry(14, 3, 0.2), mat('#2f3a2c', { roughness: 0.5, clearcoat: 0.3 })); front.position.set(0, -1.85, 4.05); scene.add(front);
  const wall = mesh(new THREE.PlaneGeometry(20, 8), mat(tileTex() ? '#ffffff' : '#ebe7dd', { roughness: 0.25, clearcoat: 0.5, tex: tileTex() || undefined }));
  wall.position.set(0, 3.6, -4.5); scene.add(wall);
  const cab = mesh(new THREE.BoxGeometry(14, 1.6, 1.6), mat('#2f3a2c', { roughness: 0.5, clearcoat: 0.3 })); cab.position.set(0, 6.8, -3.7); scene.add(cab);

  // Варочная панель (стеклокерамика) с конфоркой под плитой
  const S = STATIONS;
  const hob = mesh(new THREE.BoxGeometry(3.6, 0.05, 3.2), mat('#0d0e10', { roughness: 0.08, clearcoat: 1, metalness: 0.2 })); hob.position.set(S.hob.x, 0.025, S.hob.z); scene.add(hob);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff3a12', transparent: true, opacity: 0 });
  const hobRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.25, 64).rotateX(-Math.PI / 2), ringMat); hobRing.position.set(S.hob.x, 0.052, S.hob.z); scene.add(hobRing);
  const hobGlow = new THREE.PointLight('#ff5a1a', 0, 3); hobGlow.position.set(S.hob.x, 0.3, S.hob.z); scene.add(hobGlow);

  const PAN = pan(); PAN.obj.position.set(S.hob.x, 0.05, S.hob.z); scene.add(PAN.obj);
  const POT = pot(); POT.obj.position.set(S.hob.x, 0.05, S.hob.z); scene.add(POT.obj);
  const BOARD = cuttingBoard(S.board.w, S.board.d); BOARD.obj.position.set(S.board.x, 0, S.board.z); scene.add(BOARD.obj);
  const BOWL = mixingBowl(); BOWL.obj.position.set(S.bowl.x, 0, S.bowl.z); scene.add(BOWL.obj);
  // баночки со специями и бутылка масла у стены
  const jars = new THREE.Group(); jars.position.set(S.jars.x, 0, S.jars.z); scene.add(jars);
  [['#c4301a', -0.55], ['#e8a51a', 0], ['#3a3a28', 0.55]].forEach(([c, x]) => { const j = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 32), mat('#ffffff', { physical: true, roughness: 0.05, transmission: 0.9, thickness: 0.1, transparent: true })); j.position.set(x, 0.3, 0.25); const f = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 32), mat(c, { roughness: 0.9 })); f.position.set(x, 0.17, 0.25); const l = mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.1, 32), steelBrushed()); l.position.set(x, 0.65, 0.25); jars.add(j, f, l); });
  const bottle = mesh(lathe([[0, 0], [0.28, 0], [0.3, 0.05], [0.3, 1.0], [0.12, 1.3], [0.09, 1.6], [0.1, 1.62], [0, 1.62]], 48), mat('#b8a43a', { physical: true, roughness: 0.05, transmission: 0.7, thickness: 0.3, transparent: true })); bottle.position.set(0.1, 0, -0.45); jars.add(bottle);

  // Духовка-колонна справа за столешницей
  const oven = new THREE.Group(); oven.position.set(8.4, 0, -1.6); scene.add(oven);
  const ovenBody = mesh(new THREE.BoxGeometry(2.8, 5, 2.4), mat('#2a2c30', { roughness: 0.35, metalness: 0.6 })); ovenBody.position.y = 1.2; oven.add(ovenBody);
  const ovenGlassMat = mat('#1a130c', { roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.55 });
  const door = mesh(new THREE.PlaneGeometry(2.2, 1.6), ovenGlassMat); door.position.set(0, 1.4, 1.21); oven.add(door);
  const ovenLight = new THREE.PointLight('#ff8a2a', 0, 4, 2); ovenLight.position.set(0, 1.6, 0.4); oven.add(ovenLight);
  const ovenInside = mesh(new THREE.BoxGeometry(2.2, 1.6, 2.0), mat('#3a2a1c', { roughness: 0.8, side: THREE.BackSide, emissive: '#ff6a1a', emissiveIntensity: 0 })); ovenInside.position.set(0, 1.4, 0.15); oven.add(ovenInside);
  const handleBar = mesh(new THREE.CylinderGeometry(0.05, 0.05, 2, 16), steelBrushed()); handleBar.rotation.z = Math.PI / 2; handleBar.position.set(0, 2.35, 1.35); oven.add(handleBar);
  const trayAnchor = new THREE.Group(); trayAnchor.position.set(0, 0.75, 0.2); oven.add(trayAnchor);

  // Слои для содержимого шага
  const content = { pan: new THREE.Group(), pot: new THREE.Group(), board: new THREE.Group(), bowl: new THREE.Group(), plate: new THREE.Group(), oven: new THREE.Group() };
  PAN.obj.add(content.pan); POT.obj.add(content.pot); BOARD.obj.add(content.board); BOWL.obj.add(content.bowl); trayAnchor.add(content.oven);
  content.plate.position.set(S.plate.x, 0, S.plate.z); scene.add(content.plate);
  const browning = []; // материалы, которые румянятся по таймеру

  // Пар и пузыри
  const steamTex = canvasTex('steam', 128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const steam = []; for (let i = 0; i < 30; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.ph = Math.random(); scene.add(s); steam.push(s); }
  const bubbles = []; const bubG = new THREE.SphereGeometry(0.035, 10, 8); const bubM = mat('#ffffff', { roughness: 0.05, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 50; i++) { const b = new THREE.Mesh(bubG, bubM); b.userData.ph = Math.random(); b.userData.a = Math.random() * 6.28; b.userData.d = Math.sqrt(Math.random()) * 0.85; POT.obj.add(b); bubbles.push(b); }
  let potLiquid = null;

  // Рука
  const arm = buildArm(mat(C.skin, { roughness: 0.6, sheen: 0.4 }), mat(C.sleeve, { roughness: 0.9 }));
  const armRoot = new THREE.Group(); armRoot.add(arm.mesh); armRoot.scale.setScalar(1.45); scene.add(armRoot);
  const tools = buildTools({ steel: steelBrushed(), handle: mat('#1b1b1d', { roughness: 0.55 }), olive: mat(C.olive, { roughness: 0.5 }), wood: mat('#b8895a', { roughness: 0.6 }) });
  Object.values(tools).forEach((t) => { t.visible = false; arm.toolMount.add(t); });

  const st = { action: 'prep', progress: 0, ings: [], t0: performance.now(), raf: 0, running: false, drag: null, cam: { yaw: 0.2, pitch: 0.7, dist: 9, target: new THREE.Vector3() }, camGoal: { yaw: 0.2, pitch: 0.7, dist: 9, target: new THREE.Vector3() } };
  const rngStep = () => rngFrom(`${recipe?.id || 'r'}-${st.action}-${st.ings.join(',')}`);

  function clear(g) { while (g.children.length) g.remove(g.children[0]); }
  function addPieces(group, layout, keys, rng, { perKey = 5, scale = 1.5, browns = false, base = 0 } = {}) {
    for (const k of keys) {
      for (let i = 0; i < perKey; i++) {
        const p = piece(k, rng, scale); if (!p) break;
        const it = layout.place(p.r, p.h, { tries: 50 }); if (!it) break;
        p.obj.position.set(it.x, it.y0 + base, it.z); group.add(p.obj);
        if (browns) p.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.userData.base = o.material.color.clone(); browning.push(o.material); } });
      }
    }
  }
  const solidKeys = (keys) => keys.filter((k) => !['none', 'liquid', 'dust', 'seeds', 'herb', 'flakes', 'grated', 'drizzle', 'sauce'].includes(visualOf(k).s));

  function buildContent() {
    Object.values(content).forEach(clear); browning.length = 0;
    if (potLiquid) { POT.obj.remove(potLiquid); potLiquid = null; }
    const rng = rngStep();
    const keys = st.ings; const solids = solidKeys(keys);
    const a = st.action;
    if (a === 'chop' || a === 'prep') {
      const L = new Layout({ radius: 2, rng, shape: 'rect', halfX: S.board.w / 2 - 0.3, halfZ: S.board.d / 2 - 0.25, surface: () => BOARD.top });
      L.reserve(S.board.w / 2 - 0.35, 0, 0.2, 1); // отверстие доски
      const show = solids.slice(0, 3); // только продукты этого шага
      // первый продукт — целым куском слева (если есть форма), нарезка — справа
      addPieces(content.board, L, show, rng, { perKey: a === 'chop' ? 7 : 4, scale: 1.7 });
    }
    if (a === 'fry') {
      const L = new Layout({ radius: PAN.inner * 0.95, rng, surface: () => PAN.floor });
      const eggs = keys.includes('eggs') || keys.includes('quail_eggs');
      const list = eggs ? ['eggs'] : solids.slice(0, 3);
      addPieces(content.pan, L, list, rng, { perKey: eggs ? 2 : 7, scale: eggs ? 1.5 : 1.5, browns: !eggs });
      // масло блестит на дне
      const oil = mesh(new THREE.CircleGeometry(0.95, 48).rotateX(-Math.PI / 2), mat('#d8c060', { roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.35 })); oil.position.y = PAN.floor + 0.003; content.pan.add(oil);
    }
    if (a === 'boil' || a === 'simmer') {
      const liquidKeys = keys.filter((k) => visualOf(k).s === 'liquid' || visualOf(k).s === 'sauce');
      const col = liquidKeys.length ? visualOf(liquidKeys[0]).c : a === 'simmer' ? '#c9822f' : '#a9cad6';
      potLiquid = liquidSurface(POT.obj, POT.inner, POT.level, col, { clear: !liquidKeys.length && a === 'boil' });
      const L = new Layout({ radius: POT.inner * 0.85, rng, surface: () => POT.level - 0.04 });
      addPieces(content.pot, L, solids.slice(0, 3), rng, { perKey: 5, scale: 1.3 });
    }
    if (a === 'mix') {
      const y = BOWL.level; const R = BOWL.levelR(y);
      const blend = keys.filter((k) => ['liquid', 'dollop', 'sauce', 'drizzle'].includes(visualOf(k).s));
      const col = new THREE.Color(blend.length ? visualOf(blend[0]).c : '#f0d49a');
      if (keys.includes('flour')) col.lerp(new THREE.Color('#f4ead2'), 0.6);
      if (keys.includes('eggs')) col.lerp(new THREE.Color('#f5c94a'), 0.35);
      const batter = mesh(new THREE.CircleGeometry(R, 64).rotateX(-Math.PI / 2), mat(col.getStyle(), { roughness: 0.25, clearcoat: 0.7 }));
      batter.position.y = y; content.bowl.add(batter);
      const swirl = mesh(new THREE.TorusGeometry(R * 0.5, 0.02, 8, 64, Math.PI * 1.6).rotateX(-Math.PI / 2), mat(col.clone().multiplyScalar(0.9).getStyle(), { roughness: 0.3 })); swirl.position.y = y + 0.01; swirl.name = 'swirl'; content.bowl.add(swirl);
      const L = new Layout({ radius: R * 0.8, rng, surface: () => y });
      addPieces(content.bowl, L, solids.filter((k) => !['eggs', 'quail_eggs'].includes(k)).slice(0, 2), rng, { perKey: 4, scale: 1.2 });
    }
    if (a === 'bake' || a === 'serve' || a === 'rest') {
      if (recipe) {
        const d = buildDish(recipe);
        if (a === 'bake') { d.group.scale.setScalar(0.7); content.oven.add(d.group); }
        else content.plate.add(d.group);
      }
    }
  }

  const VIEW = {
    chop: { at: [S.board.x, 0.3, S.board.z], yaw: 0.25, pitch: 0.78, dist: 6.2, tool: 'knife' },
    prep: { at: [S.board.x - 1.2, 0.3, S.board.z], yaw: 0.15, pitch: 0.72, dist: 8.5, tool: null },
    fry: { at: [S.hob.x, 0.4, S.hob.z], yaw: 0.3, pitch: 0.8, dist: 6.3, tool: 'spatula' },
    boil: { at: [S.hob.x, 0.9, S.hob.z], yaw: 0.3, pitch: 0.72, dist: 6.6, tool: 'spoon' },
    simmer: { at: [S.hob.x, 0.9, S.hob.z], yaw: 0.3, pitch: 0.6, dist: 6.8, tool: null },
    mix: { at: [S.bowl.x, 0.5, S.bowl.z], yaw: 0.2, pitch: 0.82, dist: 6, tool: 'whisk' },
    bake: { at: [8.4, 1.4, -0.4], yaw: 0.0, pitch: 0.15, dist: 7.2, tool: null },
    rest: { at: [S.plate.x, 0.4, S.plate.z], yaw: 0.35, pitch: 0.8, dist: 5.8, tool: null },
    serve: { at: [S.plate.x, 0.4, S.plate.z], yaw: 0.35, pitch: 0.75, dist: 5.6, tool: null },
  };
  // рабочая точка инструмента над содержимым (чтобы рука не проходила сквозь еду)
  const WORK = { chop: [S.board.x + 0.2, 0.55, S.board.z], fry: [S.hob.x + 0.2, 0.55, S.hob.z], boil: [S.hob.x + 0.15, 1.15, S.hob.z], mix: [S.bowl.x, 0.75, S.bowl.z] };

  function applyLayout() {
    const a = st.action;
    PAN.obj.visible = a === 'fry';
    POT.obj.visible = a === 'boil' || a === 'simmer';
    POT.lid.visible = a === 'simmer';
    const L = VIEW[a] || VIEW.prep;
    Object.entries(tools).forEach(([k, t]) => { t.visible = k === L.tool; });
    armRoot.visible = !!L.tool && !reducedMotion;
    st.camGoal.target.set(...L.at); st.camGoal.yaw = L.yaw; st.camGoal.pitch = L.pitch; st.camGoal.dist = L.dist;
    buildContent();
  }

  const DOWN = new THREE.Vector3(0, -1, 0); const tmpQ = new THREE.Quaternion();
  const REACH = (2.02 + 0.5) * 1.45;
  function poseArm(time) {
    if (!armRoot.visible) return;
    const w = WORK[st.action]; if (!w) return;
    const target = new THREE.Vector3(...w);
    const B = arm.bones; const s = reducedMotion ? 0 : time;
    const off = new THREE.Vector3(1.0, 1.55, 0.9).normalize().multiplyScalar(REACH);
    armRoot.position.copy(target).add(off).add(new THREE.Vector3(0, Math.sin(s * 1.3) * 0.03, 0));
    armRoot.quaternion.copy(tmpQ.setFromUnitVectors(DOWN, target.clone().sub(armRoot.position).normalize()));
    B.shoulder.rotation.set(0, 0, 0.18); B.elbow.rotation.set(0, 0, -0.36); B.wrist.rotation.set(0, 0, 0.18); B.hand.rotation.set(0, 0, 0);
    if (st.action === 'chop') { const k = Math.max(0, Math.sin(s * 9)); B.shoulder.rotation.z = 0.18 + k * 0.08; B.elbow.rotation.z = -0.36 - k * 0.2; B.wrist.rotation.x = -0.25 + k * 0.35; armRoot.position.x += Math.sin(s * 1.1) * 0.25; }
    else if (st.action === 'fry') { B.shoulder.rotation.x = Math.sin(s * 2.2) * 0.12; B.elbow.rotation.z = -0.36 + Math.sin(s * 2.2 + 1) * 0.12; B.wrist.rotation.x = 0.3 + Math.sin(s * 4.4) * 0.15; }
    else if (st.action === 'mix') { B.shoulder.rotation.x = Math.cos(s * 7) * 0.08; B.shoulder.rotation.z = 0.18 + Math.sin(s * 7) * 0.08; B.hand.rotation.y = s * 7; }
    else if (st.action === 'boil') { B.shoulder.rotation.x = Math.cos(s * 1.8) * 0.1; B.shoulder.rotation.z = 0.18 + Math.sin(s * 1.8) * 0.08; }
  }

  const brown = new THREE.Color('#6a3a14');
  function update(dt, time) {
    const a = st.action; const p = st.progress;
    const heat = a === 'fry' || a === 'boil' ? 1 : a === 'simmer' ? 0.5 : 0;
    ringMat.opacity = heat * (0.55 + Math.sin(time * 3) * 0.08); hobGlow.intensity = heat * 3;
    browning.forEach((m) => { m.color.copy(m.userData.base).lerp(brown, Math.min(0.55, p * 0.6)); });
    if (a === 'fry') content.pan.children.forEach((o, i) => { if (o.userData.base === undefined) o.userData.base = o.position.y; o.position.y = o.userData.base + Math.abs(Math.sin(time * 4 + i * 1.7)) * 0.025; });
    const boiling = POT.obj.visible ? (a === 'boil' ? 1 : 0.35) : 0;
    bubbles.forEach((b) => { b.visible = boiling > 0; if (!b.visible) return; b.userData.ph = (b.userData.ph + dt * (0.5 + boiling * 1.5)) % 1; const ph = b.userData.ph; b.position.set(Math.cos(b.userData.a) * b.userData.d, POT.level + 0.01 + ph * 0.04, Math.sin(b.userData.a) * b.userData.d); b.scale.setScalar(0.4 + ph * 1.3); });
    POT.lid.position.y = 1.2 + (a === 'simmer' ? Math.abs(Math.sin(time * 5)) * 0.015 : 0);
    const sw = content.bowl.getObjectByName('swirl'); if (sw) sw.rotation.y += dt * (a === 'mix' ? 5 : 0.3);
    const baking = a === 'bake';
    ovenLight.intensity = baking ? 6 + Math.sin(time * 2) * 0.4 : 0; ovenInside.material.emissiveIntensity = baking ? 0.35 : 0;
    const steamOn = POT.obj.visible || (PAN.obj.visible && p > 0.05) || ((a === 'serve' || a === 'rest') && recipe && ['soup', 'main', 'side'].includes(recipe.cat));
    const src = POT.obj.visible ? [S.hob.x, 1.3, S.hob.z] : PAN.obj.visible ? [S.hob.x, 0.4, S.hob.z] : [S.plate.x, 0.6, S.plate.z];
    steam.forEach((s, i) => { s.userData.ph = (s.userData.ph + dt * 0.2) % 1; const ph = s.userData.ph; s.position.set(src[0] + Math.sin(i * 7.3 + time * 0.7) * 0.5 * (0.3 + ph), src[1] + ph * 3.2, src[2] + Math.cos(i * 3.1) * 0.4); s.scale.setScalar(0.5 + ph * 1.6); s.material.opacity = steamOn ? Math.sin(ph * Math.PI) * (a === 'boil' ? 0.4 : 0.22) : 0; });
    poseArm(time);
  }

  function updateCamera(dt) {
    const c = st.cam; const g = st.camGoal; const k = 1 - Math.pow(0.015, dt);
    if (!st.drag) { c.yaw += (g.yaw + (reducedMotion ? 0 : Math.sin(performance.now() / 5000) * 0.05) - c.yaw) * k; c.pitch += (g.pitch - c.pitch) * k; }
    c.dist += (g.dist * (st.zoom || 1) - c.dist) * k; c.target.lerp(g.target, k);
    camera.position.set(c.target.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, c.target.y + Math.sin(c.pitch) * c.dist, c.target.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
    camera.lookAt(c.target);
  }

  let last = performance.now();
  function frame(now) { if (!st.running) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; update(dt, (now - st.t0) / 1000); updateCamera(dt); renderer.render(scene, camera); st.raf = requestAnimationFrame(frame); }
  function resize() { const w = canvas.clientWidth || 360; const h = canvas.clientHeight || 300; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 46 : 36; camera.updateProjectionMatrix(); }
  const pts = new Map();
  const onDown = (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture?.(e.pointerId); if (pts.size === 1) st.drag = { x: e.clientX, y: e.clientY, yaw: st.cam.yaw, pitch: st.cam.pitch }; else { const [a, b] = [...pts.values()]; st.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: st.zoom || 1 }; st.drag = null; } };
  const onMove = (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (st.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; st.zoom = THREE.MathUtils.clamp(st.pinch.z * st.pinch.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), 0.5, 1.8); return; } if (!st.drag) return; st.cam.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.008; st.cam.pitch = THREE.MathUtils.clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.005, 0.1, 1.35); };
  const onUp = (e) => { pts.delete(e.pointerId); if (pts.size < 2) st.pinch = null; if (!pts.size && st.drag) { st.drag = null; st.camGoal.yaw = st.cam.yaw; st.camGoal.pitch = st.cam.pitch; } };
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
    renderOnce(time = 1) { update(0.016, time); updateCamera(1); renderer.render(scene, camera); },
    resize,
    start, stop,
    dispose() { stop(); ro.disconnect(); document.removeEventListener('visibilitychange', onVis); canvas.removeEventListener('wheel', onWheel); renderer.dispose(); },
    bones: arm.bones,
  };
}
