import {
  parseOpenAIStream,
  parseRateLimitError,
  sortModelsByPreference,
  type AIProvider,
  type ChatParams,
  type ChatChunk,
  type ModelInfo,
} from './base';

const PREFERRED_GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.1-8b-instant',
];

const NON_CHAT_OR_RETIRED_GROQ_MODELS = [
  'whisper',
  'distil',
  'tool-use',
  'prompt-guard',
  'llama-guard',
  'safeguard',
  'orpheus',
  'playai',
  'tts',
  'groq/compound',
  'gemma2-9b-it',
  'mixtral-8x7b-32768',
  'llama-3.3-70b-versatile',
  'qwen/qwen3-32b',
  'qwen/qwen3.6-27b',
  'llama-4-scout-17b-16e-instruct',
  'llama-4-maverick-17b-128e-instruct',
  'kimi-k2-instruct-0905',
];

export class GroqProvider implements AIProvider {
  readonly name = 'groq';
  readonly displayName = 'Groq';

  private readonly baseUrl = 'https://api.groq.com/openai/v1';

  async validateKey(apiKey: string): Promise<boolean> {
    if (!apiKey?.trim()) return false;
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(apiKey: string): Promise<ModelInfo[]> {
    if (!apiKey?.trim()) return this.getDefaultModels();

    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) return this.getDefaultModels();

      const data = await res.json();
      const models: ModelInfo[] = [];

      for (const m of data.data || []) {
        const id = m.id || '';
        if (!id || !this.isChatModel(id)) continue;

        models.push({
          id,
          name: this.formatModelName(id),
          provider: this.name,
          isFree: true,
          contextWindow: m.context_window,
        });
      }

      if (models.length === 0) return this.getDefaultModels();
      return sortModelsByPreference(models, PREFERRED_GROQ_MODELS);
    } catch {
      return this.getDefaultModels();
    }
  }

  async *chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown> {
    const { apiKey, model, messages, signal } = params;

    const body = JSON.stringify({
      model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      temperature: params.temperature ?? 0.7,
      max_tokens: params.maxTokens || undefined,
      stream: true,
    });

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body,
        signal,
      });
    } catch (err: any) {
      if (err.name === 'AbortError') {
        yield { content: '', done: true };
        return;
      }
      throw err;
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      const retryAfter = parseRateLimitError(response.status, Object.fromEntries(response.headers.entries()), errorBody);
      if (retryAfter !== null) {
        yield {
          content: '',
          done: true,
          error: JSON.stringify({
            type: 'RATE_LIMITED',
            provider: this.name,
            retryAfter,
            message: `Groq rate limit reached. Try again in ${retryAfter}s or switch to another provider.`,
          }),
        };
        return;
      }
      throw new Error(errorBody?.error?.message || `Groq API error: ${response.status}`);
    }

    yield* parseOpenAIStream(response, this.displayName);
  }

  private isChatModel(id: string): boolean {
    const lower = id.toLowerCase();
    return !NON_CHAT_OR_RETIRED_GROQ_MODELS.some(p => lower.includes(p));
  }

  private formatModelName(id: string): string {
    return id
      .split('/')
      .pop()!
      .split('-')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
      .replace(/(\d)b/gi, '$1B');
  }

  private getDefaultModels(): ModelInfo[] {
    return [
      { id: 'openai/gpt-oss-120b', name: 'OpenAI GPT-OSS 120B', provider: this.name, isFree: true, contextWindow: 131072 },
      { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B', provider: this.name, isFree: true, contextWindow: 131072 },
      { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', provider: this.name, isFree: true, contextWindow: 131072 },
    ];
  }
}
