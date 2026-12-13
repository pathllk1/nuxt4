<template>
  <div class="space-y-4 select-none">
    <!-- Quick Batch Action Toolbar -->
    <div
      v-if="pages.length > 0"
      class="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xs"
    >
      <div class="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span class="font-bold text-slate-800">{{ pages.length }} Pages</span>
        <span v-if="mode === 'remove'" class="text-rose-600 font-semibold">
          • {{ deletedCount }} marked for removal
        </span>
        <span v-else-if="mode === 'split'" class="text-indigo-600 font-semibold">
          • {{ selectedCount }} selected to extract
        </span>
        <span v-else-if="mode === 'rotate'" class="text-amber-600 font-semibold">
          • Click rotate or use batch actions
        </span>
      </div>

      <!-- Rotate batch actions -->
      <div v-if="mode === 'rotate' || mode === 'organize'" class="flex flex-wrap items-center gap-1.5">
        <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-rotate-ccw" class="cursor-pointer" @click="emit('batchRotate', -90)">
          Rotate All -90°
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-rotate-cw" class="cursor-pointer" @click="emit('batchRotate', 90)">
          Rotate All +90°
        </UButton>
        <UButton size="xs" color="neutral" variant="ghost" class="cursor-pointer" @click="emit('resetPages')">
          Reset
        </UButton>
      </div>

      <!-- Remove / Split batch selection helpers -->
      <div v-else-if="mode === 'remove' || mode === 'split'" class="flex flex-wrap items-center gap-1.5">
        <input
          v-model="quickRange"
          type="text"
          placeholder="e.g. 1-3, 5"
          class="w-28 text-xs px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 font-mono focus:outline-none focus:border-indigo-500"
          @keyup.enter="applyQuickRange"
        >
        <UButton size="xs" color="primary" variant="soft" class="cursor-pointer" @click="applyQuickRange">
          Apply Range
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" class="cursor-pointer" @click="emit('batchFlag', 'odd')">
          Odd
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" class="cursor-pointer" @click="emit('batchFlag', 'even')">
          Even
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" class="cursor-pointer" @click="emit('batchFlag', 'invert')">
          Invert
        </UButton>
        <UButton size="xs" color="neutral" variant="ghost" class="cursor-pointer" @click="emit('batchFlag', 'clear')">
          Clear
        </UButton>
      </div>
    </div>

    <!-- Page Grid with Lazy IntersectionObserver Hooks -->
    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
      <div
        v-for="(page, idx) in pages"
        :key="page.id"
        :ref="el => registerCardEl(el as HTMLElement | null, page.origPageNumber)"
        :draggable="mode === 'organize'"
        class="group relative bg-white border rounded-2xl p-3 flex flex-col justify-between transition-all duration-150 shadow-2xs"
        :class="[
          page.isDeleted ? 'opacity-45 bg-rose-50/70 border-rose-300' : '',
          mode === 'split' && page.isSelected ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/30' : '',
          mode === 'organize' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
          !page.isDeleted && !(mode === 'split' && page.isSelected) ? 'border-slate-200 hover:border-indigo-300 hover:shadow-md' : '',
          draggedIdx === idx ? 'opacity-30 scale-95 border-dashed border-indigo-500' : '',
          dragOverIdx === idx ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : ''
        ]"
        @click="onCardClick(idx)"
        @dragstart="onDragStart($event, idx)"
        @dragover.prevent="onDragOver(idx)"
        @dragleave="onDragLeave(idx)"
        @drop.prevent="onDrop(idx)"
        @dragend="onDragEnd"
      >
        <!-- Controls Bar -->
        <div class="flex items-center justify-between gap-1 mb-2">
          <div v-if="mode === 'organize'" class="flex items-center gap-0.5 bg-slate-100 rounded-md p-0.5 border border-slate-200/70">
            <button
              type="button"
              class="p-0.5 rounded text-slate-600 hover:text-indigo-700 hover:bg-white disabled:opacity-30 cursor-pointer"
              :disabled="idx === 0"
              title="Move Earlier"
              @click.stop="emit('movePage', idx, idx - 1)"
            >
              <UIcon name="i-lucide-chevron-left" class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="p-0.5 rounded text-slate-600 hover:text-indigo-700 hover:bg-white disabled:opacity-30 cursor-pointer"
              :disabled="idx === pages.length - 1"
              title="Move Later"
              @click.stop="emit('movePage', idx, idx + 1)"
            >
              <UIcon name="i-lucide-chevron-right" class="w-3.5 h-3.5" />
            </button>
          </div>
          <span v-else class="text-[10px] font-mono font-bold text-slate-500">
            Page {{ page.origPageNumber }}
          </span>

          <div class="flex items-center gap-0.5 bg-slate-100 rounded-md p-0.5 border border-slate-200/70">
            <button
              v-if="mode === 'organize' || mode === 'rotate'"
              type="button"
              class="p-0.5 rounded text-slate-600 hover:text-amber-600 hover:bg-white cursor-pointer"
              title="Rotate +90°"
              @click.stop="emit('rotatePage', idx)"
            >
              <UIcon name="i-lucide-rotate-cw" class="w-3.5 h-3.5" />
            </button>
            <button
              v-if="mode === 'organize' || mode === 'remove'"
              type="button"
              class="p-0.5 rounded cursor-pointer"
              :class="page.isDeleted ? 'text-emerald-600 bg-white' : 'text-slate-600 hover:text-rose-600 hover:bg-white'"
              :title="page.isDeleted ? 'Restore Page' : 'Remove Page'"
              @click.stop="emit('toggleDelete', idx)"
            >
              <UIcon :name="page.isDeleted ? 'i-lucide-rotate-ccw' : 'i-lucide-trash-2'" class="w-3.5 h-3.5" />
            </button>
            <span
              v-if="mode === 'split'"
              class="px-1.5 py-0.5 rounded text-[10px] font-bold"
              :class="page.isSelected ? 'bg-indigo-600 text-white' : 'text-slate-500'"
            >
              {{ page.isSelected ? 'Selected' : 'Pick' }}
            </span>
          </div>
        </div>

        <!-- Rendered Page Thumbnail -->
        <div class="w-full aspect-[3/4] bg-slate-50 rounded-xl border border-slate-200/80 p-1.5 flex items-center justify-center relative overflow-hidden">
          <div
            v-if="page.thumbnailUrl"
            class="w-full h-full flex items-center justify-center transition-transform duration-200"
            :style="{ transform: `rotate(${page.rotation}deg)` }"
          >
            <img
              :src="page.thumbnailUrl"
              :alt="`Page ${page.origPageNumber}`"
              class="max-h-full max-w-full object-contain rounded shadow-2xs border border-slate-200 bg-white pointer-events-none"
            >
          </div>
          <div v-else class="flex flex-col items-center justify-center text-slate-400 gap-1 animate-pulse">
            <UIcon name="i-lucide-file" class="w-8 h-8" />
            <span class="text-[10px] font-mono">P.{{ page.origPageNumber }}</span>
          </div>

          <div
            v-if="page.isDeleted"
            class="absolute inset-0 bg-rose-500/15 flex items-center justify-center pointer-events-none"
          >
            <span class="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
              Removed
            </span>
          </div>
        </div>

        <div class="pt-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
          <span>Slot #{{ idx + 1 }}</span>
          <span v-if="page.rotation !== 0" class="px-1 rounded bg-amber-50 text-amber-700 border border-amber-200">
            {{ page.rotation }}°
          </span>
          <span v-else>Orig P.{{ page.origPageNumber }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { parsePageRange } from '~~/shared/utils/pdf-studio';

export interface PdfPageItem {
  id: string;
  origPageNumber: number;
  origPageIndex: number;
  rotation: number;
  isDeleted: boolean;
  isSelected?: boolean;
  thumbnailUrl?: string;
}

const props = defineProps<{
  pages: PdfPageItem[];
  mode: 'organize' | 'rotate' | 'remove' | 'split';
}>();

const emit = defineEmits<{
  (e: 'movePage', fromIdx: number, toIdx: number): void;
  (e: 'rotatePage', idx: number): void;
  (e: 'toggleDelete', idx: number): void;
  (e: 'toggleSelect', idx: number): void;
  (e: 'batchRotate', deltaDeg: number): void;
  (e: 'batchFlag', action: 'odd' | 'even' | 'invert' | 'clear'): void;
  (e: 'applyRangeFlag', oneBasedPages: number[]): void;
  (e: 'resetPages'): void;
  (e: 'requestThumbnail', origPageNumber: number): void;
}>();

const draggedIdx = ref<number | null>(null);
const dragOverIdx = ref<number | null>(null);
const quickRange = ref('');

const deletedCount = computed(() => props.pages.filter(p => p.isDeleted).length);
const selectedCount = computed(() => props.pages.filter(p => p.isSelected).length);

const requestedPages = new Set<number>();
const elementPageMap = new WeakMap<Element, number>();
let observer: IntersectionObserver | null = null;

onMounted(() => {
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pg = elementPageMap.get(entry.target);
          if (pg && !requestedPages.has(pg)) {
            requestedPages.add(pg);
            emit('requestThumbnail', pg);
          }
          observer?.unobserve(entry.target);
        }
      },
      { rootMargin: '250px' }
    );
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  requestedPages.clear();
});

function registerCardEl(el: HTMLElement | null, pageNum: number) {
  if (!el) return;
  const pageObj = props.pages.find(p => p.origPageNumber === pageNum);
  if (pageObj?.thumbnailUrl) return;
  if (!observer) {
    if (!requestedPages.has(pageNum)) {
      requestedPages.add(pageNum);
      emit('requestThumbnail', pageNum);
    }
    return;
  }
  elementPageMap.set(el, pageNum);
  observer.observe(el);
}

function applyQuickRange() {
  const indices = parsePageRange(quickRange.value, props.pages.length);
  if (indices.length > 0) {
    emit('applyRangeFlag', indices.map(i => i + 1));
  }
}

function onCardClick(idx: number) {
  if (props.mode === 'rotate') emit('rotatePage', idx);
  else if (props.mode === 'remove') emit('toggleDelete', idx);
  else if (props.mode === 'split') emit('toggleSelect', idx);
}

function onDragStart(e: DragEvent, idx: number) {
  if (props.mode !== 'organize') return;
  draggedIdx.value = idx;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  }
}

function onDragOver(idx: number) {
  if (props.mode !== 'organize' || draggedIdx.value === null || draggedIdx.value === idx) return;
  dragOverIdx.value = idx;
}

function onDragLeave(idx: number) {
  if (dragOverIdx.value === idx) dragOverIdx.value = null;
}

function onDrop(idx: number) {
  if (props.mode === 'organize' && draggedIdx.value !== null && draggedIdx.value !== idx) {
    emit('movePage', draggedIdx.value, idx);
  }
  draggedIdx.value = null;
  dragOverIdx.value = null;
}

function onDragEnd() {
  draggedIdx.value = null;
  dragOverIdx.value = null;
}
</script>
