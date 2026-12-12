# Foodly: Telegram Mini App

Foodly решает две задачи:

1. Выбрать блюдо, получить рецепт и список ингредиентов, найти недостающее в магазинах рядом и сравнить цены.
2. Отметить продукты, которые есть дома, увидеть блюда, которые можно приготовить, узнать, чего не хватает, и найти это рядом.

Foodly не занимается доставкой: в нём нет курьеров, ресторанов и продавцов.

## Что внутри

| Часть | Технологии | Где работает |
|---|---|---|
| Интерфейс (`web/`) | Чистый JS (ES-модули) без сборки, Telegram WebApp API, Leaflet | Render Static Site (бесплатно, не засыпает) |
| API (`server/`) | Node 20+, Express, knex, zod, helmet | Render Web Service (бесплатно, засыпает через 15 мин) |
| База | Postgres на Neon (бесплатно), локально SQLite | neon.tech |
| Магазины | OpenStreetMap через Overpass API: весь Ташкент одним запросом раз в 7 дней | хранятся в базе |
| Цены | Отчёты пользователей из Telegram и импорт CSV администратором | хранятся в базе |
| Данные пользователя | Telegram CloudStorage и localStorage (на сервер не отправляются) | устройство пользователя |

Рецепты, ингредиенты, подбор блюд, список покупок и таймеры работают прямо в интерфейсе. Пока бесплатный сервер «просыпается», приложение уже открыто и им можно пользоваться.

## 3D

- `web/lib/food3d.js` — 3D-модель любого блюда по составу: у каждого из 317 продуктов своя форма, рельеф (карты нормалей: поры бисквита, корочка, волокна мяса), посуда по типу блюда, раскладка без пересечений (проверяется тестом на всех рецептах).
- `web/lib/dessert3d.js` — детальные десерты: торты со слоями и кремом, тарты, капкейки, эклеры, макарон, пончики, рулеты, павлова, панна-котта, мороженое и др. (около 40 типов).
- `web/lib/table3d.js` — сервировка: посуда в стиле кухни (риштанский ляган, гжель, талавера, кобальт, керамика…), столешницы (дерево, мрамор, сланец, лён, атлас), приборы и мелочи вокруг блюда.
- `web/lib/physics3d.js` — своя лёгкая физика: падение, отскок, трение, качение, столкновения кусков, всплытие в супе. В 3D-просмотре продукты падают на тарелку, «Встряхнуть» подбрасывает, касание толкает.
- `web/lib/kitchen3d.js` — 3D-кухня для режима готовки: 17 разных сцен (нарезка, жарка, варка, томление, смешивание, блендер, тёрка, замес, раскатка, гриль, вливание, специи, шейкер, духовка, пауза, подача, подготовка), рука-риг с пальцами на суставах, газовое пламя, пар, брызги. Станции не пересекаются.
- `web/lib/wikiphoto.js` — настоящие фото блюд из Википедии (только свободные изображения и только статьи о еде), с подписью и ссылкой на автора и лицензию.
- `web/img/ing/*.webp` — 3D-картинки всех продуктов: `python3 scripts/render-products.py http://localhost:3000`.
- `web/img/dish/*.webp` — превью блюд, отрендеренные из этих моделей. Пересобрать после изменения рецептов:
  `npm start` и в другом окне `python3 scripts/render-dishes.py http://localhost:3000` (нужен Playwright: `pip install playwright && playwright install chromium`).

## Запуск на своём компьютере

```bash
npm install
npm run dev        # http://localhost:3000, демо-цены включены и помечены «ДЕМО»
npm test           # тесты: логика, API, безопасность, 3D, физика
TEST_DATABASE_URL=postgresql://... npm test   # те же тесты на Postgres
```

## Развёртывание (бесплатно)

### 1. Бот
1. В Telegram откройте @BotFather → `/newbot` → сохраните токен.
2. Позже, когда будет адрес сайта: `/newapp` (или Bot Settings → Configure Mini App) → укажите адрес `foodly-web`.

### 2. База данных (Neon)
1. Зарегистрируйтесь на https://neon.tech → создайте проект (регион Frankfurt).
2. Скопируйте строку подключения `postgresql://...?sslmode=require`.

> Не берите бесплатный Postgres на Render: он удаляется через 30 дней.

### 3. GitHub
```bash
git init && git add . && git commit -m "Foodly 1.0"
git remote add origin https://github.com/<вы>/foodly.git && git push -u origin main
```

### 4. Render
1. Dashboard → **New → Blueprint** → выберите репозиторий. Render прочитает `render.yaml` и создаст два сервиса.
2. Заполните переменные:
   - **foodly-api**: `DATABASE_URL` (Neon), `BOT_TOKEN`, `WEBAPP_URL=https://foodly-web.onrender.com`, `PUBLIC_API_URL=https://foodly-api.onrender.com`, `CORS_ORIGINS=https://foodly-web.onrender.com`.
   - **foodly-web**: `FOODLY_API_URL=https://foodly-api.onrender.com`, `BOT_LINK=https://t.me/<имя_бота>`.
3. Если Render выдал другие адреса, поправьте переменные и нажмите **Manual Deploy**.
4. При первом запуске API сам загрузит магазины Ташкента из OpenStreetMap, настроит кнопку меню и вебхук бота.

### 5. Проверка
- `https://foodly-api.onrender.com/api/health` должен вернуть `"ok": true` и количество магазинов.
- Откройте бота → кнопка **Foodly**.

## Цены: откуда берутся и как обновлять

Открытых API цен у Korzinka, Makro, Havas, Olma и «Магнит» нет. Foodly не парсит их сайты и не выдумывает цены. Источников три:

1. **Пользователи** добавляют цены с ценников (только из Telegram, с подписью initData). Есть лимит в день и защита от опечаток.
2. **Импорт CSV** (прайс магазина, партнёрская выгрузка, ручной сбор):
   ```bash
   curl -X POST https://foodly-api.onrender.com/api/admin/import \
     -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: text/csv" \
     --data-binary @scripts/prices-example.csv
   ```
   Колонки: `store_id` или `osm_ref`, `ingredient_key`, `product_name`, `price_uzs`, `pack_qty`, `pack_unit` (g/ml/pcs), `in_stock`, `expiry_date` (ГГГГ-ММ-ДД), `source` (import/store/admin). Ответ показывает, какие строки отклонены и почему.
3. **Магазин, которого нет в OSM**: `POST /api/admin/stores` с полями `{name, lat, lon, kind, address}`.

Другие операции администратора:
- `POST /api/admin/sync-stores` — обновить магазины сейчас;
- `POST /api/admin/prices/:id/hide` — скрыть ошибочную цену.

`ADMIN_TOKEN` смотрите в Render → foodly-api → Environment.

## Структура

```
server/            API: app.js (маршруты), telegram.js (подпись initData, бот), db.js
server/services/   stores.js (OSM), prices.js (сравнение), import.js (CSV), demo.js
web/               интерфейс: app.js (маршрутизация), views/*, lib/*, styles.css
web/shared/        общая логика сервера и интерфейса: рецепты, ингредиенты, единицы, подбор, цены, поиск
test/              node:test + supertest
docs/AUDIT.md      исследование, найденные проблемы, решения, ограничения
```

## Авторство данных
Фото блюд и продуктов: TheMealDB. Магазины и карта: © участники OpenStreetMap (ODbL). Иконки: Lucide (ISC). Шрифты: Playfair Display, Inter (OFL).
