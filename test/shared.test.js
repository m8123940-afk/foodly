import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, RECIPE_BY_ID, validateRecipes } from '../web/shared/recipes.js';
import { analyzeRecipe, rankByPantry, passesDiet, bestAdditions } from '../web/shared/matching.js';
import { scale, formatQty, sumNeeds, toBase, convert } from '../web/shared/units.js';
import { costForNeed, unitPrice, formatSum } from '../web/shared/pricing.js';
import { searchRecipes, searchIngredients } from '../web/shared/search.js';
import { DEFAULT_STAPLES } from '../web/shared/ingredients.js';

const staples = new Set(DEFAULT_STAPLES);

test('recipe data is consistent', () => {
  assert.deepEqual(validateRecipes(), []);
  assert.ok(RECIPES.length >= 20);
  for (const r of RECIPES) if (r.img) assert.match(r.img, /^https:\/\/www\.themealdb\.com\/images\/media\/meals\/.+\.jpg$/);
  for (const r of RECIPES) assert.ok(r.nu.kcal >= 0 && r.nu.kcal < 3000, `${r.id}: ккал ${r.nu.kcal}`);
});

test('analyzeRecipe: have, staples, substitutes, optional', () => {
  const a = analyzeRecipe(RECIPE_BY_ID['cheese-omelette'], new Set(['eggs', 'cheese']), staples);
  assert.equal(a.canCook, true);
  assert.deepEqual(a.substituted.map((s) => s.k), ['butter']);
  assert.ok(a.optionalMissing.includes('milk'));
  const b = analyzeRecipe(RECIPE_BY_ID['baked-salmon'], new Set(['salmon']), staples);
  assert.deepEqual(b.missing.sort(), ['asparagus', 'cherry_tomato', 'lemon']);
  assert.deepEqual(b.substituted.map((x) => x.by), ['veg_oil']);
});

test('rankByPantry: cookable first, ignores recipes not using pantry', () => {
  const r = rankByPantry(RECIPES, new Set(['eggs', 'tomato']), staples);
  assert.ok(r.length > 0);
  assert.equal(r[0].a.canCook, true);
  assert.ok(r.every((x) => x.a.usesFromPantry > 0));
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].a.missing.length <= r[i].a.missing.length || r[i - 1].a.canCook);
  assert.deepEqual(rankByPantry(RECIPES, new Set(), staples), []);
});

test('diet filters', () => {
  assert.equal(passesDiet(RECIPE_BY_ID.plov, { noMeat: true }), false);
  assert.equal(passesDiet(RECIPE_BY_ID.shchi, { noMeat: true }), true, 'мясо в щах — по желанию');
  assert.equal(passesDiet(RECIPE_BY_ID['baked-salmon'], { noFish: true }), false);
  assert.equal(passesDiet(RECIPE_BY_ID['cheese-omelette'], { exclude: ['eggs'] }), false);
  const r = rankByPantry(RECIPES, new Set(['eggs', 'potato', 'onion']), staples, { exclude: ['eggs'] });
  assert.ok(r.every((x) => !x.recipe.ingredients.some((i) => i.k === 'eggs' && !i.opt)));
});

test('bestAdditions suggests one ingredient that unlocks recipes', () => {
  const add = bestAdditions(RECIPES, new Set(['potato', 'eggs']), staples);
  assert.ok(add.length > 0);
  assert.ok(add[0].recipes.length >= 1);
});

test('units: scaling and formatting', () => {
  assert.equal(scale(3, 'pcs', 2 / 3), 2);
  assert.equal(scale(200, 'g', 1.5), 300);
  assert.equal(scale(5, 'pcs', 0.5), 2.5);
  assert.equal(scale(null, 'taste', 2), null);
  assert.equal(formatQty(1500, 'g'), '1,5 кг');
  assert.equal(formatQty(2, 'tbsp'), '2 ст. л.');
  assert.equal(formatQty(null, 'taste'), 'по вкусу');
  assert.deepEqual(toBase(2, 'tbsp', 'olive_oil'), { qty: 30, unit: 'ml' });
  assert.equal(convert(2, 'pcs', 'g', 'potato'), 300);
  assert.equal(convert(1, 'pcs', 'g', 'asparagus'), null);
  assert.deepEqual(sumNeeds([{ q: 3, u: 'pcs' }, { q: 400, u: 'g' }], 'potato'), { qty: 850, unit: 'g' });
  assert.equal(sumNeeds([{ q: null, u: 'taste' }], 'salt'), null);
});

test('pricing: packs and unit price', () => {
  const offer = { price_uzs: 16000, pack_qty: 10, pack_unit: 'pcs' };
  assert.deepEqual(costForNeed({ qty: 12, unit: 'pcs' }, offer, 'eggs').packs, 2);
  assert.equal(costForNeed({ qty: 300, unit: 'g' }, { price_uzs: 6000, pack_qty: 1000, pack_unit: 'g' }, 'potato').cost, 6000);
  assert.equal(costForNeed(null, offer, 'eggs').packs, 1);
  assert.deepEqual(unitPrice({ price_uzs: 27900, pack_qty: 200, pack_unit: 'g' }), { value: 139500, per: 'кг' });
  assert.equal(formatSum(68000).replace(/ /g, ' '), '68 000 сум');
});

test('search handles word forms and synonyms', () => {
  assert.ok(searchRecipes(RECIPES, 'с курицей').some((r) => r.id === 'chicken-skewers'));
  assert.equal(searchRecipes(RECIPES, 'плов')[0].id, 'plov');
  assert.ok(searchRecipes(RECIPES, 'супы').some((r) => r.id === 'borscht'));
  assert.equal(searchIngredients('картошка')[0], 'potato');
  assert.deepEqual(searchRecipes(RECIPES, 'zzzz'), []);
});
