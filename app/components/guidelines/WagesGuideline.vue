<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Header Banner -->
    <div class="bg-gradient-to-br from-emerald-800 via-teal-800 to-indigo-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="absolute right-10 bottom-0 w-1/3 h-full bg-white/5 skew-x-12 pointer-events-none"></div>

      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 backdrop-blur-md rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-100 border border-white/15">
            Payroll &amp; HR Suite
          </span>
          <span class="px-3 py-1 bg-emerald-400/20 backdrop-blur-md text-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-300/20">
            Era-Aware Statutory Rules
          </span>
        </div>

        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Wages &amp; Master Roll Operating Guide</h2>
          <p class="text-xs font-medium text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            End-to-end manual for monthly payroll creation, era-aware EPF/ESIC/West Bengal PT formulas, arrears &amp; advance recovery, partial-payment disbursement, 4-pillar Master Roll quality auditing, and statutory exports.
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

    <!-- 5-Step Payroll Execution Flow -->
    <section id="wages-flow" class="space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
          <UIcon name="i-heroicons-bolt" class="w-4.5 h-4.5 text-emerald-600" />
          <span>Sequential Monthly Payroll Process (Create Wages)</span>
        </h3>
        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Auto-Saved Local Drafts
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs">
          <div class="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1">Step 1</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Eligibility &amp; Drafts</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
            Select payroll month (<code class="font-mono text-[10px]">YYYY-MM</code>). Fetches unpaid Master Roll workers and restores unsaved local draft edits while reconciling server eligibility.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs">
          <div class="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1">Step 2</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Days, Rates &amp; Dues</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
            Adjust Per Day Rate &amp; Paid Days (defaults to last rate &amp; 26 days). Click <code class="font-mono text-[10px]">Due: ₹...</code> or <strong>Auto-add</strong> to carry prior unpaid dues into <strong>Benefit</strong>.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs">
          <div class="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1">Step 3</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">EPF, ESIC &amp; P.Tax</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
            EPF (12% capped at ₹3,000 from 17-Sep-2026; ₹1,800 prior) &amp; ESIC (0.75% rounded up) auto-compute. Enable <strong>Calculate PT (WB Slab)</strong> to fill the <strong>P.Tax</strong> column.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs">
          <div class="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1">Step 4</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Advance Recovery</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
            Click <code class="font-mono text-[10px]">Adv: ₹...</code> or <strong>Auto-apply</strong> to deduct active advance balances, automatically capped so Net Salary never drops below ₹0.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs">
          <div class="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest mb-1">Step 5</div>
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase">Payment &amp; Save</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
            Select Paid Date, Bank, Mode (<code class="font-mono text-[10px]">CASH/NEFT/RTGS/UPI/CHEQUE</code>) &amp; <strong>Ref/Cheque No</strong> (required for Bank Report), then save selected staff.
          </p>
        </div>
      </div>
    </section>

    <!-- Mathematical Formula Reference Table -->
    <section id="wages-formulas" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-calculator" class="w-4.5 h-4.5 text-teal-600" />
        <span>Statutory Calculation Formulas &amp; Compliance Rules</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 rounded-3xl border border-slate-200 dark:border-zinc-700 overflow-x-auto shadow-xs">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-100/90 dark:bg-zinc-900/60 text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider border-b border-slate-200 dark:border-zinc-700">
              <th class="px-4 py-3 whitespace-nowrap">Component / Field</th>
              <th class="px-4 py-3">Formula / Code Rule</th>
              <th class="px-4 py-3">Effective Dates &amp; Thresholds</th>
              <th class="px-4 py-3 whitespace-nowrap">Example (₹500 × 26d)</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-zinc-700 font-medium">
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30">
              <td class="px-4 py-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">Gross Salary</td>
              <td class="px-4 py-3 font-mono text-[11px]">round(Per Day Rate × Working Days, 2)</td>
              <td class="px-4 py-3 text-slate-500 dark:text-zinc-400">No ceiling; editable directly in Manage &amp; Edit</td>
              <td class="px-4 py-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">₹500 × 26 = ₹13,000.00</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 bg-emerald-50/25 dark:bg-emerald-950/20">
              <td class="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">EPF (Employee &amp; Employer)</td>
              <td class="px-4 py-3 font-mono text-[11px]">min(round(Gross × 12%), Cap)</td>
              <td class="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-semibold">
                Cap <strong>₹3,000</strong> (₹25k ceiling) w.e.f. <strong>17-Sep-2026</strong>; <strong>₹1,800</strong> (₹15k ceiling) prior or if employee exited before 17-Sep-2026.
              </td>
              <td class="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">12% × ₹13,000 = ₹1,560</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 bg-emerald-50/25 dark:bg-emerald-950/20">
              <td class="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">ESIC Employee (0.75%)</td>
              <td class="px-4 py-3 font-mono text-[11px]">ceil(Gross × 0.0075)</td>
              <td class="px-4 py-3 text-slate-500 dark:text-zinc-400">Rounded up to nearest rupee; computed unconditionally across payroll rows</td>
              <td class="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">ceil(97.50) = ₹98</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 bg-emerald-50/25 dark:bg-emerald-950/20">
              <td class="px-4 py-3 font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap">ESIC Employer (3.25%)</td>
              <td class="px-4 py-3 font-mono text-[11px]">ceil(Gross × 0.0325)</td>
              <td class="px-4 py-3 text-slate-500 dark:text-zinc-400">Reported on Wages Report, EPF/ESIC Return &amp; ledger posting</td>
              <td class="px-4 py-3 font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap">ceil(422.50) = ₹423</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 bg-amber-50/25 dark:bg-amber-950/20">
              <td class="px-4 py-3 font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">Professional Tax (<code class="font-mono text-[10px]">P.Tax</code>)</td>
              <td class="px-4 py-3 text-[11px] leading-relaxed">
                Populates the dedicated <strong>P.Tax</strong> (<code class="font-mono text-[10px]">professional_tax</code>) column when <strong>Calculate PT</strong> is ON.<br />
                <strong>From 01-Oct-2026:</strong> ≤20k: ₹0 | 20k–30k: ₹100 | 30k–50k: ₹140 | 50k–1L: ₹170 | &gt;1L: ₹208.<br />
                <em>Pre-Oct-2026:</em> ≤10k: ₹0 | 10k–15k: ₹110 | 15k–25k: ₹130 | 25k–40k: ₹150 | &gt;40k: ₹200.
              </td>
              <td class="px-4 py-3 font-bold text-amber-700 dark:text-amber-400">WB State Schedule (Gazette 1407-F.T., 18-Aug-2026)</td>
              <td class="px-4 py-3 font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">₹0 (Oct 2026+) / ₹110 (prior)</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30">
              <td class="px-4 py-3 font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">Advance Recovery</td>
              <td class="px-4 py-3 font-mono text-[11px]">min(Balance, max(0, Gross - (EPF + ESIC + P.Tax + OtherDed) + Benefit))</td>
              <td class="px-4 py-3 text-slate-500 dark:text-zinc-400">Capped at available net earnings after other deductions</td>
              <td class="px-4 py-3 font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">₹1,000 recovered</td>
            </tr>
            <tr class="hover:bg-slate-50/80 dark:hover:bg-zinc-700/30 bg-indigo-50/30 dark:bg-indigo-950/20">
              <td class="px-4 py-3 font-bold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">Net Payable Salary</td>
              <td class="px-4 py-3 font-mono text-[11px]">Gross + Other Benefit - (EPF + ESIC + P.Tax + Other Ded + Advance)</td>
              <td class="px-4 py-3 font-semibold text-indigo-700 dark:text-indigo-400">Final payable / bank advice amount</td>
              <td class="px-4 py-3 font-bold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">13,000 - 1,560 - 98 - 1,000 = ₹10,342</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Manage & Edit, Partial Disbursements & Advances -->
    <section id="wages-edit" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-pencil-square" class="w-4.5 h-4.5 text-amber-600" />
        <span>Manage &amp; Edit, Partial Payments &amp; Advances Ledger</span>
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">Post-Save Edits &amp; Ledger Sync</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            In <strong>Manage &amp; Edit</strong>, editing Rate, Paid Days, or Gross recalculates EPF, ESIC, and Net Salary (and P.Tax if toggled). Saving updates the wage record and automatically recalculates associated accounting ledger entries.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">Partial Payment Disbursement</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            When an edited wage increases Net Salary beyond the already paid amount, it is flagged <code class="font-mono text-[10px]">PARTIALLY_PAID</code> with a <strong>Due: ₹...</strong> badge. Click <strong>Pay ₹...</strong> per row or <strong>Disburse All Dues</strong> in the banner to post Payment Vouchers.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-rose-600 dark:text-rose-400 uppercase tracking-wider">Advances Management Tab</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Track cumulative <strong>Total Advance</strong>, <strong>Total Recovery</strong>, and <strong>Net Balance</strong> per employee. Record new advance payouts or manual recoveries and review full chronological transaction history.
          </p>
        </div>
      </div>
    </section>

    <!-- Master Roll 4-Pillar Audit & Lifecycle Actions -->
    <section id="wages-audit" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-shield-check" class="w-4.5 h-4.5 text-indigo-600" />
        <span>Master Roll 4-Pillar Quality Audit &amp; Employee Lifecycle</span>
      </h3>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
          <div class="text-[10px] font-black text-rose-600 uppercase tracking-widest">Pillar 1: Missing Data</div>
          <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Critical vs Warning Tiers</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
            Flags empty or placeholder (<code class="font-mono text-[10px]">N/A, -, nil</code>) fields: 12 <strong>CRITICAL</strong> (Name, Father/Husband, DOB, DOJ, Project, Site, Category, Wage &gt;0, Aadhaar, Bank, A/C, IFSC) &amp; 5 <strong>WARNING</strong> (Phone, Address, PAN, UAN, ESIC).
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
          <div class="text-[10px] font-black text-blue-600 uppercase tracking-widest">Pillar 2: Format Rules</div>
          <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">KYC, Bank &amp; Statutory Regex</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
            Validates Phone (10 digits, starts 6–9), Aadhaar (12 digits, starts 2–9, anti-dummy), PAN (<code class="font-mono text-[10px]">ABCDE1234F</code>), IFSC (<code class="font-mono text-[10px]">AAAA0XXXXXX</code>), Bank A/C (9–18 digits), UAN (12 digits), and ESIC (<strong>10 or 17 digits</strong>).
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
          <div class="text-[10px] font-black text-amber-600 uppercase tracking-widest">Pillar 3: Compliance</div>
          <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Age, Chronology &amp; Wage</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
            Detects underage labor (<strong>Age &lt; 18</strong>, CRITICAL), unrealistic age (&gt;75), future joining dates, <code class="font-mono text-[10px]">DOJ ≤ DOB</code>, <code class="font-mono text-[10px]">DOE &lt; DOJ</code>, and zero/negative daily wages.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
          <div class="text-[10px] font-black text-purple-600 uppercase tracking-widest">Pillar 4: Duplicates</div>
          <h4 class="text-xs font-extrabold text-slate-900 dark:text-white">Cross-Record Collision Scan</h4>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
            Scans across active records for duplicate <strong>Aadhaar</strong>, <strong>Bank Account</strong>, <strong>Phone Number</strong>, and <strong>UAN</strong> values, computing an overall Master Roll Health Score %.
          </p>
        </div>
      </div>

      <!-- Master Roll Actions Bar -->
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs flex flex-wrap items-center gap-2 text-[11px]">
        <span class="font-black text-slate-900 dark:text-white uppercase tracking-wider mr-1">Master Roll Tools:</span>
        <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-700 font-bold">Excel Template &amp; Bulk Import</span>
        <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-700 font-bold">Bulk Edit Spreadsheet</span>
        <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-700 font-bold">Site / Project Transfer &amp; Movement Audit</span>
        <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-700 font-bold">Re-hire / Multi-Tenure Letters</span>
        <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-700 font-bold">I-Cards (PDF / Excel) &amp; Employee Dossier</span>
      </div>
    </section>

    <!-- Key Operations & Reports Summary -->
    <section id="wages-reports" class="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-4">
      <h3 class="text-sm font-black uppercase tracking-wider text-teal-400 flex items-center gap-2">
        <span>⚡</span>
        <span>Available Wages Reports &amp; Export Actions</span>
      </h3>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-300">
        <div>
          <div class="font-extrabold text-white mb-1">🏦 Bank Advice Export</div>
          <p class="leading-relaxed">Generates a formatted Excel payout sheet with employee bank accounts, IFSC codes, and net payable wages. Requires selecting or entering a specific <strong>Cheque / Ref No</strong> (and optional Payment Mode filter).</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">🏛 EPF &amp; ESIC Return Excel</div>
          <p class="leading-relaxed">Exports Employee EPF (12%) &amp; ESIC (0.75%), Employer EPF (12%) &amp; ESIC (3.25%), total statutory contributions, and automatically includes employees who exited in the selected or prior month.</p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">📄 PDF Wage Slips &amp; Bulk ZIP</div>
          <p class="leading-relaxed">Downloads individual PDF wage slips (showing Gross, EPF, ESIC, P.Tax, Advances, Benefits &amp; Net Pay) from Manage &amp; Edit / Reports, or exports all monthly slips together as a single compressed ZIP archive.</p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const sectionLinks = [
  { id: 'wages-flow', label: '5-Step Payroll' },
  { id: 'wages-formulas', label: 'EPF / ESIC / PT Formulas' },
  { id: 'wages-edit', label: 'Edits & Advances' },
  { id: 'wages-audit', label: 'Master Roll Audit' },
  { id: 'wages-reports', label: 'Exports & Reports' }
];

function scrollToSection(id: string) {
  if (!import.meta.client) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>

<style scoped>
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
