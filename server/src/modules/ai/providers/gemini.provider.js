import { GoogleGenAI } from '@google/genai';
import { BaseAIProvider } from './base.provider.js';
import { getAIConfig } from '../config/ai.config.js';

function toGeminiContents(messages = []) {
  return messages.map((m) => {
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (Array.isArray(m.parts)) return { role, parts: m.parts };
    const parts = [{ text: String(m.content || '') }];
    if (m.inlineData) parts.push({ inlineData: m.inlineData });
    return { role, parts };
  });
}

function toGeminiTools(tools = []) {
  if (!tools.length) return undefined;
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parametersJsonSchema: t.jsonSchema || { type: 'object', properties: {} },
      })),
    },
  ];
}

export class GeminiProvider extends BaseAIProvider {
  constructor() {
    super('gemini');
    this._client = null;
    this._key = '';
  }

  _getClient() {
    const cfg = getAIConfig();
    if (!cfg.geminiApiKey) {
      throw Object.assign(new Error('Gemini API key is not configured on the server.'), { status: 503 });
    }
    if (!this._client || this._key !== cfg.geminiApiKey) {
      this._key = cfg.geminiApiKey;
      this._client = new GoogleGenAI({ apiKey: cfg.geminiApiKey, httpOptions: { timeout: cfg.timeoutMs } });
    }
    return this._client;
  }

  isConfigured() {
    return Boolean(getAIConfig().geminiApiKey);
  }

  async generate({ model, systemPrompt, messages, tools = [], maxOutputTokens = 2048, temperature = 0.2, signal }) {
    const ai = this._getClient();
    const cfg = getAIConfig();
    const config = {
      systemInstruction: systemPrompt || undefined,
      maxOutputTokens,
      temperature,
      abortSignal: signal || AbortSignal.timeout(cfg.timeoutMs),
    };
    const gTools = toGeminiTools(tools);
    if (gTools) config.tools = gTools;

    const resp = await ai.models.generateContent({
      model,
      contents: toGeminiContents(messages),
      config,
    });

    const toolCalls = (resp.functionCalls || []).map((fc) => ({
      name: fc.name,
      args: fc.args || {},
    }));

    return {
      text: resp.text || '',
      toolCalls,
      usage: {
        inputTokens: Number(resp.usageMetadata?.promptTokenCount || 0),
        outputTokens: Number(resp.usageMetadata?.candidatesTokenCount || 0),
      },
      model,
      provider: this.name,
    };
  }

  async *stream({ model, systemPrompt, messages, tools = [], maxOutputTokens = 2048, temperature = 0.2, signal }) {
    const ai = this._getClient();
    const cfg = getAIConfig();
    const config = {
      systemInstruction: systemPrompt || undefined,
      maxOutputTokens,
      temperature,
      abortSignal: signal || AbortSignal.timeout(cfg.timeoutMs),
    };
    const gTools = toGeminiTools(tools);
    if (gTools) config.tools = gTools;

    const responseStream = await ai.models.generateContentStream({
      model,
      contents: toGeminiContents(messages),
      config,
    });

    let inputTokens = 0;
    let outputTokens = 0;
    const toolCalls = [];

    for await (const chunk of responseStream) {
      if (signal?.aborted) break;
      if (chunk.usageMetadata) {
        inputTokens = Number(chunk.usageMetadata.promptTokenCount || inputTokens);
        outputTokens = Number(chunk.usageMetadata.candidatesTokenCount || outputTokens);
      }
      if (Array.isArray(chunk.functionCalls) && chunk.functionCalls.length) {
        for (const fc of chunk.functionCalls) {
          toolCalls.push({ name: fc.name, args: fc.args || {} });
        }
      }
      const txt = chunk.text;
      if (txt) yield { type: 'text', text: txt };
    }

    if (toolCalls.length) {
      yield { type: 'tool_calls', toolCalls };
    }
    yield { type: 'usage', usage: { inputTokens, outputTokens } };
  }

  async embed({ model, texts = [], signal }) {
    if (!texts.length) return { vectors: [], embeddingTokens: 0 };
    const ai = this._getClient();
    const cfg = getAIConfig();
    const vectors = [];
    let embeddingTokens = 0;

    // Batch safely (50 texts per request)
    for (let i = 0; i < texts.length; i += 50) {
      const batch = texts.slice(i, i + 50);
      if (signal?.aborted) throw new Error('Embedding cancelled');
      const resp = await ai.models.embedContent({
        model: model || cfg.models.embed,
        contents: batch,
      });
      const list = resp.embeddings || (resp.embedding ? [resp.embedding] : []);
      for (const item of list) {
        vectors.push(item.values || []);
      }
      embeddingTokens += batch.reduce((s, t) => s + Math.ceil(String(t || '').length / 4), 0);
    }
    return { vectors, embeddingTokens };
  }
}

export const geminiProvider = new GeminiProvider();
