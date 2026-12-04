<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-indigo-700 via-blue-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-blue-100 border border-white/15">
            Finance, Banking &amp; Statutory
          </span>
          <span class="px-3 py-1 bg-emerald-400/20 text-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-300/20">
            Double-Entry Verified
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Ledger, Banking, GST &amp; TDS Operating Manual</h2>
          <p class="text-xs font-medium text-blue-100/90 mt-2 max-w-2xl leading-relaxed">
            Step-by-step operating rules for Vouchers, Bulk Payments, COA &amp; Opening Balances, SL-GL Reconciliation, Year-End Closing, Bills Conversion, Bank Statement Cleaning, GSTR-1/3B/2A, and Sec 194C / Form 26Q TDS compliance.
          </p>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button v-for="nav in sectionLinks" :key="nav.id" type="button" @click="scrollToSection(nav.id)" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white transition cursor-pointer">
            {{ nav.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Section 1: Vouchers & Bulk Payments -->
    <section id="acc-vouchers" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-document-currency-rupee" class="w-4.5 h-4.5 text-blue-600" />
        <span>1. Vouchers (<code class="font-mono text-xs">VoucherModal</code>) &amp; Bulk Payments</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-3">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-zinc-700 pb-2">
            <span class="text-xs font-black text-blue-600 uppercase tracking-wider">Voucher Types &amp; Entry Rules</span>
            <span class="text-[10px] font-bold text-slate-400">Type Locked in Edit Mode</span>
          </div>
          <ul class="space-y-2 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Single-Entry (<code class="font-mono text-[10px]">PAYMENT</code>, <code class="font-mono text-[10px]">RECEIPT</code>, <code class="font-mono text-[10px]">CONTRA</code>):</strong> Select the main Bank/Cash account at top, then add particulars. Use the <strong>➕ Payment / ➖ Deduction</strong> toggle on a row (flips sign) to post contra deductions (like TDS) on the same voucher. Net Bank/Cash payout (<code class="font-mono text-[10px]">Gross - Deductions</code>) must be <code class="font-mono text-[10px]">≥ 0</code>.</li>
            <li>• <strong>Double-Entry (<code class="font-mono text-[10px]">JOURNAL</code>):</strong> Hides the main Bank/Cash selector. Requires at least <strong>2 lines</strong>, non-zero amounts, and strict parity (<code class="font-mono text-[10px]">|Total Dr - Total Cr| &lt; ₹0.01</code>). Typing a Debit automatically clears Credit on that row and vice versa.</li>
            <li>• <strong>Labor Leader Linking (<code class="font-mono text-[10px]">PAYMENT</code>):</strong> Selecting a <code class="font-mono text-[10px]">LABOR_LEADER</code> head reveals the <strong>Link to Work Period</strong> dropdown (<code class="font-mono text-[10px]">General Advance</code> or an <code class="font-mono text-[10px]">Open</code> period). Posting syncs directly to PostgreSQL <code class="font-mono text-[10px]">labor_advances</code>; <code class="font-mono text-[10px]">Settled</code> periods are blocked (<code class="font-mono text-[10px]">409</code>).</li>
            <li>• <strong>⚡ TDS 194C &amp; Gross-Up Assistant (<code class="font-mono text-[10px]">PAYMENT</code>):</strong> Checks FY thresholds and inserts either <strong>Deduction</strong> (<code class="font-mono text-[10px]">-tdsAmt</code> to <code class="font-mono text-[10px]">TDS Payable u/s 194C</code>) or <strong>Gross-Up u/s 195A</strong> (adds <code class="font-mono text-[10px]">TDS Borne by Company</code> debit + <code class="font-mono text-[10px]">TDS Payable</code> credit).</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-3">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-zinc-700 pb-2">
            <span class="text-xs font-black text-indigo-600 uppercase tracking-wider">Bulk Payment Manager &amp; Reversal Locks</span>
            <kbd class="kbd-badge">Ctrl + Enter</kbd>
          </div>
          <ul class="space-y-2 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Batch Staging (<code class="font-mono text-[10px]">Banking → Bulk Payments</code>):</strong> Set Source Bank, Cheque/Ref No, Date, and Mode (<code class="font-mono text-[10px]">NEFT</code>, <code class="font-mono text-[10px]">RTGS</code> ≥₹2L, or <code class="font-mono text-[10px]">AUTO</code>). Stage beneficiaries with 11-char IFSC &amp; A/C No (check <strong>Save to Master</strong> to persist bank details to COA).</li>
            <li>• <strong>Batch Posting:</strong> Press <kbd class="kbd-badge">Ctrl + Enter</kbd> to post <code class="font-mono text-[10px]">BPAY/YYYY/0001</code>. Creates one balanced 2-leg <code class="font-mono text-[10px]">PAYMENT</code> voucher per staged row. Export the 10-column Bank CMS Excel or click <strong>Reverse</strong> to counter-reverse all batch vouchers and mark <code class="font-mono text-[10px]">CANCELLED</code>.</li>
            <li>• <strong>Edit / Delete Restrictions:</strong> Vouchers generated by Bills (<code class="font-mono text-[10px]">BILL</code>, <code class="font-mono text-[10px]">SALE</code>, <code class="font-mono text-[10px]">PURCHASE</code>), Wages (<code class="font-mono text-[10px]">WAGE</code>, <code class="font-mono text-[10px]">WAGE_PAYOUT</code>), already-reversed vouchers, settled labor periods, or period-locked fiscal dates are locked from direct editing/deletion—reverse from their source module instead.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Section 2: COA, Parties, Audit & Year-End Closing -->
    <section id="acc-audit" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-scale" class="w-4.5 h-4.5 text-emerald-600" />
        <span>2. COA, Parties, SL-GL Audit &amp; Year-End Closing</span>
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-blue-600 uppercase tracking-wider">Chart of Accounts &amp; Parties</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            <strong>Party/Account Master</strong> (<kbd class="kbd-badge">Alt + C</kbd> inside <code class="font-mono text-[10px]">AccountSelectMenu</code>, <kbd class="kbd-badge">Insert</kbd>/<kbd class="kbd-badge">Ctrl+N</kbd> to add GST branch, <kbd class="kbd-badge">F8</kbd> to save) syncs Trade Parties, Bank Accounts, PG Labor Leaders, and Opening Balances (<code class="font-mono text-[10px]">OB-{fy}</code> paired against <code class="font-mono text-[10px]">Difference in Opening Balances</code> on Apr 1). System heads (<code class="font-mono text-[10px]">is_system</code>) cannot be deleted.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">SL-GL Parity Audit (`SLGLAuditModal`)</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            Accessible from Financial Statements (<code class="font-mono text-[10px]">SL-GL Parity</code> badge). Compares GL against Sub-Ledgers across 5 pillars: <strong>AR</strong>, <strong>AP</strong>, <strong>Bank</strong>, <strong>Labor Leaders (PG)</strong>, and <strong>Employee Advances</strong>, plus untagged vouchers. Click <strong>Inspect</strong> to trace discrepancies. Note: <strong>Strict Reconcile</strong> blocks auto-repair if variance <code class="font-mono text-[10px]">≥ ₹0.01</code>—fix via source voucher/advance records.
          </p>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2">
          <div class="text-xs font-black text-rose-600 uppercase tracking-wider">Year-End Closing (Irreversible)</div>
          <p class="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            4-step wizard from Statements: (1) Select FY (<code class="font-mono text-[10px]">Apr 1 – Mar 31</code>); (2) Run Pre-Close Audit (requires <code class="font-mono text-[10px]">|Dr - Cr| &lt; ₹0.01</code>); (3) Type exact <code class="font-mono text-[10px]">CLOSE YYYY-YY</code>; (4) Acquires an atomic Period Lock, drains in-flight postings, zeroes all P&amp;L accounts to <strong>Reserves &amp; Surplus</strong>, carries Balance Sheet balances to <code class="font-mono text-[10px]">Apr 1</code> next FY, and permanently locks the FY.
          </p>
        </div>
      </div>
    </section>

    <!-- Section 3: Bills Register, Day Book, Trial Balance & Banking -->
    <section id="acc-registers" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-building-library" class="w-4.5 h-4.5 text-teal-600" />
        <span>3. Bills Register, Registers &amp; Bank Statement Cleaner</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-teal-600 uppercase tracking-wider">Bills Lifecycle (`/accounting/bills`)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Proforma / Delivery Note → Sales Invoice:</strong> Open any <code class="font-mono text-[10px]">ACTIVE</code> Proforma or Delivery Note and click <strong>Convert to Sales Invoice</strong>. Creates a live <code class="font-mono text-[10px]">SALES</code> bill, posts GL &amp; outward stock, and locks the source document as <code class="font-mono text-[10px]">CONVERTED</code>.</li>
            <li>• <strong>Returns &amp; Cancellations:</strong> Click <strong>Return / Credit Note</strong> on <code class="font-mono text-[10px]">ACTIVE</code> Sales/Purchase bills to create Credit/Debit Notes. Cancelling a bill requires a reason and posts a counter-reversal voucher + stock reversal.</li>
            <li>• <strong>Day Book &amp; Trial Balance:</strong> Day Book supports <code class="font-mono text-[10px]">Prev/Next Day</code> stepping, <code class="font-mono text-[10px]">Detailed Splits</code> vs <code class="font-mono text-[10px]">Condensed</code> view, and direct click-through to <code class="font-mono text-[10px]">Ledger View</code>. Trial Balance flags imbalance if <code class="font-mono text-[10px]">|Dr - Cr| ≥ ₹0.01</code>.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-blue-600 uppercase tracking-wider">Bank Statement Parser Cleaner (`/accounting/banking`)</div>
          <ol class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed list-decimal list-inside">
            <li>Upload <code class="font-mono text-[10px]">.pdf</code>, <code class="font-mono text-[10px]">.xlsx</code>, <code class="font-mono text-[10px]">.xls</code>, or <code class="font-mono text-[10px]">.csv</code>. Password-protected PDFs trigger an unlock prompt automatically.</li>
            <li>Parser auto-detects bank via IFSC prefix (<code class="font-mono text-[10px]">SBIN, HDFC, ICIC, BKID, UTIB, PUNB, UBIN, BARB, KKBK</code>) or headers, flags SHA-256 duplicates, and checks running balance math (<code class="font-mono text-[10px]">tolerance ±₹0.05</code>).</li>
            <li>Toggle <strong>Auto-Clean Bank Descriptions</strong>, review fuzzy-matched Party suggestions, export cleaned Excel (<code class="font-mono text-[10px]">*_cleaned.xlsx</code>), or click <strong>Create Voucher from Row</strong> (auto-sets <code class="font-mono text-[10px]">RECEIPT</code> for credits / <code class="font-mono text-[10px]">PAYMENT</code> for debits).</li>
          </ol>
        </div>
      </div>
    </section>

    <!-- Section 4: GST Returns & GSTR-2A Import -->
    <section id="acc-gst" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-receipt-percent" class="w-4.5 h-4.5 text-indigo-600" />
        <span>4. GST Returns &amp; GSTR-2A Batch Import (<code class="font-mono text-xs">/accounting/gst-returns</code>)</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">GSTR-1 &amp; GSTR-3B Workflow</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• Select <strong>Month</strong> &amp; <strong>Firm GSTIN</strong> (Principal or APOB) and click <strong>Generate Report</strong> across 11 GSTR-1 tables (<code class="font-mono text-[10px]">4A B2B</code>, <code class="font-mono text-[10px]">4B RC</code>, <code class="font-mono text-[10px]">5 B2CL</code>, <code class="font-mono text-[10px]">6 Exports</code>, <code class="font-mono text-[10px]">7 B2CS</code>, <code class="font-mono text-[10px]">8 Nil</code>, <code class="font-mono text-[10px]">9 Amend</code>, <code class="font-mono text-[10px]">11 Adv</code>, <code class="font-mono text-[10px]">12 HSN B2B/B2C</code>, <code class="font-mono text-[10px]">13 Docs</code>).</li>
            <li>• Run <strong>Validate</strong> before exporting JSON/Excel/PDF: verifies valid 15-char GSTINs and non-zero <code class="font-mono text-[10px]">grossTotal &gt; 0</code> on non-cancelled Sales bills.</li>
            <li>• <strong>GSTR-3B:</strong> Computes Outward 3.1, Eligible ITC Table 4 (excluding Sec 17(5)), and Sec 49A/49B ITC cross-utilization (<code class="font-mono text-[10px]">IGST → IGST/CGST/SGST</code>, then <code class="font-mono text-[10px]">CGST</code> / <code class="font-mono text-[10px]">SGST</code>), reconciled to GL within <code class="font-mono text-[10px]">±₹1.00</code>.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">GSTR-2A CSV Import &amp; Batch Posting</div>
          <ol class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed list-decimal list-inside">
            <li>Choose <strong>Target Firm GSTIN</strong> &amp; default <strong>Purchase Expense Account</strong>, then upload supplier GSTR-2A <code class="font-mono text-[10px]">.csv</code>.</li>
            <li>Review flags: <strong>Place of Supply (POS) Mismatch</strong> advisory, <strong>Rule 37A ITC Risk</strong> (<code class="font-mono text-[10px]">gstr3bFilingStatus === 'N'</code>), <strong>New Parties</strong> (auto-created on post), and <strong>Already Exists</strong> (duplicate <code class="font-mono text-[10px]">supplierBillNo</code> + GSTIN disabled).</li>
            <li>Select <code class="font-mono text-[10px]">NEW_BILL</code> rows and click <strong>Post Selected → Confirm &amp; Post Bills</strong> to create Supplier Parties/COA heads, <code class="font-mono text-[10px]">PURCHASE</code> / <code class="font-mono text-[10px]">DEBIT_NOTE</code> bills, and double-entry GL postings.</li>
          </ol>
        </div>
      </div>
    </section>

    <!-- Section 5: TDS Manager -->
    <section id="acc-tds" class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-shield-check" class="w-4.5 h-4.5 text-amber-600" />
        <span>5. TDS Compliance &amp; Form 26Q Rules (<code class="font-mono text-xs">/accounting/tds-manager</code>)</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 rounded-3xl border border-slate-200 dark:border-zinc-700 overflow-x-auto shadow-xs">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-100/90 dark:bg-zinc-900/60 text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider border-b border-slate-200 dark:border-zinc-700">
              <th class="px-4 py-3">Rule / Mode</th>
              <th class="px-4 py-3">Condition / Trigger</th>
              <th class="px-4 py-3">Rate / Calculation</th>
              <th class="px-4 py-3">Validation / Compliance Note</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-zinc-700 font-medium text-[11px]">
            <tr>
              <td class="px-4 py-3 font-bold text-slate-900 dark:text-white">Sec 194C (PAN Valid)</td>
              <td class="px-4 py-3">4th char of PAN (<code class="font-mono text-[10px]">^[A-Z]{5}[0-9]{4}[A-Z]$</code>)</td>
              <td class="px-4 py-3 font-bold text-emerald-700"><strong>1%</strong> if <code class="font-mono text-[10px]">P</code> (Indiv) / <code class="font-mono text-[10px]">H</code> (HUF); <strong>2%</strong> if <code class="font-mono text-[10px]">C/F/T/A/B</code></td>
              <td class="px-4 py-3 text-slate-500">Lower rate overrides require 1 active firm-scoped <code class="font-mono text-[10px]">TdsExemptionCertificate</code>.</td>
            </tr>
            <tr class="bg-rose-50/30 dark:bg-rose-950/20">
              <td class="px-4 py-3 font-bold text-rose-700 dark:text-rose-400">Sec 206AA (No/Invalid PAN)</td>
              <td class="px-4 py-3">Missing or malformed PAN</td>
              <td class="px-4 py-3 font-bold text-rose-700">Mandatory <strong>20%</strong></td>
              <td class="px-4 py-3 text-slate-500">Server rejects custom rates &ne; 20% (<code class="font-mono text-[10px]">400</code>). Highlighted red in Form 26Q export.</td>
            </tr>
            <tr>
              <td class="px-4 py-3 font-bold text-slate-900 dark:text-white">Sec 194C(5) Thresholds</td>
              <td class="px-4 py-3">Single payment or FY aggregate (Apr 1–Mar 31)</td>
              <td class="px-4 py-3 font-bold">&gt; <strong>₹30,000</strong> single OR &gt; <strong>₹1,00,000</strong> FY aggregate</td>
              <td class="px-4 py-3 text-slate-500">Crossing ₹1L triggers <code class="font-mono text-[10px]">requiresCatchUp</code> on prior untaxed FY payments.</td>
            </tr>
            <tr>
              <td class="px-4 py-3 font-bold text-indigo-700 dark:text-indigo-400">Standard vs Gross-Up (195A)</td>
              <td class="px-4 py-3">Standard Deduct vs Company-Borne Gross-Up</td>
              <td class="px-4 py-3 font-mono text-[10px]">Std: TDS = Gross×r | 195A: Gross = Net/(1-r)</td>
              <td class="px-4 py-3 text-slate-500">Gross-Up posts <code class="font-mono text-[10px]">TDS Borne by Company</code> (<code class="font-mono text-[10px]">EXPENSE</code>) so payee gets full Net.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="bg-slate-900 text-white rounded-3xl p-6 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
        <div class="space-y-1">
          <div class="font-black text-amber-400 uppercase tracking-wider">DB Health Audit &amp; Form 26Q Export (Due 7th of Next Month)</div>
          <p class="text-slate-300 leading-relaxed max-w-2xl">
            Filter by <strong>Fiscal Year</strong>, <strong>Quarter (Q1–Q4 / Full FY)</strong>, and <strong>Tax Section</strong> (<code class="font-mono text-[10px]">194C, 194J, 194I, 194H, 194Q</code>). Run <strong>DB Health Audit</strong> to verify voucher parity and PG <code class="font-mono text-[10px]">labor_advances</code> sync (<code class="font-mono text-[10px]">±₹0.05</code>), then export the 3-sheet <strong>Form 26Q Excel</strong> (Deductee Annexure, Payee Monthly Pivot, Section Summary).
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const sectionLinks = [
  { id: 'acc-vouchers', label: 'Vouchers & Bulk Pay' },
  { id: 'acc-audit', label: 'COA, Audit & Year-End' },
  { id: 'acc-registers', label: 'Bills & Bank Cleaner' },
  { id: 'acc-gst', label: 'GSTR-1 / 3B / 2A' },
  { id: 'acc-tds', label: 'TDS & Form 26Q' }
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
</style>
