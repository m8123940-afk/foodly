// Проверка синтаксиса всех модулей интерфейса (без браузера).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory() && e.name !== 'vendor') walk(p); else if (p.endsWith('.js')) files.push(p);
});
walk('web');
for (const f of files) execFileSync(process.execPath, ['--check', f]);
console.log(`ok: ${files.length} файлов`);
