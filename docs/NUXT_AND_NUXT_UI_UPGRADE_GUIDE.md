# Nuxt & Nuxt UI Upgrade Guide (Local, Vercel & Upstash)

This guide documents the upgrade of **BusinessPro Suite (`nuxt4`)** from **`nuxt@4.5.1`** and **`@nuxt/ui@4.10.0`** to **`nuxt@4.7.1`** and **`@nuxt/ui@4.13.1`**, along with the complete post-upgrade verification checklist and step-by-step operations for **Vercel** and **Upstash Redis**.

---

## 1. Version Matrix & Key Ecosystem Changes

| Component | Before | After | Notes |
| :--- | :--- | :--- | :--- |
| `nuxt` | `4.5.1` | **`4.7.1`** | Security patches (`4.6.4`, `4.7.0`), Nuxt CLI `4.1`, `my-bad` v1 dev errors, V8 compile hints, template diagnostics |
| `@nuxt/ui` | `4.10.0` | **`4.13.1`** | Lazy-loaded overlays, ~27% smaller per-page JS, `useToast().promise()`, `UTable`/`UInputMenu`/`UModal` fixes |
| `@nuxt/devtools` | bundled (`3.4.0`) | **`4.3.0`** (`devDependencies`) | Nuxt `4.7` decoupled DevTools into `@nuxt/devtools-onboard`; installed explicitly in `devDependencies` |
| `vue` | `3.5.40` | **`3.5.47`** | Satisfies Nuxt `4.7` minimum `^3.5.46` (`NUXT_B7042`) |
| `nitropack` | `2.13.4` | **`2.14.0`** | Fixes `cache`/`swr` security (`GET`/`HEAD` only, skips `Set-Cookie` & `private`/`no-store` responses) |
| `@nuxt/icon` | `2.4.1` | **`2.6.5`** | Payload SVG storage without per-instance `useAsyncData`, memoized icon CSS, consistent SSR SVG IDs |
| `@nuxt/fonts` | `0.14.0` | **`1.2.2`** | `throwOnError` now defaults to `true` in `nuxt build`; cache moved to `node_modules/.cache/nuxt/fonts/meta` |
| `@nuxtjs/color-mode` | `4.0.1` | **`4.2.0`** | Updated automatically via `@nuxt/ui` |
| `tailwindcss` | `4.3.3` | **`4.3.5`** | Updated cleanly via dedupe |
| `typescript` | `5.6.3` | **`6.0.3`** | Upgraded for Nuxt `4.7` `libReplacement` support (`TS5023` resolved) |
| `vue-tsc` | `2.1.10` | **`3.4.0`** | Upgraded for `vite-plugin-checker` & TypeScript `6` compatibility |
| **Node.js** | `v22.18.0` (local) | **`v26.14.0`** (local) / **`24.x`** (Vercel) | Nuxt `4.6+` requires **`^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0`** |

---

## 2. Step-by-Step Local Upgrade & Verification Process

> The package upgrades below were executed in the repository (`package.json` & `package-lock.json`). Use this exact workflow on any other developer machine or future patch bump.

### Step 1 — Verify Node.js Version
```bash
node -v
npm -v
```
Confirm Node.js satisfies `^22.22.3 || ^24.15.0 || >=26.0.0` (local environment verified at `v26.14.0`, `npm 11.21.3`).

### Step 2 — Clean Existing Nuxt & Bundler Caches
```bash
npx nuxt cleanup
```
This removes `.nuxt`, `.output`, `dist`, `node_modules/.vite`, and `node_modules/.cache`, preventing stale cache issues across the `@nuxt/fonts` `0.14 → 1.2` and Nuxt `4.7` `.nuxt/cache/typecheck` layout changes.

### Step 3 — Upgrade Nuxt Core & Deduplicate Lockfile
```bash
npx nuxt upgrade --dedupe
```
This updates `nuxt` to `4.7.1`, brings `vue` to `3.5.47` (`>=3.5.46`), updates `nitropack` (`2.14.0`), `vite` (`8.4.1`), and `@nuxt/cli` (`4.1`), and deduplicates `package-lock.json`.

### Step 4 — Upgrade `@nuxt/ui` & Deduplicate
```bash
npm install @nuxt/ui@latest
npm dedupe
```
This updates `@nuxt/ui` to `4.13.1` along with `@nuxt/icon` (`2.6.5`), `@nuxt/fonts` (`1.2.2`), and `@nuxtjs/color-mode` (`4.2.0`).

### Step 5 — Install `@nuxt/devtools` Explicitly
Nuxt `4.7` no longer bundles `@nuxt/devtools` directly. Because [nuxt.config.ts](../nuxt.config.ts) sets `devtools: { enabled: true }`, install it in `devDependencies`:
```bash
npm install -D @nuxt/devtools
```

### Step 6 — Regenerate Types & Run Tests
```bash
npx nuxt prepare
npm run test:accounting
```
Verify `.nuxt` types and icon bundles generate cleanly (`244` icons across `heroicons` and `lucide`) and all unit tests pass.

### Step 7 — Run Production Build & Local Preview Smoke Test
```bash
npm run build
npm run preview
```
When inspecting build output:
1. **Confirm no `NUXT_B7042` warning** (confirms `vue >= 3.5.46`).
2. **Confirm no `@nuxt/fonts` build failure** (`@nuxt/fonts` `1.x` sets `throwOnError: true` in production builds; if a third-party font provider ever causes CI failures, add `fonts: { throwOnError: false }` in `nuxt.config.ts`).
3. **Check `NUXT_B4025` Template Diagnostics:** Nuxt `4.7` checks static `<NuxtLink>` paths against `app/pages/` (the `<NuxtLink to="/subcontractor">` warning in `app/pages/dashboard.vue` was fixed to `/accounting/subcontractor-monitoring`).
4. **Local smoke test (`npm run preview`):**
   - Open `http://localhost:3000` and verify light-mode styling (`app/assets/css/main.css`), icons, and navigation.
   - Test modals (`GlobalConfirmModal`, `UModal`), tables (`UTable`), autocomplete menus (`UInputMenu mode="autocomplete"`), dropdowns (`UDropdownMenu`), and toasts (`useToast`).
   - Test authenticated SSR + API calls (`/api/firms`, login/refresh flow).

### Step 8 — Run Typecheck
```bash
npm run typecheck
```
- `typescript` (`6.0.3`) and `vue-tsc` (`3.4.0`) are installed in `devDependencies`, and all app/server type errors have been resolved so `npm run typecheck` (`nuxt typecheck`) exits `0` cleanly.
- `nuxt.config.ts` keeps `typescript.typeCheck: false` during `dev`/`build` so Vercel builds stay fast and within memory limits while CI/local checks run `npm run typecheck` separately.
- Keep `typescript` on **`6.x`** until `vue-tsc` supports TypeScript `7.x`.

---

## 3. Step-by-Step Guide for Vercel

Your app deploys via Nitro's zero-config Vercel preset (`nitro.preset` is not overridden in `nuxt.config.ts`) and [vercel.json](../vercel.json). Follow these steps in order:

### Step 1 — Verify Node.js Version in Vercel
1. Open **Vercel Dashboard → Your Project → Settings → Build and Deployment**.
2. Locate **Node.js Version** and confirm it is set to **`24.x`** (already verified in your project settings).
   - Do **not** downgrade to `20.x` or an older `22.x` (`< 22.22.3`); Nuxt `4.7.1` / `@nuxt/cli` v4 requires `^22.22.3 || ^24.15.0 || >=26.0.0`.
   - Click **Save** if you made any change (requires a redeploy to take effect).

### Step 2 — Verify Build & Install Commands in Vercel
In **Vercel Dashboard → Settings → Build and Deployment**:
1. **Framework Preset:** `Nuxt.js` (auto-detected).
2. **Build Command:** Confirm it uses `npm run build` (or default override `npm run build`) so `package.json`'s `--max-old-space-size=4096` flag is respected:
   ```json
   "build": "node --max-old-space-size=4096 node_modules/nuxt/bin/nuxt.mjs build"
   ```
3. **Install Command:** Default `npm install` (runs `"postinstall": "nuxt prepare"` automatically).

### Step 3 — Verify Required Environment Variables in Vercel
In **Vercel Dashboard → Settings → Environment Variables**, verify all Production (and Preview, if applicable) variables exist with no extra quotes or whitespace:
- `MONGODB_URI`, `POSTGRES_URL`
- `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- `NUXT_PUBLIC_UPSTASH_REDIS_REST_URL`, `NUXT_PUBLIC_UPSTASH_REDIS_REST_READ_TOKEN`
- `CRON_SECRET`, `APP_TIMEZONE=Asia/Kolkata`
- `NUXT_PUBLIC_APP_URL` (your production HTTPS URL)
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_BASE64`, `COUCHBASE_*`, `B2_*`, `GST_ACCELERATOR_*`

### Step 4 — Deploy to a Preview Branch First
1. Commit your updated `package.json`, `package-lock.json`, and this guide on a feature/upgrade branch and push to Git.
2. Open the **Vercel Preview Deployment** generated for the branch.
3. Verify in **Vercel → Deployment → Building Logs**:
   - Node `v24.x` was used.
   - `nuxt prepare` and `nuxt build` succeeded with `Nitro 2.14.0` and `@nuxt/fonts 1.2.2`.
   - No missing module errors for `pdfmake` (`nitro.externals.external: ['pdfmake']`).
4. Smoke-test the Preview URL:
   - Public cached routes (`/about`, `/contact`, `/privacy`, `/terms`).
   - `/api/firms` JSON response.
   - Login, token refresh, and a page using `UTable` / `UModal` / `UInputMenu` / PDF generation (`pdfmake`).

### Step 5 — Deploy to Production
Merge the branch to your production branch (e.g. `main`) or promote the verified deployment to Production.

### Step 6 — Purge Vercel CDN / Edge & Data Cache (Mandatory Security Step)
Because [modules/redis-cache.ts](../modules/redis-cache.ts) enables `cache` + `swr` route rules (`/api/_nuxt_icon/**`, `/api/firms`, `/about`, `/contact`, `/privacy`, `/terms`), Nuxt's `4.6.4` and `4.7.0` security advisories (`GHSA-jxc9-w3j6-pwp2`) explicitly require purging upstream CDN/edge caches after upgrading so no pre-patch `_payload.json` or cached responses remain:
1. Open **Vercel Dashboard → Your Project → Settings → Caches** (or **Storage / Edge Network → Caches** depending on UI layout).
2. Click **Purge Everything** (or purge **CDN Cache** and **Data Cache**).
   - *Alternative via Vercel CLI:*
     ```bash
     npx vercel cache purge
     ```
3. If you want a completely fresh build artifact cache as well, trigger one **Redeploy** from **Deployments → `...` → Redeploy** with **"Use existing Build Cache"** **unchecked**.

### Step 7 — Post-Deploy Vercel Runtime Checks
1. Open **Vercel Dashboard → Project → Logs (Runtime Logs)** and browse key pages + `/api/firms` to confirm zero `500` errors or hydration warnings.
2. Check **Vercel → Settings → Cron Jobs** (or `cron-job.org` if transitioned per `docs/CRON_JOB_ORG_SETUP_GUIDE.md`) to verify `/api/cron/check-expiries` (`vercel.json` region `bom1`) continues returning `200`.
3. Verify security headers from `vercel.json` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`) are present on responses.

---

## 4. Step-by-Step Guide for Upstash Redis

In this application, Upstash Redis serves **two separate roles** on the same database:
1. **Nitro Route Cache (`modules/redis-cache.ts`):** mounted with `base: 'nitro:cache:'` for `/api/_nuxt_icon/**`, `/api/firms`, `/about`, `/contact`, `/privacy`, and `/terms`.
2. **Application Operational State (`server/`):**
   - `auth:rotated:*` — JWT refresh-token rotation grace cache (`server/utils/redis.ts`)
   - `ratelimit:*` / `ratelimit:ban:*` — API rate limiting (`server/middleware/security.global.ts`)
   - `cron:*` — Distributed cron locks and deduplication markers (`server/cron/_shared.ts`)
   - GSTIN cache (`server/utils/gst-portal.ts`) & chat hot-cache

> **CRITICAL — DO NOT RUN `FLUSHDB` OR `FLUSHALL`:** Running a full database flush in Upstash will wipe active JWT rotation grace keys, rate-limit counters/bans, and cron deduplication markers. **Only delete keys starting with `nitro:cache:`.**

### Step 1 — Sign In & Select the Production Database
1. Go to [https://console.upstash.com/](https://console.upstash.com/) and open **Redis**.
2. Select the database whose REST URL matches `UPSTASH_REDIS_REST_URL` in Vercel Production.

### Step 2 — Verify Credentials & Read-Only Token Sync
1. Open the database **Details** tab in Upstash Console.
2. Confirm **`UPSTASH_REDIS_REST_URL`** and **`UPSTASH_REDIS_REST_TOKEN`** match Vercel Production.
3. Scroll to **Read-Only Token** (used by `NUXT_PUBLIC_UPSTASH_REDIS_REST_READ_TOKEN` for direct browser chat polling) and confirm it matches Vercel Production.
4. Check **Usage / Quota** to confirm you are well below command/storage limits before and after cache warm-up.

### Step 3 — Purge Only `nitro:cache:*` Keys (Safe Selective Purge)
Perform this **immediately after** deploying the Nuxt `4.7.1` build to Vercel Production:

#### Option A — Using Upstash Console Data Browser (UI)
1. In your Upstash Redis database, open the **Data Browser** tab.
2. In the key filter/search box, enter **`nitro:cache:*`**.
3. Review the matched keys (they will look like `nitro:cache:handlers:...` or `nitro:cache:routes:...`).
4. Delete only those `nitro:cache:*` keys. Leave `auth:rotated:*`, `ratelimit:*`, `cron:*`, and other app keys untouched.

#### Option B — Using a Safe Node One-Liner (`SCAN` + `DEL` for `nitro:cache:*` only)
Run locally with your Production `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (from `.env` or shell variables):
```bash
node --env-file=.env -e "
import('@upstash/redis').then(async ({ Redis }) => {
  const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
  let deleted = 0;
  while (true) {
    let cursor = '0';
    const matched = [];
    do {
      const [nextCursor, keys] = await redis.scan(cursor, { match: 'nitro:cache:*', count: 500 });
      cursor = String(nextCursor);
      if (keys.length) matched.push(...keys);
    } while (cursor !== '0');
    if (!matched.length) break;
    for (let i = 0; i < matched.length; i += 200) {
      await redis.del(...matched.slice(i, i + 200));
    }
    deleted += matched.length;
  }
  console.log('Deleted nitro:cache:* keys:', deleted);
});
"
```

### Step 4 — Verify Clean Cache Regeneration
1. Visit your production `/about` page and call `GET https://<YOUR_DOMAIN>/api/firms` twice.
2. Check **Upstash Console → Data Browser** (`nitro:cache:*`) or **Metrics → Commands** to confirm fresh cache entries are written under `nitro:cache:`.
3. Confirm authenticated API endpoints (which return `401` or `Set-Cookie` or `Cache-Control: private`/`no-store`) are **not** stored in `nitro:cache:*` (enforced by Nitro `2.14.0`).

---

## 5. Recommended Follow-Up Items (Separate PRs)

1. **Optional SSR Throughput Boost:** If your app does not add routes dynamically via `router.addRoute()` at runtime, test `experimental: { staticRoutes: true }` in `nuxt.config.ts` (introduced in Nuxt `4.7`, speeds up SSR route matching and enables `early404`).
2. **Optional `runtimeConfig` Validation:** Nuxt `4.7` supports Standard Schema (including `zod`, already installed) in `runtimeConfig` to fail fast on missing production env vars at startup.
3. **Hold on Nuxt 5 / Nitro v3:** Keep `future.compatibilityVersion: 4` and Nitro v2 (`nitropack`) for production stability. Test `future.compatibilityVersion: 5` or `nitro` v3 on a separate experimental branch when ready to migrate `server/` from `h3` v1 to `nuxt/server`.
