// «Что выпить к блюду» — простые правила сочетаний, только напитки из каталога.
const has = (r, keys) => r.ingredients?.some((x) => keys.includes(x.k));
export function pairDrinks(recipe, recipes, n = 3) {
  if (recipe.cat === 'drink') return [];
  const drinks = recipes.filter((x) => x.cat === 'drink' && x.id !== recipe.id);
  const t = recipe.title.toLowerCase();
  const spicy = has(recipe, ['chili', 'chili_flakes', 'chili_paste', 'sriracha', 'curry_paste', 'jalapeno', 'adjika']);
  const fatty = recipe.nu?.f > 25 || has(recipe, ['lamb', 'tail_fat', 'pork', 'beef_ribs', 'lamb_ribs', 'kazy']);
  const sweet = ['dessert', 'baking'].includes(recipe.cat) && (recipe.nu?.sug || 0) > 10 || recipe.cat === 'dessert';
  const score = (d) => {
    const dt = d.title.toLowerCase(); let s = 0;
    if (d.cuisine === recipe.cuisine) s += 3;
    const tea = /чай|чой|матча|каркаде/.test(dt); const coffee = /кофе|латте|капучин|эспрессо|раф|мокко|флэт|американо|аффогато/.test(dt);
    const sour = /айран|тан\b|дуг|ласси|кефир|чалоп/.test(dt); const fresh = /лимонад|фреш|сок|кулер|морс|компот|шарбат|тархун/.test(dt);
    if (recipe.cuisine === 'Узбекская' && /зелёный чай|навват|чай с/.test(dt)) s += 3;
    if (fatty && (tea || sour)) s += 2.5;
    if (spicy && (sour || /ласси|кокос/.test(dt))) s += 3;
    if (sweet && (coffee || tea)) s += 2.5;
    if (recipe.cat === 'breakfast' && (coffee || /фреш|сок|смузи|чай/.test(dt))) s += 2.5;
    if (['salad', 'snack'].includes(recipe.cat) && fresh) s += 1.5;
    if (recipe.cat === 'main' && /рыб|лосос|кревет/.test(t) && /лимон|огур|тоник|джин/.test(dt)) s += 2;
    if (/пицц|бургер|паста|шаурм/.test(t) && /лимонад|кола|куба|тоник/.test(dt)) s += 2;
    if (d.tags.includes('cocktail')) s -= 0.5;
    if (d.tags.includes('popular')) s += 0.3;
    return s + ((d.id.length * 7 + recipe.id.length) % 10) / 50; // стабильный разброс
  };
  return drinks.map((d) => [score(d), d]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
}
