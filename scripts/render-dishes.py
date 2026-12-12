# Рендерит превью блюд (3D-модель по составу) в web/img/dish/<id>.webp.
# Нужны: запущенный сервер Foodly (npm start) и Playwright с Chromium.
# Запуск: python3 scripts/render-dishes.py http://localhost:3000 [начало] [конец] [--force]
import asyncio, base64, json, os, sys, urllib.request
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
a = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 0
b = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 10**9
force = '--force' in sys.argv
OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'img', 'dish')
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        exe = os.environ.get('CHROME') or None
        br = await p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        page = await br.new_page(viewport={'width': 520, 'height': 520})
        await page.goto(f'{BASE}/dev/dish.html')
        for _ in range(100):
            if await page.evaluate('() => !!window.ready'): break
            await page.wait_for_timeout(100)
        ids = await page.evaluate("async () => (await import('../shared/recipes.js')).RECIPES.map((r) => r.id)")
        ids = ids[a:b]
        done = 0
        for i in ids:
            path = os.path.join(OUT, f'{i}.webp')
            if os.path.exists(path) and not force: continue
            d = await page.evaluate('([i]) => window.renderDish(i, 560, "image/webp", 0.8)', [i])
            open(path, 'wb').write(base64.b64decode(d.split(',')[1]))
            done += 1
        print('готово', done, 'из', len(ids))
        await br.close()
asyncio.run(main())
