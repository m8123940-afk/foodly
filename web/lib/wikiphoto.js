// Настоящие фото блюд из Википедии (Wikimedia Commons, свободные лицензии).
// Ищем статью по точному названию блюда (сначала русская Википедия, потом английская),
// берём только «свободную» главную картинку статьи (pilicense=free) и только если статья — про еду
// (по краткому описанию: «блюдо», «десерт», «напиток»…). Страницы-неоднозначности отбрасываем.
// Если подходящего фото нет — остаётся 3D-модель блюда. Результаты кешируются на 30 дней.
// Фото с Википедии всегда подписываем: откуда оно и что это иллюстрация блюда, а не фото по этому рецепту.

const FOOD = /блюд|кушан|еда|пищ|суп|салат|десерт|напит|коктейл|соус|выпеч|хлеб|торт|пирог|пирожн|сладост|каш[аи]|пельмен|закуск|печень|конфет|морожен|чай|кофе|пряност|приправ|гарнир|кондитер|dish|food|dessert|drink|beverage|cocktail|soup|salad|sauce|bread|cake|pastry|pie|sweet|confection|snack|tea|coffee|condiment|stew|porridge|dumpling|noodle|pancake|cookie|biscuit|pudding|sandwich|cuisine|meal|curry|kebab|rice/i;
const KEY = 'foodly.wiki.v1';
const TTL = 30 * 24 * 3600 * 1000;

let cache = null;
function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { cache = {}; }
  return cache;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* хранилище недоступно */ } }

/** Варианты названия статьи для рецепта. */
export function titlesFor(recipe) {
  const ru = [recipe.wiki, recipe.title].filter(Boolean).map((t) => t.replace(/\s+/g, ' ').trim());
  // английский вариант из id: caesar-salad → Caesar salad (убираем наши уточнения вроде -quick, -2)
  const base = String(recipe.id || '').replace(/-(quick|easy|simple|classic|home|homemade|kids|2|3|baked|fast)$/g, '');
  const en = base ? [base.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())] : [];
  return { ru: [...new Set(ru)], en };
}

/** Разбор ответа API: title → {src, file, page, lang} или null. */
export function parseResponse(json, lang) {
  const out = {};
  const q = json?.query || {};
  const map = {};
  (q.normalized || []).forEach((n) => { map[n.from] = n.to; });
  (q.redirects || []).forEach((r) => { map[r.from] = r.to; });
  const resolveT = (t) => { let x = t; for (let i = 0; i < 4 && map[x]; i++) x = map[x]; return x; };
  const pages = Object.values(q.pages || {});
  const byTitle = Object.fromEntries(pages.map((p) => [p.title, p]));
  return (requested) => {
    for (const t of requested) {
      const p = byTitle[resolveT(t)];
      if (!p || p.missing !== undefined || p.invalid !== undefined) continue;
      if (p.pageprops && 'disambiguation' in p.pageprops) continue;
      if (!p.thumbnail?.source || !p.pageimage) continue;
      if (/\.svg$/i.test(p.pageimage)) continue; // схемы и логотипы — не фото блюда
      if (!FOOD.test(p.description || '')) continue; // статья не про еду — не берём (люди, города…)
      return { src: p.thumbnail.source, file: p.pageimage, page: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, title: p.title, lang };
    }
    return null;
  };
  void out;
}

let fetcher = (url) => fetch(url).then((r) => (r.ok ? r.json() : null));
/** Для тестов: подменить загрузку. */
export function setWikiFetcher(fn) { fetcher = fn; }

function apiUrl(lang, titles) {
  const p = new URLSearchParams({ action: 'query', format: 'json', origin: '*', redirects: '1', prop: 'pageimages|description|pageprops', piprop: 'thumbnail|name', pithumbsize: '640', pilicense: 'free', ppprop: 'disambiguation', titles: titles.join('|') });
  return `https://${lang}.wikipedia.org/w/api.php?${p}`;
}

// Запросы копятся и уходят пачками (до 40 названий за раз).
let queue = []; let timer = 0;
function flush() {
  timer = 0;
  const batch = queue.splice(0, 40);
  if (queue.length) timer = setTimeout(flush, 60);
  const run = async (lang, items) => {
    const titles = [...new Set(items.flatMap((it) => it.t[lang]))].filter(Boolean);
    if (!titles.length) return items;
    let pick = null;
    try { const j = await fetcher(apiUrl(lang, titles)); pick = j ? parseResponse(j, lang) : null; } catch { pick = null; }
    if (!pick) return items.map((it) => ({ ...it, failed: true }));
    const left = [];
    for (const it of items) { const r = pick(it.t[lang]); if (r) it.done(r); else left.push(it); }
    return left;
  };
  (async () => {
    let left = await run('ru', batch);
    const netFail = left.some((x) => x.failed);
    left = await run('en', left.map(({ failed, ...x }) => x));
    for (const it of left) it.done(it.failed || netFail ? undefined : null);
  })();
}

/** Фото для рецепта: Promise<{src, file, page, title, lang} | null>. */
export function wikiPhotoFor(recipe) {
  const c = load(); const hit = c[recipe.id];
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.v);
  return new Promise((resolve) => {
    queue.push({
      id: recipe.id, t: titlesFor(recipe),
      done: (v) => {
        if (v !== undefined) { c[recipe.id] = { v, at: Date.now() }; save(); } // сетевые ошибки не кешируем
        resolve(v || null);
      },
    });
    if (!timer) timer = setTimeout(flush, 60);
  });
}

/** Ссылка на страницу файла (там автор и лицензия). */
export function fileUrl(r) { return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(r.file.replace(/ /g, '_'))}`; }

/** Уменьшенная копия превью для карточек (Википедия отдаёт любую ширину). */
export function thumbWidth(src, w) { return src.replace(/\/(\d+)px-/, `/${w}px-`); }

// ---------- Автоматическая замена 3D-превью на фото, когда карточка попадает на экран ----------
let io = null;
export function installWikiPhotos({ enabled = () => true, getRecipe }) {
  if (typeof IntersectionObserver === 'undefined' || io) return;
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const img = e.target; io.unobserve(img);
      if (!enabled()) continue;
      const r = getRecipe(img.dataset.wiki); if (!r) continue;
      wikiPhotoFor(r).then((ph) => {
        if (!ph || !img.isConnected) return;
        const w = img.dataset.wikiW ? Number(img.dataset.wikiW) : 400;
        const pre = new Image(); pre.referrerPolicy = 'no-referrer';
        pre.onload = () => { img.src = pre.src; img.classList.add('wiki-photo'); img.classList.remove('dish-render'); img.alt = `${r.title} — фото из Википедии`; img.title = `Фото: Википедия (${ph.title}). Иллюстрация блюда, не фото по этому рецепту.`; img.dispatchEvent(new CustomEvent('wikiphoto', { bubbles: true, detail: ph })); };
        pre.src = thumbWidth(ph.src, w);
      });
    }
  }, { rootMargin: '200px' });
  const scan = (root) => root.querySelectorAll?.('img[data-wiki]:not([data-wiki-seen])').forEach((img) => { img.dataset.wikiSeen = '1'; io.observe(img); });
  scan(document);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches?.('img[data-wiki]')) scan(n.parentNode || n); else scan(n); } }))).observe(document.body, { childList: true, subtree: true });
}
