# Рендерит картинки продуктов (3D-модель продукта) в web/img/ing/<key>.webp.
# Нужен запущенный сервер Foodly и Playwright с Chromium. Запуск: python3 scripts/render-products.py http://localhost:3000 [--force]
import asyncio, base64, os, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
force = '--force' in sys.argv
OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'img', 'ing')
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        page = await br.new_page(viewport={'width': 520, 'height': 520})
        await page.goto(f'{BASE}/dev/dish.html')
        for _ in range(100):
            if await page.evaluate('() => !!window.ready'): break
            await page.wait_for_timeout(100)
        keys = await page.evaluate("async () => Object.keys((await import('../shared/ingredients.js')).ING)")
        done = 0
        for k in keys:
            path = os.path.join(OUT, f'{k}.webp')
            if os.path.exists(path) and not force: continue
            d = await page.evaluate('([k]) => window.renderProduct(k, 256, "image/webp", 0.8)', [k])
            open(path, 'wb').write(base64.b64decode(d.split(',')[1])); done += 1
        print('готово', done, 'из', len(keys))
        await br.close()
asyncio.run(main())
