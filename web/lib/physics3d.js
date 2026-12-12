// Лёгкая физика для 3D-еды Foodly (без внешних библиотек).
// Каждый кусок — вертикальный цилиндр (радиус следа r, высота h), как в раскладке food3d.
// Поверхность — функция высоты ground(x, z): посуда + неподвижные части блюда (горка риса, торт).
// Есть гравитация, отскок, трение, качение, столкновения кусков между собой, засыпание.
// В воздухе куски кувыркаются, а приземлившись — ложатся плашмя (как настоящие ломтики).
import * as THREE from '../vendor/three/three.min.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

/** Нормаль поверхности по разностям высот. */
function groundNormal(ground, x, z, e = 0.02, out = new THREE.Vector3()) {
  const hx = ground(x + e, z) - ground(x - e, z);
  const hz = ground(x, z + e) - ground(x, z - e);
  return out.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
}

export class Body {
  constructor(obj, { r, h, mass = 1, restQ = null }) {
    this.obj = obj; this.r = Math.max(0.01, r * 0.82); this.h = Math.max(0.01, h);
    this.mass = mass; this.inv = 1 / mass;
    this.p = obj.position.clone(); // p.y — низ куска
    this.v = new THREE.Vector3();
    this.w = new THREE.Vector3(); // угловая скорость (рад/с)
    this.restQ = (restQ || obj.quaternion).clone(); // как кусок лежит в покое
    this.q = obj.quaternion.clone();
    this.onGround = false; this.still = 0; this.sleeping = false;
    this.home = obj.position.clone();
  }
  wake() { this.sleeping = false; this.still = 0; }
  impulse(ix, iy, iz, spin = 0) {
    this.wake();
    this.v.x += ix * this.inv; this.v.y += iy * this.inv; this.v.z += iz * this.inv;
    if (spin) this.w.set((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
  }
}

export class World {
  /**
   * ground(x, z) → высота опоры; bounds: { radius } — куски не улетают дальше (стенка посуды/стол).
   * liquid: { level, density } — в супе куски всплывают и покачиваются.
   */
  constructor({ ground = () => 0, gravity = -9.8, restitution = 0.28, friction = 0.55, bounds = null, liquid = null, scale = 1 } = {}) {
    this.ground = ground; this.g = gravity * scale; this.e = restitution; this.mu = friction;
    this.bounds = bounds; this.liquid = liquid; this.bodies = []; this.time = 0;
    this.forces = []; // (body, dt, t) => void — вихрь венчика, кипение и т. п.
  }
  add(obj, opts) { const b = new Body(obj, opts); this.bodies.push(b); return b; }
  remove(b) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  clear() { this.bodies.length = 0; this.forces.length = 0; }
  get settled() { return this.bodies.every((b) => b.sleeping); }

  step(dt) {
    dt = Math.min(dt, 1 / 20);
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.substep(h);
    this.sync();
  }

  substep(dt) {
    this.time += dt;
    const B = this.bodies; const nrm = new THREE.Vector3();
    for (const b of B) {
      if (b.sleeping) continue;
      for (const f of this.forces) f(b, dt, this.time);
      b.v.y += this.g * dt;
      // в жидкости: выталкивание и вязкость
      if (this.liquid && b.p.y + b.h * 0.5 < this.liquid.level) {
        const sub = THREE.MathUtils.clamp((this.liquid.level - b.p.y) / b.h, 0, 1);
        b.v.y += -this.g * dt * sub * (this.liquid.density ?? 1.15);
        b.v.multiplyScalar(1 - Math.min(0.9, 3.2 * dt));
        b.w.multiplyScalar(1 - Math.min(0.9, 2 * dt));
      }
      b.v.multiplyScalar(1 - 0.08 * dt); // воздух
      b.p.addScaledVector(b.v, dt);
    }
    // куски между собой: цилиндры — расталкиваем по оси наименьшего проникновения
    for (let i = 0; i < B.length; i++) {
      const a = B[i];
      for (let j = i + 1; j < B.length; j++) {
        const c = B[j];
        if (a.sleeping && c.sleeping) continue;
        const dx = c.p.x - a.p.x; const dz = c.p.z - a.p.z;
        const rr = a.r + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const overY = Math.min(a.p.y + a.h, c.p.y + c.h) - Math.max(a.p.y, c.p.y);
        if (overY <= 0) continue;
        const d = Math.sqrt(d2) || 1e-5;
        const penH = rr - d;
        const wa = a.sleeping ? 0 : a.inv; const wc = c.sleeping ? 0 : c.inv; const ws = wa + wc;
        if (!ws) continue;
        if (overY < penH) {
          // ставим друг на друга
          const top = a.p.y > c.p.y ? a : c; const bot = top === a ? c : a;
          const wt = top === a ? wa : wc; const wb = top === a ? wc : wa; const s = wt + wb || 1;
          top.p.y += overY * (wt / s); bot.p.y -= overY * (wb / s) * 0.2;
          if (top.v.y < bot.v.y) { const rel = bot.v.y - top.v.y; top.v.y += rel * (wt / s) * (1 + this.e); }
          top.v.x *= 0.96; top.v.z *= 0.96;
          if (top.v.lengthSq() < 0.0004) top.onGround = true;
        } else {
          nrm.set(dx / d, 0, dz / d);
          a.p.addScaledVector(nrm, -penH * (wa / ws)); c.p.addScaledVector(nrm, penH * (wc / ws));
          const rel = (c.v.x - a.v.x) * nrm.x + (c.v.z - a.v.z) * nrm.z;
          if (rel < 0) {
            const j2 = -(1 + this.e) * rel / ws;
            a.v.addScaledVector(nrm, -j2 * wa); c.v.addScaledVector(nrm, j2 * wc);
            if (rel < -0.3) { a.wake(); c.wake(); }
          }
        }
      }
    }
    // опора, стенки, вращение
    for (const b of B) {
      if (b.sleeping) continue;
      const gy = this.ground(b.p.x, b.p.z);
      b.onGround = b.onGround && b.p.y - gy < 0.02;
      if (b.p.y <= gy) {
        groundNormal(this.ground, b.p.x, b.p.z, 0.02, nrm);
        b.p.y = gy;
        const vn = b.v.dot(nrm);
        if (vn < 0) {
          b.v.addScaledVector(nrm, -(1 + (vn < -0.6 ? this.e : 0)) * vn);
          // трение: гасим скольжение вдоль поверхности
          tmpV.copy(b.v).addScaledVector(nrm, -b.v.dot(nrm));
          const slide = tmpV.length();
          const loss = Math.min(slide, this.mu * Math.abs(vn) + 1.6 * dt * slide);
          if (slide > 1e-6) b.v.addScaledVector(tmpV, -loss / slide);
          // качение: ось вращения перпендикулярна движению
          tmpV.crossVectors(nrm, b.v).multiplyScalar(1 / Math.max(0.03, b.r));
          b.w.lerp(tmpV, 0.35);
        }
        // уклон: скатываемся с горки
        b.v.x += nrm.x * -this.g * dt * 0.5; b.v.z += nrm.z * -this.g * dt * 0.5;
        b.onGround = true;
      }
      if (this.bounds) {
        const { radius, cx = 0, cz = 0, rim = Infinity } = this.bounds;
        const dx = b.p.x - cx; const dz = b.p.z - cz; const d = Math.hypot(dx, dz);
        if (d + b.r > radius && b.p.y < rim) {
          const k = (radius - b.r) / (d || 1);
          b.p.x = cx + dx * k; b.p.z = cz + dz * k;
          const vr = (b.v.x * dx + b.v.z * dz) / (d || 1);
          if (vr > 0) { b.v.x -= (1 + this.e) * vr * dx / (d || 1); b.v.z -= (1 + this.e) * vr * dz / (d || 1); }
        }
      }
      // ориентация: в воздухе кувыркаемся, на опоре — ложимся плашмя (тянемся к позе покоя)
      const wl = b.w.length();
      if (wl > 1e-4) { tmpQ.setFromAxisAngle(tmpV.copy(b.w).multiplyScalar(1 / wl), wl * dt); b.q.premultiply(tmpQ); }
      if (b.onGround) {
        b.w.multiplyScalar(1 - Math.min(1, 6 * dt));
        // сохраняем поворот вокруг вертикали, остальное — к позе покоя
        const yaw = Math.atan2(2 * (b.q.w * b.q.y + b.q.x * b.q.z), 1 - 2 * (b.q.y * b.q.y + b.q.z * b.q.z));
        tmpQ.setFromAxisAngle(UP, yaw).multiply(b.restQ);
        b.q.slerp(tmpQ, Math.min(1, 7 * dt));
      }
      // засыпание
      const sp = b.v.lengthSq() + b.w.lengthSq() * 0.01;
      if (b.onGround && sp < 0.0025) { b.still += dt; if (b.still > 0.45) { b.sleeping = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } } else b.still = 0;
    }
  }

  sync() { for (const b of this.bodies) { b.obj.position.copy(b.p); b.obj.quaternion.copy(b.q); } }

  /** Подбросить всё: «встряхнуть сковороду/тарелку». */
  shake(power = 1, { spin = 9, up = 1 } = {}) {
    for (const b of this.bodies) b.impulse((Math.random() - 0.5) * 1.4 * power * b.mass, (1.6 + Math.random() * 1.4) * power * up * b.mass, (Math.random() - 0.5) * 1.4 * power * b.mass, spin);
  }

  /** Толкнуть кусок в точке (тап пальцем). */
  poke(point, power = 1) {
    let hit = false;
    for (const b of this.bodies) {
      const dx = b.p.x - point.x; const dz = b.p.z - point.z; const d = Math.hypot(dx, dz);
      const R = 0.45;
      if (d > R) continue;
      const k = (1 - d / R) * power; hit = true;
      b.impulse(dx / (d || 1) * 1.2 * k * b.mass, 2.2 * k * b.mass, dz / (d || 1) * 1.2 * k * b.mass, 10 * k);
    }
    return hit;
  }

  /** Бросить куски сверху: каждый падает к своему месту. */
  dropAll({ height = [0.6, 1.6], jitter = 0.12, stagger = 0.05 } = {}) {
    this.bodies.forEach((b, i) => {
      b.p.copy(b.home);
      b.p.y += height[0] + Math.random() * (height[1] - height[0]) + i * stagger;
      b.p.x += (Math.random() - 0.5) * jitter; b.p.z += (Math.random() - 0.5) * jitter;
      b.v.set(0, 0, 0); b.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      b.q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      b.wake(); b.onGround = false;
    });
    this.sync();
  }
}

/** Профиль посуды по радиусу (внутренняя поверхность), из точек [[d, y], ...]. */
export function radialProfile(pts, { cx = 0, cz = 0, outside = null } = {}) {
  return (x, z) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const t = (d - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); }
    return outside ?? pts[pts.length - 1][1];
  };
}

/** Поверхность, на которую падают куски: посуда + неподвижные части блюда (горка риса, торт). */
export function dishGround(dish) {
  const info = dish.vessel;
  let vesselH = () => 0;
  if (info && (info.type === 'plate' || info.type === 'bowl') && info.profile) vesselH = radialProfile([[0, info.surface], ...info.profile], { outside: 0 });
  else if (info && info.type === 'board') vesselH = (x, z) => (Math.abs(x) <= info.halfX + 0.12 && Math.abs(z) <= info.halfZ + 0.12 ? info.surface : 0);
  const supports = [];
  for (const L of dish.layouts || []) for (const it of L.items) if (!it.loose && it.support && it.layer >= 0 && it.h < 2) supports.push(it);
  return (x, z) => {
    let y = vesselH(x, z);
    for (const it of supports) { const d = Math.hypot(x - it.x, z - it.z); if (d < it.r) { const t = d / it.r; y = Math.max(y, it.y0 + (it.top ?? it.h) * Math.sqrt(Math.max(0, 1 - t ** 4))); } }
    return y;
  };
}
/** Мир с физикой для блюда: только «свободные» куски (мясо, ягоды, печенье…). */
export function dishWorld(dish) {
  const ground = dishGround(dish);
  const liquidL = (dish.layouts || []).find((L) => L.liquid);
  const world = new World({ ground, liquid: liquidL ? { level: liquidL.surface(0, 0) + 0.03, density: 1.12 } : null, bounds: dish.vessel?.rim ? { radius: dish.vessel.rim * 0.98, rim: (dish.vessel.surface || 0) + 0.25 } : null });
  // физика только для кусков, лежащих на известной ей опоре (или на другом свободном куске);
  // если кусок лежит на креме/безе, о которых физика не знает, — он остаётся неподвижным
  const loose = dish.group.children.filter((o) => o.userData?.loose && o.userData.r);
  const onKnown = (o) => {
    const p = o.position; if (o.userData.liquid) return true;
    if (Math.abs(p.y - ground(p.x, p.z)) < 0.04) return true;
    return loose.some((q) => q !== o && Math.hypot(q.position.x - p.x, q.position.z - p.z) < q.userData.r + o.userData.r * 0.5 && Math.abs(q.position.y + (q.userData.h || 0) - p.y) < 0.05 && Math.abs(q.position.y - ground(q.position.x, q.position.z)) < 0.04);
  };
  loose.filter(onKnown).forEach((o) => world.add(o, { r: o.userData.r, h: o.userData.h || 0.05, mass: Math.max(0.2, o.userData.r * 8) }));
  return world;
}
