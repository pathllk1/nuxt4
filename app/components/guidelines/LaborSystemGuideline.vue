<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-teal-700 via-cyan-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-cyan-100 border border-white/15">
            Leader-Led Work Batches
          </span>
          <span class="px-3 py-1 bg-emerald-400/20 text-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-300/20">
            Attendance Matrix &amp; GL Settlement
          </span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Labor Management Operating Guide</h2>
        <p class="text-xs font-medium text-cyan-100/90 max-w-2xl leading-relaxed">
          Operational rules for Labor Leaders, Work Period date locks, Attendance Matrix click-cycling, Save &amp; Sync transactions, Advances/TDS allocation, Double-Entry Settlement, Reopen/Unsettle reversals, and 4-sheet Excel export (<code class="font-mono text-[11px]">/labor</code>).
        </p>
      </div>
    </div>

    <!-- Distinction Callout -->
    <div class="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-4 flex items-start gap-3">
      <span class="px-2 py-1 rounded-lg bg-amber-500 text-white text-[10px] font-black uppercase shrink-0">Module Scope</span>
      <p class="text-xs text-slate-700 dark:text-zinc-200 leading-relaxed">
        <strong>Labor System (<code class="font-mono text-[11px]">/labor</code>)</strong> manages gang/contract batches under a <strong>Labor Leader</strong> over custom date ranges (no statutory EPF/ESIC). For monthly statutory payroll (EPF, ESIC, WB PT, Master Roll), use <strong>Employee Wages (<code class="font-mono text-[11px]">/wages</code>)</strong>.
      </p>
    </div>

    <!-- Step 1 & 2: Leaders & Periods -->
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-teal-600 uppercase tracking-wider">1. Labor Leaders &amp; Dual COA Sync</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• Clicking <strong>New Leader</strong> opens the Party/Account Master pre-set to <code class="font-mono text-[10px]">LABOR_LEADER</code> (Name required; optional Phone, PAN, Aadhaar, Bank/IFSC with IFSC auto-fetch, Opening Balance).</li>
          <li>• Creating/updating a leader syncs both PostgreSQL (<code class="font-mono text-[10px]">labor_leaders</code>) and MongoDB <code class="font-mono text-[10px]">ChartOfAccounts</code> (<code class="font-mono text-[10px]">account_type: 'LABOR_LEADER'</code>).</li>
          <li>• <strong>Delete Guard:</strong> A leader cannot be deleted once any work period exists for them.</li>
        </ul>
      </div>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">2. Work Period Date &amp; Delete Rules</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• Click <strong>Start Work Period</strong>, choose Leader, Start Date, and End Date (<code class="font-mono text-[10px]">start_date ≤ end_date</code>). New periods open in <code class="font-mono text-[10px]">Open</code> status.</li>
          <li>• <strong>Edit Dates:</strong> Allowed only while <code class="font-mono text-[10px]">Open</code> (blocked on <code class="font-mono text-[10px]">Settled</code>). Re-assigning the Leader is blocked if <code class="font-mono text-[10px]">labor_advances</code> already exist on the period.</li>
          <li>• <strong>Delete Period:</strong> Allowed only when <code class="font-mono text-[10px]">Open</code>; automatically reverses non-allocated advance vouchers in GL before deleting.</li>
        </ul>
      </div>
    </section>

    <!-- Step 3: Attendance Matrix, Sync & Panels -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-table-cells" class="w-4.5 h-4.5 text-teal-600" />
        <span>3. Period Worksheet (<code class="font-mono text-xs">/labor/period/[id]</code>): Matrix, Expenses &amp; Advances</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-slate-900 dark:text-white uppercase">Attendance Matrix Click Cycle &amp; Sync</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            New worker rows default to Daily Wage <code class="font-mono text-[10px]">₹500</code> and <code class="font-mono text-[10px]">P</code> across all dates (Sat/Sun columns highlighted). Clicking a date cell cycles through:
          </p>
          <div class="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">L / . = 0.0 (Leave)</span>
            <span>→</span>
            <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">P = 1.0 (Full Day)</span>
            <span>→</span>
            <span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">½ = 0.5 (Half Day)</span>
            <span>→</span>
            <span class="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200">2 = 2.0 (Double Shift)</span>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Click <strong>Save &amp; Sync Sheet</strong> (disabled once <code class="font-mono text-[10px]">Settled</code>) to atomically save workers (blank names omitted), attendance, <code class="font-mono text-[10px]">Total Wages = Days × Daily Wage</code>, and <strong>Miscellaneous Period Expenses</strong>.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-slate-900 dark:text-white uppercase">Misc Expenses, Advances &amp; Net Payable</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Separate Panels Below Matrix:</strong> <em>Miscellaneous Period Expenses</em> (description + amount) and <em>Advances &amp; Mid-Period Payments</em> (Cash/Bank mode + optional Sec 194C/195A TDS: <code class="font-mono text-[10px]">NONE, DEDUCT, GROSS_UP</code>) are recorded below the grid—not inside attendance columns.</li>
            <li>• <strong>Unallocated Ledger Advances:</strong> Unallocated payments made to the leader via Accounting Vouchers (<code class="font-mono text-[10px]">period_id IS NULL</code>) can be allocated to or deallocated from the current period.</li>
            <li>• <strong>Snapshot Formula:</strong> <code class="font-mono text-[10px]">Net Payable = Total Wages + Misc Expenses - Advances Issued</code>.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Step 4: Settle, Reopen & Export -->
    <section class="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-4">
      <h3 class="text-sm font-black uppercase tracking-wider text-teal-400">4. Double-Entry Settlement, Reopen / Unsettle &amp; Excel Export</h3>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs text-slate-300">
        <div>
          <div class="font-extrabold text-white mb-1">⚖️ Settle Period Posting (`JOURNAL`)</div>
          <p class="leading-relaxed">
            Locks the period and posts up to 3 balanced legs: (1) <strong>DR</strong> <code class="font-mono text-[10px]">Labor Wages &amp; Expenses</code> / <strong>CR</strong> <code class="font-mono text-[10px]">&lt;Leader&gt;</code> for <code class="font-mono text-[10px]">Total Wages + Misc Expenses</code>; (2) <strong>CR</strong> Cash or Bank / <strong>DR</strong> <code class="font-mono text-[10px]">&lt;Leader&gt;</code> for <code class="font-mono text-[10px]">paid_amount</code>; (3) if <code class="font-mono text-[10px]">net_payable &gt; 0</code> and <code class="font-mono text-[10px]">|net - paid| &gt; ₹0.01</code>, posts variance to <code class="font-mono text-[10px]">Labor Settlement Adjustments</code> (requires explicit adjustment reason).
          </p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">↩️ Reopen / Unsettle</div>
          <p class="leading-relaxed">
            Available on <code class="font-mono text-[10px]">Settled</code> periods. Atomically creates a counter-reversal voucher in MongoDB GL for the settlement voucher, deletes the PostgreSQL settlement row, and restores the period to <code class="font-mono text-[10px]">Open</code> for corrections.
          </p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">📊 4-Sheet Excel Export</div>
          <p class="leading-relaxed">
            Clicking <strong>Export Excel</strong> downloads <code class="font-mono text-[10px]">Labor_Report_&lt;Leader&gt;_YYYY-MM-DD.xlsx</code> containing 4 tabs: <strong>Overview</strong>, <strong>Attendance Grid</strong>, <strong>Miscellaneous Expenses</strong>, and <strong>Advances &amp; Payments</strong>.
          </p>
        </div>
      </div>
    </section>
  </div>
</template>
