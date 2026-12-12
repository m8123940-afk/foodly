
import * as THREE from '../vendor/three/three.min.js';
import { buildDish, studio, frame } from '../lib/food3d.js';
import { setDetailLoader, loadRecipe } from '../shared/recipes.js';
import { resolve } from '../shared/variants.js';
setDetailLoader(async (ch) => (await fetch(`../data/recipes/${ch}.json`)).json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const { scene } = studio(renderer);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
let current = null;
window.renderDish = async (id, size = 720, fmt = 'image/webp', q = 0.82) => {
  if (canvas.width !== size) { canvas.width = canvas.height = size; renderer.setSize(size, size, false); }
  const r = await loadRecipe(id); const res = resolve(r, {});
  if (current) scene.remove(current);
  const d = buildDish({ ...r, ingredients: res.ingredients });
  current = d.group; scene.add(current);
  const drink = d.kind.startsWith('drink');
  frame(camera, current, { pitch: drink ? 0.32 : 0.82, yaw: 0.45, pad: drink ? 1.25 : 1.0, focusFood: !drink });
  renderer.render(scene, camera);
  return canvas.toDataURL(fmt, q);
};
window.ready = true;
