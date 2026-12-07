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


---

## Milestone P2 — Database Foundation (Manual SQL Execution & Verification)

> **Important PostgreSQL Execution Order (`55P04` Safe):** PostgreSQL requires new `ALTER TYPE ... ADD VALUE` enum labels to commit before direct `INSERT` statements (Section 59) reference `'pending_payment'`, `'payment_failed'`, or `'refunded'`. Run **Part A** first, wait for `Success`, then run **Part B**.

### 1. Execute Consolidated SQL Sections `53–59`
Open **Supabase Dashboard → SQL Editor → New query** and run:

1. **Part A (Enum Extensions — Section 53 Step 1):**
   - Copy lines from `-- [P2 STEP 1 OF 2]` through `ALTER TYPE invoice_type_enum ADD VALUE IF NOT EXISTS 'bill_of_supply';` in [database_setup.sql](file:///c:/Vespera/database/database_setup.sql).
   - Click **Run** and confirm `Success. No rows returned`.
2. **Part B (Schema, Settings, Payments, Invoices, Functions, RLS & Permissions — Sections 53 Step 2 through 59):**
   - Copy from `-- [P2 STEP 2 OF 2]` to the end of [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) (`SECTION 59`).
   - Click **Run** and confirm `Success`.
3. *(If not yet re-run from earlier Phase 2/hotfix):* Also ensure **Sections 39–40** (`calculate_storefront_quote` `v_coupon_code` + `cod_available` fix and `sha256` guest token fix) in `database/database_setup.sql` are up to date in your database.

### 2. SQL Verification Queries (Run & Confirm Results)
Paste these verification queries into **Supabase SQL Editor** after running Part A & Part B:

```sql
-- 1. Confirm all 13 new tables exist with RLS enabled (rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'payment_settings', 'email_settings', 'payments', 'razorpay_orders',
    'payment_attempts', 'webhook_events', 'refunds', 'payment_reconciliation_cases',
    'invoice_sequences', 'credit_notes', 'credit_note_items',
    'email_outbox', 'serviceable_pincodes'
  )
ORDER BY tablename;

-- 2. Confirm private invoices bucket (public MUST be false)
SELECT id, public FROM storage.buckets WHERE id = 'invoices';

-- 3. Confirm UT-without-legislature GST split flags (must be 5 UTs: AN, CH, DH, LA, LD)
SELECT code, name, gst_state_code, is_union_territory, is_ut_without_legislature
FROM public.indian_states
WHERE is_ut_without_legislature = true
ORDER BY code;

-- 4. Confirm zero client write policies on gateway/immutable tables
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'payments', 'razorpay_orders', 'payment_attempts', 'webhook_events',
    'refunds', 'invoices', 'invoice_items', 'invoice_sequences',
    'credit_notes', 'credit_note_items', 'email_outbox'
  )
  AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL');
-- Expected: 0 rows returned!

-- 5. Confirm sensitive Phase 5 atomic routines are revoked from anon/authenticated
SELECT p.proname, r.rolname, has_function_privilege(r.rolname, p.oid, 'EXECUTE') AS can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
WHERE n.nspname = 'public'
  AND p.proname IN (
    'allocate_invoice_sequence',
    'release_expired_payment_reservations',
    'confirm_online_payment_atomic',
    'record_refund_atomic'
  )
ORDER BY p.proname, r.rolname;
-- Expected: can_execute = false for anon & authenticated, true for service_role!

-- 6. Confirm Phase 5 permission catalog & default role assignment
-- (Master Admin = 13 new permissions; Store Manager = ONLY payments:view + invoices:view)
SELECT ar.slug, pm.resource, pm.action
FROM public.role_permissions rp
JOIN public.admin_roles ar ON ar.id = rp.role_id
JOIN public.permissions pm ON pm.id = rp.permission_id
WHERE pm.resource IN (
  'payments', 'webhooks', 'invoices',
  'settings_payments', 'settings_tax', 'settings_invoice',
  'settings_business', 'settings_email', 'settings_shipping'
)
ORDER BY ar.slug, pm.resource, pm.action;
```

### 3. P2 Decision Mapping Note (`D-055`)
Because existing `permission_action_enum` enforces the 7 fixed actions (`view`, `create`, `edit`, `delete`, `approve`, `export`, `manage_settings`), Phase 5 permissions map cleanly as:
- `payments:view` -> payment list/detail inspection (Master Admin + Store Manager)
- `payments:approve` -> issue Razorpay/manual refunds (Master Admin)
- `payments:edit` -> re-sync Razorpay state & resolve reconciliation cases (Master Admin)
- `webhooks:view` / `webhooks:edit` -> webhook log inspection & retry (Master Admin)
- `invoices:view` / `invoices:create` -> invoice viewing/download (Master Admin + Store Manager view) & PDF issue/re-generation (Master Admin)
- `settings_payments:manage_settings`, `settings_tax:manage_settings`, `settings_invoice:manage_settings`, `settings_business:manage_settings`, `settings_email:manage_settings`, `settings_shipping:manage_settings` (Master Admin)


---

## Milestone P3 — Business Details, Accountant GST Rules & SQL Section 60 Update

### 1. Execute SQL Section `60` in Supabase SQL Editor
After Milestone P2 (`Sections 53–59`) has been executed cleanly, run **Section 60** from [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) in **Supabase Dashboard → SQL Editor**:
- Copy from `-- SECTION 60: PHASE 5 SERVER GST ENGINE, PLACE-OF-SUPPLY & COD SNAPSHOTS` through the end of the file and click **Run**.
- This updates `get_public_store_config()`, upgrades `calculate_storefront_quote()` to full paise-exact GST compliance (CGST+SGST, CGST+UTGST for `AN/CH/DH/LA/LD`, IGST, inclusive/exclusive, proportional remainder-safe discounts, 3 shipping tax modes, grand-total round-off), and upgrades `place_cod_order()` to persist itemized GST & HSN snapshots plus `payments` rows.

### 2. Accountant / Owner Decisions to Enter in Admin UI
1. **Admin → GST & Taxes (`/admin/taxes`):**
   - Select **GST Registration Status** (`Unregistered`, `Regular GST Registered`, or `Composition Scheme`).
   - Enter **Legal Business Name**, **Trade Name**, **GSTIN**, optional **PAN**, **Registered Business State**, **Registered Address**.
   - Select **Shipping & COD Tax Treatment** (default: *Apportion at Goods Rates*, pending accountant confirmation), **Invoice Issue Trigger**, **Series Prefixes** (`invoice_prefix`, `credit_note_prefix`), footer terms, and optional round-off / bank details.
   - Create Tax Categories with verified 4/6/8-digit **HSN Codes** and add effective-dated GST rates (`0%`, `5%`, `18%`, `40%`; `12%` and `28%` are marked historical per the Sep 2025 GST Council revision).
   - Check **Accountant-confirmed GST configuration ready** ONLY after the accountant verifies these values. Until checked, Vespera bills **zero GST** and displays an honest *"Pending tax confirmation"* notice.
2. **Admin → Products & Variants (`/admin/products`):**
   - Edit each active fragrance product and assign its **GST Tax Category & HSN** (or set a variant-level override if gift boxes/atomizers carry a different HSN/slab).
3. **Admin → Store & Payment Settings (`/admin/settings`):**
   - Keep **Online Razorpay Checkout** disabled (`false`) until Milestone P4–P5 Edge Functions and test-mode webhooks are deployed and verified.
