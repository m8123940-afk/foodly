// Foodly: точка входа интерфейса, маршрутизация и нижняя навигация.
import { initTelegram, setBackButton } from './lib/tg.js';
import { initState, subscribe, openShoppingCount } from './lib/state.js';
import { installImageFallback } from './lib/ui.js';
import { installWikiPhotos } from './lib/wikiphoto.js';
import { RECIPE_BY_ID } from './shared/recipes.js';
import { get as getState } from './lib/state.js';
import { prewarm } from './lib/api.js';
import { icon } from './icons.js';
import * as home from './views/home.js';
import * as recipes from './views/recipes.js';
import * as recipe from './views/recipe.js';
import * as pantry from './views/pantry.js';
import * as shopping from './views/shopping.js';
import * as compare from './views/compare.js';
import * as report from './views/report.js';
import * as profile from './views/profile.js';
import * as settings from './views/settings.js';
import * as about from './views/about.js';
import * as plan from './views/plan.js';
import * as chef from './views/chef.js';
import * as cook from './views/cook.js';
import * as tools from './views/tools.js';
import * as receipt from './views/receipt.js';

const ROUTES = [
  { re: /^$/, view: home, tab: 'home', root: true },
  { re: /^recipes$/, view: recipes, tab: 'recipes', root: true },
  { re: /^recipe\/([\w-]+)$/, view: recipe, tabbar: false, noFab: true },
  { re: /^pantry$/, view: pantry, tab: 'pantry', root: true },
  { re: /^shopping$/, view: shopping, tab: 'shopping', root: true },
  { re: /^compare$/, view: compare, tabbar: false },
  { re: /^report$/, view: report, tabbar: false },
  { re: /^profile$/, view: profile },
  { re: /^settings$/, view: settings },
  { re: /^about$/, view: about },
  { re: /^plan$/, view: plan, tab: 'plan', root: true },
  { re: /^chef$/, view: chef, tabbar: false, noFab: true },
  { re: /^cook\/([\w-]+)$/, view: cook, tabbar: false, noFab: true },
  { re: /^tools$/, view: tools },
  { re: /^receipt$/, view: receipt, tabbar: false },
];

const TABS = [
  { id: 'home', href: '', ic: 'home', label: 'Главная' },
  { id: 'recipes', href: 'recipes', ic: 'chef-hat', label: 'Рецепты' },
  { id: 'plan', href: 'plan', ic: 'calendar-days', label: 'Рацион' },
  { id: 'pantry', href: 'pantry', ic: 'shopping-basket', label: 'Продукты' },
  { id: 'shopping', href: 'shopping', ic: 'shopping-cart', label: 'Покупки' },
];

const appEl = document.getElementById('app');
const scrollPos = new Map();
let current = null; // { route, cleanup, key }
let depth = 0; // сколько переходов внутри приложения — чтобы «Назад» не выводил из него

function parse() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [path, qs = ''] = raw.split('?');
  return { path: path.replace(/\/$/, ''), query: new URLSearchParams(qs), key: raw };
}

export function nav(to, { replace = false } = {}) {
  const hash = `#/${to}`;
  if (replace) { history.replaceState(null, '', hash); render(); } else { depth++; location.hash = hash; }
}
export function back() {
  if (depth > 0) { depth--; history.back(); } else nav('', { replace: true });
}
export function setQuery(query) {
  const { path } = parse();
  const qs = query.toString();
  history.replaceState(null, '', `#/${path}${qs ? `?${qs}` : ''}`);
}

function renderTabbar(active) {
  const n = openShoppingCount();
  document.getElementById('tabbar').innerHTML = `<div class="tabbar-inner">${TABS.map((t) => `
    <a href="#/${t.href}" class="${t.id === active ? 'active' : ''}" ${t.id === active ? 'aria-current="page"' : ''}>
      ${icon(t.ic, 22)}<span>${t.label}</span>
      ${t.id === 'shopping' && n ? `<b class="badge" aria-label="${n} в списке">${n > 99 ? '99+' : n}</b>` : ''}
    </a>`).join('')}</div>`;
}

function render() {
  const { path, query, key } = parse();
  let route = null; let params = [];
  for (const r of ROUTES) { const m = path.match(r.re); if (m) { route = r; params = m.slice(1); break; } }
  if (!route) { nav('', { replace: true }); return; }

  if (current) { scrollPos.set(current.key, window.scrollY); try { current.cleanup?.(); } catch (e) { console.error(e); } }
  document.body.classList.toggle('no-tabbar', route.tabbar === false);
  document.getElementById('fab').hidden = !!route.noFab || route.tabbar === false;
  renderTabbar(route.tab);
  setBackButton(!route.root, back);

  const el = document.createElement('div');
  el.className = 'view';
  appEl.replaceChildren(el);
  let cleanup;
  try {
    cleanup = route.view.render(el, { params, query, nav, back });
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty"><h3>Что-то пошло не так</h3><p>Попробуйте вернуться на главную.</p><div class="empty-actions"><a class="btn btn-primary" href="#/">На главную</a></div></div>`;
  }
  current = { route, cleanup, key };
  const y = scrollPos.get(key);
  window.scrollTo(0, y || 0);
}

// Глобальные обработчики: переходы и кнопка «назад» в шапках.
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { e.preventDefault(); nav(go.dataset.go); return; }
  if (e.target.closest('[data-action="back"]')) { e.preventDefault(); back(); }
});
document.addEventListener('click', (e) => { // учёт обычных ссылок на #/...
  const a = e.target.closest('a[href^="#/"]');
  if (a && !e.defaultPrevented) depth++;
});
window.addEventListener('scroll', () => {
  const tb = appEl.querySelector('.topbar');
  if (tb) tb.classList.toggle('scrolled', window.scrollY > 40);
}, { passive: true });
window.addEventListener('hashchange', render);

subscribe((k) => { if (k === 'shopping' || k === '*') renderTabbar(current?.route.tab); });

function boot() {
  initTelegram();
  installImageFallback();
  installWikiPhotos({ enabled: () => getState().settings?.wikiPhotos !== false, getRecipe: (id) => RECIPE_BY_ID[id] });
  initState();
  render();
  prewarm();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
