export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  isFree: boolean;
  contextWindow?: number;
  description?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatParams {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
}

export interface ChatChunk {
  content: string;
  done: boolean;
  error?: string;
  tokensUsed?: number;
}

export interface AIProvider {
  readonly name: string;
  readonly displayName: string;

  validateKey(apiKey: string): Promise<boolean>;
  listModels(apiKey: string): Promise<ModelInfo[]>;
  chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown>;
}

const SAFE_MODEL_ID_REGEX = /^[a-zA-Z0-9._:/@-]{1,160}$/;

export function isValidModelId(model: string): boolean {
  return typeof model === 'string' && SAFE_MODEL_ID_REGEX.test(model.trim()) && !model.includes('..');
}

export function sortModelsByPreference(models: ModelInfo[], preferredIds: string[]): ModelInfo[] {
  const rank = new Map<string, number>();
  preferredIds.forEach((id, index) => rank.set(id.toLowerCase(), index));

  return [...models].sort((a, b) => {
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    const rankA = rank.get(a.id.toLowerCase());
    const rankB = rank.get(b.id.toLowerCase());
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function parseRateLimitError(status: number, headers?: Record<string, string>, body?: any): number | null {
  if (status !== 429) return null;

  const retryAfter = headers?.['retry-after'] || headers?.['Retry-After'];
  if (retryAfter) {
    const seconds = parseInt(retryAfter, 10);
    if (!isNaN(seconds)) return seconds;
  }

  if (body?.error?.message) {
    const match = body.error.message.match(/try again in (\d+(\.\d+)?)\s*s/i);
    if (match) return Math.ceil(parseFloat(match[1]));
  }

  return 60;
}

/**
 * Shared SSE stream parser for OpenAI-compatible chat completion endpoints
 * (Groq, OpenRouter, Cloudflare Workers AI).
 */
export async function* parseOpenAIStream(
  response: Response,
  providerName: string
): AsyncGenerator<ChatChunk, void, unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error(`No response body from ${providerName}`);

  const decoder = new TextDecoder();
  let buffer = '';
  let tokensUsed: number | undefined;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;

        const jsonStr = trimmed.slice(6);
        if (jsonStr === '[DONE]') {
          yield { content: '', done: true, tokensUsed };
          return;
        }

        try {
          const parsed = JSON.parse(jsonStr);

          if (parsed.error) {
            yield {
              content: '',
              done: true,
              error: JSON.stringify({
                type: 'PROVIDER_ERROR',
                provider: providerName,
                message: parsed.error.message || `Unknown error from ${providerName}`,
              }),
            };
            return;
          }

          if (typeof parsed.usage?.total_tokens === 'number') {
            tokensUsed = parsed.usage.total_tokens;
          }

          const content = parsed.choices?.[0]?.delta?.content || '';
          if (content) {
            yield { content, done: false };
          }
        } catch {
          // Skip malformed SSE JSON chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  yield { content: '', done: true, tokensUsed };
}
