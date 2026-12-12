// Полноэкранный 3D-просмотр блюда: вращение пальцем, щипок/колесо — масштаб, автоповорот, состав.
// Есть физика: при открытии продукты падают на тарелку и укладываются; «Встряхнуть» подбрасывает их,
// касание еды — толкает кусочки в этом месте; желе дрожит.
import * as THREE from '../vendor/three/three.min.js';
import { buildDish, studio, frame } from './food3d.js';
import { applyTable, dressTable, styleFor } from './table3d.js';
import { dishWorld } from './physics3d.js';
export { dishGround, dishWorld } from './physics3d.js';
import { ING } from '../shared/ingredients.js';
import { icon } from '../icons.js';
import { esc } from './ui.js';
import { haptic } from './tg.js';

export function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function openDishViewer(recipe, { title = recipe.title } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'viewer3d';
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', `3D: ${title}`);
  wrap.innerHTML = `
    <canvas class="v3d-canvas" aria-hidden="true"></canvas>
    <div class="v3d-top">
      <button class="v3d-btn" data-close aria-label="Закрыть">${icon('x', 22)}</button>
      <div class="v3d-title"><b>${esc(title)}</b><small>3D-модель по составу рецепта · не фото</small></div>
      <button class="v3d-btn" data-spin aria-pressed="true" aria-label="Автоповорот">${icon('rotate-3d', 22)}</button>
    </div>
    <div class="v3d-hint">${icon('rotate-ccw', 14)} Вращайте · два пальца — масштаб · касание — толчок</div>
    <div class="v3d-bottom">
      <div class="v3d-actions"><button class="v3d-pill" data-shake>${icon('dices', 16)} Встряхнуть</button><button class="v3d-pill" data-drop>${icon('refresh-cw', 16)} Собрать заново</button></div>
      <div class="v3d-chips"></div>
    </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('viewer-open');
  requestAnimationFrame(() => wrap.classList.add('show'));

  let cleanup = () => {};
  const close = () => {
    cleanup(); wrap.classList.remove('show');
    document.body.classList.remove('viewer-open');
    setTimeout(() => wrap.remove(), 260);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.querySelector('[data-close]').addEventListener('click', close);

  if (!webglOk()) {
    wrap.querySelector('.v3d-hint').textContent = 'Ваше устройство не поддерживает 3D (WebGL).';
    wrap.querySelector('.v3d-actions').remove();
    return { close };
  }

  const canvas = wrap.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const { scene, ground: floor } = studio(renderer);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  const dish = buildDish(recipe);
  scene.add(dish.group);
  applyTable(floor, styleFor(recipe).table);
  scene.add(dressTable(recipe, dish));
  const drink = dish.kind.startsWith('drink');

  // физика: только свободные куски; если их нет (напиток, суп-пюре) — кнопки прячем
  const world = dishWorld(dish);
  const jelly = []; dish.group.traverse((o) => { if (o.userData?.jelly) jelly.push({ o, amp: 0 }); });
  if (!world.bodies.length && !jelly.length) wrap.querySelector('.v3d-actions').remove();
  else if (!world.bodies.length) wrap.querySelector('[data-drop]')?.remove();

  // состав, который виден на модели
  const chips = [...new Set((recipe.ingredients || []).filter((x) => x.u !== 'taste' && ING[x.k] && !['salt', 'water'].includes(x.k)).map((x) => ING[x.k].name))].slice(0, 14);
  wrap.querySelector('.v3d-chips').innerHTML = chips.map((n) => `<span class="v3d-chip">${esc(n)}</span>`).join('');

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = { yaw: 0.5, pitch: drink ? 0.32 : 0.72, zoom: 1, spin: !reduce, drag: null, pinch: null, raf: 0, running: false, intro: 0 };
  let base = null;
  function resize() {
    const w = wrap.clientWidth; const h = wrap.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    base = frame(camera, dish.group, { pitch: st.pitch, yaw: st.yaw, pad: drink ? 1.3 : 1.15, focusFood: !drink });
  }
  function place() {
    const d = base.dist * st.zoom * (1 + (1 - Math.min(1, st.intro)) * 0.35);
    const c = base.center;
    camera.position.set(c.x + Math.sin(st.yaw) * Math.cos(st.pitch) * d, c.y + Math.sin(st.pitch) * d, c.z + Math.cos(st.yaw) * Math.cos(st.pitch) * d);
    camera.lookAt(c);
  }
  let last = performance.now();
  function loop(now) {
    if (!st.running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    st.intro = Math.min(1, st.intro + dt * 1.4);
    if (st.spin && !st.drag && !st.pinch) st.yaw += dt * 0.35;
    if (world.bodies.length && !world.settled) world.step(dt);
    jelly.forEach((j) => { j.amp *= Math.pow(0.04, dt); const s = Math.sin(now / 55) * j.amp; j.o.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5); });
    place(); renderer.render(scene, camera);
    st.raf = requestAnimationFrame(loop);
  }
  function start() { if (st.running) return; st.running = true; last = performance.now(); st.raf = requestAnimationFrame(loop); }
  function stop() { st.running = false; cancelAnimationFrame(st.raf); }
  const wobble = (p = 0.12) => jelly.forEach((j) => { j.amp = p; });

  // жесты: перетаскивание — поворот; короткое касание — толчок еды
  const pts = new Map(); const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  let tap = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { st.drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; tap = { x: e.clientX, y: e.clientY, t: performance.now() }; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; st.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: st.zoom }; st.drag = null; tap = null; }
    wrap.querySelector('.v3d-hint').classList.add('gone');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (st.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; st.zoom = THREE.MathUtils.clamp(st.pinch.zoom * st.pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 0.45, 1.8); return; }
    if (st.drag) { st.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.009; st.pitch = THREE.MathUtils.clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.006, 0.08, 1.45); }
  });
  const up = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) st.pinch = null; if (!pts.size) st.drag = null;
    if (tap && performance.now() - tap.t < 350) {
      const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(dish.group, true)[0];
      if (hit) { const poked = world.poke(hit.point, 1.1); if (poked || jelly.length) { haptic.tap?.(); wobble(0.1); } }
    }
    tap = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = THREE.MathUtils.clamp(st.zoom * (1 + e.deltaY * 0.001), 0.45, 1.8); }, { passive: false });
  const spinBtn = wrap.querySelector('[data-spin]');
  spinBtn.addEventListener('click', () => { st.spin = !st.spin; spinBtn.setAttribute('aria-pressed', st.spin); haptic.tap?.(); });
  wrap.querySelector('[data-shake]')?.addEventListener('click', () => { world.shake(1); wobble(0.16); haptic.light(); });
  wrap.querySelector('[data-drop]')?.addEventListener('click', () => { world.dropAll(); haptic.tap?.(); });

  const ro = new ResizeObserver(() => resize()); ro.observe(wrap);
  cleanup = () => { stop(); ro.disconnect(); renderer.dispose(); };
  resize();
  if (world.bodies.length && !reduce) world.dropAll({ height: [0.5, 1.3], stagger: 0.015 }); // красивое «появление»: всё падает на место
  start();
  return { close, world, renderOnce() { place(); renderer.render(scene, camera); }, step(dt) { world.step(dt); } };
}
