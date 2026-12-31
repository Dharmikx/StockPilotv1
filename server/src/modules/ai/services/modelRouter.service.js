import { getAIConfig } from '../config/ai.config.js';
import { geminiProvider } from '../providers/gemini.provider.js';
import { openaiProvider } from '../providers/openai.provider.js';

const PROVIDERS = {
  gemini: geminiProvider,
  openai: openaiProvider,
};

// Cache the last working model per provider so repeat calls succeed on attempt #1 (fast!).
const lastWorkingModel = new Map();
let discoveredGeminiCache = { at: 0, models: [] };

function getProviderList() {
  const cfg = getAIConfig();
  const list = [];
  const primary = PROVIDERS[cfg.primaryProvider];
  if (primary?.isConfigured()) list.push(primary);
  const fallback = PROVIDERS[cfg.fallbackProvider];
  if (fallback?.isConfigured() && fallback !== primary) list.push(fallback);
  for (const p of Object.values(PROVIDERS)) {
    if (p.isConfigured() && !list.includes(p)) list.push(p);
  }
  return list;
}

export function getCandidateModelsForTier(tier, providerName) {
  const cfg = getAIConfig();
  if (providerName === 'openai') {
    const primary = tier === 'advanced' ? cfg.models.openaiAdvanced : cfg.models.openaiFast;
    return [lastWorkingModel.get('openai'), primary, 'gpt-4o-mini'].filter((v, i, a) => v && a.indexOf(v) === i);
  }
  // Match the proven cascade already working in docExtractor.js, keeping last working & configured model first
  return [
    lastWorkingModel.get('gemini'),
    cfg.models[tier] || cfg.models.fast,
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ].filter((v, i, a) => v && a.indexOf(v) === i);
}

async function getDiscoveredGeminiModels(provider) {
  if (provider.name !== 'gemini' || typeof provider.listModels !== 'function') return [];
  const now = Date.now();
  if (discoveredGeminiCache.models.length && now - discoveredGeminiCache.at < 3600_000) {
    return discoveredGeminiCache.models;
  }
  const found = await provider.listModels();
  if (found.length) discoveredGeminiCache = { at: now, models: found };
  return found;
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

function isAuthError(err) {
  const status = Number(err?.status || err?.code || 0);
  return status === 401 || status === 403 || /api[_\s-]*key.*invalid|unauthenticated/i.test(String(err?.message || ''));
}

export async function generateWithRouting({ tier = 'fast', systemPrompt, messages, tools = [], temperature = 0.2, signal }) {
  const providers = getProviderList();
  if (!providers.length) {
    throw Object.assign(new Error('No AI provider API key configured on server (set GEMINI_API_KEY).'), { status: 503 });
  }

  let lastErr = null;
  const attempts = [];
  for (const provider of providers) {
    let models = getCandidateModelsForTier(tier, provider.name);
    let triedDiscovery = false;

    for (let idx = 0; idx < models.length; idx += 1) {
      const model = models[idx];
      if (signal?.aborted) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' });
      const callSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);
      try {
        const out = await provider.generate({
          model,
          systemPrompt,
          messages,
          tools,
          maxOutputTokens: getMaxTokensForTier(tier),
          temperature,
          signal: callSignal,
        });
        lastWorkingModel.set(provider.name, model);
        return out;
      } catch (err) {
        lastErr = err;
        attempts.push(`${provider.name}/${model}:${err?.status || err?.code || 'err'}`);
        console.warn(`[FactoryAI] generate failed (${provider.name}/${model}):`, err?.status || '', err?.message || err);
        if (signal?.aborted) throw err;
        if (isAuthError(err)) break;

        // If static candidates are exhausted, auto-discover live Gemini models once
        if (idx === models.length - 1 && !triedDiscovery && provider.name === 'gemini') {
          triedDiscovery = true;
          const discovered = await getDiscoveredGeminiModels(provider);
          const fresh = discovered.filter((m) => !models.includes(m));
          if (fresh.length) models = [...models, ...fresh];
        }
      }
    }
  }
  if (lastErr && attempts.length) lastErr.attempts = attempts;
  throw lastErr || new Error('All AI providers failed');
}

export async function* streamWithRouting({ tier = 'fast', systemPrompt, messages, tools = [], temperature = 0.2, signal }) {
  const providers = getProviderList();
  if (!providers.length) {
    throw Object.assign(new Error('No AI provider API key configured on server (set GEMINI_API_KEY).'), { status: 503 });
  }

  let lastErr = null;
  const attempts = [];
  for (const provider of providers) {
    let models = getCandidateModelsForTier(tier, provider.name);
    let triedDiscovery = false;

    for (let idx = 0; idx < models.length; idx += 1) {
      const model = models[idx];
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
        if (emitted) {
          lastWorkingModel.set(provider.name, model);
          return;
        }
      } catch (err) {
        lastErr = err;
        attempts.push(`${provider.name}/${model}:${err?.status || err?.code || 'err'}`);
        console.warn(`[FactoryAI] stream failed (${provider.name}/${model}):`, err?.status || '', err?.message || err);
        if (signal?.aborted) return;
        if (isAuthError(err)) break;

        if (idx === models.length - 1 && !triedDiscovery && provider.name === 'gemini') {
          triedDiscovery = true;
          const discovered = await getDiscoveredGeminiModels(provider);
          const fresh = discovered.filter((m) => !models.includes(m));
          if (fresh.length) models = [...models, ...fresh];
        }
      }
    }
  }
  if (lastErr && attempts.length) lastErr.attempts = attempts;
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
