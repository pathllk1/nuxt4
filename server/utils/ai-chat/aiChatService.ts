import mongoose from 'mongoose';
import AiConversation from '../../models/AiConversation';
import AiMessage from '../../models/AiMessage';
import { getProvider, listProviders } from './providers';
import { isValidModelId, type ChatMessage, type ChatParams, type ChatChunk, type ModelInfo } from './providers/base';
import { executeWebSearch, validateTavilyKey } from './webSearch';
import type { SearchMode } from './webSearch';
import {
  getCachedChatMessages,
  setCachedChatMessages,
  appendCachedChatMessage,
  removeCachedChatMessage,
  invalidateConversationCache,
  invalidateManyConversationsCache,
} from './chatCache';
import { getUserMemories, buildMemorySystemPrompt } from './memoryService';

const PROVIDER_CHAR_BUDGETS: Record<string, number> = {
  groq: 18000, // Free tier 8K TPM cap (~24K-28K chars combined input+output)
  cloudflare: 32000,
  openrouter: 64000,
  gemini: 120000,
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatConversationDoc(c: any) {
  return {
    id: c._id.toString(),
    user_id: c.user_id,
    title: c.title,
    provider: c.provider,
    model: c.model,
    is_pinned: Boolean(c.is_pinned),
    message_count: Number(c.message_count || 0),
    created_at: c.created_at ? new Date(c.created_at).toISOString() : new Date().toISOString(),
    updated_at: c.updated_at ? new Date(c.updated_at).toISOString() : new Date().toISOString(),
  };
}

function formatMessageDoc(m: any) {
  return {
    id: m._id.toString(),
    conversation_id: m.conversation_id,
    role: m.role,
    content: m.content,
    provider: m.provider,
    model: m.model,
    tokens_used: m.tokens_used,
    created_at: m.created_at ? new Date(m.created_at).toISOString() : undefined,
  };
}

/**
 * Ensures non-system history never begins with an orphan assistant turn and
 * collapses consecutive same-role messages (e.g. legacy failed turns).
 */
export function normalizeTurnSequence(messages: ChatMessage[]): ChatMessage[] {
  const systemMessages = messages.filter(m => m.role === 'system');
  const rawNonSystem = messages.filter(m => m.role !== 'system');

  const merged: ChatMessage[] = [];
  for (const msg of rawNonSystem) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      merged[merged.length - 1] = {
        role: prev.role,
        content: `${prev.content}\n\n${msg.content}`,
      };
    } else {
      merged.push({ role: msg.role, content: msg.content });
    }
  }

  while (merged.length > 0 && merged[0]!.role === 'assistant') {
    merged.shift();
  }

  return [...systemMessages, ...merged];
}

/**
 * Keeps system messages and the most recent turns within a safe character budget
 * so free-tier TPM caps (e.g., Groq 8K TPM) don't reject long histories, while
 * guaranteeing the returned sequence starts on a `user` turn after system prompts.
 */
export function trimMessagesForProvider(
  messages: ChatMessage[],
  providerName: string,
  modelContextWindow?: number
): ChatMessage[] {
  const providerCap = PROVIDER_CHAR_BUDGETS[providerName.toLowerCase()] ?? 48000;
  const modelCap =
    typeof modelContextWindow === 'number' && modelContextWindow > 0
      ? Math.max(4000, Math.floor(modelContextWindow * 3))
      : providerCap;
  const maxChars = Math.min(providerCap, modelCap);

  const normalized = normalizeTurnSequence(messages);
  const totalChars = normalized.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  if (totalChars <= maxChars || normalized.length <= 2) {
    return normalized;
  }

  const systemMessages = normalized.filter(m => m.role === 'system');
  const nonSystem = normalized.filter(m => m.role !== 'system');
  const systemChars = systemMessages.reduce((sum, m) => sum + (m.content?.length || 0), 0);

  let remainingBudget = Math.max(2000, maxChars - systemChars);
  const keptNonSystem: ChatMessage[] = [];

  for (let i = nonSystem.length - 1; i >= 0; i--) {
    const msg = nonSystem[i]!;
    const len = msg.content?.length || 0;
    if (keptNonSystem.length === 0 || len <= remainingBudget) {
      keptNonSystem.unshift(msg);
      remainingBudget -= len;
    } else {
      break;
    }
  }

  while (keptNonSystem.length > 1 && keptNonSystem[0]!.role === 'assistant') {
    keptNonSystem.shift();
  }

  return [...systemMessages, ...keptNonSystem];
}

export interface ChatRequest {
  conversationId?: string;
  message: string;
  provider: string;
  model: string;
  apiKey: string;
  title?: string;
  tavilyApiKey?: string;
  searchMode?: SearchMode;
  memoryEnabled?: boolean;
  contextWindow?: number;
}

export function getAvailableProviders() {
  return listProviders();
}

export async function validateApiKey(provider: string, apiKey: string): Promise<boolean> {
  const p = getProvider(provider);
  return p.validateKey(apiKey);
}

export async function getModels(provider: string, apiKey: string): Promise<ModelInfo[]> {
  const p = getProvider(provider);
  return p.listModels(apiKey);
}

export async function validateTavilyApiKey(apiKey: string): Promise<boolean> {
  return validateTavilyKey(apiKey);
}

export async function createConversation(userId: string, title: string, provider: string, model: string): Promise<any> {
  const conv: any = await AiConversation.create({
    user_id: userId,
    title: (title || 'New Chat').trim() || 'New Chat',
    provider,
    model,
    is_pinned: false,
    message_count: 0,
  });
  return formatConversationDoc(conv);
}

export async function getConversations(userId: string, search?: string): Promise<any[]> {
  const query: any = { user_id: userId };
  if (search && search.trim()) {
    query.title = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }
  const convs: any[] = await AiConversation.find(query)
    .sort({ is_pinned: -1, updated_at: -1 })
    .lean();
  return convs.map(formatConversationDoc);
}

export async function getConversation(id: string, userId: string): Promise<{ conversation: any; messages: any[] } | null> {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;

  const conv: any = await AiConversation.findOne({ _id: id, user_id: userId }).lean();
  if (!conv) return null;

  let messagesList: any[] = [];
  const cachedMsgs = await getCachedChatMessages(id);
  if (cachedMsgs && cachedMsgs.length > 0) {
    messagesList = cachedMsgs;
  } else {
    const msgs: any[] = await AiMessage.find({ conversation_id: id }).sort({ created_at: 1 }).lean();
    messagesList = msgs.map(formatMessageDoc);
    if (messagesList.length > 0) {
      await setCachedChatMessages(id, messagesList);
    }
  }

  return {
    conversation: formatConversationDoc(conv),
    messages: messagesList,
  };
}

export async function updateConversation(
  id: string,
  userId: string,
  updates: { title?: string; is_pinned?: boolean }
): Promise<any | null> {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;

  const updateFields: Record<string, any> = {};
  if (typeof updates.title === 'string' && updates.title.trim()) {
    updateFields.title = updates.title.trim().slice(0, 200);
  }
  if (typeof updates.is_pinned === 'boolean') {
    updateFields.is_pinned = updates.is_pinned;
  }

  if (Object.keys(updateFields).length === 0) {
    const existing: any = await AiConversation.findOne({ _id: id, user_id: userId }).lean();
    return existing ? formatConversationDoc(existing) : null;
  }

  const conv: any = await AiConversation.findOneAndUpdate(
    { _id: id, user_id: userId },
    { $set: updateFields },
    { returnDocument: 'after' }
  ).lean();

  if (!conv) return null;
  return formatConversationDoc(conv);
}

export async function deleteConversation(id: string, userId: string): Promise<boolean> {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return false;

  const res = await AiConversation.deleteOne({ _id: id, user_id: userId });
  if ((res.deletedCount || 0) === 0) {
    return false;
  }

  await AiMessage.deleteMany({ conversation_id: id });
  await invalidateConversationCache(id);
  return true;
}

export async function clearConversations(userId: string): Promise<number> {
  const convs: any[] = await AiConversation.find({ user_id: userId }).select('_id').lean();
  const ids = convs.map(c => c._id.toString());
  const res = await AiConversation.deleteMany({ user_id: userId });
  if (ids.length > 0) {
    await AiMessage.deleteMany({ conversation_id: { $in: ids } });
    await invalidateManyConversationsCache(ids);
  }
  return res.deletedCount || 0;
}

export async function addMessage(
  conversationId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  provider?: string,
  model?: string,
  tokensUsed?: number
): Promise<any> {
  const createData: any = {
    conversation_id: conversationId,
    role,
    content,
  };
  if (provider) createData.provider = provider;
  if (model) createData.model = model;
  if (typeof tokensUsed === 'number') createData.tokens_used = tokensUsed;

  const msg: any = await AiMessage.create(createData);

  await AiConversation.updateOne(
    { _id: conversationId },
    { $inc: { message_count: 1 }, $set: { updated_at: new Date() } }
  );

  const formattedMsg = formatMessageDoc(msg);
  await appendCachedChatMessage(conversationId, formattedMsg);
  return formattedMsg;
}

async function rollbackMessage(conversationId: string, messageId: string): Promise<void> {
  await AiMessage.deleteOne({ _id: messageId, conversation_id: conversationId });
  await AiConversation.updateOne(
    { _id: conversationId, message_count: { $gt: 0 } },
    { $inc: { message_count: -1 }, $set: { updated_at: new Date() } }
  );
  await removeCachedChatMessage(conversationId, messageId);
}

/**
 * Truncates the most recent user+assistant turn from a conversation (for Regenerate)
 * so database, Redis cache, and UI stay aligned without duplicate user messages.
 */
export async function truncateLastTurn(
  conversationId: string,
  userId: string
): Promise<{ removedCount: number; messageCount: number } | null> {
  if (!conversationId || !mongoose.Types.ObjectId.isValid(conversationId)) return null;

  const conv: any = await AiConversation.findOne({ _id: conversationId, user_id: userId }).lean();
  if (!conv) return null;

  const allMsgs: any[] = await AiMessage.find({ conversation_id: conversationId })
    .sort({ created_at: 1 })
    .lean();

  let lastUserIdx = -1;
  for (let i = allMsgs.length - 1; i >= 0; i--) {
    if (allMsgs[i]?.role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  if (lastUserIdx === -1) {
    return { removedCount: 0, messageCount: allMsgs.length };
  }

  const idsToDelete = allMsgs.slice(lastUserIdx).map(m => m._id);
  const res = await AiMessage.deleteMany({ _id: { $in: idsToDelete }, conversation_id: conversationId });
  const remainingCount = Math.max(0, allMsgs.length - (res.deletedCount || 0));

  await AiConversation.updateOne(
    { _id: conversationId, user_id: userId },
    { $set: { message_count: remainingCount, updated_at: new Date() } }
  );
  await invalidateConversationCache(conversationId);

  return { removedCount: res.deletedCount || 0, messageCount: remainingCount };
}

const activeStreams = new Map<string, { userId: string; controller: AbortController }>();

export function stopGeneration(conversationId: string, userId: string): boolean {
  const active = activeStreams.get(conversationId);
  if (active && active.userId === userId) {
    active.controller.abort();
    activeStreams.delete(conversationId);
    return true;
  }
  return false;
}

export async function* streamChat(
  userId: string,
  request: ChatRequest
): AsyncGenerator<ChatChunk & { conversationId?: string }, void, unknown> {
  const provider = getProvider(request.provider);
  if (!isValidModelId(request.model)) {
    throw new Error(`Invalid model identifier: "${request.model}"`);
  }

  let conversationId = request.conversationId;
  if (conversationId) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new Error('Conversation not found');
    }
    const existingConv = await AiConversation.findOne({ _id: conversationId, user_id: userId }).lean();
    if (!existingConv) {
      throw new Error('Conversation not found');
    }
  } else {
    const shortTitle =
      request.title?.trim() ||
      (request.message.length > 80 ? request.message.substring(0, 77) + '...' : request.message);
    const conv = await createConversation(userId, shortTitle, request.provider, request.model);
    conversationId = conv.id;
    yield { content: '', done: false, conversationId };
  }

  const validConvId: string = conversationId!;
  const savedUserMsg = await addMessage(validConvId, 'user', request.message);

  let messages: ChatMessage[] = [];
  const cachedHistory = await getCachedChatMessages(validConvId);
  if (cachedHistory && cachedHistory.length > 0) {
    messages = cachedHistory.map(m => ({ role: m.role, content: m.content }));
  } else {
    const history: any[] = await AiMessage.find({ conversation_id: validConvId })
      .sort({ created_at: 1 })
      .lean();
    const formattedHistory = history.map(formatMessageDoc);
    await setCachedChatMessages(validConvId, formattedHistory);
    messages = formattedHistory.map(m => ({ role: m.role, content: m.content }));
  }

  // Inject persistent cross-conversation user memory if enabled
  if (request.memoryEnabled !== false) {
    const memories = await getUserMemories(userId, 50);
    const memoryPrompt = buildMemorySystemPrompt(memories);
    if (memoryPrompt) {
      messages.unshift({ role: 'system', content: memoryPrompt });
    }
  }

  const searchMode = request.searchMode || 'auto';
  const searchOutcome = await executeWebSearch(request.message, searchMode, request.tavilyApiKey);

  if (searchOutcome.error) {
    await rollbackMessage(validConvId, savedUserMsg.id);
    yield {
      content: '',
      done: true,
      error: JSON.stringify({
        type: 'SEARCH_ERROR',
        message: searchOutcome.error,
      }),
      conversationId: validConvId,
    };
    return;
  }

  if (searchOutcome.searched && searchOutcome.context) {
    messages.unshift({
      role: 'system',
      content: searchOutcome.context,
    });
  }

  if (searchOutcome.searched) {
    yield {
      content: '',
      done: false,
      conversationId: validConvId,
      webSearchUsed: true,
      searchSources: searchOutcome.sources,
    } as any;
  }

  const chatParams: ChatParams = {
    apiKey: request.apiKey,
    model: request.model,
    messages: trimMessagesForProvider(messages, request.provider, request.contextWindow),
  };

  let fullResponse = '';
  let tokensUsed: number | undefined;
  let streamHadError = false;

  const abortController = new AbortController();
  chatParams.signal = abortController.signal;
  activeStreams.set(validConvId, { userId, controller: abortController });

  try {
    for await (const chunk of provider.chat(chatParams)) {
      if (chunk.error) {
        streamHadError = true;
      }
      if (chunk.content) {
        fullResponse += chunk.content;
      }
      if (typeof chunk.tokensUsed === 'number') {
        tokensUsed = chunk.tokensUsed;
      }
      yield { ...chunk, conversationId: validConvId };
    }

    if (fullResponse.trim()) {
      await addMessage(validConvId, 'assistant', fullResponse, request.provider, request.model, tokensUsed);
    } else if (streamHadError || abortController.signal.aborted) {
      await rollbackMessage(validConvId, savedUserMsg.id);
    }
  } catch (err) {
    if (fullResponse.trim()) {
      await addMessage(validConvId, 'assistant', fullResponse, request.provider, request.model, tokensUsed);
    } else {
      await rollbackMessage(validConvId, savedUserMsg.id);
    }
    throw err;
  } finally {
    activeStreams.delete(validConvId);
  }
}

export async function exportConversationPdf(id: string, userId: string): Promise<Buffer | null> {
  const data = await getConversation(id, userId);
  if (!data) return null;

  const { createPdfBufferFromDocDef } = await import('../accounting/pdf-export.utils');

  const content: any[] = [
    { text: data.conversation.title, style: 'header' },
    {
      text: `Provider: ${data.conversation.provider} | Model: ${data.conversation.model}`,
      style: 'subheader',
    },
    {
      text: `Exported: ${new Date().toLocaleString()} | Messages: ${data.messages.length}`,
      style: 'subheader',
      margin: [0, 0, 0, 20],
    },
  ];

  for (const msg of data.messages) {
    const roleLabel = msg.role === 'user' ? 'You' : msg.role === 'system' ? 'System' : 'Assistant';
    const timestamp = msg.created_at ? new Date(msg.created_at).toLocaleString() : '';

    content.push({
      text: timestamp ? `${roleLabel}  •  ${timestamp}` : roleLabel,
      style: msg.role === 'user' ? 'userLabel' : 'assistantLabel',
      margin: [0, 10, 0, 4],
    });

    content.push({
      text: msg.content,
      style: 'messageContent',
      margin: [0, 0, 0, 10],
    });

    content.push({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#E5E7EB' }],
    });
  }

  const docDefinition = {
    defaultStyle: { font: 'DejaVuSans' },
    content,
    styles: {
      header: { fontSize: 18, bold: true, margin: [0, 0, 0, 8] },
      subheader: { fontSize: 10, color: '#6B7280', margin: [0, 0, 0, 4] },
      userLabel: { fontSize: 10, bold: true, color: '#7C3AED' },
      assistantLabel: { fontSize: 10, bold: true, color: '#059669' },
      messageContent: { fontSize: 11, lineHeight: 1.5 },
    },
    pageMargins: [40, 40, 40, 40],
  };

  return createPdfBufferFromDocDef(docDefinition);
}
