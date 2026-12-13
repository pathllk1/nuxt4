<template>
  <div class="min-h-screen bg-slate-50 p-4 sm:p-6">
    <div class="w-full space-y-6">
      <!-- Light Enterprise Hero Banner -->
      <div class="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-50 via-indigo-50/85 to-sky-50/80 border border-indigo-200/80 px-6 py-7 shadow-xs">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div class="space-y-2 max-w-2xl">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/90 border border-indigo-200 text-[11px] font-bold uppercase tracking-wider text-indigo-700 shadow-2xs">
              <UIcon name="i-lucide-shield-check" class="w-3.5 h-3.5 text-emerald-600" />
              <span>100% Browser-Local • Zero Server Upload • No File Leaves Your Device</span>
            </div>
            <h1 class="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
              <span class="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <UIcon name="i-lucide-file-text" class="w-5 h-5" />
              </span>
              <span>Enterprise PDF Studio</span>
            </h1>
            <p class="text-sm text-slate-600 leading-relaxed">
              Merge invoices, split ledger packets, compress email attachments, convert PDF tables to Excel or Word, overlay company seals, and scrub hidden metadata cleanly in-browser.
            </p>
          </div>

          <div class="w-full lg:w-80 space-y-2">
            <div class="relative">
              <UIcon name="i-lucide-search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Search PDF tools (merge, excel, stamp...)"
                class="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              >
              <button
                v-if="searchQuery"
                type="button"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                @click="searchQuery = ''"
              >
                <UIcon name="i-lucide-x" class="w-3.5 h-3.5" />
              </button>
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500 px-1">
              <span>{{ filteredTools.length }} tools ready</span>
              <span class="font-mono">Max {{ maxFiles }} files / {{ maxMb }} MB each</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Category Filter Tabs -->
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border"
          :class="
            activeCategory === cat.id
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
          "
          @click="activeCategory = cat.id"
        >
          <UIcon :name="cat.icon" class="w-3.5 h-3.5" />
          <span>{{ cat.label }}</span>
          <span
            class="px-1.5 py-0.2 rounded-full text-[10px] font-mono"
            :class="activeCategory === cat.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'"
          >
            {{ categoryCount(cat.id) }}
          </span>
        </button>
      </div>

      <!-- Tool Cards Grid -->
      <div
        v-if="filteredTools.length > 0"
        class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
      >
        <NuxtLink
          v-for="tool in filteredTools"
          :key="tool.id"
          :to="`/pdf/${tool.id}`"
          class="group bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between transition-all duration-150 hover:border-indigo-300 hover:shadow-md shadow-2xs"
        >
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-2">
              <div
                class="w-11 h-11 rounded-xl border flex items-center justify-center transition-transform duration-150 group-hover:scale-105"
                :class="[tool.accentBg, tool.accentText, tool.accentBorder]"
              >
                <UIcon :name="tool.icon" class="w-5 h-5" />
              </div>
              <span
                class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border"
                :class="[tool.accentBg, tool.accentText, tool.accentBorder]"
              >
                {{ tool.badge }}
              </span>
            </div>

            <div>
              <h2 class="text-base font-extrabold text-slate-900 group-hover:text-indigo-700 transition-colors">
                {{ tool.title }}
              </h2>
              <p class="text-[11px] font-semibold text-slate-500 mt-0.5">
                {{ tool.tagline }}
              </p>
            </div>

            <p class="text-xs text-slate-600 leading-relaxed line-clamp-2">
              {{ tool.description }}
            </p>
          </div>

          <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-indigo-600">
            <span class="uppercase tracking-wider text-[10px] text-slate-400">{{ tool.category }}</span>
            <span class="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              Open Tool
              <UIcon name="i-lucide-arrow-right" class="w-3.5 h-3.5" />
            </span>
          </div>
        </NuxtLink>
      </div>

      <div
        v-else
        class="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2"
      >
        <UIcon name="i-lucide-search-x" class="w-8 h-8 text-slate-400 mx-auto" />
        <p class="text-sm font-bold text-slate-800">No PDF tools match "{{ searchQuery }}"</p>
        <UButton size="xs" color="neutral" variant="soft" class="cursor-pointer" @click="searchQuery = ''; activeCategory = 'all'">
          Show All Tools
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useHead } from '#imports';
import {
  MAX_PDF_STUDIO_FILE_BYTES,
  MAX_PDF_STUDIO_FILES,
  PDF_STUDIO_TOOLS,
  type PdfToolCategory,
} from '~~/shared/utils/pdf-studio';

useHead({ title: 'Enterprise PDF Studio' });

const searchQuery = ref('');
const activeCategory = ref<'all' | PdfToolCategory>('all');
const maxFiles = MAX_PDF_STUDIO_FILES;
const maxMb = Math.round(MAX_PDF_STUDIO_FILE_BYTES / (1024 * 1024));

const categories: { id: 'all' | PdfToolCategory; label: string; icon: string }[] = [
  { id: 'all', label: 'All Tools', icon: 'i-lucide-layout-grid' },
  { id: 'organize', label: 'Organize & Edit', icon: 'i-lucide-layers' },
  { id: 'optimize', label: 'Optimize', icon: 'i-lucide-minimize-2' },
  { id: 'convert', label: 'Convert', icon: 'i-lucide-arrow-left-right' },
  { id: 'security', label: 'Security & Stamp', icon: 'i-lucide-shield-check' },
];

function categoryCount(id: 'all' | PdfToolCategory) {
  if (id === 'all') return PDF_STUDIO_TOOLS.length;
  return PDF_STUDIO_TOOLS.filter(t => t.category === id).length;
}

const filteredTools = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return PDF_STUDIO_TOOLS.filter((tool) => {
    if (activeCategory.value !== 'all' && tool.category !== activeCategory.value) return false;
    if (!q) return true;
    return (
      tool.title.toLowerCase().includes(q)
      || tool.tagline.toLowerCase().includes(q)
      || tool.description.toLowerCase().includes(q)
      || tool.id.includes(q)
    );
  });
});
</script>
