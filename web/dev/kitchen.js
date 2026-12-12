// Страница проверки сцен готовки: window.show(action, ings, seconds) → снимок.
import { createKitchen } from '../lib/kitchen3d.js';
import { setDetailLoader, loadRecipe } from '../shared/recipes.js';
import { resolve } from '../shared/variants.js';
setDetailLoader(async (ch) => (await fetch(`../data/recipes/${ch}.json`)).json());
let K = null;
window.show = async (action, ings, seconds = 2, recipeId = 'plov-samarkand') => {
  if (!K) { const r = await loadRecipe(recipeId); K = createKitchen(document.getElementById('c'), { recipe: { ...r, ingredients: resolve(r, {}).ingredients } }); K.stop(); }
  K.setStep({ action, ings });
  K.simulate(seconds);
  return document.getElementById('c').toDataURL('image/jpeg', 0.85);
};
window.ready = true;
