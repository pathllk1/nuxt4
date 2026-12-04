<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Header Banner -->
    <div class="bg-gradient-to-br from-emerald-700 via-teal-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="absolute right-10 bottom-0 w-1/3 h-full bg-white/5 skew-x-12 pointer-events-none"></div>

      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 backdrop-blur-md rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-100 border border-white/15">
            Inventory &amp; Batches
          </span>
          <span class="px-3 py-1 bg-teal-400/20 backdrop-blur-md text-teal-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-teal-300/20">
            WAC Valuation &amp; Multi-Batch
          </span>
        </div>

        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Stock, Batches &amp; Inventory Guide</h2>
          <p class="text-xs font-medium text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            Rules for keyboard-driven Stock Browser navigation, multi-batch expansion, Stock Master registration, physical stock adjustments, WAC valuation, and GST/DayBook analyzers.
          </p>
        </div>

        <!-- Quick-Jump Section Pills -->
        <div class="flex flex-wrap gap-2 pt-1">
          <button
            v-for="nav in sectionLinks"
            :key="nav.id"
            type="button"
            @click="scrollToSection(nav.id)"
            class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white transition cursor-pointer"
          >
            {{ nav.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Section 1: Stock Browser & Multi-Batch Selection -->
    <section id="inv-browser" class="space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
          <UIcon name="i-heroicons-magnifying-glass-circle" class="w-4.5 h-4.5 text-emerald-600" />
          <span>Stock Browser (<kbd class="kbd-badge">F2</kbd>) &amp; Multi-Batch Navigation</span>
        </h3>
        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Item, HSN, Part No &amp; OEM Search
        </span>
      </div>

      <div class="bg-white dark:bg-zinc-800 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="flex items-start gap-3">
            <div class="step-badge bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">1</div>
            <div>
              <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Multi-Field Instant Search</h4>
              <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Opening the Stock Browser auto-focuses the search bar. Typing filters across <strong>Item Description</strong>, <strong>HSN</strong>, <strong>Part No (P/N)</strong>, and <strong>OEM / Brand</strong> and resets highlight to row #1.
              </p>
            </div>
          </div>

          <div class="flex items-start gap-3">
            <div class="step-badge bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">2</div>
            <div>
              <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Expanding Multi-Batch Items</h4>
              <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Pressing <kbd class="kbd-badge">Enter</kbd> on a multi-batch item expands its batch table and places active focus on <strong>Batch #1</strong>. Pressing <kbd class="kbd-badge">Enter</kbd> again while still on the parent row selects Batch #1 immediately.
              </p>
            </div>
          </div>

          <div class="flex items-start gap-3">
            <div class="step-badge bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">3</div>
            <div>
              <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Selecting a Specific Batch</h4>
              <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Use <kbd class="kbd-badge">↓</kbd> or <kbd class="kbd-badge">↑</kbd> to step across batch sub-rows (viewing Batch No, Expiry, Available Qty, Rate, GST %, and MRP). Press <kbd class="kbd-badge">Enter</kbd> to load that batch into the cart.
              </p>
            </div>
          </div>

          <div class="flex items-start gap-3">
            <div class="step-badge bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">4</div>
            <div>
              <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Two-Stage <kbd class="kbd-badge">ESC</kbd> &amp; Quick Create / Edit</h4>
              <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                If a batch list is expanded, the first <kbd class="kbd-badge">ESC</kbd> collapses it; the second <kbd class="kbd-badge">ESC</kbd> closes the browser. Press <kbd class="kbd-badge">F5</kbd> / <kbd class="kbd-badge">Insert</kbd> / <kbd class="kbd-badge">Ctrl + N</kbd> / <kbd class="kbd-badge">Alt + C</kbd> to create a new stock item, or <kbd class="kbd-badge">F3</kbd> / <kbd class="kbd-badge">Ctrl + E</kbd> / <kbd class="kbd-badge">Alt + E</kbd> to edit the highlighted item.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 2: Stock Master Registration & Editing -->
    <section id="inv-master" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-cube" class="w-4.5 h-4.5 text-indigo-600" />
        <span>Stock Master Registration &amp; Multi-Batch Pricing Matrix</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-3">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-zinc-700 pb-2">
            <span class="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">1. Item Specifications</span>
            <span class="text-[10px] font-bold text-slate-400">Opening Stock Master</span>
          </div>
          <ul class="space-y-2 text-xs text-slate-600 dark:text-zinc-300">
            <li class="flex items-start gap-2">
              <span class="text-emerald-600 font-black">•</span>
              <span><strong>Required Fields:</strong> <code class="font-mono text-[10px]">Item Description / Name *</code> and <code class="font-mono text-[10px]">HSN / SAC Code *</code>.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-emerald-600 font-black">•</span>
              <span><strong>Classification:</strong> Optional <code class="font-mono text-[10px]">SKU / Part No</code>, <code class="font-mono text-[10px]">OEM / Brand</code>, and <code class="font-mono text-[10px]">Min Reorder Level</code>.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-emerald-600 font-black">•</span>
              <span><strong>Auto-Sync Defaults:</strong> Changing <strong>Default UOM</strong> (<code class="font-mono text-[10px]">PCS, NOS, KGS, LTR, BOX, MTR, SET, PAC, UNT</code>) or <strong>Default GST %</strong> (<code class="font-mono text-[10px]">0, 5, 12, 18, 28</code>) automatically syncs across all batch rows.</span>
            </li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-3">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-zinc-700 pb-2">
            <span class="text-xs font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">2. Batch Matrix &amp; Shortcuts</span>
            <span class="text-[10px] font-bold text-slate-400">Zero-Mouse Entry</span>
          </div>
          <ul class="space-y-2 text-xs text-slate-600 dark:text-zinc-300">
            <li class="flex items-start gap-2">
              <span class="text-indigo-600 font-black">•</span>
              <span><strong>Per-Batch Fields:</strong> Batch No, Opening Qty, UOM, Purchase Rate (₹), Sale Rate / Unit (₹), MRP (₹), GST %, and Expiry Date. Live totals show total opening stock &amp; valuation.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-indigo-600 font-black">•</span>
              <span><strong>Add Batch Row:</strong> Press <kbd class="kbd-badge">Insert</kbd> or <kbd class="kbd-badge">Ctrl + N</kbd> anytime inside the modal to append a batch row and focus its Batch No input.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-indigo-600 font-black">•</span>
              <span><strong>Save &amp; Traversal:</strong> <kbd class="kbd-badge">Enter</kbd> steps across all inputs (and saves from the last row's Expiry Date); press <kbd class="kbd-badge">F8</kbd> or <kbd class="kbd-badge">Ctrl + S</kbd> to save immediately, or <kbd class="kbd-badge">ESC</kbd> to close.</span>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Section 3: Stock Health, Adjustments & Audit Trail -->
    <section id="inv-health" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-shield-exclamation" class="w-4.5 h-4.5 text-amber-600" />
        <span>Stock Health Signals, Adjustments &amp; Audit Trail</span>
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">Stock Health Thresholds</div>
          <div class="space-y-1.5 text-[11px]">
            <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-800 font-bold border border-rose-200">
              <span>Out of Stock</span>
              <span class="font-mono">0 units</span>
            </div>
            <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200">
              <span>Low Stock Alert</span>
              <span class="font-mono">1 – 5 units</span>
            </div>
            <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
              <span>Healthy Stock</span>
              <span class="font-mono">&gt; 5 units</span>
            </div>
          </div>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">Stock Adjustment Hub</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Use <strong>Stock Adjustment</strong> to reconcile physical counts without creating an invoice. Pick an item/batch via Stock Browser, enter a non-zero positive or negative quantity delta, and log a reference (default <code class="font-mono text-[10px]">Manual Adjustment</code>).
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-blue-600 dark:text-blue-400 uppercase tracking-wider">Movement Lifecycle Audit</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Clicking any SKU on the Inventory Dashboard or Stock Register opens its <strong>Stock History</strong> modal—tracing every inward/outward movement with entry date, bill/reference no, batch tag, delta, running balance, and unit value.
          </p>
        </div>
      </div>
    </section>

    <!-- Section 4: Valuation & Intelligence Reports -->
    <section id="inv-reports" class="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-4">
      <h3 class="text-sm font-black uppercase tracking-wider text-teal-400 flex items-center gap-2">
        <span>📊</span>
        <span>Inventory Valuation &amp; Intelligence Analyzers</span>
      </h3>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs text-slate-300">
        <div>
          <div class="font-extrabold text-white mb-1">💰 WAC Stock Valuation</div>
          <p class="leading-relaxed">Computes asset valuation per SKU using <strong>Weighted Average Cost (WAC)</strong> across batches, with 1-click Excel export.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">📈 Sales Velocity Analysis</div>
          <p class="leading-relaxed">Identifies fast-moving items, consumed quantities, and their revenue share across billing periods.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">🧾 GSTR-1 Outward Analyzer</div>
          <p class="leading-relaxed">Upload GSTR-1 JSON to inspect HSN stock consumption, B2B invoices, and consumer sales breakdowns.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">📒 DayBook Excel Analyzer</div>
          <p class="leading-relaxed">Upload DayBook / Sales Register Excel files to audit stock consumption, gross margins, vouchers, and party totals.</p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const sectionLinks = [
  { id: 'inv-browser', label: 'Stock Browser (F2)' },
  { id: 'inv-master', label: 'Stock Master & Batches' },
  { id: 'inv-health', label: 'Health & Adjustments' },
  { id: 'inv-reports', label: 'WAC & Analyzers' }
];

function scrollToSection(id: string) {
  if (!import.meta.client) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>

<style scoped>
.step-badge {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.5rem;
  font-weight: 900;
  font-size: 0.75rem;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 0.125rem;
}
.kbd-badge {
  display: inline-block;
  padding: 2px 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10px;
  font-weight: 800;
  color: #334155;
  background-color: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
}
:deep(.dark) .kbd-badge {
  color: #e2e8f0;
  background-color: #27272a;
  border-color: #3f3f46;
}
</style>
