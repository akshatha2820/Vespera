# DEPLOYMENT.md

## 1. Environment Variables (Names Only — Never Commit Values)
Frontend `.env` / `.env.local`:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`)
- `VITE_APP_ENV` (`development` | `staging` | `production`)
- `VITE_APP_URL` (canonical frontend origin read & normalized without trailing `/` by [appUrl.js](file:///c:/Vespera/src/lib/appUrl.js); HTTPS enforced when not in dev/test; live `.env` holds `https://vespera-nu-nine.vercel.app/`)
- `VITE_ENABLE_DEV_PAYMENT_MOCK` (dev-only optional flag; `false` in [.env.example](file:///c:/Vespera/.env.example) and production)

## 2. Manual Database Execution
- Baseline Phases 1–3 (`Sections 1–52`): [database_setup.sql](file:///c:/Vespera/database/database_setup.sql).
- Phase 5 Migration (`Sections 53–63`): execute standalone files in order per [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md): [phase5_step1_enums.sql](file:///c:/Vespera/database/phase5_step1_enums.sql) -> [phase5_step2_sections_53_60.sql](file:///c:/Vespera/database/phase5_step2_sections_53_60.sql) -> [phase5_step3_sections_61_62.sql](file:///c:/Vespera/database/phase5_step3_sections_61_62.sql) -> [phase5_step4_section_63.sql](file:///c:/Vespera/database/phase5_step4_section_63.sql) -> [phase5_verify.sql](file:///c:/Vespera/database/phase5_verify.sql).

## 3. Supabase Auth & Edge Functions (`manage-staff` + Razorpay Payment Functions)
- **Deployed & ACTIVE (`2026-12-07`, project `buxaiepmocyeadokpsxx`):**
  - `supabase/functions/_shared/edgeUtils.ts` (CORS allowlist, Web Crypto HMAC-SHA256 verification, constant-time compare, `razorpayFetch`, ownership helpers)
  - `manage-staff` (`verify_jwt: true`), `create-payment` (`verify_jwt: true`), `verify-payment` (`verify_jwt: true`), `reconcile-payments` (`verify_jwt: true`), `refund-payment` (`verify_jwt: true`)
  - `razorpay-webhook` (`verify_jwt: false`, deployed with `--no-verify-jwt`; secured via raw-body `X-Razorpay-Signature` HMAC over `req.text()`, deduplicated via `webhook_events.event_id`; webhook URL `https://buxaiepmocyeadokpsxx.supabase.co/functions/v1/razorpay-webhook`)
- Runtime env vars provided automatically by Supabase (never stored in repository): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Edge secrets (`supabase secrets set`): `APP_URL=https://vespera-nu-nine.vercel.app`, `APP_ENV=production`, `ALLOW_LOCALHOST_ORIGINS=false`, `ALLOWED_ORIGINS=https://vespera-nu-nine.vercel.app`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`. Redirect URLs in `manage-staff` build from server `APP_URL` (`${appOrigin}/auth/callback?next=/staff`) and never trust `Origin`.
- **Supabase Authentication → URL Configuration (Owner Setup):** Site URL = `https://vespera-nu-nine.vercel.app`; Redirect URLs = `.../auth/callback`, `.../sign-in`, `.../login`, `.../staff/login` (plus Custom SMTP + SPF/DKIM/DMARC per [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md)).

## 4. Build, CI, Security Headers & Vercel Hosting
- `npm run lint` · `npm test` · `npm run build` (outputs static Vite bundle to `dist/`).
- [vercel.json](file:///c:/Vespera/vercel.json) pins `framework: "vite"`, `outputDirectory: "dist"`, SPA fallback rewrites to `/index.html`, and strict HTTP headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy` scoped to `'self'`, Supabase `https://*.supabase.co` / `wss://*.supabase.co`, Razorpay `https://checkout.razorpay.com` / `https://api.razorpay.com` / `https://lumberjack.razorpay.com`, and bundled `@fontsource` + optional Google Fonts).
- [robots.txt](file:///c:/Vespera/public/robots.txt) blocks `/admin`, `/staff`, `/auth` and points `Sitemap:` to `https://vespera-nu-nine.vercel.app/sitemap.xml` ([sitemap.xml](file:///c:/Vespera/public/sitemap.xml)).
- Configure public `VITE_*` variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV`, `VITE_APP_URL`, `VITE_ENABLE_DEV_PAYMENT_MOCK=false`) in Vercel Project Settings -> Environment Variables and trigger a fresh Redeploy.
