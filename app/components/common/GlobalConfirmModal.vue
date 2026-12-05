<template>
  <UModal
    :open="state.open"
    :dismissible="!state.loading"
    :ui="{
      content: 'w-full sm:max-w-md z-[120]',
      overlay: 'z-[115] backdrop-blur-xs',
    }"
    @update:open="onOpenChange"
  >
    <template #content>
      <div v-if="opts" class="p-5 space-y-4 bg-white dark:bg-zinc-900 rounded-2xl">
        <!-- Header -->
        <div class="flex items-start gap-3">
          <div
            class="p-2.5 rounded-2xl border shrink-0 flex items-center justify-center"
            :class="iconBoxClass"
          >
            <UIcon :name="resolvedIcon" class="w-5 h-5" />
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="text-base font-bold text-gray-900 dark:text-white leading-snug">
              {{ opts.title }}
            </h3>
            <p class="text-xs text-gray-600 dark:text-zinc-300 mt-1 whitespace-pre-line leading-relaxed">
              {{ opts.message }}
            </p>
          </div>
        </div>

        <!-- Optional structured key-value details -->
        <div
          v-if="opts.details && opts.details.length > 0"
          class="p-3 bg-gray-50 dark:bg-zinc-800/60 rounded-xl border border-gray-200/70 dark:border-zinc-700/70 text-xs space-y-1.5"
        >
          <div
            v-for="(item, idx) in opts.details"
            :key="idx"
            class="flex justify-between gap-3"
          >
            <span class="text-gray-500 dark:text-zinc-400 shrink-0">{{ item.label }}:</span>
            <span
              class="text-right font-semibold truncate"
              :class="item.highlight ? 'text-rose-600 dark:text-rose-400 font-mono font-bold' : 'text-gray-900 dark:text-zinc-100'"
            >
              {{ item.value }}
            </span>
          </div>
        </div>

        <!-- Optional preview quote -->
        <div
          v-if="opts.previewText"
          class="bg-gray-50 dark:bg-zinc-800/60 p-3 rounded-xl border border-gray-200/70 dark:border-zinc-700/70 text-xs text-gray-600 dark:text-zinc-300 italic line-clamp-3"
        >
          "{{ opts.previewText }}"
        </div>

        <!-- Optional warning callout -->
        <p
          v-if="opts.warningText"
          class="text-[11px] font-semibold leading-relaxed px-3 py-2 rounded-xl border"
          :class="warningBoxClass"
        >
          {{ opts.warningText }}
        </p>

        <!-- Optional reason / note textarea -->
        <div v-if="opts.input" class="space-y-1.5">
          <label class="block text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-zinc-300">
            {{ opts.input.label }}
            <span v-if="opts.input.required" class="text-rose-500">*</span>
          </label>
          <textarea
            v-model="mutableState.inputValue"
            :rows="opts.input.rows || 3"
            :placeholder="opts.input.placeholder || 'Enter details...'"
            :disabled="state.loading"
            class="w-full px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          />
        </div>

        <!-- Optional typed phrase guard -->
        <div v-if="opts.requireText" class="space-y-1.5">
          <p class="text-xs text-gray-600 dark:text-zinc-300">
            Type
            <code class="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-zinc-800 text-rose-600 dark:text-rose-400 font-mono font-bold select-all">
              {{ opts.requireText }}
            </code>
            to confirm:
          </p>
          <UInput
            v-model="mutableState.typedConfirm"
            :placeholder="opts.requireText"
            :disabled="state.loading"
            size="sm"
            class="w-full font-mono"
          />
        </div>

        <!-- Async onConfirm error banner -->
        <UAlert
          v-if="state.error"
          color="error"
          variant="soft"
          icon="i-heroicons-exclamation-circle"
          :title="state.error"
        />

        <!-- Actions -->
        <div class="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            :label="opts.cancelLabel"
            :disabled="state.loading"
            class="cursor-pointer"
            @click="handleConfirmCancel"
          />
          <UButton
            :color="confirmButtonColor"
            variant="solid"
            size="sm"
            :label="opts.confirmLabel"
            :loading="state.loading"
            :disabled="!submitEnabled"
            class="cursor-pointer font-semibold"
            @click="handleConfirmAccept"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  useConfirm,
  canSubmitConfirm,
  handleConfirmAccept,
  handleConfirmCancel,
  type ConfirmVariant,
} from '../../composables/useConfirm';

const { state, mutableState } = useConfirm();

const opts = computed(() => state.options);
const submitEnabled = computed(() => canSubmitConfirm());

const variant = computed<ConfirmVariant>(() => opts.value?.variant || 'danger');

const resolvedIcon = computed(() => {
  if (opts.value?.icon) return opts.value.icon;
  switch (variant.value) {
    case 'danger':
      return 'i-heroicons-exclamation-triangle';
    case 'warning':
      return 'i-heroicons-exclamation-circle';
    case 'info':
    case 'primary':
    default:
      return 'i-heroicons-information-circle';
  }
});

const iconBoxClass = computed(() => {
  switch (variant.value) {
    case 'danger':
      return 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/50';
    case 'warning':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-900/50';
    case 'info':
      return 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-900/50';
    case 'primary':
    default:
      return 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-900/50';
  }
});

const warningBoxClass = computed(() => {
  switch (variant.value) {
    case 'danger':
      return 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-900/40';
    case 'warning':
      return 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-900/40';
    default:
      return 'bg-sky-50/70 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-900/40';
  }
});

const confirmButtonColor = computed(() => {
  switch (variant.value) {
    case 'danger':
      return 'error';
    case 'warning':
      return 'warning';
    case 'info':
    case 'primary':
    default:
      return 'primary';
  }
});

const onOpenChange = (val: boolean) => {
  if (!val) {
    handleConfirmCancel();
  }
};
</script>
