<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-violet-700 via-indigo-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-violet-100 border border-white/15">
            Google Firestore Workspace
          </span>
          <span class="px-3 py-1 bg-emerald-400/20 text-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-300/20">
            11-Tab Client &amp; Cash Suite
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Work vs Payment Tracker Operating Guide</h2>
          <p class="text-xs font-medium text-violet-100/90 mt-2 max-w-2xl leading-relaxed">
            Exact setup rules, status machine logic, vault balance &amp; margin formulas, oldest-first bulk settlement allocation, retainer cron schedules, and backup/export workflows (<code class="font-mono text-[11px]">/accounting/work-tracker</code>).
          </p>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button v-for="nav in sectionLinks" :key="nav.id" type="button" @click="scrollToSection(nav.id)" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white transition cursor-pointer">
            {{ nav.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Section 1: Prerequisites & Google Linking -->
    <section id="wt-setup" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-key" class="w-4.5 h-4.5 text-violet-600" />
        <span>1. Prerequisites &amp; Google Account Linking</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <div class="space-y-1.5">
            <div class="text-xs font-black text-slate-900 dark:text-white">Private Per-User Firestore Storage</div>
            <p>
              All 10 Work Tracker collections (<code class="font-mono text-[10px]">clients, works, payments, wallets, transfers, expenses, receipts, budgets, adjustments, recurring_templates</code>) are stored privately under your linked Google Firebase UID—separate from the firm's core GL.
            </p>
          </div>
          <div class="space-y-1.5">
            <div class="text-xs font-black text-indigo-600 dark:text-indigo-400">First-Time Onboarding &amp; Switching</div>
            <p>
              If unlinked, click <strong>Sign in with Google</strong> in the top banner. In <strong>Settings</strong>, you can switch/unlink your Google account, click <strong>Seed Default Vaults &amp; Clients</strong> (seeds 3 vaults + 3 sample clients only when empty), or manage custom Work Types &amp; Expense Categories (saved in browser <code class="font-mono text-[10px]">localStorage</code>).
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 2: Work Order Statuses & Adjustments -->
    <section id="wt-works" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-clipboard-document-check" class="w-4.5 h-4.5 text-indigo-600" />
        <span>2. Work Orders, Adjustments &amp; Status Logic</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-blue-600 uppercase tracking-wider">Creating Works &amp; Billing Types</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• Clients support 4 billing types: <code class="font-mono text-[10px]">Per Work</code>, <code class="font-mono text-[10px]">Fixed Monthly</code>, <code class="font-mono text-[10px]">Monthly Retainer</code>, and <code class="font-mono text-[10px]">Project Based</code>. Selecting a client with a <code class="font-mono text-[10px]">monthlyRate</code> auto-fills the work amount.</li>
            <li>• Leave <strong>Contract Amount</strong> blank for open-scope jobs (marked <code class="font-mono text-[10px]">Amount TBD</code>; update later via inline <strong>Set Amount</strong>).</li>
            <li>• <strong>Adjustments:</strong> Add <code class="font-mono text-[10px]">Discount</code>, <code class="font-mono text-[10px]">Write Off</code>, or <code class="font-mono text-[10px]">Credit Note</code> (subtracts from contract value) or <code class="font-mono text-[10px]">Penalty / Late Fee</code> (adds to contract value).</li>
            <li>• <strong>Effective &amp; Pending Math:</strong> <code class="font-mono text-[10px]">Effective = Total - Discounts + Penalties</code>; <code class="font-mono text-[10px]">Pending = max(0, Effective - Paid)</code>.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">Dual Status Badges</div>
          <div class="space-y-2 text-[11px]">
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700">
              <div class="font-black text-slate-800 dark:text-white mb-1">Work Delivery Status</div>
              <div class="text-slate-600 dark:text-zinc-300">
                <strong>Assigned</strong> (no submission date) → <strong>Submitted</strong> (submission date set, unpaid/partial) → <strong>Closed</strong> (submitted AND payment status = <code class="font-mono text-[10px]">paid</code>).
              </div>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700">
              <div class="font-black text-slate-800 dark:text-white mb-1">Payment Status</div>
              <div class="text-slate-600 dark:text-zinc-300">
                If Amount TBD: <strong>Amount TBD</strong> (₹0 paid) or <strong>Advance Received</strong> (&gt;₹0 paid).<br />
                If Amount Set: <strong>Unpaid</strong> (₹0) → <strong>Partially Paid</strong> (&lt; Effective) → <strong>Fully Paid</strong> (≥ Effective).
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 3: Payments, Bulk Settlement & Vaults -->
    <section id="wt-finance" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-banknotes" class="w-4.5 h-4.5 text-emerald-600" />
        <span>3. Payments, Bulk Settlement &amp; Vault Math</span>
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">Single &amp; Account Payments</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            In <strong>Record Payment</strong>, picking a client auto-selects their oldest unpaid work and pre-fills <code class="font-mono text-[10px]">pendingAmount</code>. Or choose <strong>Account Deposit / No Specific Work</strong> to credit client balance directly. All client payments also appear automatically in <strong>Receipts</strong>.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">Bulk Settlement (Oldest-First)</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            <strong>⚡ Bulk Settlement</strong> loads a client's unpaid/partial priced works sorted <strong>oldest-first</strong>. Entering a lump-sum payment allocates sequentially across checked works (<code class="font-mono text-[10px]">min(remaining, pending)</code>). Any excess over checked works is saved automatically as an unlinked <strong>Advance</strong> account deposit.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-blue-600 uppercase tracking-wider">Vaults &amp; Archive Rules</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Vault Balance = <code class="font-mono text-[10px]">Initial + Payments In + Receipts In + Transfers In - Expenses Out - Transfers Out</code>. Deleting a vault soft-archives it (<code class="font-mono text-[10px]">isArchived: true</code>) by default to preserve historical running ledgers.
          </p>
        </div>
      </div>
    </section>

    <!-- Section 4: Retainers, Budgets, Reports & Backups -->
    <section id="wt-ops" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-arrow-path-rounded-square" class="w-4.5 h-4.5 text-teal-600" />
        <span>4. Retainers, Budgets, Reports &amp; Backups</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">Recurring Retainers (Manual vs Automated Cron)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Automated Cron:</strong> Runs idempotently on the 1st of each month, generating works dated <code class="font-mono text-[10px]">YYYY-MM-01</code> only when due: <strong>Monthly</strong> (every month), <strong>Quarterly</strong> (Jan/Apr/Jul/Oct), <strong>Half-Yearly</strong> (Jan/Jul), and <strong>Annual</strong> (Jan).</li>
            <li>• <strong>Manual Trigger (Retainers Tab):</strong> Clicking Generate creates work orders dated <code class="font-mono text-[10px]">YYYY-MM-01</code> for <em>all</em> active templates regardless of frequency—avoid clicking twice for the same month to prevent duplicates.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-rose-600 uppercase tracking-wider">Budgets, Margins &amp; Export Formats</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Budgets:</strong> Set monthly (<code class="font-mono text-[10px]">YYYY-MM</code>) category limits across 16 default + custom categories. Utilization turns red (<code class="font-mono text-[10px]">⚠️ Over Limit!</code>) when <code class="font-mono text-[10px]">spent &gt; limit</code>.</li>
            <li>• <strong>Monthly Margin %:</strong> <code class="font-mono text-[10px]">round((Income - Expense) / Income × 100)</code>.</li>
            <li>• <strong>Exports &amp; Backups:</strong> Export 5 formatted Excel workbooks (Client Ledger, Work Orders, Payments, Receipts, 2-sheet Performance Report) and a full JSON backup (<code class="font-mono text-[10px]">Work_Tracker_Backup_YYYY-MM-DD.json</code>; export-only).</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const sectionLinks = [
  { id: 'wt-setup', label: 'Google Linking' },
  { id: 'wt-works', label: 'Works & Statuses' },
  { id: 'wt-finance', label: 'Payments & Vaults' },
  { id: 'wt-ops', label: 'Retainers & Budgets' }
];

function scrollToSection(id: string) {
  if (!import.meta.client) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>
