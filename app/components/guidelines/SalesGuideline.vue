<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Header Banner -->
    <div class="bg-gradient-to-br from-blue-700 via-indigo-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="absolute right-10 bottom-0 w-1/3 h-full bg-white/5 skew-x-12 pointer-events-none"></div>

      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 backdrop-blur-md rounded-xl text-[10px] font-black uppercase tracking-widest text-blue-100 border border-white/15">
            Enterprise Accounting
          </span>
          <span class="px-3 py-1 bg-emerald-400/20 backdrop-blur-md text-emerald-200 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-400/20">
            Zero-Mouse Keyboard Driven
          </span>
          <span class="px-3 py-1 bg-white/10 backdrop-blur-md text-blue-100 rounded-xl text-[10px] font-black uppercase tracking-widest">
            Page Cheatsheet: F1 / ?
          </span>
        </div>

        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Sales &amp; Billing Operating Manual</h2>
          <p class="text-xs font-medium text-blue-100/90 mt-2 max-w-2xl leading-relaxed">
            End-to-end invoice workflow, exact keyboard traversal sequence, party &amp; consignee routing, cart cell editing rules, price history lookup, other charges, and print configuration.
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

    <!-- Document Types & Billing Modes -->
    <section id="sales-doc-types" class="space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
          <UIcon name="i-heroicons-document-text" class="w-4.5 h-4.5 text-blue-600" />
          <span>Supported Document Types &amp; Billing Modes</span>
        </h3>
        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Goods, Services &amp; Returns
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs hover:shadow-md transition-shadow">
          <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-sm mb-2.5">📄</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Sales Invoice</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">Standard GST tax invoice (<code class="font-mono text-[10px]">SALES</code>). Updates stock ledger, party balances, and GST registers.</p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs hover:shadow-md transition-shadow">
          <div class="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black text-sm mb-2.5">📋</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Proforma Invoice</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">Estimated quote (<code class="font-mono text-[10px]">PROFORMA</code>) prior to dispatch. Does not deduct stock; can be converted later.</p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs hover:shadow-md transition-shadow">
          <div class="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400 flex items-center justify-center font-black text-sm mb-2.5">🚚</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Delivery Note</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">Delivery challan (<code class="font-mono text-[10px]">DELIVERY_NOTE</code>) accompanying physical goods dispatch and transport checks.</p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs hover:shadow-md transition-shadow">
          <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center font-black text-sm mb-2.5">↩️</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Credit Note (Return)</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">Sales return linked to an original bill (<code class="font-mono text-[10px]">CN-AUTO</code>). Enter return quantities to reverse stock &amp; ledger.</p>
        </div>
      </div>

      <!-- Companion Modes Strip -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div class="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 rounded-2xl p-4 flex items-start gap-3">
          <span class="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase shrink-0">Service Mode</span>
          <p class="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug">
            On <strong>Service Sales Invoice</strong> (<code class="font-mono text-[10px]">/accounting/sales/service</code>), <kbd class="kbd-badge">F2</kbd> opens the <strong>Income Ledger Account Selector</strong> instead of Inventory Stock, allowing ledger-based billing.
          </p>
        </div>
        <div class="bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60 rounded-2xl p-4 flex items-start gap-3">
          <span class="px-2 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-black uppercase shrink-0">Purchase Mode</span>
          <p class="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug">
            On <strong>Purchase Bill / Debit Note</strong> (<code class="font-mono text-[10px]">/accounting/purchases/new</code>), traversal starts at <strong>Supplier Bill No</strong> and allows editing <strong>Batch, HSN, Unit &amp; GST %</strong> directly in every cart row.
          </p>
        </div>
      </div>
    </section>

    <!-- Field-by-Field Traversal Guide -->
    <section id="sales-traversal" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-bolt" class="w-4.5 h-4.5 text-indigo-600" />
        <span>Complete Field-by-Field Traversal Sequence</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 rounded-3xl border border-slate-200 dark:border-zinc-700 p-5 sm:p-6 shadow-xs">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- Left Column: Header, Party & Consignee -->
          <div class="space-y-4">
            <h4 class="text-xs font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest border-b border-slate-100 dark:border-zinc-700 pb-2">
              Part 1: Document, Party &amp; Consignee Header
            </h4>

            <div class="space-y-3.5">
              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">1</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Document Type (Select)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Choose Sales Invoice, Proforma, or Delivery Note. Press <kbd class="kbd-badge">Enter</kbd> to advance to Invoice Date (read-only in Edit mode).</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">2</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Invoice Date (Date Input)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Defaults to today. Press <kbd class="kbd-badge">Enter</kbd> to advance; <kbd class="kbd-badge">Backspace</kbd> returns to Document Type.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">3</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Billing From GSTIN (Multi-Branch Only)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Focused automatically via <kbd class="kbd-badge">Enter</kbd> when your firm has more than 1 GSTIN location; otherwise skipped to Transaction Type.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">4</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Transaction Type (Select)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Intra-State (CGST + SGST) or Inter-State (IGST). Auto-calculated from Firm GSTIN &amp; Customer/Consignee state when GST is ON.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">5</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Reverse Charge (Checkbox)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Press <kbd class="kbd-badge">Space</kbd> to toggle Reverse Charge. Press <kbd class="kbd-badge">Enter</kbd> to open Customer Drawer (<kbd class="kbd-badge">F3</kbd>) if no party is selected, or jump to the Party section if already chosen.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">6</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Customer Selection Drawer (<kbd class="kbd-badge">F3</kbd>)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Auto-focuses search (matches Name, GSTIN, State, Phone, or branch locations). Use <kbd class="kbd-badge">↑</kbd> <kbd class="kbd-badge">↓</kbd> + <kbd class="kbd-badge">Enter</kbd> to select, <kbd class="kbd-badge">Insert</kbd> / <kbd class="kbd-badge">Ctrl + N</kbd> to register a new party, or <kbd class="kbd-badge">Ctrl + E</kbd> / <kbd class="kbd-badge">Alt + E</kbd> to edit.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">7</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Billing Branch &amp; Ship-To / Consignee</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Selecting a party focuses <strong>Billing GSTIN / Branch</strong> (if party has multiple branches) and then the <strong>Ship to billing address</strong> toggle (<kbd class="kbd-badge">Space</kbd> to uncheck and fill separate Consignee Name, Address, GSTIN, State, PIN, Contact &amp; Instructions).</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Column: Dispatch, Cart & Save -->
          <div class="space-y-4">
            <h4 class="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest border-b border-slate-100 dark:border-zinc-700 pb-2">
              Part 2: Dispatch Details, Cart &amp; Finalization
            </h4>

            <div class="space-y-3.5">
              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">8</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Reference / PO No (Input)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Customer Purchase Order reference. Press <kbd class="kbd-badge">Enter</kbd> to advance; <kbd class="kbd-badge">Backspace</kbd> at start returns to Consignee / Ship-To toggle.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">9</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Vehicle No &amp; Dispatch Through</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Transport vehicle registration and courier/dispatch mode. Press <kbd class="kbd-badge">Enter</kbd> across each field.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">10</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Narration Notes (Textarea)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Press <kbd class="kbd-badge">Shift + Enter</kbd> for multiline text. Regular <kbd class="kbd-badge">Enter</kbd> jumps to Cart Row 1 (if items exist) or opens the Stock Browser (<kbd class="kbd-badge">F2</kbd>).</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">11</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Stock Item Browser (<kbd class="kbd-badge">F2</kbd>) &amp; Service Line (<kbd class="kbd-badge">F5</kbd>)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5"><kbd class="kbd-badge">F2</kbd> picks stock/batches and lands on the new row's <kbd class="kbd-badge">Qty</kbd> input. <kbd class="kbd-badge">F5</kbd> appends a custom non-inventory Service row and focuses <kbd class="kbd-badge">Service Name</kbd>.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">12</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Cart Row Cell Traversal</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 space-y-1">
                    <div><strong>Goods (Sales):</strong> <kbd class="kbd-badge">Qty</kbd> → <kbd class="kbd-badge">Rate</kbd> → <kbd class="kbd-badge">Disc %</kbd> → <kbd class="kbd-badge">Line Note</kbd> → Next row / <kbd class="kbd-badge">F2</kbd>.</div>
                    <div><strong>Service (<kbd class="kbd-badge">F5</kbd>) / Purchase:</strong> <kbd class="kbd-badge">Name</kbd> → <kbd class="kbd-badge">HSN</kbd> → <kbd class="kbd-badge">Qty</kbd> → <kbd class="kbd-badge">Unit</kbd> → <kbd class="kbd-badge">Rate</kbd> → <kbd class="kbd-badge">Disc %</kbd> → <kbd class="kbd-badge">GST %</kbd> → <kbd class="kbd-badge">Line Note</kbd>.</div>
                  </div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">13</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Other Charges (<kbd class="kbd-badge">F4</kbd>) &amp; Price History (<kbd class="kbd-badge">Alt + H</kbd> / <kbd class="kbd-badge">F7</kbd>)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5"><kbd class="kbd-badge">F4</kbd> adds Freight, Packaging, Insurance, or Round Off using 1-click presets &amp; COA/History autocomplete. Inside any cart row, <kbd class="kbd-badge">Alt + H</kbd> or <kbd class="kbd-badge">F7</kbd> views past party rates and applies them with <kbd class="kbd-badge">Enter</kbd>.</div>
                </div>
              </div>

              <div class="flex items-start gap-3">
                <span class="step-badge bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">14</span>
                <div>
                  <div class="text-xs font-extrabold text-slate-900 dark:text-white">Save, Export &amp; Print Config (<kbd class="kbd-badge">F8</kbd> / <kbd class="kbd-badge">Ctrl + S</kbd>, <kbd class="kbd-badge">Alt + P</kbd>)</div>
                  <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Saves document &amp; opens Print Success Modal: press <kbd class="kbd-badge">P</kbd> for PDF, <kbd class="kbd-badge">E</kbd> for Excel, or <kbd class="kbd-badge">Enter</kbd>/<kbd class="kbd-badge">ESC</kbd>/<kbd class="kbd-badge">N</kbd> for Next Bill. Press <kbd class="kbd-badge">Alt + P</kbd> anytime after saving (or in Edit mode) for Print Layout Config.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Comprehensive Master Shortcut Matrix Table -->
    <section id="sales-shortcuts" class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
          <UIcon name="i-heroicons-command-line" class="w-4.5 h-4.5 text-blue-600" />
          <span>Master Keyboard Shortcuts Reference Matrix</span>
        </h3>

        <!-- Scope Filter + Search -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative">
            <UIcon name="i-heroicons-magnifying-glass" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              v-model="shortcutSearch"
              type="text"
              placeholder="Filter key or action..."
              class="pl-7 pr-3 py-1.5 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-zinc-200 outline-none focus:border-blue-500 w-44"
            />
          </div>
          <select
            v-model="shortcutScope"
            class="px-2.5 py-1.5 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-slate-700 dark:text-zinc-200 outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="ALL">All Scopes ({{ shortcuts.length }})</option>
            <option value="Invoice">Invoice Form</option>
            <option value="Cart">Cart Table</option>
            <option value="Party">Party Drawer</option>
            <option value="Stock">Stock Browser</option>
            <option value="Charges">Other Charges</option>
            <option value="Print">Print &amp; Global</option>
          </select>
        </div>
      </div>

      <div class="bg-white dark:bg-zinc-800 rounded-3xl border border-slate-200 dark:border-zinc-700 overflow-x-auto shadow-xs">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-100/90 dark:bg-zinc-900/60 text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider border-b border-slate-200 dark:border-zinc-700">
              <th class="px-4 py-3 whitespace-nowrap">Shortcut Key</th>
              <th class="px-4 py-3 whitespace-nowrap">Module / Scope</th>
              <th class="px-4 py-3">Description &amp; Behavior</th>
              <th class="px-4 py-3 whitespace-nowrap">Post-Action Target Focus</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-zinc-700 font-medium">
            <tr
              v-for="(row, idx) in filteredShortcuts"
              :key="idx"
              class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 transition-colors"
              :class="row.highlightClass"
            >
              <td class="px-4 py-3 font-bold whitespace-nowrap">
                <div class="flex flex-wrap items-center gap-1">
                  <kbd v-for="k in row.keys" :key="k" class="kbd-badge">{{ k }}</kbd>
                </div>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider" :class="row.scopeBadgeClass">
                  {{ row.scopeLabel }}
                </span>
              </td>
              <td class="px-4 py-3 text-slate-600 dark:text-zinc-300 leading-snug">{{ row.description }}</td>
              <td class="px-4 py-3 font-semibold text-slate-500 dark:text-zinc-400">{{ row.focusTarget }}</td>
            </tr>
            <tr v-if="filteredShortcuts.length === 0">
              <td colspan="4" class="px-4 py-8 text-center text-xs font-bold text-slate-400 uppercase tracking-widest">
                No shortcuts match "{{ shortcutSearch }}"
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Modals Deep Dive: Price History, Other Charges & Print Config -->
    <section id="sales-modals" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-squares-plus" class="w-4.5 h-4.5 text-teal-600" />
        <span>Billing Sub-Modals &amp; Power Features</span>
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-blue-600 dark:text-blue-400 uppercase tracking-wider">Party-Item History</span>
            <kbd class="kbd-badge">Alt + H / F7</kbd>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Displays 6 KPI metrics (Last Billed, Lowest, Highest, Average Rate, Lifetime Qty, Purchase Cost) across 3 tabs: <strong>This Party</strong>, <strong>All Parties</strong>, and <strong>Purchase Cost</strong>. Navigate with <kbd class="kbd-badge">↑</kbd> <kbd class="kbd-badge">↓</kbd> and press <kbd class="kbd-badge">Enter</kbd> to apply rate &amp; discount to the active cart row.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">Other Charges Modal</span>
            <kbd class="kbd-badge">F4</kbd>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Includes 1-click Quick Presets (Freight, Packaging, Insurance, Loading/Unloading, Courier, Round Off) plus an autocomplete Charges Master fed from COA ledgers &amp; invoice history. Press <kbd class="kbd-badge">Insert</kbd> / <kbd class="kbd-badge">Ctrl + N</kbd> / <kbd class="kbd-badge">Alt + A</kbd> to add lines and <kbd class="kbd-badge">F8</kbd> to apply.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Print &amp; Export Config</span>
            <kbd class="kbd-badge">Alt + P</kbd>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Customize invoice copy titles (Original/Duplicate/Triplicate/Office/Blank), select printed Firm Bank Account, toggle columns (HSN, Qty, UOM, Rate, Disc %, GST %, Batch, Item Narration), and override Jurisdiction or Authorised Signatory text—with option to save as default.
          </p>
        </div>
      </div>
    </section>

    <!-- Pro Tips Card -->
    <section class="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-4">
      <h3 class="text-sm font-black uppercase tracking-wider text-teal-400 flex items-center gap-2">
        <span>💡</span>
        <span>Pro Tips &amp; Focus Memory Principles</span>
      </h3>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-300">
        <div>
          <div class="font-extrabold text-white mb-1">⚡ Rapid Keyboard Billing</div>
          <p class="leading-relaxed">Use <kbd class="kbd-badge dark">Enter</kbd> to breeze through header fields, <kbd class="kbd-badge dark">Space</kbd> for checkboxes, and <kbd class="kbd-badge dark">Backspace</kbd> on empty inputs to step backward without reaching for the mouse.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">📦 Smart Narration &amp; Cart Flow</div>
          <p class="leading-relaxed">Pressing <kbd class="kbd-badge dark">Enter</kbd> on Narration jumps directly to Cart Row 1 (if populated) or opens the <kbd class="kbd-badge dark">F2</kbd> Stock Browser. Pressing <kbd class="kbd-badge dark">Enter</kbd> on the last row's Line Note opens <kbd class="kbd-badge dark">F2</kbd> to add the next item.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">🎯 Focus Memory Restoration</div>
          <p class="leading-relaxed">Opening any modal (<kbd class="kbd-badge dark">F2</kbd>, <kbd class="kbd-badge dark">F3</kbd>, <kbd class="kbd-badge dark">F4</kbd>, or <kbd class="kbd-badge dark">Ctrl + ,</kbd>) saves your active page input and restores focus cleanly when you close with <kbd class="kbd-badge dark">ESC</kbd>.</p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

interface ShortcutRow {
  keys: string[];
  scope: 'Invoice' | 'Cart' | 'Party' | 'Stock' | 'Charges' | 'Print';
  scopeLabel: string;
  scopeBadgeClass: string;
  description: string;
  focusTarget: string;
  highlightClass?: string;
}

const sectionLinks = [
  { id: 'sales-doc-types', label: 'Document Types' },
  { id: 'sales-traversal', label: '14-Step Traversal' },
  { id: 'sales-shortcuts', label: 'Shortcuts Matrix' },
  { id: 'sales-modals', label: 'Sub-Modals' }
];

function scrollToSection(id: string) {
  if (!import.meta.client) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const shortcutSearch = ref('');
const shortcutScope = ref<string>('ALL');

const shortcuts: ShortcutRow[] = [
  {
    keys: ['Enter'],
    scope: 'Invoice',
    scopeLabel: 'Form Inputs',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Advances focus to the next data field. On Reverse Charge, opens Customer Drawer (F3) if no party is selected or jumps to Party/Consignee.',
    focusTarget: 'Next data field'
  },
  {
    keys: ['Backspace'],
    scope: 'Invoice',
    scopeLabel: 'Empty Inputs',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Reverses focus to the previous field when the input is empty or the cursor is at position 0.',
    focusTarget: 'Previous data field'
  },
  {
    keys: ['Space'],
    scope: 'Invoice',
    scopeLabel: 'Checkboxes',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Toggles Reverse Charge or Ship to Billing Address checkboxes.',
    focusTarget: 'Toggled checkbox'
  },
  {
    keys: ['Shift + Enter'],
    scope: 'Invoice',
    scopeLabel: 'Narration',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Inserts a multiline line break inside Narration or Consignee Address without advancing focus.',
    focusTarget: 'Stays in textarea'
  },
  {
    keys: ['F1', 'Shift + ?'],
    scope: 'Invoice',
    scopeLabel: 'Invoice Help',
    scopeBadgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
    description: 'Toggles the inline Sales Invoice Keyboard Cheatsheet modal.',
    focusTarget: 'Restores on close'
  },
  {
    keys: ['F2'],
    scope: 'Invoice',
    scopeLabel: 'Stock / Ledger',
    scopeBadgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    description: 'Opens Stock Item Browser (or Income Ledger Selector on Service Sales). Auto-focuses the search bar.',
    focusTarget: 'Qty input of added row',
    highlightClass: 'bg-blue-50/30 dark:bg-blue-950/20'
  },
  {
    keys: ['F3'],
    scope: 'Invoice',
    scopeLabel: 'Party Selector',
    scopeBadgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    description: 'Opens Customer / Supplier Selection Drawer and auto-focuses the party search input.',
    focusTarget: 'Branch / Ship-To / PO Ref',
    highlightClass: 'bg-blue-50/30 dark:bg-blue-950/20'
  },
  {
    keys: ['Alt + E', 'Ctrl + Shift + E'],
    scope: 'Invoice',
    scopeLabel: 'Edit Party',
    scopeBadgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    description: 'Opens Edit Party modal for the currently selected party (or opens Party Selector if none is selected).',
    focusTarget: 'Party Master Modal'
  },
  {
    keys: ['F4'],
    scope: 'Invoice',
    scopeLabel: 'Other Charges',
    scopeBadgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    description: 'Opens Other Charges & Freight modal with Quick Presets and GST distribution.',
    focusTarget: 'Restores originating field',
    highlightClass: 'bg-blue-50/30 dark:bg-blue-950/20'
  },
  {
    keys: ['F5'],
    scope: 'Cart',
    scopeLabel: 'Cart Table',
    scopeBadgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    description: 'Appends an editable Service line item row to the Sales billing cart.',
    focusTarget: 'Service Name input'
  },
  {
    keys: ['Alt + H', 'F7'],
    scope: 'Cart',
    scopeLabel: 'Cart Row',
    scopeBadgeClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300',
    description: 'Opens Party-Item Price & Purchase History modal for the active row; Enter applies the chosen rate & discount.',
    focusTarget: 'History Modal / Row Rate'
  },
  {
    keys: ['Delete', 'Ctrl + D'],
    scope: 'Cart',
    scopeLabel: 'Cart Row',
    scopeBadgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    description: 'Removes the active cart row (Delete triggers when the focused input is empty; Ctrl+D works anytime).',
    focusTarget: 'Adjacent cart row / Add btn'
  },
  {
    keys: ['F8', 'Ctrl + S'],
    scope: 'Invoice',
    scopeLabel: 'Save Bill',
    scopeBadgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    description: 'Validates and saves the invoice/note, then opens the Print & Export Success Modal.',
    focusTarget: 'Print Success Modal',
    highlightClass: 'bg-emerald-50/30 dark:bg-emerald-950/20'
  },
  {
    keys: ['F9'],
    scope: 'Invoice',
    scopeLabel: 'Reset Form',
    scopeBadgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    description: 'Prompts confirmation, discards unsaved bill changes, and resets the form.',
    focusTarget: 'Initial header input'
  },
  {
    keys: ['Alt + P', 'Ctrl + Shift + P'],
    scope: 'Print',
    scopeLabel: 'Print Config',
    scopeBadgeClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
    description: 'Opens Custom Print & Export Configuration (Copy Type, Bank Account, column toggles, legal footers) after save or in Edit mode.',
    focusTarget: 'Print Config Modal'
  },
  {
    keys: ['P', 'E', 'Enter / ESC / N'],
    scope: 'Print',
    scopeLabel: 'Success Modal',
    scopeBadgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    description: 'Inside Print Success Modal: P downloads PDF, E exports Excel, Enter / ESC / N closes and starts the Next Bill.',
    focusTarget: 'Initial input (Next Bill)'
  },
  {
    keys: ['Insert', 'Ctrl + N', 'Alt + C'],
    scope: 'Party',
    scopeLabel: 'Party Drawer',
    scopeBadgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
    description: 'Inside Party Drawer: opens Create New Party modal and auto-selects it upon save.',
    focusTarget: 'Party Master Form'
  },
  {
    keys: ['Ctrl + E', 'Alt + E'],
    scope: 'Party',
    scopeLabel: 'Party Drawer',
    scopeBadgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    description: 'Inside Party Drawer: opens Edit modal for the currently highlighted party.',
    focusTarget: 'Party Master Form'
  },
  {
    keys: ['F5', 'Insert', 'Ctrl + N', 'Alt + C'],
    scope: 'Stock',
    scopeLabel: 'Stock Browser',
    scopeBadgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
    description: 'Inside Stock Browser Modal: opens Create New Stock Item Master modal.',
    focusTarget: 'Item Name input'
  },
  {
    keys: ['F3', 'Ctrl + E', 'Alt + E'],
    scope: 'Stock',
    scopeLabel: 'Stock Browser',
    scopeBadgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    description: 'Inside Stock Browser Modal: opens Edit Stock Item modal for the highlighted item.',
    focusTarget: 'Item Name input'
  },
  {
    keys: ['Insert', 'Ctrl + N', 'Alt + A'],
    scope: 'Charges',
    scopeLabel: 'Other Charges',
    scopeBadgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    description: 'Inside Other Charges Modal: appends a new charge line and focuses Charge Description.',
    focusTarget: 'New Charge Name input'
  },
  {
    keys: ['F8'],
    scope: 'Charges',
    scopeLabel: 'Other Charges',
    scopeBadgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    description: 'Inside Other Charges Modal: strips empty lines, applies totals to the invoice, and closes.',
    focusTarget: 'Originating field'
  },
  {
    keys: ['↑', '↓'],
    scope: 'Stock',
    scopeLabel: 'Lists / Dropdowns',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Navigates rows in Stock Browser (including expanded batches), Party Drawer, Price History, and Charges autocomplete.',
    focusTarget: 'Highlighted row'
  },
  {
    keys: ['Ctrl + ,'],
    scope: 'Print',
    scopeLabel: 'Global App',
    scopeBadgeClass: 'bg-slate-800 text-white dark:bg-zinc-700',
    description: 'Toggles this System Guidelines Drawer from anywhere in the application (auto-selects current module tab).',
    focusTarget: 'Guidelines Drawer'
  },
  {
    keys: ['Ctrl + .'],
    scope: 'Print',
    scopeLabel: 'Global App',
    scopeBadgeClass: 'bg-slate-800 text-white dark:bg-zinc-700',
    description: 'Opens the ERP Global Tools Spotlight Launcher (Calculator, Converter, Notepad, Settings, etc.).',
    focusTarget: 'Tools Search Bar'
  },
  {
    keys: ['ESC'],
    scope: 'Print',
    scopeLabel: 'Any Modal / Drawer',
    scopeBadgeClass: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-200',
    description: 'Closes the active modal/drawer (or collapses expanded batches/dropdowns first) and restores focus to the originating field.',
    focusTarget: 'Originating input field'
  }
];

const filteredShortcuts = computed(() => {
  const q = shortcutSearch.value.trim().toLowerCase();
  return shortcuts.filter((row) => {
    const scopeOk = shortcutScope.value === 'ALL' || row.scope === shortcutScope.value;
    if (!scopeOk) return false;
    if (!q) return true;
    return (
      row.keys.some((k) => k.toLowerCase().includes(q)) ||
      row.scopeLabel.toLowerCase().includes(q) ||
      row.description.toLowerCase().includes(q) ||
      row.focusTarget.toLowerCase().includes(q)
    );
  });
});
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
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.05);
}
.kbd-badge.dark {
  color: #e2e8f0;
  background-color: #1e293b;
  border-color: #334155;
}
:deep(.dark) .kbd-badge {
  color: #e2e8f0;
  background-color: #27272a;
  border-color: #3f3f46;
}
</style>
