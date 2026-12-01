<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import {
  closeGstinCaptchaModal,
  gstinCaptchaState,
  refreshGstinCaptcha,
  submitGstinCaptcha,
} from '@/composables/useGstinLookup';

const captchaInput = ref('');
const inputRef = ref<HTMLInputElement | null>(null);

watch(
  () => gstinCaptchaState.value.open,
  (open) => {
    if (open) {
      captchaInput.value = '';
      nextTick(() => {
        setTimeout(() => {
          inputRef.value?.focus();
        }, 60);
      });
    }
  },
  { immediate: true }
);

const onRefresh = async () => {
  captchaInput.value = '';
  await refreshGstinCaptcha();
  nextTick(() => inputRef.value?.focus());
};

const onSubmit = async () => {
  const ok = await submitGstinCaptcha(captchaInput.value);
  if (!ok) {
    captchaInput.value = '';
    nextTick(() => inputRef.value?.focus());
  }
};
</script>

<template>
  <UModal
    :open="gstinCaptchaState.open"
    title="Live GST Portal Verification"
    :description="`Verify GSTIN ${gstinCaptchaState.gstin} via services.gst.gov.in (cached for future lookups)`"
    :ui="{ overlay: 'z-[120]', content: 'sm:max-w-md z-[130]' }"
    @update:open="(val: boolean) => { if (!val) closeGstinCaptchaModal(null); }"
  >
    <template #body>
      <div class="space-y-3.5 text-xs text-slate-700 dark:text-zinc-300">
        <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 flex items-center justify-between">
          <div>
            <span class="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">Target GSTIN</span>
            <span class="font-mono font-bold text-sm text-slate-900 dark:text-white">{{ gstinCaptchaState.gstin }}</span>
          </div>
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold">
            <UIcon name="i-heroicons-shield-check" class="w-3.5 h-3.5" />
            Official GSTN
          </span>
        </div>

        <div class="p-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex items-center justify-between gap-3">
          <div class="flex-1 flex items-center justify-center min-h-[56px] bg-slate-100 dark:bg-zinc-800 rounded-lg border border-slate-200 dark:border-zinc-700 overflow-hidden">
            <span v-if="gstinCaptchaState.isLoadingCaptcha" class="text-xs text-slate-500 font-mono">
              Loading CAPTCHA...
            </span>
            <img
              v-else-if="gstinCaptchaState.image"
              :src="gstinCaptchaState.image"
              alt="GST Portal CAPTCHA"
              class="h-12 object-contain select-none"
            />
            <span v-else class="text-xs text-rose-600 font-medium">CAPTCHA unavailable</span>
          </div>

          <UButton
            type="button"
            size="xs"
            color="neutral"
            variant="outline"
            :disabled="gstinCaptchaState.isLoadingCaptcha || gstinCaptchaState.isVerifying"
            @click="onRefresh"
            title="Refresh CAPTCHA"
          >
            <UIcon
              name="i-heroicons-arrow-path"
              class="w-3.5 h-3.5 mr-1"
              :class="gstinCaptchaState.isLoadingCaptcha ? 'animate-spin' : ''"
            />
            Refresh
          </UButton>
        </div>

        <form @submit.prevent="onSubmit" class="space-y-2.5">
          <label class="block text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">
            Enter CAPTCHA Characters
          </label>
          <input
            ref="inputRef"
            v-model="captchaInput"
            type="text"
            autocomplete="off"
            placeholder="Type code shown in image..."
            :disabled="gstinCaptchaState.isVerifying"
            @keydown.enter.prevent.stop="onSubmit"
            class="w-full px-3 py-2 text-sm font-mono font-bold tracking-widest border border-slate-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
          />

          <div
            v-if="gstinCaptchaState.error"
            class="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-1.5"
          >
            <UIcon name="i-heroicons-exclamation-circle" class="w-4 h-4 shrink-0" />
            <span>{{ gstinCaptchaState.error }}</span>
          </div>

          <div class="pt-1 flex items-center justify-between gap-2">
            <span class="text-[10px] font-mono text-slate-400 dark:text-zinc-500">Enter Verify · Esc Cancel</span>
            <div class="flex items-center gap-2">
              <UButton
                type="button"
                size="xs"
                color="neutral"
                variant="outline"
                @click="closeGstinCaptchaModal(null)"
              >
                Cancel
              </UButton>
              <UButton
                type="submit"
                size="xs"
                color="primary"
                :loading="gstinCaptchaState.isVerifying"
                :disabled="gstinCaptchaState.isLoadingCaptcha || !gstinCaptchaState.captchaToken"
              >
                <UIcon name="i-heroicons-check-circle" class="w-3.5 h-3.5 mr-1" />
                Verify &amp; Cache
              </UButton>
            </div>
          </div>
        </form>
      </div>
    </template>
  </UModal>
</template>
