import {
  sortModelsByPreference,
  streamOpenAICompatibleChat,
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

    const res = await fetch(`${this.baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error(`Groq models request failed (${res.status})`);
    }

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

    if (models.length === 0) {
      throw new Error('No supported chat models returned by Groq');
    }
    return sortModelsByPreference(models, PREFERRED_GROQ_MODELS);
  }

  async *chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown> {
    yield* streamOpenAICompatibleChat({
      providerId: this.name,
      displayName: this.displayName,
      endpointUrl: `${this.baseUrl}/chat/completions`,
      apiKey: params.apiKey,
      params,
    });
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
