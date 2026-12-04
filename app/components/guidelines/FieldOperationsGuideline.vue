<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-teal-700 via-emerald-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-100 border border-white/15">
            Field Imprest &amp; Contractors
          </span>
          <span class="px-3 py-1 bg-amber-400/20 text-amber-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-300/20">
            Sec 40A(3) &amp; Sec 194C Enforced
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Field Imprest &amp; Subcontractor Operating Guide</h2>
          <p class="text-xs font-medium text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            Exact rules for Site Supervisor imprest claims (Sec 40A(3) ₹10,000 cash cap, category-to-COA mapping, wallet balance math), Head-Office Maker-Checker approvals, and Subcontractor disbursements (Sec 194C / 206AA / 195A TDS) vs off-core site slips.
          </p>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button v-for="nav in sectionLinks" :key="nav.id" type="button" @click="scrollToSection(nav.id)" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white transition cursor-pointer">
            {{ nav.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Section 1: Site Supervisor Imprest Portal -->
    <section id="fld-supervisor" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-wallet" class="w-4.5 h-4.5 text-emerald-600" />
        <span>1. Site Supervisor Imprest Rules (<code class="font-mono text-xs">/field/*</code>)</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">Submitting Daily Expense Claims (`/field/expense`)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Access Prerequisite:</strong> User must hold firm grade <code class="font-mono text-[10px]">Supervisor</code> with an assigned <code class="font-mono text-[10px]">linkedLedgerHead</code> (<code class="font-mono text-[10px]">Advance - &lt;Name&gt; (Site)</code>, <code class="font-mono text-[10px]">LOANS_ADVANCES</code>).</li>
            <li>• <strong>Required Fields:</strong> <code class="font-mono text-[10px]">Category</code> (7 choices), <code class="font-mono text-[10px]">Amount &gt; 0</code>, <code class="font-mono text-[10px]">Expense Date</code> (<code class="font-mono text-[10px]">YYYY-MM-DD</code>), and <code class="font-mono text-[10px]">Narration</code> (max 500 chars). Payment Modes: <code class="font-mono text-[10px]">CASH</code> (default), <code class="font-mono text-[10px]">UPI</code>, or <code class="font-mono text-[10px]">NEFT</code>.</li>
            <li>• <strong>🚫 Sec 40A(3) Cash Limit Guard:</strong> Selecting <code class="font-mono text-[10px]">CASH</code> with <code class="font-mono text-[10px]">Amount &gt; ₹10,000</code> is <strong>hard-blocked</strong> (<code class="font-mono text-[10px]">HTTP 400</code>). Use <code class="font-mono text-[10px]">UPI</code> or <code class="font-mono text-[10px]">NEFT</code> above ₹10,000.</li>
            <li>• <strong>Project Scope &amp; Lifecycle:</strong> If <code class="font-mono text-[10px]">assignedProjectIds</code> are configured, claims outside assigned projects are blocked (<code class="font-mono text-[10px]">403</code>). New claims start as <code class="font-mono text-[10px]">PENDING</code> (zero GL impact). Note: Expense slips have no file upload or edit-after-reject—if rejected, submit a fresh claim.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-teal-600 uppercase tracking-wider">7 Categories &amp; Auto-Mapped Ledger Heads</div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr class="text-[9px] font-black uppercase text-slate-400 border-b border-slate-100 dark:border-zinc-700">
                  <th class="py-1.5 pr-2">Category</th>
                  <th class="py-1.5 pr-2">Mapped COA Expense Head</th>
                  <th class="py-1.5">Type</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-zinc-700">
                <tr v-for="c in siteCategories" :key="c.enum">
                  <td class="py-1.5 pr-2 font-bold text-slate-900 dark:text-white">{{ c.label }}</td>
                  <td class="py-1.5 pr-2 text-slate-600 dark:text-zinc-300">{{ c.head }}</td>
                  <td class="py-1.5 font-mono text-[10px] text-slate-400">{{ c.type }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-[11px]">
            <strong>Wallet Balance Math:</strong> <code class="font-mono text-[10px]">Balance = Σ(DR Advances) - Σ(CR Approved Claims)</code>. <code class="font-mono text-[10px]">≥ 0</code> = <em>In Hand</em>; <code class="font-mono text-[10px]">&lt; 0</code> = <em>Company Owes You</em>.
          </div>
        </div>
      </div>
    </section>

    <!-- Section 2: Head-Office Maker-Checker Approvals -->
    <section id="fld-approvals" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-scale" class="w-4.5 h-4.5 text-amber-600" />
        <span>2. Maker-Checker Approvals (<code class="font-mono text-xs">/accounting/imprest-approvals</code>)</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
        <div>
          <div class="text-xs font-black text-slate-900 dark:text-white mb-1">Authorized Checkers</div>
          <p>Accessible only to <code class="font-mono text-[10px]">superadmin</code> or firm grades <code class="font-mono text-[10px]">Owner, Admin, Manager</code>. Supports single or batch Approve/Reject on <code class="font-mono text-[10px]">PENDING</code> claims.</p>
        </div>
        <div>
          <div class="text-xs font-black text-indigo-600 dark:text-indigo-400 mb-1">Inline Expense Head Override</div>
          <p>Checkers can override <code class="font-mono text-[10px]">targetAccountHead</code> inline before approving (auto-creating missing COA heads if needed). Amount, date, category, and mode cannot be altered—reject if wrong.</p>
        </div>
        <div>
          <div class="text-xs font-black text-emerald-700 dark:text-emerald-400 mb-1">Approval GL Posting</div>
          <p>Approving atomically posts a balanced <code class="font-mono text-[10px]">JOURNAL</code> voucher (<code class="font-mono text-[10px]">JV</code>): <strong>DR</strong> <code class="font-mono text-[10px]">targetAccountHead</code>, <strong>CR</strong> <code class="font-mono text-[10px]">Advance - &lt;Supervisor&gt; (Site)</code>. Rejecting leaves GL untouched.</p>
        </div>
      </div>
    </section>

    <!-- Section 3: Subcontractor Disbursement & Sandbox -->
    <section id="fld-subcontractor" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-building-office" class="w-4.5 h-4.5 text-indigo-600" />
        <span>3. Subcontractor Float, Disbursements &amp; Sec 194C Rules</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">Registration &amp; Off-Core Slip Sandbox (`/subcontractor/*`)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• Registering a Subcontractor auto-creates <code class="font-mono text-[10px]">Subcontract - &lt;Name&gt;</code> (<code class="font-mono text-[10px]">DIRECT_EXPENSE</code>) and ensures <code class="font-mono text-[10px]">TDS Payable u/s 194C</code> (<code class="font-mono text-[10px]">DUTIES_AND_TAXES</code>).</li>
            <li>• Contractors log site slips across 8 categories (<code class="font-mono text-[10px]">LABOR, MATERIAL, FUEL_DIESEL, MACHINERY_RENTAL, TRANSPORT, FOOD_WELFARE, REPAIRS, OTHER</code>) via <code class="font-mono text-[10px]">CASH/UPI/BANK</code> with full Edit/Delete and no ₹10k cash cap.</li>
            <li>• <strong>Why Sandboxed:</strong> Core P&amp;L already recognizes contract cost when head office disburses funds. Keeping contractor slips off-core prevents double-counting expenses while tracking live site burn: <code class="font-mono text-[10px]">Live Float = Net Cash/Bank Received - Total Site Slips</code> (<code class="font-mono text-[10px]">Surplus</code> ≥0 vs <code class="font-mono text-[10px]">Deficit</code> &lt;0).</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">Head-Office Payout &amp; Sec 194C Posting (`/accounting/subcontractor-monitoring`)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>TDS Rate by PAN:</strong> <code class="font-mono text-[10px]">1%</code> (4th PAN char <code class="font-mono text-[10px]">P</code>/<code class="font-mono text-[10px]">H</code>), <code class="font-mono text-[10px]">2%</code> (<code class="font-mono text-[10px]">C/F/T/A/B</code>), <code class="font-mono text-[10px]">20%</code> if PAN missing/invalid (Sec 206AA).</li>
            <li>• <strong>Threshold Guard (Sec 194C(5)):</strong> Single payout <code class="font-mono text-[10px]">&gt; ₹30,000</code> or FY aggregate <code class="font-mono text-[10px]">&gt; ₹1,00,000</code> requires TDS (<code class="font-mono text-[10px]">409</code> if <code class="font-mono text-[10px]">NONE</code> selected above limit, or if TDS selected below limit; prior unlinked debit history also triggers <code class="font-mono text-[10px]">409</code>).</li>
            <li>• <strong>GL Voucher (<code class="font-mono text-[10px]">DEDUCT</code>):</strong> <strong>DR</strong> <code class="font-mono text-[10px]">Subcontract - &lt;Name&gt;</code> (Gross), <strong>CR</strong> <code class="font-mono text-[10px]">TDS Payable u/s 194C</code> (TDS), <strong>CR</strong> Bank/Cash (Net).</li>
            <li>• <strong>GL Voucher (<code class="font-mono text-[10px]">GROSS_UP</code> u/s 195A):</strong> <strong>DR</strong> <code class="font-mono text-[10px]">Subcontract - &lt;Name&gt;</code> (Net), <strong>DR</strong> <code class="font-mono text-[10px]">TDS Borne by Company</code> (TDS), <strong>CR</strong> <code class="font-mono text-[10px]">TDS Payable u/s 194C</code> (TDS), <strong>CR</strong> Bank/Cash (Net).</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const sectionLinks = [
  { id: 'fld-supervisor', label: 'Supervisor Imprest' },
  { id: 'fld-approvals', label: 'Maker-Checker Approvals' },
  { id: 'fld-subcontractor', label: 'Subcontractors & 194C' }
];

const siteCategories = [
  { enum: 'LABOUR', label: '👷 Daily Labour', head: 'Site Labour & Coolie Charges', type: 'DIRECT_EXPENSE' },
  { enum: 'WELFARE', label: '☕ Tea & Tiffin', head: 'Staff & Labour Welfare', type: 'INDIRECT_EXPENSE' },
  { enum: 'MATERIAL', label: '🧱 Local Material', head: 'Site Consumables & Local Purchases', type: 'DIRECT_EXPENSE' },
  { enum: 'TRANSPORT', label: '🚚 Cartage / Tempo', head: 'Freight & Cartage Inward', type: 'DIRECT_EXPENSE' },
  { enum: 'FUEL', label: '⛽ Fuel & Diesel', head: 'Generator & Machine Fuel', type: 'DIRECT_EXPENSE' },
  { enum: 'REPAIRS', label: '🔧 Site Repairs', head: 'Machinery & Tools Maintenance', type: 'INDIRECT_EXPENSE' },
  { enum: 'OTHER', label: '📦 General / Sundry', head: 'Miscellaneous Site Expenses', type: 'INDIRECT_EXPENSE' }
];

function scrollToSection(id: string) {
  if (!import.meta.client) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>
