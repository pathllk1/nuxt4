import { defineEventHandler, readBody, createError, setResponseHeader, sendStream } from 'h3';
import { Readable } from 'stream';
import { streamChat } from '../../utils/ai-chat/aiChatService';
import { getProvider } from '../../utils/ai-chat/providers';
import { isValidModelId } from '../../utils/ai-chat/providers/base';
import type { SearchMode } from '../../utils/ai-chat/webSearch';
import { requireAuthSession } from '../../utils/auth';

const ALLOWED_SEARCH_MODES = new Set<SearchMode>(['auto', 'force', 'never']);

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const body = (await readBody(event)) || {};
  const { conversationId, message, provider, model, apiKey, tavilyApiKey, searchMode, memoryEnabled, contextWindow } = body;

  if (!message || typeof message !== 'string' || !message.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Message is required' });
  }
  if (!provider || typeof provider !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Provider is required' });
  }
  if (!model || typeof model !== 'string' || !isValidModelId(model)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid model identifier is required' });
  }
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'API key is required' });
  }

  try {
    getProvider(provider);
  } catch (err: any) {
    throw createError({ statusCode: 400, statusMessage: err?.message || 'Unsupported AI provider' });
  }

  const normalizedSearchMode: SearchMode = ALLOWED_SEARCH_MODES.has(searchMode) ? searchMode : 'auto';

  setResponseHeader(event, 'Content-Type', 'text/event-stream');
  setResponseHeader(event, 'Cache-Control', 'no-cache');
  setResponseHeader(event, 'Connection', 'keep-alive');
  setResponseHeader(event, 'X-Accel-Buffering', 'no');

  const stream = streamChat(userId, {
    conversationId: typeof conversationId === 'string' ? conversationId : undefined,
    message: message.trim(),
    provider: provider.trim(),
    model: model.trim(),
    apiKey: apiKey.trim(),
    tavilyApiKey: typeof tavilyApiKey === 'string' ? tavilyApiKey.trim() : undefined,
    searchMode: normalizedSearchMode,
    memoryEnabled: memoryEnabled !== false,
    contextWindow: typeof contextWindow === 'number' && contextWindow > 0 ? contextWindow : undefined,
  });

  async function* sseGenerator() {
    try {
      for await (const chunk of stream) {
        const eventData = JSON.stringify({
          content: chunk.content,
          done: chunk.done,
          error: chunk.error,
          conversationId: chunk.conversationId,
          tokensUsed: chunk.tokensUsed,
          webSearchUsed: (chunk as any).webSearchUsed || undefined,
          searchSources: (chunk as any).searchSources || undefined,
        });
        yield `data: ${eventData}\n\n`;
      }
      yield 'data: [DONE]\n\n';
    } catch (err: any) {
      console.error('[AI Chat] Stream error:', err?.message || err);
      const errorData = JSON.stringify({
        content: '',
        done: true,
        error: JSON.stringify({
          type: 'STREAM_ERROR',
          message: err?.message || 'Stream failed',
        }),
      });
      yield `data: ${errorData}\n\n`;
      yield 'data: [DONE]\n\n';
    }
  }

  return sendStream(event, Readable.from(sseGenerator()));
});
