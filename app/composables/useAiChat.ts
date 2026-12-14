import { ref, computed } from 'vue';
import { api, useApi } from '../utils/api';
import { indexedDb } from '../utils/indexedDb';
import { useAiKeys, ensureAiUserScope } from './useAiKeys';
import { useAuth } from './useAuth';

export interface Conversation {
  id: string;
  user_id?: string;
  title: string;
  provider: string;
  model: string;
  is_pinned: boolean;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider?: string;
  model?: string;
  tokens_used?: number;
  created_at: string;
  webSearchUsed?: boolean;
  searchSources?: Array<{ title: string; url: string }>;
}

export interface AiMemoryItem {
  id: string;
  user_id: string;
  content: string;
  category: 'preference' | 'fact' | 'context' | 'instruction';
  source_conversation_id?: string;
  created_at: string;
  updated_at: string;
}

export interface ProviderInfo {
  id: string;
  name: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  isFree: boolean;
  contextWindow?: number;
  description?: string;
}

const PREFERRED_FREE_MODEL_PATTERNS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-ultra',
  '@cf/openai/gpt-oss-20b',
  '@cf/google/gemma-3-12b-it',
];

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    if (a.is_pinned && !b.is_pinned) return -1;
    if (!a.is_pinned && b.is_pinned) return 1;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

export const useAiChat = () => {
  const aiKeys = useAiKeys();
  const apiUtils = useApi();
  const auth = useAuth();

  // Per-instance reactive state (no shared module-level singletons)
  const conversations = ref<Conversation[]>([]);
  const activeConversation = ref<Conversation | null>(null);
  const messages = ref<Message[]>([]);
  const memories = ref<AiMemoryItem[]>([]);

  const isLoading = ref(false);
  const isStreaming = ref(false);
  const streamingContent = ref('');

  const error = ref<string | null>(null);
  const rateLimitError = ref<any>(null);

  const providers = ref<ProviderInfo[]>([]);
  const models = ref<ModelInfo[]>([]);
  const selectedProvider = ref('gemini');
  const selectedModel = ref('');
  const searchQuery = ref('');
  const searchMode = ref<'auto' | 'force' | 'never'>('auto');
  const memoryEnabled = ref(true);

  let abortController: AbortController | null = null;

  const filteredConversations = computed(() => {
    const query = searchQuery.value.toLowerCase();
    if (!query) return conversations.value;
    return conversations.value.filter(c => c.title.toLowerCase().includes(query));
  });

  const freeModels = computed(() => models.value.filter(m => m.isFree));

  const getSetting = async (key: string): Promise<any> => {
    try {
      await ensureAiUserScope();
      const res = await indexedDb.get<{ key: string; value: any }>('ai_settings', key);
      return res ? res.value : null;
    } catch {
      return null;
    }
  };

  const saveSetting = async (key: string, value: any): Promise<void> => {
    try {
      await ensureAiUserScope();
      await indexedDb.put('ai_settings', { key, value, updatedAt: new Date().toISOString() });
    } catch (err) {
      console.error('Failed to save setting to IndexedDB:', err);
    }
  };

  const setMemoryEnabled = async (enabled: boolean) => {
    memoryEnabled.value = enabled;
    await saveSetting('memoryEnabled', enabled);
  };

  const fetchMemories = async () => {
    try {
      const result = await api.get('/ai-chat/memories');
      memories.value = Array.isArray(result?.data) ? result.data : [];
    } catch (err: any) {
      console.error('Failed to fetch AI memories:', err.message);
    }
  };

  const saveMemory = async (
    content: string,
    category: 'preference' | 'fact' | 'context' | 'instruction' = 'fact',
    sourceConversationId?: string
  ): Promise<AiMemoryItem | null> => {
    const trimmed = content.trim();
    if (!trimmed) return null;

    const result = await api.post('/ai-chat/memories', {
      content: trimmed,
      category,
      sourceConversationId: sourceConversationId || activeConversation.value?.id,
    });
    const saved: AiMemoryItem | null = result?.data || null;
    if (saved) {
      memories.value = [saved, ...memories.value.filter(m => m.id !== saved.id)];
    }
    return saved;
  };

  const deleteMemory = async (id: string) => {
    try {
      await api.delete(`/ai-chat/memories/${id}`);
      memories.value = memories.value.filter(m => m.id !== id);
    } catch (err: any) {
      error.value = err?.message || 'Failed to delete memory';
    }
  };

  const clearMemories = async () => {
    try {
      await api.delete('/ai-chat/memories');
      memories.value = [];
    } catch (err: any) {
      error.value = err?.message || 'Failed to clear memories';
    }
  };

  const fetchProviders = async () => {
    try {
      const result = await api.get('/ai-chat/providers');
      providers.value = result?.data || [];
    } catch (err: any) {
      error.value = err.message || 'Failed to load AI providers';
    }
  };

  const fetchModels = async (provider?: string) => {
    const p = provider || selectedProvider.value;
    const apiKey = await aiKeys.getKey(p);

    try {
      const result = await api.get(`/ai-chat/models/${encodeURIComponent(p)}`, {
        headers: apiKey ? { 'x-ai-api-key': apiKey } : undefined,
      });
      const fetchedModels = result?.data || [];
      models.value = fetchedModels;

      const savedModel = await getSetting(`lastModel_${p}`);
      if (savedModel && fetchedModels.some((m: any) => m.id === savedModel)) {
        selectedModel.value = savedModel;
      } else {
        const free = fetchedModels.filter((m: any) => m.isFree);
        let preferred: any = null;
        for (const pattern of PREFERRED_FREE_MODEL_PATTERNS) {
          preferred = free.find((m: any) => m.id.toLowerCase().includes(pattern));
          if (preferred) break;
        }
        const chosen = preferred?.id || free[0]?.id || fetchedModels[0]?.id || '';
        selectedModel.value = chosen;

        if (chosen) {
          await saveSetting(`lastModel_${p}`, chosen);
          await saveSetting('selectedModel', chosen);
        }
      }
    } catch (err: any) {
      models.value = [];
      selectedModel.value = '';
      error.value = err?.message || `Failed to load models for ${p}`;
    }
  };

  const selectProvider = async (provider: string) => {
    selectedProvider.value = provider;
    selectedModel.value = '';
    models.value = [];
    error.value = null;
    await saveSetting('selectedProvider', provider);
    await fetchModels(provider);
  };

  const selectModel = async (modelId: string) => {
    selectedModel.value = modelId;
    if (modelId) {
      await saveSetting('selectedModel', modelId);
      await saveSetting(`lastModel_${selectedProvider.value}`, modelId);
    }
  };

  const fetchConversations = async () => {
    await ensureAiUserScope();
    const result = await api.get('/ai-chat/conversations');
    const fetched: Conversation[] = Array.isArray(result?.data) ? result.data : [];
    conversations.value = sortConversations(fetched);

    try {
      await indexedDb.clearStore('ai_conversations');
      for (const conv of fetched) {
        await indexedDb.put('ai_conversations', JSON.parse(JSON.stringify(conv)));
      }
    } catch (dbErr: any) {
      console.warn('Failed to update IndexedDB conversation cache:', dbErr.message);
    }
  };

  const loadConversation = async (id: string) => {
    isLoading.value = true;
    error.value = null;
    try {
      await ensureAiUserScope();
      const result = await api.get(`/ai-chat/conversations/${id}`);
      if (!result?.data) {
        throw new Error('Conversation not found');
      }

      const conv: Conversation = result.data.conversation;
      const msgs: Message[] = result.data.messages || [];
      activeConversation.value = conv;
      messages.value = msgs;

      try {
        await indexedDb.put('ai_conversations', JSON.parse(JSON.stringify(conv)));
        await indexedDb.deleteMessagesByConversation(id);
        for (const msg of msgs) {
          await indexedDb.put('ai_messages', JSON.parse(JSON.stringify(msg)));
        }
      } catch (dbErr: any) {
        console.warn('Failed to update IndexedDB message cache:', dbErr.message);
      }

      if (conv.provider) {
        selectedProvider.value = conv.provider;
        await saveSetting('selectedProvider', conv.provider);
      }
      if (conv.model) {
        selectedModel.value = conv.model;
        await saveSetting('selectedModel', conv.model);
        await saveSetting(`lastModel_${conv.provider}`, conv.model);
      }
    } catch (err: any) {
      error.value = err?.message || 'Failed to load conversation';
    } finally {
      isLoading.value = false;
    }
  };

  const startNewChat = () => {
    activeConversation.value = null;
    messages.value = [];
    streamingContent.value = '';
    error.value = null;
    rateLimitError.value = null;
  };

  const renameConversation = async (id: string, title: string) => {
    try {
      await api.patch(`/ai-chat/conversations/${id}`, { title });

      const nowIso = new Date().toISOString();
      conversations.value = sortConversations(
        conversations.value.map(c => (c.id === id ? { ...c, title, updated_at: nowIso } : c))
      );
      if (activeConversation.value?.id === id) {
        activeConversation.value = { ...activeConversation.value, title, updated_at: nowIso };
      }

      try {
        const conv = await indexedDb.get<Conversation>('ai_conversations', id);
        if (conv) {
          conv.title = title;
          conv.updated_at = nowIso;
          await indexedDb.put('ai_conversations', conv);
        }
      } catch {}
    } catch (err: any) {
      error.value = err?.message || 'Failed to rename conversation';
    }
  };

  const pinConversation = async (id: string, pinned: boolean) => {
    try {
      await api.patch(`/ai-chat/conversations/${id}`, { is_pinned: pinned });

      const nowIso = new Date().toISOString();
      conversations.value = sortConversations(
        conversations.value.map(c => (c.id === id ? { ...c, is_pinned: pinned, updated_at: nowIso } : c))
      );
      if (activeConversation.value?.id === id) {
        activeConversation.value = { ...activeConversation.value, is_pinned: pinned, updated_at: nowIso };
      }

      try {
        const conv = await indexedDb.get<Conversation>('ai_conversations', id);
        if (conv) {
          conv.is_pinned = pinned;
          conv.updated_at = nowIso;
          await indexedDb.put('ai_conversations', conv);
        }
      } catch {}
    } catch (err: any) {
      error.value = err?.message || 'Failed to update pin status';
    }
  };

  const deleteConversation = async (id: string) => {
    try {
      await api.delete(`/ai-chat/conversations/${id}`);

      try {
        await indexedDb.delete('ai_conversations', id);
        await indexedDb.deleteMessagesByConversation(id);
      } catch {}

      conversations.value = conversations.value.filter(c => c.id !== id);
      if (activeConversation.value?.id === id) {
        const first = conversations.value[0];
        if (first) {
          await loadConversation(first.id);
        } else {
          startNewChat();
        }
      }
      error.value = null;
    } catch (err: any) {
      error.value = err?.message || 'Failed to delete conversation';
    }
  };

  const clearAllConversations = async () => {
    try {
      await api.delete('/ai-chat/conversations');
      try {
        await indexedDb.clearStore('ai_conversations');
        await indexedDb.clearStore('ai_messages');
      } catch {}
      conversations.value = [];
      startNewChat();
    } catch (err: any) {
      error.value = err?.message || 'Failed to clear conversations';
    }
  };

  const sendMessage = async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed || isStreaming.value) return;

    // Handle explicit /remember slash command for persistent cross-chat memory
    if (trimmed.toLowerCase().startsWith('/remember ')) {
      const fact = trimmed.slice(10).trim();
      if (!fact) {
        error.value = 'Provide a fact or preference after /remember';
        return;
      }
      error.value = null;
      try {
        await saveMemory(fact, 'fact');
        const now = new Date().toISOString();
        messages.value.push(
          {
            id: 'local-user-' + Date.now(),
            conversation_id: activeConversation.value?.id || '',
            role: 'user',
            content: trimmed,
            created_at: now,
          },
          {
            id: 'local-mem-' + Date.now(),
            conversation_id: activeConversation.value?.id || '',
            role: 'assistant',
            content: `Saved to persistent memory across all conversations:\n> ${fact}`,
            created_at: now,
          }
        );
      } catch (err: any) {
        error.value = err?.message || 'Failed to save memory';
      }
      return;
    }

    const provider = selectedProvider.value;
    const model = selectedModel.value;
    const apiKey = await aiKeys.getKey(provider);

    if (!apiKey) {
      error.value = `No API key configured for ${provider}. Open Settings to add one.`;
      return;
    }

    if (!model) {
      error.value = 'Please select a model first.';
      return;
    }

    const tavilyApiKey = await aiKeys.getKey('tavily');
    const selectedModelInfo = models.value.find(m => m.id === model);

    error.value = null;
    rateLimitError.value = null;
    isStreaming.value = true;
    streamingContent.value = '';

    const convId = activeConversation.value?.id;
    const tempUserId = 'temp-user-' + Date.now();
    const tempAssistantId = 'temp-assistant-' + Date.now();

    const userMsg: Message = {
      id: tempUserId,
      conversation_id: convId || '',
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    messages.value.push(userMsg);

    const assistantMsg: Message = {
      id: tempAssistantId,
      conversation_id: convId || '',
      role: 'assistant',
      content: '',
      provider,
      model,
      created_at: new Date().toISOString(),
    };
    messages.value.push(assistantMsg);

    abortController = new AbortController();
    let streamSucceeded = false;

    const performStreamFetch = () => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const activeFirmId = auth.selectedFirmId.value || (typeof window !== 'undefined' ? localStorage.getItem('active_firm_id') : null);
      if (activeFirmId && activeFirmId !== 'undefined' && activeFirmId !== 'null') {
        headers['X-Firm-ID'] = activeFirmId;
      }

      return fetch('/api/ai-chat/chat', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          conversationId: convId || undefined,
          message: trimmed,
          provider,
          model,
          apiKey,
          tavilyApiKey,
          searchMode: searchMode.value,
          memoryEnabled: memoryEnabled.value,
          contextWindow: selectedModelInfo?.contextWindow,
        }),
        signal: abortController!.signal,
      });
    };

    try {
      let response = await performStreamFetch();

      if (response.status === 401) {
        const rotated = await auth.rotateToken({ redirectIfFailed: false }).catch(() => null);
        if (rotated) {
          response = await performStreamFetch();
        }
      }

      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload?.statusMessage || errPayload?.message || `Server error: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response stream');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith('data: ')) continue;

          const dataStr = trimmedLine.slice(6);
          if (dataStr === '[DONE]') continue;

          try {
            const data = JSON.parse(dataStr);

            if (data.conversationId && !activeConversation.value) {
              const newConv: Conversation = {
                id: data.conversationId,
                title: trimmed.substring(0, 80),
                provider,
                model,
                is_pinned: false,
                message_count: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
              activeConversation.value = newConv;
              conversations.value = sortConversations([newConv, ...conversations.value]);
            }

            if (data.content || data.webSearchUsed || typeof data.tokensUsed === 'number') {
              if (data.content) streamingContent.value += data.content;

              const last = messages.value[messages.value.length - 1];
              if (last && last.role === 'assistant') {
                last.content = streamingContent.value;
                if (data.webSearchUsed) last.webSearchUsed = data.webSearchUsed;
                if (data.searchSources) last.searchSources = data.searchSources;
                if (typeof data.tokensUsed === 'number') last.tokens_used = data.tokensUsed;
              }
            }

            if (data.error) {
              try {
                const errorObj = JSON.parse(data.error);
                if (errorObj.type === 'RATE_LIMITED') {
                  rateLimitError.value = errorObj;
                } else {
                  error.value = errorObj.message || data.error;
                }
              } catch {
                error.value = data.error;
              }
            }
          } catch {
            // Skip malformed SSE line
          }
        }
      }

      streamSucceeded = Boolean(streamingContent.value.trim()) && !error.value && !rateLimitError.value;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        error.value = err?.message || 'Failed to send message';
      }
    } finally {
      isStreaming.value = false;
      streamingContent.value = '';
      abortController = null;

      const activeConv = activeConversation.value;
      const lastMsg = messages.value.find(m => m.id === tempAssistantId);

      // If no assistant content arrived (error/rate-limit/early abort), remove uncommitted UI turns to match server rollback
      if (!lastMsg || !lastMsg.content.trim()) {
        messages.value = messages.value.filter(m => m.id !== tempAssistantId && m.id !== tempUserId);
      } else if (activeConv) {
        try {
          const uiUserMsg = messages.value.find(m => m.id === tempUserId);
          if (uiUserMsg) {
            uiUserMsg.id = 'user-' + Date.now() + Math.random().toString(36).substring(2, 11);
            uiUserMsg.conversation_id = activeConv.id;
            await indexedDb.put('ai_messages', JSON.parse(JSON.stringify(uiUserMsg)));
          }

          lastMsg.id = 'assistant-' + Date.now() + Math.random().toString(36).substring(2, 11);
          lastMsg.conversation_id = activeConv.id;
          await indexedDb.put('ai_messages', JSON.parse(JSON.stringify(lastMsg)));

          activeConv.message_count = messages.value.length;
          activeConv.updated_at = new Date().toISOString();
          await indexedDb.put('ai_conversations', JSON.parse(JSON.stringify(activeConv)));

          if (streamSucceeded) {
            await fetchConversations().catch(() => {});
          }
        } catch (dbErr) {
          console.warn('Failed to sync chat history to IndexedDB:', dbErr);
        }
      }
    }
  };

  const regenerateLastResponse = async () => {
    const msgs = messages.value;
    if (msgs.length < 1 || isStreaming.value) return;

    let lastUserMsgIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]?.role === 'user') {
        lastUserMsgIdx = i;
        break;
      }
    }
    if (lastUserMsgIdx === -1) return;

    const lastUserContent = msgs[lastUserMsgIdx]!.content;
    const convId = activeConversation.value?.id;

    try {
      if (convId) {
        await api.post(`/ai-chat/conversations/${convId}/truncate`, {});
      }
      messages.value = msgs.slice(0, lastUserMsgIdx);
      await sendMessage(lastUserContent);
    } catch (err: any) {
      error.value = err?.message || 'Failed to regenerate response';
    }
  };

  const stopGeneration = () => {
    if (abortController) {
      abortController.abort();
    }
    const conv = activeConversation.value;
    if (conv?.id) {
      api.post('/ai-chat/chat/stop', { conversationId: conv.id }).catch(() => {});
    }
  };

  const exportPdf = async () => {
    const conv = activeConversation.value;
    if (!conv?.id) return;

    try {
      await apiUtils.download(`/ai-chat/conversations/${conv.id}/export/pdf`, `chat-${conv.title.substring(0, 30)}.pdf`, 'POST');
    } catch (err: any) {
      error.value = err.message || 'Failed to export PDF';
    }
  };

  return {
    conversations,
    activeConversation,
    messages,
    memories,
    memoryEnabled,
    isLoading,
    isStreaming,
    streamingContent,
    error,
    rateLimitError,
    providers,
    models,
    selectedProvider,
    selectedModel,
    searchQuery,
    searchMode,
    filteredConversations,
    freeModels,

    getSetting,
    saveSetting,
    setMemoryEnabled,
    fetchMemories,
    saveMemory,
    deleteMemory,
    clearMemories,
    fetchProviders,
    fetchModels,
    selectProvider,
    selectModel,
    fetchConversations,
    loadConversation,
    startNewChat,
    renameConversation,
    pinConversation,
    deleteConversation,
    clearAllConversations,
    sendMessage,
    regenerateLastResponse,
    stopGeneration,
    exportPdf,
  };
};
