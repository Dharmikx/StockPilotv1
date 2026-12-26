// Central, env-driven configuration for Factory Intelligence AI.
// Uses the ERP's current GEMINI_MODEL by default; never hardcodes secrets.

export const GLOBAL_SCOPE_ORG_ID = null;

export function getAIConfig() {
  const currentModel = (process.env.GEMINI_MODEL || '').trim() || 'gemini-2.5-flash';
  const fastModel = (process.env.AI_MODEL_FAST || '').trim() || currentModel;
  const advancedModel = (process.env.AI_MODEL_ADVANCED || '').trim() || currentModel;
  const ragModel = (process.env.AI_MODEL_RAG || '').trim() || currentModel;
  const toolModel = (process.env.AI_MODEL_TOOL || '').trim() || currentModel;
  const embedModel = (process.env.AI_EMBED_MODEL || '').trim() || 'text-embedding-004';

  return {
    enabled: process.env.AI_ENABLED !== 'false',
    primaryProvider: (process.env.AI_PRIMARY_PROVIDER || 'gemini').toLowerCase(),
    fallbackProvider: (process.env.AI_FALLBACK_PROVIDER || '').toLowerCase() || (process.env.OPENAI_API_KEY ? 'openai' : ''),
    geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    models: {
      fast: fastModel,
      advanced: advancedModel,
      rag: ragModel,
      tool: toolModel,
      embed: embedModel,
      openaiFast: process.env.AI_OPENAI_MODEL_FAST || 'gpt-4o-mini',
      openaiAdvanced: process.env.AI_OPENAI_MODEL_ADVANCED || 'gpt-4o',
    },
    maxOutputTokens: {
      fast: Number(process.env.AI_MAX_TOKENS_FAST) || 1024,
      advanced: Number(process.env.AI_MAX_TOKENS_ADVANCED) || 4096,
      rag: Number(process.env.AI_MAX_TOKENS_RAG) || 2048,
      tool: Number(process.env.AI_MAX_TOKENS_TOOL) || 2048,
    },
    timeoutMs: Math.max(5000, Number(process.env.AI_REQUEST_TIMEOUT_MS) || 25000),
    maxRetries: 2,
    defaultMonthlyTokens: Number(process.env.AI_DEFAULT_MONTHLY_TOKENS) || 2_000_000,
    defaultDailyUserRequests: Number(process.env.AI_DEFAULT_DAILY_USER_REQUESTS) || 150,
    maxConcurrentPerOrg: Math.max(1, Number(process.env.AI_MAX_CONCURRENT_PER_ORG) || 5),
    maxToolHops: 3,
    maxHistoryTurns: 10,
    maxUploadBytes: 10 * 1024 * 1024,
    // Approximate USD per 1M tokens for internal cost tracking (env-overridable later).
    pricingPer1M: {
      fast: { input: 0.15, output: 0.6 },
      advanced: { input: 1.25, output: 5.0 },
      rag: { input: 0.15, output: 0.6 },
      tool: { input: 0.15, output: 0.6 },
      embed: { input: 0.02, output: 0 },
    },
  };
}

export function estimateCostUsd(tier, inputTokens = 0, outputTokens = 0, embeddingTokens = 0) {
  const cfg = getAIConfig();
  const p = cfg.pricingPer1M[tier] || cfg.pricingPer1M.fast;
  const cost =
    (Number(inputTokens || 0) / 1_000_000) * p.input +
    (Number(outputTokens || 0) / 1_000_000) * p.output +
    (Number(embeddingTokens || 0) / 1_000_000) * cfg.pricingPer1M.embed.input;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
