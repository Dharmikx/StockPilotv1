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

export function resolveModelForTier(tier, providerName) {
  const cfg = getAIConfig();
  if (providerName === 'openai') {
    return tier === 'advanced' ? cfg.models.openaiAdvanced : cfg.models.openaiFast;
  }
  return cfg.models[tier] || cfg.models.fast;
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
    const model = resolveModelForTier(tier, provider.name);
    for (let attempt = 0; attempt <= cfg.maxRetries; attempt += 1) {
      if (signal?.aborted) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' });
      try {
        return await provider.generate({
          model,
          systemPrompt,
          messages,
          tools,
          maxOutputTokens: getMaxTokensForTier(tier),
          temperature,
          signal,
        });
      } catch (err) {
        lastErr = err;
        const status = Number(err?.status || err?.code || 0);
        const retryable = status === 429 || status >= 500 || /timeout|rate|overloaded|unavailable/i.test(String(err?.message || ''));
        if (!retryable || attempt === cfg.maxRetries) break;
        await sleep(300 * 2 ** attempt);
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
    const model = resolveModelForTier(tier, provider.name);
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
        signal,
      })) {
        emitted = true;
        yield ev;
      }
      if (emitted) return;
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) return;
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
