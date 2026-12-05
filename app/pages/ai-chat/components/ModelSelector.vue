<template>
  <div class="space-y-3">
    <!-- Provider Tabs -->
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex gap-1.5 flex-wrap">
        <UButton
          v-for="p in providers"
          :key="p.id"
          :color="selectedProvider === p.id ? 'primary' : 'neutral'"
          :variant="selectedProvider === p.id ? 'solid' : hasKey[p.id] ? 'subtle' : 'outline'"
          size="xs"
          class="transition-all"
          @click="emit('selectProviderEvent', p.id)"
        >
          <span>{{ providerIcons[p.id] || '🤖' }}</span>
          {{ p.name }}
          <span v-if="!hasKey[p.id]" class="text-[9px] opacity-70">⚠️</span>
        </UButton>
      </div>

      <div class="flex items-center gap-2">
        <UButton
          v-if="paidModels.length > 0"
          :color="freeOnly ? 'success' : 'neutral'"
          :variant="freeOnly ? 'subtle' : 'outline'"
          size="xs"
          @click="freeOnly = !freeOnly"
        >
          {{ freeOnly ? `🆓 Free Only (${freeModels.length})` : `All Models (${models.length})` }}
        </UButton>
      </div>
    </div>

    <!-- Search + Model Dropdown -->
    <div v-if="models.length > 0" class="space-y-2">
      <UInput
        v-if="visibleModelsCount > 8"
        v-model="modelSearch"
        placeholder="Search free models..."
        icon="i-heroicons-magnifying-glass"
        size="xs"
        class="w-full"
      />

      <select
        :value="selectedModel"
        class="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:border-indigo-500 transition-colors appearance-none cursor-pointer"
        @change="onModelChange"
      >
        <optgroup v-if="filteredFreeModels.length > 0" label="Free Models">
          <option v-for="m in filteredFreeModels" :key="m.id" :value="m.id">
            🆓 {{ m.name }}{{ m.contextWindow ? ' (' + Math.round(m.contextWindow / 1024) + 'K ctx)' : '' }}
          </option>
        </optgroup>
        <optgroup v-if="!freeOnly && filteredPaidModels.length > 0" label="Paid Models">
          <option v-for="m in filteredPaidModels" :key="m.id" :value="m.id">
            {{ m.name }}{{ m.contextWindow ? ' (' + Math.round(m.contextWindow / 1024) + 'K ctx)' : '' }}
          </option>
        </optgroup>
      </select>
    </div>

    <!-- No key warning -->
    <UAlert
      v-if="selectedProvider && !hasKey[selectedProvider]"
      color="warning"
      variant="soft"
      icon="i-heroicons-exclamation-triangle"
      :title="`No API key configured for ${selectedProvider}. Previewing default free models — add a key in Settings to chat.`"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ProviderInfo, ModelInfo } from '../../../composables/useAiChat';

const props = withDefaults(defineProps<{
  providers?: ProviderInfo[];
  models?: ModelInfo[];
  selectedProvider?: string;
  selectedModel?: string;
  hasKey?: Record<string, boolean>;
}>(), {
  providers: () => [],
  models: () => [],
  selectedProvider: '',
  selectedModel: '',
  hasKey: () => ({}),
});

const emit = defineEmits<{
  (e: 'selectProviderEvent', provider: string): void;
  (e: 'selectModelEvent', modelId: string): void;
}>();

const providerIcons: Record<string, string> = {
  gemini: '💎',
  groq: '⚡',
  openrouter: '🌐',
  cloudflare: '☁️',
};

const freeOnly = ref(true);
const modelSearch = ref('');

const freeModels = computed(() => props.models.filter(m => m.isFree));
const paidModels = computed(() => props.models.filter(m => !m.isFree));
const visibleModelsCount = computed(() =>
  freeOnly.value ? freeModels.value.length : props.models.length
);

const matchesSearch = (m: ModelInfo) => {
  const q = modelSearch.value.trim().toLowerCase();
  if (!q) return true;
  return m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q);
};

const filteredFreeModels = computed(() => freeModels.value.filter(matchesSearch));
const filteredPaidModels = computed(() => paidModels.value.filter(matchesSearch));

const onModelChange = (event: Event) => {
  const target = event.target as HTMLSelectElement;
  emit('selectModelEvent', target.value);
};
</script>
