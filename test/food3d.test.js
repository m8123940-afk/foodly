// 3D-блюда, кухня, автоподбор рациона, напитки к блюду, бар.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../web/vendor/three/three.min.js';
import { RECIPES, RECIPE_BY_ID, loadRecipe, setDetailLoader } from '../web/shared/recipes.js';
import { resolve } from '../web/shared/variants.js';
import { buildDish, classify, piece, Layout, rngFrom, VISUAL_KEYS } from '../web/lib/food3d.js';
import { stationCollisions } from '../web/lib/kitchen3d.js';
import { autoPlanDay } from '../web/shared/autoplan.js';
import { pairDrinks } from '../web/shared/pairing.js';
import { INGREDIENTS } from '../web/shared/ingredients.js';
import { passesDiet } from '../web/shared/matching.js';

setDetailLoader(async (ch) => JSON.parse(fs.readFileSync(new URL(`../web/data/recipes/${ch}.json`, import.meta.url), 'utf8')));

test('у каждого продукта есть 3D-вид', () => {
  const missing = INGREDIENTS.filter((i) => !VISUAL_KEYS.includes(i.key)).map((i) => i.key);
  assert.deepEqual(missing, []);
});

test('каждый кусок стоит на поверхности (не проваливается)', () => {
  for (const k of VISUAL_KEYS) {
    const p = piece(k, rngFrom(k), 1.5);
    if (!p) continue;
    const b = new THREE.Box3().setFromObject(p.obj);
    assert.ok(b.min.y > -0.005, `${k} уходит под поверхность: ${b.min.y}`);
    assert.ok(p.r > 0 && p.h > 0, k);
  }
});

test('раскладка: место выдаётся только без пересечений', () => {
  const L = new Layout({ radius: 1, rng: rngFrom('t') });
  let n = 0; for (let i = 0; i < 200; i++) if (L.place(0.12, 0.1)) n++;
  assert.ok(n > 10);
  assert.deepEqual(L.collisions(), []);
  for (const it of L.items) assert.ok(Math.hypot(it.x, it.z) + it.r <= 1 + 1e-9);
});

test('все блюда собираются в 3D без пересечений и без пустых тарелок', async () => {
  const bad = [];
  for (const r of RECIPES) {
    const full = await loadRecipe(r.id);
    const d = buildDish({ ...full, ingredients: resolve(full, {}).ingredients });
    d.layouts.forEach((L, i) => { if (L.collisions().length) bad.push(`${r.id}: слой ${i}`); });
    let n = 0; d.group.traverse((o) => { if (o.isMesh) n++; });
    if (n < 2) bad.push(`${r.id}: пусто`);
    const s = new THREE.Box3().setFromObject(d.group).getSize(new THREE.Vector3());
    if (s.x > 4 || s.z > 4 || s.y > 3) bad.push(`${r.id}: размер`);
  }
  assert.deepEqual(bad, []);
});

test('тип блюда определяется по названию', () => {
  assert.equal(classify(RECIPE_BY_ID.plov), 'plov');
  assert.equal(classify(RECIPE_BY_ID.manti), 'dumplings');
  assert.equal(classify(RECIPE_BY_ID.mojito), 'drink-tall');
  assert.equal(classify(RECIPE_BY_ID.cappuccino), 'drink-tea');
  assert.equal(classify(RECIPE_BY_ID.borscht), 'soup');
});

test('кухня: станции не пересекаются', () => {
  assert.deepEqual(stationCollisions(), []);
});

test('коктейли: по умолчанию без алкоголя, вариант с алкоголем — отдельно', async () => {
  const cocktails = RECIPES.filter((r) => r.tags.includes('cocktail'));
  assert.ok(cocktails.length >= 20);
  assert.ok(RECIPES.filter((r) => r.cat === 'drink').length >= 100);
  const m = await loadRecipe('mojito');
  assert.ok(!resolve(m, {}).ingredients.some((x) => x.k === 'rum'));
  assert.ok(resolve(m, { alc: 'alc' }).ingredients.some((x) => x.k === 'rum'));
  assert.ok(passesDiet(RECIPE_BY_ID.mojito, { noAlcohol: true }));
});

test('автоподбор дня: по норме, без повторов, с учётом ограничений', () => {
  const slots = [{ id: 'breakfast', on: true }, { id: 'lunch', on: true }, { id: 'dinner', on: true }];
  const p = autoPlanDay({ recipes: RECIPES, slots, kcal: 2000, settings: { noMeat: true }, seed: 's1' });
  const ids = Object.values(p).flat();
  assert.ok(ids.length >= 3);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => !RECIPE_BY_ID[id].hasMeat));
  const kcal = ids.reduce((a, id) => a + RECIPE_BY_ID[id].nu.kcal, 0);
  assert.ok(kcal > 1100 && kcal < 2900, `ккал ${kcal}`);
  const again = autoPlanDay({ recipes: RECIPES, slots, kcal: 2000, avoid: new Set(ids), seed: 's1' });
  assert.ok(Object.values(again).flat().every((id) => !ids.includes(id)));
});

test('напитки к блюду', () => {
  assert.match(pairDrinks(RECIPE_BY_ID.plov, RECIPES).map((d) => d.title).join(), /чай/i);
  assert.match(pairDrinks(RECIPE_BY_ID.tiramisu, RECIPES).map((d) => d.title).join(), /кофе|капучино|эспрессо|латте/i);
  assert.deepEqual(pairDrinks(RECIPE_BY_ID.mojito, RECIPES), []);
});
