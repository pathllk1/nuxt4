<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-emerald-700 via-teal-700 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-emerald-100 border border-white/15">
            Contracts, Licenses &amp; BGs
          </span>
          <span class="px-3 py-1 bg-amber-400/20 text-amber-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-300/20">
            30-Day Expiry Window &amp; Telegram
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Documents &amp; Compliance Vault Operating Guide</h2>
          <p class="text-xs font-medium text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            Rules for document registration, expiry extension overrides, portfolio valuation, 500 KB attachment storage (Backblaze B2 / fallback), Excel directory export, and Telegram expiry alert setup (<code class="font-mono text-[11px]">/documents</code>).
          </p>
        </div>
      </div>
    </div>

    <!-- Section 1: Registration, Expiry Logic & Portfolio Rules -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-folder-open" class="w-4.5 h-4.5 text-emerald-600" />
        <span>1. Document Lifecycle, Expiry Override &amp; Portfolio Rules</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">Fields, Effective Expiry &amp; Status</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Required Fields:</strong> <code class="font-mono text-[10px]">Document Name</code>, <code class="font-mono text-[10px]">Reference Number</code>, and <code class="font-mono text-[10px]">Original Expiry Date</code>. Optional: <code class="font-mono text-[10px]">Start Date</code>, <code class="font-mono text-[10px]">Extended Expiry Date</code>, <code class="font-mono text-[10px]">Closed Date</code>, <code class="font-mono text-[10px]">Value (₹)</code>, <code class="font-mono text-[10px]">Description</code>.</li>
            <li>• <strong>Extended Expiry Override:</strong> Whenever <code class="font-mono text-[10px]">Extended Expiry Date</code> is set, it overrides <code class="font-mono text-[10px]">Original Expiry Date</code> across all status badges, charts, and Telegram alerts (<code class="font-mono text-[10px]">COALESCE(extended, original)</code>).</li>
            <li>• <strong>Closing a Document:</strong> Setting Status to <code class="font-mono text-[10px]">Closed</code> (e.g., settled BG or terminated contract) keeps the record in Registry Details but <strong>excludes</strong> it from Active Portfolio Value, Expired/Expiring Soon counts, charts, and Telegram alerts.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">30-Day Compliance Window &amp; Valuation</div>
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
              <span class="font-mono">daysLeft &gt; 30 days</span>
            </div>
            <p class="text-slate-500 dark:text-zinc-400 pt-1 leading-relaxed">
              <strong>Active Portfolio Value</strong> sums all non-Closed documents (including Expired ones until marked <code class="font-mono text-[10px]">Closed</code>). <strong>Export Excel</strong> (<code class="font-mono text-[10px]">Documents_Directory_YYYY-MM-DD.xlsx</code>) includes all rows with clickable file hyperlinks.
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 2: File Attachments & Storage -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-paper-clip" class="w-4.5 h-4.5 text-blue-600" />
        <span>2. File Attachments &amp; Storage Rules</span>
      </h3>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs text-[11px] text-slate-600 dark:text-zinc-300 grid grid-cols-1 md:grid-cols-3 gap-4 leading-relaxed">
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Permitted Types &amp; 500 KB Cap</div>
          <p>Accepts <code class="font-mono text-[10px]">.pdf, .png, .jpg, .jpeg, .doc, .docx, .xls, .xlsx</code>. Strict maximum file size is <strong>500 KB</strong> enforced on both client and server.</p>
        </div>
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Backblaze B2 &amp; Fallback</div>
          <p>Files upload to private Backblaze B2 storage (with automatic Base64 fallback if B2 is unconfigured). Opening an attachment uses a 24-hour signed authorization token.</p>
        </div>
        <div>
          <div class="font-black text-slate-900 dark:text-white mb-1">Edits &amp; Sorting</div>
          <p>Editing a document without picking a new file preserves the existing attachment. Click any column header in Registry Details to cycle <code class="font-mono text-[10px]">Asc → Desc → Default</code>.</p>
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
            <li><strong>Back-Office Only:</strong> Only active, unlocked users with firm grade <code class="font-mono text-[10px]">Owner, Admin, Manager, or Staff</code> can link Telegram (Supervisors &amp; Subcontractors are excluded).</li>
            <li>Click <strong>Telegram Alerts</strong> in the Documents header (or in <code class="font-mono text-[10px]">Ctrl + . → Settings → Notifications</code>) and click <strong>Connect Telegram</strong>.</li>
            <li>A single-use deep link (<code class="font-mono text-[10px]">t.me/bot?start=token</code>, valid for <strong>10 minutes</strong>) opens in Telegram. Tap <strong>Start</strong> in Telegram; the modal polls every 3 seconds and links automatically.</li>
            <li>One Telegram account binds to one user at a time (linking rebinds any previous user on that chat ID).</li>
          </ol>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-teal-600 uppercase tracking-wider">Daily Digest &amp; Bot Commands</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Daily Cron Alerting:</strong> Scans all non-Closed documents within the <strong>30-day window</strong> (<code class="font-mono text-[10px]">Expired Xd ago</code>, <code class="font-mono text-[10px]">Expires TODAY</code>, <code class="font-mono text-[10px]">TOMORROW</code>, or <code class="font-mono text-[10px]">in X days</code>), deduplicated once per document per day.</li>
            <li>• <strong>Telegram Chat Commands:</strong> Send <code class="font-mono text-[10px]">/status</code> (connection info), <code class="font-mono text-[10px]">/stop</code> (pause alerts), <code class="font-mono text-[10px]">/resume</code> (re-enable alerts), or <code class="font-mono text-[10px]">/help</code> directly to the bot.</li>
            <li>• <strong>Web Controls:</strong> Use <strong>Pause / Resume Alerts</strong>, <strong>Reconnect</strong>, or <strong>Disconnect</strong> inside the Telegram Alerts modal, where the last cron scan timestamp and status are also displayed.</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
