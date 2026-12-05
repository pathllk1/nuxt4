import {
  parseOpenAIStream,
  parseRateLimitError,
  sortModelsByPreference,
  type AIProvider,
  type ChatParams,
  type ChatChunk,
  type ModelInfo,
} from './base';

const PREFERRED_OPENROUTER_MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-ultra:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'baidu/ernie-5.5-flash-preview:free',
];

export class OpenRouterProvider implements AIProvider {
  readonly name = 'openrouter';
  readonly displayName = 'OpenRouter';

  private readonly baseUrl = 'https://openrouter.ai/api/v1';

  async validateKey(apiKey: string): Promise<boolean> {
    if (!apiKey?.trim()) return false;
    try {
      const res = await fetch(`${this.baseUrl}/auth/key`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data?.data;
    } catch {
      return false;
    }
  }

  async listModels(apiKey: string): Promise<ModelInfo[]> {
    try {
      const headers: Record<string, string> = {};
      if (apiKey?.trim()) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      const res = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) return this.getDefaultModels();

      const data = await res.json();
      const models: ModelInfo[] = [];

      for (const m of data.data || []) {
        const id: string = m.id || '';
        if (!id) continue;

        models.push({
          id,
          name: m.name || id,
          provider: this.name,
          isFree: this.isFreeModel(m),
          contextWindow: m.context_length,
          description: m.description?.substring(0, 200),
        });
      }

      if (!models.some(m => m.id === 'openrouter/free')) {
        models.unshift({
          id: 'openrouter/free',
          name: 'OpenRouter Free Auto-Router',
          provider: this.name,
          isFree: true,
          contextWindow: 131072,
          description: 'Automatically selects an active free model matching your request.',
        });
      }

      return models.length > 0
        ? sortModelsByPreference(models, PREFERRED_OPENROUTER_MODELS)
        : this.getDefaultModels();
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
          'HTTP-Referer': 'https://erp-app.local',
          'X-Title': 'ERP AI Chat',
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
            message: `OpenRouter rate limit reached. Try again in ${retryAfter}s or switch to another provider.`,
          }),
        };
        return;
      }
      throw new Error(errorBody?.error?.message || `OpenRouter API error: ${response.status}`);
    }

    yield* parseOpenAIStream(response, this.displayName);
  }

  private isFreeModel(m: any): boolean {
    const id: string = m?.id || '';
    if (id === 'openrouter/free' || id.endsWith(':free')) return true;

    const prompt = Number(m?.pricing?.prompt);
    const completion = Number(m?.pricing?.completion);
    const request = Number(m?.pricing?.request ?? 0);
    const image = Number(m?.pricing?.image ?? 0);

    return (
      !Number.isNaN(prompt) &&
      !Number.isNaN(completion) &&
      prompt === 0 &&
      completion === 0 &&
      request === 0 &&
      image === 0
    );
  }

  private getDefaultModels(): ModelInfo[] {
    return [
      {
        id: 'openrouter/free',
        name: 'OpenRouter Free Auto-Router',
        provider: this.name,
        isFree: true,
        contextWindow: 131072,
        description: 'Automatically routes to an active free model',
      },
      { id: 'google/gemma-4-31b-it:free', name: 'Google Gemma 4 31B IT (Free)', provider: this.name, isFree: true, contextWindow: 262144 },
      { id: 'google/gemma-4-26b-a4b-it:free', name: 'Google Gemma 4 26B A4B IT (Free)', provider: this.name, isFree: true, contextWindow: 262144 },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'NVIDIA Nemotron 3 Ultra 550B (Free)', provider: this.name, isFree: true, contextWindow: 1048576 },
      { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'NVIDIA Nemotron 3.5 Super VL (Free)', provider: this.name, isFree: true, contextWindow: 262144 },
      { id: 'baidu/ernie-5.5-flash-preview:free', name: 'Baidu ERNIE 5.5 Flash Preview (Free)', provider: this.name, isFree: true, contextWindow: 1048576 },
    ];
  }
}
