// Инструменты повара: перевод мер, быстрые таймеры, пропорции круп, температуры готовности.
import { icon } from '../icons.js';
import { esc, topbar, toast } from '../lib/ui.js';
import { INGREDIENTS, ING } from '../shared/ingredients.js';
import { searchIngredients } from '../shared/search.js';
import { startTimer } from '../lib/timer.js';

// Объёмы, мл. Стакан — гранёный 200 мл (как в русских рецептах) и «cup» 240 мл.
const MEASURES = [
  ['glass', 'Стакан (200 мл)', 200], ['cup', 'Чашка cup (240 мл)', 240], ['tbsp', 'Столовая ложка', 15], ['tsp', 'Чайная ложка', 5], ['ml', 'Миллилитр', 1],
];
const GRAINS = [
  ['Рис длиннозёрный', '1 : 1,5', 15], ['Рис круглый', '1 : 2', 20], ['Басмати', '1 : 1,5', 12], ['Гречка', '1 : 2', 15], ['Пшено', '1 : 2,5', 20],
  ['Булгур', '1 : 2', 12], ['Киноа', '1 : 2', 15], ['Кускус', '1 : 1 (кипяток, 5 мин под крышкой)', 5], ['Овсяные хлопья', '1 : 2', 5], ['Перловка (замочить)', '1 : 3', 50], ['Чечевица красная', '1 : 2', 15], ['Нут (замочить на ночь)', '1 : 3', 60],
];
// Безопасные температуры в центре продукта (USDA FSIS) и степени прожарки говядины.
const TEMPS = [
  ['Курица, индейка, утка', '74 °C', 'обязательно'], ['Фарш (любой)', '71 °C', 'обязательно'], ['Свинина', '63 °C + 3 мин отдыха', ''],
  ['Рыба', '63 °C', 'мякоть непрозрачная'], ['Говядина rare', '52 °C', 'с кровью'], ['Говядина medium rare', '57 °C', ''], ['Говядина medium', '63 °C', ''], ['Говядина well done', '71 °C', ''], ['Блюда из яиц', '71 °C', 'кроме глазуньи с жидким желтком — для детей и беременных лучше твёрдый'],
];

export function render(el) {
  el.innerHTML = `${topbar('Инструменты')}
    <div class="page-head"><h1 class="title-serif">Инструменты повара</h1></div>
    <section class="tool-card">
      <h2 class="h3">${icon('scale', 18)} Перевод мер</h2>
      <div class="conv">
        <input class="input" type="number" min="0" step="0.25" value="1" data-n aria-label="Количество">
        <select class="input" data-m aria-label="Мера">${MEASURES.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select>
      </div>
      <div class="conv-ing"><input class="input" data-ing placeholder="Продукт: мука, сахар, рис…" value="Мука пшеничная" autocomplete="off" aria-label="Продукт"><div class="suggest" hidden></div></div>
      <div class="conv-out" aria-live="polite"></div>
      <p class="tiny muted">По средней насыпной плотности продукта. Мука «с горкой» тяжелее примерно на 15%.</p>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('timer', 18)} Быстрые таймеры</h2>
      <div class="chips wrap">${[1, 3, 5, 7, 10, 15, 20, 30, 45, 60].map((m) => `<button class="chip sm" data-t="${m}">${m} мин</button>`).join('')}</div>
      <form class="conv" data-custom style="margin-top:10px"><input class="input" type="number" min="1" max="600" placeholder="Своё время, мин" name="m" aria-label="Минуты"><input class="input" name="l" placeholder="Что готовится" maxlength="40" aria-label="Подпись"><button class="btn btn-primary" type="submit">Старт</button></form>
      <p class="tiny muted">Можно запустить несколько таймеров — они видны внизу экрана.</p>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('wheat', 18)} Крупы: вода и время</h2>
      <table class="tbl"><thead><tr><th>Крупа</th><th>Крупа : вода</th><th>Мин</th><th></th></tr></thead><tbody>
      ${GRAINS.map(([n, p, m]) => `<tr><td>${n}</td><td>${p}</td><td>${m}</td><td><button class="mini" data-t="${m}" data-l="${esc(n)}" aria-label="Таймер ${m} мин">${icon('timer', 14)}</button></td></tr>`).join('')}</tbody></table>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('thermometer', 18)} Готовность по термометру</h2>
      <table class="tbl"><tbody>${TEMPS.map(([n, t, d]) => `<tr><td>${n}${d ? `<small>${d}</small>` : ''}</td><td class="num">${t}</td></tr>`).join('')}</tbody></table>
      <p class="tiny muted">Температура в самой толстой части. Источник: USDA FSIS, безопасные минимальные температуры.</p>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('party-popper', 18)} Сколько готовить на гостей</h2>
      <div class="conv"><input class="input" type="number" min="1" max="200" value="8" data-guests aria-label="Гостей"><select class="input" data-appetite aria-label="Аппетит"><option value="1">Обычный аппетит</option><option value="1.25">Большой аппетит</option><option value="0.75">Лёгкий фуршет</option></select></div>
      <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" data-kids> Половина гостей — дети</label>
      <table class="tbl guests-out" aria-live="polite"></table>
      <p class="tiny muted">Средние ресторанные нормы на человека для застолья с горячим, гарниром и салатами. Это ориентир, а не точный расчёт.</p>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('cake-slice', 18)} Пересчёт формы для выпечки</h2>
      <div class="conv"><label class="small">В рецепте, см<input class="input" type="number" min="8" max="50" value="22" data-from></label><label class="small">У меня, см<input class="input" type="number" min="8" max="50" value="26" data-to></label></div>
      <div class="conv-out pan-out" aria-live="polite"></div>
      <p class="tiny muted">Для круглых форм: умножайте все продукты на коэффициент. Время выпечки при той же высоте почти не меняется.</p>
    </section>
    <section class="tool-card">
      <h2 class="h3">${icon('receipt', 18)} Цены из чека</h2>
      <p class="small muted">Отсканируйте QR-код своего чека — цены попадут в сравнение магазинов.</p>
      <a class="btn btn-soft" href="#/receipt">${icon('scan-line', 18)}Открыть сканер</a>
    </section>`;

  let ingKey = 'flour';
  const out = el.querySelector('.conv-out');
  const n = el.querySelector('[data-n]'); const m = el.querySelector('[data-m]'); const ingInput = el.querySelector('[data-ing]'); const sug = el.querySelector('.suggest');
  function calc() {
    const ing = ING[ingKey];
    const ml = (Number(n.value) || 0) * MEASURES.find((x) => x[0] === m.value)[2];
    const g = ml * (ing?.density || 1);
    const fmt = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
    out.innerHTML = `<b>${fmt(g)} г</b><span>${esc(ing?.name || '')} · ${fmt(ml)} мл${ing?.density ? '' : ' (плотность как у воды)'}</span>`;
  }
  ingInput.addEventListener('input', () => {
    const res = searchIngredients(ingInput.value, 6);
    sug.hidden = !res.length;
    sug.innerHTML = res.map((k) => `<button type="button" data-pick="${k}">${esc(ING[k].name)}</button>`).join('');
  });
  sug.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; ingKey = b.dataset.pick; ingInput.value = ING[ingKey].name; sug.hidden = true; calc(); });
  n.addEventListener('input', calc); m.addEventListener('change', calc);
  el.addEventListener('click', (e) => { const t = e.target.closest('[data-t]'); if (t) { startTimer(Number(t.dataset.t), t.dataset.l || `Таймер ${t.dataset.t} мин`); toast(`Таймер ${t.dataset.t} мин запущен`); } });
  // гости: нормы на взрослого (г или мл)
  const NORMS = [['Мясо или рыба (горячее)', 220, 'г'], ['Гарнир (рис, картофель)', 180, 'г'], ['Плов (вместо горячего и гарнира)', 400, 'г'], ['Салаты', 250, 'г'], ['Хлеб, лепёшки', 100, 'г'], ['Фрукты', 250, 'г'], ['Десерт', 120, 'г'], ['Безалкогольные напитки', 750, 'мл'], ['Чай (сухой)', 4, 'г']];
  const gIn = el.querySelector('[data-guests]'); const gApp = el.querySelector('[data-appetite]'); const gKids = el.querySelector('[data-kids]'); const gOut = el.querySelector('.guests-out');
  const fmtQ = (v, u) => (u === 'г' && v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} кг` : u === 'мл' && v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} л` : `${Math.round(v)} ${u}`);
  function guests() {
    const n = Math.max(1, Math.min(200, Number(gIn.value) || 1)); const k = Number(gApp.value) * (gKids.checked ? 0.8 : 1);
    gOut.innerHTML = `<tbody>${NORMS.map(([l, q, u]) => `<tr><td>${l}</td><td class="num">${fmtQ(q * n * k, u)}</td></tr>`).join('')}</tbody>`;
  }
  [gIn, gApp, gKids].forEach((x) => x.addEventListener('input', guests)); guests();
  const pf = el.querySelector('[data-from]'); const pt = el.querySelector('[data-to]'); const po = el.querySelector('.pan-out');
  function pan() { const a = Number(pf.value) || 22; const b = Number(pt.value) || 22; const kf = (b * b) / (a * a); po.innerHTML = `Коэффициент <b>×${kf.toFixed(2).replace('.', ',')}</b> — например, 3 яйца → ${(3 * kf).toFixed(1).replace('.', ',')}, 200 г муки → ${Math.round(200 * kf)} г`; }
  [pf, pt].forEach((x) => x.addEventListener('input', pan)); pan();
  el.querySelector('[data-custom]').addEventListener('submit', (e) => {
    e.preventDefault(); const mm = Number(e.target.m.value); if (!(mm > 0 && mm <= 600)) { toast('Укажите от 1 до 600 минут'); return; }
    startTimer(mm, e.target.l.value.trim() || `Таймер ${mm} мин`); e.target.reset(); toast('Таймер запущен');
  });
  calc();
  void INGREDIENTS;
}
