import { getAIConfig } from '../config/ai.config.js';
import { geminiProvider } from '../providers/gemini.provider.js';
import { openaiProvider } from '../providers/openai.provider.js';

const PROVIDERS = {
  gemini: geminiProvider,
  openai: openaiProvider,
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getProviderList() {
  const cfg = getAIConfig();
  const list = [];
  const primary = PROVIDERS[cfg.primaryProvider];
  if (primary?.isConfigured()) list.push(primary);
  const fallback = PROVIDERS[cfg.fallbackProvider];
  if (fallback?.isConfigured() && fallback !== primary) list.push(fallback);
  // Ensure whichever provider has a key is available even if config swapped
  for (const p of Object.values(PROVIDERS)) {
    if (p.isConfigured() && !list.includes(p)) list.push(p);
  }
  return list;
}

export function getCandidateModelsForTier(tier, providerName) {
  const cfg = getAIConfig();
  if (providerName === 'openai') {
    const primary = tier === 'advanced' ? cfg.models.openaiAdvanced : cfg.models.openaiFast;
    return [primary, 'gpt-4o-mini'].filter((v, i, a) => v && a.indexOf(v) === i);
  }
  // Match the proven cascade already working in docExtractor.js, keeping configured model first
  return [
    cfg.models[tier] || cfg.models.fast,
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-2.5-flash',
  ].filter((v, i, a) => v && a.indexOf(v) === i);
}

export function resolveModelForTier(tier, providerName) {
  return getCandidateModelsForTier(tier, providerName)[0];
}

export function getMaxTokensForTier(tier) {
  const cfg = getAIConfig();
  return cfg.maxOutputTokens[tier] || cfg.maxOutputTokens.fast;
}

export function isAnyProviderConfigured() {
  return getProviderList().length > 0;
}

export async function generateWithRouting({ tier = 'fast', systemPrompt, messages, tools = [], temperature = 0.2, signal }) {
  const cfg = getAIConfig();
  const providers = getProviderList();
  if (!providers.length) {
    throw Object.assign(new Error('No AI provider API key configured on server (set GEMINI_API_KEY).'), { status: 503 });
  }

  let lastErr = null;
  for (const provider of providers) {
    const models = getCandidateModelsForTier(tier, provider.name);
    for (const model of models) {
      if (signal?.aborted) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' });
      const callSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);
      try {
        return await provider.generate({
          model,
          systemPrompt,
          messages,
          tools,
          maxOutputTokens: getMaxTokensForTier(tier),
          temperature,
          signal: callSignal,
        });
      } catch (err) {
        lastErr = err;
        console.warn(`[FactoryAI] generate failed (${provider.name}/${model}):`, err?.status || '', err?.message || err);
        if (signal?.aborted) throw err;
        const status = Number(err?.status || err?.code || 0);
        // Invalid API key won't succeed on another model of the same provider — fail fast to fallback provider
        if (status === 401 || status === 403 || /api[_\s-]*key.*invalid/i.test(String(err?.message || ''))) break;
      }
    }
  }
  throw lastErr || new Error('All AI providers failed');
}

export async function* streamWithRouting({ tier = 'fast', systemPrompt, messages, tools = [], temperature = 0.2, signal }) {
  const providers = getProviderList();
  if (!providers.length) {
    throw Object.assign(new Error('No AI provider API key configured on server (set GEMINI_API_KEY).'), { status: 503 });
  }

  let lastErr = null;
  for (const provider of providers) {
    const models = getCandidateModelsForTier(tier, provider.name);
    for (const model of models) {
      if (signal?.aborted) return;
      const callSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
      try {
        yield { type: 'meta', provider: provider.name, model };
        let emitted = false;
        for await (const ev of provider.stream({
          model,
          systemPrompt,
          messages,
          tools,
          maxOutputTokens: getMaxTokensForTier(tier),
          temperature,
          signal: callSignal,
        })) {
          if (ev.type === 'text' || ev.type === 'tool_calls') emitted = true;
          yield ev;
        }
        if (emitted) return;
      } catch (err) {
        lastErr = err;
        console.warn(`[FactoryAI] stream failed (${provider.name}/${model}):`, err?.status || '', err?.message || err);
        if (signal?.aborted) return;
        const status = Number(err?.status || err?.code || 0);
        if (status === 401 || status === 403 || /api[_\s-]*key.*invalid/i.test(String(err?.message || ''))) break;
      }
    }
  }
  throw lastErr || new Error('Streaming failed on all configured AI providers');
}

export async function embedTextsWithRouting(texts = [], signal) {
  const providers = getProviderList();
  if (!providers.length || !texts.length) return { vectors: [], embeddingTokens: 0, model: '' };
  const cfg = getAIConfig();
  let lastErr = null;
  for (const provider of providers) {
    try {
      const model = provider.name === 'gemini' ? cfg.models.embed : 'text-embedding-3-small';
      const out = await provider.embed({ model, texts, signal });
      return { ...out, model, provider: provider.name };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Embedding generation failed');
}
