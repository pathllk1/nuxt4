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
            Multi-Firm, RBAC &amp; DB Consoles
          </span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">SuperAdmin Control Board Operating Guide</h2>
        <p class="text-xs font-medium text-slate-200/90 max-w-2xl leading-relaxed">
          Governance rules for Firm &amp; GSTIN multi-location provisioning, User Grades &amp; <code class="font-mono text-[11px]">linkedLedgerHead</code> isolation, session revocation, System Config flags, and critical safety rules for the Postgres vs MongoDB Consoles (<code class="font-mono text-[11px]">/superadmin</code>).
        </p>
      </div>
    </div>

    <!-- Section 1: Firms & Multi-GSTIN Provisioning -->
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">1. Firms Management &amp; Multi-GSTIN (`FirmFormModal`)</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>Active Context Switcher:</strong> Top header dropdown switches your active firm context (auto-selects the first firm if unset).</li>
          <li>• <strong>GST Locations (`PPOB` &amp; `APOB`):</strong> Add multiple branch GSTINs per firm. Click <strong>Fetch</strong> to run 1-click GSTIN Lookup—populates state code, state, city, PIN, and address (and for the Default <code class="font-mono text-[10px]">PPOB</code> location, also fills Firm Name, Legal Name &amp; PAN). The default location cannot be removed until another location is promoted to Default.</li>
          <li>• <strong>Initial Owner &amp; Status:</strong> Creating a firm can optionally provision an Initial Owner (<code class="font-mono text-[10px]">grade: 'Owner'</code>). Use the status toggle (<code class="font-mono text-[10px]">approved</code> / <code class="font-mono text-[10px]">suspended</code>) to enable or lock firm operations.</li>
        </ul>
      </div>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-emerald-600 uppercase tracking-wider">2. User Roles, Firm Grades &amp; Ledger Scoping</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>System Role &amp; Status:</strong> <code class="font-mono text-[10px]">role</code> is <code class="font-mono text-[10px]">standard</code> or <code class="font-mono text-[10px]">superadmin</code>; <code class="font-mono text-[10px]">status</code> is <code class="font-mono text-[10px]">pending</code>, <code class="font-mono text-[10px]">active</code>, or <code class="font-mono text-[10px]">suspended</code>. Setting a user to <code class="font-mono text-[10px]">suspended</code> immediately revokes all active JWT sessions.</li>
          <li>• <strong>Exact 6 Firm Grades:</strong> <code class="font-mono text-[10px]">Owner</code>, <code class="font-mono text-[10px]">Admin</code>, <code class="font-mono text-[10px]">Manager</code>, <code class="font-mono text-[10px]">Staff</code>, <code class="font-mono text-[10px]">Supervisor</code>, <code class="font-mono text-[10px]">Subcontractor</code>. (<strong>Checker</strong> permissions apply automatically to <code class="font-mono text-[10px]">Owner, Admin, Manager</code> + <code class="font-mono text-[10px]">superadmin</code>.)</li>
          <li>• <strong>Field/Contractor Ledger Binding:</strong> Supervisors &amp; Subcontractors must be provisioned via firm member creation (or Field/Subcontractor portals) so <code class="font-mono text-[10px]">linkedLedgerHead</code> (<code class="font-mono text-[10px]">Advance - ... (Site)</code> or <code class="font-mono text-[10px]">Subcontract - ...</code>) is bound; without it, their wallets return an access/configuration error.</li>
        </ul>
      </div>
    </section>

    <!-- Section 2: DB Consoles Safety Warning -->
    <section class="space-y-4">
      <div class="bg-rose-50 dark:bg-rose-950/30 border-2 border-rose-200 dark:border-rose-900/60 rounded-2xl p-5 space-y-2">
        <div class="flex items-center gap-2 text-xs font-black text-rose-700 dark:text-rose-400 uppercase tracking-wider">
          <UIcon name="i-heroicons-exclamation-triangle" class="w-4.5 h-4.5" />
          <span>Critical Operational Distinction: Postgres Console vs MongoDB Console</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] text-slate-700 dark:text-zinc-300 leading-relaxed">
          <div>
            <strong>🐘 Postgres Console (`sql.unsafe` — LIVE WRITE CAPABLE):</strong> Lists tables, previews rows, exports JSON/Excel, and executes raw SQL via <code class="font-mono text-[10px]">sql.unsafe(query)</code> with <strong>NO read-only guard</strong>. Any <code class="font-mono text-[10px]">UPDATE</code>, <code class="font-mono text-[10px]">DELETE</code>, or DDL statement will execute directly against PostgreSQL—use <code class="font-mono text-[10px]">SELECT</code> only for diagnostics.
          </div>
          <div>
            <strong>🍃 MongoDB Console (Strictly Read-Only):</strong> Lists collections, previews paginated documents, and restricts custom queries strictly to <code class="font-mono text-[10px]">find</code>, <code class="font-mono text-[10px]">aggregate</code>, <code class="font-mono text-[10px]">countDocuments</code>, and <code class="font-mono text-[10px]">stats</code> (<code class="font-mono text-[10px]">400</code> on any write operation).
          </div>
        </div>
      </div>
    </section>

    <!-- Section 3: Logs, Metrics, AI Analyzer & System Settings -->
    <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-[11px]">
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">🛡️ Security Logs</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Loads latest 50 security events filtered by severity (<code class="font-mono text-[10px]">critical, high, medium, low</code>).</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">⚡ System Metrics</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Displays Node version, CPU, heap/RSS memory, uptime, and live Postgres &amp; MongoDB sizes/counts.</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">✨ AI Data Analyzer</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Samples Postgres tables or Mongo collections to CSV and runs AI diagnostics using your browser's IndexedDB AI keys.</p>
      </div>
      <div class="bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-1.5">
        <div class="font-black text-slate-900 dark:text-white uppercase">⚙️ System Settings</div>
        <p class="text-slate-500 dark:text-zinc-400 leading-snug">Toggles live <code class="font-mono text-[10px]">maintenanceMode</code> (locks non-admin access) and <code class="font-mono text-[10px]">allowNewSignups</code>, plus masked <code class="font-mono text-[10px]">process.env</code> inspection.</p>
      </div>
    </section>
  </div>
</template>
