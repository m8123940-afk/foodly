// Полноэкранный 3D-просмотр блюда: вращение пальцем, щипок/колесо — масштаб, автоповорот, состав.
import * as THREE from '../vendor/three/three.min.js';
import { buildDish, studio, frame } from './food3d.js';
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
    <div class="v3d-hint">${icon('rotate-ccw', 14)} Вращайте пальцем, двумя — масштаб</div>
    <div class="v3d-bottom"><div class="v3d-chips"></div></div>`;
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
    return { close };
  }

  const canvas = wrap.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const { scene } = studio(renderer);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  const dish = buildDish(recipe);
  scene.add(dish.group);
  const drink = dish.kind.startsWith('drink');

  // состав, который виден на модели
  const chips = [...new Set((recipe.ingredients || []).filter((x) => x.u !== 'taste' && ING[x.k] && !['salt', 'water'].includes(x.k)).map((x) => ING[x.k].name))].slice(0, 14);
  wrap.querySelector('.v3d-chips').innerHTML = chips.map((n) => `<span class="v3d-chip">${esc(n)}</span>`).join('');

  const st = { yaw: 0.5, pitch: drink ? 0.32 : 0.72, zoom: 1, spin: !matchMedia('(prefers-reduced-motion: reduce)').matches, drag: null, pinch: null, raf: 0, running: false, intro: 0 };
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
    place(); renderer.render(scene, camera);
    st.raf = requestAnimationFrame(loop);
  }
  function start() { if (st.running) return; st.running = true; last = performance.now(); st.raf = requestAnimationFrame(loop); }
  function stop() { st.running = false; cancelAnimationFrame(st.raf); }

  // жесты
  const pts = new Map();
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) st.drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; if (pts.size === 2) { const [a, b] = [...pts.values()]; st.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: st.zoom }; st.drag = null; } wrap.querySelector('.v3d-hint').classList.add('gone'); });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; st.zoom = THREE.MathUtils.clamp(st.pinch.zoom * st.pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 0.45, 1.8); return; }
    if (st.drag) { st.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.009; st.pitch = THREE.MathUtils.clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.006, 0.08, 1.45); }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) st.pinch = null; if (!pts.size) st.drag = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = THREE.MathUtils.clamp(st.zoom * (1 + e.deltaY * 0.001), 0.45, 1.8); }, { passive: false });
  const spinBtn = wrap.querySelector('[data-spin]');
  spinBtn.addEventListener('click', () => { st.spin = !st.spin; spinBtn.setAttribute('aria-pressed', st.spin); haptic.tap?.(); });

  const ro = new ResizeObserver(() => resize()); ro.observe(wrap);
  cleanup = () => { stop(); ro.disconnect(); renderer.dispose(); };
  resize(); start();
  return { close, renderOnce() { place(); renderer.render(scene, camera); } };
}
