<template>
  <div class="relative select-none">
    <div
      v-if="files.length > 0"
      class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4"
    >
      <div
        v-for="(doc, idx) in files"
        :key="doc.id"
        draggable="true"
        class="group relative bg-white border rounded-2xl p-3.5 flex flex-col justify-between transition-all duration-150 shadow-2xs cursor-grab active:cursor-grabbing"
        :class="[
          draggedIndex === idx ? 'opacity-35 scale-95 border-dashed border-indigo-500' : 'border-slate-200 hover:border-indigo-300 hover:shadow-md',
          dragOverIndex === idx ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/40' : ''
        ]"
        @dragstart="onDragStart($event, idx)"
        @dragover.prevent="onDragOver($event, idx)"
        @dragleave="onDragLeave(idx)"
        @drop.prevent="onDropCard($event, idx)"
        @dragend="onDragEnd"
      >
        <!-- Top Overlay Controls -->
        <div class="flex items-center justify-between gap-1 mb-2">
          <div class="flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5 border border-slate-200/80">
            <button
              type="button"
              class="p-1 rounded text-slate-600 hover:text-indigo-700 hover:bg-white disabled:opacity-30 transition-colors cursor-pointer"
              :disabled="idx === 0"
              title="Move Left"
              @click.stop="emit('moveFile', idx, idx - 1)"
            >
              <UIcon name="i-lucide-chevron-left" class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="p-1 rounded text-slate-600 hover:text-indigo-700 hover:bg-white disabled:opacity-30 transition-colors cursor-pointer"
              :disabled="idx === files.length - 1"
              title="Move Right"
              @click.stop="emit('moveFile', idx, idx + 1)"
            >
              <UIcon name="i-lucide-chevron-right" class="w-3.5 h-3.5" />
            </button>
          </div>

          <div class="flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5 border border-slate-200/80">
            <button
              type="button"
              class="p-1 rounded text-slate-600 hover:text-amber-600 hover:bg-white transition-colors cursor-pointer"
              title="Rotate 90°"
              @click.stop="emit('rotateFile', idx)"
            >
              <UIcon name="i-lucide-rotate-cw" class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="p-1 rounded text-slate-600 hover:text-rose-600 hover:bg-white transition-colors cursor-pointer"
              title="Remove File"
              @click.stop="emit('removeFile', idx)"
            >
              <UIcon name="i-lucide-x" class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <!-- Preview Sheet -->
        <div class="w-full aspect-[3/4] bg-slate-50 rounded-xl border border-slate-200/80 p-2 flex items-center justify-center relative overflow-hidden">
          <div
            v-if="doc.thumbnailUrl"
            class="w-full h-full flex items-center justify-center transition-transform duration-200"
            :style="{ transform: `rotate(${doc.rotation}deg)` }"
          >
            <img
              :src="doc.thumbnailUrl"
              :alt="doc.name"
              class="max-h-full max-w-full object-contain rounded shadow-xs border border-slate-200 bg-white pointer-events-none"
            >
          </div>

          <div
            v-else-if="doc.isLoadingThumbnail"
            class="w-full h-full flex flex-col items-center justify-center text-slate-400 space-y-2 animate-pulse"
          >
            <UIcon name="i-lucide-file-text" class="w-10 h-10" />
            <span class="text-[10px] font-mono">Rendering...</span>
          </div>

          <div v-else class="flex flex-col items-center justify-center text-slate-400 gap-1">
            <UIcon name="i-lucide-file-text" class="w-10 h-10 text-rose-400" />
            <span class="text-[10px] font-mono">PDF Ready</span>
          </div>

          <div class="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono bg-indigo-600 text-white shadow-2xs">
            #{{ idx + 1 }}
          </div>
          <div
            v-if="doc.numPages > 0"
            class="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-white/95 text-slate-700 border border-slate-200 shadow-2xs"
          >
            {{ doc.numPages }} pg
          </div>
        </div>

        <!-- Name & Size -->
        <div class="pt-2.5 text-center">
          <div class="text-xs font-bold text-slate-800 truncate" :title="doc.name">
            {{ doc.name }}
          </div>
          <div class="text-[10px] text-slate-500 font-mono mt-0.5 flex items-center justify-center gap-1.5">
            <span>{{ doc.sizeFormatted }}</span>
            <span v-if="doc.rotation !== 0" class="px-1 rounded bg-amber-50 text-amber-700 border border-amber-200">
              {{ doc.rotation }}°
            </span>
          </div>
        </div>
      </div>

      <!-- Add More Tile -->
      <label
        class="border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all min-h-[220px] text-center group"
        :class="
          isAddDragging
            ? 'border-indigo-500 bg-indigo-50 scale-[1.01]'
            : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/40'
        "
        @dragenter.prevent="onAddEnter"
        @dragover.prevent="onAddOver"
        @dragleave.prevent="onAddLeave"
        @drop.prevent="onAddDrop"
      >
        <input
          type="file"
          class="hidden"
          multiple
          :accept="accept || '.pdf,application/pdf'"
          @change="handleInput"
        >
        <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-500 group-hover:text-indigo-600 group-hover:border-indigo-200 transition-colors">
          <UIcon name="i-lucide-plus" class="w-5 h-5" />
        </div>
        <span class="text-xs font-bold text-slate-700 group-hover:text-indigo-700">
          {{ isAddDragging ? 'Drop to add files' : 'Add More Files' }}
        </span>
        <span class="text-[10px] text-slate-500">Click or drop here</span>
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { filterAcceptedFiles, isExternalFileDragEvent } from '~/utils/pdf-files';

export interface PdfFileItem {
  id: string;
  file: File;
  name: string;
  sizeFormatted: string;
  numPages: number;
  rotation: number;
  thumbnailUrl?: string;
  isLoadingThumbnail?: boolean;
}

const props = defineProps<{
  files: PdfFileItem[];
  accept?: string;
}>();

const emit = defineEmits<{
  (e: 'moveFile', fromIdx: number, toIdx: number): void;
  (e: 'removeFile', idx: number): void;
  (e: 'rotateFile', idx: number): void;
  (e: 'addFiles', files: File[]): void;
  (e: 'filesRejected', count: number): void;
}>();

const draggedIndex = ref<number | null>(null);
const dragOverIndex = ref<number | null>(null);
const isAddDragging = ref(false);
let addDragCount = 0;

function onDragStart(e: DragEvent, idx: number) {
  draggedIndex.value = idx;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  }
}

function onDragOver(e: DragEvent, idx: number) {
  if (isExternalFileDragEvent(e)) return;
  if (draggedIndex.value === null || draggedIndex.value === idx) return;
  dragOverIndex.value = idx;
}

function onDragLeave(idx: number) {
  if (dragOverIndex.value === idx) dragOverIndex.value = null;
}

function onDropCard(e: DragEvent, targetIdx: number) {
  if (isExternalFileDragEvent(e) && e.dataTransfer?.files?.length) {
    draggedIndex.value = null;
    dragOverIndex.value = null;
    const { accepted, rejected } = filterAcceptedFiles(e.dataTransfer.files, props.accept || '.pdf,application/pdf');
    if (rejected.length > 0) emit('filesRejected', rejected.length);
    if (accepted.length > 0) emit('addFiles', accepted);
    return;
  }
  if (draggedIndex.value !== null && draggedIndex.value !== targetIdx) {
    emit('moveFile', draggedIndex.value, targetIdx);
  }
  draggedIndex.value = null;
  dragOverIndex.value = null;
}

function onDragEnd() {
  draggedIndex.value = null;
  dragOverIndex.value = null;
}

function onAddEnter(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  addDragCount++;
  isAddDragging.value = true;
}

function onAddOver(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  isAddDragging.value = true;
}

function onAddLeave(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  addDragCount = Math.max(0, addDragCount - 1);
  if (addDragCount === 0) isAddDragging.value = false;
}

function onAddDrop(e: DragEvent) {
  addDragCount = 0;
  isAddDragging.value = false;
  if (e.dataTransfer?.files?.length) {
    const { accepted, rejected } = filterAcceptedFiles(e.dataTransfer.files, props.accept || '.pdf,application/pdf');
    if (rejected.length > 0) emit('filesRejected', rejected.length);
    if (accepted.length > 0) emit('addFiles', accepted);
  }
}

function handleInput(e: Event) {
  const input = e.target as HTMLInputElement | null;
  if (input?.files?.length) {
    const { accepted, rejected } = filterAcceptedFiles(input.files, props.accept || '.pdf,application/pdf');
    if (rejected.length > 0) emit('filesRejected', rejected.length);
    if (accepted.length > 0) emit('addFiles', accepted);
    input.value = '';
  }
}
</script>
