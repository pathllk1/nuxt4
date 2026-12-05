import {
  parseOpenAIStream,
  parseRateLimitError,
  sortModelsByPreference,
  type AIProvider,
  type ChatParams,
  type ChatChunk,
  type ModelInfo,
} from './base';

const PREFERRED_CLOUDFLARE_MODELS = [
  '@cf/openai/gpt-oss-120b',
  '@cf/openai/gpt-oss-20b',
  '@cf/google/gemma-3-12b-it',
  '@cf/qwen/qwen2.5-coder-32b-instruct',
  '@cf/meta/llama-3.1-8b-instruct',
];

const ACCOUNT_ID_REGEX = /^[a-f0-9]{32}$/i;

export function parseCloudflareCredentials(apiKey: string): { accountId: string; apiToken: string } | null {
  if (!apiKey || typeof apiKey !== 'string') return null;
  const trimmed = apiKey.trim();
  const sepIndex = trimmed.indexOf(':');
  if (sepIndex <= 0) return null;

  const accountId = trimmed.slice(0, sepIndex).trim();
  const apiToken = trimmed.slice(sepIndex + 1).trim();

  if (!ACCOUNT_ID_REGEX.test(accountId) || !apiToken) {
    return null;
  }

  return { accountId, apiToken };
}

export class CloudflareProvider implements AIProvider {
  readonly name = 'cloudflare';
  readonly displayName = 'Cloudflare Workers AI';

  private readonly baseUrl = 'https://api.cloudflare.com/client/v4/accounts';

  async validateKey(apiKey: string): Promise<boolean> {
    const creds = parseCloudflareCredentials(apiKey);
    if (!creds) return false;

    try {
      const res = await fetch(
        `${this.baseUrl}/${creds.accountId}/ai/models/search?task=Text%20Generation&per_page=1`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${creds.apiToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!res.ok) return false;
      const data = await res.json();
      return data?.success === true;
    } catch {
      return false;
    }
  }

  async listModels(apiKey: string): Promise<ModelInfo[]> {
    const creds = parseCloudflareCredentials(apiKey);
    if (!creds) return this.getDefaultModels();

    try {
      const res = await fetch(
        `${this.baseUrl}/${creds.accountId}/ai/models/search?task=Text%20Generation&per_page=50`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${creds.apiToken}` },
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!res.ok) return this.getDefaultModels();

      const data = await res.json();
      const models: ModelInfo[] = [];

      for (const m of data.result || []) {
        const id: string = m.name || '';
        if (!id || !id.startsWith('@cf/')) continue;

        models.push({
          id,
          name: this.formatModelName(id),
          provider: this.name,
          isFree: true,
          description: m.description?.substring(0, 200),
        });
      }

      if (models.length === 0) return this.getDefaultModels();
      return sortModelsByPreference(models, PREFERRED_CLOUDFLARE_MODELS);
    } catch {
      return this.getDefaultModels();
    }
  }

  async *chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown> {
    const creds = parseCloudflareCredentials(params.apiKey);
    if (!creds) {
      throw new Error('Cloudflare credentials must be formatted as ACCOUNT_ID:API_TOKEN');
    }

    const body = JSON.stringify({
      model: params.model,
      messages: params.messages.map(m => ({ role: m.role, content: m.content })),
      temperature: params.temperature ?? 0.7,
      max_tokens: params.maxTokens || undefined,
      stream: true,
    });

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/${creds.accountId}/ai/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.apiToken}`,
        },
        body,
        signal: params.signal,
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
            message: `Cloudflare Workers AI daily Neuron limit or rate limit reached. Try again in ${retryAfter}s or switch to another provider.`,
          }),
        };
        return;
      }
      const cfMessage = errorBody?.errors?.[0]?.message || errorBody?.error?.message;
      throw new Error(cfMessage || `Cloudflare Workers AI error: ${response.status}`);
    }

    yield* parseOpenAIStream(response, this.displayName);
  }

  private formatModelName(id: string): string {
    const shortName = id.split('/').pop() || id;
    return shortName
      .split('-')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
      .replace(/(\d)b/gi, '$1B');
  }

  private getDefaultModels(): ModelInfo[] {
    return [
      { id: '@cf/openai/gpt-oss-120b', name: 'GPT-OSS 120B (Free)', provider: this.name, isFree: true, contextWindow: 131072 },
      { id: '@cf/openai/gpt-oss-20b', name: 'GPT-OSS 20B (Free)', provider: this.name, isFree: true, contextWindow: 131072 },
      { id: '@cf/google/gemma-3-12b-it', name: 'Gemma 3 12B IT (Free)', provider: this.name, isFree: true, contextWindow: 131072 },
      { id: '@cf/qwen/qwen2.5-coder-32b-instruct', name: 'Qwen 2.5 Coder 32B (Free)', provider: this.name, isFree: true, contextWindow: 32768 },
      { id: '@cf/meta/llama-3.1-8b-instruct', name: 'Llama 3.1 8B Instruct (Free)', provider: this.name, isFree: true, contextWindow: 131072 },
    ];
  }
}
