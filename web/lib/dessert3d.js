// Детальные 3D-десерты Foodly. Каждый тип строится по-своему: торты со слоями и кремом,
// тарты с волнистым бортиком, капкейки в гофрированной бумаге, эклеры, макаруны, пончики, рулеты и т. д.
// Получает ctx из food3d.buildDish (общие кирпичики и раскладка без столкновений).
import * as THREE from '../vendor/three/three.min.js';

const T = (re) => (t) => re.test(t);
/** Какой десерт строить — по названию. Порядок важен: сначала частные случаи. */
const TYPES = [
  ['tiramisu', T(/тирамису/)],
  ['dustcake', T(/сантьяго|капрезе|без муки/)],
  ['napoleon', T(/наполеон|мильфей/)],
  ['cheesecake', T(/чизкейк|творожный торт|сырник польск|польский сырник/)],
  ['brownie', T(/брауни|шоколадный фондан|фондан|блонди|ламингтон|стики тоффи/)],
  ['cupcake', T(/капкейк|маффин|кекс|мадлен|финансье/)],
  ['eclair', T(/эклер|трубочки|канноли/)],
  ['dates', T(/финики/)],
  ['jam', T(/варенье|джем$|конфитюр|дульсе/)],
  ['profiteroles', T(/профитрол/)],
  ['macaron', T(/макарон|макарун|альфахорес|дораяки|печенье-сэндвич/)],
  ['donut', T(/пончик|пышк|бунюэлос|донат|лукумадес|берлинер|баурсак|пикарон/)],
  ['syrupballs', T(/гулаб джамун|кунжутные шарики|творожные шарики|моти\b|моти$|дайфуку|тангюань/)],
  ['roll', T(/рулет|штрудел|рулетик|трдельник/)],
  ['pavlova', T(/павлова/)],
  ['meringue', T(/безе|меренг/)],
  ['tart', T(/тарт|паштел|тарталетк|лаймовый пирог|банофи|тыквенный пирог|яблочный пирог|лимонный пирог|пирог с |\bпай\b|цветаевск|корзиночк|линцер|кростат/)],
  ['crumble', T(/крамбл|клафути|запеканк|хлебный пудинг|лапшевник|штрейзел|мальва|суфле/)],
  ['brulee', T(/брюле|каталонск|пот-де-крем/)],
  ['flan', T(/флан|крем-карамель|карамельный крем/)],
  ['pannacotta', T(/панна-котт|бланманже|желе|малаби/)],
  ['glassdessert', T(/мусс|трайфл|парфе|пудинг|кисель|десерт в стакан|йогурт|фруктовый салат|сабайон|серрадур|галушк|путаниц|остров|пеламуши|шрикханд/)],
  ['bowlpudding', T(/кхир|сютлач|арроз доче|шоле-зард|рисовый|фирни|гурьевск|сумал|нишол|манго с клейким|кешкюль|ашуре|мухаллаби|кокосовом молоке/)],
  ['popsicle', T(/на палочке|эскимо/)],
  ['icecream', T(/морожен|сорбет|джелато|аффогато|пломбир|семифредо|гранит|кулфи|пинсу/)],
  ['truffles', T(/трюфел|рафаэлло|бригадейру|бейжиньо|конфет|картошка|шарики|ладду/)],
  ['bars', T(/нанаймо|пасха творожн|козинак|гозинак|халва|холва|шоколадная колбаса|пастила|мармелад|зефир|рахат|нуга|щербет|парварда/)],
  ['chakchak', T(/чак-чак|хворост|урама/)],
  ['baklava', T(/пахлав|баклав|кунафа|галактобуреко|ревани|басбус/)],
  ['waffles', T(/вафл/)],
  ['crepes', T(/блины сюзетт|блинчик|налистник|кайзершмаррн|торрихас|блинный торт/)],
  ['bakedfruit', T(/печёные яблоки|запечённые яблоки|запеченные яблоки|груши|яблоки в карамели|розочки из яблок/)],
  ['churchkhela', T(/чурчхел/)],
  ['churros', T(/чуррос/)],
  ['cookies', T(/печенье|бискотти|пряник|кульча|курабье|анзак|линцск|гусиные лапки|звёздочки|звездочки|амаретти|спекулос/)],
  ['fruitplate', T(/апельсины с корицей|фондю|фруктовый стол|сочник/)],
  ['layercake', T(/торт|медовик|бархат|гапама|пирожное|бисквит|графские/)],
];
export function dessertType(recipe) {
  const t = `${recipe.title}`.toLowerCase();
  for (const [name, test] of TYPES) if (test(t)) return name;
  return null;
}

/** Главная функция: строит десерт. Возвращает true, если тип распознан. */
export function buildDessert(ctx) {
  const type = dessertType(ctx.recipe);
  if (!type || !B[type]) return null;
  B[type](makeKit(ctx));
  return type;
}

/* ---------- Набор кирпичиков ---------- */
function makeKit(ctx) {
  const { mat, mesh, lathe, displace, canvasTex, NMAP, rng, recipe } = ctx;
  const title = recipe.title.toLowerCase();
  const R = ctx.R;
  const has = (k) => R.has(k);
  const choc = has('cocoa') || has('chocolate') || has('dark_chocolate') || /шоколад|брауни|захер|муравейник|картошка/.test(title);
  const berries = R.fruit.filter((x) => ['berry', 'strawberry'].includes(x.v.s));
  const crumbM = (c) => mat('#ffffff', { roughness: 0.85, tex: ctx.crumbTex(c) || undefined, color: ctx.HAS_DOM ? '#ffffff' : c, nmap: NMAP.crumb() || undefined, nscale: 1.2 });
  const creamM = (c = '#fbf6ea') => mat(c, { roughness: 0.35, sheen: 0.5, clearcoat: 0.15, nmap: NMAP.cream() || undefined, nscale: 0.6 });
  const glossM = (c) => mat(c, { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const crustM = (c) => mat('#ffffff', { roughness: 0.55, clearcoat: 0.3, tex: ctx.searTex(c) || undefined, color: ctx.HAS_DOM ? '#ffffff' : c });
  const cg = ctx.cg;
  const add = (o, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); ctx.root.add(o); return o; };

  /** Пыль (какао, сахарная пудра, корица) — тысячи точек, только сверху. */
  function dust(color, cx, cz, rad, y, n = 900, area = null) {
    const geo = cg('dustspeck', () => new THREE.SphereGeometry(0.006, 5, 3).scale(1, 0.4, 1));
    const im = new THREE.InstancedMesh(geo, mat(color, { roughness: 0.95 }), n); im.receiveShadow = true;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      let x; let z;
      if (area) { x = cx + (rng() - 0.5) * area[0]; z = cz + (rng() - 0.5) * area[1]; } else { const a = rng() * 6.28; const d = Math.sqrt(rng()) * rad; x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d; }
      o.position.set(x, typeof y === 'function' ? y(x, z) : y, z); o.scale.setScalar(0.6 + rng() * 1.2); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    }
    ctx.root.add(im); return im;
  }
  /** Завиток крема из кондитерского мешка: трубка по конической спирали. */
  function swirl(color, rad, height, turns = 3.2, thick = null) {
    const pts = []; const n = 120;
    for (let i = 0; i <= n; i++) { const t = i / n; const a = t * turns * Math.PI * 2; const r = rad * (1 - t * 0.92); pts.push(new THREE.Vector3(Math.cos(a) * r, t * height, Math.sin(a) * r)); }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, thick || rad * 0.32, 10);
    // звёздчатая насадка: рёбра вдоль трубки
    const p = tube.attributes.position; const nrm = tube.attributes.normal;
    for (let i = 0; i < p.count; i++) { const j = i % 11; const k = 1 + 0.18 * Math.cos(j * (Math.PI * 2 / 10) * 3); p.setXYZ(i, p.getX(i) + nrm.getX(i) * (k - 1) * 0.02, p.getY(i) + nrm.getY(i) * (k - 1) * 0.02, p.getZ(i) + nrm.getZ(i) * (k - 1) * 0.02); }
    tube.computeVertexNormals();
    const o = mesh(tube, creamM(color)); const g = new THREE.Group(); g.add(o);
    const tip = mesh(new THREE.ConeGeometry(rad * 0.25, height * 0.18, 10), creamM(color)); tip.position.y = height * 1.02; g.add(tip);
    return g;
  }
  /** Розочка крема (насадка «звезда»). */
  function rosette(color, r = 0.06) {
    const geo = cg(`ros${r}`, () => {
      const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([r * Math.sin(Math.PI * (0.05 + t * 0.95)) * (1 - t * 0.6), r * 1.1 * t]); }
      const gg = lathe(pts, 48); const p = gg.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const a = Math.atan2(z, x) + p.getY(i) * 40; const k = 1 + 0.16 * Math.cos(a * 8); p.setX(i, x * k); p.setZ(i, z * k); }
      gg.computeVertexNormals(); return gg;
    });
    return mesh(geo, creamM(color));
  }
  /** Потёки глазури по краю цилиндра радиуса rad на высоте y. */
  function drips(color, rad, y, n = 22, maxLen = 0.16) {
    const g = new THREE.Group(); const m = glossM(color);
    const cap = mesh(new THREE.CylinderGeometry(rad * 1.01, rad * 1.01, 0.035, 96), m); cap.position.y = y + 0.0175; g.add(cap);
    const ring = mesh(new THREE.TorusGeometry(rad * 1.0, 0.02, 10, 96), m); ring.rotation.x = Math.PI / 2; ring.position.y = y + 0.02; g.add(ring);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + rng() * 0.15; const len = 0.03 + rng() * maxLen;
      const d = mesh(new THREE.CapsuleGeometry(0.018 + rng() * 0.008, len, 4, 10), m);
      d.position.set(Math.cos(a) * (rad + 0.006), y - len / 2 + 0.01, Math.sin(a) * (rad + 0.006)); d.scale.set(1, 1, 0.6); d.rotation.y = -a; g.add(d);
    }
    return g;
  }
  /** Ягода/фрукт сверху (кусок из библиотеки продуктов). */
  const fruitPiece = (k, s = 0.9) => (k ? ctx.piece(k, rng, s) : null);
  /** Маленькая тарелка в стиле сервировки (если стиль есть). */
  const plate = (r = 1.1) => ctx.vessel(ctx.plate(r));
  /** Выбор украшения сверху по составу. */
  function toppings() {
    const list = [];
    berries.slice(0, 2).forEach((x) => list.push(x.k));
    R.fruit.filter((x) => !berries.includes(x)).slice(0, 1).forEach((x) => list.push(x.k));
    R.nuts.slice(0, 1).forEach((x) => list.push(x.k));
    if (!list.length && /клубни/.test(title)) list.push('strawberry');
    return list;
  }
  return { ...ctx, title, has, choc, berries, crumbM, creamM, glossM, crustM, add, dust, swirl, rosette, drips, fruitPiece, plate, toppings, cg };
}

/* ---------- Конструкторы ---------- */
const B = {};

// Многослойный торт: целый торт с вырезанным кусочком, крем по бокам, розочки, украшения
B.layercake = (K) => {
  const { title, choc } = K; const THREE_ = THREE;
  const v = K.plate(1.25);
  const red = /бархат/.test(title); const honey = /медовик|муравейник/.test(title); const carrot = /морков/.test(title);
  const bird = /птичье/.test(title); const sacher = /захер/.test(title); const milk3 = /три молока/.test(title); const gapama = /гапама/.test(title);
  const pastry = /пирожное/.test(title);
  if (gapama) return B.bakedfruit(K, 'pumpkin');
  if (pastry) return B.truffles(K, 'kartoshka');
  const sponge = red ? '#a3182a' : choc || sacher ? '#4a2a18' : honey ? '#c27e36' : carrot ? '#c98a42' : bird ? '#e8d08a' : '#e7bd70';
  const cream = choc && !red ? '#6b3d24' : bird ? '#f8f1df' : honey ? '#f4e6c8' : '#fbf7ee';
  const R0 = 0.66; const n = honey ? 7 : red || carrot ? 3 : 4; const H = 0.5;
  const cut = 0.85; const y0 = v.surface();
  const sector = (r0, h, m) => { const gg = new THREE_.CylinderGeometry(r0, r0, h, 96, 2, false, cut, Math.PI * 2 - cut); gg.translate(0, h / 2, 0); return K.mesh(gg, m); };
  const whole = new THREE_.Group(); let y = 0;
  for (let i = 0; i < n; i++) {
    const hh = H / n;
    const sp = sector(R0 * 0.985, hh * 0.7, K.crumbM(sponge)); sp.position.y = y; whole.add(sp);
    const cr = sector(R0 * 0.97, hh * 0.3, K.creamM(cream)); cr.position.y = y + hh * 0.7; whole.add(cr);
    y += hh;
  }
  // внешний слой крема (или крошка у медовика) — тонкая оболочка
  const coatC = honey ? '#c9884a' : sacher || (choc && !red) ? '#3a1f12' : cream;
  const coat = K.mesh(new THREE_.CylinderGeometry(R0, R0, H, 96, 4, true, cut, Math.PI * 2 - cut).translate(0, H / 2, 0), honey ? K.crumbM('#c9884a') : sacher ? K.glossM(coatC) : K.creamM(coatC));
  whole.add(coat);
  // разрез: видны слои (плоскости с полосами)
  const stripes = K.canvasTex(`cut-${sponge}-${cream}-${n}`, 128, 256, (g, w, h) => {
    for (let i = 0; i < n; i++) { const hh = h / n; g.fillStyle = cream; g.fillRect(0, h - (i + 1) * hh, w, hh * 0.3); g.fillStyle = sponge; g.fillRect(0, h - (i + 1) * hh + hh * 0.3, w, hh * 0.7); }
    const r = K.rng; for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * w, r() * h, 2, 2); }
  });
  [cut, 0].forEach((a) => {
    const pl = K.mesh(new THREE_.PlaneGeometry(R0, H), K.mat(stripes ? '#ffffff' : sponge, { roughness: 0.8, tex: stripes || undefined, nmap: K.NMAP.crumb() || undefined, side: THREE_.DoubleSide }));
    pl.position.set(Math.sin(a) * R0 / 2, H / 2, Math.cos(a) * R0 / 2); pl.rotation.y = a + Math.PI / 2; whole.add(pl);
  });
  // верх
  if (sacher || bird || (choc && !red)) whole.add(K.drips(sacher || bird ? '#2a140a' : '#4a2616', R0, H, 26, 0.18));
  else { const top = sector(R0, 0.02, honey ? K.crumbM('#c9884a') : K.creamM(cream)); top.position.y = H; whole.add(top); }
  whole.position.set(-0.1, y0, -0.1); K.root.add(whole);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  L.reserve(-0.1, -0.1, R0 + 0.02, H + 0.05);
  // розочки по краю
  const topY = y0 + H + (sacher || bird || (choc && !red) ? 0.035 : 0.02);
  if (!honey && !sacher) for (let i = 0; i < 12; i++) { const a = cut + 0.15 + (i / 12) * (Math.PI * 2 - cut - 0.3); const ro = K.rosette(red ? '#fbf7ee' : cream, 0.065); ro.position.set(-0.1 + Math.sin(a) * R0 * 0.82, topY, -0.1 + Math.cos(a) * R0 * 0.82); K.root.add(ro); }
  if (honey) K.dust('#a86a2e', -0.1, -0.1, R0 * 0.95, topY + 0.004, 1400);
  if (red) K.dust('#a3182a', -0.1, -0.1, R0 * 0.5, topY + 0.004, 600);
  // украшения в центре
  const T2 = new K.Layout({ radius: R0 * 0.55, rng: K.rng, surface: () => topY }); K.layouts.push(T2);
  const tops = K.toppings(); if (carrot && !tops.length) tops.push('walnuts');
  tops.slice(0, 2).forEach((k) => { for (let i = 0; i < 5; i++) { const p = K.fruitPiece(k, 0.85); if (!p) break; const it = T2.place(p.r, p.h, {}); if (!it) break; p.obj.position.set(-0.1 + it.x, it.y0, -0.1 + it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } });
  if (milk3) { const pool = K.mesh(new THREE_.CircleGeometry(1, 64).rotateX(-Math.PI / 2), K.glossM('#f6eedc')); pool.position.set(-0.1, y0 + 0.004, -0.1); K.root.add(pool); }
  // отрезанный кусочек рядом: стоит на тарелке, видны слои
  const sit = L.place(0.34, H, { tries: 300, minD: 0.55 });
  if (sit) {
    const slice = new THREE_.Group();
    const sh = new THREE_.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, R0 * 0.85, Math.PI / 2 - cut / 2, Math.PI / 2 + cut / 2, false); sh.lineTo(0, 0);
    let yy = 0;
    for (let i = 0; i < n; i++) {
      const hh = H * 0.85 / n;
      const sg = new THREE_.ExtrudeGeometry(sh, { depth: hh * 0.7, bevelEnabled: false, curveSegments: 24 }); sg.rotateX(-Math.PI / 2);
      const m1 = K.mesh(sg, K.crumbM(sponge)); m1.position.y = yy; slice.add(m1);
      const cg2 = new THREE_.ExtrudeGeometry(sh, { depth: hh * 0.3, bevelEnabled: false, curveSegments: 24 }); cg2.rotateX(-Math.PI / 2);
      const m2 = K.mesh(cg2, K.creamM(cream)); m2.position.y = yy + hh * 0.7; slice.add(m2); yy += hh;
    }
    slice.children.forEach((c) => { c.position.z += R0 * 0.45; });
    slice.position.set(sit.x, y0, sit.z); slice.rotation.y = K.rng() * 6.28; K.root.add(slice);
  }
};

// Тирамису: квадратная порция со слоями савоярди и крема, какао сверху
B.tiramisu = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const strawberry = /клубни/.test(K.title);
  const W = 0.95; const D = 0.8; const layers = [['#a8703a', 0.09], ['#f5ebd5', 0.12], ['#a8703a', 0.09], ['#f5ebd5', 0.14]];
  let y = y0;
  const sideTex = K.canvasTex(`tira${strawberry}`, 256, 256, (g, w, h) => {
    let yy = h; const tot = layers.reduce((s, l) => s + l[1], 0);
    layers.forEach(([c, t]) => { const hh = (t / tot) * h; g.fillStyle = c; g.fillRect(0, yy - hh, w, hh); if (c === '#a8703a') { g.fillStyle = 'rgba(70,35,10,.5)'; for (let i = 0; i < 6; i++) g.fillRect(i * w / 6, yy - hh, 3, hh); } yy -= hh; });
    if (strawberry) { g.fillStyle = '#d42a3a'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(16 + i * 32, h * 0.38, 10, 0, 7); g.fill(); } }
  });
  const H = layers.reduce((s, l) => s + l[1], 0);
  const body = K.mesh(new THREE.BoxGeometry(W, H, D, 2, 2, 2).translate(0, H / 2, 0), [K.mat(sideTex ? '#ffffff' : '#c9925a', { roughness: 0.6, tex: sideTex || undefined }), K.mat(sideTex ? '#ffffff' : '#c9925a', { roughness: 0.6, tex: sideTex || undefined }), K.creamM('#f5ebd5'), K.creamM('#f5ebd5'), K.mat(sideTex ? '#ffffff' : '#c9925a', { roughness: 0.6, tex: sideTex || undefined }), K.mat(sideTex ? '#ffffff' : '#c9925a', { roughness: 0.6, tex: sideTex || undefined })]);
  body.position.y = y; K.root.add(body); y += H;
  // какао-пыль сверху и немного на тарелке
  K.dust(strawberry ? '#e8d6c2' : '#4a2814', 0, 0, 0, y + 0.004, 2600, [W * 0.98, D * 0.98]);
  K.dust('#4a2814', 0, 0, 0.75, y0 + 0.003, 250);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, Math.hypot(W, D) / 2, H);
  const T2 = new K.Layout({ radius: 0.3, rng: K.rng, surface: () => y, shape: 'rect', halfX: W / 2 - 0.08, halfZ: D / 2 - 0.08 }); K.layouts.push(T2);
  if (strawberry) for (let i = 0; i < 4; i++) { const p = K.fruitPiece('strawberry', 1.1); const it = T2.place(p.r, p.h, {}); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } }
  else { const ro = K.rosette('#f5ebd5', 0.08); ro.position.set(0.2, y, 0.15); K.root.add(ro); const bean = K.mesh(new THREE.SphereGeometry(0.03, 12, 8).scale(1.3, 0.6, 1), K.glossM('#2a1408')); bean.position.set(0.2, y + 0.09, 0.15); K.root.add(bean); }
  const mint = K.fruitPiece('mint', 1.4); if (mint) { mint.obj.position.set(-0.25, y + 0.01, -0.2); K.root.add(mint.obj); }
};

// Наполеон: прямоугольный кусок, слоёные коржи, крем, крошка сверху
B.napoleon = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const W = 1.0; const D = 0.55; const n = 7; const H = 0.42;
  let y = y0;
  for (let i = 0; i < n; i++) {
    const hh = H / n;
    const crust = K.mesh(K.displace(new THREE.BoxGeometry(W, hh * 0.35, D, 12, 1, 6), 0.006, 20, i), K.crustM('#d39a52')); crust.position.y = y + hh * 0.175; K.root.add(crust);
    const cream = K.mesh(new THREE.BoxGeometry(W * 0.985, hh * 0.65, D * 0.985).translate(0, hh * 0.325, 0), K.creamM('#f8eccb')); cream.position.y = y + hh * 0.35; K.root.add(cream);
    y += hh;
  }
  K.dust('#d7a25e', 0, 0, 0, y + 0.004, 2200, [W, D]);
  K.dust('#f3ead8', 0, 0, 0, y + 0.008, 500, [W, D]);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, Math.hypot(W, D) / 2, H);
  K.toppings().slice(0, 1).forEach((k) => { for (let i = 0; i < 3; i++) { const p = K.fruitPiece(k, 1); if (!p) break; const it = L.place(p.r, p.h, { minD: 0.62 }); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } } });
};

// Чизкейк: клин со слоем песочной основы, сливочное тело, верх — ягодный соус или золотистая корочка
B.cheesecake = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const cotton = /хлопков|японск/.test(K.title); const noBake = /без выпечки/.test(K.title); const brownie = /брауни/.test(K.title);
  const ang = 0.75; const R0 = 0.85; const Hb = 0.07; const H = cotton ? 0.42 : 0.3;
  const wedge = (h, m, y, r0 = R0) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, r0, -ang / 2, ang / 2, false); sh.lineTo(0, 0); const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 32 }); g.rotateX(-Math.PI / 2); const o = K.mesh(g, m); o.position.y = y; return o; };
  const grp = new THREE.Group();
  if (!cotton) grp.add(wedge(Hb, K.crumbM(brownie ? '#3a2015' : '#b9824a'), 0));
  const body = wedge(H, K.mat(cotton ? '#f3dca0' : brownie ? '#efe3cf' : '#f6ead0', { roughness: 0.55, sheen: 0.4, nmap: K.NMAP.glaze() || undefined, nscale: 2 }), cotton ? 0 : Hb); grp.add(body);
  const topY = (cotton ? 0 : Hb) + H;
  if (cotton) grp.add(wedge(0.012, K.mat('#c98a3a', { roughness: 0.5 }), topY - 0.004, R0 * 1.001));
  else if (K.berries.length) grp.add(wedge(0.03, K.glossM(K.berries[0].v.c), topY));
  else if (!noBake) grp.add(wedge(0.01, K.mat('#e9c48c', { roughness: 0.5 }), topY - 0.004, R0 * 1.001));
  grp.rotation.y = -Math.PI / 2 + 0.5; grp.position.set(-0.35, y0, -0.05); K.root.add(grp);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0.05, -0.1, 0.45, H + 0.1);
  // ягоды рядом и сверху
  const tops = K.toppings(); const k = tops[0] || (cotton ? null : 'strawberry');
  if (k) for (let i = 0; i < 4; i++) { const p = K.fruitPiece(k, 0.9); if (!p) break; const it = L.place(p.r, p.h, { minD: 0.45 }); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } }
  if (cotton) K.dust('#ffffff', 0.05, -0.1, 0.35, y0 + topY + 0.003, 600);
  const ro = K.rosette('#fbf7ee', 0.07); ro.position.set(0.25, y0, 0.45); K.root.add(ro);
};

// Брауни / фондан: квадраты с потрескавшейся глянцевой корочкой, стопкой
B.brownie = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const fondant = /фондан/.test(K.title);
  if (fondant) {
    const cake = K.mesh(K.displace(new THREE.CylinderGeometry(0.34, 0.38, 0.4, 64, 4).translate(0, 0.2, 0), 0.008, 10), K.crumbM('#3a2014')); cake.position.y = y0; K.root.add(cake);
    const lava = K.mesh(new THREE.SphereGeometry(0.3, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.4, 0.12, 1), K.glossM('#2a1208')); lava.position.set(0.25, y0, 0.18); K.root.add(lava);
    K.dust('#ffffff', 0, 0, 0.3, y0 + 0.405, 600);
    const ic = K.fruitPiece('ice_cream', 1.0); if (ic) { ic.obj.position.set(-0.45, y0, 0.25); K.root.add(ic.obj); }
    const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, 0.4, 0.4);
    K.berries.slice(0, 1).forEach((x) => { for (let i = 0; i < 3; i++) { const p = K.fruitPiece(x.k, 0.9); const it = L.place(p.r, p.h, { minD: 0.45 }); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } } });
    return;
  }
  const cheese = /чизкейк/.test(K.title);
  const topTex = K.canvasTex(`brtop${cheese}`, 256, 256, (g, w, h) => { g.fillStyle = '#3d2216'; g.fillRect(0, 0, w, h); const r = K.rng; if (cheese) { g.strokeStyle = '#efe2c8'; g.lineWidth = 14; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(r() * w, 0); g.bezierCurveTo(r() * w, h * 0.3, r() * w, h * 0.6, r() * w, h); g.stroke(); } } g.strokeStyle = 'rgba(120,80,60,.6)'; g.lineWidth = 1.5; for (let i = 0; i < 40; i++) { g.beginPath(); let x = r() * w; let y = r() * h; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); } });
  const sq = (y, rot, s = 0.42) => {
    const b = K.mesh(K.displace(new THREE.BoxGeometry(s, 0.16, s, 6, 2, 6).translate(0, 0.08, 0), 0.006, 14), [K.crumbM('#3a2014'), K.crumbM('#3a2014'), K.mat(topTex ? '#ffffff' : '#3d2216', { roughness: 0.25, clearcoat: 0.6, tex: topTex || undefined }), K.crumbM('#3a2014'), K.crumbM('#3a2014'), K.crumbM('#3a2014')]);
    b.position.set(0, y, 0); b.rotation.y = rot; return b;
  };
  const stack = new THREE.Group(); stack.add(sq(0, 0.1), sq(0.165, 0.5), sq(0.33, -0.2, 0.4)); stack.position.set(-0.1, y0, 0); K.root.add(stack);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(-0.1, 0, 0.32, 0.5);
  const sq2 = sq(0, 0.9); sq2.position.set(0.45, y0, 0.35); K.root.add(sq2); L.reserve(0.45, 0.35, 0.3, 0.17);
  R_nuts(K, L);
};
function R_nuts(K, L) { K.R.nuts.slice(0, 1).forEach((x) => { for (let i = 0; i < 4; i++) { const p = K.fruitPiece(x.k, 1); if (!p) break; const it = L.place(p.r, p.h, { minD: 0.3 }); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } } }); }

// Капкейки/маффины/мадлен/финансье
B.cupcake = (K) => {
  if (/кекс/.test(K.title) && !/кексы|маффин|капкейк/.test(K.title)) return B.loaf(K);
  const v = K.plate(1.2); const y0 = v.surface();
  const madl = /мадлен/.test(K.title); const fin = /финансье/.test(K.title); const muffin = /маффин|кекс/.test(K.title);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (madl || fin) {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const it = L.place(0.2, 0.08, { tries: 200 }); if (!it) continue;
      let o;
      if (madl) { const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.12, 0.17, 0, Math.PI * 2); const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelSegments: 6, curveSegments: 32 }); gg.rotateX(-Math.PI / 2); const p = gg.attributes.position; for (let j = 0; j < p.count; j++) { if (p.getY(j) > 0.03) { const a = Math.atan2(p.getZ(j), p.getX(j)); p.setY(j, p.getY(j) + Math.abs(Math.sin(a * 6)) * 0.008); } } gg.computeVertexNormals(); o = K.mesh(gg, K.crustM('#e0a755')); o.position.y = 0.035; }
      else { o = K.mesh(K.displace(new THREE.BoxGeometry(0.32, 0.08, 0.16, 6, 2, 4).translate(0, 0.04, 0), 0.004, 20), K.crustM('#c98a45')); }
      const g = new THREE.Group(); g.add(o); g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.2, h: 0.1 }; K.root.add(g);
    }
    K.dust('#ffffff', 0, 0, 0.7, (x, z) => y0 + 0.11, madl ? 700 : 0);
    return;
  }
  const n = 3;
  for (let i = 0; i < n; i++) {
    const it = L.place(0.27, 0.55, { tries: 200 }); if (!it) continue;
    const g = new THREE.Group();
    // гофрированная бумажная форма
    const liner = K.lathe([[0, 0], [0.17, 0], [0.18, 0.01], [0.23, 0.2], [0.22, 0.2], [0, 0.02]], 96);
    const p = liner.attributes.position; for (let j = 0; j < p.count; j++) { const x = p.getX(j); const z = p.getZ(j); const a = Math.atan2(z, x); const k = 1 + 0.035 * Math.cos(a * 36); p.setX(j, x * k); p.setZ(j, z * k); } liner.computeVertexNormals();
    const linerC = ['#e9a3b0', '#a7cde0', '#f2d06b', '#b7dbb0', '#f4f0e6'][Math.floor(K.rng() * 5)];
    g.add(K.mesh(liner, K.mat(linerC, { roughness: 0.7, side: THREE.DoubleSide, sheen: 0.4 })));
    const cake = K.mesh(K.displace(new THREE.SphereGeometry(0.235, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, muffin ? 0.75 : 0.45, 1), 0.012, 12), K.crustM(K.choc ? '#4a2a18' : '#d79a4e')); cake.position.y = 0.19; g.add(cake);
    if (!muffin) { const fr = K.swirl(K.choc ? '#6b3d24' : K.berries.length ? '#f4c6cf' : '#fbf6ea', 0.17, 0.2, 3, 0.055); fr.position.y = 0.25; g.add(fr); const top = K.berries[0] ? K.fruitPiece(K.berries[0].k, 0.7) : null; if (top) { top.obj.position.y = 0.5; g.add(top.obj); } }
    else { for (let j = 0; j < 10; j++) { const a = K.rng() * 6.28; const d = K.rng() * 0.15; const chip = K.mesh(new THREE.SphereGeometry(0.018, 8, 6).scale(1, 0.7, 1), K.glossM(K.choc ? '#2a1408' : K.berries[0] ? K.berries[0].v.c : '#3a2014')); chip.position.set(Math.cos(a) * d, 0.19 + 0.17 * 0.75 * Math.sqrt(1 - (d / 0.24) ** 2), Math.sin(a) * d); g.add(chip); } }
    // посыпка
    if (!muffin) for (let j = 0; j < 30; j++) { const a = K.rng() * 6.28; const d = 0.05 + K.rng() * 0.12; const sp = K.mesh(K.cg('sprk', () => new THREE.CapsuleGeometry(0.006, 0.025, 2, 6)), K.mat(['#e84a5f', '#f6c84c', '#4ab3e8', '#7ad06a', '#ffffff'][j % 5], { roughness: 0.4, clearcoat: 0.6 })); sp.position.set(Math.cos(a) * d, 0.27 + (0.17 - d) * 0.9, Math.sin(a) * d); sp.rotation.set(K.rng() * 3, K.rng() * 3, K.rng() * 3); g.add(sp); }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.27, h: 0.55 }; K.root.add(g);
  }
};

// Эклеры: вытянутое заварное тесто с шоколадной глазурью
B.eclair = (K) => {
  if (/трубочк|канноли/.test(K.title)) return B.cannoli(K);
  const v = K.plate(1.2); const y0 = v.surface();
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  for (let i = 0; i < 3; i++) {
    const it = L.place(0.36, 0.2, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group();
    const body = K.mesh(K.displace((() => { const gg = new THREE.CapsuleGeometry(0.09, 0.42, 10, 24); gg.rotateZ(Math.PI / 2); gg.scale(1, 0.8, 1); return gg; })(), 0.008, 14), K.crustM('#d79a4e')); body.position.y = 0.075; g.add(body);
    const glaze = K.mesh((() => { const gg = new THREE.CapsuleGeometry(0.092, 0.42, 10, 24, 0, Math.PI); gg.rotateZ(Math.PI / 2); gg.rotateX(-Math.PI / 2); gg.scale(1, 0.8, 1); return gg; })(), K.glossM(K.choc || true ? '#2e160a' : '#fbf6ea')); glaze.position.y = 0.078; g.add(glaze);
    for (let j = 0; j < 7; j++) { const s = K.mesh(new THREE.BoxGeometry(0.008, 0.004, 0.05), K.mat('#f4eede')); s.position.set(-0.2 + j * 0.065, 0.155, 0); s.rotation.y = 0.6; g.add(s); }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.36, h: 0.16 }; K.root.add(g);
  }
};
// Профитроли: горка шариков заварного теста под шоколадным соусом
B.profiteroles = (K) => {
  const v = K.plate(1.2); const y0 = v.surface();
  const pos = [[0, 0, 0], [0.2, 0, 0.05], [-0.18, 0, 0.1], [0.05, 0, -0.2], [-0.05, 0, 0.22], [0.22, 0, -0.18], [-0.22, 0, -0.14], [0.02, 0.15, 0.02], [0.12, 0.14, -0.08], [-0.1, 0.14, 0.06], [0.02, 0.27, -0.01]];
  pos.forEach(([x, y, z], i) => { const b = K.mesh(K.displace(new THREE.SphereGeometry(0.11, 24, 16), 0.012, 12, i), K.crustM('#d39448')); b.scale.y = 0.85; b.position.set(x, y0 + 0.09 + y, z); K.root.add(b); });
  const sauce = K.mesh(K.displace(new THREE.SphereGeometry(0.33, 32, 16, 0, 6.29, 0, Math.PI / 2).scale(1, 0.75, 1), 0.02, 8), K.glossM('#2a1208')); sauce.position.set(0, y0 + 0.12, 0); K.root.add(sauce);
  K.root.add(Object.assign(K.drips('#2a1208', 0.3, y0 + 0.1, 14, 0.08), {}));
  K.dust('#ffffff', 0, 0, 0.3, y0 + 0.42, 300);
  const L = new K.Layout({ radius: 1, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, 0.38, 0.45);
};

// Макаруны / альфахорес / дораяки: два диска и начинка
B.macaron = (K) => {
  const v = K.plate(1.2); const y0 = v.surface();
  const alf = /альфахор/.test(K.title); const dora = /дораяк/.test(K.title);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  const cols = alf ? ['#efd3a0'] : dora ? ['#b8702e'] : ['#f2b8c6', '#b9dfc9', '#f6dc86', '#c9b8e8', '#a7774f', '#f7f2e8'];
  const n = dora ? 3 : alf ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const it = L.place(dora ? 0.3 : 0.16, 0.14, { tries: 200 }); if (!it) continue;
    const g = new THREE.Group(); const c = cols[i % cols.length]; const r0 = dora ? 0.27 : alf ? 0.15 : 0.13;
    const shell = (top) => { const gg = new THREE.SphereGeometry(r0, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2); gg.scale(1, dora ? 0.22 : 0.33, 1); if (!top) gg.rotateX(Math.PI); const o = K.mesh(gg, dora ? K.crustM(c) : K.mat(c, { roughness: 0.45, sheen: 0.3 })); return o; };
    const bot = shell(false); bot.position.y = r0 * 0.33 + 0.005; g.add(bot);
    if (!dora) { const feet = K.mesh(K.displace(new THREE.CylinderGeometry(r0 * 0.98, r0 * 0.98, 0.02, 40, 1), 0.006, 60), K.mat(c, { roughness: 0.8 })); feet.position.y = r0 * 0.33 + 0.012; g.add(feet); }
    const fill = K.mesh(new THREE.CylinderGeometry(r0 * 0.9, r0 * 0.9, dora ? 0.05 : 0.04, 40), dora ? K.mat('#4a1e1a', { roughness: 0.6 }) : K.creamM(alf ? '#a8662e' : '#fbf3e6')); fill.position.y = r0 * 0.33 + 0.035; g.add(fill);
    const top = shell(true); top.position.y = r0 * 0.33 + 0.055; g.add(top);
    if (alf) { for (let j = 0; j < 60; j++) { const a = K.rng() * 6.28; const cc = K.mesh(K.cg('coco', () => new THREE.BoxGeometry(0.012, 0.004, 0.02)), K.mat('#fbfaf5')); cc.position.set(Math.cos(a) * r0 * 0.92, r0 * 0.33 + 0.035 + (K.rng() - 0.5) * 0.03, Math.sin(a) * r0 * 0.92); cc.rotation.set(K.rng() * 3, K.rng() * 3, 0); g.add(cc); } }
    g.position.set(it.x, it.y0, it.z); g.rotation.set(0, K.rng() * 6.28, 0); g.userData = { loose: true, r: r0 + 0.02, h: r0 * 0.9 + 0.06 }; K.root.add(g);
  }
  if (alf) K.dust('#ffffff', 0, 0, 0.6, y0 + 0.13, 400);
};

// Пончики, пышки, бунюэлос, лукумадес
B.donut = (K) => {
  const v = K.plate(1.2); const y0 = v.surface();
  const balls = /лукумадес|бунюэлос/.test(K.title); const pyshki = /пышк/.test(K.title);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  const glazeCols = K.choc ? ['#3a1d10'] : ['#f3a6b8', '#fbf6ea', '#3a1d10', '#f6d36b'];
  const n = balls ? 9 : 4;
  for (let i = 0; i < n; i++) {
    const it = L.place(balls ? 0.12 : 0.27, 0.2, { tries: 200 }); if (!it) continue;
    const g = new THREE.Group();
    if (balls) { const b = K.mesh(K.displace(new THREE.SphereGeometry(0.1, 24, 16), 0.014, 10, i), K.mat('#ffffff', { roughness: 0.25, clearcoat: 1, tex: K.searTex('#c27a2a') || undefined })); b.position.y = 0.09; g.add(b); }
    else {
      const dough = K.mesh(K.displace(new THREE.TorusGeometry(0.17, 0.09, 24, 48), 0.008, 10, i), K.crustM('#d8913f')); dough.rotation.x = Math.PI / 2; dough.scale.z = 0.85; dough.position.y = 0.08; g.add(dough);
      if (pyshki) { /* только пудра */ } else {
        const gl = K.mesh(new THREE.TorusGeometry(0.17, 0.094, 24, 48, Math.PI * 2), K.glossM(glazeCols[i % glazeCols.length])); gl.rotation.x = Math.PI / 2; gl.scale.set(1, 1, 0.5); gl.position.y = 0.11; g.add(gl);
        for (let j = 0; j < 40; j++) { const a = K.rng() * 6.28; const d = 0.12 + K.rng() * 0.1; const sp = K.mesh(K.cg('sprk', () => new THREE.CapsuleGeometry(0.006, 0.025, 2, 6)), K.mat(['#e84a5f', '#f6c84c', '#4ab3e8', '#7ad06a', '#ffffff'][j % 5], { roughness: 0.4, clearcoat: 0.6 })); sp.position.set(Math.cos(a) * d, 0.16, Math.sin(a) * d); sp.rotation.set(Math.PI / 2, 0, K.rng() * 6); g.add(sp); }
      }
    }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: balls ? 0.12 : 0.27, h: 0.2 }; K.root.add(g);
  }
  if (balls) { const honey = K.mesh(K.displace(new THREE.CircleGeometry(0.55, 48).rotateX(-Math.PI / 2), 0.004, 6), K.glossM('#d9901e')); honey.position.y = y0 + 0.004; K.root.add(honey); }
  if (pyshki || balls) K.dust(balls ? '#a86a2e' : '#ffffff', 0, 0, 0.7, (x, z) => y0 + 0.19, 900);
};
B.syrupballs = (K) => {
  const sesame = /кунжут/.test(K.title); const curd = /творожн/.test(K.title);
  const v = K.vessel(sesame || curd ? K.plate(1.15) : K.bowl(0.85, 0.42)); const y0 = sesame || curd ? v.surface() : 0.2;
  if (!sesame && !curd) { const syrup = K.mesh(new THREE.CircleGeometry(v.innerAt(0.25), 64).rotateX(-Math.PI / 2), K.glossM('#b8621a')); syrup.position.y = 0.25; K.root.add(syrup); }
  const L = new K.Layout({ radius: (sesame || curd ? v.radius * 1.2 : v.innerAt(0.25) * 0.8), rng: K.rng, surface: () => y0 }); K.layouts.push(L);
  for (let i = 0; i < 6; i++) {
    const it = L.place(0.13, 0.24, { tries: 200 }); if (!it) continue;
    const b = K.mesh(K.displace(new THREE.SphereGeometry(0.12, 28, 18), 0.006, 9, i), sesame ? K.crustM('#d39a4a') : K.mat(curd ? '#e2a85a' : '#7a3412', { roughness: 0.2, clearcoat: 1 }));
    b.position.set(it.x, it.y0 + 0.11, it.z); K.root.add(b);
    if (sesame) for (let j = 0; j < 70; j++) { const s = K.mesh(K.cg('ses', () => new THREE.SphereGeometry(0.01, 6, 4).scale(1.6, 0.6, 1)), K.mat('#f4e6c0')); const d = new THREE.Vector3(K.rng() - 0.5, K.rng() - 0.3, K.rng() - 0.5).normalize().multiplyScalar(0.12); s.position.copy(b.position).add(d); s.lookAt(b.position); K.root.add(s); }
  }
  if (curd) K.dust('#ffffff', 0, 0, 0.6, y0 + 0.24, 700);
  if (/гулаб/.test(K.title)) K.R.nuts.slice(0, 1).forEach(() => K.dust('#8bb05a', 0, 0, 0.4, 0.27, 200));
};

// Рулет / штрудель: «бревно» со спиралью на срезе
B.roll = (K) => {
  const v = K.plate(1.25); const y0 = v.surface();
  const strudel = /штрудел/.test(K.title);
  const outer = strudel ? '#e0a555' : K.choc ? '#4a2a18' : '#e8b768'; const fill = strudel ? '#d6a04a' : K.berries[0] ? K.berries[0].v.c : K.choc ? '#f4eadb' : '#fbf6ea';
  const r0 = 0.24; const len = 1.0;
  const log = K.mesh(K.displace((() => { const gg = new THREE.CylinderGeometry(r0, r0, len, 48, 8, true); gg.rotateZ(Math.PI / 2); return gg; })(), 0.008, 10), strudel ? K.crustM(outer) : K.crumbM(outer));
  log.position.set(-0.1, y0 + r0 * 0.95, 0); log.scale.y = 0.92; K.root.add(log);
  const spiral = K.canvasTex(`spiral-${outer}-${fill}`, 256, 256, (g, w, h) => { g.fillStyle = outer; g.fillRect(0, 0, w, h); g.strokeStyle = fill; g.lineWidth = strudel ? 9 : 14; g.beginPath(); for (let a = 0; a < Math.PI * 7; a += 0.05) { const rr = 4 + a * 5.4; g.lineTo(w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr); } g.stroke(); if (strudel) { g.fillStyle = '#c98a3a'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(w / 2 + (Math.random() - 0.5) * 160, h / 2 + (Math.random() - 0.5) * 160, 5, 0, 7); g.fill(); } } });
  [-1, 1].forEach((s) => { const cap = K.mesh(new THREE.CircleGeometry(r0, 48), K.mat(spiral ? '#ffffff' : fill, { roughness: 0.6, tex: spiral || undefined, nmap: K.NMAP.crumb() || undefined })); cap.rotation.y = s * Math.PI / 2; cap.position.set(-0.1 + s * len / 2, y0 + r0 * 0.95, 0); cap.scale.y = 0.92; K.root.add(cap); });
  // отрезанный кусок
  const sl = K.mesh(new THREE.CylinderGeometry(r0, r0, 0.14, 48), [K.crumbM(outer), K.mat(spiral ? '#ffffff' : fill, { roughness: 0.6, tex: spiral || undefined }), K.mat(spiral ? '#ffffff' : fill, { roughness: 0.6, tex: spiral || undefined })]);
  sl.position.set(0.6, y0 + 0.07, 0.5); K.root.add(sl);
  if (strudel) K.dust('#ffffff', -0.1, 0, 0, (x, z) => y0 + r0 * 1.85, 1600, [len, 0.32]);
  const L = new K.Layout({ radius: 1.05, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(-0.1, 0, 0.55, 0.5); L.reserve(0.6, 0.5, 0.25, 0.15);
  if (strudel) { const ic = K.fruitPiece('ice_cream', 0.9); if (ic) { const it = L.place(ic.r, ic.h, { minD: 0.5 }); if (it) { ic.obj.position.set(it.x, it.y0, it.z); K.root.add(ic.obj); } } }
  K.toppings().slice(0, 1).forEach((k) => { for (let i = 0; i < 3; i++) { const p = K.fruitPiece(k, 0.9); if (!p) break; const it = L.place(p.r, p.h, { minD: 0.5 }); if (it) { p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); } } });
};

// Павлова: гнездо из безе, взбитые сливки, ягоды
B.pavlova = (K) => {
  const v = K.plate(1.25); const y0 = v.surface();
  const nest = K.lathe([[0, 0], [0.5, 0], [0.62, 0.06], [0.66, 0.2], [0.62, 0.28], [0.52, 0.3], [0.45, 0.22], [0.3, 0.18], [0, 0.18]], 96);
  const p = nest.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 + 0.04 * Math.sin(a * 14) + 0.02 * Math.sin(a * 31); p.setX(i, x * k); p.setZ(i, z * k); if (p.getY(i) > 0.25) p.setY(i, p.getY(i) + Math.abs(Math.sin(a * 9)) * 0.06); } nest.computeVertexNormals();
  const m = K.mesh(nest, K.mat('#fbf3e2', { roughness: 0.75, sheen: 0.5, nmap: K.NMAP.crust() || undefined, nscale: 0.5 })); m.position.y = y0; K.root.add(m);
  const cream = K.mesh(K.displace(new THREE.SphereGeometry(0.46, 40, 16, 0, 6.29, 0, Math.PI / 2).scale(1, 0.38, 1), 0.025, 7), K.creamM('#fffaf0')); cream.position.y = y0 + 0.17; K.root.add(cream);
  const T2 = new K.Layout({ radius: 0.42, rng: K.rng, surface: () => y0 + 0.3 }); K.layouts.push(T2);
  const ks = K.berries.length ? K.berries.map((x) => x.k) : ['strawberry', 'blueberry'];
  for (let i = 0; i < 14; i++) { const k = ks[i % ks.length]; const pp = K.fruitPiece(k, 0.85); if (!pp) continue; const it = T2.place(pp.r, pp.h, {}); if (!it) continue; const d = Math.hypot(it.x, it.z); pp.obj.position.set(it.x, y0 + 0.17 + 0.17 * Math.sqrt(Math.max(0, 1 - (d / 0.46) ** 2)), it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h }; K.root.add(pp.obj); }
  const mint = K.fruitPiece('mint', 1.3); if (mint) { mint.obj.position.set(0.05, y0 + 0.36, 0.02); K.root.add(mint.obj); }
  const L = new K.Layout({ radius: 1, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, 0.7, 0.4);
};
// Безе: «поцелуйчики» со спиральными гребнями
B.meringue = (K) => {
  const v = K.plate(1.2);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  const cols = ['#fbf6ec', '#f6d3dc', '#dcefe3', '#fbf6ec'];
  for (let i = 0; i < 9; i++) { const it = L.place(0.13, 0.22, { tries: 200 }); if (!it) continue; const s = K.swirl(cols[i % cols.length], 0.12, 0.16, 2.2, 0.05); s.scale.setScalar(0.95); s.position.set(it.x, it.y0 + 0.03, it.z); s.rotation.y = K.rng() * 6.28; s.userData = { loose: true, r: 0.13, h: 0.22 }; K.root.add(s); }
};

// Тарт: волнистый бортик из песочного теста + начинка
B.tart = (K) => {
  const v = K.plate(1.25); const y0 = v.surface();
  const small = /паштел|тарталетк|китайск/.test(K.title);
  const t = K.title;
  const fillKind = /линцер|кростат|вишн|пай/.test(t) ? 'jam' : /лимон|лайм/.test(t) ? 'lemon' : /тыкв/.test(t) ? 'pumpkin' : /банофи/.test(t) ? 'banoffee' : /татен|яблоч/.test(t) ? 'apple' : /паштел|китайск|яичн/.test(t) ? 'custard' : K.berries.length ? 'berry' : 'custard';
  const shell = (R, H) => {
    const g = K.lathe([[0, 0], [R * 0.95, 0], [R, 0.02], [R * 1.02, H], [R * 0.93, H + 0.01], [R * 0.9, 0.06], [0, 0.05]], 128);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const a = Math.atan2(z, x); const d = Math.hypot(x, z); if (d > R * 0.85) { const k = 1 + 0.035 * Math.abs(Math.sin(a * 18)); p.setX(i, x * k); p.setZ(i, z * k); } } g.computeVertexNormals();
    return K.mesh(g, K.crustM('#d59a4f'));
  };
  const filling = (R, H, o) => {
    const g = new THREE.Group();
    const col = { lemon: '#f6d23a', pumpkin: '#d9782a', banoffee: '#b8752e', apple: '#c87a2a', custard: '#f4c34a', berry: '#f6ead0', jam: '#8e1424' }[fillKind];
    const surf = K.mesh(K.displace(new THREE.CircleGeometry(R * 0.92, 64).rotateX(-Math.PI / 2), 0.002, 8), K.mat(col, { roughness: fillKind === 'lemon' ? 0.12 : 0.4, clearcoat: fillKind === 'lemon' ? 1 : 0.4 })); surf.position.y = H * 0.85; g.add(surf);
    if (fillKind === 'custard') { // подпалины, как у паштел-де-ната
      for (let i = 0; i < 9; i++) { const a = o.rng() * 6.28; const d = o.rng() * R * 0.6; const b = K.mesh(new THREE.CircleGeometry(R * (0.08 + o.rng() * 0.12), 24).rotateX(-Math.PI / 2), K.mat('#4a2410', { roughness: 0.6, transparent: true, opacity: 0.65 })); b.position.set(Math.cos(a) * d, H * 0.85 + 0.002, Math.sin(a) * d); g.add(b); }
    }
    if (fillKind === 'jam') { // решётка из полосок теста
      for (const rot of [0.35, 0.35 + Math.PI / 2]) for (let i = -3; i <= 3; i++) { const len = 2 * Math.sqrt(Math.max(0.01, (R * 0.92) ** 2 - (i * R * 0.24) ** 2)); const st = K.mesh(K.displace(new THREE.BoxGeometry(len, 0.03, 0.07, 12, 1, 2), 0.004, 20), K.crustM('#d79a4f')); st.position.set(0, H * 0.86 + 0.02 + (rot > 1 ? 0.015 : 0), 0); const pv = new THREE.Group(); pv.rotation.y = rot; st.position.z = i * R * 0.24; pv.add(st); g.add(pv); }
      K.dust('#ffffff', 0, 0, R * 0.8, y0 + H * 0.86 + 0.06, 300);
    }
    if (fillKind === 'apple') { for (let ring = 0; ring < 3; ring++) { const n = 10 + ring * 5; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; const d = R * (0.25 + ring * 0.26); const sl = K.mesh(K.cg('apsl', () => { const gg = new THREE.CylinderGeometry(0.12, 0.12, 0.02, 24, 1, false, 0, Math.PI); gg.rotateX(Math.PI / 2); return gg; }), K.glossM('#d18a2e')); sl.position.set(Math.cos(a) * d, H * 0.86 + 0.01, Math.sin(a) * d); sl.rotation.set(-0.3, -a, 0); sl.scale.setScalar(R / 0.55); g.add(sl); } } }
    if (fillKind === 'banoffee' || fillKind === 'pumpkin' || fillKind === 'lemon') { const n = fillKind === 'banoffee' ? 1 : 7; for (let i = 0; i < n; i++) { const ro = fillKind === 'banoffee' ? K.mesh(K.displace(new THREE.SphereGeometry(R * 0.7, 40, 12, 0, 6.29, 0, Math.PI / 2).scale(1, 0.4, 1), 0.02, 8), K.creamM()) : K.rosette('#fbf7ee', 0.06); const a = (i / n) * 6.28; ro.position.set(n > 1 ? Math.cos(a) * R * 0.65 : 0, H * 0.85, n > 1 ? Math.sin(a) * R * 0.65 : 0); g.add(ro); } if (fillKind === 'banoffee') { for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; const sl = K.fruitPiece('banana', 0.9); if (sl) { sl.obj.position.set(Math.cos(a) * R * 0.75, H * 0.86, Math.sin(a) * R * 0.75); g.add(sl.obj); } } K.dust('#4a2814', 0, 0, R * 0.5, y0 + H * 0.85 + 0.28 * R, 400); } if (fillKind === 'lemon') { const z = K.fruitPiece('lemon', 0.9); if (z) { z.obj.position.set(0, H * 0.86, 0); g.add(z.obj); } } }
    if (fillKind === 'berry') { const T2 = new K.Layout({ radius: R * 0.85, rng: o.rng, surface: () => H * 0.85 }); for (let i = 0; i < (small ? 4 : 16); i++) { const k = K.berries[i % K.berries.length].k; const pp = K.fruitPiece(k, small ? 0.6 : 0.85); if (!pp) continue; const it = T2.place(pp.r, pp.h, {}); if (!it) continue; pp.obj.position.set(it.x, it.y0, it.z); g.add(pp.obj); } }
    return g;
  };
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (small) {
    for (let i = 0; i < 4; i++) { const it = L.place(0.24, 0.12, { tries: 200 }); if (!it) continue; const g = new THREE.Group(); g.add(shell(0.21, 0.11)); g.add(filling(0.21, 0.11, { rng: K.rng })); g.position.set(it.x, it.y0, it.z); g.userData = { loose: true, r: 0.24, h: 0.14 }; K.root.add(g); }
    if (/паштел/.test(t)) K.dust('#8a5230', 0, 0, 0.6, y0 + 0.11, 300);
  } else {
    const g = new THREE.Group(); g.add(shell(0.72, 0.16)); g.add(filling(0.72, 0.16, { rng: K.rng })); g.position.y = y0; K.root.add(g); L.reserve(0, 0, 0.76, 0.3);
  }
};

// Крамбл, клафути, запеканки: в керамической форме
B.crumble = (K) => {
  const v = K.vessel(K.bowl(0.95, 0.32)); const lvl = 0.25;
  const clafouti = /клафути/.test(K.title); const casserole = /запеканк|лапшевник|пудинг/.test(K.title);
  const top = K.mesh(K.displace(new THREE.CircleGeometry(v.innerAt(lvl), 72).rotateX(-Math.PI / 2), 0.012, 9), clafouti || casserole ? K.crustM(casserole ? '#e2a95a' : '#e7b469') : K.crumbM('#c98a45')); top.position.y = lvl; K.root.add(top);
  const L = new K.Layout({ radius: v.innerAt(lvl) * 0.85, rng: K.rng, surface: () => lvl }); K.layouts.push(L); L.liquid = true;
  if (!casserole) { const k = K.berries[0]?.k || K.R.fruit[0]?.k || (clafouti ? 'cherry' : 'apple'); for (let i = 0; i < (clafouti ? 12 : 6); i++) { const pp = K.fruitPiece(k, 0.7); if (!pp) break; const it = L.place(pp.r, pp.h, {}); if (!it) break; pp.obj.position.set(it.x, it.y0 - pp.h * 0.4, it.z); K.root.add(pp.obj); } }
  if (!casserole) for (let i = 0; i < 60; i++) { const it = L.place(0.03, 0.03, { tries: 4, layer: 2 }); if (!it) continue; const c = K.mesh(K.cg('crumbit', () => K.displace(new THREE.IcosahedronGeometry(0.03, 1), 0.01, 40)), K.crumbM('#c27e3c')); c.position.set(it.x, lvl + 0.01, it.z); K.root.add(c); }
  K.dust('#ffffff', 0, 0, v.innerAt(lvl) * 0.6, lvl + 0.03, clafouti ? 800 : 200);
  const ic = !clafouti && !casserole ? K.fruitPiece('ice_cream', 0.85) : null; if (ic) { ic.obj.position.set(0.1, lvl, 0.05); K.root.add(ic.obj); }
  if (casserole) { const d = K.fruitPiece('sour_cream', 1.3); if (d) { d.obj.position.set(0, lvl, 0); K.root.add(d.obj); } }
};

// Крем-брюле: рамекин, карамельная корочка с бликами
B.brulee = (K) => {
  const v = K.plate(0.95); const y0 = v.surface();
  const ram = K.mesh(K.lathe([[0, 0], [0.42, 0], [0.44, 0.02], [0.45, 0.3], [0.43, 0.31], [0.41, 0.04], [0, 0.04]], 96), K.mat('#f8f6f0', { roughness: 0.15, clearcoat: 0.9 }));
  const p = ram.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); if (Math.hypot(x, z) > 0.43 && p.getY(i) > 0.03 && p.getY(i) < 0.3) { const a = Math.atan2(z, x); const k = 1 + 0.02 * Math.abs(Math.sin(a * 20)); p.setX(i, x * k); p.setZ(i, z * k); } } ram.geometry.computeVertexNormals();
  ram.position.y = y0; K.root.add(ram);
  const caramel = K.canvasTex('brulee', 256, 256, (g, w, h) => { g.fillStyle = '#d58a2e'; g.fillRect(0, 0, w, h); const r = K.rng; for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${90 + r() * 40},${40 + r() * 20},10,${0.08 + r() * 0.25})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 9, 0, 7); g.fill(); } g.strokeStyle = 'rgba(255,230,170,.5)'; g.lineWidth = 2; for (let i = 0; i < 10; i++) { g.beginPath(); let x = r() * w; let y = r() * h; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); } });
  const top = K.mesh(new THREE.CircleGeometry(0.405, 64).rotateX(-Math.PI / 2), K.mat(caramel ? '#ffffff' : '#c47a2a', { roughness: 0.05, clearcoat: 1, tex: caramel || undefined })); top.position.y = y0 + 0.27; K.root.add(top);
  K.berries.slice(0, 1).forEach((x) => { const pp = K.fruitPiece(x.k, 0.8); pp.obj.position.set(0.12, y0 + 0.27, 0.05); K.root.add(pp.obj); });
  const mint = K.fruitPiece('mint', 1.2); if (mint) { mint.obj.position.set(0.05, y0 + 0.275, 0.12); K.root.add(mint.obj); }
};

// Флан / крем-карамель: перевёрнутый купол в лужице карамели
B.flan = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const pool = K.mesh(K.displace(new THREE.CircleGeometry(0.62, 64).rotateX(-Math.PI / 2), 0.003, 6), K.mat('#a85a14', { roughness: 0.03, clearcoat: 1, transmission: 0.3, thickness: 0.1 })); pool.position.y = y0 + 0.004; K.root.add(pool);
  const body = K.mesh(K.lathe([[0, 0], [0.44, 0], [0.45, 0.02], [0.38, 0.3], [0.34, 0.32], [0, 0.32]], 96), K.mat('#f2c35a', { roughness: 0.18, clearcoat: 0.8, sheen: 0.3 })); body.position.y = y0; K.root.add(body);
  const cap = K.mesh(new THREE.CylinderGeometry(0.345, 0.385, 0.06, 96).translate(0, 0.03, 0), K.mat('#9a4a10', { roughness: 0.05, clearcoat: 1 })); cap.position.y = y0 + 0.27; K.root.add(cap);
  K.root.add(Object.assign(K.drips('#9a4a10', 0.37, y0 + 0.24, 16, 0.12), {}));
};

// Панна-котта / желе: купол на тарелке с соусом (желе дрожит — см. физику)
B.pannacotta = (K) => {
  const v = K.plate(1.15); const y0 = v.surface();
  const jelly = /желе/.test(K.title); const mango = /манго/.test(K.title);
  const sauceC = mango ? '#f3a51e' : K.berries[0] ? K.berries[0].v.c : '#b8192e';
  const body = K.mesh(K.lathe([[0, 0], [0.4, 0], [0.42, 0.02], [0.36, 0.34], [0.3, 0.36], [0, 0.36]], 96), jelly ? K.mat(sauceC, { physical: true, roughness: 0.05, transmission: 0.7, thickness: 0.6, ior: 1.35, clearcoat: 1 }) : K.mat('#fbf6ea', { roughness: 0.25, sheen: 0.6, clearcoat: 0.6 }));
  body.position.y = y0; body.userData.jelly = true; K.root.add(body);
  const sauce = K.mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.04, 64).translate(0, 0.02, 0), K.glossM(sauceC)); sauce.position.y = y0 + 0.36; if (!jelly) K.root.add(sauce);
  if (!jelly) K.root.add(K.drips(sauceC, 0.34, y0 + 0.33, 12, 0.15));
  const pool = K.mesh(K.displace(new THREE.CircleGeometry(0.2, 48).rotateX(-Math.PI / 2), 0.002, 6), K.glossM(sauceC)); pool.position.set(0.45, y0 + 0.004, 0.25); pool.scale.set(1.6, 1, 0.9); K.root.add(pool);
  const L = new K.Layout({ radius: 1, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, 0.45, 0.4);
  const ks = K.berries.length ? K.berries.map((x) => x.k) : mango ? ['mango'] : ['raspberry'];
  for (let i = 0; i < 5; i++) { const pp = K.fruitPiece(ks[i % ks.length], 0.85); if (!pp) continue; const it = L.place(pp.r, pp.h, { minD: 0.45 }); if (it) { pp.obj.position.set(it.x, it.y0, it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h }; K.root.add(pp.obj); } }
  const mint = K.fruitPiece('mint', 1.3); if (mint) { mint.obj.position.set(0, y0 + 0.4, 0); K.root.add(mint.obj); }
};

// Десерт в стакане: мусс, трайфл, парфе — видимые слои
B.glassdessert = (K) => {
  const v = K.glass('rocks'); K.root.add(v.obj);
  const t = K.title; const choc = K.choc || /шоколад/.test(t); const fruitSalad = /фруктовый салат/.test(t);
  const layerCols = /трайфл|парфе/.test(t) ? ['#e7b469', '#fbf6ea', K.berries[0]?.v.c || '#c8203a', '#fbf6ea'] : choc ? ['#3a2014', '#6b3d24', '#8a5a3a'] : /кисел/.test(t) ? [K.berries[0]?.v.c || '#9a1a3a'] : /манго/.test(t) ? ['#f3a51e', '#fbe6b0'] : /йогурт|фруктовый/.test(t) ? ['#fbf6ec'] : ['#f3d9c0', '#fbf6ea'];
  const H = 0.48; let y = v.base;
  layerCols.forEach((c, i) => {
    const hh = H / layerCols.length; const r0 = v.inner(y + hh / 2) * 0.985;
    const m = K.mesh(new THREE.CylinderGeometry(r0, r0, hh, 64, 1), K.mat(c, { roughness: /кисел/.test(t) ? 0.05 : 0.4, clearcoat: /кисел/.test(t) ? 1 : 0.3, transmission: /кисел/.test(t) ? 0.4 : 0, thickness: 0.4 }));
    m.position.y = y + hh / 2; K.root.add(m); y += hh; void i;
  });
  const topR = v.inner(y) * 0.95;
  const L = new K.Layout({ radius: topR * 0.85, rng: K.rng, surface: () => y }); K.layouts.push(L);
  if (!/кисел/.test(t)) { const ro = K.rosette('#fffaf0', 0.1); ro.position.y = y; K.root.add(ro); L.reserve(0, 0, 0.1, 0.12); }
  if (choc) K.dust('#2a1408', 0, 0, topR * 0.9, y + 0.004, 600);
  const ks = fruitSalad ? K.R.fruit.map((x) => x.k) : K.toppings();
  for (let i = 0; i < 6; i++) { const k = ks[i % Math.max(1, ks.length)]; if (!k) break; const pp = K.fruitPiece(k, 0.55); if (!pp) continue; const it = L.place(pp.r, pp.h, { onTop: true, layer: 2 }); if (it) { pp.obj.position.set(it.x, it.y0, it.z); K.root.add(pp.obj); } }
  const sp = K.mesh(new THREE.CapsuleGeometry(0.016, 0.7, 4, 8), K.mat('#c8a25a', { roughness: 0.25, metalness: 1 })); sp.position.set(0.55, 0.05, 0.25); sp.rotation.set(Math.PI / 2, 0, 0.4); K.root.add(sp);
};
// Сладкие каши и пудинги в пиале
B.bowlpudding = (K) => {
  const v = K.vessel(K.bowl(0.9, 0.45)); const lvl = 0.34; const t = K.title;
  const col = /сумал/.test(t) ? '#6b3a1c' : /шоле|зард/.test(t) ? '#f2b62a' : /нишол/.test(t) ? '#fbfaf4' : /манго/.test(t) ? '#fbf3e4' : /гурьев/.test(t) ? '#f2e2b8' : '#f7eedb';
  const surf = K.mesh(K.displace(new THREE.CircleGeometry(v.innerAt(lvl), 64).rotateX(-Math.PI / 2), /нишол/.test(t) ? 0.03 : 0.006, 6), K.mat(col, { roughness: /нишол/.test(t) ? 0.6 : 0.3, clearcoat: 0.5, sheen: 0.4 }));
  surf.position.y = lvl; K.root.add(surf);
  const L = new K.Layout({ radius: v.innerAt(lvl) * 0.85, rng: K.rng, surface: () => lvl }); K.layouts.push(L); L.liquid = true;
  if (/кхир|сютлач|рисов|арроз|шоле|фирни/.test(t)) K.dust(/шоле/.test(t) ? '#7a3a14' : '#8a5230', 0, 0, v.innerAt(lvl) * 0.5, lvl + 0.004, 500);
  if (/манго/.test(t)) { for (let i = 0; i < 6; i++) { const pp = K.fruitPiece('mango', 1); if (!pp) break; const it = L.place(pp.r, pp.h, {}); if (it) { pp.obj.position.set(it.x, it.y0, it.z); K.root.add(pp.obj); } } }
  K.R.nuts.slice(0, 2).forEach((x) => { for (let i = 0; i < 6; i++) { const pp = K.fruitPiece(x.k, 0.8); if (!pp) break; const it = L.place(pp.r, pp.h, {}); if (it) { pp.obj.position.set(it.x, it.y0, it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h, liquid: true }; K.root.add(pp.obj); } } });
  K.berries.slice(0, 1).forEach((x) => { for (let i = 0; i < 5; i++) { const pp = K.fruitPiece(x.k, 0.8); if (!pp) break; const it = L.place(pp.r, pp.h, {}); if (it) { pp.obj.position.set(it.x, it.y0, it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h, liquid: true }; K.root.add(pp.obj); } } });
};

// Мороженое: шарики в креманке, вафля, мята; аффогато — с эспрессо
B.icecream = (K) => {
  const t = K.title; const affogato = /аффогато/.test(t); const sorbet = /сорбет/.test(t);
  const v = K.glass(affogato ? 'cup' : 'coupe'); K.root.add(v.obj);
  const base = affogato ? v.base + 0.05 : v.top - 0.1;
  const cols = sorbet ? [K.berries[0]?.v.c || (/лимон/.test(t) ? '#f7ef9a' : '#e8506a'), /лимон/.test(t) ? '#f9f4c4' : '#f2a0b0'] : K.choc ? ['#6b3d24', '#f6ecd6', '#6b3d24'] : K.berries.length ? ['#f2b8c6', '#fbf3e0', K.berries[0].v.c] : ['#fbf3e0', '#f6e3b8', '#fbf3e0'];
  const n = affogato ? 1 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28; const d = n > 1 ? 0.13 : 0;
    const sc = K.mesh(K.displace(new THREE.SphereGeometry(0.15, 36, 24), 0.014, 14, i), K.mat(cols[i % cols.length], { roughness: sorbet ? 0.35 : 0.55, sheen: 0.5, clearcoat: sorbet ? 0.4 : 0.1 }));
    sc.position.set(Math.cos(a) * d, base + 0.12 + (i === 2 ? 0.1 : 0), Math.sin(a) * d); sc.scale.y = 0.9; K.root.add(sc);
    // «бахрома» у основания шарика
    const fr = K.mesh(K.displace(new THREE.TorusGeometry(0.13, 0.03, 8, 32), 0.012, 20), K.mat(cols[i % cols.length], { roughness: 0.6 })); fr.rotation.x = Math.PI / 2; fr.position.set(sc.position.x, sc.position.y - 0.1, sc.position.z); K.root.add(fr);
  }
  if (affogato) { const esp = K.mesh(new THREE.CircleGeometry(v.inner(v.base + 0.1) * 0.98, 48).rotateX(-Math.PI / 2), K.mat('#3a1a0a', { roughness: 0.05, clearcoat: 1 })); esp.position.y = v.base + 0.1; K.root.add(esp); }
  else {
    const wafer = K.mesh(new THREE.BoxGeometry(0.04, 0.34, 0.14, 1, 6, 3), K.mat('#d9a659', { roughness: 0.7, nmap: K.NMAP.crumb() || undefined })); wafer.position.set(-0.05, base + 0.32, 0.12); wafer.rotation.set(0.2, 0.3, 0.35); K.root.add(wafer);
    const mint = K.fruitPiece('mint', 1.3); if (mint) { mint.obj.position.set(0.05, base + 0.35, -0.05); K.root.add(mint.obj); }
    K.berries.slice(0, 1).forEach((x) => { const pp = K.fruitPiece(x.k, 0.8); if (pp) { pp.obj.position.set(0.12, base + 0.32, 0.02); K.root.add(pp.obj); } });
  }
};
B.popsicle = (K) => {
  const v = K.vessel(K.board(2.0, 1.3));
  const L = new K.Layout({ radius: v.radius, rng: K.rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); K.layouts.push(L);
  const cols = K.R.fruit.length ? K.R.fruit.map((x) => x.v.c) : ['#e8506a', '#f6c84c', '#7ad06a'];
  for (let i = 0; i < 3; i++) {
    const it = L.place(0.32, 0.12, { tries: 200 }); if (!it) continue;
    const g = new THREE.Group();
    const body = K.mesh(K.displace((() => { const gg = new THREE.CapsuleGeometry(0.16, 0.3, 10, 24); gg.rotateZ(Math.PI / 2); gg.scale(1, 0.32, 1); return gg; })(), 0.004, 20), K.mat(cols[i % cols.length], { roughness: 0.25, clearcoat: 0.8, transmission: 0.15, thickness: 0.2 })); body.position.y = 0.06; g.add(body);
    const stick = K.mesh(new THREE.BoxGeometry(0.32, 0.015, 0.07), K.mat('#e2c38e', { roughness: 0.8 })); stick.position.set(0.42, 0.02, 0); g.add(stick);
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; K.root.add(g);
  }
};

// Трюфели, конфеты, «картошка», бригадейру
B.truffles = (K, variant) => {
  const v = K.plate(1.15);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  const t = K.title; const kart = variant === 'kartoshka' || /картошка/.test(t); const coco = /рафаэлло|кокос/.test(t); const brig = /бригадейру/.test(t);
  for (let i = 0; i < (kart ? 4 : 9); i++) {
    const it = L.place(kart ? 0.2 : 0.11, 0.2, { tries: 200 }); if (!it) continue;
    const g = new THREE.Group();
    if (!kart) { const cup = K.mesh(K.lathe([[0, 0], [0.08, 0], [0.1, 0.05], [0.095, 0.05], [0, 0.01]], 36), K.mat(brig ? '#3a2014' : '#a8763e', { roughness: 0.6, side: THREE.DoubleSide })); g.add(cup); }
    const ball = K.mesh(K.displace(kart ? (() => { const gg = new THREE.CapsuleGeometry(0.09, 0.16, 8, 20); gg.rotateZ(Math.PI / 2); return gg; })() : new THREE.SphereGeometry(0.085, 28, 18), 0.01, 12, i), K.mat(coco ? '#fbf8f0' : '#3a2014', { roughness: coco || kart ? 0.9 : 0.6, nmap: K.NMAP.crumb() || undefined }));
    ball.position.y = kart ? 0.09 : 0.085; g.add(ball);
    if (brig) for (let j = 0; j < 50; j++) { const d = new THREE.Vector3(K.rng() - 0.5, K.rng() - 0.2, K.rng() - 0.5).normalize().multiplyScalar(0.088); const s = K.mesh(K.cg('brs', () => new THREE.CapsuleGeometry(0.005, 0.016, 2, 5)), K.mat('#2a1408')); s.position.copy(d).add(new THREE.Vector3(0, 0.085, 0)); s.rotation.set(K.rng() * 3, K.rng() * 3, 0); g.add(s); }
    if (kart) for (let j = 0; j < 2; j++) { const ro = K.rosette('#fbf2dc', 0.035); ro.position.set(-0.06 + j * 0.12, 0.17, 0); g.add(ro); }
    if (coco) { const nut = K.fruitPiece('almonds', 0.6); if (nut) { nut.obj.position.y = 0.17; g.add(nut.obj); } }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: kart ? 0.2 : 0.11, h: 0.2 }; K.root.add(g);
  }
};

// Козинаки, халва, шоколадная колбаса, зефир, мармелад, пастила
B.bars = (K) => {
  const v = K.vessel(K.board(2.2, 1.4)); const y0 = v.surface(); const t = K.title;
  const L = new K.Layout({ radius: v.radius, rng: K.rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); K.layouts.push(L);
  if (/колбас/.test(t)) {
    const tex = K.canvasTex('chocsal', 256, 256, (g, w, h) => { g.fillStyle = '#4a2616'; g.fillRect(0, 0, w, h); const r = K.rng; for (let i = 0; i < 40; i++) { g.fillStyle = r() > 0.4 ? '#e6c48a' : '#c99a5a'; g.beginPath(); g.moveTo(r() * w, r() * h); for (let k = 0; k < 4; k++) g.lineTo(r() * w, r() * h); g.fill(); } });
    const log = K.mesh((() => { const gg = new THREE.CylinderGeometry(0.2, 0.2, 0.9, 40); gg.rotateZ(Math.PI / 2); return gg; })(), [K.mat('#4a2616', { roughness: 0.5 }), K.mat(tex ? '#ffffff' : '#4a2616', { tex: tex || undefined, roughness: 0.6 }), K.mat(tex ? '#ffffff' : '#4a2616', { tex: tex || undefined })]); log.position.set(-0.35, y0 + 0.2, 0); K.root.add(log); L.reserve(-0.35, 0, 0.47, 0.4);
    K.dust('#ffffff', -0.35, 0, 0, (x, z) => y0 + 0.4, 900, [0.9, 0.2]);
    for (let i = 0; i < 4; i++) { const it = L.place(0.2, 0.06, { tries: 200 }); if (!it) continue; const sl = K.mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 40), [K.mat('#4a2616'), K.mat(tex ? '#ffffff' : '#4a2616', { tex: tex || undefined }), K.mat('#4a2616')]); sl.position.set(it.x, it.y0 + 0.025, it.z); K.root.add(sl); }
    return;
  }
  if (/зефир|пастила/.test(t)) {
    for (let i = 0; i < 6; i++) { const it = L.place(0.18, 0.2, { tries: 200 }); if (!it) continue; const z = K.swirl(i % 2 ? '#f6d3dc' : '#fbf6ec', 0.16, 0.14, 2.4, 0.06); z.position.set(it.x, it.y0 + 0.02, it.z); K.root.add(z); }
    K.dust('#ffffff', 0, 0, 0.8, y0 + 0.2, 500);
    return;
  }
  if (/мармелад|рахат/.test(t)) {
    const cols = K.R.fruit.length ? K.R.fruit.map((x) => x.v.c) : ['#e84a5f', '#f6c84c', '#7ad06a', '#f08a2a'];
    for (let i = 0; i < 12; i++) { const it = L.place(0.08, 0.1, { tries: 200 }); if (!it) continue; const c = K.mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12, 2, 2, 2).translate(0, 0.05, 0), K.mat(cols[i % cols.length], { physical: true, roughness: 0.4, transmission: 0.45, thickness: 0.2, sheen: 0.6 })); c.position.set(it.x, it.y0, it.z); c.rotation.y = K.rng() * 6; c.userData = { loose: true, r: 0.08, h: 0.1 }; K.root.add(c); }
    return;
  }
  const halva = /халв|парвард/.test(t);
  const tex = K.canvasTex(`bar${halva}`, 256, 256, (g, w, h) => { g.fillStyle = halva ? '#d9c09a' : '#c98a3a'; g.fillRect(0, 0, w, h); const r = K.rng; for (let i = 0; i < (halva ? 120 : 300); i++) { if (halva) { g.strokeStyle = `rgba(255,250,235,${0.1 + r() * 0.3})`; g.lineWidth = 1 + r() * 3; g.beginPath(); g.moveTo(0, r() * h); g.lineTo(w, r() * h); g.stroke(); } else { g.fillStyle = r() > 0.5 ? '#3a2a1a' : '#efe0b8'; g.beginPath(); g.ellipse(r() * w, r() * h, 6, 3, r() * 3, 0, 7); g.fill(); } } });
  for (let i = 0; i < 5; i++) { const it = L.place(0.2, 0.1, { tries: 200 }); if (!it) continue; const b = K.mesh(K.displace(new THREE.BoxGeometry(0.34, 0.08, 0.16, 8, 2, 4).translate(0, 0.04, 0), halva ? 0.004 : 0.008, 18), K.mat(tex ? '#ffffff' : '#c98a3a', { roughness: halva ? 0.85 : 0.2, clearcoat: halva ? 0 : 0.9, tex: tex || undefined, nmap: halva ? K.NMAP.crumb() || undefined : K.NMAP.crust() || undefined })); b.position.set(it.x, it.y0, it.z); b.rotation.y = K.rng() * 6.28; b.userData = { loose: true, r: 0.2, h: 0.08 }; K.root.add(b); }
};

// Чак-чак, хворост, урама
B.chakchak = (K) => {
  const v = K.plate(1.2); const y0 = v.surface(); const t = K.title;
  if (/хворост|урама/.test(t)) {
    const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
    for (let i = 0; i < 9; i++) { const it = L.place(0.2, 0.06, { tries: 200 }); if (!it) continue; const sh = new THREE.Shape(); sh.moveTo(-0.18, -0.05); sh.lineTo(0.18, -0.05); sh.lineTo(0.18, 0.05); sh.lineTo(-0.18, 0.05); sh.closePath(); const hole = new THREE.Path(); hole.moveTo(-0.08, -0.01); hole.lineTo(0.08, -0.01); hole.lineTo(0.08, 0.01); hole.lineTo(-0.08, 0.01); hole.closePath(); sh.holes.push(hole); const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }); gg.rotateX(-Math.PI / 2); K.displace(gg, 0.006, 20); const o = K.mesh(gg, K.crustM('#e7b46a')); o.position.set(it.x, it.y0 + 0.01, it.z); o.rotation.set(0, K.rng() * 6.28, 0); K.root.add(o); }
    K.dust('#ffffff', 0, 0, 0.75, y0 + 0.05, 1500);
    return;
  }
  // горка из «орешков» теста, склеенных мёдом
  const n = 520; const geo = K.cg('chakbit', () => { const gg = new THREE.CapsuleGeometry(0.018, 0.04, 4, 8); gg.rotateZ(Math.PI / 2); return gg; });
  const im = new THREE.InstancedMesh(geo, K.mat('#d3922e', { roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }), n); im.castShadow = true; im.receiveShadow = true;
  const o = new THREE.Object3D(); const Rm = 0.55; const Hm = 0.45;
  for (let i = 0; i < n; i++) { const a = K.rng() * 6.28; const d = Math.sqrt(K.rng()) * Rm; const hh = Hm * (1 - (d / Rm) ** 1.6); o.position.set(Math.cos(a) * d, y0 + hh * Math.sqrt(K.rng()) + 0.02, Math.sin(a) * d); o.rotation.set(K.rng() * 3, K.rng() * 6, K.rng() * 3); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
  K.root.add(im);
  const honey = K.mesh(K.displace(new THREE.SphereGeometry(Rm, 40, 16, 0, 6.29, 0, Math.PI / 2).scale(1, Hm / Rm, 1), 0.03, 6), K.mat('#c9821e', { roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.55 })); honey.position.y = y0; K.root.add(honey);
  K.R.nuts.slice(0, 1).forEach((x) => { for (let i = 0; i < 8; i++) { const pp = K.fruitPiece(x.k, 0.8); if (!pp) break; const a = K.rng() * 6.28; const d = K.rng() * Rm * 0.7; pp.obj.position.set(Math.cos(a) * d, y0 + Hm * (1 - (d / Rm) ** 1.6) + 0.01, Math.sin(a) * d); K.root.add(pp.obj); } });
};

// Пахлава, кунафа, галактобуреко, ревани
B.baklava = (K) => {
  const v = K.plate(1.25); const y0 = v.surface(); const t = K.title;
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (/кунафа/.test(t)) {
    const kn = K.mesh(K.displace(new THREE.CylinderGeometry(0.6, 0.62, 0.14, 72, 2).translate(0, 0.07, 0), 0.006, 30), K.mat('#ffffff', { roughness: 0.5, tex: K.canvasTex('kunafa', 256, 256, (g, w, h) => { g.fillStyle = '#e0912a'; g.fillRect(0, 0, w, h); const r = K.rng; for (let i = 0; i < 800; i++) { g.strokeStyle = r() > 0.5 ? '#b8641a' : '#f3b55a'; g.lineWidth = 1.5; g.beginPath(); const x = r() * w; const y = r() * h; g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); g.stroke(); } }) || undefined, clearcoat: 0.8 }));
    kn.position.y = y0; K.root.add(kn); L.reserve(0, 0, 0.62, 0.15);
    K.dust('#7cb24a', 0, 0, 0.25, y0 + 0.145, 600);
    return;
  }
  const rev = /ревани|басбус/.test(t); const gal = /галакто/.test(t);
  for (let i = 0; i < 7; i++) {
    const it = L.place(0.2, 0.14, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group();
    if (rev || gal) { const b = K.mesh(K.displace(new THREE.BoxGeometry(0.3, 0.13, 0.3, 4, 2, 4).translate(0, 0.065, 0), 0.004, 16), [K.crumbM(rev ? '#e5b35a' : '#f4d98a'), K.crumbM(rev ? '#e5b35a' : '#f4d98a'), K.crustM(rev ? '#c8842e' : '#d9963a'), K.crumbM('#e5b35a'), K.crumbM('#e5b35a'), K.crumbM('#e5b35a')]); g.add(b); }
    else {
      const sh = new THREE.Shape(); sh.moveTo(0, -0.17); sh.lineTo(0.12, 0); sh.lineTo(0, 0.17); sh.lineTo(-0.12, 0); sh.closePath();
      const layers = 6; for (let j = 0; j < layers; j++) { const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }); gg.rotateX(-Math.PI / 2); const m = K.mesh(gg, j === layers - 1 ? K.mat('#c97f25', { roughness: 0.12, clearcoat: 1, nmap: K.NMAP.crust() || undefined }) : j === 2 || j === 3 ? K.mat('#6f8a3a', { roughness: 0.7, nmap: K.NMAP.crumb() || undefined }) : K.crustM('#e3a750')); m.position.y = j * 0.022; g.add(m); }
      const nut = K.fruitPiece(K.R.nuts[0]?.k || 'walnuts', 0.6); if (nut) { nut.obj.position.y = 0.14; g.add(nut.obj); }
    }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.2, h: 0.16 }; K.root.add(g);
  }
  const syr = K.mesh(K.displace(new THREE.CircleGeometry(0.7, 48).rotateX(-Math.PI / 2), 0.002, 5), K.mat('#d9901e', { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.55 })); syr.position.y = y0 + 0.003; K.root.add(syr);
};

// Вафли (льежские/бельгийские): решётка, сахар, ягоды
B.waffles = (K) => {
  const v = K.plate(1.2); const y0 = v.surface();
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  const grid = K.normalTex('waffle', 256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) g.fillRect(x * w / 5 + 8, y * h / 5 + 8, w / 5 - 16, h / 5 - 16); }, { strength: 6 });
  for (let i = 0; i < 2; i++) {
    const it = L.place(0.36, 0.1, { tries: 300 }); if (!it) continue;
    const wf = K.mesh(K.displace(new THREE.BoxGeometry(0.5, 0.09, 0.4, 10, 2, 8).translate(0, 0.045, 0), 0.006, 9, i), K.mat('#ffffff', { roughness: 0.45, clearcoat: 0.5, tex: K.searTex('#d99a45') || undefined, nmap: grid || undefined, nscale: 1.5 }));
    wf.position.set(it.x, it.y0, it.z); wf.rotation.y = K.rng() * 6.28; K.root.add(wf);
  }
  K.dust('#ffffff', 0, 0, 0.6, y0 + 0.1, 600);
  K.toppings().slice(0, 2).forEach((k) => { for (let i = 0; i < 4; i++) { const pp = K.fruitPiece(k, 0.9); if (!pp) break; const it = L.place(pp.r, pp.h, {}); if (it) { pp.obj.position.set(it.x, it.y0, it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h }; K.root.add(pp.obj); } } });
};
// Блинчики-десерты: сложенные треугольниками, с соусом; кайзершмаррн — рваные кусочки
B.crepes = (K) => {
  const v = K.plate(1.2); const y0 = v.surface(); const t = K.title;
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (/кайзершмаррн|торрихас/.test(t)) {
    for (let i = 0; i < 14; i++) { const it = L.place(0.1, 0.08, { tries: 200 }); if (!it) continue; const c = K.mesh(K.displace(new THREE.BoxGeometry(0.16, 0.07, 0.12, 4, 2, 4).translate(0, 0.035, 0), 0.02, 9, i), K.crustM('#e0a350')); c.position.set(it.x, it.y0, it.z); c.rotation.set(K.rng() * 0.5, K.rng() * 6, K.rng() * 0.5); c.userData = { loose: true, r: 0.1, h: 0.08 }; K.root.add(c); }
    K.dust('#ffffff', 0, 0, 0.7, y0 + 0.08, 1800);
    return;
  }
  if (/блинный торт/.test(t)) { let y = y0; for (let i = 0; i < 16; i++) { const c = K.mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.018, 64), i % 2 ? K.creamM('#fbf2dc') : K.crustM('#e6ae5a')); c.position.y = y + 0.009; K.root.add(c); y += 0.02; } K.dust(K.choc ? '#3a2014' : '#e6ae5a', 0, 0, 0.6, y + 0.002, 1200); return; }
  const sauceC = /сюзетт/.test(t) ? '#e07a1a' : K.choc ? '#3a1d10' : '#e7b34a';
  const sauce = K.mesh(K.displace(new THREE.CircleGeometry(0.6, 48).rotateX(-Math.PI / 2), 0.003, 6), K.glossM(sauceC)); sauce.position.y = y0 + 0.004; K.root.add(sauce);
  for (let i = 0; i < 3; i++) {
    const it = L.place(0.3, 0.1, { tries: 200 }); if (!it) continue;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, 0.38, 0, Math.PI / 2, false); sh.lineTo(0, 0);
    const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 4, curveSegments: 24 }); gg.rotateX(-Math.PI / 2); gg.translate(-0.15, 0, 0.15);
    const c = K.mesh(K.displace(gg, 0.006, 8, i), K.crustM('#e6ae5a')); c.position.set(it.x, it.y0, it.z); c.rotation.y = K.rng() * 6.28; K.root.add(c);
  }
  if (/сюзетт/.test(t)) for (let i = 0; i < 4; i++) { const pp = K.fruitPiece('orange', 0.8); const it = L.place(pp.r, pp.h, {}); if (it) { pp.obj.position.set(it.x, it.y0, it.z); pp.obj.userData = { loose: true, r: pp.r, h: pp.h }; K.root.add(pp.obj); } }
  K.dust('#ffffff', 0, 0, 0.5, y0 + 0.1, 400);
};

// Печёные/карамельные яблоки, груши в сиропе, розочки из яблок, гапама (тыква)
function appleGeo(r = 0.2) { const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; const a = t * Math.PI; pts.push([Math.sin(a) * r * (1 + 0.08 * Math.sin(a * 2)), -Math.cos(a) * r * 0.9 + r * 0.9 - (t < 0.12 ? (0.12 - t) * r * 0.6 : 0) + (t > 0.88 ? -(t - 0.88) * r * 0.8 : 0)]); } return pts; }
B.bakedfruit = (K, variant) => {
  const t = K.title; const pumpkin = variant === 'pumpkin';
  const v = K.plate(1.2); const y0 = v.surface();
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (pumpkin) {
    const pts = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; pts.push([Math.sin(a) * 0.62, (1 - Math.cos(a)) * 0.33]); }
    const g = K.lathe(pts, 96); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 - 0.06 * Math.pow(Math.abs(Math.cos(a * 5)), 0.5); p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals();
    const pk = K.mesh(g, K.mat('#e07a1e', { roughness: 0.35, clearcoat: 0.6, nmap: K.NMAP.skin() || undefined })); pk.position.y = y0; K.root.add(pk);
    const stem = K.mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.14, 10), K.mat('#6a5a2a', { roughness: 0.8 })); stem.position.y = y0 + 0.7; K.root.add(stem);
    return;
  }
  const pear = /груш/.test(t); const caramel = /карамел/.test(t); const roses = /розочки/.test(t);
  for (let i = 0; i < (roses ? 4 : 3); i++) {
    const it = L.place(roses ? 0.22 : 0.24, 0.5, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group();
    if (roses) {
      g.add(K.mesh(K.lathe([[0, 0], [0.15, 0], [0.2, 0.15], [0.19, 0.15], [0, 0.02]], 48), K.crustM('#d39a4f')));
      for (let j = 0; j < 16; j++) { const a = j * 2.4; const d = 0.03 + j * 0.008; const pt = K.mesh(K.cg('petal', () => new THREE.CylinderGeometry(0.07, 0.07, 0.008, 20, 1, false, 0, Math.PI)), K.mat('#c9322a', { roughness: 0.4, clearcoat: 0.6 })); pt.rotation.set(Math.PI / 2 - 0.3, a, 0); pt.position.set(Math.cos(a) * d, 0.16, Math.sin(a) * d); g.add(pt); }
      K.dust('#ffffff', 0, 0, 0, 0, 0);
    } else {
      const pts = pear ? [[0, 0], [0.16, 0.02], [0.2, 0.1], [0.16, 0.22], [0.09, 0.32], [0.07, 0.4], [0.03, 0.44], [0, 0.45]] : appleGeo(0.2);
      const fruit = K.mesh(K.lathe(pts, 64), pear ? K.mat('#8a1f2a', { roughness: 0.15, clearcoat: 1 }) : caramel ? K.glossM('#b2281f') : K.mat('#b8452a', { roughness: 0.4, clearcoat: 0.6, nmap: K.NMAP.skin() || undefined }));
      g.add(fruit);
      if (caramel) { const st = K.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 8), K.mat('#d9b98a')); st.position.y = 0.45; g.add(st); }
      else { const st = K.mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.08, 8), K.mat('#5a3a1a')); st.position.y = pear ? 0.48 : 0.37; st.rotation.z = 0.2; g.add(st); }
      if (!pear && !caramel) { const top = K.fruitPiece(K.R.nuts[0]?.k || 'walnuts', 0.7); if (top) { top.obj.position.y = 0.36; g.add(top.obj); } }
    }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; K.root.add(g);
  }
  if (pear) { const syr = K.mesh(K.displace(new THREE.CircleGeometry(0.75, 48).rotateX(-Math.PI / 2), 0.002, 5), K.mat('#6a0f1a', { roughness: 0.02, clearcoat: 1 })); syr.position.y = y0 + 0.004; K.root.add(syr); }
  if (roses) K.dust('#ffffff', 0, 0, 0.75, y0 + 0.2, 700);
};

// Чурчхела: «колбаски» из орехов в виноградной глазури
B.churchkhela = (K) => {
  const v = K.vessel(K.board(2.4, 1.5)); const y0 = v.surface();
  const cols = ['#7a1f2a', '#c88a2e', '#5a1a2a'];
  for (let s = 0; s < 3; s++) {
    const z = (s - 1) * 0.36; const g = new THREE.Group();
    for (let i = 0; i < 10; i++) { const b = K.mesh(K.displace(new THREE.SphereGeometry(0.1, 20, 14).scale(0.9, 0.8, 1), 0.02, 9, i + s * 10), K.mat(cols[s], { roughness: 0.55, sheen: 0.5, clearcoat: 0.2 })); b.position.set(-0.8 + i * 0.17, 0.085, 0); g.add(b); }
    const str = K.mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.4, 6), K.mat('#e8dcc0')); str.rotation.z = Math.PI / 2; str.position.set(1.0, 0.09, 0); g.add(str);
    g.position.set(0, y0, z); g.rotation.y = (K.rng() - 0.5) * 0.1; K.root.add(g);
  }
  const L = new K.Layout({ radius: v.radius, rng: K.rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); K.layouts.push(L);
};
// Чуррос с шоколадом
B.churros = (K) => {
  const v = K.plate(1.25); const y0 = v.surface();
  const ridge = (L0) => { const gg = new THREE.CylinderGeometry(0.05, 0.05, L0, 16, 24); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 + 0.18 * Math.max(0, Math.cos(a * 8)); p.setX(i, x * k); p.setZ(i, z * k); } gg.rotateZ(Math.PI / 2); gg.computeVertexNormals(); return gg; };
  for (let i = 0; i < 5; i++) { const c = K.mesh(ridge(0.8), K.crustM('#d68d3a')); c.position.set(-0.05 + (K.rng() - 0.5) * 0.1, y0 + 0.055 + (i > 2 ? 0.1 : 0), -0.3 + i * 0.14 - (i > 2 ? 0.35 : 0)); c.rotation.y = (K.rng() - 0.5) * 0.4; K.root.add(c); }
  K.dust('#f7f0e0', 0, -0.1, 0.5, (x, z) => y0 + 0.13, 1200);
  const cup = K.mesh(K.lathe([[0, 0], [0.18, 0], [0.2, 0.2], [0.19, 0.2], [0.17, 0.03], [0, 0.03]], 48), K.mat('#f2efe6', { roughness: 0.15, clearcoat: 0.9 })); cup.position.set(0.55, y0, 0.45); K.root.add(cup);
  const ch = K.mesh(new THREE.CircleGeometry(0.17, 40).rotateX(-Math.PI / 2), K.glossM('#2a1208')); ch.position.set(0.55, y0 + 0.18, 0.45); K.root.add(ch);
  const L = new K.Layout({ radius: 1, rng: K.rng, surface: v.surface }); K.layouts.push(L);
};

// Печенье: разные формы по названию
B.cookies = (K) => {
  const v = K.vessel(/бискотти|пряник/.test(K.title) ? K.board(2.2, 1.4) : K.plate(1.25)); const y0 = v.surface(); const t = K.title;
  const L = new K.Layout({ radius: v.shape === 'rect' ? v.radius : v.radius * 1.3, rng: K.rng, surface: v.surface, shape: v.shape || 'circle', halfX: v.halfX, halfZ: v.halfZ }); K.layouts.push(L);
  const kind = /шоколад|chip/.test(t) ? 'chip' : /бискотти/.test(t) ? 'biscotti' : /звёзд|звезд|имбирн|пряник/.test(t) ? 'star' : /линцск/.test(t) ? 'linzer' : /гусиные/.test(t) ? 'fold' : /овсян|анзак|банан/.test(t) ? 'oat' : 'round';
  const star = () => { const sh = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? 0.07 : 0.16; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return sh; };
  for (let i = 0; i < 8; i++) {
    const it = L.place(kind === 'biscotti' ? 0.2 : 0.17, 0.08, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group(); let o;
    if (kind === 'chip' || kind === 'oat' || kind === 'round') {
      o = K.mesh(K.displace(new THREE.CylinderGeometry(0.15, 0.16, 0.045, 40, 2).translate(0, 0.0225, 0), kind === 'oat' ? 0.012 : 0.008, 14, i), kind === 'round' ? K.crustM('#e2b06a') : K.crumbM(kind === 'oat' ? '#c48a4a' : '#d49a52'));
      g.add(o);
      if (kind === 'chip') for (let j = 0; j < 9; j++) { const a = K.rng() * 6.28; const d = K.rng() * 0.12; const c = K.mesh(K.cg('chip', () => new THREE.ConeGeometry(0.02, 0.025, 8)), K.glossM('#2a1408')); c.position.set(Math.cos(a) * d, 0.048, Math.sin(a) * d); g.add(c); }
      if (kind === 'oat') for (let j = 0; j < 14; j++) { const a = K.rng() * 6.28; const d = K.rng() * 0.13; const c = K.mesh(K.cg('oatf', () => new THREE.CircleGeometry(0.018, 8).rotateX(-Math.PI / 2)), K.mat('#e9d2a0')); c.position.set(Math.cos(a) * d, 0.047, Math.sin(a) * d); g.add(c); }
    } else if (kind === 'biscotti') {
      const sh = new THREE.Shape(); sh.moveTo(-0.18, 0); sh.lineTo(0.18, 0); sh.quadraticCurveTo(0.2, 0.09, 0, 0.1); sh.quadraticCurveTo(-0.2, 0.09, -0.18, 0);
      const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }); gg.rotateX(-Math.PI / 2); gg.rotateX(Math.PI / 2);
      o = K.mesh(gg, K.crumbM('#dcaa62')); o.rotation.x = -Math.PI / 2; g.add(o);
      for (let j = 0; j < 4; j++) { const nn = K.mesh(K.cg('alm', () => new THREE.SphereGeometry(0.02, 10, 6).scale(1.5, 0.6, 1)), K.mat('#c9945a')); nn.position.set(-0.12 + j * 0.08, 0.045, 0.02 + (K.rng() - 0.5) * 0.04); g.add(nn); }
    } else if (kind === 'star' || kind === 'linzer') {
      const sh = kind === 'star' ? star() : (() => { const s = new THREE.Shape(); s.absarc(0, 0, 0.15, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, 0.05, 0, Math.PI * 2, true); s.holes.push(h); return s; })();
      const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 3, curveSegments: 24 }); gg.rotateX(-Math.PI / 2);
      o = K.mesh(gg, K.crustM(/имбир|пряник/.test(t) ? '#a8662e' : '#e2b06a')); o.position.y = 0.01; g.add(o);
      if (kind === 'linzer') { const jam = K.mesh(new THREE.CircleGeometry(0.05, 24).rotateX(-Math.PI / 2), K.glossM('#b0142a')); jam.position.y = 0.012; g.add(jam); K.dust('#ffffff', it.x, it.z, 0.13, it.y0 + 0.052, 120); }
      if (/имбир|пряник/.test(t)) { const icing = K.mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 30), K.mat('#fbfbf6', { roughness: 0.5 })); icing.rotation.x = Math.PI / 2; icing.position.y = 0.052; g.add(icing); }
    } else { // «гусиные лапки» — сложенные треугольники в сахаре
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, 0.17, 0, Math.PI / 2, false); sh.lineTo(0, 0);
      const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.01, bevelSegments: 3, curveSegments: 16 }); gg.rotateX(-Math.PI / 2); gg.translate(-0.06, 0, 0.06);
      o = K.mesh(gg, K.crustM('#e2b06a')); g.add(o);
      for (let j = 0; j < 30; j++) { const s = K.mesh(K.cg('sug', () => new THREE.BoxGeometry(0.008, 0.008, 0.008)), K.mat('#ffffff', { roughness: 0.2, clearcoat: 1 })); s.position.set(-0.06 + K.rng() * 0.12, 0.06, -0.06 + K.rng() * 0.12); s.rotation.set(K.rng() * 3, K.rng() * 3, 0); g.add(s); }
    }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: kind === 'biscotti' ? 0.2 : 0.17, h: 0.08 }; K.root.add(g);
  }
  if (/кульча|курабье|кардамон/.test(t)) K.dust('#ffffff', 0, 0, 0.7, y0 + 0.06, 500);
};

// Канноли / трубочки: хрустящая трубка, крем на концах, фисташки
B.cannoli = (K) => {
  const v = K.plate(1.2);
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  for (let i = 0; i < 3; i++) {
    const it = L.place(0.3, 0.2, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group();
    const tube = K.mesh(K.displace((() => { const gg = new THREE.CylinderGeometry(0.085, 0.085, 0.42, 32, 10, true); gg.rotateZ(Math.PI / 2); return gg; })(), 0.006, 30), K.mat('#ffffff', { roughness: 0.5, side: THREE.DoubleSide, tex: K.searTex('#c9823a') || undefined, nmap: K.NMAP.crust() || undefined, nscale: 2 }));
    tube.position.y = 0.085; g.add(tube);
    [-1, 1].forEach((sd) => { const c = K.mesh(K.displace(new THREE.SphereGeometry(0.08, 20, 14), 0.01, 14), K.creamM('#fbf6ea')); c.position.set(sd * 0.22, 0.085, 0); c.scale.set(0.7, 1, 1); g.add(c); for (let j = 0; j < 12; j++) { const n = K.mesh(K.cg('pist', () => new THREE.BoxGeometry(0.018, 0.012, 0.018)), K.mat('#7cb24a', { roughness: 0.6 })); n.position.set(sd * (0.26 + K.rng() * 0.02), 0.085 + (K.rng() - 0.5) * 0.12, (K.rng() - 0.5) * 0.12); g.add(n); } });
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.3, h: 0.17 }; K.root.add(g);
  }
  K.dust('#ffffff', 0, 0, 0.7, (K.plate ? 0.25 : 0.25), 500);
};
// Финики с орехами
B.dates = (K) => {
  const v = K.vessel(K.bowl(0.8, 0.3));
  const L = new K.Layout({ radius: v.innerAt(0.2) * 0.9, rng: K.rng, surface: (x, z) => v.floorAt(Math.hypot(x, z) + 0.12) }); K.layouts.push(L);
  for (let i = 0; i < 9; i++) {
    const it = L.place(0.12, 0.1, { tries: 300 }); if (!it) continue;
    const g = new THREE.Group();
    const d = K.mesh(K.displace((() => { const gg = new THREE.CapsuleGeometry(0.05, 0.09, 8, 16); gg.rotateZ(Math.PI / 2); return gg; })(), 0.006, 25), K.mat('#5a2410', { roughness: 0.3, clearcoat: 0.8, nmap: K.NMAP.skin() || undefined, nscale: 3 })); d.position.y = 0.05; g.add(d);
    const nut = K.fruitPiece(K.R.nuts[0]?.k || 'walnuts', 0.55); if (nut) { nut.obj.position.y = 0.08; g.add(nut.obj); }
    g.position.set(it.x, it.y0, it.z); g.rotation.y = K.rng() * 6.28; g.userData = { loose: true, r: 0.12, h: 0.12 }; K.root.add(g);
  }
};
// Варенье в банке и в розетке
B.jam = (K) => {
  const v = K.glass('jar'); K.root.add(v.obj);
  const col = K.R.fruit[0]?.v.c ? new THREE.Color(K.R.fruit[0].v.c).lerp(new THREE.Color('#9a3a0a'), 0.45).getStyle() : '#b85a12';
  const lvl = v.top - 0.2; const r0 = v.inner(lvl);
  const body = K.mesh(new THREE.CylinderGeometry(r0 * 0.99, r0 * 0.99, lvl - v.base, 48), K.mat(col, { physical: true, roughness: 0.05, transmission: 0.55, thickness: 0.8, ior: 1.45, clearcoat: 1 })); body.position.y = (lvl + v.base) / 2; K.root.add(body);
  const lid = K.canvasTex('jamlid', 128, 128, (g, w, h) => { g.fillStyle = '#c9322a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6efe2'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) g.fillRect(x * w / 4, y * h / 4, w / 4, h / 4); });
  const cloth = K.mesh(K.displace(new THREE.CylinderGeometry(0.42, 0.5, 0.06, 48, 2), 0.01, 20), K.mat(lid ? '#ffffff' : '#c9322a', { roughness: 0.9, tex: lid || undefined, sheen: 0.5 })); cloth.position.y = v.top + 0.03; K.root.add(cloth);
  const ros = K.mesh(K.lathe([[0, 0], [0.16, 0], [0.26, 0.1], [0.25, 0.1], [0.15, 0.02], [0, 0.02]], 48), K.mat('#f6f6f2', { physical: true, roughness: 0.03, transmission: 0.9, thickness: 0.05, transparent: true })); ros.position.set(0.75, 0, 0.35); K.root.add(ros);
  const jamS = K.mesh(new THREE.CircleGeometry(0.22, 32).rotateX(-Math.PI / 2), K.mat(col, { roughness: 0.03, clearcoat: 1 })); jamS.position.set(0.75, 0.08, 0.35); K.root.add(jamS);
};

// Плотный пирог без муки (Сантьяго, капрезе): круг, сахарная пудра, крест-трафарет
B.dustcake = (K) => {
  const v = K.plate(1.2); const y0 = v.surface(); const choc = K.choc || /капрезе|шоколад/.test(K.title);
  const H = 0.22; const R0 = 0.7;
  const cake = K.mesh(K.displace(new THREE.CylinderGeometry(R0, R0 * 1.01, H, 96, 3).translate(0, H / 2, 0), 0.006, 9), K.crumbM(choc ? '#3a2014' : '#d9a35a')); cake.position.y = y0; K.root.add(cake);
  const top = K.canvasTex(`dusttop${choc}`, 512, 512, (g, w, h) => { g.fillStyle = '#f8f6f0'; g.fillRect(0, 0, w, h); const r = K.rng; for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${choc ? '60,30,15' : '200,150,90'},${r() * 0.25})`; g.fillRect(r() * w, r() * h, 2, 2); } if (/сантьяго/.test(K.title)) { g.fillStyle = choc ? '#3a2014' : '#d9a35a'; const c = w / 2; const a = w * 0.07; g.fillRect(c - a / 2, c - w * 0.25, a, w * 0.5); g.fillRect(c - w * 0.18, c - w * 0.12, w * 0.36, a); g.beginPath(); g.arc(c, c + w * 0.2, a, 0, 7); g.fill(); } });
  const disk = K.mesh(new THREE.CircleGeometry(R0 * 0.995, 96).rotateX(-Math.PI / 2), K.mat(top ? '#ffffff' : '#f8f6f0', { roughness: 0.95, tex: top || undefined, nmap: K.NMAP.crumb() || undefined, nscale: 0.6 })); disk.position.y = y0 + H + 0.002; K.root.add(disk);
  const L = new K.Layout({ radius: 1.0, rng: K.rng, surface: v.surface }); K.layouts.push(L); L.reserve(0, 0, R0 + 0.02, H);
};
// Фрукты на блюде: апельсины кружками, фондю, фруктовый стол
B.fruitplate = (K) => {
  const v = K.plate(1.25); const t = K.title;
  const L = new K.Layout({ radius: v.radius * 1.3, rng: K.rng, surface: v.surface }); K.layouts.push(L);
  if (/фондю/.test(t)) { const pot = K.mesh(K.lathe([[0, 0], [0.22, 0], [0.3, 0.2], [0.28, 0.28], [0.25, 0.28], [0.26, 0.2], [0.2, 0.04], [0, 0.04]], 48), K.mat('#7a2a1a', { roughness: 0.3, clearcoat: 0.8 })); pot.position.y = v.surface(); K.root.add(pot); const ch = K.mesh(new THREE.CircleGeometry(0.25, 40).rotateX(-Math.PI / 2), K.glossM('#2a1208')); ch.position.y = v.surface() + 0.24; K.root.add(ch); L.reserve(0, 0, 0.32, 0.3); }
  const ks = K.R.fruit.length ? K.R.fruit.map((x) => x.k) : ['orange'];
  for (let i = 0; i < 12; i++) { const k = ks[i % ks.length]; const p = K.fruitPiece(k, 1.1); if (!p) continue; const it = L.place(p.r, p.h, { tries: 80 }); if (!it) continue; p.obj.position.set(it.x, it.y0, it.z); p.obj.userData = { loose: true, r: p.r, h: p.h }; K.root.add(p.obj); }
  if (/апельсин/.test(t)) K.dust('#8a4a1e', 0, 0, 0.7, v.surface() + 0.05, 500);
  if (/сочник/.test(t)) { /* сочники — песочные полумесяцы с творогом */ }
};

// Кекс-«кирпичик»: трещина сверху, глазурь стекает, пара ломтиков
B.loaf = (K) => {
  const v = K.vessel(K.board(2.4, 1.3)); const y0 = v.surface();
  const col = K.choc ? '#4a2a18' : /лимон/.test(K.title) ? '#e8b862' : '#d09a52';
  const loaf = K.mesh(K.displace((() => { const g = new THREE.BoxGeometry(1.1, 0.42, 0.5, 20, 8, 10); const p = g.attributes.position; const v3 = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v3.fromBufferAttribute(p, i); const n = v3.clone().normalize().multiplyScalar(v3.length()); v3.lerp(n, 0.25); if (v3.y > 0.15) v3.y += 0.08 * Math.cos(v3.z * 5) * (1 - Math.abs(v3.x) / 0.6); p.setXYZ(i, v3.x, v3.y, v3.z); } g.computeVertexNormals(); g.translate(0, 0.21, 0); return g; })(), 0.008, 8), K.crustM(col));
  loaf.position.set(-0.25, y0, 0); K.root.add(loaf);
  const crack = K.mesh(K.displace(new THREE.BoxGeometry(0.8, 0.03, 0.06, 20, 1, 2), 0.01, 18), K.crumbM('#f2d49a')); crack.position.set(-0.25, y0 + 0.5, 0); K.root.add(crack);
  if (/лимон|глазур/.test(K.title)) { const gl = K.mesh(K.displace(new THREE.BoxGeometry(1.0, 0.03, 0.46, 20, 1, 8), 0.01, 7), K.mat('#fbf8ee', { roughness: 0.2, clearcoat: 0.8 })); gl.position.set(-0.25, y0 + 0.47, 0); K.root.add(gl); for (let i = 0; i < 8; i++) { const d = K.mesh(new THREE.CapsuleGeometry(0.02, 0.06 + K.rng() * 0.1, 4, 8), K.mat('#fbf8ee', { roughness: 0.2, clearcoat: 0.8 })); d.position.set(-0.7 + i * 0.13, y0 + 0.4, 0.25 * (i % 2 ? 1 : -1)); K.root.add(d); } }
  for (let i = 0; i < 2; i++) { const sl = K.mesh(new THREE.BoxGeometry(0.12, 0.42, 0.5), [K.crustM(col), K.crustM(col), K.crustM(col), K.crustM(col), K.crumbM('#f0cf8a'), K.crumbM('#f0cf8a')]); sl.rotation.set(-Math.PI / 2, 0, 0.3 + i * 0.4); sl.position.set(0.55 + i * 0.1, y0 + 0.06 + i * 0.12, 0.05 - i * 0.08); K.root.add(sl); }
  const L = new K.Layout({ radius: v.radius, rng: K.rng, surface: v.surface, shape: 'rect', halfX: v.halfX, halfZ: v.halfZ }); K.layouts.push(L);
};
