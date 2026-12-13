import { computed, ref } from 'vue';
import { useAuth } from './useAuth';
import { useAiKeys } from './useAiKeys';
import { indexedDb } from '../utils/indexedDb';
import type { MailAiAction } from '~~/shared/utils/mail-ai';

const LLM_PROVIDER_PRIORITY = ['gemini', 'groq', 'openrouter', 'cloudflare'] as const;

export const MAIL_AI_PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  cloudflare: 'Cloudflare',
};

export const MAIL_AI_DISABLED_HINT =
  'Configure an AI provider key in AI Chat Settings to enable AI writing help';

const configuredProviders = ref<string[]>([]);
const activeAiProvider = ref<string>('');
const activeAiModel = ref<string>('');
const aiLoading = ref(false);
const aiError = ref('');

export function useMailAi() {
  const { apiFetch } = useAuth();
  const aiKeys = useAiKeys();

  const isAiConfigured = computed(() => configuredProviders.value.length > 0);

  async function resolveDefaultModel(provider: string, apiKey: string): Promise<string> {
    try {
      const savedModel = await indexedDb.get<{ key: string; value: any }>('ai_settings', `lastModel_${provider}`);
      if (savedModel?.value && typeof savedModel.value === 'string') {
        return savedModel.value;
      }
    } catch {
      // Ignore IndexedDB settings lookup failure
    }

    try {
      const res: any = await apiFetch(`/api/ai-chat/models/${encodeURIComponent(provider)}`, {
        headers: { 'x-ai-api-key': apiKey },
      });
      const models = Array.isArray(res?.data) ? res.data : [];
      const free = models.find((m: any) => m?.isFree);
      const picked = free?.id || models[0]?.id || '';
      if (picked) {
        try {
          await indexedDb.put('ai_settings', {
            key: `lastModel_${provider}`,
            value: picked,
            updatedAt: new Date().toISOString(),
          });
        } catch {}
      }
      return picked;
    } catch {
      return '';
    }
  }

  async function refreshAiConfig() {
    aiError.value = '';
    try {
      const savedKeys = await aiKeys.listProviders();
      const validLlm = LLM_PROVIDER_PRIORITY.filter((p) => savedKeys.includes(p));
      configuredProviders.value = [...validLlm];

      if (validLlm.length === 0) {
        activeAiProvider.value = '';
        activeAiModel.value = '';
        return;
      }

      let preferredProvider: string | undefined;
      try {
        const savedPref = await indexedDb.get<{ key: string; value: any }>('ai_settings', 'selectedProvider');
        if (savedPref?.value && validLlm.includes(savedPref.value)) {
          preferredProvider = savedPref.value;
        }
      } catch {}

      const chosenProvider = preferredProvider || validLlm[0]!;
      activeAiProvider.value = chosenProvider;

      const apiKey = await aiKeys.getKey(chosenProvider);
      if (apiKey) {
        activeAiModel.value = await resolveDefaultModel(chosenProvider, apiKey);
      }
    } catch {
      configuredProviders.value = [];
      activeAiProvider.value = '';
      activeAiModel.value = '';
    }
  }

  async function selectAiProvider(provider: string) {
    if (!configuredProviders.value.includes(provider)) return;
    activeAiProvider.value = provider;
    const apiKey = await aiKeys.getKey(provider);
    if (apiKey) {
      activeAiModel.value = await resolveDefaultModel(provider, apiKey);
    }
  }

  async function assistEmailDraft(params: {
    action: MailAiAction;
    instruction?: string;
    subject?: string;
    draftBody?: string;
    to?: string[];
    senderName?: string;
    includeSubject?: boolean;
  }): Promise<{ subject: string | null; body: string }> {
    aiError.value = '';
    if (!isAiConfigured.value) {
      throw new Error(MAIL_AI_DISABLED_HINT);
    }

    let provider = activeAiProvider.value;
    if (!provider || !configuredProviders.value.includes(provider)) {
      await refreshAiConfig();
      provider = activeAiProvider.value;
    }
    if (!provider) {
      throw new Error(MAIL_AI_DISABLED_HINT);
    }

    const apiKey = await aiKeys.getKey(provider);
    if (!apiKey) {
      throw new Error(`Missing API key for ${MAIL_AI_PROVIDER_LABELS[provider] || provider}`);
    }

    let model = activeAiModel.value;
    if (!model) {
      model = await resolveDefaultModel(provider, apiKey);
      activeAiModel.value = model;
    }
    if (!model) {
      throw new Error(`Could not resolve an AI model for ${MAIL_AI_PROVIDER_LABELS[provider] || provider}`);
    }

    aiLoading.value = true;
    try {
      const res: any = await apiFetch('/api/mail/ai-assist', {
        method: 'POST',
        body: {
          provider,
          model,
          apiKey,
          action: params.action,
          instruction: params.instruction || '',
          subject: params.subject || '',
          draftBody: params.draftBody || '',
          to: params.to || [],
          senderName: params.senderName || '',
          includeSubject: params.includeSubject !== false,
        },
      });

      if (!res?.success || !res?.data) {
        throw new Error(res?.statusMessage || 'AI assistant failed to generate a draft');
      }

      return {
        subject: res.data.subject || null,
        body: res.data.body || '',
      };
    } catch (err: any) {
      const msg = err?.data?.statusMessage || err?.statusMessage || err?.message || 'AI request failed';
      aiError.value = msg;
      throw new Error(msg);
    } finally {
      aiLoading.value = false;
    }
  }

  return {
    configuredProviders,
    activeAiProvider,
    activeAiModel,
    isAiConfigured,
    aiLoading,
    aiError,
    refreshAiConfig,
    selectAiProvider,
    assistEmailDraft,
  };
}
