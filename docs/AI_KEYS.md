# Ключи для ИИ-повара

Повар работает по цепочке. Каждый ключ × модель — отдельный «слот».
Если слот получил 429 (лимит), он «перезаряжается» (по Retry-After или 1→2→4… мин), а запрос сразу уходит следующему.
Неверный ключ (401/403) отключается на 6 часов. Если все слоты заняты — отвечает «повар без ИИ» (встроенная база: время варки, замены, подбор по продуктам).
Ключи задаются только в Render → Environment. В код и GitHub их не кладите.

| Переменная | Сервис | Бесплатно? | Где получить |
|---|---|---|---|
| GEMINI_API_KEY | Google Gemini Flash / Flash-Lite | да, бесплатный уровень в AI Studio | aistudio.google.com → Get API key |
| GROQ_API_KEY | Groq (gpt-oss-120b / 20b) | да, ~30 запросов/мин, ~1000/день | console.groq.com/keys |
| OPENROUTER_API_KEY | OpenRouter, модель `openrouter/free` | да, ~50/день (1000/день после разового пополнения $10) | openrouter.ai/keys |
| GITHUB_MODELS_TOKEN | GitHub Models | да, небольшие лимиты | github.com/settings/tokens (право models:read) |
| CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID | Workers AI | да, дневная квота | dash.cloudflare.com → AI |
| CEREBRAS_API_KEY, MISTRAL_API_KEY, COHERE_API_KEY, SAMBANOVA_API_KEY, NVIDIA_API_KEY | разные | бесплатный/пробный уровень, условия меняются | сайты сервисов |
| DEEPSEEK_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY | платные | нет, но дёшево на малых моделях | — |

Лимиты указаны по данным на конец 2026 года и могут меняться — проверьте на сайте сервиса.

Рекомендуемый минимум: **GEMINI_API_KEY + GROQ_API_KEY + OPENROUTER_API_KEY** — три независимых бесплатных сервиса.
Можно дать несколько ключей одного сервиса через запятую, но только если это разрешают его правила.

Дополнительно: `<ИМЯ>_MODEL` — своя модель, `AI_ORDER=groq,gemini` — порядок, `AI_STRATEGY=roundrobin` — распределять нагрузку по кругу,
`AI_EXTRA` — JSON-список любых OpenAI-совместимых сервисов `[{"name":"x","baseUrl":"https://…/v1","key":"…","model":"…"}]`.
Состояние слотов: `GET /api/admin/ai-status` с заголовком `x-admin-token`.
