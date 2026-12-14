import { ref } from 'vue';
import { indexedDb } from '../utils/indexedDb';
import { api } from '../utils/api';
import { useAuth } from './useAuth';

export interface StoredKey {
  provider: string;
  apiKey: string;
  userId?: string;
  updatedAt: string;
}

const ACTIVE_AI_USER_STORAGE_KEY = 'ai_active_user_id';
let userScopeCheckedForId: string | null = null;

/**
 * Prevents cross-user data leakage in browser IndexedDB when switching accounts.
 */
export async function ensureAiUserScope(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const auth = useAuth();
  const currentUserId = auth.user.value?.id || null;
  if (!currentUserId) return null;
  if (userScopeCheckedForId === currentUserId) return currentUserId;

  const previousUserId = localStorage.getItem(ACTIVE_AI_USER_STORAGE_KEY);
  if (previousUserId && previousUserId !== currentUserId) {
    await Promise.all([
      indexedDb.clearStore('ai_conversations').catch(() => {}),
      indexedDb.clearStore('ai_messages').catch(() => {}),
      indexedDb.clearStore('ai_api_keys').catch(() => {}),
      indexedDb.clearStore('ai_settings').catch(() => {}),
    ]);
  }

  localStorage.setItem(ACTIVE_AI_USER_STORAGE_KEY, currentUserId);
  userScopeCheckedForId = currentUserId;
  return currentUserId;
}

export const useAiKeys = () => {
  const storeName = 'ai_api_keys';
  const isValidating = ref(false);

  const getKey = async (provider: string): Promise<string | null> => {
    try {
      const currentUserId = await ensureAiUserScope();
      const keys = await indexedDb.getAll<StoredKey>(storeName);
      const key = keys.find(
        k => k.provider === provider && (!currentUserId || !k.userId || k.userId === currentUserId)
      );
      return key ? key.apiKey : null;
    } catch {
      return null;
    }
  };

  const saveKey = async (provider: string, apiKey: string): Promise<void> => {
    const currentUserId = await ensureAiUserScope();
    await indexedDb.put(storeName, {
      provider,
      apiKey,
      userId: currentUserId || undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const removeKey = async (provider: string): Promise<void> => {
    await ensureAiUserScope();
    await indexedDb.delete(storeName, provider);
  };

  const listProviders = async (): Promise<string[]> => {
    try {
      const currentUserId = await ensureAiUserScope();
      const keys = await indexedDb.getAll<StoredKey>(storeName);
      return keys
        .filter(k => !currentUserId || !k.userId || k.userId === currentUserId)
        .map(k => k.provider);
    } catch {
      return [];
    }
  };

  const hasKey = async (provider: string): Promise<boolean> => {
    const key = await getKey(provider);
    return !!key;
  };

  const validateKey = async (provider: string, apiKey: string): Promise<boolean> => {
    isValidating.value = true;
    try {
      const result = await api.post('/ai-chat/validate-key', { provider, apiKey });
      return result?.data?.valid === true;
    } catch {
      return false;
    } finally {
      isValidating.value = false;
    }
  };

  return {
    isValidating,
    getKey,
    saveKey,
    removeKey,
    listProviders,
    hasKey,
    validateKey,
  };
};
