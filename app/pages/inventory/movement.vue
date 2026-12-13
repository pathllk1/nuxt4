<template>
  <div class="min-h-screen bg-slate-100 dark:bg-zinc-950 text-slate-800 dark:text-zinc-100 antialiased">
    <!-- Top Enterprise Ribbon Header -->
    <header class="border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
      <div class="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div class="flex items-center gap-3">
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white shadow-xs">
            <UIcon name="i-heroicons-arrows-right-left" class="h-5 w-5" />
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                Stock Movements
              </h1>
              <span class="rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-700 dark:text-emerald-400 uppercase">
                Audit Ledger
              </span>
              <span class="rounded border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:text-zinc-300">
                {{ movements.length.toLocaleString() }} / {{ movementsTotal.toLocaleString() }} loaded
              </span>
            </div>
            <p class="text-xs text-slate-500 dark:text-zinc-400">
              Full audit trail of inventory ins and outs — Excel-grade sorting, type-aware filters &amp; live aggregations
            </p>
          </div>
        </div>

        <!-- Ribbon Actions -->
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            color="neutral"
            variant="outline"
            size="xs"
            icon="i-heroicons-arrow-path"
            label="Refresh"
            :loading="loading"
            @click="loadMovements"
          />

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              :disabled="exportingExcel"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              @click="exportExcel"
            >
              <UIcon name="i-heroicons-table-cells" class="h-3.5 w-3.5" />
              {{ exportingExcel ? 'Exporting...' : 'Excel (.xlsx)' }}
            </button>

            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-700"
              @click="exportCsv(processedRows, 'stock_movements_filtered.csv')"
            >
              CSV
            </button>

            <button
              type="button"
              title="Copy filtered or selected rows as Tab-Separated Values for Excel / Sheets"
              class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-700"
              @click="copyAsTsv(selectedProcessedRows.length > 0 ? selectedProcessedRows : processedRows)"
            >
              <UIcon name="i-heroicons-clipboard-document" class="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Copy TSV
            </button>

            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-700"
              @click="printGrid"
            >
              Print
            </button>
          </div>
        </div>
      </div>
    </header>

    <!-- Main Workspace Container -->
    <main class="w-full space-y-3 p-3 sm:p-5">
      <!-- Control Toolbar -->
      <section
        aria-label="Table Controls Toolbar"
        class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs"
      >
        <div class="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <!-- Left: Global Search + Quick Presets -->
          <div class="flex flex-wrap items-center gap-2.5">
            <div class="relative w-full sm:w-64">
              <UIcon
                name="i-heroicons-magnifying-glass"
                class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                v-model="globalSearch"
                type="search"
                placeholder="Search item, bill no, party, batch..."
                aria-label="Global quick search across all columns"
                class="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 py-1.5 pr-3 pl-9 text-xs text-slate-800 dark:text-zinc-100 placeholder-slate-400 transition-colors focus:border-emerald-600 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                @input="onGlobalSearchInput"
              />
            </div>

            <!-- Quick Filter Presets -->
            <div role="group" aria-label="Quick Filter Presets" class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="preset in PRESET_OPTIONS"
                :key="preset.id"
                type="button"
                class="cursor-pointer rounded-md border px-2.5 py-1.5 text-xs transition-colors"
                :class="activePreset === preset.id
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 font-semibold text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-medium text-slate-600 dark:text-zinc-300 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-700'"
                @click="applyPreset(preset.id)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <!-- Right: Server Scope, Density, Conditional Formatting, Column Manager -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Server Fetch Window & Date Range -->
            <div class="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 py-1 text-xs">
              <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Range</span>
              <input
                v-model="serverFilters.startDate"
                type="date"
                aria-label="Start date"
                class="rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-zinc-200 focus:border-emerald-600 focus:outline-none"
                @change="loadMovements"
              />
              <span class="text-slate-400">–</span>
              <input
                v-model="serverFilters.endDate"
                type="date"
                aria-label="End date"
                class="rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-zinc-200 focus:border-emerald-600 focus:outline-none"
                @change="loadMovements"
              />
              <select
                v-model.number="serverFilters.limit"
                aria-label="Server fetch limit"
                class="cursor-pointer rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-zinc-200 focus:border-emerald-600 focus:outline-none"
                @change="loadMovements"
              >
                <option :value="200">Load 200</option>
                <option :value="500">Load 500</option>
                <option :value="1000">Load 1000</option>
                <option :value="2500">Load 2500</option>
                <option :value="5000">Load 5000</option>
              </select>
            </div>

            <!-- Row Density Switcher -->
            <div role="group" aria-label="Row Density" class="flex items-center rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 p-0.5 text-xs">
              <button
                v-for="d in DENSITY_OPTIONS"
                :key="d.id"
                type="button"
                class="cursor-pointer rounded-md px-2 py-1 transition-colors"
                :class="density === d.id
                  ? 'bg-white dark:bg-zinc-900 font-semibold text-slate-900 dark:text-white shadow-xs'
                  : 'font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'"
                @click="density = d.id"
              >
                {{ d.label }}
              </button>
            </div>

            <!-- Conditional Formatting Toggle -->
            <button
              type="button"
              :aria-pressed="conditionalFormatting"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors"
              :class="conditionalFormatting
                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-50'"
              @click="conditionalFormatting = !conditionalFormatting"
            >
              <span class="h-2 w-2 rounded-full" :class="conditionalFormatting ? 'bg-emerald-600' : 'bg-slate-400'"></span>
              Cond. Formatting
            </button>

            <!-- Column Manager Dropdown -->
            <div class="relative" @click.stop>
              <button
                type="button"
                :aria-expanded="colManagerOpen"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-700"
                @click="toggleColManager"
              >
                <UIcon name="i-heroicons-view-columns" class="h-3.5 w-3.5 text-slate-500" />
                Columns
                <UIcon name="i-heroicons-chevron-down" class="h-3.5 w-3.5 text-slate-400" />
              </button>

              <div
                v-if="colManagerOpen"
                class="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xl"
              >
                <div class="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-2">
                  <span class="text-xs font-bold text-slate-800 dark:text-zinc-100">Manage Columns</span>
                  <button
                    type="button"
                    class="cursor-pointer text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    @click="resetColumns"
                  >
                    Reset
                  </button>
                </div>

                <label class="mt-2.5 flex cursor-pointer items-center justify-between rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700">
                  <span>Freeze Date &amp; Item Columns</span>
                  <input
                    v-model="freezeFirstCols"
                    type="checkbox"
                    class="h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-700"
                  />
                </label>

                <div class="mt-2.5 max-h-56 space-y-1 overflow-y-auto pr-1 text-xs">
                  <label
                    v-for="col in COLUMNS"
                    :key="col.key"
                    class="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    <span class="flex items-center gap-2 text-slate-700 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        :checked="visibleColKeys.has(col.key)"
                        class="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-emerald-700"
                        @change="toggleColVisibility(col.key, ($event.target as HTMLInputElement).checked)"
                      />
                      <span>{{ col.label }}</span>
                    </span>
                    <span class="font-mono text-[10px] font-bold text-slate-400">{{ col.letter }}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Active Filter & Sort Pill Bar -->
        <div
          v-if="activePills.length > 0"
          class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-zinc-800 pt-2.5"
        >
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="pill in activePills"
              :key="pill.id"
              class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              :class="pill.tone === 'sort'
                ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'"
            >
              <span>{{ pill.label }}</span>
              <button
                type="button"
                class="cursor-pointer font-bold opacity-70 hover:opacity-100"
                @click="pill.clear()"
              >
                ×
              </button>
            </span>
          </div>

          <button
            type="button"
            class="cursor-pointer rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors hover:bg-rose-100"
            @click="resetAllFiltersAndSorts"
          >
            Reset All Filters &amp; Sorts
          </button>
        </div>

        <!-- Bulk Selection Action Bar -->
        <div
          v-if="selectedRowIds.size > 0"
          class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-3 py-2"
        >
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-bold text-blue-900 dark:text-blue-200">
              {{ selectedRowIds.size }} row{{ selectedRowIds.size === 1 ? '' : 's' }} selected
            </span>
            <button
              v-if="selectedRowIds.size < processedRows.length"
              type="button"
              class="cursor-pointer font-semibold text-blue-700 dark:text-blue-300 underline hover:text-blue-900"
              @click="selectAllFiltered"
            >
              Select all {{ processedRows.length }} filtered rows
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="cursor-pointer rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:text-blue-300 transition-colors hover:bg-blue-100"
              @click="exportCsv(selectedProcessedRows, 'stock_movements_selected.csv')"
            >
              Export Selected CSV
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:text-blue-300 transition-colors hover:bg-blue-100"
              @click="copyAsTsv(selectedProcessedRows)"
            >
              Copy Selected TSV
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40"
              @click="selectedRowIds = new Set()"
            >
              Clear
            </button>
          </div>
        </div>
      </section>

      <!-- Read-Only Audit Formula & Active Cell Inspector Bar -->
      <section
        aria-label="Audit Cell Inspector Bar"
        class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 shadow-xs"
      >
        <div
          title="Active Cell Coordinate"
          class="flex h-7 w-16 shrink-0 items-center justify-center rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono text-xs font-bold text-slate-700 dark:text-zinc-200"
        >
          {{ activeCellInfo.coord }}
        </div>

        <div class="flex items-center gap-1.5 border-r border-slate-200 dark:border-zinc-700 pr-2.5">
          <span class="font-serif text-sm font-bold text-slate-400 italic">fx</span>
          <span class="hidden rounded bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-zinc-400 sm:inline">
            {{ activeCellInfo.meta }}
          </span>
        </div>

        <div class="flex min-w-[200px] flex-1 items-center">
          <input
            type="text"
            readonly
            :value="activeCellInfo.value"
            placeholder="Click any cell in the audit ledger to inspect coordinates, valuation math, or narration (Arrow keys navigate)..."
            aria-label="Read-only audit cell inspector"
            class="h-7 w-full rounded border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/80 px-2.5 font-mono text-xs text-slate-800 dark:text-zinc-200 placeholder-slate-400 focus:outline-none"
          />
        </div>

        <div class="hidden items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 lg:flex">
          <span class="font-medium text-slate-700 dark:text-zinc-300">
            {{ processedRows.length.toLocaleString() }} row{{ processedRows.length === 1 ? '' : 's' }}
          </span>
          <span class="text-slate-300 dark:text-zinc-700">•</span>
          <span class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Read-Only Audit Trail</span>
        </div>
      </section>

      <!-- Main Excel-Like Data Grid Shell -->
      <section
        aria-label="Stock Movements Audit Grid"
        class="overflow-hidden rounded-xl border border-slate-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm"
      >
        <div v-if="loading" class="flex min-h-[420px] flex-col items-center justify-center gap-3 py-16">
          <UIcon name="i-heroicons-arrow-path" class="h-10 w-10 animate-spin text-emerald-600" />
          <p class="text-xs font-bold tracking-widest text-slate-500 dark:text-zinc-400 uppercase">
            Loading stock movements ledger...
          </p>
        </div>

        <div v-else class="min-h-[540px] overflow-x-auto bg-white dark:bg-zinc-900">
          <table class="min-w-full border-collapse text-left">
            <!-- Header Row + Anchored Excel Filter Popovers -->
            <thead class="bg-slate-100 dark:bg-zinc-800 text-xs font-semibold text-slate-700 dark:text-zinc-200">
              <tr class="border-b border-slate-300 dark:border-zinc-700">
                <!-- Master Checkbox -->
                <th
                  scope="col"
                  class="w-10 min-w-10 max-w-10 border-r border-slate-200 dark:border-zinc-700 px-2.5 py-2.5 text-center"
                  :class="getStickyClasses('__chk', true, false, false)"
                >
                  <input
                    type="checkbox"
                    aria-label="Select all visible rows on this page"
                    :checked="isPageAllSelected"
                    :indeterminate.prop="isPageSomeSelected"
                    class="h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-700"
                    @change="toggleSelectPage(($event.target as HTMLInputElement).checked)"
                  />
                </th>

                <!-- Excel Row Number Gutter -->
                <th
                  scope="col"
                  class="w-11 min-w-11 max-w-11 border-r border-slate-200 dark:border-zinc-700 px-2 py-2.5 text-center font-mono text-[11px] font-bold text-slate-400"
                  :class="getStickyClasses('__rownum', true, false, false)"
                >
                  #
                </th>

                <!-- Data Column Headers -->
                <th
                  v-for="(col, colIdx) in visibleColumns"
                  :key="col.key"
                  scope="col"
                  class="relative select-none border-r border-slate-200 dark:border-zinc-700 px-3 py-2.5 align-middle"
                  :class="[
                    col.width,
                    getStickyClasses(col.key, true, false, false),
                    openDropdownCol === col.key ? 'z-40' : ''
                  ]"
                >
                  <div class="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      :title="`Click to sort ${col.label} (Shift+Click to multi-sort)`"
                      class="flex min-w-0 cursor-pointer items-center gap-1.5 text-left font-semibold text-slate-800 dark:text-zinc-100 hover:text-emerald-800 dark:hover:text-emerald-400"
                      @click="onHeaderSortClick(col.key, $event)"
                    >
                      <span class="rounded bg-slate-200/80 dark:bg-zinc-700 px-1 py-0.5 font-mono text-[10px] font-bold text-slate-500 dark:text-zinc-300">
                        {{ col.letter }}
                      </span>
                      <span class="truncate">{{ col.label }}</span>
                    </button>

                    <div class="flex shrink-0 items-center gap-1">
                      <span
                        v-if="getSortEntry(col.key)"
                        class="inline-flex items-center gap-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 px-1 py-0.5 font-mono text-[10px] font-bold text-emerald-800 dark:text-emerald-300"
                      >
                        {{ getSortEntry(col.key)!.dir === 'asc' ? '↑' : '↓' }}{{ sorts.length > 1 ? getSortEntry(col.key)!.priority : '' }}
                      </span>

                      <button
                        type="button"
                        :aria-haspopup="'dialog'"
                        :aria-expanded="openDropdownCol === col.key"
                        :title="`Sort & Filter ${col.label}`"
                        class="flex h-6 w-6 cursor-pointer items-center justify-center rounded border transition-colors"
                        :class="hasColumnFilter(col.key) || getSortEntry(col.key)
                          ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                          : openDropdownCol === col.key
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-slate-500 dark:text-zinc-400 hover:border-slate-400 hover:bg-slate-200/70 hover:text-slate-800'"
                        @click.stop="openColumnDropdown(col.key)"
                      >
                        <UIcon
                          :name="hasColumnFilter(col.key) ? 'i-heroicons-funnel-solid' : 'i-heroicons-chevron-down'"
                          class="h-3.5 w-3.5"
                        />
                      </button>
                    </div>
                  </div>

                  <!-- Anchored Excel Column Filter Popover -->
                  <div
                    v-if="openDropdownCol === col.key"
                    role="dialog"
                    :aria-label="`${col.label} Sort and Filter Menu`"
                    class="absolute top-full z-50 mt-1 w-72 sm:w-80 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-left font-normal text-slate-700 dark:text-zinc-200 shadow-2xl"
                    :class="colIdx >= Math.max(1, visibleColumns.length - 3) ? 'right-0' : 'left-0'"
                    @click.stop
                  >
                    <!-- 1. Sort Section -->
                    <div class="border-b border-slate-200 dark:border-zinc-800 p-2">
                      <button
                        type="button"
                        class="flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors"
                        :class="getSortEntry(col.key)?.dir === 'asc'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 font-semibold text-emerald-800 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'"
                        @click="applySort(col.key, 'asc', $event.shiftKey || multiSortMode)"
                      >
                        <span class="flex items-center gap-2">
                          <span class="font-mono text-emerald-700 dark:text-emerald-400">↑</span>
                          {{ getSortLabels(col.type)[0] }}
                        </span>
                        <span v-if="getSortEntry(col.key)?.dir === 'asc'" class="text-[10px] font-bold">Active</span>
                      </button>

                      <button
                        type="button"
                        class="mt-0.5 flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors"
                        :class="getSortEntry(col.key)?.dir === 'desc'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 font-semibold text-emerald-800 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'"
                        @click="applySort(col.key, 'desc', $event.shiftKey || multiSortMode)"
                      >
                        <span class="flex items-center gap-2">
                          <span class="font-mono text-emerald-700 dark:text-emerald-400">↓</span>
                          {{ getSortLabels(col.type)[1] }}
                        </span>
                        <span v-if="getSortEntry(col.key)?.dir === 'desc'" class="text-[10px] font-bold">Active</span>
                      </button>

                      <div class="mt-1.5 flex items-center justify-between px-2.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        <label class="flex cursor-pointer items-center gap-1.5">
                          <input
                            v-model="multiSortMode"
                            type="checkbox"
                            class="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-emerald-700"
                          />
                          <span>Multi-Sort (or Shift+Click)</span>
                        </label>
                        <button
                          v-if="getSortEntry(col.key)"
                          type="button"
                          class="cursor-pointer font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                          @click="clearSortForColumn(col.key)"
                        >
                          Clear Sort
                        </button>
                      </div>
                    </div>

                    <!-- 2. Clear Filter + Type-Aware Condition Filter -->
                    <div class="space-y-1 border-b border-slate-200 dark:border-zinc-800 p-2">
                      <button
                        type="button"
                        :disabled="!hasColumnFilter(col.key)"
                        class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs transition-colors"
                        :class="hasColumnFilter(col.key)
                          ? 'cursor-pointer font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                          : 'cursor-not-allowed text-slate-400'"
                        @click="clearColumnFilter(col.key)"
                      >
                        <UIcon name="i-heroicons-x-mark" class="h-3.5 w-3.5" />
                        <span>Clear Filter from "{{ col.label }}"</span>
                      </button>

                      <button
                        type="button"
                        class="flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors"
                        :class="stagedCondition.op !== 'none'
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                          : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'"
                        @click="stagedConditionOpen = !stagedConditionOpen"
                      >
                        <span class="flex items-center gap-2">
                          <span>{{ col.type === 'number' ? 'Number Filters' : col.type === 'date' ? 'Date Filters' : 'Text Filters' }}</span>
                          <span
                            v-if="stagedCondition.op !== 'none'"
                            class="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          >
                            Active
                          </span>
                        </span>
                        <span class="text-slate-400">{{ stagedConditionOpen ? '▾' : '▸' }}</span>
                      </button>

                      <div
                        v-if="stagedConditionOpen"
                        class="mt-1.5 space-y-2 rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 p-2.5"
                      >
                        <select
                          v-model="stagedCondition.op"
                          aria-label="Condition operator"
                          class="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-slate-800 dark:text-zinc-100 focus:border-emerald-600 focus:outline-none"
                        >
                          <option v-for="item in getConditionOperators(col.type)" :key="item.op" :value="item.op">
                            {{ item.label }}
                          </option>
                        </select>

                        <div v-if="operatorNeedsInputs(stagedCondition.op) >= 1" class="space-y-1.5">
                          <input
                            v-model="stagedCondition.val1"
                            :type="col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'"
                            step="any"
                            :placeholder="operatorNeedsInputs(stagedCondition.op) === 2 ? 'Minimum / Start value...' : 'Enter filter value...'"
                            class="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-100 focus:border-emerald-600 focus:outline-none"
                          />
                          <input
                            v-if="operatorNeedsInputs(stagedCondition.op) === 2"
                            v-model="stagedCondition.val2"
                            :type="col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'"
                            step="any"
                            placeholder="Maximum / End value..."
                            class="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-100 focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <!-- 3. Value Checklist -->
                    <div class="p-2.5">
                      <input
                        v-model="stagedSearch"
                        type="search"
                        placeholder="Search values..."
                        :aria-label="`Search ${col.label} values`"
                        class="w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-100 placeholder-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />

                      <div class="mt-2 max-h-48 overflow-y-auto rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1.5">
                        <label class="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800">
                          <span class="flex items-center gap-2">
                            <input
                              type="checkbox"
                              :checked="isStagedAllSelected"
                              :indeterminate.prop="isStagedSomeSelected"
                              class="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-emerald-700"
                              @change="toggleStagedSelectAll(($event.target as HTMLInputElement).checked)"
                            />
                            <span>{{ stagedSearch.trim() ? '(Select All Search Results)' : '(Select All)' }}</span>
                          </span>
                        </label>

                        <p v-if="filteredStagedValues.length === 0" class="px-2 py-3 text-center text-xs text-slate-400">
                          No matching values
                        </p>

                        <label
                          v-for="item in filteredStagedValues"
                          :key="item.raw"
                          class="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          <span class="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              :checked="stagedSelectedValues.has(item.raw)"
                              class="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-slate-300 accent-emerald-700"
                              @change="toggleStagedValue(item.raw, ($event.target as HTMLInputElement).checked)"
                            />
                            <span class="truncate" :class="item.raw === '' ? 'italic text-slate-500' : ''">
                              {{ item.label }}
                            </span>
                          </span>
                          <span class="shrink-0 font-mono text-[10px] text-slate-400">({{ item.count }})</span>
                        </label>
                      </div>
                    </div>

                    <!-- 4. Popover Footer -->
                    <div class="flex items-center justify-end gap-2 rounded-b-lg border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/70 px-3 py-2">
                      <button
                        type="button"
                        class="cursor-pointer rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100"
                        @click="openDropdownCol = null"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        class="cursor-pointer rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        @click="commitDropdownFilter(col.key)"
                      >
                        OK
                      </button>
                    </div>
                  </div>
                </th>
              </tr>
            </thead>

            <!-- Table Body -->
            <tbody class="divide-y divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100">
              <tr v-if="pageRows.length === 0">
                <td :colspan="visibleColumns.length + 2" class="px-6 py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
                  <p class="font-semibold text-slate-700 dark:text-zinc-200">No matching stock movements found</p>
                  <p class="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                    Adjust your Excel column filters, date range, search query, or reset all filters.
                  </p>
                </td>
              </tr>

              <tr
                v-for="(row, idx) in pageRows"
                :key="row._rowId"
                class="transition-colors"
                :class="selectedRowIds.has(row._rowId)
                  ? 'bg-blue-50/70 dark:bg-blue-950/30'
                  : idx % 2 === 1
                    ? 'bg-slate-50/40 dark:bg-zinc-900/60 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20'
                    : 'bg-white dark:bg-zinc-900 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20'"
              >
                <!-- Row Checkbox -->
                <td
                  class="w-10 min-w-10 max-w-10 border-r border-slate-200 dark:border-zinc-800 px-2.5 text-center"
                  :class="[densityPaddingClass, getStickyClasses('__chk', false, false, selectedRowIds.has(row._rowId))]"
                >
                  <input
                    type="checkbox"
                    :checked="selectedRowIds.has(row._rowId)"
                    :aria-label="`Select movement ${row.bno} for ${row.item}`"
                    class="h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-700"
                    @change="toggleRowSelect(row._rowId, ($event.target as HTMLInputElement).checked)"
                  />
                </td>

                <!-- Row # -->
                <td
                  class="w-11 min-w-11 max-w-11 border-r border-slate-200 dark:border-zinc-800 px-2 text-center font-mono text-[11px] font-medium text-slate-400"
                  :class="[densityPaddingClass, getStickyClasses('__rownum', false, false, selectedRowIds.has(row._rowId))]"
                >
                  {{ pageStartIndex + idx + 1 }}
                </td>

                <!-- Data Cells -->
                <td
                  v-for="col in visibleColumns"
                  :key="col.key"
                  class="cursor-cell whitespace-nowrap border-r border-slate-200 dark:border-zinc-800 px-3"
                  :class="[
                    densityPaddingClass,
                    col.align === 'right' ? 'text-right font-mono' : 'text-left',
                    getStickyClasses(col.key, false, false, selectedRowIds.has(row._rowId)),
                    col.key === 'qtyh' && conditionalFormatting && Number(row.qtyh) <= 0
                      ? 'bg-amber-50/80 dark:bg-amber-950/40 font-semibold text-amber-800 dark:text-amber-300'
                      : '',
                    activeCell?.rowId === row._rowId && activeCell?.colKey === col.key
                      ? 'ring-2 ring-inset ring-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : ''
                  ]"
                  @click="selectActiveCell(row._rowId, col.key)"
                >
                  <!-- Type Pill -->
                  <template v-if="col.key === 'type' && conditionalFormatting">
                    <span
                      class="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                      :class="getTypePillClass(row.type)"
                    >
                      {{ row.type }}
                    </span>
                  </template>

                  <!-- Qty Change -->
                  <template v-else-if="col.key === 'qty'">
                    <span
                      class="font-bold"
                      :class="conditionalFormatting
                        ? Number(row.qty) > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : Number(row.qty) < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500'
                        : 'text-slate-800 dark:text-zinc-100'"
                    >
                      {{ Number(row.qty) > 0 ? '+' : '' }}{{ Number(row.qty || 0).toLocaleString() }}
                    </span>
                  </template>

                  <!-- Total Value with Pure-Tailwind Data Bar -->
                  <template v-else-if="col.key === 'total' && conditionalFormatting">
                    <div class="flex flex-col items-end gap-1">
                      <span class="font-semibold text-slate-900 dark:text-white">
                        {{ formatCellValue(col, row.total) }}
                      </span>
                      <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-zinc-700">
                        <div
                          class="h-full rounded-full"
                          :class="[
                            Number(row.qty) >= 0 ? 'bg-emerald-600' : 'bg-rose-500',
                            getDataBarWidthClass(Math.abs(Number(row.total || 0)), maxTotalValue)
                          ]"
                        ></div>
                      </div>
                    </div>
                  </template>

                  <!-- Batch Pill -->
                  <template v-else-if="col.key === 'batch'">
                    <span
                      v-if="row.batch"
                      class="rounded bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300"
                    >
                      {{ row.batch }}
                    </span>
                    <span v-else class="text-slate-300 dark:text-zinc-600">—</span>
                  </template>

                  <!-- Ref / Bill No -->
                  <template v-else-if="col.key === 'bno'">
                    <span class="font-mono font-semibold text-slate-900 dark:text-white">{{ row.bno || 'MANUAL' }}</span>
                  </template>

                  <!-- Item Name -->
                  <template v-else-if="col.key === 'item'">
                    <span class="font-semibold text-slate-900 dark:text-white">{{ row.item }}</span>
                  </template>

                  <!-- Empty text fallback -->
                  <template v-else-if="row[col.key] === '' || row[col.key] === null || row[col.key] === undefined">
                    <span class="text-xs italic text-slate-300 dark:text-zinc-600">—</span>
                  </template>

                  <!-- Default formatted value -->
                  <template v-else>
                    {{ formatCellValue(col, row[col.key]) }}
                  </template>
                </td>
              </tr>
            </tbody>

            <!-- Dynamic Excel-Style Aggregation Footer -->
            <tfoot class="border-t-2 border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-100">
              <tr>
                <td
                  class="border-r border-slate-200 dark:border-zinc-700 px-2.5 py-2.5 text-center"
                  :class="getStickyClasses('__chk', false, true, false)"
                >
                  Σ
                </td>
                <td
                  class="border-r border-slate-200 dark:border-zinc-700 px-2 py-2.5 text-center font-mono text-[11px] text-slate-500 dark:text-zinc-400"
                  :class="getStickyClasses('__rownum', false, true, false)"
                >
                  {{ footerTargetRows.length }}
                </td>

                <td
                  v-for="(col, i) in visibleColumns"
                  :key="col.key"
                  class="whitespace-nowrap border-r border-slate-200 dark:border-zinc-700 px-3 py-2.5"
                  :class="[
                    col.align === 'right' ? 'text-right' : 'text-left',
                    getStickyClasses(col.key, false, true, false)
                  ]"
                >
                  <template v-if="i === 0">
                    <span class="font-bold text-slate-800 dark:text-zinc-100">
                      {{ selectedProcessedRows.length > 0 ? `Selected (${footerTargetRows.length})` : `Total (${footerTargetRows.length})` }}
                    </span>
                  </template>

                  <template v-else-if="col.type === 'number'">
                    <div class="flex flex-col items-end gap-1">
                      <select
                        v-model="aggModes[col.key]"
                        :aria-label="`${col.label} footer aggregation mode`"
                        class="cursor-pointer rounded border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-zinc-300 uppercase focus:border-emerald-600 focus:outline-none"
                      >
                        <option value="sum">SUM</option>
                        <option value="avg">AVG</option>
                        <option value="min">MIN</option>
                        <option value="max">MAX</option>
                        <option value="count">COUNT</option>
                      </select>
                      <span class="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {{ formatAggregation(col, footerTargetRows, aggModes[col.key] || col.agg || 'sum') }}
                      </span>
                    </div>
                  </template>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- Pagination Bar -->
        <div class="flex flex-col items-center justify-between gap-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/80 px-4 py-2.5 text-xs text-slate-600 dark:text-zinc-400 sm:flex-row">
          <div class="flex flex-wrap items-center gap-3">
            <span class="font-medium text-slate-700 dark:text-zinc-200">
              {{ paginationSummaryText }}
            </span>
            <label class="flex items-center gap-1.5">
              <span>Rows per page:</span>
              <select
                v-model="pageSize"
                class="cursor-pointer rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 focus:border-emerald-600 focus:outline-none"
                @change="page = 1"
              >
                <option value="15">15</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
                <option value="all">All</option>
              </select>
            </label>
          </div>

          <div class="flex flex-wrap items-center gap-1">
            <button
              type="button"
              :disabled="page <= 1"
              class="cursor-pointer rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              @click="page = Math.max(1, page - 1)"
            >
              Prev
            </button>
            <span class="px-2 font-mono text-xs font-semibold text-slate-700 dark:text-zinc-200">
              Page {{ page }} of {{ totalPages }}
            </span>
            <button
              type="button"
              :disabled="page >= totalPages"
              class="cursor-pointer rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              @click="page = Math.min(totalPages, page + 1)"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useInventory } from '@/composables/useInventory';
import { useApi } from '@/utils/api';
import { useToast } from '#imports';

type ColumnType = 'text' | 'number' | 'date';
type AggMode = 'sum' | 'avg' | 'min' | 'max' | 'count';
type DensityMode = 'compact' | 'normal' | 'relaxed';
type PresetId = 'all' | 'stock_in' | 'stock_out' | 'adjustments' | 'zero_balance';

interface ColumnDef {
  key: string;
  label: string;
  letter: string;
  type: ColumnType;
  format?: 'int' | 'currency' | 'percent';
  width: string;
  align: 'left' | 'right';
  agg?: AggMode;
  defaultVisible: boolean;
}

interface ConditionFilter {
  op: string;
  val1: string;
  val2: string;
}

interface ColumnFilterState {
  selectedValues: Set<string> | null;
  condition: ConditionFilter;
}

const COLUMNS: ColumnDef[] = [
  { key: 'bdate', label: 'Date', letter: 'A', type: 'date', width: 'w-32 min-w-32 max-w-32', align: 'left', defaultVisible: true },
  { key: 'item', label: 'Item', letter: 'B', type: 'text', width: 'w-56 min-w-56', align: 'left', defaultVisible: true },
  { key: 'type', label: 'Type', letter: 'C', type: 'text', width: 'min-w-32', align: 'left', defaultVisible: true },
  { key: 'bno', label: 'Ref / Bill No', letter: 'D', type: 'text', width: 'min-w-32', align: 'left', defaultVisible: true },
  { key: 'supply', label: 'Party / Source', letter: 'E', type: 'text', width: 'min-w-44', align: 'left', defaultVisible: true },
  { key: 'hsn', label: 'HSN', letter: 'F', type: 'text', width: 'min-w-24', align: 'left', defaultVisible: false },
  { key: 'batch', label: 'Batch', letter: 'G', type: 'text', width: 'min-w-28', align: 'left', defaultVisible: true },
  { key: 'qty', label: 'Qty Change', letter: 'H', type: 'number', format: 'int', width: 'min-w-28', align: 'right', agg: 'sum', defaultVisible: true },
  { key: 'uom', label: 'UOM', letter: 'I', type: 'text', width: 'min-w-20', align: 'left', defaultVisible: true },
  { key: 'qtyh', label: 'Balance After', letter: 'J', type: 'number', format: 'int', width: 'min-w-32', align: 'right', agg: 'avg', defaultVisible: true },
  { key: 'rate', label: 'Rate', letter: 'K', type: 'number', format: 'currency', width: 'min-w-28', align: 'right', agg: 'avg', defaultVisible: true },
  { key: 'cost_rate', label: 'Cost Rate', letter: 'L', type: 'number', format: 'currency', width: 'min-w-28', align: 'right', agg: 'avg', defaultVisible: false },
  { key: 'total', label: 'Total Value', letter: 'M', type: 'number', format: 'currency', width: 'min-w-40', align: 'right', agg: 'sum', defaultVisible: true },
  { key: 'grate', label: 'GST %', letter: 'N', type: 'number', format: 'percent', width: 'min-w-24', align: 'right', agg: 'avg', defaultVisible: false },
  { key: 'item_narration', label: 'Narration', letter: 'O', type: 'text', width: 'min-w-52', align: 'left', defaultVisible: false },
];

const PRESET_OPTIONS: Array<{ id: PresetId; label: string }> = [
  { id: 'all', label: 'All Movements' },
  { id: 'stock_in', label: 'Stock In (+)' },
  { id: 'stock_out', label: 'Stock Out (-)' },
  { id: 'adjustments', label: 'Adjustments' },
  { id: 'zero_balance', label: 'Zero / Low Bal' },
];

const DENSITY_OPTIONS: Array<{ id: DensityMode; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'normal', label: 'Normal' },
  { id: 'relaxed', label: 'Relaxed' },
];

const BAR_WIDTH_STEPS = [
  'w-0', 'w-1/12', 'w-2/12', 'w-3/12', 'w-4/12', 'w-5/12',
  'w-6/12', 'w-7/12', 'w-8/12', 'w-9/12', 'w-10/12', 'w-11/12', 'w-full',
] as const;

const { movements, movementsTotal, fetchMovements, loading } = useInventory();
const api = useApi();
const toast = useToast();

const exportingExcel = ref(false);
const serverFilters = reactive({
  startDate: '',
  endDate: '',
  limit: 1000,
});

// Grid state
const globalSearch = ref('');
const activePreset = ref<PresetId | 'custom'>('all');
const sorts = ref<Array<{ key: string; dir: 'asc' | 'desc' }>>([]);
const columnFilters = ref<Record<string, ColumnFilterState>>({});
const visibleColKeys = ref<Set<string>>(new Set(COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key)));
const freezeFirstCols = ref(true);
const density = ref<DensityMode>('normal');
const conditionalFormatting = ref(true);
const colManagerOpen = ref(false);
const multiSortMode = ref(false);
const page = ref(1);
const pageSize = ref<string>('25');

const selectedRowIds = ref<Set<string>>(new Set());
const activeCell = ref<{ rowId: string; colKey: string } | null>(null);

const aggModes = reactive<Record<string, AggMode>>({
  qty: 'sum',
  qtyh: 'avg',
  rate: 'avg',
  cost_rate: 'avg',
  total: 'sum',
  grate: 'avg',
});

// Dropdown staged state
const openDropdownCol = ref<string | null>(null);
const stagedConditionOpen = ref(false);
const stagedCondition = reactive<ConditionFilter>({ op: 'none', val1: '', val2: '' });
const stagedSearch = ref('');
const stagedSelectedValues = ref<Set<string>>(new Set());
const stagedAvailableValues = ref<Array<{ raw: string; label: string; count: number }>>([]);

const visibleColumns = computed(() => COLUMNS.filter((c) => visibleColKeys.value.has(c.key)));

const normalizedRows = computed(() => {
  return (movements.value || []).map((m, idx) => {
    const bdate = m.bdate
      ? String(m.bdate).slice(0, 10)
      : m.createdAt
        ? new Date(m.createdAt).toISOString().slice(0, 10)
        : '';
    return {
      ...m,
      _rowId: String(m.id || m._id || `row-${idx}`),
      bdate,
      bno: m.bno || 'MANUAL',
      supply: m.supply || 'INTERNAL',
      hsn: m.hsn || '',
      batch: m.batch || '',
      uom: m.uom || 'PCS',
      qty: Number(m.qty ?? 0),
      qtyh: Number(m.qtyh ?? 0),
      rate: Number(m.rate ?? 0),
      cost_rate: m.cost_rate != null ? Number(m.cost_rate) : 0,
      total: Number(m.total ?? Math.abs(Number(m.qty || 0) * Number(m.rate || 0))),
      grate: Number(m.grate ?? 0),
      item_narration: m.item_narration || '',
    } as Record<string, any>;
  });
});

function getColMeta(key: string): ColumnDef | undefined {
  return COLUMNS.find((c) => c.key === key);
}

function rawKey(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  return String(val);
}

function formatCellValue(col: ColumnDef, val: unknown): string {
  if (val === '' || val === null || val === undefined) return '';
  if (col.type === 'date') {
    return formatDate(String(val), String(val));
  }
  if (col.type === 'number') {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val);
    if (col.format === 'currency') {
      return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (col.format === 'percent') {
      return `${num.toFixed(1)}%`;
    }
    return num.toLocaleString('en-IN');
  }
  return String(val);
}

function displayFilterLabel(col: ColumnDef, raw: string): string {
  if (raw === '') return '(Blanks)';
  return formatCellValue(col, col.type === 'number' ? Number(raw) : raw);
}

function hasColumnFilter(colKey: string): boolean {
  const f = columnFilters.value[colKey];
  if (!f) return false;
  return f.selectedValues instanceof Set || (f.condition && f.condition.op !== 'none');
}

function getSortEntry(colKey: string) {
  const idx = sorts.value.findIndex((s) => s.key === colKey);
  if (idx < 0) return null;
  const item = sorts.value[idx]!;
  return { ...item, priority: idx + 1 };
}

function evaluateCondition(row: Record<string, any>, col: ColumnDef, cond: ConditionFilter, contextRows: Record<string, any>[]): boolean {
  if (!cond || !cond.op || cond.op === 'none') return true;
  const val = row[col.key];
  const op = cond.op;

  if (col.type === 'text') {
    const s = String(val ?? '').toLowerCase();
    const v1 = String(cond.val1 ?? '').toLowerCase();
    switch (op) {
      case 'equals': return s === v1;
      case 'not_equals': return s !== v1;
      case 'begins_with': return s.startsWith(v1);
      case 'ends_with': return s.endsWith(v1);
      case 'contains': return s.includes(v1);
      case 'not_contains': return !s.includes(v1);
      default: return true;
    }
  }

  if (col.type === 'number') {
    const num = Number(val);
    if (Number.isNaN(num)) return false;
    const n1 = Number(cond.val1);
    const n2 = Number(cond.val2);
    switch (op) {
      case 'equals': return cond.val1 === '' ? true : num === n1;
      case 'not_equals': return cond.val1 === '' ? true : num !== n1;
      case 'gt': return cond.val1 === '' ? true : num > n1;
      case 'gte': return cond.val1 === '' ? true : num >= n1;
      case 'lt': return cond.val1 === '' ? true : num < n1;
      case 'lte': return cond.val1 === '' ? true : num <= n1;
      case 'between': {
        const lo = cond.val1 === '' ? -Infinity : Math.min(n1, cond.val2 === '' ? n1 : n2);
        const hi = cond.val2 === '' ? Infinity : Math.max(cond.val1 === '' ? n2 : n1, n2);
        return num >= lo && num <= hi;
      }
      case 'above_avg': {
        const avg = contextRows.reduce((acc, r) => acc + Number(r[col.key] || 0), 0) / (contextRows.length || 1);
        return num > avg;
      }
      case 'below_avg': {
        const avg = contextRows.reduce((acc, r) => acc + Number(r[col.key] || 0), 0) / (contextRows.length || 1);
        return num < avg;
      }
      case 'top_10': {
        const sortedDesc = contextRows.map((r) => Number(r[col.key] || 0)).sort((a, b) => b - a);
        const cutoff = sortedDesc[Math.min(9, sortedDesc.length - 1)] ?? -Infinity;
        return num >= cutoff;
      }
      default: return true;
    }
  }

  if (col.type === 'date') {
    const d = String(val ?? '');
    const d1 = String(cond.val1 ?? '');
    const d2 = String(cond.val2 ?? '');
    switch (op) {
      case 'equals': return !d1 || d === d1;
      case 'before': return !d1 || (d !== '' && d < d1);
      case 'after': return !d1 || (d !== '' && d > d1);
      case 'between': {
        const lo = d1 || '0000-01-01';
        const hi = d2 || '9999-12-31';
        return d !== '' && d >= (lo <= hi ? lo : hi) && d <= (lo <= hi ? hi : lo);
      }
      default: return true;
    }
  }

  return true;
}

function rowMatchesPreset(row: Record<string, any>): boolean {
  switch (activePreset.value) {
    case 'stock_in': return Number(row.qty) > 0;
    case 'stock_out': return Number(row.qty) < 0;
    case 'adjustments': return String(row.type).toUpperCase() === 'ADJUSTMENT';
    case 'zero_balance': return Number(row.qtyh) <= 0;
    default: return true;
  }
}

function filterRows(excludeColKey: string | null = null): Record<string, any>[] {
  const q = globalSearch.value.trim().toLowerCase();
  const baseRows = normalizedRows.value.filter((row) => {
    if (!rowMatchesPreset(row)) return false;
    if (q) {
      const hay = COLUMNS.map((c) => String(row[c.key] ?? '')).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return baseRows.filter((row) => {
    for (const [colKey, f] of Object.entries(columnFilters.value)) {
      if (colKey === excludeColKey) continue;
      const col = getColMeta(colKey);
      if (!col) continue;
      if (f.selectedValues instanceof Set && !f.selectedValues.has(rawKey(row[colKey]))) {
        return false;
      }
      if (f.condition && f.condition.op !== 'none' && !evaluateCondition(row, col, f.condition, baseRows)) {
        return false;
      }
    }
    return true;
  });
}

const processedRows = computed(() => {
  const filtered = filterRows(null);
  if (sorts.value.length === 0) return filtered;

  return [...filtered].sort((a, b) => {
    for (const s of sorts.value) {
      const col = getColMeta(s.key);
      if (!col) continue;
      const va = a[s.key];
      const vb = b[s.key];
      let cmp = 0;

      if (col.type === 'number') {
        cmp = Number(va || 0) - Number(vb || 0);
      } else {
        cmp = String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      }

      if (cmp !== 0) return s.dir === 'asc' ? cmp : -cmp;
    }
    return 0;
  });
});

const totalPages = computed(() => {
  if (pageSize.value === 'all') return 1;
  const size = Number(pageSize.value) || 25;
  return Math.max(1, Math.ceil(processedRows.value.length / size));
});

watch(totalPages, (tp) => {
  if (page.value > tp) page.value = tp;
});

const pageStartIndex = computed(() => {
  if (pageSize.value === 'all') return 0;
  const size = Number(pageSize.value) || 25;
  const clampedPage = Math.min(page.value, totalPages.value);
  return (clampedPage - 1) * size;
});

const pageRows = computed(() => {
  if (pageSize.value === 'all') return processedRows.value;
  const size = Number(pageSize.value) || 25;
  return processedRows.value.slice(pageStartIndex.value, pageStartIndex.value + size);
});

const selectedProcessedRows = computed(() => processedRows.value.filter((r) => selectedRowIds.value.has(r._rowId)));
const footerTargetRows = computed(() => (selectedProcessedRows.value.length > 0 ? selectedProcessedRows.value : processedRows.value));

const maxTotalValue = computed(() =>
  processedRows.value.reduce((max, r) => Math.max(max, Math.abs(Number(r.total || 0))), 0)
);

const isPageAllSelected = computed(() => {
  if (pageRows.value.length === 0) return false;
  return pageRows.value.every((r) => selectedRowIds.value.has(r._rowId));
});

const isPageSomeSelected = computed(() => {
  const count = pageRows.value.filter((r) => selectedRowIds.value.has(r._rowId)).length;
  return count > 0 && count < pageRows.value.length;
});

const densityPaddingClass = computed(() => {
  if (density.value === 'compact') return 'py-1.5 text-xs';
  if (density.value === 'relaxed') return 'py-3.5 text-sm';
  return 'py-2.5 text-xs';
});

const paginationSummaryText = computed(() => {
  const total = processedRows.value.length;
  if (total === 0) return 'Showing 0 records';
  const start = pageStartIndex.value + 1;
  const end = Math.min(pageStartIndex.value + pageRows.value.length, total);
  return `Showing ${start}–${end} of ${total.toLocaleString()} filtered movements`;
});

const activeCellInfo = computed(() => {
  if (!activeCell.value) {
    return { coord: '—', meta: 'Click a cell to inspect', value: '' };
  }
  const { rowId, colKey } = activeCell.value;
  const rowIdx = processedRows.value.findIndex((r) => r._rowId === rowId);
  const col = getColMeta(colKey);
  if (rowIdx === -1 || !col) {
    return { coord: '—', meta: 'Click a cell to inspect', value: '' };
  }
  const row = processedRows.value[rowIdx]!;
  const coord = `${col.letter}${rowIdx + 1}`;
  const meta = `${col.label} (${row.bno || 'MANUAL'})`;

  if (colKey === 'total') {
    const qty = Number(row.qty || 0);
    const rate = Number(row.rate || 0);
    const disc = Number(row.disc || 0);
    const base = `= |${qty}| × ₹${rate.toFixed(2)}${disc ? ` - ${disc}% disc` : ''}  // ${formatCellValue(col, row.total)}`;
    return { coord, meta, value: base };
  }
  if (colKey === 'qtyh') {
    return {
      coord,
      meta,
      value: `Balance After: ${Number(row.qtyh || 0).toLocaleString()} ${row.uom} (Movement: ${Number(row.qty) > 0 ? '+' : ''}${row.qty})`,
    };
  }
  return {
    coord,
    meta,
    value: String(row[colKey] ?? ''),
  };
});

const activePills = computed(() => {
  const pills: Array<{ id: string; label: string; tone: 'filter' | 'sort'; clear: () => void }> = [];

  if (globalSearch.value.trim()) {
    pills.push({
      id: 'search',
      label: `Search: "${globalSearch.value.trim()}"`,
      tone: 'filter',
      clear: () => {
        globalSearch.value = '';
        page.value = 1;
      },
    });
  }

  if (activePreset.value !== 'all' && activePreset.value !== 'custom') {
    const presetLabel = PRESET_OPTIONS.find((p) => p.id === activePreset.value)?.label || activePreset.value;
    pills.push({
      id: 'preset',
      label: `Preset: ${presetLabel}`,
      tone: 'filter',
      clear: () => {
        activePreset.value = 'all';
        page.value = 1;
      },
    });
  }

  for (const [colKey, f] of Object.entries(columnFilters.value)) {
    const col = getColMeta(colKey);
    if (!col) continue;
    if (f.selectedValues instanceof Set) {
      pills.push({
        id: `cf-val-${colKey}`,
        label: `${col.label}: ${f.selectedValues.size} selected`,
        tone: 'filter',
        clear: () => clearColumnFilter(colKey),
      });
    }
    if (f.condition && f.condition.op !== 'none') {
      pills.push({
        id: `cf-cond-${colKey}`,
        label: `${col.label} (${f.condition.op}${f.condition.val1 ? ` ${f.condition.val1}` : ''})`,
        tone: 'filter',
        clear: () => clearColumnFilter(colKey),
      });
    }
  }

  sorts.value.forEach((s, idx) => {
    const col = getColMeta(s.key);
    if (!col) return;
    pills.push({
      id: `sort-${s.key}`,
      label: `Sort ${sorts.value.length > 1 ? `#${idx + 1} ` : ''}${col.label} ${s.dir === 'asc' ? '↑' : '↓'}`,
      tone: 'sort',
      clear: () => clearSortForColumn(s.key),
    });
  });

  return pills;
});

function getStickyClasses(colKey: string, isHeader: boolean, isFooter: boolean, isRowSelected: boolean): string {
  if (!freezeFirstCols.value) return '';
  const dateVisible = visibleColKeys.value.has('bdate');
  const itemVisible = visibleColKeys.value.has('item');

  const bgClass = isHeader
    ? 'bg-slate-100 dark:bg-zinc-800'
    : isFooter
      ? 'bg-slate-50 dark:bg-zinc-800'
      : isRowSelected
        ? 'bg-blue-50 dark:bg-blue-950/60'
        : 'bg-white dark:bg-zinc-900';
  const zClass = isHeader ? 'z-30' : 'z-10';

  if (colKey === '__chk') {
    const isLast = !dateVisible && !itemVisible;
    return `sticky left-0 ${zClass} ${bgClass} ${isLast ? 'border-r-2 border-r-slate-300 dark:border-r-zinc-600' : ''}`;
  }
  if (colKey === '__rownum') {
    const isLast = !dateVisible && !itemVisible;
    return `sticky left-10 ${zClass} ${bgClass} ${isLast ? 'border-r-2 border-r-slate-300 dark:border-r-zinc-600' : ''}`;
  }
  if (colKey === 'bdate' && dateVisible) {
    const isLast = !itemVisible;
    return `sticky left-[84px] ${zClass} ${bgClass} ${isLast ? 'border-r-2 border-r-slate-300 dark:border-r-zinc-600' : ''}`;
  }
  if (colKey === 'item' && itemVisible) {
    const leftOffset = dateVisible ? 'left-[212px]' : 'left-[84px]';
    return `sticky ${leftOffset} ${zClass} ${bgClass} border-r-2 border-r-slate-300 dark:border-r-zinc-600`;
  }
  return '';
}

function getTypePillClass(type: string): string {
  switch (String(type).toUpperCase()) {
    case 'PURCHASE':
      return 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300';
    case 'SALE':
      return 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300';
    case 'CREDIT_NOTE':
      return 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
    case 'DEBIT_NOTE':
      return 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';
    default:
      return 'border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300';
  }
}

function getDataBarWidthClass(value: number, maxVal: number): string {
  if (!maxVal || value <= 0) return 'w-0';
  const step = Math.max(1, Math.min(12, Math.round((value / maxVal) * 12)));
  return BAR_WIDTH_STEPS[step] || 'w-0';
}

function getSortLabels(type: ColumnType): [string, string] {
  if (type === 'number') return ['Sort Smallest to Largest', 'Sort Largest to Smallest'];
  if (type === 'date') return ['Sort Oldest to Newest', 'Sort Newest to Oldest'];
  return ['Sort A to Z', 'Sort Z to A'];
}

function getConditionOperators(type: ColumnType) {
  if (type === 'number') {
    return [
      { op: 'none', label: 'None (No number filter)' },
      { op: 'equals', label: 'Equals...' },
      { op: 'not_equals', label: 'Does Not Equal...' },
      { op: 'gt', label: 'Greater Than...' },
      { op: 'gte', label: 'Greater Than or Equal To...' },
      { op: 'lt', label: 'Less Than...' },
      { op: 'lte', label: 'Less Than or Equal To...' },
      { op: 'between', label: 'Between...' },
      { op: 'above_avg', label: 'Above Average' },
      { op: 'below_avg', label: 'Below Average' },
      { op: 'top_10', label: 'Top 10 Items' },
    ];
  }
  if (type === 'date') {
    return [
      { op: 'none', label: 'None (No date filter)' },
      { op: 'equals', label: 'Equals...' },
      { op: 'before', label: 'Before...' },
      { op: 'after', label: 'After...' },
      { op: 'between', label: 'Between...' },
    ];
  }
  return [
    { op: 'none', label: 'None (No text filter)' },
    { op: 'equals', label: 'Equals...' },
    { op: 'not_equals', label: 'Does Not Equal...' },
    { op: 'begins_with', label: 'Begins With...' },
    { op: 'ends_with', label: 'Ends With...' },
    { op: 'contains', label: 'Contains...' },
    { op: 'not_contains', label: 'Does Not Contain...' },
  ];
}

function operatorNeedsInputs(op: string): number {
  if (['none', 'above_avg', 'below_avg', 'top_10'].includes(op)) return 0;
  if (op === 'between') return 2;
  return 1;
}

// Column filter dropdown actions
function openColumnDropdown(colKey: string) {
  if (openDropdownCol.value === colKey) {
    openDropdownCol.value = null;
    return;
  }
  const col = getColMeta(colKey);
  if (!col) return;

  openDropdownCol.value = colKey;
  colManagerOpen.value = false;
  stagedSearch.value = '';

  const contextRows = filterRows(colKey);
  const counts = new Map<string, number>();
  contextRows.forEach((r) => {
    const rk = rawKey(r[colKey]);
    counts.set(rk, (counts.get(rk) || 0) + 1);
  });

  const available = Array.from(counts.entries())
    .map(([raw, count]) => ({ raw, label: displayFilterLabel(col, raw), count }))
    .sort((a, b) => {
      if (a.raw === '') return 1;
      if (b.raw === '') return -1;
      if (col.type === 'number') return Number(a.raw) - Number(b.raw);
      return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
    });

  stagedAvailableValues.value = available;

  const existing = columnFilters.value[colKey];
  if (existing?.selectedValues instanceof Set) {
    stagedSelectedValues.value = new Set(existing.selectedValues);
  } else {
    stagedSelectedValues.value = new Set(available.map((v) => v.raw));
  }

  if (existing?.condition) {
    stagedCondition.op = existing.condition.op;
    stagedCondition.val1 = existing.condition.val1;
    stagedCondition.val2 = existing.condition.val2;
    stagedConditionOpen.value = existing.condition.op !== 'none';
  } else {
    stagedCondition.op = 'none';
    stagedCondition.val1 = '';
    stagedCondition.val2 = '';
    stagedConditionOpen.value = false;
  }
}

const filteredStagedValues = computed(() => {
  const q = stagedSearch.value.trim().toLowerCase();
  if (!q) return stagedAvailableValues.value;
  return stagedAvailableValues.value.filter(
    (item) => item.label.toLowerCase().includes(q) || item.raw.toLowerCase().includes(q)
  );
});

const isStagedAllSelected = computed(() => {
  if (filteredStagedValues.value.length === 0) return false;
  return filteredStagedValues.value.every((m) => stagedSelectedValues.value.has(m.raw));
});

const isStagedSomeSelected = computed(() => {
  const count = filteredStagedValues.value.filter((m) => stagedSelectedValues.value.has(m.raw)).length;
  return count > 0 && count < filteredStagedValues.value.length;
});

function toggleStagedSelectAll(checked: boolean) {
  const next = new Set(stagedSelectedValues.value);
  if (checked) {
    filteredStagedValues.value.forEach((m) => next.add(m.raw));
  } else {
    filteredStagedValues.value.forEach((m) => next.delete(m.raw));
  }
  stagedSelectedValues.value = next;
}

function toggleStagedValue(raw: string, checked: boolean) {
  const next = new Set(stagedSelectedValues.value);
  if (checked) next.add(raw);
  else next.delete(raw);
  stagedSelectedValues.value = next;
}

function commitDropdownFilter(colKey: string) {
  const allSelected = stagedAvailableValues.value.every((v) => stagedSelectedValues.value.has(v.raw));
  const hasCond = stagedCondition.op !== 'none';

  const nextFilters = { ...columnFilters.value };
  if (allSelected && !hasCond) {
    delete nextFilters[colKey];
  } else {
    nextFilters[colKey] = {
      selectedValues: allSelected ? null : new Set(stagedSelectedValues.value),
      condition: hasCond ? { ...stagedCondition } : { op: 'none', val1: '', val2: '' },
    };
  }
  columnFilters.value = nextFilters;
  page.value = 1;
  openDropdownCol.value = null;
}

function clearColumnFilter(colKey: string) {
  const nextFilters = { ...columnFilters.value };
  delete nextFilters[colKey];
  columnFilters.value = nextFilters;
  page.value = 1;
  openDropdownCol.value = null;
}

function applySort(colKey: string, dir: 'asc' | 'desc', isMulti: boolean) {
  if (isMulti) {
    const existingIdx = sorts.value.findIndex((s) => s.key === colKey);
    const next = [...sorts.value];
    if (existingIdx >= 0) next[existingIdx] = { key: colKey, dir };
    else next.push({ key: colKey, dir });
    sorts.value = next;
  } else {
    sorts.value = [{ key: colKey, dir }];
  }
  page.value = 1;
}

function onHeaderSortClick(colKey: string, e: MouseEvent) {
  const current = getSortEntry(colKey);
  const nextDir = current?.dir === 'asc' ? 'desc' : 'asc';
  applySort(colKey, nextDir, e.shiftKey || multiSortMode.value);
}

function clearSortForColumn(colKey: string) {
  sorts.value = sorts.value.filter((s) => s.key !== colKey);
  page.value = 1;
}

function applyPreset(presetId: PresetId) {
  activePreset.value = presetId;
  page.value = 1;
}

function onGlobalSearchInput() {
  page.value = 1;
}

function resetAllFiltersAndSorts() {
  globalSearch.value = '';
  activePreset.value = 'all';
  columnFilters.value = {};
  sorts.value = [];
  openDropdownCol.value = null;
  page.value = 1;
}

function toggleColManager() {
  colManagerOpen.value = !colManagerOpen.value;
  if (colManagerOpen.value) openDropdownCol.value = null;
}

function toggleColVisibility(key: string, checked: boolean) {
  const next = new Set(visibleColKeys.value);
  if (checked) next.add(key);
  else if (next.size > 1) next.delete(key);
  visibleColKeys.value = next;
}

function resetColumns() {
  visibleColKeys.value = new Set(COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key));
  freezeFirstCols.value = true;
}

function toggleRowSelect(rowId: string, checked: boolean) {
  const next = new Set(selectedRowIds.value);
  if (checked) next.add(rowId);
  else next.delete(rowId);
  selectedRowIds.value = next;
}

function toggleSelectPage(checked: boolean) {
  const next = new Set(selectedRowIds.value);
  pageRows.value.forEach((r) => {
    if (checked) next.add(r._rowId);
    else next.delete(r._rowId);
  });
  selectedRowIds.value = next;
}

function selectAllFiltered() {
  selectedRowIds.value = new Set(processedRows.value.map((r) => r._rowId));
}

function selectActiveCell(rowId: string, colKey: string) {
  activeCell.value = { rowId, colKey };
}

function formatAggregation(col: ColumnDef, rows: Record<string, any>[], mode: AggMode): string {
  if (rows.length === 0) return mode === 'count' ? '0 rows' : formatCellValue(col, 0);
  if (mode === 'count') return `${rows.length.toLocaleString()} rows`;
  const nums = rows.map((r) => Number(r[col.key] || 0));
  let result = 0;
  switch (mode) {
    case 'sum': result = nums.reduce((a, b) => a + b, 0); break;
    case 'avg': result = nums.reduce((a, b) => a + b, 0) / nums.length; break;
    case 'min': result = Math.min(...nums); break;
    case 'max': result = Math.max(...nums); break;
  }
  return formatCellValue(col, result);
}

async function loadMovements() {
  await fetchMovements({
    limit: serverFilters.limit,
    startDate: serverFilters.startDate || undefined,
    endDate: serverFilters.endDate || undefined,
  });
  page.value = 1;
}

async function exportExcel() {
  exportingExcel.value = true;
  try {
    await api.download('/inventory/movements/export', `Stock_Movements_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.add({ title: 'Exported Excel', description: 'Stock_Movements.xlsx downloaded', color: 'success' });
  } catch (err: any) {
    toast.add({ title: 'Export Failed', description: err?.message || 'Could not export Excel', color: 'error' });
  } finally {
    exportingExcel.value = false;
  }
}

function exportCsv(rows: Record<string, any>[], filename: string) {
  if (rows.length === 0) {
    toast.add({ title: 'Nothing to Export', description: 'No matching rows to export.', color: 'warning' });
    return;
  }
  const cols = visibleColumns.value;
  const escapeCsv = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = cols.map((c) => escapeCsv(c.label)).join(',');
  const dataLines = rows.map((r) => cols.map((c) => escapeCsv(r[c.key])).join(','));
  const blob = new Blob([[headerLine, ...dataLines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast.add({ title: 'Exported CSV', description: `${rows.length} rows exported to ${filename}`, color: 'success' });
}

async function copyAsTsv(rows: Record<string, any>[]) {
  if (rows.length === 0) {
    toast.add({ title: 'Nothing to Copy', description: 'No matching rows to copy.', color: 'warning' });
    return;
  }
  const cols = visibleColumns.value;
  const header = cols.map((c) => c.label).join('\t');
  const body = rows.map((r) => cols.map((c) => String(r[c.key] ?? '').replace(/\t|\n/g, ' ')).join('\t'));
  const tsv = [header, ...body].join('\n');
  try {
    await navigator.clipboard.writeText(tsv);
    toast.add({ title: 'Copied TSV', description: `${rows.length} rows copied for Excel / Sheets`, color: 'success' });
  } catch {
    toast.add({ title: 'Copy Failed', description: 'Clipboard permission denied', color: 'error' });
  }
}

function printGrid() {
  window.print();
}

function handleDocumentClick() {
  openDropdownCol.value = null;
  colManagerOpen.value = false;
}

function handleKeyDown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement)?.tagName || '';
  const inInput = ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag);

  if (e.key === 'Escape') {
    openDropdownCol.value = null;
    colManagerOpen.value = false;
    return;
  }

  if (inInput || !activeCell.value) return;

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    const cols = visibleColumns.value;
    const rows = pageRows.value;
    const rIdx = rows.findIndex((r) => r._rowId === activeCell.value!.rowId);
    const cIdx = cols.findIndex((c) => c.key === activeCell.value!.colKey);
    if (rIdx === -1 || cIdx === -1) return;

    let nr = rIdx;
    let nc = cIdx;
    if (e.key === 'ArrowUp') nr = Math.max(0, rIdx - 1);
    if (e.key === 'ArrowDown') nr = Math.min(rows.length - 1, rIdx + 1);
    if (e.key === 'ArrowLeft') nc = Math.max(0, cIdx - 1);
    if (e.key === 'ArrowRight') nc = Math.min(cols.length - 1, cIdx + 1);

    const nextRow = rows[nr];
    const nextCol = cols[nc];
    if (nextRow && nextCol) {
      activeCell.value = { rowId: nextRow._rowId, colKey: nextCol.key };
    }
  }
}

onMounted(() => {
  loadMovements();
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleKeyDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick);
  document.removeEventListener('keydown', handleKeyDown);
});
</script>
