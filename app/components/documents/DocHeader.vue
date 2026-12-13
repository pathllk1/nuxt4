<template>
  <div class="relative overflow-hidden rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 px-6 py-4 text-white shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
    <div class="absolute right-0 bottom-0 w-32 h-32 bg-white/10 rounded-full blur-xl pointer-events-none"></div>
    <div class="absolute left-1/4 top-0 w-16 h-16 bg-teal-300/20 rounded-full blur-lg pointer-events-none"></div>

    <div class="relative z-10 space-y-0.5">
      <h1 class="text-xl font-bold tracking-tight flex items-center gap-2">
        <UIcon name="i-lucide-folder-kanban" class="w-5 h-5 text-white" />
        <span>Work Orders &amp; Document Registry</span>
      </h1>
      <p class="text-xs text-emerald-50/90 font-medium">
        Track Client &amp; Subcontractor Work Orders, variations, running bills, payments, balances, and expiry alerts
      </p>
    </div>

    <div class="relative z-10 flex items-center gap-2 flex-wrap">
      <NuxtLink to="/pdf">
        <UButton
          icon="i-lucide-file-cog"
          size="xs"
          color="neutral"
          variant="solid"
          class="bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold px-3 py-2 cursor-pointer transition shadow-xs"
        >
          PDF Studio
        </UButton>
      </NuxtLink>
      <UButton
        @click="$emit('telegram')"
        icon="i-lucide-send"
        size="xs"
        color="neutral"
        variant="solid"
        class="bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold px-3 py-2 cursor-pointer transition shadow-xs"
      >
        Telegram Alerts
      </UButton>
      <UButton
        @click="$emit('add')"
        icon="i-lucide-plus"
        size="xs"
        color="neutral"
        variant="solid"
        class="bg-white/20 hover:bg-white/30 text-white border border-white/30 font-bold px-4 py-2 cursor-pointer transition shadow-xs"
      >
        Add Work Order / Doc
      </UButton>
    </div>
  </div>
</template>

<script setup lang="ts">
defineEmits<{
  (e: 'add'): void
  (e: 'telegram'): void
}>()
</script>
