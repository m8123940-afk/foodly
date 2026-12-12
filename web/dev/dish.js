// Страница для рендера превью блюд (scripts/render-dishes.py). Рендерим в 2× и уменьшаем — так края гладкие.
import * as THREE from '../vendor/three/three.min.js';
import { buildDish, buildProduct, studio, frame } from '../lib/food3d.js';
import { applyTable, dressTable, cameraFor, styleFor } from '../lib/table3d.js';
import { setDetailLoader, loadRecipe } from '../shared/recipes.js';
import { resolve } from '../shared/variants.js';
setDetailLoader(async (ch) => (await fetch(`../data/recipes/${ch}.json`)).json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
const { scene, ground } = studio(renderer);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
const out = document.createElement('canvas'); const og = out.getContext('2d');
let current = null; let props = null;

async function stage(recipe) {
  if (current) scene.remove(current); if (props) scene.remove(props);
  const d = buildDish(recipe);
  current = d.group; scene.add(current);
  applyTable(ground, styleFor(recipe).table);
  props = dressTable(recipe, d); scene.add(props);
  return d;
}

window.renderDish = async (id, size = 560, fmt = 'image/webp', q = 0.82) => {
  const S = size * 2;
  if (canvas.width !== S) { canvas.width = canvas.height = S; renderer.setSize(S, S, false); }
  const r = await loadRecipe(id); const res = resolve(r, {});
  const recipe = { ...r, ingredients: res.ingredients };
  const d = await stage(recipe);
  const cam = cameraFor(recipe, d.kind);
  frame(camera, current, { ...cam, focusFood: !d.kind.startsWith('drink') });
  renderer.render(scene, camera);
  // уменьшение 2× + мягкая виньетка (как у объектива)
  out.width = out.height = size;
  og.imageSmoothingQuality = 'high'; og.drawImage(canvas, 0, 0, size, size);
  const v = og.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.28)'); og.fillStyle = v; og.fillRect(0, 0, size, size);
  return out.toDataURL(fmt, q);
};
window.renderProduct = async (k, size = 256, fmt = 'image/webp', q = 0.82) => {
  const S = size * 2;
  if (canvas.width !== S) { canvas.width = canvas.height = S; renderer.setSize(S, S, false); }
  if (current) scene.remove(current); if (props) { scene.remove(props); props = null; }
  const d = buildProduct(k); current = d.group; scene.add(current);
  applyTable(ground, 'marble');
  frame(camera, current, { pitch: 0.8, yaw: 0.5, pad: 0.95, focusFood: true });
  renderer.render(scene, camera);
  out.width = out.height = size; og.drawImage(canvas, 0, 0, size, size);
  return out.toDataURL(fmt, q);
};
window.stats = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles });
window.ready = true;
