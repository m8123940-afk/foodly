// Каталог ингредиентов Foodly.
// Данные — в data/ingredients.txt (собираются scripts/build-data.mjs).
// img — имя ингредиента в TheMealDB (реальные фото на прозрачном фоне).
// n — пищевая ценность на 100 г: [ккал, белки, жиры, углеводы, клетчатка, сахар, натрий мг].
// base — в чём продукт обычно продаётся и считается цена: 'g' | 'ml' | 'pcs'
// gpp — граммов в одной штуке (для пересчёта шт ↔ г), density — г/мл.

export const CATEGORIES = [
  { id: 'veg', name: 'Овощи' },
  { id: 'greens', name: 'Зелень' },
  { id: 'fruit', name: 'Фрукты' },
  { id: 'meat', name: 'Мясо и птица' },
  { id: 'fish', name: 'Рыба' },
  { id: 'dairy', name: 'Молочное и яйца' },
  { id: 'grocery', name: 'Бакалея' },
  { id: 'spice', name: 'Масла, специи, соусы' },
];

import DATA from './ingredients-data.js';

export const INGREDIENTS = DATA;

export const ING = Object.fromEntries(INGREDIENTS.map((i) => [i.key, i]));

// Базовые продукты, которые по умолчанию считаются «всегда есть дома».
// Пользователь меняет список в настройках.
export const DEFAULT_STAPLES = ['salt', 'black_pepper', 'water', 'veg_oil', 'sugar'];

// Распространённые замены. Порядок — от лучшей замены к худшей.
export const SUBSTITUTES = {
  cream: [{ k: 'milk', note: 'молоко + немного сливочного масла' }],
  sour_cream: [{ k: 'yogurt', note: 'густой натуральный йогурт' }],
  yogurt: [{ k: 'sour_cream', note: 'сметана' }],
  mozzarella: [{ k: 'cheese', note: 'любой плавкий сыр' }],
  parmesan: [{ k: 'cheese', note: 'твёрдый выдержанный сыр' }],
  feta: [{ k: 'cheese', note: 'рассольный или мягкий сыр' }],
  olive_oil: [{ k: 'veg_oil', note: 'растительное масло' }],
  veg_oil: [{ k: 'olive_oil', note: 'оливковое масло' }],
  red_onion: [{ k: 'onion', note: 'обычный репчатый лук' }],
  onion: [{ k: 'red_onion', note: 'красный лук' }],
  cherry_tomato: [{ k: 'tomato', note: 'обычные помидоры, нарезанные' }],
  tomato: [{ k: 'cherry_tomato', note: 'помидоры черри' }, { k: 'chopped_tomatoes', note: 'томаты в собственном соку' }],
  chopped_tomatoes: [{ k: 'tomato', note: 'свежие помидоры' }],
  chicken_breast: [{ k: 'chicken_thighs', note: 'филе бедра' }, { k: 'chicken', note: 'мясо курицы' }],
  chicken_thighs: [{ k: 'chicken_breast', note: 'куриное филе' }, { k: 'chicken', note: 'мясо курицы' }],
  chicken: [{ k: 'chicken_thighs', note: 'куриные бёдра' }, { k: 'chicken_breast', note: 'куриное филе' }],
  spaghetti: [{ k: 'pasta', note: 'другая паста' }],
  pasta: [{ k: 'spaghetti', note: 'спагетти' }],
  lamb: [{ k: 'beef', note: 'говядина' }],
  beef: [{ k: 'lamb', note: 'баранина' }],
  sausage: [{ k: 'chicken_breast', note: 'отварное куриное филе' }],
  coriander: [{ k: 'parsley', note: 'петрушка' }],
  parsley: [{ k: 'coriander', note: 'кинза' }, { k: 'dill', note: 'укроп' }],
  dill: [{ k: 'parsley', note: 'петрушка' }],
  cod: [{ k: 'salmon', note: 'лосось' }],
  salmon: [{ k: 'cod', note: 'треска' }],
  butter: [{ k: 'veg_oil', note: 'растительное масло (для жарки)' }],
};

export function ingredientImage(ing, size = 'small') {
  if (!ing || !ing.img) return null;
  const name = encodeURIComponent(ing.img);
  return size === 'small'
    ? `https://www.themealdb.com/images/ingredients/${name}-Small.png`
    : `https://www.themealdb.com/images/ingredients/${name}.png`;
}
