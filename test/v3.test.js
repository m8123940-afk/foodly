// Обновление 3D: физика, детальные десерты, сцены готовки, фото из Википедии, картинки продуктов.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../web/vendor/three/three.min.js';
import { World, radialProfile, dishWorld } from '../web/lib/physics3d.js';
import { buildDish } from '../web/lib/food3d.js';
import { dessertType } from '../web/lib/dessert3d.js';
import { detectAction } from '../web/lib/kitchen3d.js';
import { parseResponse, titlesFor } from '../web/lib/wikiphoto.js';
import { RECIPES, loadRecipe, setDetailLoader } from '../web/shared/recipes.js';
import { ING } from '../web/shared/ingredients.js';
import { resolve } from '../web/shared/variants.js';

setDetailLoader(async (ch) => JSON.parse(fs.readFileSync(new URL(`../web/data/recipes/${ch}.json`, import.meta.url))));

const sim = (w, sec) => { for (let i = 0; i < sec * 60; i++) w.step(1 / 60); };

test('физика: кусок падает, отскакивает и ложится на поверхность, не проваливаясь', () => {
  const w = new World({ ground: () => 0.1 });
  const o = new THREE.Object3D(); o.position.set(0, 2, 0);
  const b = w.add(o, { r: 0.1, h: 0.05 });
  let minY = Infinity; for (let i = 0; i < 240; i++) { w.step(1 / 60); minY = Math.min(minY, b.p.y); }
  assert.ok(minY >= 0.1 - 1e-6, 'не уходит под поверхность');
  assert.ok(Math.abs(b.p.y - 0.1) < 0.01, 'лежит на поверхности');
  assert.ok(b.sleeping, 'успокоился');
});

test('физика: куски не проходят друг сквозь друга и складываются стопкой', () => {
  const w = new World({ ground: () => 0 });
  const bodies = [0, 1, 2].map((i) => { const o = new THREE.Object3D(); o.position.set(0, 0.5 + i * 0.4, 0); return w.add(o, { r: 0.2, h: 0.1 }); });
  sim(w, 4);
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i]; const c = bodies[j];
    const overXZ = Math.hypot(a.p.x - c.p.x, a.p.z - c.p.z) < a.r + c.r - 0.02;
    const overY = Math.min(a.p.y + a.h, c.p.y + c.h) - Math.max(a.p.y, c.p.y) > 0.02;
    assert.ok(!(overXZ && overY), `куски ${i} и ${j} пересекаются`);
  }
});

test('физика: в чаше куски скатываются к центру, «встряхнуть» подбрасывает их', () => {
  const bowl = radialProfile([[0, 0], [0.5, 0], [1, 0.6]], { outside: 0.6 });
  const w = new World({ ground: bowl, bounds: { radius: 1, rim: 1 } });
  const o = new THREE.Object3D(); o.position.set(0.8, 1, 0); const b = w.add(o, { r: 0.05, h: 0.05 });
  sim(w, 5);
  assert.ok(Math.hypot(b.p.x, b.p.z) < 0.6, 'скатился вниз');
  w.shake(1); w.step(1 / 60); w.step(1 / 60);
  assert.ok(b.v.y > 0 && !b.sleeping, 'подброшен');
});

test('физика блюда: после «падения» всё ложится на тарелку и успокаивается', async () => {
  for (const id of ['plov-samarkand', 'pavlova', 'caesar-salad', 'borscht', 'cupcakes-vanilla']) {
    const r = await loadRecipe(id); if (!r) continue;
    const d = buildDish({ ...r, ingredients: resolve(r, {}).ingredients });
    const w = dishWorld(d);
    if (!w.bodies.length) continue;
    w.dropAll();
    sim(w, 6);
    for (const b of w.bodies) {
      assert.ok(b.p.y >= w.ground(b.p.x, b.p.z) - 0.02 || w.liquid, `${id}: кусок под поверхностью`);
      assert.ok(Number.isFinite(b.p.x + b.p.y + b.p.z), `${id}: координаты в порядке`);
    }
  }
});

test('десертов больше 200, и почти у каждого своя детальная модель', () => {
  const ds = RECIPES.filter((r) => r.cat === 'dessert');
  assert.ok(ds.length >= 200, `десертов ${ds.length}`);
  const typed = ds.filter((r) => dessertType(r));
  assert.ok(typed.length / ds.length > 0.9, `с моделью ${typed.length} из ${ds.length}`);
  const kinds = new Set(typed.map((r) => dessertType(r)));
  assert.ok(kinds.size >= 30, `разных типов моделей: ${kinds.size}`);
});

test('готовка: действие шага определяется по тексту (новые сцены)', () => {
  assert.equal(detectAction('Взбейте в блендере до однородности'), 'blend');
  assert.equal(detectAction('Натрите сыр на тёрке'), 'grate');
  assert.equal(detectAction('Раскатайте тесто скалкой'), 'roll');
  assert.equal(detectAction('Замесите мягкое тесто'), 'knead');
  assert.equal(detectAction('Влейте молоко'), 'pour');
  assert.equal(detectAction('Обжарьте на гриле'), 'grill');
  assert.equal(detectAction('Встряхните со льдом в шейкере'), 'shake');
  assert.equal(detectAction('Нарежьте лук кольцами'), 'chop');
  assert.equal(detectAction('Выпекайте в духовке 30 минут'), 'bake');
});

test('у каждого продукта есть картинка (3D-модель продукта)', () => {
  const missing = Object.keys(ING).filter((k) => !fs.existsSync(new URL(`../web/img/ing/${k}.webp`, import.meta.url)));
  assert.deepEqual(missing, []);
});

test('у каждого блюда есть превью', () => {
  const missing = RECIPES.filter((r) => !fs.existsSync(new URL(`../web/img/dish/${r.id}.webp`, import.meta.url))).map((r) => r.id);
  assert.deepEqual(missing, []);
});

test('фото из Википедии: берём только статьи о еде, без неоднозначностей и схем', () => {
  const json = { query: {
    normalized: [{ from: 'плов', to: 'Плов' }],
    redirects: [{ from: 'Наполеон торт', to: 'Наполеон (торт)' }],
    pages: {
      1: { title: 'Плов', pageimage: 'Plov.jpg', thumbnail: { source: 'https://upload.wikimedia.org/a/640px-Plov.jpg' }, description: 'блюдо восточной кухни' },
      2: { title: 'Наполеон', pageimage: 'Napoleon.jpg', thumbnail: { source: 'https://upload.wikimedia.org/b/640px-Napoleon.jpg' }, description: 'французский император' },
      3: { title: 'Наполеон (торт)', pageimage: 'Cake.jpg', thumbnail: { source: 'https://upload.wikimedia.org/c/640px-Cake.jpg' }, description: 'слоёный торт' },
      4: { title: 'Борщ', pageimage: 'Map.svg', thumbnail: { source: 'https://upload.wikimedia.org/d/640px-Map.svg.png' }, description: 'суп' },
      5: { title: 'Самса', pageprops: { disambiguation: '' }, pageimage: 'S.jpg', thumbnail: { source: 'x' }, description: 'значения' },
      6: { title: 'Нет такой', missing: '' },
    },
  } };
  const pick = parseResponse(json, 'ru');
  assert.equal(pick(['плов']).file, 'Plov.jpg');
  assert.equal(pick(['Наполеон']), null, 'человек, а не еда');
  assert.equal(pick(['Наполеон торт']).title, 'Наполеон (торт)');
  assert.equal(pick(['Борщ']), null, 'svg — не фото');
  assert.equal(pick(['Самса']), null, 'страница неоднозначности');
  assert.equal(pick(['Нет такой']), null);
  const t = titlesFor({ id: 'caesar-salad', title: 'Салат «Цезарь»' });
  assert.deepEqual(t.ru, ['Салат «Цезарь»']); assert.deepEqual(t.en, ['Caesar salad']);
});
