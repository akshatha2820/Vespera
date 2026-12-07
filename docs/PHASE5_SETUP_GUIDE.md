# Vespera — Phase 5 Setup & Verification Guide

**Document Owner Guide:** Every section below covers manual dashboard, DNS, SQL, and Edge Function configuration that must be executed by the Vespera owner/administrator. The coding agent never claims these manual steps complete and never stores live secrets in the repository.

---

## Milestone P1 — Production Domain, Authentication & Security Headers

### 1. Hosting Environment Variables (Vercel)
1. Open **Vercel Dashboard → Project (`vespera`) → Settings → Environment Variables**.
2. Ensure the following **public-only** variables are configured for **Production** (and Preview where appropriate):
   - `VITE_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = `<your-supabase-anon-or-publishable-key>`
   - `VITE_APP_ENV` = `production`
   - `VITE_APP_URL` = `https://vespera-nu-nine.vercel.app` *(exact HTTPS origin, no path)*
   - `VITE_ENABLE_DEV_PAYMENT_MOCK` = `false`
3. Confirm **zero secret keys** (`SUPABASE_SERVICE_ROLE_KEY`, Razorpay `key_secret`, webhook secrets, SMTP passwords) exist in any `VITE_*` variable or Vercel client environment variable.
4. Trigger a **Redeploy** from **Vercel → Deployments → Redeploy** (without build cache if updating `VITE_*` values, because Vite embeds `VITE_*` at build time).

### 2. Supabase Authentication — URL Configuration
1. Open **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to:
   - `https://vespera-nu-nine.vercel.app`
3. Under **Redirect URLs**, keep only explicit required routes (avoid broad wildcards):
   - `https://vespera-nu-nine.vercel.app/auth/callback`
   - `https://vespera-nu-nine.vercel.app/sign-in`
   - `https://vespera-nu-nine.vercel.app/login`
   - `https://vespera-nu-nine.vercel.app/staff/login`
   - Development-only (remove or keep strictly for local test project):
     - `http://localhost:5173/auth/callback`
     - `http://localhost:5173/sign-in`
     - `http://localhost:5173/login`
     - `http://localhost:5173/staff/login`
4. Click **Save**.

### 3. Supabase Authentication — Email Templates & Custom SMTP
1. Open **Supabase Dashboard → Authentication → Emails (Templates)**:
   - Review **Confirm signup**, **Invite user**, **Magic Link**, and **Reset Password** templates.
   - Verify every action link uses `{{ .SiteURL }}` or `{{ .ConfirmationURL }}` (so links resolve to `https://vespera-nu-nine.vercel.app/auth/callback?...`).
   - If you prefer **6-digit email OTP codes** for customer sign-in (`/sign-in`), ensure the **Magic Link** template displays `{{ .Token }}` clearly alongside or instead of a click-only link.
2. Open **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**:
   - Enable **Custom SMTP** using your transactional mail provider (Resend, Postmark, AWS SES, Brevo, or Zoho Mail). Built-in Supabase email is strictly rate-limited and unsuitable for live customer traffic.
   - Enter SMTP Host, Port (`465` or `587`), Username, Password, Sender Email (e.g. `concierge@<your-verified-domain>`), and Sender Name (`Vespera`).
3. In your domain DNS provider, publish:
   - **SPF** TXT record authorizing your SMTP/email provider
   - **DKIM** CNAME/TXT records provided by your SMTP/email provider
   - **DMARC** `_dmarc` TXT record (start with `v=DMARC1; p=none; rua=mailto:...` then tighten to `p=quarantine`)

### 4. Supabase Edge Function Secrets (`manage-staff` & future Phase 5 functions)
Run from CLI or set in **Supabase Dashboard → Edge Functions → Secrets**:
```bash
supabase secrets set APP_URL="https://vespera-nu-nine.vercel.app"
supabase secrets set APP_ENV="production"
supabase secrets set ALLOW_LOCALHOST_ORIGINS="false"
supabase secrets set ALLOWED_ORIGINS="https://vespera-nu-nine.vercel.app"
```
Then deploy `manage-staff` (keep default JWT verification enabled — never pass `--no-verify-jwt`):
```bash
supabase functions deploy manage-staff
```

### 5. Security Headers & CSP Allowances (`vercel.json`)
`vercel.json` enforces strict headers across all routes (`/(.*)`):
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `Content-Security-Policy` allows only:
  - Scripts (`script-src`): `'self'` and `https://checkout.razorpay.com` (Razorpay Checkout script)
  - Connections (`connect-src`): `'self'`, `https://*.supabase.co`, `wss://*.supabase.co`, `https://api.razorpay.com`, `https://lumberjack.razorpay.com`
  - Frames (`frame-src`): `'self'`, `https://api.razorpay.com`, `https://checkout.razorpay.com`
  - Styles (`style-src`): `'self' 'unsafe-inline'` (Tailwind runtime styles + Google Fonts stylesheet) and `https://fonts.googleapis.com`
  - Fonts (`font-src`): `'self' data: https://fonts.gstatic.com`
  - Images (`img-src`): `'self' data: blob: https:` (product photos uploaded to Supabase Storage & HTTPS media)
  - `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`

---

## Milestone P1 — Live Domain Verification Checklist (Owner Runs on `https://vespera-nu-nine.vercel.app`)

Record each Pass/Fail result and screenshot/date back into `.ai/TESTING.md`:

- [ ] **SPA Deep Links / Hard Refresh:** Open `https://vespera-nu-nine.vercel.app/auth/callback`, `/shop`, `/staff/login`, `/track-order` directly in a fresh tab and press F5 — zero Vercel `404` responses.
- [ ] **Customer Registration & Email Verification:** Register on `/sign-in` (or open verification link on a second browser/mobile device) -> lands on `/auth/callback` on `https://vespera-nu-nine.vercel.app` (never `localhost`) -> authenticates into `/account`.
- [ ] **Customer OTP Sign-In & Sign-Out:** Request OTP on `/sign-in` -> enter 6-digit code -> signed in as customer -> sign out cleanly.
- [ ] **Password Reset (Cross-Device Safe):** Request reset from `/sign-in`, `/login`, or `/staff/login` -> click email link on another device/session -> lands on `/auth/callback?type=recovery&next=...` -> sets new password without falling back to storefront home.
- [ ] **Staff Invite & Force Recovery:** Invite staff from `/admin/users` (Path A or B) -> resend invite -> staff opens email link -> lands on `/auth/callback?next=/staff` -> updates temporary password -> lands cleanly in `/staff`.
- [ ] **Security Headers Check:** Inspect Network tab response headers on `/` in Chrome DevTools -> verify `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY` are present.
- [ ] **Public Search Crawl Controls:** Verify `https://vespera-nu-nine.vercel.app/robots.txt` blocks `/admin`, `/staff`, `/auth` and `https://vespera-nu-nine.vercel.app/sitemap.xml` uses `https://vespera-nu-nine.vercel.app/`.

---

*Next milestones (P2 Database Foundation SQL verification queries, P5 Razorpay webhooks & live test payments, P7 SMTP deliverability checks) will be appended to this guide as each milestone is delivered.*
