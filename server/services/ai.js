// Цепочка ИИ-сервисов с автоматическим переключением.
// Каждый ключ × модель — отдельный «слот» (у Gemini и Groq лимиты считаются отдельно для каждой модели). Если слот получил 429 (лимит), он «перезаряжается» (cooldown),
// а запрос сразу уходит следующему готовому слоту. Ключей у одного сервиса может быть несколько: KEY1,KEY2.
// Почти все сервисы совместимы с OpenAI Chat Completions; Anthropic — свой формат.

const PROVIDERS = {
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite', env: 'GEMINI_API_KEY', free: true, url: 'https://aistudio.google.com/apikey' },
  groq: { base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b,openai/gpt-oss-20b', env: 'GROQ_API_KEY', free: true, url: 'https://console.groq.com/keys' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'openrouter/free', env: 'OPENROUTER_API_KEY', free: true, url: 'https://openrouter.ai/keys' },
  github: { base: 'https://models.github.ai/inference', model: 'openai/gpt-4.1-mini', env: 'GITHUB_MODELS_TOKEN', free: true, url: 'https://github.com/settings/personal-access-tokens' },
  cloudflare: { base: 'https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/v1', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', env: 'CLOUDFLARE_API_TOKEN', free: true, url: 'https://dash.cloudflare.com/profile/api-tokens' },
  sambanova: { base: 'https://api.sambanova.ai/v1', model: 'Meta-Llama-3.3-70B-Instruct', env: 'SAMBANOVA_API_KEY', free: true, url: 'https://cloud.sambanova.ai/apis' },
  nvidia: { base: 'https://integrate.api.nvidia.com/v1', model: 'meta/llama-3.3-70b-instruct', env: 'NVIDIA_API_KEY', free: true, url: 'https://build.nvidia.com' },
  cohere: { base: 'https://api.cohere.ai/compatibility/v1', model: 'command-a-03-2025', env: 'COHERE_API_KEY', free: true, url: 'https://dashboard.cohere.com/api-keys' },
  mistral: { base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', env: 'MISTRAL_API_KEY', free: false, url: 'https://console.mistral.ai/api-keys' },
  cerebras: { base: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b', env: 'CEREBRAS_API_KEY', free: false, url: 'https://cloud.cerebras.ai' },
  deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', env: 'DEEPSEEK_API_KEY', free: false, url: 'https://platform.deepseek.com/api_keys' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', env: 'OPENAI_API_KEY', free: false, url: 'https://platform.openai.com/api-keys' },
  anthropic: { base: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', env: 'ANTHROPIC_API_KEY', free: false, kind: 'anthropic', url: 'https://console.anthropic.com/settings/keys' },
};
export const PROVIDER_INFO = PROVIDERS;
const DEFAULT_ORDER = ['gemini', 'groq', 'openrouter', 'github', 'cloudflare', 'cohere', 'sambanova', 'nvidia', 'mistral', 'cerebras', 'deepseek', 'openai', 'anthropic'];

export function buildSlots(env = process.env) {
  const order = (env.AI_ORDER || DEFAULT_ORDER.join(',')).split(',').map((s) => s.trim()).filter((s) => PROVIDERS[s]);
  const slots = [];
  for (const name of order) {
    const p = PROVIDERS[name];
    const keys = String(env[p.env] || env[`${p.env}S`] || '').split(',').map((s) => s.trim()).filter(Boolean);
    const models = String(env[`${name.toUpperCase()}_MODEL`] || p.model).split(',').map((s) => s.trim()).filter(Boolean);
    let base = env[`${name.toUpperCase()}_BASE_URL`] || p.base;
    if (base.includes('{CLOUDFLARE_ACCOUNT_ID}')) { if (!env.CLOUDFLARE_ACCOUNT_ID) continue; base = base.replace('{CLOUDFLARE_ACCOUNT_ID}', env.CLOUDFLARE_ACCOUNT_ID); }
    keys.forEach((key, i) => models.forEach((model) => slots.push({ id: `${name}#${i + 1}${models.length > 1 ? `:${model}` : ''}`, name, base, key, model, kind: p.kind || 'openai', coolUntil: 0, fails: 0, ok: 0, last: null })));
  }
  // Свои сервисы: AI_EXTRA='[{"name":"my","base":"https://…/v1","key":"…","model":"…"}]'
  try {
    for (const x of JSON.parse(env.AI_EXTRA || '[]')) slots.push({ id: `extra:${x.name}`, name: x.name, base: x.base, key: x.key, model: x.model, kind: 'openai', coolUntil: 0, fails: 0, ok: 0, last: null });
  } catch { console.warn('[ai] AI_EXTRA: неверный JSON'); }
  return slots;
}

class AiError extends Error { constructor(msg, status, retryAfter) { super(msg); this.status = status; this.retryAfter = retryAfter; } }

async function callSlot(slot, { system, messages, maxTokens, temperature, timeoutMs, fetchImpl }) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res;
    if (slot.kind === 'anthropic') {
      res = await fetchImpl(`${slot.base}/messages`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': slot.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: slot.model, system, max_tokens: maxTokens, temperature, messages }),
      });
    } else {
      const headers = { 'content-type': 'application/json', authorization: `Bearer ${slot.key}` };
      if (slot.name === 'openrouter') { headers['HTTP-Referer'] = process.env.WEBAPP_URL || 'https://foodly.app'; headers['X-Title'] = 'Foodly'; }
      res = await fetchImpl(`${slot.base}/chat/completions`, {
        method: 'POST', signal: ctrl.signal, headers,
        body: JSON.stringify({
          model: slot.model, max_tokens: maxTokens, temperature, messages: [{ role: 'system', content: system }, ...messages],
          ...(slot.name === 'gemini' ? { reasoning_effort: 'low' } : {}), // меньше «размышлений» — меньше расход квоты
        }),
      });
    }
    const text = await res.text();
    if (!res.ok) {
      const ra = Number(res.headers.get('retry-after')) || null;
      throw new AiError(`${res.status} ${text.slice(0, 200)}`, res.status, ra);
    }
    const json = JSON.parse(text);
    const out = slot.kind === 'anthropic'
      ? (json.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('')
      : json.choices?.[0]?.message?.content;
    const clean = String(out || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); // у части моделей есть «размышления»
    if (!clean) throw new AiError('пустой ответ', 502);
    return clean;
  } catch (e) {
    if (e.name === 'AbortError') throw new AiError('таймаут', 504);
    throw e;
  } finally { clearTimeout(t); }
}

export function createAi({ env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), log = console } = {}) {
  const slots = buildSlots(env);
  const strategy = env.AI_STRATEGY === 'roundrobin' ? 'roundrobin' : 'failover';
  let rr = 0;

  function cool(slot, e) {
    const s = e.status;
    let ms;
    if (s === 429) ms = (e.retryAfter ? e.retryAfter * 1000 : 0) || Math.min(15 * 60e3, 30e3 * 2 ** Math.min(slot.fails, 5));
    else if (s === 401 || s === 403) ms = 6 * 3600e3; // ключ неверный или отозван
    else if (s === 400 || s === 404 || s === 422) ms = 3600e3; // модель не найдена / неверный запрос — проверьте *_MODEL
    else ms = 20e3 * Math.min(4, slot.fails + 1);
    slot.coolUntil = now() + ms;
  }

  async function chat({ system, messages, maxTokens = 900, temperature = 0.6, timeoutMs = 25000, budgetMs = 70000 }) {
    const started = now();
    const ready = slots.filter((s) => s.coolUntil <= now());
    let ordered = ready;
    if (strategy === 'roundrobin' && ready.length) { const k = rr++ % ready.length; ordered = [...ready.slice(k), ...ready.slice(0, k)]; }
    // Если все «перезаряжаются», пробуем тот, что освободится раньше всех.
    if (!ordered.length && slots.length) ordered = [...slots].sort((a, b) => a.coolUntil - b.coolUntil).slice(0, 1);
    const tried = [];
    for (const slot of ordered) {
      if (now() - started > budgetMs) break;
      try {
        const text = await callSlot(slot, { system, messages, maxTokens, temperature, timeoutMs, fetchImpl });
        slot.ok++; slot.fails = 0; slot.last = { at: now(), ok: true };
        return { text, provider: slot.name, slot: slot.id, tried };
      } catch (e) {
        slot.fails++; slot.last = { at: now(), ok: false, status: e.status || 0, error: String(e.message).slice(0, 160) };
        cool(slot, e);
        tried.push(`${slot.id}: ${e.status || 'err'}`);
        log.warn?.(`[ai] ${slot.id} → ${e.status || ''} ${String(e.message).slice(0, 120)}`);
      }
    }
    const err = new Error(slots.length ? 'Все ИИ-сервисы сейчас недоступны' : 'ИИ-сервисы не настроены');
    err.code = slots.length ? 'ai_unavailable' : 'ai_not_configured';
    err.tried = tried;
    throw err;
  }

  function status() {
    return slots.map((s) => ({ id: s.id, model: s.model, ready: s.coolUntil <= now(), coolSec: Math.max(0, Math.round((s.coolUntil - now()) / 1000)), ok: s.ok, fails: s.fails, last: s.last }));
  }

  return { chat, status, configured: () => slots.length > 0, slots };
}
