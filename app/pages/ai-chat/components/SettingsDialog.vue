<template>
  <UModal :open="open" title="Settings" @update:open="(val) => { if (!val) emit('closeEvent'); }">
    <template #body>
      <div class="space-y-4">
        <p class="text-xs text-gray-500">Manage your AI provider API keys</p>

        <!-- Save message -->
        <UAlert
          v-if="saveMessage"
          :color="saveMessage.startsWith('✅') ? 'success' : 'error'"
          variant="subtle"
          :title="saveMessage"
        />

        <!-- Provider & Memory Tabs -->
        <div class="flex border-b border-gray-200 dark:border-gray-800 pt-2 flex-wrap">
          <button
            v-for="p in allProvidersList"
            :key="p.id"
            class="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer"
            :class="[activeTab === p.id ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300', p.id === 'tavily' ? 'ml-auto' : '']"
            @click="activeTab = p.id"
          >
            <span>{{ providerMeta[p.id]?.icon || '🤖' }}</span>
            {{ p.name }}
            <span v-if="keys[p.id]?.saved" class="w-2 h-2 bg-emerald-500 rounded-full"></span>
          </button>
          <button
            class="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer"
            :class="activeTab === 'memory' ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'"
            @click="activeTab = 'memory'"
          >
            <span>🧠</span>
            Memory ({{ memories.length }})
          </button>
        </div>

        <!-- Key Form -->
        <div class="py-3 space-y-4">
          <div v-if="activeTab === 'memory'" class="space-y-4">
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs text-gray-500">
                Saved facts and preferences injected across all your AI conversations.
              </p>
              <UButton
                v-if="memories.length > 0"
                color="error"
                variant="ghost"
                size="xs"
                label="Clear All"
                @click="handleClearMemories"
              />
            </div>

            <div class="flex gap-2">
              <select
                v-model="newMemoryCategory"
                class="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs text-gray-700 dark:text-gray-300"
              >
                <option value="fact">Fact</option>
                <option value="preference">Preference</option>
                <option value="context">Context</option>
                <option value="instruction">Instruction</option>
              </select>
              <UInput
                v-model="newMemoryContent"
                placeholder="e.g. Always respond in concise bullet points..."
                class="flex-1"
                size="xs"
                @keydown.enter.prevent="handleAddMemory"
              />
              <UButton
                color="primary"
                size="xs"
                :loading="savingMemory"
                :disabled="!newMemoryContent.trim()"
                label="Add"
                @click="handleAddMemory"
              />
            </div>

            <div v-if="memories.length === 0" class="py-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 dark:border-gray-800 rounded-lg">
              No saved memories yet. Add one above or use <code>/remember &lt;fact&gt;</code> in chat.
            </div>

            <div v-else class="max-h-60 overflow-y-auto space-y-2 pr-1">
              <div
                v-for="mem in memories"
                :key="mem.id"
                class="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40"
              >
                <div class="min-w-0 flex-1">
                  <UBadge size="xs" variant="subtle" color="primary" :label="mem.category" class="mb-1" />
                  <p class="text-xs text-gray-700 dark:text-gray-300 break-words">{{ mem.content }}</p>
                </div>
                <UButton
                  color="error"
                  variant="ghost"
                  icon="i-heroicons-trash"
                  size="xs"
                  @click="emit('deleteMemoryEvent', mem.id)"
                />
              </div>
            </div>
          </div>

          <template v-for="p in allProvidersList" :key="p.id">
            <div v-if="activeTab === p.id" class="space-y-4">
              <p class="text-sm text-gray-500">{{ providerMeta[p.id]?.description || 'Configure API key' }}</p>

              <a
                v-if="providerMeta[p.id]?.url"
                :href="providerMeta[p.id]?.url"
                target="_blank"
                class="inline-flex items-center gap-1 text-xs text-indigo-500 hover:text-indigo-600 transition-colors"
              >
                Get your API key →
              </a>

              <div v-if="keys[p.id]" class="space-y-2">
                <label class="text-xs font-medium text-gray-700 dark:text-gray-300">API Key</label>
                <UInput
                  :model-value="keys[p.id]?.value || ''"
                  type="password"
                  :placeholder="providerMeta[p.id]?.placeholder || `Enter your ${p.name} API key`"
                  class="w-full"
                  @update:model-value="(val) => { if (keys[p.id]) keys[p.id]!.value = val; }"
                  @input="onInput(p.id)"
                />
                <div v-if="keys[p.id]?.valid === true" class="text-xs text-emerald-500">✅ Key is valid and saved</div>
                <div v-if="keys[p.id]?.valid === false" class="text-xs text-red-500">❌ Invalid API key</div>
              </div>

              <div class="flex items-center gap-2">
                <UButton
                  v-if="keys[p.id]?.dirty && keys[p.id]?.value && !(keys[p.id]?.value || '').startsWith('••••')"
                  color="primary"
                  :loading="aiKeys.isValidating.value"
                  label="Validate & Save"
                  @click="handleSave(p.id)"
                />
                <UButton
                  v-if="keys[p.id]?.saved && !keys[p.id]?.dirty"
                  color="neutral"
                  variant="outline"
                  label="Change Key"
                  @click="handleEditKey(p.id)"
                />
                <UButton
                  v-if="keys[p.id]?.saved"
                  color="error"
                  variant="ghost"
                  label="Remove"
                  @click="handleRemove(p.id)"
                />
              </div>

              <div class="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3 text-xs text-gray-500 space-y-1">
                <p class="font-medium text-gray-600 dark:text-gray-400">🔒 Security</p>
                <ul class="list-disc list-inside space-y-0.5">
                  <li>Keys are stored locally in your browser (IndexedDB)</li>
                  <li>Keys are never stored permanently on our server</li>
                  <li>Keys are sent over HTTPS only when making AI requests</li>
                  <li>Keys are never logged or exposed in responses</li>
                </ul>
              </div>
            </div>
          </template>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end">
        <UButton color="neutral" variant="outline" label="Close" @click="emit('closeEvent')" />
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useAiKeys } from '../../../composables/useAiKeys';
import type { ProviderInfo, AiMemoryItem } from '../../../composables/useAiChat';
import { api } from '../../../utils/api';

interface KeyState {
  value: string;
  saved: boolean;
  valid: boolean | null;
  dirty: boolean;
}

const props = withDefaults(defineProps<{
  open?: boolean;
  providers?: ProviderInfo[];
  memories?: AiMemoryItem[];
}>(), {
  open: false,
  providers: () => [],
  memories: () => [],
});

const emit = defineEmits<{
  (e: 'closeEvent'): void;
  (e: 'keysChanged'): void;
  (e: 'addMemoryEvent', payload: { content: string; category: 'preference' | 'fact' | 'context' | 'instruction' }): void;
  (e: 'deleteMemoryEvent', id: string): void;
  (e: 'clearMemoriesEvent'): void;
}>();

const newMemoryContent = ref('');
const newMemoryCategory = ref<'preference' | 'fact' | 'context' | 'instruction'>('fact');
const savingMemory = ref(false);

const handleAddMemory = async () => {
  const trimmed = newMemoryContent.value.trim();
  if (!trimmed) return;
  savingMemory.value = true;
  try {
    emit('addMemoryEvent', { content: trimmed, category: newMemoryCategory.value });
    newMemoryContent.value = '';
  } finally {
    savingMemory.value = false;
  }
};

const handleClearMemories = () => {
  emit('clearMemoriesEvent');
};

const aiKeys = useAiKeys();
const keys = ref<Record<string, KeyState>>({});
const activeTab = ref('');
const saveMessage = ref<string | null>(null);

const providerMeta: Record<string, any> = {
  gemini: {
    icon: '✨',
    url: 'https://aistudio.google.com/app/apikey',
    description: 'Free tier (no card): Gemini 4 Hydrogen, Gemini 3.8/3.6 Flash, Flash-Lite & Gemma. Note: Google may review/train on free-tier prompts.',
  },
  groq: {
    icon: '⚡',
    url: 'https://console.groq.com/keys',
    description: 'Free tier (no card): Fast inference on GPT-OSS 120B/20B & Qwen 3.8 27B. Capped at 30 RPM, 1,000 RPD, and 8,000 TPM.',
  },
  openrouter: {
    icon: '🌐',
    url: 'https://openrouter.ai/keys',
    description: 'Free tier (:free models & openrouter/free router): 20 RPM and 50 RPD ($0 accounts) or 1,000 RPD ($10+ lifetime credits).',
  },
  cloudflare: {
    icon: '☁️',
    url: 'https://dash.cloudflare.com/profile/api-tokens',
    placeholder: 'ACCOUNT_ID:API_TOKEN (32-char hex Account ID + Workers AI token)',
    description: 'Free tier (no card): 10,000 Neurons/day, commercial use allowed. Enter credentials as ACCOUNT_ID:API_TOKEN.',
  },
  tavily: {
    icon: '🔍',
    url: 'https://app.tavily.com/home',
    description: 'Get a free API key (1,000 searches/month) for real-time web search.',
  },
};

const allProvidersList = computed(() => {
  return [...props.providers, { id: 'tavily', name: 'Web Search' }];
});

const loadKeys = async () => {
  for (const p of allProvidersList.value) {
    const stored = await aiKeys.getKey(p.id);
    keys.value[p.id] = {
      value: stored ? '••••••••' + stored.slice(-4) : '',
      saved: !!stored,
      valid: stored ? true : null,
      dirty: false,
    };
  }
};

onMounted(() => {
  const first = props.providers[0];
  if (first) {
    activeTab.value = first.id;
  }
  loadKeys();
});

watch(() => props.open, (newVal) => {
  if (newVal) {
    const first = props.providers[0];
    if (first && !activeTab.value) {
      activeTab.value = first.id;
    }
    loadKeys();
  }
});

const onInput = (providerId: string) => {
  const k = keys.value[providerId];
  if (k) {
    k.dirty = true;
    k.valid = null;
  }
};

const handleSave = async (providerId: string) => {
  const k = keys.value[providerId];
  if (!k || !k.value || k.value.startsWith('••••')) return;

  try {
    let valid = false;
    if (providerId === 'tavily') {
      const result: any = await api.post('/ai-chat/validate-tavily-key', { apiKey: k.value });
      valid = result?.data?.valid === true;
    } else {
      valid = await aiKeys.validateKey(providerId, k.value);
    }

    k.valid = valid;

    if (valid) {
      await aiKeys.saveKey(providerId, k.value);
      k.saved = true;
      k.dirty = false;
      k.value = '••••••••' + k.value.slice(-4);

      saveMessage.value = `✅ ${providerId} key saved successfully!`;
      setTimeout(() => saveMessage.value = null, 3000);
      emit('keysChanged');
    } else {
      saveMessage.value = `❌ Invalid API key for ${providerId}`;
      setTimeout(() => saveMessage.value = null, 3000);
    }
  } catch {
    saveMessage.value = `❌ Error validating key for ${providerId}`;
    setTimeout(() => saveMessage.value = null, 3000);
  }
};

const handleRemove = async (providerId: string) => {
  await aiKeys.removeKey(providerId);
  keys.value[providerId] = { value: '', saved: false, valid: null, dirty: false };
  emit('keysChanged');
};

const handleEditKey = (providerId: string) => {
  const k = keys.value[providerId];
  if (k) {
    k.value = '';
    k.dirty = true;
    k.valid = null;
  }
};
</script>
