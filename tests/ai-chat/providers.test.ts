import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { getProvider, listProviders } from '../../server/utils/ai-chat/providers/index.ts';
import { isValidModelId, parseOpenAIStream, sortModelsByPreference } from '../../server/utils/ai-chat/providers/base.ts';
import { parseCloudflareCredentials } from '../../server/utils/ai-chat/providers/cloudflare.ts';
import { trimMessagesForProvider } from '../../server/utils/ai-chat/aiChatService.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('AI Providers Registry & Helpers', () => {
  it('registers all four free-tier cloud providers', () => {
    const ids = listProviders().map(p => p.id);
    assert.deepEqual(ids, ['gemini', 'groq', 'openrouter', 'cloudflare']);
    assert.equal(getProvider('cloudflare').displayName, 'Cloudflare Workers AI');
  });

  it('validates model IDs against path injection', () => {
    assert.equal(isValidModelId('gemini-4-hydrogen'), true);
    assert.equal(isValidModelId('google/gemma-4-31b-it:free'), true);
    assert.equal(isValidModelId('@cf/openai/gpt-oss-120b'), true);
    assert.equal(isValidModelId('../etc/passwd'), false);
    assert.equal(isValidModelId('gemini?key=abc'), false);
    assert.equal(isValidModelId(''), false);
  });

  it('parses and validates Cloudflare ACCOUNT_ID:API_TOKEN credentials', () => {
    const validAccountId = 'a'.repeat(32);
    assert.deepEqual(parseCloudflareCredentials(`${validAccountId}:cf-token-123`), {
      accountId: validAccountId,
      apiToken: 'cf-token-123',
    });
    assert.equal(parseCloudflareCredentials('short-id:token'), null);
    assert.equal(parseCloudflareCredentials(`${validAccountId}:`), null);
    assert.equal(parseCloudflareCredentials('no-colon-here'), null);
    assert.equal(parseCloudflareCredentials('../../../admin:token'), null);
  });

  it('sorts free preferred models ahead of other models', () => {
    const sorted = sortModelsByPreference(
      [
        { id: 'z-paid', name: 'Z Paid', provider: 'test', isFree: false },
        { id: 'alpha-free', name: 'Alpha Free', provider: 'test', isFree: true },
        { id: 'preferred-free', name: 'Preferred Free', provider: 'test', isFree: true },
      ],
      ['preferred-free']
    );
    assert.deepEqual(
      sorted.map(m => m.id),
      ['preferred-free', 'alpha-free', 'z-paid']
    );
  });
});

describe('GeminiProvider (Free Tier 2026)', () => {
  it('returns active 2026 free models without retired 1.5/2.0 models when key is empty', async () => {
    const gemini = getProvider('gemini');
    const models = await gemini.listModels('');
    const ids = models.map(m => m.id);
    assert.ok(ids.includes('gemini-4-hydrogen'));
    assert.ok(ids.includes('gemini-3.8-flash'));
    assert.ok(!ids.some(id => id.includes('1.5') || id.includes('2.0')));
    assert.ok(models.every(m => m.isFree));
  });

  it('uses x-goog-api-key header, filters retired/non-chat models, and classifies Hydrogen/Gemma as free', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-1.5-flash', displayName: 'Gemini 1.5 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash', displayName: 'Gemini 2.0 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-4-argon', displayName: 'Gemini 4 Argon', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemma-4-31b-it', displayName: 'Gemma 4 31B IT', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 262144 },
            { name: 'models/imagen-4.0', displayName: 'Imagen 4', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const gemini = getProvider('gemini');
    const models = await gemini.listModels('test-gemini-key');

    assert.ok(!capturedUrl.includes('key='), 'API key must not be sent in URL query string');
    assert.equal(capturedHeaders['x-goog-api-key'], 'test-gemini-key');

    const byId = new Map(models.map(m => [m.id, m]));
    assert.equal(byId.has('gemini-1.5-flash'), false);
    assert.equal(byId.has('gemini-2.0-flash'), false);
    assert.equal(byId.has('gemini-2.5-flash'), false);
    assert.equal(byId.has('imagen-4.0'), false);
    assert.equal(byId.get('gemini-4-hydrogen')?.isFree, true);
    assert.equal(byId.get('gemma-4-31b-it')?.isFree, true);
    assert.equal(byId.get('gemini-4-argon')?.isFree, false);
  });

  it('sends native systemInstruction in chat payload', async () => {
    let capturedBody: any = null;
    let capturedUrl = '';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body));
      return createSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"Hi"}]}}],"usageMetadata":{"totalTokenCount":42}}\n\n',
        'data: [DONE]\n\n',
      ]);
    }) as typeof fetch;

    const gemini = getProvider('gemini');
    const chunks = [];
    for await (const c of gemini.chat({
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      messages: [
        { role: 'system', content: 'Be concise.' },
        { role: 'user', content: 'Hello' },
      ],
    })) {
      chunks.push(c);
    }

    assert.ok(!capturedUrl.includes('key='));
    assert.deepEqual(capturedBody.systemInstruction, { parts: [{ text: 'Be concise.' }] });
    assert.deepEqual(capturedBody.contents, [{ role: 'user', parts: [{ text: 'Hello' }] }]);
    assert.equal(chunks[0]?.content, 'Hi');
    assert.equal(chunks[chunks.length - 1]?.tokensUsed, 42);
  });
});

describe('GroqProvider (Free Tier 2026)', () => {
  it('returns active 2026 defaults and filters out guard/TTS/retired models', async () => {
    const groq = getProvider('groq');
    const defaults = await groq.listModels('');
    assert.deepEqual(
      defaults.map(m => m.id),
      ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']
    );

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: 'whisper-large-v3', context_window: 448 },
            { id: 'meta-llama/llama-prompt-guard-2-86m', context_window: 512 },
            { id: 'canopylabs/orpheus-v1-english', context_window: 4000 },
            { id: 'groq/compound', context_window: 131072 },
            { id: 'llama-3.3-70b-versatile', context_window: 131072 },
            { id: 'openai/gpt-oss-20b', context_window: 131072 },
            { id: 'qwen/qwen3.8-27b', context_window: 131072 },
          ],
        }),
        { status: 200 }
      )) as typeof fetch;

    const live = await groq.listModels('gsk_test');
    assert.deepEqual(
      live.map(m => m.id),
      ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b']
    );
  });
});

describe('OpenRouterProvider (Free Tier 2026)', () => {
  it('includes openrouter/free router and lists public free models without an API key', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: 'openai/gpt-5', name: 'GPT-5', pricing: { prompt: '0.000005', completion: '0.000015' }, context_length: 200000 },
            { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B IT (Free)', pricing: { prompt: '0', completion: '0' }, context_length: 262144 },
            { id: 'some/request-fee-model', name: 'Request Fee', pricing: { prompt: '0', completion: '0', request: '0.01' }, context_length: 32768 },
          ],
        }),
        { status: 200 }
      )) as typeof fetch;

    const openrouter = getProvider('openrouter');
    const models = await openrouter.listModels('');
    assert.equal(models[0]?.id, 'openrouter/free');
    assert.equal(models[0]?.isFree, true);
    assert.equal(models[1]?.id, 'google/gemma-4-31b-it:free');
    assert.equal(models[1]?.isFree, true);
    assert.equal(models.find(m => m.id === 'some/request-fee-model')?.isFree, false);
  });
});

describe('CloudflareProvider', () => {
  it('rejects malformed credentials without making network calls', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const cf = getProvider('cloudflare');
    assert.equal(await cf.validateKey('invalid-format'), false);
    assert.equal(fetchCalled, false);
  });

  it('streams OpenAI-compatible completions when credentials are valid', async () => {
    const validAccountId = '0123456789abcdef0123456789abcdef';
    let capturedUrl = '';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return createSseResponse([
        'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"CF"},"finish_reason":"stop"}]}\n\n',
        'data: {"choices":[],"usage":{"total_tokens":19}}\n\n',
        'data: [DONE]\n\n',
      ]);
    }) as typeof fetch;

    const cf = getProvider('cloudflare');
    const chunks = [];
    for await (const c of cf.chat({
      apiKey: `${validAccountId}:cf-secret`,
      model: '@cf/openai/gpt-oss-20b',
      messages: [{ role: 'user', content: 'Hi' }],
    })) {
      chunks.push(c);
    }

    assert.equal(capturedUrl, `https://api.cloudflare.com/client/v4/accounts/${validAccountId}/ai/v1/chat/completions`);
    assert.equal(chunks.map(c => c.content).join(''), 'Hello CF');
    assert.equal(chunks[chunks.length - 1]?.tokensUsed, 19);
  });
});

describe('parseOpenAIStream & trimMessagesForProvider', () => {
  it('surfaces inline SSE provider error payloads', async () => {
    const res = createSseResponse([
      'data: {"error":{"message":"Upstream provider overloaded"}}\n\n',
    ]);
    const chunks = [];
    for await (const c of parseOpenAIStream(res, 'OpenRouter')) {
      chunks.push(c);
    }
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0]?.done, true);
    assert.ok(chunks[0]?.error?.includes('Upstream provider overloaded'));
  });

  it('trims oldest non-system turns for Groq free-tier 8K TPM budget while keeping system and latest messages', () => {
    const big = 'x'.repeat(6000);
    const messages = [
      { role: 'system' as const, content: 'System context' },
      { role: 'user' as const, content: `old-1 ${big}` },
      { role: 'assistant' as const, content: `old-2 ${big}` },
      { role: 'user' as const, content: `old-3 ${big}` },
      { role: 'assistant' as const, content: `recent-1 ${big}` },
      { role: 'user' as const, content: 'latest question' },
    ];

    const trimmed = trimMessagesForProvider(messages, 'groq');
    assert.equal(trimmed[0]?.role, 'system');
    assert.equal(trimmed[trimmed.length - 1]?.content, 'latest question');
    assert.ok(trimmed.length < messages.length);
  });
});
