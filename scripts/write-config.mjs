// Сборка статического сайта на Render: записывает адрес API в web/config.js.
import fs from 'node:fs';
const apiUrl = (process.env.FOODLY_API_URL || '').replace(/\/$/, '');
const botLink = process.env.BOT_LINK || '';
if (!apiUrl) console.warn('[config] FOODLY_API_URL не задан — интерфейс будет обращаться к тому же адресу.');
fs.writeFileSync(new URL('../web/config.js', import.meta.url), `window.FOODLY_CONFIG = ${JSON.stringify({ apiUrl, botLink })};\n`);
console.log('[config] web/config.js:', { apiUrl, botLink });
