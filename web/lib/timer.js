// Таймеры готовки: несколько одновременно, переживают переход между экранами.
import { icon } from '../icons.js';
import { haptic } from './tg.js';
import { toast, esc } from './ui.js';

let list = []; // { id, label, end, finished }
let tick = null;
const listeners = new Set();
const el = () => document.getElementById('timer');
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.3, 0.6, 1.2, 1.5, 1.8].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = t > 1 ? 1047 : 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
    });
  } catch { /* без звука */ }
}

function draw() {
  const node = el();
  if (!node) return;
  for (const t of list) {
    if (!t.finished && t.end <= Date.now()) {
      t.finished = true; haptic.ok(); beep(); try { navigator.vibrate?.([200, 100, 200, 100, 400]); } catch { /* */ }
      toast(`Готово: ${t.label}`);
      try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Foodly: таймер', { body: t.label }); } catch { /* */ }
    }
  }
  if (!list.length) { node.className = 'timers'; node.innerHTML = ''; clearInterval(tick); tick = null; return; }
  node.className = 'timers show';
  node.innerHTML = list.map((t) => `<div class="timer-pill ${t.finished ? 'done' : ''}" title="${esc(t.label)}">
    ${icon('timer', 16)}<span>${t.finished ? 'Готово!' : fmt(t.end - Date.now())}</span>
    <button type="button" data-timer-stop="${t.id}" aria-label="Остановить таймер: ${esc(t.label)}">${icon('x', 14)}</button></div>`).join('');
  listeners.forEach((fn) => fn(list));
}

export function startTimer(minutes, label) {
  list = list.filter((t) => t.label !== label);
  list.push({ id: Math.random().toString(36).slice(2, 8), label, end: Date.now() + minutes * 60000, finished: false });
  if (list.length > 6) list.shift();
  if (!tick) tick = setInterval(draw, 1000);
  draw(); haptic.light();
}
export function stopTimer(id) { list = list.filter((t) => t.id !== id); draw(); }
export const timers = () => list;
export const timerActive = () => list.length > 0;
export function onTimers(fn) { listeners.add(fn); return () => listeners.delete(fn); }

document.addEventListener('click', (e) => { const b = e.target.closest('[data-timer-stop]'); if (b) stopTimer(b.dataset.timerStop); });
