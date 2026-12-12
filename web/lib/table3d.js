// Сервировка для 3D-блюд Foodly: стиль посуды по кухне, разные столешницы, приборы и мелочи вокруг.
// Всё процедурное. Стиль выбирается детерминированно (по id рецепта) — одно блюдо всегда выглядит одинаково,
// а соседние блюда — по-разному.
import * as THREE from '../vendor/three/three.min.js';
import { mat, mesh, lathe, canvasTex, NMAP, rngFrom, Layout, piece, setTableware, displace } from './food3d.js';

const HAS_DOM = typeof document !== 'undefined';

/* ---------- Роспись посуды ---------- */
// У тела вращения (lathe) текстура лежит так: по горизонтали — угол, по вертикали — номер точки профиля.
// Поэтому полосы по вертикали = кольца на тарелке, повторы по горизонтали = радиальный узор.
function profileTex(key, pts, paint, W = 1024, H = 512) {
  return canvasTex(key, W, H, (g) => {
    const n = pts.length; const yOf = (j) => (1 - j / (n - 1)) * H;
    paint(g, W, H, yOf, n);
  });
}
const band = (g, W, y0, y1, color) => { g.fillStyle = color; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
function speckle(g, W, H, seed, colors, n, size) {
  const r = rngFrom(seed);
  for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r() * colors.length)]; g.globalAlpha = 0.3 + r() * 0.6; g.beginPath(); g.arc(r() * W, r() * H, size * (0.3 + r()), 0, 7); g.fill(); }
  g.globalAlpha = 1;
}

/** Описание стилей. base — цвет глазури, paint — роспись по профилю. Индексы точек: см. plate()/bowl() в food3d. */
const STYLES = {
  white: { base: '#f7f5ef', rough: 0.16, table: ['walnut', 'oak', 'linen', 'marble'] },
  creamGold: {
    base: '#f4ecdd', rough: 0.14, table: ['marble', 'linen', 'oak'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#f4ecdd'); const j = type === 'plate' ? 6 : 5; band(g, W, y(j) - 5, y(j) + 5, '#c49a3c'); band(g, W, y(j + 1) + 6, y(j + 1) + 10, '#d4ae55'); },
  },
  stoneGrey: {
    base: '#d8d2c6', rough: 0.45, table: ['concrete', 'oak', 'linen'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#d8d2c6'); speckle(g, W, H, 'sg', ['#6b6358', '#a89f90', '#3d3832'], 2600, 1.6); const j = type === 'plate' ? 5 : 5; band(g, W, y(j) - 7, y(j + 1) + 3, '#a88a68'); band(g, W, 0, y(1), '#b49572'); },
  },
  stoneSage: {
    base: '#8fa394', rough: 0.35, table: ['oak', 'linen', 'concrete'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#93a797'); speckle(g, W, H, 'ss', ['#566b5b', '#c7d4c6', '#3b4a40'], 2200, 1.5); const j = 5; band(g, W, y(j) - 7, y(j + 1) + 3, '#b8936c'); band(g, W, 0, y(1), '#c09c74'); },
  },
  stoneDark: {
    base: '#2f3a44', rough: 0.3, table: ['walnut', 'slate', 'concrete'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#2e3944'); speckle(g, W, H, 'sd', ['#4d6070', '#1c242b', '#8197a8'], 2400, 1.4); const j = 5; band(g, W, y(j) - 7, y(j + 1) + 3, '#9a7b5c'); band(g, W, 0, y(1), '#a5845f'); },
  },
  black: { base: '#1d1e20', rough: 0.42, table: ['walnut', 'slate', 'concrete', 'marble'] },
  // Риштанская керамика: белая глазурь, кобальт и бирюза, растительный орнамент
  lyagan: {
    base: '#f1ede2', rough: 0.12, table: ['atlas', 'walnut', 'oak'],
    paint: (g, W, H, y, n, type) => rishtan(g, W, H, y, type, ['#16469a', '#1f8fa8', '#d99a2a']),
  },
  lyaganTurq: {
    base: '#eef2ec', rough: 0.12, table: ['atlas', 'oak', 'walnut'],
    paint: (g, W, H, y, n, type) => rishtan(g, W, H, y, type, ['#11798f', '#2aa79a', '#1d3f86']),
  },
  // Гжель: белое с синими мазками
  gzhel: {
    base: '#f8f8f6', rough: 0.1, table: ['linen', 'oak', 'checkRed'],
    paint: (g, W, H, y, n, type) => {
      band(g, W, 0, H, '#f8f8f6'); const j = type === 'plate' ? 5 : 5;
      band(g, W, y(j) - 4, y(j) + 4, '#1f3f9a');
      const r = rngFrom('gz'); g.strokeStyle = '#2348a8'; g.fillStyle = '#2348a8';
      for (let i = 0; i < 18; i++) { const x = (i + 0.5) * W / 18; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y(j + 1) + 14, 14, 9, 0, 0, Math.PI); g.stroke(); g.beginPath(); g.arc(x, y(j + 1) + 30, 4, 0, 7); g.fill(); }
      if (type === 'plate') for (let i = 0; i < 8; i++) { const x = (i + 0.5) * W / 8; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(x, y(9) - 8, 22, 40 + r() * 10, 0, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#f8f8f6'; g.beginPath(); g.ellipse(x + 6, y(9) - 14, 6, 18, 0.3, 0, 7); g.fill(); g.fillStyle = '#2348a8'; }
    },
  },
  enamel: {
    base: '#f4f4f0', rough: 0.08, table: ['checkBlue', 'linen', 'oak'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#f5f5f1'); const j = type === 'plate' ? 5 : 5; band(g, W, y(j) - 9, y(j + 1) + 4, '#1e2f6a'); speckle(g, W, H, 'en', ['#d9d9d3'], 300, 1.2); },
  },
  terracotta: {
    base: '#b9643d', rough: 0.55, table: ['oak', 'rustic', 'linen'],
    paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#b9643d'); speckle(g, W, H, 'tc', ['#8d4528', '#d47e52'], 1500, 1.8); const j = type === 'plate' ? 7 : 6; band(g, W, y(j), 0, '#d98c4a'); band(g, W, y(j) - 3, y(j) + 3, '#7a3a1e'); },
  },
  // Талавера (Мексика/Испания): белая глазурь, синие и жёлтые узоры
  talavera: {
    base: '#f5f0e2', rough: 0.12, table: ['rustic', 'oak', 'linen'],
    paint: (g, W, H, y, n, type) => {
      band(g, W, 0, H, '#f5f0e2'); const j = 5;
      band(g, W, y(j) - 6, y(j) + 6, '#1b3d8f');
      for (let i = 0; i < 24; i++) { const x = (i + 0.5) * W / 24; g.fillStyle = i % 2 ? '#e2a521' : '#1b3d8f'; g.beginPath(); g.moveTo(x, y(j + 1) + 4); g.lineTo(x - 10, y(j + 1) + 26); g.lineTo(x + 10, y(j + 1) + 26); g.fill(); }
      if (type === 'plate') for (let i = 0; i < 6; i++) { const x = (i + 0.5) * W / 6; g.fillStyle = '#d0402a'; g.beginPath(); g.arc(x, y(9.4), 10, 0, 7); g.fill(); }
    },
  },
  // Синий кобальт по белому (Китай)
  blueWhite: {
    base: '#f6f7f8', rough: 0.08, table: ['walnut', 'linen', 'slate'],
    paint: (g, W, H, y, n, type) => {
      band(g, W, 0, H, '#f6f7f8'); const j = 5;
      band(g, W, y(j) - 3, y(j) + 3, '#20468f');
      g.strokeStyle = '#20468f'; g.lineWidth = 3;
      for (let i = 0; i < 32; i++) { const x = i * W / 32; g.beginPath(); g.moveTo(x, y(j + 1) + 8); g.quadraticCurveTo(x + 16, y(j + 1) + 24, x + 32, y(j + 1) + 8); g.stroke(); }
      if (type === 'bowl') { g.lineWidth = 4; for (let i = 0; i < 6; i++) { const x = (i + 0.5) * W / 6; g.beginPath(); g.arc(x, y(3), 26, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y(3), 12, 0, 7); g.stroke(); } }
    },
  },
  pastelPink: { base: '#f2d4d2', rough: 0.15, table: ['marble', 'linen'], paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#f2d4d2'); band(g, W, y(5) - 4, y(5) + 4, '#c9a14c'); } },
  pastelMint: { base: '#d2eadf', rough: 0.15, table: ['marble', 'oak', 'linen'], paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#d2eadf'); band(g, W, y(5) - 4, y(5) + 4, '#c9a14c'); } },
  copper: { base: '#e8e1d2', rough: 0.2, table: ['walnut', 'rustic'], paint: (g, W, H, y, n, type) => { band(g, W, 0, H, '#ebe3d2'); band(g, W, y(5) - 8, y(6) + 6, '#a4552c'); speckle(g, W, H, 'cp', ['#c79a7a'], 400, 1.4); } },
};

function rishtan(g, W, H, y, type, [c1, c2, c3]) {
  band(g, W, 0, H, '#f1ede2');
  const r = rngFrom(`r${c1}`);
  // широкая кайма по бортику
  const j0 = 5; const j1 = type === 'plate' ? 8 : 7;
  band(g, W, y(j0) - 8, y(j0) + 8, c1);
  const n1 = 14;
  for (let i = 0; i < n1; i++) {
    const x = (i + 0.5) * W / n1; const yy = (y(j0 + 1) + y(j1)) / 2; const hh = Math.abs(y(j1) - y(j0 + 1));
    g.fillStyle = c2; g.beginPath(); g.ellipse(x, yy, W / n1 * 0.36, hh * 0.42, 0, 0, 7); g.fill();
    g.fillStyle = c1; g.beginPath(); g.ellipse(x, yy, W / n1 * 0.16, hh * 0.3, 0, 0, 7); g.fill();
    g.fillStyle = c3; g.beginPath(); g.arc(x + W / n1 / 2, yy, 6, 0, 7); g.fill();
  }
  // «хлопковые коробочки» (пахта) в центре — радиальные лепестки
  if (type === 'plate') {
    const yIn = y(j1 + 1); const yC = y(10);
    for (let i = 0; i < 8; i++) {
      const x = (i + 0.5) * W / 8;
      g.fillStyle = c1; g.beginPath(); g.ellipse(x, (yIn + yC) / 2, W / 8 * 0.32, Math.abs(yC - yIn) * 0.45, 0, 0, 7); g.fill();
      g.fillStyle = c2; g.beginPath(); g.ellipse(x, (yIn + yC) / 2, W / 8 * 0.14, Math.abs(yC - yIn) * 0.3, 0, 0, 7); g.fill();
      g.fillStyle = '#f1ede2'; g.beginPath(); g.arc(x, (yIn + yC) / 2, 7, 0, 7); g.fill();
    }
    band(g, W, yC - 14, yC, c1);
  } else {
    // пиала/коса: кайма снаружи
    for (let i = 0; i < 20; i++) { const x = (i + 0.5) * W / 20; g.fillStyle = i % 2 ? c1 : c2; g.beginPath(); g.ellipse(x, y(3), 16, 30, 0, 0, 7); g.fill(); }
  }
  void r;
}

/** Материал посуды для стиля. */
function vesselMaterial(styleName, kind, pts) {
  const S = STYLES[styleName] || STYLES.white;
  if (kind === 'board') return null; // доски — по своей логике (дерево/сланец)
  const tex = S.paint && HAS_DOM ? profileTex(`tw-${styleName}-${kind}-${pts.length}-${pts[5]?.[0]?.toFixed(2)}`, pts, (g, W, H, y, n) => S.paint(g, W, H, y, n, kind)) : null;
  return mat(tex ? '#ffffff' : S.base, { roughness: S.rough, clearcoat: S.rough < 0.3 ? 0.9 : 0.25, clearcoatRoughness: 0.12, tex: tex || undefined, nmap: NMAP.glaze() || undefined, nscale: 0.5 });
}

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
/** Стиль посуды и стол для рецепта. */
export function styleFor(recipe) {
  const rng = rngFrom(`${recipe.id || recipe.title}-tw`);
  const cz = recipe.cuisine || ''; const cat = recipe.cat;
  let style;
  if (/Узбек|Таджик|Туркмен|Киргиз|Казах|Афган|Уйгур/.test(cz)) style = pick(rng, ['lyagan', 'lyagan', 'lyaganTurq']);
  else if (/Япон|Корей/.test(cz)) style = pick(rng, ['stoneDark', 'black', 'stoneSage', 'stoneGrey']);
  else if (/Китай|Тайван|Вьет|Сингап|Малай/.test(cz)) style = pick(rng, ['blueWhite', 'blueWhite', 'stoneSage', 'white']);
  else if (/Тай|Индонез|Бирман|Филипп|Азиат/.test(cz)) style = pick(rng, ['stoneSage', 'stoneDark', 'blueWhite', 'white']);
  else if (/Русск|Украин|Белорус|Татар|Восточноевр/.test(cz)) style = pick(rng, ['gzhel', 'enamel', 'white', 'stoneGrey', 'creamGold']);
  else if (/Мексик|Испан|Перу|Колумб|Чили|Аргент|Бразил|Кубин|Венесуэл|Карибск|Ямайск|Португал/.test(cz)) style = pick(rng, ['talavera', 'terracotta', 'terracotta', 'stoneGrey']);
  else if (/Марокк|Тунис|Алжир|Египет|Ливан|Иран|Ирак|Турец|Ближневост|Израил|Палест|Иордан|Саудов|Азерб|Армян|Грузин|Индий|Пакист|Непал|Шри|Эфиоп/.test(cz)) style = pick(rng, ['copper', 'terracotta', 'lyaganTurq', 'white', 'stoneGrey']);
  else if (cat === 'dessert' || cat === 'baking') style = pick(rng, ['pastelPink', 'pastelMint', 'creamGold', 'white', 'stoneGrey']);
  else style = pick(rng, ['white', 'white', 'creamGold', 'stoneGrey', 'black', 'stoneSage', 'stoneDark']);
  const S = STYLES[style];
  let table = pick(rng, S.table);
  if (cat === 'drink') table = pick(rng, ['marble', 'walnut', 'slate', 'oak']);
  return { name: style, table, rng };
}

// Подключаемся к food3d: buildDish спросит стиль для каждого рецепта.
setTableware((recipe) => {
  const st = styleFor(recipe);
  return { ...st, material: (kind, pts) => (kind === 'board' ? boardMaterial(recipe, st) : vesselMaterial(st.name, kind, pts)) };
});

function boardMaterial(recipe, st) {
  // суши и закуски у японцев — на сланце, остальное — на дереве разных пород
  if (/Япон|Корей/.test(recipe.cuisine || '') || st.table === 'slate') return mat('#2b2d30', { roughness: 0.75, nmap: NMAP.stone() || undefined, nscale: 0.8 });
  const tones = ['#b8895a', '#9c6b3e', '#c9a171', '#7a5230'];
  const c = tones[Math.floor(st.rng() * tones.length)];
  const t = canvasTex(`board-${c}`, 512, 512, (g, w, h) => {
    g.fillStyle = c; g.fillRect(0, 0, w, h); const r = rngFrom(c);
    for (let i = 0; i < 160; i++) { const y = r() * h; g.strokeStyle = `rgba(60,35,15,${0.05 + r() * 0.16})`; g.lineWidth = 0.6 + r() * 2.6; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 60 + i) * 5 + r() * 1.5); g.stroke(); }
    for (let i = 0; i < 30; i++) { g.strokeStyle = 'rgba(40,20,8,.1)'; g.lineWidth = 1; const x = r() * w; const y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 + r() * 60, y + (r() - 0.5) * 6); g.stroke(); } // следы ножа
  });
  return mat(t ? '#ffffff' : c, { roughness: 0.6, tex: t || undefined, nmap: NMAP.wood() || undefined, nscale: 0.7 });
}

/* ---------- Столешницы ---------- */
const TABLES = {
  walnut: () => woodTable('walnut', '#4a3324', ['20,10,5', '120,85,55'], 0.5),
  oak: () => woodTable('oak', '#b38a5e', ['80,50,25', '210,180,140'], 0.55),
  rustic: () => woodTable('rustic', '#7a5638', ['40,25,12', '160,120,80'], 0.7, true),
  marble: () => {
    const t = canvasTex('t-marble', 1024, 1024, (g, w, h) => {
      g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h); const r = rngFrom('tm');
      for (let i = 0; i < 34; i++) { g.strokeStyle = `rgba(${90 + r() * 40},${90 + r() * 40},${100 + r() * 40},${0.06 + r() * 0.2})`; g.lineWidth = 0.6 + r() * (i < 8 ? 5 : 1.6); let x = r() * w; let y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 40; k++) { x += (r() - 0.35) * 46; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
    }, [2, 2]);
    return { map: t, color: '#ecebe6', roughness: 0.18, clearcoat: 0.6, nmap: NMAP.glaze() };
  },
  slate: () => ({ map: canvasTex('t-slate', 512, 512, (g, w, h) => { g.fillStyle = '#34373b'; g.fillRect(0, 0, w, h); speckle(g, w, h, 'tsl', ['#2a2c2f', '#45494e', '#3c3f43'], 3000, 3); }, [3, 3]), color: '#34373b', roughness: 0.8, nmap: NMAP.stone() }),
  concrete: () => ({ map: canvasTex('t-conc', 512, 512, (g, w, h) => { g.fillStyle = '#a7a39b'; g.fillRect(0, 0, w, h); speckle(g, w, h, 'tcn', ['#8f8b84', '#bdb9b1', '#7d7a74'], 4000, 2); }, [3, 3]), color: '#a7a39b', roughness: 0.85, nmap: NMAP.stone() }),
  linen: () => cloth('linen', '#e7ddcc', null),
  checkRed: () => cloth('checkRed', '#f3efe8', '#b8322a'),
  checkBlue: () => cloth('checkBlue', '#f3efe8', '#2f4f8a'),
  // Атлас/адрас — узбекская ткань «икат» с размытым узором
  atlas: () => ({
    map: canvasTex('t-atlas', 1024, 1024, (g, w, h) => {
      const cols = ['#b51f3b', '#f2b51d', '#1d4fa0', '#1f8a6a', '#f4efe4', '#5a1f6a'];
      const r = rngFrom('atl');
      g.fillStyle = '#2a1a3a'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        for (let k = 0; k < 6; k++) {
          const cx = (k + 0.5) * w / 6; const d = (x - cx) / (w / 12);
          if (Math.abs(d) > 1) continue;
          g.fillStyle = cols[(k + Math.floor(r() * 1.2)) % cols.length];
          for (let yy = 0; yy < h; yy += h / 8) { const shape = Math.cos(d * Math.PI / 2) * (h / 16) + (r() - 0.5) * 10; g.fillRect(x, yy + h / 16 - shape, 4, shape * 2); }
        }
      }
    }, [2, 2]),
    color: '#ffffff', roughness: 0.75, sheen: 0.6, nmap: NMAP.linen(),
  }),
};
function woodTable(key, base, tones, rough, planks = false) {
  return {
    map: canvasTex(`t-${key}`, 1024, 1024, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h); const r = rngFrom(key);
      for (let i = 0; i < 300; i++) { const y = r() * h; g.strokeStyle = `rgba(${r() > 0.5 ? tones[0] : tones[1]},${0.05 + r() * 0.16})`; g.lineWidth = 0.8 + r() * 3; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 24) g.lineTo(x, y + Math.sin(x / 90 + i) * 4); g.stroke(); }
      for (let i = 0; i < 6; i++) { const x0 = r() * w; const y0 = r() * h; for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(${tones[0]},.18)`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x0, y0, 10 + k * 7, 4 + k * 3, 0, 0, 7); g.stroke(); } } // сучки
      const n = planks ? 5 : 4; for (let i = 1; i < n; i++) { g.fillStyle = 'rgba(10,5,2,.55)'; g.fillRect(0, (h / n) * i - 2, w, 4); }
    }, [3, 3]),
    color: '#ffffff', roughness: rough, nmap: NMAP.wood(),
  };
}
function cloth(key, base, check) {
  return {
    map: canvasTex(`t-${key}`, 512, 512, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      if (check) { g.fillStyle = check; g.globalAlpha = 0.5; for (let i = 0; i < 8; i += 2) { g.fillRect(i * w / 8, 0, w / 8, h); g.fillRect(0, i * h / 8, w, h / 8); } g.globalAlpha = 1; }
      speckle(g, w, h, key, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.1)'], 3000, 1);
    }, [4, 4]),
    color: '#ffffff', roughness: 0.9, sheen: 0.5, nmap: NMAP.linen(),
  };
}

/** Применить столешницу к полу студии. */
export function applyTable(ground, name) {
  const T = (TABLES[name] || TABLES.walnut)();
  const m = ground.material;
  m.map = T.map || null; m.color.set(T.map ? '#ffffff' : T.color); m.roughness = T.roughness;
  m.normalMap = T.nmap || null; if (m.normalMap) m.normalScale = new THREE.Vector2(0.6, 0.6);
  m.needsUpdate = true;
  return T;
}

/* ---------- Приборы и мелочи ---------- */
const steel = () => mat('#d4d7dc', { roughness: 0.18, metalness: 1 });
const brass = () => mat('#c8a25a', { roughness: 0.25, metalness: 1 });
function fork(metal = steel()) {
  const g = new THREE.Group();
  const sh = new THREE.Shape(); sh.moveTo(-0.025, 0); sh.lineTo(-0.045, 0.5); sh.quadraticCurveTo(0, 0.56, 0.045, 0.5); sh.lineTo(0.025, 0); sh.quadraticCurveTo(0, -0.03, -0.025, 0);
  const handle = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 16 });
  handle.rotateX(-Math.PI / 2); g.add(mesh(handle, metal));
  const head = new THREE.Shape(); head.moveTo(-0.045, 0); head.lineTo(-0.06, -0.1); head.lineTo(0.06, -0.1); head.lineTo(0.045, 0); head.closePath();
  const hg = new THREE.ExtrudeGeometry(head, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }); hg.rotateX(-Math.PI / 2); g.add(mesh(hg, metal));
  for (let i = 0; i < 4; i++) { const t = mesh(new THREE.BoxGeometry(0.018, 0.012, 0.16), metal); t.position.set(-0.045 + i * 0.03, 0.012, 0.17); g.add(t); }
  g.children.forEach((c) => { c.position.y += 0.006; });
  return g;
}
function knife(metal = steel()) {
  const g = new THREE.Group();
  const bl = new THREE.Shape(); bl.moveTo(-0.03, 0); bl.lineTo(-0.035, 0.36); bl.quadraticCurveTo(0.02, 0.4, 0.035, 0.3); bl.lineTo(0.03, 0); bl.closePath();
  const bg = new THREE.ExtrudeGeometry(bl, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 }); bg.rotateX(-Math.PI / 2); bg.translate(0, 0.006, -0.36);
  g.add(mesh(bg, metal));
  const hd = mesh(new THREE.CapsuleGeometry(0.028, 0.32, 6, 14), metal); hd.rotation.x = Math.PI / 2; hd.scale.set(1, 1, 0.75); hd.position.set(0, 0.022, 0.2); g.add(hd);
  return g;
}
function spoon(metal = steel(), small = false) {
  const g = new THREE.Group(); const s = small ? 0.75 : 1;
  const b = new THREE.SphereGeometry(0.08, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); b.scale(0.75, 0.3, 1.1);
  const bowlM = mesh(b, mat('#d4d7dc', { roughness: 0.15, metalness: 1, side: THREE.DoubleSide })); bowlM.position.set(0, 0.03, -0.1); g.add(bowlM);
  const hd = mesh(new THREE.CapsuleGeometry(0.018, 0.5, 4, 10), metal); hd.rotation.x = Math.PI / 2 - 0.08; hd.scale.set(1.4, 1, 0.5); hd.position.set(0, 0.03, 0.24); g.add(hd);
  g.scale.setScalar(s); return g;
}
function chopsticks() {
  const g = new THREE.Group(); const m = mat('#2a1d18', { roughness: 0.25, clearcoat: 0.9 });
  for (const dx of [-0.03, 0.03]) { const c = mesh(new THREE.CylinderGeometry(0.008, 0.016, 0.95, 12), m); c.rotation.x = Math.PI / 2; c.position.set(dx, 0.06, 0); c.rotation.z = dx * 0.6; g.add(c); }
  const rest = mesh(new THREE.CapsuleGeometry(0.035, 0.14, 6, 12), mat('#e9e3d6', { roughness: 0.2, clearcoat: 0.8 })); rest.rotation.z = Math.PI / 2; rest.position.set(0, 0.03, -0.3); g.add(rest);
  return g;
}
function napkin(color, rng) {
  const geo = new THREE.PlaneGeometry(0.9, 0.62, 40, 28); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); const z = p.getZ(i); p.setY(i, 0.004 + Math.max(0, Math.sin(x * 9 + rng() * 0.2) * 0.01) + (Math.abs(z) > 0.28 ? 0.01 : 0) + Math.sin(x * 3 + z * 5) * 0.004); }
  geo.computeVertexNormals();
  const tex = canvasTex(`nap-${color}`, 256, 256, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); });
  const m = mesh(geo, mat(tex ? '#ffffff' : color, { roughness: 0.92, sheen: 0.5, side: THREE.DoubleSide, tex: tex || undefined, nmap: NMAP.linen() || undefined, nscale: 0.8 }));
  m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m);
  // складка
  const fold = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 12, 1, true, 0, Math.PI), m.material); fold.rotation.z = Math.PI / 2; fold.position.set(0, 0.006, 0.31); g.add(fold);
  return g;
}
function waterGlass() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0], [0.22, 0], [0.23, 0.04], [0.26, 0.72], [0.245, 0.72], [0.215, 0.06], [0, 0.06]], 64), mat('#ffffff', { physical: true, roughness: 0.03, transmission: 1, thickness: 0.05, ior: 1.5, transparent: true }));
  body.castShadow = false; g.add(body);
  const water = mesh(new THREE.CylinderGeometry(0.238, 0.217, 0.44, 48), mat('#dff1f5', { physical: true, roughness: 0.02, transmission: 0.95, thickness: 0.4, ior: 1.33, transparent: true }));
  water.position.y = 0.06 + 0.22; water.castShadow = false; g.add(water);
  return g;
}
function saltBowl() {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.12, 0], [0.16, 0.08], [0.15, 0.09], [0.1, 0.03], [0, 0.03]], 40), mat('#f1ede4', { roughness: 0.2, clearcoat: 0.8 })));
  const salt = mesh(displace(new THREE.SphereGeometry(0.12, 20, 8, 0, 6.29, 0, Math.PI / 2).scale(1, 0.35, 1), 0.008, 40), mat('#fbfbf8', { roughness: 0.9 })); salt.position.y = 0.04; g.add(salt);
  return g;
}
function teapot(color) {
  const g = new THREE.Group(); const m = mat(color, { roughness: 0.12, clearcoat: 0.9 });
  g.add(mesh(lathe([[0, 0], [0.2, 0], [0.32, 0.12], [0.34, 0.26], [0.26, 0.42], [0.12, 0.46], [0.13, 0.5], [0, 0.5]], 48), m));
  const sp = mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.3, 12), m); sp.position.set(0.38, 0.3, 0); sp.rotation.z = -0.9; g.add(sp);
  const hd = mesh(new THREE.TorusGeometry(0.12, 0.025, 8, 20, Math.PI), m); hd.position.set(-0.32, 0.28, 0); hd.rotation.z = Math.PI / 2; g.add(hd);
  const knob = mesh(new THREE.SphereGeometry(0.04, 12, 8), m); knob.position.y = 0.53; g.add(knob);
  return g;
}
function piyola(style) {
  const g = new THREE.Group();
  const pts = [[0, 0], [0.07, 0], [0.075, 0.02], [0.14, 0.15], [0.15, 0.16], [0.14, 0.16], [0.13, 0.15], [0.07, 0.03], [0, 0.03]];
  g.add(mesh(lathe(pts, 48), vesselMaterial(style, 'bowl', pts)));
  const tea = mesh(new THREE.CircleGeometry(0.128, 32).rotateX(-Math.PI / 2), mat('#b8742a', { roughness: 0.05, clearcoat: 1 })); tea.position.y = 0.12; g.add(tea);
  return g;
}
function lepeshka() {
  const g = new THREE.Group();
  const sear = canvasTex('lep-sear', 256, 256, (gx, w, h) => { gx.fillStyle = '#d2924a'; gx.fillRect(0, 0, w, h); const r = rngFrom('lep'); for (let i = 0; i < 200; i++) { gx.fillStyle = `rgba(90,40,10,${r() * 0.3})`; gx.beginPath(); gx.arc(r() * w, r() * h, 2 + r() * 8, 0, 7); gx.fill(); } });
  if (sear) sear.userData.n = 'crust';
  const o = mesh(lathe([[0, 0], [0.5, 0], [0.56, 0.03], [0.58, 0.1], [0.53, 0.15], [0.4, 0.14], [0.33, 0.07], [0, 0.06]], 64), mat(sear ? '#ffffff' : '#d2924a', { roughness: 0.6, tex: sear || undefined }));
  g.add(o);
  const dot = new THREE.CylinderGeometry(0.01, 0.01, 0.01, 6); const dm = mat('#7a4518');
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 6 + ring * 7; i++) { const a = (i / (6 + ring * 7)) * 6.28; const d = 0.05 + ring * 0.08; const m2 = mesh(dot, dm); m2.position.set(Math.cos(a) * d, 0.062, Math.sin(a) * d); g.add(m2); }
  return g;
}
function herbSprig(rng) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const p = piece(rng() > 0.5 ? 'parsley' : 'basil', rng, 2.2); if (p) { p.obj.position.set((rng() - 0.5) * 0.12, 0, (rng() - 0.5) * 0.12); g.add(p.obj); } }
  return g;
}
function lemonHalf() {
  const g = new THREE.Group();
  const peel = mesh(new THREE.SphereGeometry(0.13, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, 1), mat('#f2cf2a', { roughness: 0.4, clearcoat: 0.5, nmap: NMAP.skin() || undefined, nscale: 1.5 }));
  peel.rotation.x = Math.PI / 2; peel.position.y = 0.13; g.add(peel);
  const face = canvasTex('lemonface', 256, 256, (gx, w, h) => { gx.fillStyle = '#fbf3c4'; gx.fillRect(0, 0, w, h); for (let i = 0; i < 10; i++) { const a0 = (i / 10) * 6.28 + 0.05; gx.fillStyle = '#f6dc55'; gx.beginPath(); gx.moveTo(w / 2, h / 2); gx.arc(w / 2, h / 2, 112, a0, a0 + 0.53); gx.closePath(); gx.fill(); } });
  const f = mesh(new THREE.CircleGeometry(0.125, 32), mat(face ? '#ffffff' : '#f6dc55', { roughness: 0.25, clearcoat: 0.8, tex: face || undefined })); f.position.set(0, 0.13, 0.001); g.add(f);
  g.rotation.x = -0.15; return g;
}

/**
 * Разложить на столе приборы и мелочи вокруг блюда так, чтобы ничего не пересекалось.
 * dish — результат buildDish. Возвращает группу (её можно убрать целиком).
 */
export function dressTable(recipe, dish) {
  const rng = rngFrom(`${recipe.id || recipe.title}-props`);
  const g = new THREE.Group(); g.name = 'props';
  const box = new THREE.Box3().setFromObject(dish.group);
  const R = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 + 0.08;
  const L = new Layout({ radius: R + 2.2, rng, surface: () => 0 });
  L.reserve(0, 0, R, 3);
  const cz = recipe.cuisine || ''; const kind = dish.kind; const cat = recipe.cat;
  const asian = /Япон|Корей|Китай|Вьет|Тайван|Сингап/.test(cz);
  const uz = /Узбек|Таджик|Туркмен|Киргиз|Казах|Афган|Уйгур/.test(cz);
  const add = (obj, r, ang, dist, rotY = 0) => {
    const a = ang + (rng() - 0.5) * 0.25; const d = R + dist + r;
    const x = Math.cos(a) * d; const z = Math.sin(a) * d;
    if (!L.free(x, z, r, 0, 1, 0)) return false;
    L.reserve(x, z, r, 1); obj.position.set(x, 0, z); obj.rotation.y = rotY; obj.userData.prop = true; g.add(obj); return true;
  };
  // ракурс камеры по умолчанию смотрит со стороны +z (yaw≈0.45): приборы — справа и спереди, мелочи — сзади
  if (kind.startsWith('drink')) {
    const coaster = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.02, 48), mat(rng() > 0.5 ? '#3a2a20' : '#c9b79a', { roughness: 0.85, nmap: NMAP.linen() || undefined }));
    coaster.position.y = 0.01; coaster.userData.prop = true; g.add(coaster);
    if (rng() > 0.4) add(lemonHalf(), 0.16, -2.2, 0.15);
    if (rng() > 0.5) add(herbSprig(rng), 0.12, 2.6, 0.25);
    return g;
  }
  const napkinColors = ['#e9e1d3', '#8ea08a', '#c4704f', '#33415c', '#f4f1ea', '#b9a07a'];
  if (rng() > 0.25) add(napkin(napkinColors[Math.floor(rng() * napkinColors.length)], rng), 0.42, 0.35, 0.05, Math.PI / 2 + 0.3);
  if (asian) add(chopsticks(), 0.25, 0.05, 0.1, 0.1);
  else if (kind === 'soup' || kind === 'noodlesoup' || kind.startsWith('porridge') || kind === 'cups') add(spoon(cat === 'dessert' ? brass() : steel()), 0.2, 0.1, 0.06, 0.12);
  else if (cat === 'dessert' || cat === 'baking') { const f = fork(rng() > 0.5 ? brass() : steel()); f.scale.setScalar(0.8); add(f, 0.18, 0.15, 0.06, 0.15); }
  else if (kind !== 'board' && kind !== 'sushi') {
    const pair = new THREE.Group(); const f = fork(); f.position.x = -0.1; const k = knife(); k.position.x = 0.1; pair.add(f, k);
    add(pair, 0.26, 0.05, 0.08, 0.08);
  }
  if (uz) { add(lepeshka(), 0.6, -2.4, 0.15, rng() * 6); if (rng() > 0.3) add(piyola(dish.style || 'lyagan'), 0.17, 2.2, 0.1); if (rng() > 0.6) add(teapot(rng() > 0.5 ? '#1b4f9c' : '#f1ede2'), 0.4, 2.7, 0.3); }
  else {
    if (rng() > 0.45 && cat !== 'dessert') add(waterGlass(), 0.28, -2.5, 0.2);
    if (rng() > 0.55) add(saltBowl(), 0.17, 2.4, 0.1);
    if (kind === 'fish' || (rng() > 0.7 && ['main', 'salad'].includes(cat))) add(lemonHalf(), 0.16, -0.9, 0.05);
    if (rng() > 0.5) add(herbSprig(rng), 0.13, 1.9, 0.08);
  }
  return g;
}

/** Ракурс для фото блюда: у каждого блюда свой, но в разумных пределах. */
export function cameraFor(recipe, kind) {
  const rng = rngFrom(`${recipe.id || recipe.title}-cam`);
  if (kind.startsWith('drink')) return { pitch: 0.22 + rng() * 0.16, yaw: 0.2 + rng() * 0.6, pad: 1.18 };
  if (['pizza', 'board', 'sushi', 'skewers'].includes(kind)) return { pitch: 0.95 + rng() * 0.35, yaw: rng() * 0.9 - 0.2, pad: 0.95 };
  if (['cake', 'cups', 'scoops', 'burger', 'sandwich'].includes(kind) || recipe.cat === 'dessert') return { pitch: 0.45 + rng() * 0.25, yaw: 0.2 + rng() * 0.8, pad: 1.0 };
  return { pitch: 0.7 + rng() * 0.35, yaw: rng() * 1.1 - 0.15, pad: 0.98 };
}
