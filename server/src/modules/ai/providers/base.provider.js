/**
 * Provider-independent AI adapter contract.
 * All concrete providers (Gemini, OpenAI-compatible) implement this interface.
 */
export class BaseAIProvider {
  constructor(name) {
    this.name = name;
  }
  isConfigured() {
    return false;
  }
  async generate(/* { model, systemPrompt, messages, tools, maxOutputTokens, signal } */) {
    throw new Error(`${this.name}.generate not implemented`);
  }
  async *stream(/* { model, systemPrompt, messages, tools, maxOutputTokens, signal } */) {
    throw new Error(`${this.name}.stream not implemented`);
  }
  async embed(/* { model, texts, signal } */) {
    throw new Error(`${this.name}.embed not implemented`);
  }
}
