// Безопасный мини-Markdown для ответов ИИ: сначала экранируем всё, потом разрешаем немногое.
// Поддержка: **жирный**, *курсив*, заголовки #, списки - / 1., [[recipe:id]] → ссылка на рецепт.
import { esc } from './ui.js';
import { RECIPE_BY_ID } from '../shared/recipes.js';

function inline(s) {
  return s
    .replace(/\[\[recipe:([a-z0-9-]+)\]\]/g, (m, id) => (RECIPE_BY_ID[id] ? `<a class="rlink" href="#/recipe/${id}">${esc(RECIPE_BY_ID[id].title)}</a>` : ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
}

export function renderMarkdown(src) {
  const lines = esc(String(src || '')).split('\n');
  let html = ''; let list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-•*]\s+(.*)$/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; continue; }
    close();
    if ((m = line.match(/^#{1,4}\s+(.*)$/))) { html += `<h4>${inline(m[1])}</h4>`; continue; }
    if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  close();
  return html;
}
