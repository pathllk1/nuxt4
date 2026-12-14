<template>
  <div class="min-h-screen bg-slate-50 p-4 sm:p-6 pb-20">
    <div class="w-full space-y-5">
      <!-- Top Breadcrumb & Tool Header (Light Theme) -->
      <div class="bg-white border border-slate-200 rounded-2xl px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <NuxtLink
            to="/pdf"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold transition-colors shrink-0"
          >
            <UIcon name="i-lucide-arrow-left" class="w-3.5 h-3.5" />
            All PDF Tools
          </NuxtLink>

          <div
            v-if="toolMeta"
            class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            :class="[toolMeta.accentBg, toolMeta.accentText, toolMeta.accentBorder]"
          >
            <UIcon :name="toolMeta.icon" class="w-5 h-5" />
          </div>

          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-lg sm:text-xl font-black text-slate-900 truncate">
                {{ toolMeta?.title || 'Unknown Tool' }}
              </h1>
              <span
                v-if="toolMeta"
                class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                :class="[toolMeta.accentBg, toolMeta.accentText, toolMeta.accentBorder]"
              >
                {{ toolMeta.badge }}
              </span>
            </div>
            <p class="text-xs text-slate-500 truncate">
              {{ toolMeta?.description }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
            <UIcon name="i-lucide-lock" class="w-3 h-3" />
            Local Processing
          </span>
          <UButton
            v-if="hasLoadedFiles"
            size="xs"
            color="neutral"
            variant="soft"
            icon="i-lucide-rotate-ccw"
            class="cursor-pointer"
            @click="resetAll"
          >
            Reset
          </UButton>
        </div>
      </div>

      <!-- Unknown Tool Fallback -->
      <div v-if="!toolMeta" class="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
        <UIcon name="i-lucide-alert-circle" class="w-10 h-10 text-amber-500 mx-auto" />
        <h2 class="text-lg font-bold text-slate-900">PDF Tool Not Found</h2>
        <NuxtLink to="/pdf" class="inline-block px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">
          Return to PDF Studio
        </NuxtLink>
      </div>

      <template v-else>
        <!-- Initial Dropzone -->
        <PdfDropZone
          v-if="!hasLoadedFiles"
          :accept="toolMeta.accept"
          :multiple="toolMeta.allowMultiple"
          :title="`Drop files for ${toolMeta.title}`"
          :subtitle="toolMeta.allowMultiple ? 'Upload 1 to 50 files • Drag cards afterward to reorder' : 'Select one PDF document • Validated strictly via file magic header'"
          @files-selected="handleFilesAdded"
          @files-rejected="onFilesRejected"
        />

        <!-- Active Workbench -->
        <div v-else class="space-y-5">
          <!-- Progress Strip -->
          <div v-if="engine.isProcessing.value" class="bg-white border border-indigo-200 rounded-2xl p-4 shadow-2xs space-y-2">
            <div class="flex items-center justify-between text-xs font-bold text-indigo-800">
              <span class="flex items-center gap-2">
                <UIcon name="i-lucide-loader-2" class="w-4 h-4 animate-spin" />
                {{ engine.statusMessage.value || 'Working...' }}
              </span>
              <span class="font-mono">{{ engine.progressPercent.value }}%</span>
            </div>
            <div class="w-full h-2 rounded-full bg-indigo-100 overflow-hidden">
              <div
                class="h-full bg-indigo-600 transition-all duration-200"
                :style="{ width: `${engine.progressPercent.value}%` }"
              />
            </div>
          </div>

          <!-- Single-File Header Strip -->
          <div
            v-if="!toolMeta.allowMultiple && singleFileItem"
            class="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-11 h-14 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  v-if="singleFileItem.thumbnailUrl"
                  :src="singleFileItem.thumbnailUrl"
                  :alt="singleFileItem.name"
                  class="w-full h-full object-cover"
                >
                <UIcon v-else name="i-lucide-file-text" class="w-5 h-5 text-rose-500" />
              </div>
              <div class="min-w-0">
                <p class="text-sm font-bold text-slate-900 truncate">{{ singleFileItem.name }}</p>
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono mt-0.5">
                  <span>{{ singleFileItem.sizeFormatted }}</span>
                  <span>•</span>
                  <span>{{ singleFileItem.numPages }} pages</span>
                </div>
              </div>
            </div>

            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold cursor-pointer transition-colors shrink-0">
              <UIcon name="i-lucide-refresh-cw" class="w-3.5 h-3.5" />
              <span>Replace File</span>
              <input
                type="file"
                class="hidden"
                :accept="toolMeta.accept"
                @change="onReplaceSingleFile"
              >
            </label>
          </div>

          <!-- Tool-Specific Option Panels -->
          <!-- 1. MERGE & IMAGES-TO-PDF -->
          <template v-if="toolId === 'merge' || toolId === 'images-to-pdf'">
            <div
              v-if="toolId === 'images-to-pdf'"
              class="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Page Size Preset</label>
                <select v-model="imagesOptions.pagePreset" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                  <option value="a4-portrait">A4 Portrait (Standard ERP / Print)</option>
                  <option value="a4-landscape">A4 Landscape</option>
                  <option value="letter">US Letter</option>
                  <option value="original">Match Each Image's Original Dimensions</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Page Margin</label>
                <select v-model="imagesOptions.margin" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                  <option value="compact">Compact Margin (16 pt)</option>
                  <option value="standard">Standard Margin (36 pt)</option>
                  <option value="none">Edge-to-Edge (0 pt)</option>
                </select>
              </div>
            </div>

            <PdfFileCardGrid
              :files="fileItems"
              :accept="toolMeta.accept"
              @move-file="moveFile"
              @remove-file="removeFile"
              @rotate-file="rotateFile"
              @add-files="handleFilesAdded"
              @files-rejected="onFilesRejected"
            />
          </template>

          <!-- 2. ORGANIZE / ROTATE / REMOVE-PAGES -->
          <template v-else-if="toolId === 'organize' || toolId === 'rotate' || toolId === 'remove-pages'">
            <PdfPageGrid
              :key="`grid_${singleFileItem?.id || 'empty'}_${toolId}`"
              :pages="pageItems"
              :mode="toolId === 'remove-pages' ? 'remove' : toolId === 'rotate' ? 'rotate' : 'organize'"
              @move-page="movePage"
              @rotate-page="rotatePage"
              @toggle-delete="toggleDeletePage"
              @batch-rotate="batchRotatePages"
              @batch-flag="batchFlagPages"
              @apply-range-flag="applyRangeDeletePages"
              @reset-pages="resetPageOps"
              @request-thumbnail="enqueueThumbnail"
            />
          </template>

          <!-- 3. SPLIT PDF -->
          <template v-else-if="toolId === 'split'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  class="p-3.5 rounded-xl border text-left transition-all cursor-pointer"
                  :class="splitOptions.mode === 'ranges_single' ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-400' : 'bg-slate-50 border-slate-200 hover:border-slate-300'"
                  @click="splitOptions.mode = 'ranges_single'"
                >
                  <div class="text-xs font-bold text-slate-900">Extract Page Range (Single PDF)</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Type ranges like 1-3, 6, 9-11</div>
                </button>
                <button
                  type="button"
                  class="p-3.5 rounded-xl border text-left transition-all cursor-pointer"
                  :class="splitOptions.mode === 'visual_single' ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-400' : 'bg-slate-50 border-slate-200 hover:border-slate-300'"
                  @click="splitOptions.mode = 'visual_single'"
                >
                  <div class="text-xs font-bold text-slate-900">Visual Click Picker</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Click exact pages below to extract</div>
                </button>
                <button
                  type="button"
                  class="p-3.5 rounded-xl border text-left transition-all cursor-pointer"
                  :class="splitOptions.mode === 'every_n_zip' ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-400' : 'bg-slate-50 border-slate-200 hover:border-slate-300'"
                  @click="splitOptions.mode = 'every_n_zip'"
                >
                  <div class="text-xs font-bold text-slate-900">Burst / Every N Pages (.ZIP)</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Export separate PDFs bundled into ZIP</div>
                </button>
              </div>

              <div v-if="splitOptions.mode === 'ranges_single'" class="max-w-md space-y-1.5">
                <label class="block text-xs font-bold text-slate-700">Pages to Extract</label>
                <input
                  v-model="splitOptions.rangeStr"
                  type="text"
                  placeholder="e.g. 1-3, 5"
                  class="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 bg-white text-slate-900"
                >
              </div>

              <div v-else-if="splitOptions.mode === 'every_n_zip'" class="max-w-xs space-y-1.5">
                <label class="block text-xs font-bold text-slate-700">Pages Per Split File</label>
                <input
                  v-model.number="splitOptions.everyN"
                  type="number"
                  min="1"
                  :max="Math.max(1, singleFileItem?.numPages || 100)"
                  class="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 bg-white text-slate-900"
                >
              </div>
            </div>

            <PdfPageGrid
              v-if="splitOptions.mode === 'visual_single'"
              :key="`split_${singleFileItem?.id || 'empty'}`"
              :pages="pageItems"
              mode="split"
              @toggle-select="toggleSelectPage"
              @batch-flag="batchFlagSplitSelection"
              @apply-range-flag="applyRangeSelectPages"
              @request-thumbnail="enqueueThumbnail"
            />
          </template>

          <!-- 4. COMPRESS PDF -->
          <template v-else-if="toolId === 'compress'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="text-xs font-bold text-slate-700 uppercase tracking-wider">Compression Tier</div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  v-for="tier in compressionTiers"
                  :key="tier.id"
                  type="button"
                  class="p-4 rounded-xl border text-left transition-all cursor-pointer"
                  :class="compressLevel === tier.id ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500' : 'bg-slate-50 border-slate-200 hover:border-slate-300'"
                  @click="compressLevel = tier.id"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-extrabold text-slate-900">{{ tier.label }}</span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-white border border-slate-200 text-slate-600">
                      {{ tier.badge }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-600 mt-1">{{ tier.desc }}</p>
                </button>
              </div>

              <div v-if="compressionStats" class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] font-bold text-slate-500 uppercase">Original Size</div>
                  <div class="text-lg font-black text-slate-900 font-mono">{{ engine.formatBytes(compressionStats.originalSize) }}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div class="text-[11px] font-bold text-emerald-700 uppercase">Compressed Size</div>
                  <div class="text-lg font-black text-emerald-800 font-mono">{{ engine.formatBytes(compressionStats.compressedSize) }}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <div class="text-[11px] font-bold text-indigo-700 uppercase">Saved</div>
                  <div class="text-lg font-black text-indigo-800 font-mono">
                    {{ compressionStats.savedPercentage }}% ({{ engine.formatBytes(compressionStats.savedBytes) }})
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- 5. PDF TO EXCEL -->
          <template v-else-if="toolId === 'pdf-to-excel'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Export Format</label>
                  <select v-model="excelOptions.format" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                    <option value="xlsx">Excel Workbook (.xlsx)</option>
                    <option value="csv">Safe UTF-8 CSV (.csv)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Worksheet Grouping</label>
                  <select v-model="excelOptions.sheetMode" :disabled="excelOptions.format === 'csv'" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 disabled:opacity-50">
                    <option value="multi_sheet">Separate Sheet Per Page</option>
                    <option value="single_sheet">Consolidated Single Sheet</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Scanned PDF OCR</label>
                  <select v-model="excelOptions.ocrMode" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                    <option value="auto">Auto OCR (Digital + Scans)</option>
                    <option value="always">Force Full OCR + Pixel Grid</option>
                    <option value="never">Vector Borders Only (Fastest)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">
                    Specific Pages
                    <span v-if="(singleFileItem?.numPages || 0) >= 15" class="text-[10px] font-semibold text-indigo-600">({{ singleFileItem?.numPages }}p)</span>
                  </label>
                  <input
                    v-model="excelOptions.rangeStr"
                    type="text"
                    placeholder="All pages, or e.g. 1-5"
                    class="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800"
                  >
                </div>
                <div class="flex flex-col justify-end gap-2 pb-1">
                  <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input v-model="excelOptions.tableOnly" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                    <span>Extract Tables Only</span>
                  </label>
                  <label
                    class="flex items-center gap-2 text-xs font-semibold"
                    :class="isAiConfigured ? 'text-indigo-700 cursor-pointer' : 'text-slate-400 cursor-not-allowed'"
                    :title="isAiConfigured ? 'Clean noisy OCR or wrapped rows via configured AI' : 'Configure an AI key in AI Chat to enable AI Cleanup'"
                  >
                    <input
                      v-model="excelOptions.useAiCleanup"
                      type="checkbox"
                      :disabled="!isAiConfigured"
                      class="rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                    >
                    <span>AI Table Cleanup</span>
                  </label>
                </div>
              </div>

              <!-- Live Table Preview -->
              <div v-if="excelResult" class="space-y-3 pt-2 border-t border-slate-100">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Detected <strong>{{ excelResult.tableCount }}</strong> tables
                    <span v-if="excelResult.latticeTablesCount > 0">({{ excelResult.latticeTablesCount }} vector-bordered)</span> •
                    <strong>{{ excelResult.rowCount }}</strong> rows •
                    <strong>{{ excelResult.colCount }}</strong> columns
                    <span v-if="excelResult.ocrPagesCount > 0" class="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                      {{ excelResult.ocrPagesCount }} OCR page(s)
                    </span>
                    <span v-if="excelResult.aiCleaned" class="ml-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                      AI Refined
                    </span>
                  </span>
                  <span class="font-mono text-emerald-700 font-bold">Saved as {{ excelResult.filename }}</span>
                </div>

                <div v-if="excelResult.previewRows.length > 0" class="overflow-x-auto rounded-xl border border-slate-200">
                  <table class="min-w-full text-xs">
                    <thead class="bg-indigo-50 text-slate-800">
                      <tr>
                        <th
                          v-for="(cell, ci) in excelResult.previewRows[0]"
                          :key="ci"
                          class="px-3 py-2 text-left font-bold border-b border-indigo-200 whitespace-nowrap"
                        >
                          {{ cell }}
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 bg-white">
                      <tr v-for="(row, ri) in excelResult.previewRows.slice(1)" :key="ri">
                        <td
                          v-for="(cell, ci) in row"
                          :key="ci"
                          class="px-3 py-1.5 text-slate-700 whitespace-nowrap"
                          :class="typeof cell === 'number' ? 'text-right font-mono' : ''"
                        >
                          {{ cell }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </template>

          <!-- 6. PDF TO WORD -->
          <template v-else-if="toolId === 'pdf-to-word'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Scanned PDF OCR</label>
                  <select v-model="wordOptions.ocrMode" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                    <option value="auto">Auto OCR (Digital + Scans)</option>
                    <option value="always">Force Full OCR</option>
                    <option value="never">Digital Layout Only (Fastest)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">
                    Specific Pages
                    <span v-if="(singleFileItem?.numPages || 0) >= 15" class="text-[10px] font-semibold text-indigo-600">({{ singleFileItem?.numPages }}p)</span>
                  </label>
                  <input
                    v-model="wordOptions.rangeStr"
                    type="text"
                    placeholder="All pages, or e.g. 1-5"
                    class="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800"
                  >
                </div>
                <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pb-2">
                  <input v-model="wordOptions.includeImages" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                  <span>Embed Logos &amp; Graphics</span>
                </label>
                <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pb-2">
                  <input v-model="wordOptions.preservePageBreaks" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                  <span>Keep Original Page Breaks</span>
                </label>
              </div>

              <div v-if="wordStats" class="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] font-bold text-slate-500 uppercase">Headings</div>
                  <div class="text-lg font-black text-slate-900 font-mono">{{ wordStats.headingsCount }}</div>
                </div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] font-bold text-slate-500 uppercase">Paragraphs</div>
                  <div class="text-lg font-black text-slate-900 font-mono">{{ wordStats.paragraphsCount }}</div>
                </div>
                <div class="p-3 rounded-xl bg-blue-50 border border-blue-200">
                  <div class="text-[11px] font-bold text-blue-700 uppercase">Tables</div>
                  <div class="text-lg font-black text-blue-800 font-mono">{{ wordStats.tablesCount }}</div>
                </div>
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div class="text-[11px] font-bold text-emerald-700 uppercase">Images</div>
                  <div class="text-lg font-black text-emerald-800 font-mono">{{ wordStats.imagesCount }}</div>
                </div>
                <div class="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <div class="text-[11px] font-bold text-amber-700 uppercase">OCR Pages</div>
                  <div class="text-lg font-black text-amber-800 font-mono">{{ wordStats.ocrPagesCount }}</div>
                </div>
              </div>
            </div>
          </template>

          <!-- 7. PDF TO IMAGES -->
          <template v-else-if="toolId === 'pdf-to-image'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Image Format</label>
                  <select v-model="imageExportOptions.format" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                    <option value="png">PNG (Lossless Sharp Text)</option>
                    <option value="jpeg">JPEG (Compact Photos)</option>
                    <option value="webp">WebP (Modern Web)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Resolution (DPI)</label>
                  <select v-model.number="imageExportOptions.dpiScale" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                    <option :value="1">Standard (75 DPI)</option>
                    <option :value="2">High Quality (150 DPI)</option>
                    <option :value="3">Print Sharp (225 DPI)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1.5">Specific Pages (Optional)</label>
                  <input
                    v-model="imageExportOptions.rangeStr"
                    type="text"
                    placeholder="All pages, or e.g. 1-3"
                    class="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800"
                  >
                </div>
              </div>

              <!-- Generated Image Gallery -->
              <div v-if="imageOutputs.length > 0" class="space-y-3 pt-3 border-t border-slate-100">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-bold text-slate-800">{{ imageOutputs.length }} Rendered Page Image(s)</span>
                  <UButton
                    v-if="imageZipBlob && imageZipFilename"
                    size="xs"
                    color="primary"
                    icon="i-lucide-archive"
                    class="cursor-pointer"
                    @click="engine.downloadBlob(imageZipBlob, imageZipFilename)"
                  >
                    Download ZIP Archive
                  </UButton>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  <div
                    v-for="img in imageOutputs"
                    :key="img.pageNumber"
                    class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2"
                  >
                    <img :src="img.dataUrl" :alt="img.filename" class="w-full aspect-[3/4] object-contain rounded bg-white border border-slate-200">
                    <div class="flex items-center justify-between text-[10px] font-mono text-slate-600">
                      <span>Page {{ img.pageNumber }}</span>
                      <span>{{ img.sizeFormatted }}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-copy" class="flex-1 cursor-pointer" @click="copyImageToClipboard(img)">
                        Copy
                      </UButton>
                      <UButton size="xs" color="primary" variant="soft" icon="i-lucide-download" class="flex-1 cursor-pointer" @click="engine.downloadBlob(img.blob, img.filename)">
                        Save
                      </UButton>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- 8. WATERMARK -->
          <template v-else-if="toolId === 'watermark'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Watermark Text (Supports ₹ & Unicode)</label>
                <input v-model="watermarkOptions.text" type="text" placeholder="PAID / ORIGINAL FOR RECIPIENT" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900">
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Placement Style</label>
                <select v-model="watermarkOptions.position" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                  <option value="center">Center Diagonal Stamp</option>
                  <option value="tiled">Repeated Tiled Grid (6x)</option>
                  <option value="bottom-right">Bottom Right Footer Stamp</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Font Size ({{ watermarkOptions.fontSize }} pt)</label>
                <input v-model.number="watermarkOptions.fontSize" type="range" min="16" max="84" class="w-full accent-indigo-600">
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Opacity ({{ Math.round(watermarkOptions.opacity * 100) }}%)</label>
                <input v-model.number="watermarkOptions.opacity" type="range" min="0.08" max="0.85" step="0.02" class="w-full accent-indigo-600">
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Angle ({{ watermarkOptions.rotationDeg }}°)</label>
                <input v-model.number="watermarkOptions.rotationDeg" type="range" min="-60" max="60" step="5" class="w-full accent-indigo-600">
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Text Color</label>
                <input v-model="watermarkOptions.colorHex" type="color" class="w-full h-9 rounded-xl border border-slate-300 bg-white p-1 cursor-pointer">
              </div>
            </div>
          </template>

          <!-- 9. PAGE NUMBERS -->
          <template v-else-if="toolId === 'page-numbers'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Format / Prefix</label>
                <input v-model="pageNumberOptions.prefix" type="text" placeholder="Page {n} of {total}" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900">
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Horizontal Alignment</label>
                <select v-model="pageNumberOptions.alignment" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                  <option value="center">Center</option>
                  <option value="right">Bottom Right</option>
                  <option value="left">Bottom Left</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">Font Size ({{ pageNumberOptions.fontSize }} pt)</label>
                <input v-model.number="pageNumberOptions.fontSize" type="range" min="8" max="20" class="w-full accent-indigo-600">
              </div>
              <div class="flex items-end">
                <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pb-2">
                  <input v-model="pageNumberOptions.skipFirstPage" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                  <span>Skip Cover Page (#1)</span>
                </label>
              </div>
            </div>
          </template>

          <!-- 10. FIRM SEAL & SIGN OVERLAY -->
          <template v-else-if="toolId === 'stamp'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
                <div class="space-y-2">
                  <label class="block text-xs font-bold text-slate-700">1. Select Company Seal / Signature Image (PNG or JPG)</label>
                  <label class="flex items-center justify-between gap-3 p-3.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 cursor-pointer">
                    <div class="flex items-center gap-3 min-w-0">
                      <img v-if="stampPreviewUrl" :src="stampPreviewUrl" alt="Stamp Preview" class="w-12 h-12 object-contain rounded bg-white border border-slate-200 p-1">
                      <UIcon v-else name="i-lucide-pen-tool" class="w-6 h-6 text-indigo-500 shrink-0" />
                      <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-800 truncate">{{ stampFile ? stampFile.name : 'Choose transparent PNG seal or sign...' }}</div>
                        <div class="text-[10px] text-slate-500">Validates PNG / JPEG / WebP magic header</div>
                      </div>
                    </div>
                    <span class="px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-indigo-600 shrink-0">Browse</span>
                    <input type="file" class="hidden" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" @change="onStampImageSelected">
                  </label>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Apply To Pages</label>
                    <select v-model="stampOptions.targetMode" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                      <option value="last">Last Page Only</option>
                      <option value="all">All Pages</option>
                      <option value="custom">Custom Range</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Corner Position</label>
                    <select v-model="stampOptions.position" class="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800">
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-right">Top Right</option>
                      <option value="top-left">Top Left</option>
                      <option value="center">Center</option>
                    </select>
                  </div>
                  <div v-if="stampOptions.targetMode === 'custom'" class="col-span-2">
                    <label class="block text-xs font-bold text-slate-700 mb-1">Custom Page Range</label>
                    <input v-model="stampOptions.rangeStr" type="text" placeholder="e.g. 1, 3-5" class="w-full text-xs font-mono px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Size ({{ stampOptions.widthPercent }}% page width)</label>
                    <input v-model.number="stampOptions.widthPercent" type="range" min="10" max="50" class="w-full accent-indigo-600">
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Opacity ({{ Math.round(stampOptions.opacity * 100) }}%)</label>
                    <input v-model.number="stampOptions.opacity" type="range" min="0.25" max="1" step="0.05" class="w-full accent-indigo-600">
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- 11. FLATTEN & SCRUB METADATA (SECURITY) -->
          <template v-else-if="toolId === 'security-clean'">
            <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div class="flex flex-wrap gap-5">
                <label class="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input v-model="securityOptions.stripMetadata" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                  <span>Wipe Author, Creator, Producer, Subject, Title & Keywords</span>
                </label>
                <label class="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input v-model="securityOptions.flattenForms" type="checkbox" class="rounded border-slate-300 text-indigo-600">
                  <span>Flatten AcroForm Fields & Strip Active Catalog Scripts</span>
                </label>
              </div>

              <div v-if="inspectedMetadata" class="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div class="text-xs font-black uppercase tracking-wider text-slate-600">Current File Metadata</div>
                  <dl class="grid grid-cols-3 gap-y-1 text-xs">
                    <dt class="text-slate-500 font-semibold">Author</dt><dd class="col-span-2 font-mono text-slate-800 truncate">{{ inspectedMetadata.author || '—' }}</dd>
                    <dt class="text-slate-500 font-semibold">Creator</dt><dd class="col-span-2 font-mono text-slate-800 truncate">{{ inspectedMetadata.creator || '—' }}</dd>
                    <dt class="text-slate-500 font-semibold">Producer</dt><dd class="col-span-2 font-mono text-slate-800 truncate">{{ inspectedMetadata.producer || '—' }}</dd>
                    <dt class="text-slate-500 font-semibold">Title</dt><dd class="col-span-2 font-mono text-slate-800 truncate">{{ inspectedMetadata.title || '—' }}</dd>
                  </dl>
                </div>

                <div v-if="securityCleanResult" class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div class="text-xs font-black uppercase tracking-wider text-emerald-700">Scrubbed Output Verified</div>
                  <dl class="grid grid-cols-3 gap-y-1 text-xs">
                    <dt class="text-emerald-700 font-semibold">Author</dt><dd class="col-span-2 font-mono text-emerald-900">{{ securityCleanResult.afterMeta.author || '(Cleared)' }}</dd>
                    <dt class="text-emerald-700 font-semibold">Creator</dt><dd class="col-span-2 font-mono text-emerald-900">{{ securityCleanResult.afterMeta.creator || '(Cleared)' }}</dd>
                    <dt class="text-emerald-700 font-semibold">Fields Flat</dt><dd class="col-span-2 font-mono text-emerald-900">{{ securityCleanResult.fieldsFlattened }} fields locked</dd>
                    <dt class="text-emerald-700 font-semibold">Output</dt><dd class="col-span-2 font-mono text-emerald-900 truncate">{{ securityCleanResult.filename }}</dd>
                  </dl>
                </div>
              </div>
            </div>
          </template>

          <!-- Sticky Bottom Action Dock -->
          <PdfActionDock
            :summary-title="dockSummary.title"
            :summary-subtitle="dockSummary.subtitle"
            :action-label="toolMeta.actionLabel"
            :icon="toolMeta.icon"
            :is-processing="engine.isProcessing.value"
            :disabled="!canExecute"
            @execute="executeCurrentAction"
            @reset="resetAll"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useHead, useRoute } from '#imports';
import PdfDropZone from '~/components/pdf/PdfDropZone.vue';
import PdfFileCardGrid, { type PdfFileItem } from '~/components/pdf/PdfFileCardGrid.vue';
import PdfPageGrid, { type PdfPageItem } from '~/components/pdf/PdfPageGrid.vue';
import PdfActionDock from '~/components/pdf/PdfActionDock.vue';
import {
  usePdfEngine,
  type CompressionStats,
  type FlattenSecurityResult,
  type PageImageOutput,
  type PdfMetadataSummary,
  type PdfToExcelResult,
  type PdfToWordResult,
} from '~/composables/usePdfEngine';
import { usePdfStudioHandoff } from '~/composables/usePdfStudioHandoff';
import { useMailAi } from '~/composables/useMailAi';
import { useAiKeys } from '~/composables/useAiKeys';
import { MAX_PDF_STUDIO_FILES, getPdfStudioTool, sanitizeFilename } from '~~/shared/utils/pdf-studio';
import { verifyFileMagicSignature } from '~/utils/pdf-files';

const route = useRoute();
const toast = useToast();
const engine = usePdfEngine();
const { consumeStagedFiles } = usePdfStudioHandoff();
const { isAiConfigured, activeAiProvider, activeAiModel, refreshAiConfig } = useMailAi();
const aiKeys = useAiKeys();

const toolId = computed(() => String(route.params.tool || ''));
const toolMeta = computed(() => getPdfStudioTool(toolId.value));
useHead({ title: computed(() => toolMeta.value ? `${toolMeta.value.title} — PDF Studio` : 'PDF Studio') });

const fileItems = ref<PdfFileItem[]>([]);
const pageItems = ref<PdfPageItem[]>([]);
const singleFileItem = computed(() => fileItems.value[0] || null);
const hasLoadedFiles = computed(() => fileItems.value.length > 0);

let activeAbortController: AbortController | null = null;
const thumbnailQueue: number[] = [];
let thumbnailWorkerRunning = false;

// Tool state
const splitOptions = reactive({
  mode: 'ranges_single' as 'ranges_single' | 'visual_single' | 'every_n_zip',
  rangeStr: '1',
  everyN: 1,
});
const compressLevel = ref<'lossless' | 'balanced' | 'extreme'>('balanced');
const compressionStats = ref<CompressionStats | null>(null);
const compressionTiers = [
  { id: 'lossless' as const, label: 'Lossless Structural', badge: 'Sharpest', desc: 'Drops orphan objects & deflates streams without altering images.' },
  { id: 'balanced' as const, label: 'Balanced Web (150 DPI)', badge: 'Recommended', desc: 'Crisp invoices & scans sized cleanly for fast email sending.' },
  { id: 'extreme' as const, label: 'Maximum Shrink (96 DPI)', badge: 'Smallest', desc: 'Aggressive JPEG image compression for tight upload limits.' },
];

const excelOptions = reactive({
  format: 'xlsx' as 'xlsx' | 'csv',
  sheetMode: 'multi_sheet' as 'multi_sheet' | 'single_sheet',
  tableOnly: false,
  ocrMode: 'auto' as 'auto' | 'always' | 'never',
  rangeStr: '',
  useAiCleanup: false,
});
const excelResult = ref<PdfToExcelResult | null>(null);

const wordOptions = reactive({
  preservePageBreaks: true,
  ocrMode: 'auto' as 'auto' | 'always' | 'never',
  includeImages: true,
  rangeStr: '',
});
const wordStats = ref<PdfToWordResult | null>(null);

const imageExportOptions = reactive({
  format: 'png' as 'png' | 'jpeg' | 'webp',
  dpiScale: 2,
  rangeStr: '',
});
const imageOutputs = ref<PageImageOutput[]>([]);
const imageZipBlob = ref<Blob | null>(null);
const imageZipFilename = ref<string | null>(null);

const imagesOptions = reactive({
  pagePreset: 'a4-portrait' as 'a4-portrait' | 'a4-landscape' | 'letter' | 'original',
  margin: 'compact' as 'none' | 'compact' | 'standard',
});

const watermarkOptions = reactive({
  text: 'CONFIDENTIAL',
  position: 'center' as 'center' | 'tiled' | 'bottom-right',
  fontSize: 44,
  opacity: 0.25,
  rotationDeg: -35,
  colorHex: '#4f46e5',
});

const pageNumberOptions = reactive({
  prefix: 'Page ',
  alignment: 'center' as 'left' | 'center' | 'right',
  fontSize: 10,
  marginBottom: 22,
  skipFirstPage: false,
});

const stampFile = ref<File | null>(null);
const stampPreviewUrl = ref<string | null>(null);
const stampOptions = reactive({
  targetMode: 'last' as 'last' | 'all' | 'custom',
  rangeStr: '1',
  position: 'bottom-right' as 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center',
  widthPercent: 22,
  opacity: 0.95,
});

const securityOptions = reactive({
  stripMetadata: true,
  flattenForms: true,
});
const inspectedMetadata = ref<PdfMetadataSummary | null>(null);
const securityCleanResult = ref<FlattenSecurityResult | null>(null);

function freshSignal(): AbortSignal {
  activeAbortController?.abort();
  activeAbortController = new AbortController();
  return activeAbortController.signal;
}

function resetOutputs() {
  compressionStats.value = null;
  excelResult.value = null;
  wordStats.value = null;
  imageOutputs.value = [];
  imageZipBlob.value = null;
  imageZipFilename.value = null;
  securityCleanResult.value = null;
}

function resetAll() {
  activeAbortController?.abort();
  activeAbortController = null;
  thumbnailQueue.length = 0;
  thumbnailWorkerRunning = false;
  fileItems.value.forEach((it) => {
    if (it.thumbnailUrl?.startsWith('blob:')) URL.revokeObjectURL(it.thumbnailUrl);
  });
  fileItems.value = [];
  pageItems.value = [];
  inspectedMetadata.value = null;
  if (stampPreviewUrl.value?.startsWith('blob:')) URL.revokeObjectURL(stampPreviewUrl.value);
  stampPreviewUrl.value = null;
  stampFile.value = null;
  resetOutputs();
}

onBeforeUnmount(() => {
  resetAll();
});

onMounted(async () => {
  await refreshAiConfig();
  const staged = consumeStagedFiles();
  if (staged && staged.files.length > 0) {
    await handleFilesAdded(staged.files);
    toast.add({
      title: 'Loaded Into PDF Studio',
      description: staged.sourceLabel ? `Imported ${staged.sourceLabel}` : `Loaded ${staged.files.length} file(s)`,
      color: 'info',
    });
  }
});

function onFilesRejected(count: number) {
  toast.add({
    title: 'Unsupported or Oversized File Skipped',
    description: `${count} file(s) did not match accepted formats or exceeded the 150 MB limit.`,
    color: 'warning',
  });
}

async function handleFilesAdded(newFiles: File[]) {
  if (!toolMeta.value) return;
  resetOutputs();
  const isImageMode = toolId.value === 'images-to-pdf';
  const expectedKind: 'pdf' | 'image' = isImageMode ? 'image' : 'pdf';
  const signal = freshSignal();

  if (!toolMeta.value.allowMultiple) {
    fileItems.value = [];
    pageItems.value = [];
    inspectedMetadata.value = null;
    newFiles = newFiles.slice(0, 1);
  }

  for (const rawFile of newFiles) {
    if (fileItems.value.length >= MAX_PDF_STUDIO_FILES) {
      toast.add({ title: 'Batch Cap Reached', description: `Maximum ${MAX_PDF_STUDIO_FILES} files per batch.`, color: 'warning' });
      break;
    }

    const sigCheck = await verifyFileMagicSignature(rawFile, expectedKind);
    if (!sigCheck.valid) {
      toast.add({ title: 'Invalid File Header', description: sigCheck.reason, color: 'error' });
      continue;
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const entry: PdfFileItem = {
      id,
      file: rawFile,
      name: rawFile.name,
      sizeFormatted: engine.formatBytes(rawFile.size),
      numPages: isImageMode ? 1 : 0,
      rotation: 0,
      thumbnailUrl: isImageMode ? URL.createObjectURL(rawFile) : undefined,
      isLoadingThumbnail: !isImageMode,
    };

    const reactiveIdx = fileItems.value.push(entry) - 1;

    if (!isImageMode) {
      try {
        const meta = await engine.inspectPdf(rawFile);
        if (meta.isEncrypted) {
          toast.add({
            title: 'Encrypted PDF Detected',
            description: `"${rawFile.name}" requires unlocking before editing in-browser.`,
            color: 'warning',
          });
        }
        const target = fileItems.value[reactiveIdx];
        if (target) {
          target.numPages = meta.numPages;
        }
        if (toolId.value === 'security-clean') {
          inspectedMetadata.value = meta;
        }

        // First page cover thumbnail for file grid / header
        engine.renderPageThumbnail(rawFile, 1, 0.36, signal).then((thumb) => {
          const item = fileItems.value[reactiveIdx];
          if (item) {
            item.thumbnailUrl = thumb || undefined;
            item.isLoadingThumbnail = false;
          }
        }).catch(() => {
          const item = fileItems.value[reactiveIdx];
          if (item) item.isLoadingThumbnail = false;
        });

        // Build visual page grid lazily for page-level tools
        if (['organize', 'rotate', 'remove-pages', 'split'].includes(toolId.value)) {
          pageItems.value = Array.from({ length: meta.numPages }, (_, idx) => ({
            id: `pg_${idx + 1}_${Date.now()}`,
            origPageNumber: idx + 1,
            origPageIndex: idx,
            rotation: 0,
            isDeleted: false,
            isSelected: idx === 0 && toolId.value === 'split',
            thumbnailUrl: undefined,
          }));
          if (toolId.value === 'split' && meta.numPages > 0) {
            splitOptions.rangeStr = meta.numPages > 1 ? `1-${Math.min(2, meta.numPages)}` : '1';
          }
        }
      } catch (err) {
        fileItems.value.splice(reactiveIdx, 1);
        toast.add({
          title: 'Failed to Read PDF',
          description: err instanceof Error ? err.message : `"${rawFile.name}" could not be parsed.`,
          color: 'error',
        });
      }
    }
  }
}

function enqueueThumbnail(pageNum: number) {
  if (!thumbnailQueue.includes(pageNum)) {
    thumbnailQueue.push(pageNum);
  }
  void drainThumbnailQueue();
}

async function drainThumbnailQueue() {
  if (thumbnailWorkerRunning || !singleFileItem.value) return;
  thumbnailWorkerRunning = true;
  const file = singleFileItem.value.file;
  const signal = activeAbortController?.signal;

  try {
    while (thumbnailQueue.length > 0 && !signal?.aborted) {
      const batch = thumbnailQueue.splice(0, 6);
      await engine.renderThumbnailBatch(
        file,
        batch,
        (pgNum, url) => {
          const item = pageItems.value.find(p => p.origPageNumber === pgNum);
          if (item) item.thumbnailUrl = url;
        },
        0.34,
        signal
      );
    }
  } catch {
    // Aborted or torn down cleanly
  } finally {
    thumbnailWorkerRunning = false;
  }
}

async function onReplaceSingleFile(e: Event) {
  const input = e.target as HTMLInputElement | null;
  if (input?.files?.length) {
    await handleFilesAdded([input.files[0]!]);
    input.value = '';
  }
}

async function onStampImageSelected(e: Event) {
  const input = e.target as HTMLInputElement | null;
  const f = input?.files?.[0];
  if (!f) return;
  input.value = '';

  const check = await verifyFileMagicSignature(f, 'image');
  if (!check.valid) {
    toast.add({ title: 'Invalid Image File', description: check.reason, color: 'error' });
    return;
  }
  if (stampPreviewUrl.value?.startsWith('blob:')) URL.revokeObjectURL(stampPreviewUrl.value);
  stampFile.value = f;
  stampPreviewUrl.value = URL.createObjectURL(f);
}

function moveFile(from: number, to: number) {
  if (to < 0 || to >= fileItems.value.length) return;
  const arr = [...fileItems.value];
  const [moved] = arr.splice(from, 1);
  if (moved) arr.splice(to, 0, moved);
  fileItems.value = arr;
}
function removeFile(idx: number) {
  const item = fileItems.value[idx];
  if (item?.thumbnailUrl?.startsWith('blob:')) URL.revokeObjectURL(item.thumbnailUrl);
  fileItems.value.splice(idx, 1);
}
function rotateFile(idx: number) {
  const item = fileItems.value[idx];
  if (item) item.rotation = (item.rotation + 90) % 360;
}

function movePage(from: number, to: number) {
  if (to < 0 || to >= pageItems.value.length) return;
  const arr = [...pageItems.value];
  const [moved] = arr.splice(from, 1);
  if (moved) arr.splice(to, 0, moved);
  pageItems.value = arr;
}
function rotatePage(idx: number) {
  const p = pageItems.value[idx];
  if (p) p.rotation = (p.rotation + 90) % 360;
}
function toggleDeletePage(idx: number) {
  const p = pageItems.value[idx];
  if (p) p.isDeleted = !p.isDeleted;
}
function toggleSelectPage(idx: number) {
  const p = pageItems.value[idx];
  if (p) p.isSelected = !p.isSelected;
}
function batchRotatePages(delta: number) {
  pageItems.value.forEach((p) => {
    p.rotation = ((p.rotation + delta) % 360 + 360) % 360;
  });
}
function batchFlagPages(action: 'odd' | 'even' | 'invert' | 'clear') {
  pageItems.value.forEach((p, idx) => {
    if (action === 'odd') p.isDeleted = (idx + 1) % 2 === 1;
    else if (action === 'even') p.isDeleted = (idx + 1) % 2 === 0;
    else if (action === 'invert') p.isDeleted = !p.isDeleted;
    else p.isDeleted = false;
  });
}
function batchFlagSplitSelection(action: 'odd' | 'even' | 'invert' | 'clear') {
  pageItems.value.forEach((p, idx) => {
    if (action === 'odd') p.isSelected = (idx + 1) % 2 === 1;
    else if (action === 'even') p.isSelected = (idx + 1) % 2 === 0;
    else if (action === 'invert') p.isSelected = !p.isSelected;
    else p.isSelected = false;
  });
}
function applyRangeDeletePages(oneBasedPages: number[]) {
  const set = new Set(oneBasedPages);
  pageItems.value.forEach((p) => {
    p.isDeleted = set.has(p.origPageNumber);
  });
}
function applyRangeSelectPages(oneBasedPages: number[]) {
  const set = new Set(oneBasedPages);
  pageItems.value.forEach((p) => {
    p.isSelected = set.has(p.origPageNumber);
  });
}
function resetPageOps() {
  pageItems.value = [...pageItems.value]
    .sort((a, b) => a.origPageIndex - b.origPageIndex)
    .map(p => ({ ...p, rotation: 0, isDeleted: false }));
}

const canExecute = computed(() => {
  if (!hasLoadedFiles.value) return false;
  if (toolId.value === 'merge') return fileItems.value.length >= 2;
  if (toolId.value === 'stamp') return Boolean(stampFile.value);
  if (toolId.value === 'split' && splitOptions.mode === 'visual_single') {
    return pageItems.value.some(p => p.isSelected);
  }
  if (toolId.value === 'remove-pages') {
    const remaining = pageItems.value.filter(p => !p.isDeleted).length;
    const deleted = pageItems.value.filter(p => p.isDeleted).length;
    return remaining >= 1 && deleted >= 1;
  }
  return true;
});

const dockSummary = computed(() => {
  if (toolMeta.value?.allowMultiple) {
    const totalPages = fileItems.value.reduce((s, f) => s + (f.numPages || 1), 0);
    return {
      title: `${fileItems.value.length} File(s) Queued`,
      subtitle: `${totalPages} total page(s) ready • Reorder cards above before running`,
    };
  }
  return {
    title: singleFileItem.value?.name || 'Document Ready',
    subtitle: `${singleFileItem.value?.numPages || 0} page(s) • ${singleFileItem.value?.sizeFormatted || ''}`,
  };
});

async function copyImageToClipboard(img: PageImageOutput) {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      throw new Error('Clipboard image write is not supported in this browser context.');
    }
    await navigator.clipboard.write([new ClipboardItem({ [img.blob.type]: img.blob })]);
    toast.add({
      title: 'Page Copied to Clipboard',
      description: `Page ${img.pageNumber} image is ready to paste.`,
      color: 'success',
    });
  } catch (err) {
    toast.add({
      title: 'Clipboard Copy Unavailable',
      description: err instanceof Error ? err.message : 'Please use Save instead.',
      color: 'warning',
    });
  }
}

async function executeCurrentAction() {
  if (!toolMeta.value || !canExecute.value) return;
  const signal = freshSignal();
  resetOutputs();

  try {
    const firstFile = singleFileItem.value?.file;
    const baseName = sanitizeFilename(firstFile?.name || 'document');

    if (toolId.value === 'merge') {
      const blob = await engine.mergePdfs(fileItems.value.map(i => ({ file: i.file, rotation: i.rotation })), signal);
      engine.downloadBlob(blob, `${sanitizeFilename(fileItems.value[0]?.name || 'merged')}_merged.pdf`);
    } else if (toolId.value === 'images-to-pdf') {
      const blob = await engine.imagesToPdf(
        fileItems.value.map(i => ({ file: i.file, rotation: i.rotation })),
        { pagePreset: imagesOptions.pagePreset, margin: imagesOptions.margin },
        signal
      );
      engine.downloadBlob(blob, `${sanitizeFilename(fileItems.value[0]?.name || 'images')}_bundle.pdf`);
    } else if (firstFile && toolId.value === 'organize') {
      const activeOps = pageItems.value
        .filter(p => !p.isDeleted)
        .map(p => ({ origPageIndex: p.origPageIndex, rotation: p.rotation }));
      const blob = await engine.organizePdf(firstFile, activeOps, signal);
      engine.downloadBlob(blob, `${baseName}_organized.pdf`);
    } else if (firstFile && toolId.value === 'rotate') {
      const rotMap: Record<number, number> = {};
      pageItems.value.forEach((p) => {
        rotMap[p.origPageNumber] = p.rotation;
      });
      const blob = await engine.rotatePdf(firstFile, rotMap, signal);
      engine.downloadBlob(blob, `${baseName}_rotated.pdf`);
    } else if (firstFile && toolId.value === 'remove-pages') {
      const toRemove = pageItems.value.filter(p => p.isDeleted).map(p => p.origPageNumber);
      const blob = await engine.removePages(firstFile, toRemove, signal);
      engine.downloadBlob(blob, `${baseName}_trimmed.pdf`);
    } else if (firstFile && toolId.value === 'split') {
      const selected = pageItems.value.filter(p => p.isSelected).map(p => p.origPageNumber);
      const res = await engine.splitPdf(
        firstFile,
        {
          mode: splitOptions.mode,
          rangeStr: splitOptions.rangeStr,
          selectedPages: selected,
          everyN: splitOptions.everyN,
        },
        signal
      );
      engine.downloadBlob(res.blob, res.filename);
    } else if (firstFile && toolId.value === 'compress') {
      const res = await engine.compressPdf(firstFile, compressLevel.value, signal);
      compressionStats.value = res.stats;
      engine.downloadBlob(res.blob, `${baseName}_compressed.pdf`);
    } else if (firstFile && toolId.value === 'pdf-to-excel') {
      let aiConfig: { provider: string; model: string; apiKey: string } | null = null;
      if (excelOptions.useAiCleanup && isAiConfigured.value && activeAiProvider.value && activeAiModel.value) {
        const key = await aiKeys.getKey(activeAiProvider.value);
        if (key) {
          aiConfig = {
            provider: activeAiProvider.value,
            model: activeAiModel.value,
            apiKey: key,
          };
        }
      }
      const selectedExcelPages = excelOptions.rangeStr.trim()
        ? engine.parsePageRange(excelOptions.rangeStr, singleFileItem.value?.numPages || 1).map(i => i + 1)
        : undefined;
      const res = await engine.pdfToExcel(
        firstFile,
        {
          format: excelOptions.format,
          sheetMode: excelOptions.sheetMode,
          tableOnly: excelOptions.tableOnly,
          ocrMode: excelOptions.ocrMode,
          selectedPages: selectedExcelPages,
          aiConfig,
        },
        signal
      );
      excelResult.value = res;
      const mime = excelOptions.format === 'csv'
        ? 'text/csv;charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const blob = typeof res.data === 'string'
        ? new Blob([res.data], { type: mime })
        : new Blob([new Uint8Array(res.data)], { type: mime });
      engine.downloadBlob(blob, res.filename);
    } else if (firstFile && toolId.value === 'pdf-to-word') {
      const selectedWordPages = wordOptions.rangeStr.trim()
        ? engine.parsePageRange(wordOptions.rangeStr, singleFileItem.value?.numPages || 1).map(i => i + 1)
        : undefined;
      const res = await engine.pdfToWord(
        firstFile,
        {
          preservePageBreaks: wordOptions.preservePageBreaks,
          ocrMode: wordOptions.ocrMode,
          includeImages: wordOptions.includeImages,
          selectedPages: selectedWordPages,
        },
        signal
      );
      wordStats.value = res;
      engine.downloadBlob(res.blob, res.filename);
    } else if (firstFile && toolId.value === 'pdf-to-image') {
      const selectedPages = imageExportOptions.rangeStr.trim()
        ? engine.parsePageRange(imageExportOptions.rangeStr, singleFileItem.value?.numPages || 1).map(i => i + 1)
        : undefined;
      const res = await engine.pdfToImages(
        firstFile,
        { format: imageExportOptions.format, dpiScale: imageExportOptions.dpiScale, selectedPages },
        signal
      );
      imageOutputs.value = res.images;
      imageZipBlob.value = res.zipBlob || null;
      imageZipFilename.value = res.zipFilename || null;
      if (res.zipBlob && res.zipFilename) {
        engine.downloadBlob(res.zipBlob, res.zipFilename);
      } else if (res.images[0]) {
        engine.downloadBlob(res.images[0].blob, res.images[0].filename);
      }
    } else if (firstFile && toolId.value === 'watermark') {
      const blob = await engine.watermarkPdf(firstFile, watermarkOptions, signal);
      engine.downloadBlob(blob, `${baseName}_watermarked.pdf`);
    } else if (firstFile && toolId.value === 'page-numbers') {
      const blob = await engine.addPageNumbers(firstFile, pageNumberOptions, signal);
      engine.downloadBlob(blob, `${baseName}_numbered.pdf`);
    } else if (firstFile && toolId.value === 'stamp' && stampFile.value) {
      const blob = await engine.stampPdf(firstFile, stampFile.value, stampOptions, signal);
      engine.downloadBlob(blob, `${baseName}_stamped.pdf`);
    } else if (firstFile && toolId.value === 'security-clean') {
      const res = await engine.flattenAndCleanPdf(firstFile, securityOptions, signal);
      securityCleanResult.value = res;
      engine.downloadBlob(res.blob, res.filename);
    }

    toast.add({
      title: `${toolMeta.value.title} Complete`,
      description: 'Output generated cleanly and saved.',
      color: 'success',
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') return;
    toast.add({
      title: 'PDF Processing Error',
      description: err instanceof Error ? err.message : 'Unable to process this PDF.',
      color: 'error',
    });
  }
}
</script>
