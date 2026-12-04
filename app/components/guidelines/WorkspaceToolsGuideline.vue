<template>
  <div class="space-y-8 text-slate-700 dark:text-zinc-300 pb-12">
    <!-- Hero Banner -->
    <div class="bg-gradient-to-br from-blue-700 via-indigo-700 to-violet-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 bg-white/15 rounded-xl text-[10px] font-black uppercase tracking-widest text-blue-100 border border-white/15">
            Mail, Chat, AI &amp; Utilities
          </span>
          <span class="px-3 py-1 bg-white/10 text-blue-100 rounded-xl text-[10px] font-black uppercase tracking-widest">
            Spotlight: Ctrl + .
          </span>
        </div>
        <div>
          <h2 class="text-2xl sm:text-3xl font-black uppercase tracking-tight">Mail, Chat, AI &amp; Global Tools Operating Guide</h2>
          <p class="text-xs font-medium text-blue-100/90 mt-2 max-w-2xl leading-relaxed">
            Operational procedures for IMAP/SMTP &amp; AES-GCM Mail Vault setup, attachment limits, 1-on-1 Chat search &amp; media compression, AI Assistant BYOK setup &amp; streaming, and Global Tools Print Settings synchronization.
          </p>
        </div>
      </div>
    </div>

    <!-- Section 1: Mail & Encrypted Mail Vault -->
    <section class="space-y-4">
      <h3 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <UIcon name="i-heroicons-envelope" class="w-4.5 h-4.5 text-blue-600" />
        <span>1. Mail Client &amp; Encrypted Mail Vault (<code class="font-mono text-xs">/mail</code>)</span>
      </h3>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-blue-600 uppercase tracking-wider">Account Setup, Presets &amp; Composer Rules</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Provider Presets:</strong> Typing an address or clicking presets auto-fills IMAP/SMTP ports: <strong>Gmail</strong> (<code class="font-mono text-[10px]">993/465</code>), <strong>Zoho</strong> (<code class="font-mono text-[10px]">993/465</code>), <strong>Yahoo</strong> (<code class="font-mono text-[10px]">993/465</code>), and <strong>Hotmail/Outlook</strong> (<code class="font-mono text-[10px]">993 / 587 STARTTLS</code>). Always click <strong>Test Connection</strong> before saving.</li>
            <li>• <strong>Composer &amp; Attachments:</strong> Supports To/Cc chips (<kbd class="kbd-badge">Enter</kbd> or <kbd class="kbd-badge">,</kbd> adds recipient), drag-and-drop, and clipboard screenshot paste up to <strong>25 MB</strong> per file via Backblaze B2 (auto-falls back to Base64 for files ≤ <strong>2.5 MB</strong> if B2 fails).</li>
            <li>• <strong>Daily Auto-Sync &amp; Reading:</strong> Opening Mail triggers a tab-locked daily background sync (<code class="font-mono text-[10px]">navigator.locks</code> + IndexedDB, up to 50 inbox messages). Full HTML bodies hydrate lazily on click inside an XSS-sanitized Shadow DOM viewer; export to PDF, EML, or TXT.</li>
          </ul>
        </div>

        <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
          <div class="text-xs font-black text-amber-600 uppercase tracking-wider">Encrypted Mail Vault &amp; PIN Rules (Important)</div>
          <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
            <li>• <strong>Zero-Plaintext Storage:</strong> Credentials are encrypted client-side with <strong>PBKDF2 (100,000 iterations) + AES-GCM 256-bit</strong> before syncing the encrypted blob.</li>
            <li>• <strong>Default PIN &amp; Auto-Unlock:</strong> Default PIN is <code class="font-mono text-[10px]">1234</code> (min 4, max 6 chars). Unless you manually click <strong>Lock Vault</strong>, Mail auto-unlocks using your tab's session PIN or <code class="font-mono text-[10px]">1234</code>.</li>
            <li>• <strong>⚠️ No Forgot-PIN Recovery:</strong> There is no PIN reset/recovery flow. If you set a custom PIN and forget it, you must disconnect and re-add the mail account.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Section 2: 1-on-1 Chat & AI Assistant -->
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-teal-600 uppercase tracking-wider">2. 1-on-1 Chat (`/chat`)</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>Filters &amp; Live Polling:</strong> Filter contacts by <code class="font-mono text-[10px]">All</code>, <code class="font-mono text-[10px]">Firm</code>, or <code class="font-mono text-[10px]">Partners</code>. Active thread polls every <strong>2.5s</strong> (pauses automatically when the browser tab is hidden); click <strong>Load older messages</strong> to pull archived history.</li>
          <li>• <strong>Attachments &amp; Compression:</strong> Images are auto-resized to ≤ <strong>1600px</strong> WebP (<code class="font-mono text-[10px]">0.8</code> quality); documents/PDFs cap at <strong>15 MB</strong> with server magic-byte verification.</li>
          <li>• <strong>Actions &amp; Shortcuts:</strong> Reply, Forward to multiple contacts, Delete for Everyone (own messages), 6 quick reactions + 42-emoji picker. Press <kbd class="kbd-badge">Ctrl + F</kbd> to search inside the active chat (<kbd class="kbd-badge">Enter</kbd> next, <kbd class="kbd-badge">Shift + Enter</kbd> prev, <kbd class="kbd-badge">ESC</kbd> close); <kbd class="kbd-badge">Enter</kbd> sends, <kbd class="kbd-badge">Shift + Enter</kbd> adds newline.</li>
        </ul>
      </div>

      <div class="bg-white dark:bg-zinc-800 p-5 rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-xs space-y-2.5">
        <div class="text-xs font-black text-indigo-600 uppercase tracking-wider">3. AI Assistant (`/ai-chat`)</div>
        <ul class="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
          <li>• <strong>BYOK API Keys (IndexedDB):</strong> Supports <strong>Gemini</strong>, <strong>Groq</strong>, and <strong>OpenRouter</strong>, plus optional <strong>Tavily</strong> live web search (<code class="font-mono text-[10px]">auto / force / never</code>). Keys are validated and stored locally in browser IndexedDB (never saved permanently on server).</li>
          <li>• <strong>Streaming &amp; Export:</strong> Responses stream over SSE with an abortable <strong>Stop</strong> control, inline provider-switch fallback on rate limits, code-block copy, and <strong>Export PDF</strong>.</li>
          <li>• <strong>Shortcuts (when focus is inside AI Chat):</strong> <kbd class="kbd-badge">Ctrl + N</kbd> New Chat, <kbd class="kbd-badge">Ctrl + K</kbd> Open Sidebar, <kbd class="kbd-badge">Enter</kbd> Send, <kbd class="kbd-badge">Shift + Enter</kbd> Newline. <em>(Note: <kbd class="kbd-badge">Ctrl + ,</kbd> opens Global Guidelines—use the sidebar gear icon to open AI Key Settings.)</em></li>
        </ul>
      </div>
    </section>

    <!-- Section 3: Global Tools Spotlight & Print Settings Sync -->
    <section class="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl space-y-4">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <h3 class="text-sm font-black uppercase tracking-wider text-teal-400">4. Global Tools Spotlight (<kbd class="kbd-badge dark">Ctrl + .</kbd>) &amp; Print Settings Sync</h3>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-300 leading-relaxed">
        <div>
          <div class="font-extrabold text-white mb-1">🛠️ Spotlight Navigation &amp; 9 Tools</div>
          <p>
            Press <kbd class="kbd-badge dark">Ctrl + .</kbd> anywhere to launch Spotlight. Use arrow keys (<kbd class="kbd-badge dark">↑ ↓ ← →</kbd>) + <kbd class="kbd-badge dark">Enter</kbd> to open: <strong>ERP &amp; Print Settings</strong>, <strong>Calculator Suite</strong> (Standard, Scientific, EMI, GST, P&amp;L), <strong>Unit &amp; Forex Converter</strong>, <strong>Notepad</strong>, <strong>Calendar &amp; Agenda</strong>, <strong>Stopwatch &amp; Timer</strong>, <strong>Text Studio</strong>, <strong>Weather &amp; AQI</strong>, and <strong>Daily News</strong>.
          </p>
        </div>

        <div>
          <div class="font-extrabold text-white mb-1">🖨️ ERP &amp; Print Settings Sync (`SettingsModal`)</div>
          <p>
            Configures default invoice copy label, bank account, visible PDF columns (<code class="font-mono text-[10px]">HSN, Qty, UOM, Rate, Disc, GST, Batch, Narration</code>), jurisdiction, terms, and signatory title. Saves to both server (<code class="font-mono text-[10px]">/accounting/print-settings</code>) and local terminal cache (<code class="font-mono text-[10px]">erp_print_config_terminal</code>), plus JSON export/import in the Data tab.
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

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
.kbd-badge.dark {
  color: #e2e8f0;
  background-color: #1e293b;
  border-color: #334155;
}
</style>
