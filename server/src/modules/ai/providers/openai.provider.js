import { BaseAIProvider } from './base.provider.js';
import { getAIConfig } from '../config/ai.config.js';

/**
 * Optional OpenAI-compatible provider adapter (uses native fetch — zero extra SDK deps).
 * Works as a fallback provider if OPENAI_API_KEY is configured.
 */
export class OpenAIProvider extends BaseAIProvider {
  constructor() {
    super('openai');
  }

  isConfigured() {
    return Boolean(getAIConfig().openaiApiKey);
  }

  _buildMessages(systemPrompt, messages = []) {
    const out = [];
    if (systemPrompt) out.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') });
    }
    return out;
  }

  async generate({ model, systemPrompt, messages, tools = [], maxOutputTokens = 2048, temperature = 0.2, signal }) {
    const cfg = getAIConfig();
    if (!cfg.openaiApiKey) {
      throw Object.assign(new Error('OpenAI API key is not configured.'), { status: 503 });
    }
    const body = {
      model: model || cfg.models.openaiFast,
      messages: this._buildMessages(systemPrompt, messages),
      max_tokens: maxOutputTokens,
      temperature,
    };
    if (tools.length) {
      body.tools = tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.jsonSchema || { type: 'object', properties: {} } },
      }));
    }
    const resp = await fetch(`${cfg.openaiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.openaiApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal || AbortSignal.timeout(cfg.timeoutMs),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw Object.assign(new Error(data.error?.message || `OpenAI request failed (${resp.status})`), { status: resp.status });

    const choice = data.choices?.[0]?.message || {};
    const toolCalls = (choice.tool_calls || []).map((tc) => {
      let args = {};
      try { args = JSON.parse(tc.function?.arguments || '{}'); } catch {}
      return { name: tc.function?.name, args };
    });

    return {
      text: choice.content || '',
      toolCalls,
      usage: {
        inputTokens: Number(data.usage?.prompt_tokens || 0),
        outputTokens: Number(data.usage?.completion_tokens || 0),
      },
      model: body.model,
      provider: this.name,
    };
  }

  async *stream({ model, systemPrompt, messages, tools = [], maxOutputTokens = 2048, temperature = 0.2, signal }) {
    const res = await this.generate({ model, systemPrompt, messages, tools, maxOutputTokens, temperature, signal });
    if (res.text) yield { type: 'text', text: res.text };
    if (res.toolCalls?.length) yield { type: 'tool_calls', toolCalls: res.toolCalls };
    yield { type: 'usage', usage: res.usage };
  }

  async embed({ texts = [], signal }) {
    const cfg = getAIConfig();
    if (!cfg.openaiApiKey || !texts.length) return { vectors: [], embeddingTokens: 0 };
    const resp = await fetch(`${cfg.openaiBaseUrl}/embeddings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.openaiApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: texts }),
      signal: signal || AbortSignal.timeout(cfg.timeoutMs),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error?.message || `OpenAI embedding failed (${resp.status})`);
    return {
      vectors: (data.data || []).map((d) => d.embedding || []),
      embeddingTokens: Number(data.usage?.total_tokens || 0),
    };
  }
}

export const openaiProvider = new OpenAIProvider();
