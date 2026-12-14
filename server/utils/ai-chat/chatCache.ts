/**
 * Redis Hot-Context Chat Cache Manager
 * Provides fast active-conversation caching backed by MongoDB as source of truth.
 */

export interface CachedChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider?: string;
  model?: string;
  tokens_used?: number;
  created_at?: string;
}

const CHAT_CACHE_PREFIX = 'ai:chat:';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days rolling TTL

function cacheKey(conversationId: string): string {
  return `${CHAT_CACHE_PREFIX}conv:${conversationId}:messages`;
}

/**
 * Retrieve cached chat message history from Redis
 */
export async function getCachedChatMessages(conversationId: string): Promise<CachedChatMessage[] | null> {
  try {
    const storage = useStorage('cache');
    const cached = await storage.getItem<CachedChatMessage[]>(cacheKey(conversationId));
    if (Array.isArray(cached) && cached.length > 0) {
      return cached;
    }
    return null;
  } catch (error) {
    console.warn(`[ChatCache] Error reading cache for ${conversationId}:`, error);
    return null;
  }
}

/**
 * Cache full chat message history in Redis with rolling TTL
 */
export async function setCachedChatMessages(
  conversationId: string,
  messages: CachedChatMessage[],
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<void> {
  try {
    const storage = useStorage('cache');
    await storage.setItem(cacheKey(conversationId), messages.slice(-100), { ttl: ttlSeconds });
  } catch (error) {
    console.warn(`[ChatCache] Error setting cache for ${conversationId}:`, error);
  }
}

/**
 * Append a single turn (user or assistant) to Redis cache if cache is already warm
 */
export async function appendCachedChatMessage(
  conversationId: string,
  message: CachedChatMessage,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<void> {
  try {
    const storage = useStorage('cache');
    const key = cacheKey(conversationId);
    const existing = await storage.getItem<CachedChatMessage[]>(key);
    if (!Array.isArray(existing)) {
      // Cache is cold; leave cold so next read hydrates complete ordered history from MongoDB
      return;
    }

    const exists = existing.some(m => m.id === message.id);
    if (!exists) {
      const updated = [...existing, message].slice(-100);
      await storage.setItem(key, updated, { ttl: ttlSeconds });
    }
  } catch (error) {
    console.warn(`[ChatCache] Error appending to cache for ${conversationId}:`, error);
  }
}

/**
 * Remove a specific message ID from cached history (used on failed-turn rollback)
 */
export async function removeCachedChatMessage(conversationId: string, messageId: string): Promise<void> {
  try {
    const storage = useStorage('cache');
    const key = cacheKey(conversationId);
    const existing = await storage.getItem<CachedChatMessage[]>(key);
    if (!Array.isArray(existing)) return;
    const filtered = existing.filter(m => m.id !== messageId);
    if (filtered.length === 0) {
      await storage.removeItem(key);
    } else {
      await storage.setItem(key, filtered, { ttl: DEFAULT_TTL_SECONDS });
    }
  } catch (error) {
    console.warn(`[ChatCache] Error removing message from cache for ${conversationId}:`, error);
  }
}

/**
 * Invalidate Redis cache for a conversation (e.g. on delete or truncate)
 */
export async function invalidateConversationCache(conversationId: string): Promise<void> {
  try {
    const storage = useStorage('cache');
    await storage.removeItem(cacheKey(conversationId));
  } catch (error) {
    console.warn(`[ChatCache] Error invalidating cache for ${conversationId}:`, error);
  }
}

/**
 * Invalidate multiple conversation caches (e.g. on clear all)
 */
export async function invalidateManyConversationsCache(conversationIds: string[]): Promise<void> {
  try {
    const storage = useStorage('cache');
    for (const id of conversationIds) {
      await storage.removeItem(cacheKey(id));
    }
  } catch (error) {
    console.warn('[ChatCache] Error invalidating multiple caches:', error);
  }
}
