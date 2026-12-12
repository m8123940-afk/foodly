// Напоминания о приёмах пищи. Раз в минуту проверяем, у кого наступило время приёма пищи
// (в часовом поясе пользователя), и пишем в Telegram. На Render Free сервер может «спать» —
// тогда напоминание придёт с опозданием или не придёт; это честно указано в настройках.
export function localParts(tz, now = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export async function saveReminders(db, { userHash, chatId, enabled, tz, slots, meals }) {
  if (!enabled) { await db('reminders').where({ user_hash: userHash }).del(); return { enabled: false }; }
  const row = { chat_id: chatId, tz, slots: JSON.stringify(slots), meals: JSON.stringify(meals || {}), updated_at: new Date() };
  const ex = await db('reminders').where({ user_hash: userHash }).first();
  if (ex) await db('reminders').where({ user_hash: userHash }).update(row);
  else await db('reminders').insert({ user_hash: userHash, sent: '{}', ...row });
  return { enabled: true };
}

export async function tickReminders(db, send, now = new Date(), log = console) {
  const rows = await db('reminders').select();
  let sent = 0;
  for (const r of rows) {
    let slots; let meals; let done;
    try { slots = JSON.parse(r.slots); meals = JSON.parse(r.meals || '{}'); done = JSON.parse(r.sent || '{}'); } catch { continue; }
    let tz = r.tz;
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'Asia/Tashkent'; }
    const { day, minutes } = localParts(tz, now);
    let changed = false;
    for (const s of slots) {
      const [h, m] = String(s.time).split(':').map(Number);
      const at = h * 60 + m;
      const key = `${day}:${s.id}`;
      // окно 0…20 мин после времени — на случай, если сервер проснулся с опозданием
      if (minutes < at || minutes > at + 20 || done[key]) continue;
      const dishes = meals?.[day]?.[s.id] || [];
      const text = dishes.length ? `🍽 <b>${s.label}</b> в ${s.time}\nПо плану: ${dishes.join(', ')}.\nПриятного аппетита!` : `🍽 <b>${s.label}</b> в ${s.time}. Блюдо ещё не выбрано — загляните в «Рацион».`;
      try { await send(r.chat_id, text); sent++; } catch (e) { log.warn?.(`[remind] ${e.message}`); if (/blocked|chat not found/i.test(e.message)) await db('reminders').where({ user_hash: r.user_hash }).del(); }
      done[key] = true; changed = true;
    }
    if (changed) {
      const keep = Object.fromEntries(Object.entries(done).filter(([k]) => k >= day));
      await db('reminders').where({ user_hash: r.user_hash }).update({ sent: JSON.stringify(keep) });
    }
  }
  return sent;
}
