<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-emerald-700 via-teal-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-100 border border-white/15">
            Client &amp; Subcontractor Work Orders
          </span>
          <span class="px-3 py-1 bg-amber-400/20 text-amber-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-300/20">
            Variations, RA Bills &amp; 30-Day Alerts
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Work Orders &amp; Document Registry Guide</h2>
          <p class="text-xs font-medium text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            Rules for tracking Client &amp; Subcontractor Work Orders, variations, final agreement amounts, running bills, payments, balances, 10 MB direct cloud attachments, 4-sheet Excel exports, and Telegram expiry alerts (<code class="font-mono text-[11px]">/documents</code>).
          </p>
        </div>
      </div>
    </div>

    <!-- Section 1: Work Order Commercial Tracking -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-folder-open" class="w-4.5 h-4.5 text-emerald-600" />
        <span>1. Work Orders, Variations, Running Bills &amp; Balances</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">Categories &amp; Agreement Math (Flat Totals)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Three Categories:</strong> <code class="font-mono text-[10px]">Client WO</code> (Receivable), <code class="font-mono text-[10px]">Subcontractor WO</code> (Payable), and <code class="font-mono text-[10px]">Compliance</code> (BGs, licenses, insurance).</li>
            <li>• <strong>Final Agreement Amount:</strong> Computed automatically as <code class="font-mono text-[10px]">Original WO Value + Additions - Deductions</code> from the Variations log.</li>
            <li>• <strong>Running Bills &amp; Payments:</strong> Log <code class="font-mono text-[10px]">RA-01, RA-02</code> bills and record payments linked to an RA bill or as an on-account advance.</li>
            <li>• <strong>Soft Variance Warnings:</strong> The workspace highlights a yellow warning whenever Running Bills or Payments exceed the Final Agreement Amount (without blocking entry).</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">30-Day Compliance Window &amp; Balances</div>
          <div class="space-y-2 text-[11px]">
            <div class="flex items-center justify-between px-3 py-1.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 font-bold">
              <span>Expired</span>
              <span class="font-mono">today &gt; effectiveExpiry (daysLeft &lt; 0)</span>
            </div>
            <div class="flex items-center justify-between px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 font-bold">
              <span>Expiring Soon</span>
              <span class="font-mono">0 ≤ daysLeft ≤ 30 days</span>
            </div>
            <div class="flex items-center justify-between px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
              <span>Safe / Active</span>
              <span class="font-mono">daysLeft &gt; 30 days (or no expiry)</span>
            </div>
            <p class="text-slate-500 dark:text-zinc-400 pt-1 leading-relaxed">
              <strong>Agreement Balance</strong> = <code class="font-mono text-[10px]">Final Agreement - Paid/Received</code>. <strong>Export Excel</strong> generates a 4-sheet workbook (Summary, Variations, Running Bills, Payments).
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 2: File Attachments & Storage -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-paper-clip" class="w-4.5 h-4.5 text-blue-600" />
        <span>2. File Attachments &amp; Direct Cloud Storage (10 MB)</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs text-[11px] text-slate-600 dark:text-zinc-300 grid grid-cols-1 md:grid-cols-3 gap-4 leading-relaxed">
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Permitted Types &amp; 10 MB Cap</div>
          <p>Accepts <code class="font-mono text-[10px]">.pdf, .png, .jpg, .jpeg, .doc, .docx, .xls, .xlsx</code> up to <strong>10 MB per file</strong> via direct Backblaze B2 upload (500 KB fallback if B2 is unconfigured).</p>
        </div>
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Multi-File &amp; Authenticated Access</div>
          <p>Attach files to the main Work Order, individual Variations, Running Bills, Payments, or the multi-file Attachments tab. Downloads stream securely via <code class="font-mono text-[10px]">/api/documents/attachment</code> with firm isolation.</p>
        </div>
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Time Extensions via Variations</div>
          <p>Adding a Variation with an <code class="font-mono text-[10px]">Extended Expiry Date</code> automatically advances the Work Order's effective expiry if later than the current date.</p>
        </div>
      </div>
    </section>

    <!-- Section 3: Telegram Bot Linking & Daily Alerts -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-bell-alert" class="w-4.5 h-4.5 text-indigo-600" />
        <span>3. Telegram Expiry Alerts Setup &amp; Bot Commands</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">Eligibility &amp; 10-Minute Linking Steps</div>
          <ol class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed list-decimal list-inside">
            <li><strong>Back-Office Only:</strong> Only active, unlocked users with firm grade <code class="font-mono text-[10px]">Owner, Admin, Manager, or Staff</code> can link Telegram.</li>
            <li>Click <strong>Telegram Alerts</strong> in the header and click <strong>Connect Telegram</strong>.</li>
            <li>Open the 10-minute deep link and tap <strong>Start</strong> in Telegram; the modal links automatically.</li>
          </ol>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-teal-600 uppercase tracking-wider">Daily Digest &amp; Bot Commands</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Daily Cron Alerting:</strong> Scans open records (excluding <code class="font-mono text-[10px]">Closed</code> and <code class="font-mono text-[10px]">Completed</code>) that have an expiry date within the 30-day window.</li>
            <li>• <strong>Telegram Chat Commands:</strong> Send <code class="font-mono text-[10px]">/status</code>, <code class="font-mono text-[10px]">/stop</code>, <code class="font-mono text-[10px]">/resume</code>, or <code class="font-mono text-[10px]">/help</code> directly to the bot.</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
