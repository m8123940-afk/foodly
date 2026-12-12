// 3D-кухня для режима готовки (Three.js). Всё процедурное: без загружаемых моделей и картинок.
// Рука повара — SkinnedMesh на скелете из 4 костей (плечо → локоть → запястье → кисть), анимируется по действию шага.
// Действия: chop, fry, boil, simmer, bake, mix, rest, serve, prep. Прогресс таймера (0…1) меняет степень готовности.
import * as THREE from '../vendor/three/three.min.js';

const C = {
  wood: '#b98a5a', woodDark: '#8a6238', tile: '#f3f1ea', grout: '#dcd8cc', steel: '#c9ccd1', steelDark: '#6f747c',
  pan: '#2a2c30', board: '#d9b27c', olive: '#5b7838', skin: '#e9b892', sleeve: '#f5f5f2', flame: '#5aa8ff', flameCore: '#ffffff',
};

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}
const woodTex = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = C.wood; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * h; g.strokeStyle = `rgba(90,55,25,${0.05 + Math.random() * 0.12})`; g.lineWidth = 1 + Math.random() * 3;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 70 + i) * 6 + Math.random() * 2);
    g.stroke();
  }
  for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(70,40,15,.35)'; g.lineWidth = 2; const x = (i + 1) * (w / 6); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
}, [2, 2]);
const tileTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = C.grout; g.fillRect(0, 0, w, h);
  const s = w / 4;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const off = (y % 2) * s / 2;
    const grad = g.createLinearGradient(0, y * s, 0, y * s + s);
    grad.addColorStop(0, '#fbfaf6'); grad.addColorStop(1, C.tile);
    g.fillStyle = grad; g.fillRect(x * s + off + 3, y * s + 3, s - 6, s / 2 - 3);
    g.fillRect(x * s + off - s + 3, y * s + 3, s - 6, s / 2 - 3);
    g.fillRect(x * s + 3, y * s + s / 2 + 3, s - 6, s / 2 - 6);
  }
}, [6, 3]);
const softTex = (inner = 'rgba(255,255,255,.9)', outer = 'rgba(255,255,255,0)') => canvasTex(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, inner); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, w, w);
});

const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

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

export function createKitchen(canvas, { reducedMotion = false, egg = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d211b');
  scene.fog = new THREE.Fog('#1d211b', 9, 18);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);

  // Свет: тёплый ключевой, холодный заполняющий, контровой
  scene.add(new THREE.HemisphereLight('#fff6e8', '#3a3020', 0.55));
  const key = new THREE.DirectionalLight('#fff1dc', 2.2);
  key.position.set(3, 6, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 15 }); key.shadow.bias = -0.0008; key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#b9d0ff', 0.6); rim.position.set(-4, 3, -3); scene.add(rim);

  const mats = {
    wood: new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.6, metalness: 0 }),
    steel: new THREE.MeshStandardMaterial({ color: C.steel, roughness: 0.25, metalness: 0.9 }),
    steelDark: new THREE.MeshStandardMaterial({ color: C.steelDark, roughness: 0.4, metalness: 0.8 }),
    pan: new THREE.MeshStandardMaterial({ color: C.pan, roughness: 0.45, metalness: 0.6 }),
    handle: new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.6 }),
    board: new THREE.MeshStandardMaterial({ color: C.board, roughness: 0.7 }),
    olive: new THREE.MeshStandardMaterial({ color: C.olive, roughness: 0.5 }),
    skin: new THREE.MeshStandardMaterial({ color: C.skin, roughness: 0.65 }),
    sleeve: new THREE.MeshStandardMaterial({ color: C.sleeve, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ map: tileTex(), roughness: 0.35 }),
    ceramic: new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.25 }),
    water: new THREE.MeshStandardMaterial({ color: '#9fc6d6', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.75 }),
    food: new THREE.MeshStandardMaterial({ color: '#e7c27a', roughness: 0.55 }),
    eggWhite: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.35, transmission: 0.6, transparent: true, opacity: 0.55, thickness: 0.05 }),
    yolk: new THREE.MeshPhysicalMaterial({ color: '#ffb21a', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 }),
    ovenGlass: new THREE.MeshStandardMaterial({ color: '#221a12', roughness: 0.1, metalness: 0.3, emissive: '#ff7a1a', emissiveIntensity: 0 }),
  };

  // Столешница, фартук
  const counter = new THREE.Mesh(new THREE.BoxGeometry(9, 0.25, 4.5), mats.wood);
  counter.position.y = -0.125; counter.receiveShadow = true; scene.add(counter);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), mats.tile);
  wall.position.set(0, 2.8, -2.2); wall.receiveShadow = true; scene.add(wall);

  // Плита и конфорка
  const hob = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.15, metalness: 0.4 }));
  hob.position.set(-0.6, 0.03, 0); hob.receiveShadow = true; scene.add(hob);
  const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.06, 40), mats.steelDark);
  burner.position.set(-0.6, 0.09, 0); scene.add(burner);
  // Пламя: кольцо из язычков
  const flameMat = new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = new THREE.Group(); flames.position.set(-0.6, 0.1, 0);
  const tongues = [];
  for (let i = 0; i < 22; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 8, 1, true), flameMat);
    const a = (i / 22) * Math.PI * 2; f.position.set(Math.cos(a) * 0.36, 0.065, Math.sin(a) * 0.36); f.rotation.z = Math.cos(a) * 0.15; f.rotation.x = -Math.sin(a) * 0.15;
    flames.add(f); tongues.push(f);
  }
  const flameGlow = new THREE.PointLight('#5aa8ff', 0, 2.5); flameGlow.position.set(-0.6, 0.16, 0); scene.add(flameGlow);
  scene.add(flames);

  // Сковорода
  const pan = new THREE.Group(); pan.position.set(-0.6, 0.27, 0);
  const panBody = new THREE.Mesh(lathe([[0, 0], [0.62, 0], [0.7, 0.04], [0.76, 0.16], [0.74, 0.17], [0.68, 0.06], [0, 0.04]]), mats.pan);
  panBody.castShadow = true; panBody.receiveShadow = true;
  const panHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.7, 4, 10), mats.handle);
  panHandle.rotation.z = Math.PI / 2; panHandle.position.set(1.15, 0.14, 0); panHandle.castShadow = true;
  pan.add(panBody, panHandle);
  // Еда в сковороде: «кусочки» или яйцо
  const foodBits = new THREE.Group(); foodBits.position.y = 0.06; pan.add(foodBits);
  const bitGeo = new THREE.BoxGeometry(0.12, 0.07, 0.12);
  const bits = [];
  for (let i = 0; i < 16; i++) { const b = new THREE.Mesh(bitGeo, mats.food); b.castShadow = true; const r = Math.sqrt(Math.random()) * 0.5; const a = Math.random() * Math.PI * 2; b.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r); b.rotation.y = Math.random() * 3; b.userData.base = b.position.clone(); foodBits.add(b); bits.push(b); }
  const eggGroup = new THREE.Group(); eggGroup.position.y = 0.065; pan.add(eggGroup);
  const white = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.035, 48), mats.eggWhite);
  white.scale.set(1, 1, 0.85); white.position.x = 0.05;
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), mats.yolk);
  yolk.scale.y = 0.8; yolk.position.set(0.02, 0.015, 0.02); yolk.castShadow = true;
  eggGroup.add(white, yolk);
  scene.add(pan);

  // Кастрюля с водой
  const pot = new THREE.Group(); pot.position.set(-0.6, 0.27, 0);
  const potBody = new THREE.Mesh(lathe([[0, 0], [0.58, 0], [0.6, 0.02], [0.6, 0.78], [0.64, 0.8], [0.62, 0.82], [0.56, 0.78], [0.56, 0.04], [0, 0.04]]), mats.steel);
  potBody.castShadow = true;
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.555, 40), mats.water);
  water.rotation.x = -Math.PI / 2; water.position.y = 0.62;
  const handles = [-1, 1].map((s) => { const h = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 8, 16, Math.PI), mats.steel); h.position.set(s * 0.66, 0.7, 0); h.rotation.set(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0); return h; });
  const lid = new THREE.Mesh(lathe([[0, 0.12], [0.08, 0.12], [0.1, 0.08], [0.62, 0.0], [0.62, -0.02], [0, 0.05]]), new THREE.MeshPhysicalMaterial({ color: '#dfe7ea', transmission: 0.7, roughness: 0.05, transparent: true, opacity: 0.6, thickness: 0.02 }));
  lid.position.y = 0.84;
  pot.add(potBody, water, ...handles, lid);
  const bubbles = [];
  const bubbleGeo = new THREE.SphereGeometry(0.025, 8, 6);
  const bubbleMat = new THREE.MeshStandardMaterial({ color: '#e9f6fb', roughness: 0.1, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 40; i++) { const b = new THREE.Mesh(bubbleGeo, bubbleMat); const r = Math.random() * 0.5; const a = Math.random() * 6.28; b.position.set(Math.cos(a) * r, 0.62, Math.sin(a) * r); b.userData.phase = Math.random(); pot.add(b); bubbles.push(b); }
  scene.add(pot);

  // Доска с овощем
  const board = new THREE.Group(); board.position.set(1.4, 0, 0.35); board.rotation.y = -0.25;
  const boardMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.1), mats.board);
  boardMesh.position.y = 0.04; boardMesh.castShadow = true; boardMesh.receiveShadow = true;
  board.add(boardMesh);
  const vegMat = new THREE.MeshStandardMaterial({ color: '#e5752f', roughness: 0.5 });
  const slices = [];
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.075 - i * 0.004, 0.08 - i * 0.004, 0.06, 20), vegMat); s.rotation.z = Math.PI / 2; s.position.set(-0.45 + i * 0.065, 0.16, 0); s.castShadow = true; s.userData.base = s.position.clone(); board.add(s); slices.push(s); }
  scene.add(board);

  // Миска
  const bowl = new THREE.Group(); bowl.position.set(1.35, 0, 0.3);
  const bowlMesh = new THREE.Mesh(lathe([[0, 0], [0.25, 0], [0.45, 0.12], [0.58, 0.38], [0.6, 0.4], [0.55, 0.38], [0.42, 0.14], [0, 0.04]]), mats.ceramic);
  bowlMesh.castShadow = true;
  const batter = new THREE.Mesh(new THREE.CircleGeometry(0.47, 32), new THREE.MeshStandardMaterial({ color: '#f2d38e', roughness: 0.3 }));
  batter.rotation.x = -Math.PI / 2; batter.position.y = 0.22;
  bowl.add(bowlMesh, batter); scene.add(bowl);

  // Духовка (фасад со стеклом и подсветкой)
  const oven = new THREE.Group(); oven.position.set(0, 0.95, -1.4);
  const ovenBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 0.6), mats.steelDark);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.0), mats.ovenGlass); glass.position.set(0, -0.1, 0.31);
  const ovenLight = new THREE.PointLight('#ff8a2a', 0, 3); ovenLight.position.set(0, -0.1, 0.6);
  const knobs = [-0.9, -0.5, 0.5, 0.9].map((x) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 20), mats.steel); k.rotation.x = Math.PI / 2; k.position.set(x, 0.72, 0.33); return k; });
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.3), mats.steel); tray.position.set(0, -0.25, 0.1);
  oven.add(ovenBody, glass, ovenLight, tray, ...knobs); scene.add(oven);

  // Тарелка для подачи
  const plate = new THREE.Group(); plate.position.set(0.4, 0, 0.9);
  const plateMesh = new THREE.Mesh(lathe([[0, 0], [0.5, 0], [0.62, 0.05], [0.72, 0.07], [0.7, 0.08], [0.5, 0.03], [0, 0.03]]), mats.ceramic);
  plateMesh.castShadow = true; plateMesh.receiveShadow = true;
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.food);
  dish.scale.y = 0.45; dish.position.y = 0.03; dish.castShadow = true;
  const herbs = []; for (let i = 0; i < 7; i++) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mats.olive); h.position.set((Math.random() - 0.5) * 0.35, 0.15, (Math.random() - 0.5) * 0.35); plate.add(h); herbs.push(h); }
  plate.add(plateMesh, dish); scene.add(plate);

  // Пар (спрайты)
  const steamMat = new THREE.SpriteMaterial({ map: softTex('rgba(255,255,255,.55)'), transparent: true, depthWrite: false, opacity: 0 });
  const steam = [];
  for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(steamMat.clone()); s.userData.phase = Math.random(); s.scale.setScalar(0.4); scene.add(s); steam.push(s); }

  // Рука на риге
  const arm = buildArm(mats.skin, mats.sleeve);
  const armRoot = new THREE.Group(); armRoot.add(arm.mesh); scene.add(armRoot);
  const tools = buildTools(mats);
  Object.values(tools).forEach((t) => { t.visible = false; arm.toolMount.add(t); });

  // Ярлык-подсказка в сцене не нужен: текст шага — в интерфейсе.
  const st = { action: 'prep', progress: 0, t0: performance.now(), egg, cam: { yaw: 0.35, pitch: 0.55, dist: 6.2, target: new THREE.Vector3(0, 0.3, 0) }, drag: null, raf: 0, running: false, foodColor: new THREE.Color('#e7c27a') };
  const colorRaw = new THREE.Color('#e9cf9a'); const colorDone = new THREE.Color('#9a5a24');

  const LAYOUT = {
    chop: { show: ['board'], tool: 'knife', target: [1.3, 0.2, 0.35], cam: [0.6, 0.75, 3.9] },
    fry: { show: ['pan', 'flames'], tool: 'spatula', target: [-0.55, 0.3, 0], cam: [0.25, 0.8, 4.3] },
    boil: { show: ['pot', 'flames'], tool: 'spoon', target: [-0.6, 0.75, 0], cam: [0.2, 0.7, 4.6] },
    simmer: { show: ['pot', 'flames', 'lid'], tool: null, target: [-0.6, 0.7, 0], cam: [0.2, 0.6, 4.6] },
    bake: { show: ['oven'], tool: null, target: [0, 0.9, -1.2], cam: [0.05, 0.2, 5.6] },
    mix: { show: ['bowl'], tool: 'whisk', target: [1.35, 0.3, 0.3], cam: [0.6, 0.8, 3.9] },
    rest: { show: ['plate'], tool: null, target: [0.4, 0.2, 0.9], cam: [0.3, 0.75, 4.2] },
    serve: { show: ['plate'], tool: 'spoon', target: [0.4, 0.2, 0.9], cam: [0.3, 0.8, 4.2] },
    prep: { show: ['board', 'bowl2'], tool: null, target: [0.6, 0.3, 0.3], cam: [0.4, 0.65, 5.6] },
  };
  const camTarget = { yaw: 0.35, pitch: 0.55, dist: 6.2, target: new THREE.Vector3(0, 0.3, 0) };

  function applyLayout() {
    const L = LAYOUT[st.action] || LAYOUT.prep;
    const show = new Set(L.show);
    pan.visible = show.has('pan'); pot.visible = show.has('pot'); lid.visible = show.has('lid');
    flames.visible = show.has('flames');
    board.visible = show.has('board'); bowl.visible = show.has('bowl'); plate.visible = show.has('plate') || st.action === 'prep';
    oven.visible = st.action === 'bake';
    eggGroup.visible = st.egg && st.action === 'fry'; foodBits.visible = !eggGroup.visible;
    Object.entries(tools).forEach(([k, t]) => { t.visible = k === L.tool; });
    armRoot.visible = !!L.tool && !reducedMotion;
    camTarget.target.set(...L.target);
    [camTarget.yaw, camTarget.pitch, camTarget.dist] = L.cam;
    if (st.action === 'bake') { st.cam.yaw = st.cam.yaw * 0.5; }
  }

  // Поза руки: «плечо» вне кадра сверху-справа, рука направлена на рабочую точку; суставы анимируются.
  const DOWN = new THREE.Vector3(0, -1, 0);
  const tmpV = new THREE.Vector3(); const tmpQ = new THREE.Quaternion();
  const REACH = 2.02 + 0.5; // длина руки + инструмента: кончик инструмента — в рабочей точке
  function poseArm(time) {
    const L = LAYOUT[st.action] || LAYOUT.prep;
    const target = tmpV.set(...L.target);
    const B = arm.bones;
    const s = reducedMotion ? 0 : time;
    // Плечо на дуге справа-сверху от точки работы; лёгкое «дыхание»
    const off = new THREE.Vector3(1.05, 1.5, 0.75).normalize().multiplyScalar(REACH);
    armRoot.position.copy(target).add(off).add(new THREE.Vector3(0, 0.12 + Math.sin(s * 1.3) * 0.02, 0));
    const dir = target.clone().sub(armRoot.position).normalize();
    armRoot.quaternion.copy(tmpQ.setFromUnitVectors(DOWN, dir));
    // Базовый лёгкий изгиб в локте — естественная поза
    B.shoulder.rotation.set(0, 0, 0.18); B.elbow.rotation.set(0, 0, -0.36); B.wrist.rotation.set(0, 0, 0.18); B.hand.rotation.set(0, 0, 0);
    if (st.action === 'chop') {
      const k = Math.max(0, Math.sin(s * 9)); // ритмичные удары ножом
      B.shoulder.rotation.z = 0.18 + k * 0.1; B.elbow.rotation.z = -0.36 - k * 0.22; B.wrist.rotation.x = -0.25 + k * 0.35;
      armRoot.position.x += Math.sin(s * 1.1) * 0.1;
    } else if (st.action === 'fry') {
      B.shoulder.rotation.x = Math.sin(s * 2.2) * 0.12; B.elbow.rotation.z = -0.36 + Math.sin(s * 2.2 + 1) * 0.12; B.wrist.rotation.x = 0.3 + Math.sin(s * 4.4) * 0.15;
    } else if (st.action === 'mix') {
      B.shoulder.rotation.x = Math.cos(s * 7) * 0.09; B.shoulder.rotation.z = 0.18 + Math.sin(s * 7) * 0.09; B.hand.rotation.y = s * 7;
    } else if (st.action === 'boil' || st.action === 'serve') {
      B.shoulder.rotation.x = Math.cos(s * 1.8) * 0.12; B.shoulder.rotation.z = 0.18 + Math.sin(s * 1.8) * 0.1;
    }
  }

  function update(dt, time) {
    const p = st.progress;
    // Пламя
    const heat = flames.visible ? 1 : 0;
    tongues.forEach((f, i) => { const k = 0.8 + Math.sin(time * 18 + i * 1.7) * 0.15 + Math.random() * 0.08; f.scale.set(1, k * (st.action === 'simmer' ? 0.55 : 1), 1); });
    flameGlow.intensity = heat * (st.action === 'simmer' ? 0.6 : 1.4) * (0.9 + Math.sin(time * 20) * 0.1);
    // Еда: подрумянивается по прогрессу таймера
    st.foodColor.lerpColors(colorRaw, colorDone, st.action === 'fry' ? Math.min(1, p * 0.9) : st.action === 'bake' ? p : 0.25);
    mats.food.color.copy(st.foodColor);
    if (foodBits.visible) bits.forEach((b, i) => { const j = st.action === 'fry' ? Math.abs(Math.sin(time * 3 + i)) * 0.04 : 0; b.position.y = b.userData.base.y + j; b.rotation.y += dt * (st.action === 'fry' ? 0.3 : 0); });
    // Яйцо: белок мутнеет и белеет, желток темнеет и густеет
    if (eggGroup.visible) {
      mats.eggWhite.opacity = 0.45 + p * 0.55; mats.eggWhite.transmission = 0.7 * (1 - p);
      mats.yolk.color.setHSL(0.11 - p * 0.02, 1, 0.55 - p * 0.12); mats.yolk.clearcoat = 1 - p * 0.8; yolk.scale.y = 0.8 - p * 0.2;
      white.scale.x = 1 + Math.sin(time * 9) * 0.003;
    }
    // Кипение: пузыри поднимаются, частота растёт к началу шага
    const boiling = pot.visible ? (st.action === 'boil' ? 1 : 0.35) : 0;
    bubbles.forEach((b) => { b.visible = boiling > 0; if (!b.visible) return; b.userData.phase = (b.userData.phase + dt * (0.6 + boiling * 1.4)) % 1; const ph = b.userData.phase; b.position.y = 0.6 + ph * 0.05; b.scale.setScalar(0.4 + ph * 1.2); b.material.opacity = 0.9 * (1 - ph); });
    water.position.y = 0.62 + Math.sin(time * 6) * 0.004 * boiling;
    lid.position.y = 0.84 + (st.action === 'simmer' ? Math.abs(Math.sin(time * 5)) * 0.012 : 0);
    // Пар
    const steamOn = pot.visible || (pan.visible && st.action === 'fry') || (plate.visible && (st.action === 'serve' || st.action === 'rest'));
    const src = pot.visible ? pot.position : pan.visible ? pan.position : plate.position;
    const srcY = pot.visible ? 0.9 : 0.25;
    steam.forEach((s, i) => {
      s.userData.phase = (s.userData.phase + dt * 0.22) % 1;
      const ph = s.userData.phase;
      s.position.set(src.x + Math.sin(i * 7.3 + time * 0.8) * 0.25 * (0.3 + ph), srcY + ph * 2.2, src.z + Math.cos(i * 3.1) * 0.25);
      s.scale.setScalar(0.25 + ph * 0.9);
      s.material.opacity = steamOn ? Math.sin(ph * Math.PI) * (st.action === 'boil' ? 0.45 : 0.25) : 0;
    });
    // Нарезка: кусочки разъезжаются по мере ударов
    if (board.visible) slices.forEach((sl, i) => { const k = Math.min(1, p * 1.2 + (st.action === 'chop' ? 0.2 : 0)); sl.position.x = sl.userData.base.x + (i - 4) * 0.025 * k; });
    // Миска: тесто закручивается
    if (bowl.visible) batter.rotation.z += dt * (st.action === 'mix' ? 4 : 0.2);
    // Духовка
    mats.ovenGlass.emissiveIntensity = st.action === 'bake' ? 0.5 + Math.sin(time * 2) * 0.08 : 0.02;
    ovenLight.intensity = st.action === 'bake' ? 2.2 : 0;
    // Подача: зелень «падает» на тарелку
    if (plate.visible) herbs.forEach((h, i) => { h.position.y = st.action === 'serve' ? 0.13 + Math.abs(Math.sin(time * 2 + i)) * 0.15 * (1 - p) : 0.13; });
    poseArm(time);
  }

  function updateCamera(dt) {
    const c = st.cam; const k = 1 - Math.pow(0.02, dt);
    if (!st.drag) { c.yaw += (camTarget.yaw + (reducedMotion ? 0 : Math.sin(performance.now() / 4000) * 0.06) - c.yaw) * k; c.pitch += (camTarget.pitch - c.pitch) * k; }
    c.dist += (camTarget.dist - c.dist) * k;
    c.target.lerp(camTarget.target, k);
    camera.position.set(c.target.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, c.target.y + Math.sin(c.pitch) * c.dist, c.target.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
    camera.lookAt(c.target);
  }

  let last = performance.now();
  function frame(now) {
    if (!st.running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt, (now - st.t0) / 1000);
    updateCamera(dt);
    renderer.render(scene, camera);
    st.raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = canvas.clientWidth || 360; const h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // Вращение камеры пальцем
  const onDown = (e) => { st.drag = { x: e.clientX, y: e.clientY, yaw: st.cam.yaw, pitch: st.cam.pitch }; canvas.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => { if (!st.drag) return; st.cam.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.008; st.cam.pitch = THREE.MathUtils.clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.005, 0.15, 1.2); };
  const onUp = () => { st.drag = null; setTimeout(() => { camTarget.yaw = st.cam.yaw; }, 0); };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  const onVis = () => { if (document.hidden) stop(); else start(); };
  document.addEventListener('visibilitychange', onVis);
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  function start() { if (st.running) return; st.running = true; last = performance.now(); st.raf = requestAnimationFrame(frame); }
  function stop() { st.running = false; cancelAnimationFrame(st.raf); }

  resize(); applyLayout();
  st.cam.yaw = camTarget.yaw; st.cam.pitch = camTarget.pitch; st.cam.target.copy(camTarget.target);
  start();

  return {
    setAction(action) { st.action = LAYOUT[action] ? action : 'prep'; applyLayout(); },
    setProgress(p) { st.progress = THREE.MathUtils.clamp(p, 0, 1); },
    setEgg(v) { st.egg = !!v; applyLayout(); },
    renderOnce(time = 1) { update(0.016, time); updateCamera(1); renderer.render(scene, camera); },
    start, stop,
    dispose() {
      stop(); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => { o.geometry?.dispose?.(); [].concat(o.material || []).forEach((m) => { m.map?.dispose?.(); m.dispose?.(); }); });
      renderer.dispose();
    },
    bones: arm.bones,
  };
}
