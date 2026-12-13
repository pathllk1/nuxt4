<template>
  <div class="sticky bottom-3 z-30 mt-6">
    <div class="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-lg px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
      <div class="flex items-center gap-3 w-full sm:w-auto">
        <div class="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
          <UIcon :name="icon || 'i-lucide-sparkles'" class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="text-sm font-bold text-slate-900 truncate">{{ summaryTitle }}</div>
          <div class="text-xs text-slate-500 truncate">{{ summarySubtitle }}</div>
        </div>
      </div>

      <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
        <UButton
          v-if="!isProcessing"
          color="neutral"
          variant="soft"
          icon="i-lucide-rotate-ccw"
          class="cursor-pointer"
          @click="emit('reset')"
        >
          Clear
        </UButton>
        <UButton
          color="primary"
          variant="solid"
          size="md"
          :icon="actionIcon || 'i-lucide-download'"
          :loading="isProcessing"
          :disabled="disabled || isProcessing"
          class="font-bold cursor-pointer shadow-xs"
          @click="emit('execute')"
        >
          {{ isProcessing ? 'Processing...' : actionLabel }}
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  summaryTitle: string;
  summarySubtitle: string;
  actionLabel: string;
  actionIcon?: string;
  icon?: string;
  isProcessing?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'execute'): void;
  (e: 'reset'): void;
}>();
</script>
