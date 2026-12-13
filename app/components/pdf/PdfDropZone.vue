<template>
  <div
    class="relative rounded-2xl border-2 border-dashed transition-all duration-200 p-8 sm:p-12 text-center select-none cursor-pointer group"
    :class="
      isDragging
        ? 'border-indigo-500 bg-indigo-50/80 scale-[1.01] shadow-lg'
        : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/30 shadow-xs'
    "
    @click="triggerPick"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input
      ref="inputEl"
      type="file"
      class="hidden"
      :accept="accept || '.pdf,application/pdf'"
      :multiple="multiple"
      @change="onFileChange"
    >

    <div class="mx-auto max-w-md space-y-4 pointer-events-none">
      <div
        class="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center transition-transform duration-200 border"
        :class="
          isDragging
            ? 'bg-indigo-600 text-white border-indigo-500 scale-110 shadow-md'
            : 'bg-indigo-50 text-indigo-600 border-indigo-200/80 group-hover:scale-105'
        "
      >
        <UIcon :name="isDragging ? 'i-lucide-download' : 'i-lucide-upload-cloud'" class="w-8 h-8" />
      </div>

      <div class="space-y-1.5">
        <p class="text-lg font-extrabold text-slate-900">
          {{ isDragging ? 'Release to load files into workspace' : (title || 'Drop PDF or image files here') }}
        </p>
        <p class="text-xs text-slate-500">
          {{ subtitle || (multiple ? 'Select up to 50 files • 100% browser-local processing' : 'Single file workspace • Verified magic-header validation') }}
        </p>
      </div>

      <div class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold shadow-xs group-hover:bg-indigo-700 transition-colors">
        <UIcon name="i-lucide-folder-open" class="w-4 h-4" />
        <span>Browse Local Files</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { filterAcceptedFiles, isExternalFileDragEvent } from '~/utils/pdf-files';

const props = defineProps<{
  accept?: string;
  multiple?: boolean;
  title?: string;
  subtitle?: string;
}>();

const emit = defineEmits<{
  (e: 'files-selected', files: File[]): void;
  (e: 'files-rejected', count: number): void;
}>();

const inputEl = ref<HTMLInputElement | null>(null);
const isDragging = ref(false);
let dragCounter = 0;

function triggerPick() {
  inputEl.value?.click();
}

function handleRawFiles(raw: FileList | File[]) {
  const { accepted, rejected } = filterAcceptedFiles(raw, props.accept || '.pdf,application/pdf');
  if (rejected.length > 0) emit('files-rejected', rejected.length);
  if (accepted.length > 0) {
    emit('files-selected', props.multiple ? accepted : accepted.slice(0, 1));
  }
}

function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement | null;
  if (target?.files && target.files.length > 0) {
    handleRawFiles(target.files);
    target.value = '';
  }
}

function onDragEnter(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  dragCounter++;
  isDragging.value = true;
}

function onDragOver(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  isDragging.value = true;
}

function onDragLeave(e: DragEvent) {
  if (!isExternalFileDragEvent(e)) return;
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) isDragging.value = false;
}

function onDrop(e: DragEvent) {
  dragCounter = 0;
  isDragging.value = false;
  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
    handleRawFiles(e.dataTransfer.files);
  }
}
</script>
