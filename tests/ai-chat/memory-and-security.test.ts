import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeTurnSequence,
  trimMessagesForProvider,
  getConversation,
  deleteConversation,
  truncateLastTurn,
  stopGeneration,
  streamChat,
} from '../../server/utils/ai-chat/aiChatService.ts';
import { buildMemorySystemPrompt, type FormattedAiMemory } from '../../server/utils/ai-chat/memoryService.ts';
import { getProvider } from '../../server/utils/ai-chat/providers/index.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('AI Conversation Turn Normalization & Memory Prompting', () => {
  it('collapses consecutive user turns and drops leading orphan assistant turns', () => {
    const normalized = normalizeTurnSequence([
      { role: 'system', content: 'System rule' },
      { role: 'assistant', content: 'Orphan assistant reply' },
      { role: 'user', content: 'First question' },
      { role: 'user', content: 'Follow-up after failed turn' },
      { role: 'assistant', content: 'Proper answer' },
    ]);

    assert.deepEqual(normalized, [
      { role: 'system', content: 'System rule' },
      { role: 'user', content: 'First question\n\nFollow-up after failed turn' },
      { role: 'assistant', content: 'Proper answer' },
    ]);
  });

  it('never starts trimmed non-system history on an assistant message', () => {
    const big = 'y'.repeat(9000);
    const trimmed = trimMessagesForProvider(
      [
        { role: 'system', content: 'Memory context' },
        { role: 'user', content: `old user ${big}` },
        { role: 'assistant', content: 'old assistant ok' },
        { role: 'user', content: 'current question' },
      ],
      'groq',
      8192
    );

    const firstNonSystem = trimmed.find(m => m.role !== 'system');
    assert.equal(firstNonSystem?.role, 'user');
    assert.equal(trimmed[trimmed.length - 1]?.content, 'current question');
  });

  it('formats persistent user memories within character bounds', () => {
    const memories: FormattedAiMemory[] = [
      {
        id: '1',
        user_id: 'u1',
        content: 'Prefer concise GST accounting answers in INR',
        category: 'preference',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: '2',
        user_id: 'u1',
        content: 'x'.repeat(950),
        category: 'fact',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    const prompt = buildMemorySystemPrompt(memories);
    assert.ok(prompt);
    assert.ok(prompt.includes('--- Persistent User Memory ---'));
    assert.ok(prompt.includes('[preference] Prefer concise GST accounting answers in INR'));
    assert.equal(buildMemorySystemPrompt([]), null);
  });
});

describe('AI Provider Model Validation & No Silent Key Fallbacks', () => {
  it('rejects invalid model IDs in OpenAI-compatible providers before network fetch', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    for (const providerName of ['groq', 'openrouter', 'cloudflare']) {
      const provider = getProvider(providerName);
      const apiKey = providerName === 'cloudflare' ? `${'a'.repeat(32)}:token` : 'test-key';
      await assert.rejects(async () => {
        for await (const _chunk of provider.chat({
          apiKey,
          model: '../bad-model?x=1',
          messages: [{ role: 'user', content: 'Hi' }],
        })) {
          // drain
        }
      });
    }

    assert.equal(fetchCalled, false);
  });

  it('throws on upstream 401 when listing models with an explicit API key instead of returning defaults', async () => {
    globalThis.fetch = (async () => new Response('{"error":"Unauthorized"}', { status: 401 })) as typeof fetch;

    for (const providerName of ['gemini', 'groq', 'openrouter', 'cloudflare']) {
      const provider = getProvider(providerName);
      const apiKey = providerName === 'cloudflare' ? `${'b'.repeat(32)}:bad-token` : 'invalid-key';
      await assert.rejects(() => provider.listModels(apiKey));
    }
  });
});

describe('AI Chat Ownership & ID Guards', () => {
  it('rejects invalid conversation ObjectIds safely without touching DB', async () => {
    assert.equal(await getConversation('not-an-object-id', 'user-1'), null);
    assert.equal(await deleteConversation('not-an-object-id', 'user-1'), false);
    assert.equal(await truncateLastTurn('not-an-object-id', 'user-1'), null);
    assert.equal(stopGeneration('not-an-object-id', 'user-1'), false);

    await assert.rejects(async () => {
      for await (const _chunk of streamChat('user-1', {
        conversationId: 'not-an-object-id',
        message: 'hello',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        apiKey: 'key',
      })) {
        // drain
      }
    }, /Conversation not found/);
  });
});
