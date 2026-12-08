<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-slate-800 via-indigo-900 to-slate-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-amber-400/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-amber-400/20 text-amber-200 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-300/20">
            Role: superadmin Required
          </span>
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-100 border border-white/15">
            Multi-Firm, 7-DB Health, ERP Watchdog &amp; Security
          </span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">SuperAdmin Control Board Operating Guide</h2>
        <p class="text-xs font-medium text-slate-200/90 max-w-2xl leading-relaxed">
          Governance rules for Firm &amp; GSTIN multi-location provisioning, User sessions &amp; lockouts, Cross-Firm ERP integrity &amp; cron runners, 7-backend health probes, enforced System Config flags, and Read-Only locked DB Consoles (<code class="font-mono text-[11px]">/superadmin</code>).
        </p>
      </div>
    </div>

    <!-- Section 1: Firms, Users & Sessions -->
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">1. Firms Management &amp; Module Footprint</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>Active Context Switcher:</strong> Top header dropdown switches your active firm context (auto-selects the first firm if unset).</li>
          <li>• <strong>Module Footprint:</strong> Displays aggregated member count, active bills, Work Orders/Documents, Labor Leaders, and active FY Period Lock per firm.</li>
          <li>• <strong>Status Audit:</strong> Suspending or approving a firm invalidates firm caches and records an immutable <code class="font-mono text-[10px]">admin_action</code> entry in <code class="font-mono text-[10px]">SecurityLog</code>.</li>
        </ul>
      </div>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">2. User Sessions, Approvals &amp; Account Unlocks</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>1-Click Approval &amp; Unlock:</strong> Pending signups can be approved directly from User Directory; brute-force locked accounts show their failed-attempt count and can be unlocked via <code class="font-mono text-[10px]">/unlock</code>.</li>
          <li>• <strong>Session Inspector &amp; Force Logout:</strong> Inspect active device/IP sessions per user and forcefully revoke all JWT sessions immediately.</li>
          <li>• <strong>Strong Temporary Passwords:</strong> New user creation generates a random 14-character temporary password rather than a static default.</li>
        </ul>
      </div>
    </section>

    <!-- Section 2: DB Consoles & AI Redaction -->
    <section class="space-y-4">
      <div class="bg-emerald-50 dark:bg-emerald-950/25 border-2 border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-5 space-y-2">
        <div class="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
          <UIcon name="i-heroicons-shield-check" class="w-4.5 h-4.5" />
          <span>Read-Only Safety Lock &amp; PII Redaction</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] text-slate-700 dark:text-zinc-300 leading-relaxed">
          <div>
            <strong>🐘 Postgres Console (Read-Only Default):</strong> Enforces single-statement <code class="font-mono text-[10px]">SELECT / WITH / EXPLAIN / SHOW</code> queries by default (<code class="font-mono text-[10px]">403</code> on mutations). Executing write/DDL SQL requires explicitly unlocking Write Mode and providing a mandatory audit reason logged to <code class="font-mono text-[10px]">SecurityLog</code>.
          </div>
          <div>
            <strong>🍃 MongoDB Console &amp; AI Analyzer:</strong> MongoDB queries remain strictly read-only (<code class="font-mono text-[10px]">find, aggregate, countDocuments, stats</code>). <code class="font-mono text-[10px]">AiDataAnalyzer</code> automatically masks passwords, tokens, PAN, Aadhaar, bank numbers, and Data URLs server-side and renders plain-text findings without <code class="font-mono text-[10px]">v-html</code>.
          </div>
        </div>
      </div>
    </section>

    <!-- Section 3: ERP Ops, Multi-DB Health, Logs & Settings -->
    <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-[11px]">
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">🛠️ ERP &amp; Cron Ops</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Cross-firm GL Trial Balance check, PeriodLock &amp; PostingBarrier status, WageJob monitor, Telegram cron history, and Dry-Run/Live cron triggers.</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">⚡ Multi-DB Health</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Live probes for MongoDB, Primary Postgres, Supabase Postgres, Upstash Redis, Couchbase, Backblaze B2, and Firebase.</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">🛡️ Security Audit Logs &amp; Exports</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Server-side search, action/severity/date filters, pagination, and guarded SuperAdmin Excel/CSV/JSON exports (5,000-row cap, formula-injection neutralization, PII redaction, and full <code class="font-mono text-[10px]">admin_action</code> audit trail).</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">⚙️ System Settings</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Enforced <code class="font-mono text-[10px]">maintenanceMode</code> (503 for non-superadmins), <code class="font-mono text-[10px]">allowNewSignups</code>, session cleanup trigger, and masked <code class="font-mono text-[10px]">process.env</code> table.</p>
      </div>
    </section>
  </div>
</template>
