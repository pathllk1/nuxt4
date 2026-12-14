import {
  isValidModelId,
  parseRateLimitError,
  sortModelsByPreference,
  type AIProvider,
  type ChatParams,
  type ChatChunk,
  type ModelInfo,
} from './base';

const PREFERRED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemma-3-27b-it',
];

const NON_CHAT_OR_RETIRED_PATTERNS = [
  'embedding',
  'imagen',
  'veo',
  'lyria',
  'tts',
  'image',
  'aqa',
  'robotics',
  'computer-use',
  'deep-research',
  'native-audio',
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-2.5',
];

const PAID_ONLY_PATTERNS = [
  'pro',
  'ultra',
  'argon',
  'carbon',
];

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  readonly displayName = 'Google Gemini';

  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  async validateKey(apiKey: string): Promise<boolean> {
    if (!apiKey?.trim()) return false;
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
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
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Gemini models request failed (${res.status})`);
    }

    const data = await res.json();
    const models: ModelInfo[] = [];

    for (const m of data.models || []) {
      if (!m.supportedGenerationMethods?.includes('generateContent')) continue;

      const id = m.name?.replace('models/', '') || '';
      if (!id || this.isNonChatOrRetired(id)) continue;

      models.push({
        id,
        name: m.displayName || id,
        provider: this.name,
        isFree: this.isFreeModel(id),
        contextWindow: m.inputTokenLimit,
        description: m.description?.substring(0, 200),
      });
    }

    if (models.length === 0) {
      throw new Error('No supported Gemini chat models returned');
    }
    return sortModelsByPreference(models, PREFERRED_GEMINI_MODELS);
  }

  async *chat(params: ChatParams): AsyncGenerator<ChatChunk, void, unknown> {
    const { apiKey, model, messages, signal } = params;

    if (!isValidModelId(model)) {
      throw new Error(`Invalid Gemini model ID: "${model}"`);
    }

    const { contents, systemInstruction } = this.convertMessages(messages);
    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

    const payload: Record<string, any> = {
      contents,
      generationConfig: {
        temperature: params.temperature ?? 0.7,
        maxOutputTokens: params.maxTokens ?? 8192,
      },
    };
    if (systemInstruction) {
      payload.systemInstruction = systemInstruction;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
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
            message: `Gemini rate limit reached. Try again in ${retryAfter}s or switch to another provider.`,
          }),
        };
        return;
      }
      throw new Error(errorBody?.error?.message || `Gemini API error: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body from Gemini');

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
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(jsonStr);
            if (typeof parsed?.usageMetadata?.totalTokenCount === 'number') {
              tokensUsed = parsed.usageMetadata.totalTokenCount;
            }
            const parts = parsed?.candidates?.[0]?.content?.parts || [];
            for (const part of parts) {
              if (part?.text && !part?.thought) {
                yield { content: part.text, done: false };
              }
            }

            const finishReason = parsed?.candidates?.[0]?.finishReason;
            if (finishReason === 'SAFETY') {
              yield { content: '\n\n⚠️ Response blocked by safety filters.', done: false };
            }
          } catch {
            // Skip malformed JSON chunks
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield { content: '', done: true, tokensUsed };
  }

  private convertMessages(messages: { role: string; content: string }[]) {
    const systemParts: string[] = [];
    const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        if (msg.content?.trim()) systemParts.push(msg.content);
      } else {
        const geminiRole = msg.role === 'assistant' ? 'model' : 'user';
        const prev = contents[contents.length - 1];
        if (prev && prev.role === geminiRole && prev.parts[0]) {
          prev.parts[0].text = `${prev.parts[0].text}\n\n${msg.content}`;
        } else {
          contents.push({
            role: geminiRole,
            parts: [{ text: msg.content }],
          });
        }
      }
    }

    while (contents.length > 1 && contents[0]!.role === 'model') {
      contents.shift();
    }

    if (contents.length === 0) {
      contents.push({ role: 'user', parts: [{ text: 'Hello' }] });
    }

    const systemInstruction =
      systemParts.length > 0
        ? { parts: [{ text: systemParts.join('\n\n') }] }
        : undefined;

    return { contents, systemInstruction };
  }

  private isNonChatOrRetired(id: string): boolean {
    const lower = id.toLowerCase();
    return NON_CHAT_OR_RETIRED_PATTERNS.some(p => lower.includes(p));
  }

  private isFreeModel(id: string): boolean {
    const lower = id.toLowerCase();
    if (this.isNonChatOrRetired(lower)) return false;
    if (PAID_ONLY_PATTERNS.some(p => lower.includes(p))) return false;
    const freePatterns = ['hydrogen', 'flash', 'flash-lite', 'gemma-'];
    return freePatterns.some(p => lower.includes(p));
  }

  private getDefaultModels(): ModelInfo[] {
    return [
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', provider: this.name, isFree: true, contextWindow: 1048576 },
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', provider: this.name, isFree: true, contextWindow: 1048576 },
      { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash', provider: this.name, isFree: true, contextWindow: 1048576 },
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', provider: this.name, isFree: true, contextWindow: 1048576 },
      { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', provider: this.name, isFree: true, contextWindow: 1048576 },
    ];
  }
}
