import {
  sortModelsByPreference,
  streamOpenAICompatibleChat,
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
    const hasKey = Boolean(apiKey?.trim());
    const headers: Record<string, string> = {};
    if (hasKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        if (!hasKey) return this.getDefaultModels();
        throw new Error(`OpenRouter models request failed (${res.status})`);
      }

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

      return sortModelsByPreference(models, PREFERRED_OPENROUTER_MODELS);
    } catch (err) {
      if (!hasKey) return this.getDefaultModels();
      throw err;
    }
  }

  async *chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown> {
    yield* streamOpenAICompatibleChat({
      providerId: this.name,
      displayName: this.displayName,
      endpointUrl: `${this.baseUrl}/chat/completions`,
      apiKey: params.apiKey,
      extraHeaders: {
        'HTTP-Referer': 'https://erp-app.local',
        'X-Title': 'ERP AI Chat',
      },
      params,
    });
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
