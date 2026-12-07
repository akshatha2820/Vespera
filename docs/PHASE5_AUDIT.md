# Phase 5 Audit & Implementation Plan (`P0`) — Razorpay, GST, Invoices, Shipping & Production Configuration

> **Audit Date:** 2026-12-07  
> **Scope:** Mandatory P0 inspection and architecture plan prior to writing any Phase 5 feature code or migration SQL.  
> **Project:** Vespera (`c:\Vespera`) — React 19 + Vite + pure JavaScript (`.js`/`.jsx`) + Tailwind CSS + Supabase (PostgreSQL, Auth, Storage, Deno Edge Functions) + Vercel.  
> **Status:** Complete for Owner Review — **STOPPED at P0 Gate awaiting owner approval and decisions (`§13`).**

---

## 1. Executive Summary & Prompt Reconciliation (`§0.2` / `§2`)

Two baseline tensions between the generic Phase 5 prompt and Vespera's confirmed project decisions (`.ai/DECISIONS.md`) require explicit reconciliation in P0:

1. **Frontend Language (`D-001` vs `PROJECT_OVERVIEW.md` R-03):**
   - **Verified Reality:** The entire frontend (`src/`) and test suite (`tests/`) is pure JavaScript (`.js`/`.jsx`, ES2022) with `eslint.config.js` and no TypeScript config (`package.json`). Existing Edge Functions (`supabase/functions/manage-staff/index.ts`) use **Deno TypeScript (`.ts`)** per Supabase's supported Edge runtime.
   - **Recommendation:** Continue pure JavaScript for `src/` and `tests/`, and use `.ts` for Deno Edge Functions (`create-payment`, `verify-payment`, `razorpay-webhook`, `reconcile-payments`, `refund-payment`, `issue-invoice`, `send-email`, `manage-staff`).
2. **Monetary Storage (`D-005` / `D-025` vs Prompt `§3` rule 6 & `§8`):**
   - **Verified Reality:** All 60 existing PostgreSQL tables (`orders`, `order_items`, `order_payments`, `invoices`, `invoice_items`, `tax_rates`, `shipping_rules`, `variant_price_tiers`) and RPCs (`calculate_storefront_quote`, `place_cod_order`, `staff_mark_cod_collected`) store money as **`NUMERIC(12,2)` INR**, converting to integer paise only at `src/lib/paymentAdapter.js` (`toPaise`).
   - **Recommendation (`D-039` Proposed):** Honor the additive-only, non-destructive rule (`§3` rule 2): keep `NUMERIC(12,2)` on all existing tables/APIs, store explicit integer **`amount_paise BIGINT`** + `currency TEXT DEFAULT 'INR'` on all new gateway/ledger tables (`payments`, `payment_attempts`, `razorpay_orders`, `refunds`), and store exact `amount_paise` snapshots alongside `NUMERIC(12,2)` GST lines so ₹1 = 100 paise parity is guaranteed without breaking Phases 1–3.
3. **Retired GST Slabs (`§0.2`):**
   - Keep `tax_rates` effective-dated (`effective_from`, `effective_to`, `is_active`). Never hard-code fragrance rates; seed standard slab reference options (`0%`, `5%`, `18%` active; `12%` and `28%` inactive/historical per 22 Sep 2025 GST Council revision; `40%` selectable) only once the owner/accountant confirms product HSNs and rates.
4. **Secrets Hygiene (`§0.2`):**
   - Keep Razorpay Key Secret, Webhook Secret, SMTP / email provider API keys, and `SUPABASE_SERVICE_ROLE_KEY` strictly in **Supabase Edge Function secrets** — never in database tables, Admin forms, `VITE_` variables, `.env` frontend files, or logs.

---

## 2. What Exists (Verified in Code, Schema & Live Config)

Inspecting [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) (`6,628` lines, `52` sections, `60` tables), `src/`, `supabase/`, and live read-only RPC `get_public_store_config()` confirms:

### 2.1 Database & RPCs
- **Brand, Store & Invoice Config (`Section 7`):**
  - `brand_profiles` (live `brand_name: "Vespera"`), `store_settings` (`currency: "INR"`, `time_zone: "Asia/Kolkata"`, live `store_state: "Karnataka"`, `announcement_text`, `dispatch_time_text`, `large_stock_adjustment_threshold`, `cod_max_order_amount`), `invoice_settings` (`legal_business_name`, `gstin`, `registered_address`, `state_code`, `invoice_prefix`, `next_sequence_number`, `credit_note_prefix`, `terms_and_notes`, `is_gst_confirmed`).
  - Live `tax_configured` is currently **`false`** (pending accountant/owner GST confirmation).
- **Indian States (`Section 32`):**
  - `indian_states` seeded with **36 states/UTs**, `code`, `name`, `gst_state_code`, `is_union_territory`.
  - **Subtle defect for GST:** `DL`, `PY`, and `JK` have legislatures (CGST + SGST), whereas `CH`, `DH`, `LD`, `AN`, and `LA` do **not** have a legislature (CGST + UTGST). Both share `is_union_territory = true` without distinguishing legislative status.
- **Tax Tables (`Section 13`):**
  - `tax_categories` (`id`, `name`, `hsn_code`, `description`, `is_active`), `tax_rates` (`tax_category_id`, `cgst_rate`, `sgst_rate`, `igst_rate`, `is_tax_inclusive`, `effective_from`, `effective_to`, `is_active`), `product_tax_assignments` (`product_id PK`, `tax_category_id`).
- **Orders & Payments (`Sections 16, 33, 35, 42, 45`):**
  - `orders`: totals (`subtotal_amount`, `discount_amount`, `tax_amount`, `shipping_amount`, `total_amount`, `refunded_amount`), `place_of_supply_state`, `payment_method`, `idempotency_key UNIQUE`, `guest_token_hash`, `coupon_code_snapshot`, `assigned_to`, `cod_collected_*`, `return_review_*`, `refund_status`, shipping/cancel/return columns.
  - `order_items`: includes `discount_snapshot`, `tax_classification_snapshot`, `cgst_rate_snapshot`, `sgst_rate_snapshot`, `igst_rate_snapshot`, `taxable_value`, `tax_amount`, `line_total`. *(Note: `place_cod_order()` currently hardcodes `0` for `taxable_value`/`tax_amount` and leaves `discount_snapshot` / tax rate snapshots unset.)*
  - `order_payments` (`Section 35`): `order_id`, `method IN ('cod','razorpay')`, `status`, `amount`, `currency`, `provider_order_id`, `provider_payment_id`, `metadata`. Currently unused by `place_cod_order` and `staff_mark_cod_collected`.
  - `shipments` & `shipment_status_history` (`Section 45`): active manual courier/tracking workflow (`staff_upsert_shipment`).
- **Invoices (`Section 17` & `Section 23`):**
  - `invoices` & `invoice_items` tables exist alongside `trg_prevent_issued_invoice_mutation` (`BEFORE UPDATE OR DELETE`, blocks edits/deletes when `OLD.status = 'issued'`).
  - No `invoice_sequences`, `credit_notes`, `round_off_amount`, `bill_of_supply` type, PDF generator, or server-side issuing RPC exists yet.
- **Quote & Order RPCs (`Sections 39–40`):**
  - `calculate_storefront_quote()` (`Section 39`): evaluates variant tiers, stock, coupon, active `shipping_rules` (updated `237639b` to fix `v_coupon` and prefer `cod_available = true` for COD quotes — awaits owner SQL re-run if not yet applied), basic inclusive/exclusive tax (missing UTGST, registration modes, shipping/COD tax, discount apportionment remainder handling, round-off, and per-line tax breakdown in `v_lines`), plus SHA-256 `quote_hash`.
  - `place_cod_order()` (`Section 40`): atomic COD placement with `idempotency_key`, `FOR UPDATE OF inv` stock lock, `guest_access_token` (`sha256`), and `admin_notifications`.
- **Shipping (`Sections 18 & 45`):**
  - `shipping_zones` (2 live zones) & `shipping_rules` (2 live rules: *Metro Priority Air Courier* `express` `cod_available: true`; *Pan-India Insured Fragrance Dispatch* `standard` `cod_available: false`). No `serviceable_pincodes` table exists.
- **Permissions (`Sections 6, 29, 43`):**
  - 60+ permission rows seeded cleanly across `master_admin`, `store_manager`, `fulfilment_staff`, `inventory_staff`, `support_agent` + custom roles + `user_permission_overrides` + `requires_password_reset` marker gate.

### 2.2 Frontend, Auth & Edge Functions
- **Admin UI (`src/pages/admin/`):**
  - `TaxesPage.jsx`: edits `invoice_settings` + creates `tax_categories` & `tax_rates`. Missing: tax-category edit/deactivate UI, slab/HSN guidance, **per-product/variant tax assignment UI** (`ProductsPage.jsx` does not write `product_tax_assignments`), registration status (`unregistered`/`regular`/`composition`), shipping tax treatment, rounding options.
  - `StoreSettingsPage.jsx`: basic store address/state/currency (`INR` locked) / dispatch text. No payment/invoice/email settings screens, no Payments/Refunds/Webhooks/Reconciliation screens.
  - `OrdersPage.jsx`: lists `orders` + `invoices(*)` relation, allows direct status/tracking update (`updateOrderStatus` via PostgREST), **no invoice issue/view/download**, no refund/payment inspection.
  - `ShippingSettingsPage.jsx`: manages `shipping_zones` & `shipping_rules` (+ 1-click COD toggle added `237639b`). No pincode serviceability CSV/table UI.
- **Customer Checkout (`src/pages/storefront/`, `src/lib/paymentAdapter.js`):**
  - `CheckoutPage.jsx` reads `getAvailablePaymentMethods()` where Razorpay is explicitly disabled (`isConfigured: false`). Supports COD + `OrderConfirmationPage.jsx` + `TrackOrderPage.jsx`.
- **Auth & URLs (`AuthContext.jsx`, `RouteMeta.jsx`, `CustomerSignInPage.jsx`):**
  - Supports password, Email OTP, `PASSWORD_RECOVERY` reset flow (`requestPasswordReset`, `completePasswordRecovery`), staff forced password reset, and automatic `/staff` routing.
  - Auth & canonical URLs currently use `window.location.origin` inline across multiple files; `signUpWithPassword` & `signInWithOtp` do not pass explicit `emailRedirectTo`.
- **Edge Functions (`supabase/functions/`):**
  - Only `manage-staff/index.ts` exists (currently `404` on live Supabase awaiting owner `npx supabase functions deploy manage-staff`). Supports `create_invite`, `create_with_password`, `resend_invite`, `reset_password`, `set_active`, `force_sign_out`, `change_email`, `delete_unused` with `ALLOWED_ORIGINS` + Vespera Vercel regex.

---

## 3. Discrepancies Between `.ai/` Memory and Actual Reality

Audited every `.ai/` file against disk/code and found the following drift (will update cleanly in this P0 wrap-up):

1. **`.ai/DEPLOYMENT.md`:** Does not list `VITE_APP_URL` even though `.env` already defines `VITE_APP_URL`; omits Vercel project domain note (`vespera-nu-nine.vercel.app`) and P1–P4 deployed auth/shipping notes.
2. **`.ai/PROGRESS.md` & `.ai/PROJECT_CONTEXT.md`:** Still describe Phase 1 / Phase 3 (`14` test files / `56` tests) instead of actual verified baseline (`17` test files, `70` tests, Session 9–11 fixes for auth recovery, `v_coupon`, `ShippingSettingsPage` COD toggle, mega-menu hover, and `canShowStaffSwitchButton`).
3. **`.ai/FILE_MAP.md`:** Missing `tests/auth_recovery_and_checkout_fixes.test.jsx` and `tests/staff_edge_fallback.test.js` (17 test files + `tests/setup.js` exist).
4. **`.ai/BUGS_AND_ISSUES.md`:** Still marks `ISSUE-04` (`digest()` fix) as pending when live `get_public_store_config` & quote checks show Sections `39–40` were updated (only the `v_coupon_code` / `cod_available` priority update from `237639b` & `9869d1c` remains to re-run if not executed), and lacks current tracking for undeployed `manage-staff` (`404`) + live `Pan-India Insured Fragrance Dispatch` (`cod_available: false`).
5. **`database/database_setup.sql` Internal Redefinitions:** `get_my_permissions()` is defined in Section 22 (`869`), redefined in Section 44 (`3865`), and redefined again in Section 51 (`5515`); `prevent_self_master_admin()` is similarly redefined in Sections 22, 44, and 51. Safe in single-file execution (last `CREATE OR REPLACE` wins), though developers reading early lines must check Section 51 for active behavior.
6. **Direct Client Updates in `OrdersPage.jsx` (`commerceService.js:31-42`):** Calls `.from('orders').update(patch)` directly for Master Admin instead of `staff_update_order_status()`, bypassing state transition rules and `order_status_transitions` checks.

---

## 4. Production URL, Hosting & Environment Audit (`§7.1`)

### 4.1 `.env` Variable Names & Canonical URL Discovery
- **`.env` Variable Names (no secret values exposed):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV`, **`VITE_APP_URL`**.
- **`.env.example` Gap:** Only lists `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV` (**missing `VITE_APP_URL`** and `VITE_ENABLE_DEV_PAYMENT_MOCK` dev docs).
- **Discovered `VITE_APP_URL` Value:** `https://vespera-nu-nine.vercel.app/`
  - Valid `https://` scheme for staging/Vercel deployment, **contains a trailing slash `/`** that must be normalized cleanly (`origin` without trailing slash).
  - Differs from `vesperascent.com` referenced in `PROJECT_OVERVIEW.md` and `https://vespera.in` hardcoded in `public/sitemap.xml`. Owner must confirm whether launch uses a custom domain (`vesperascent.com`) or `https://vespera-nu-nine.vercel.app`.
  - No secrets or `service_role` tokens exist in `.env`, `.env.example`, `src/`, or `dist/assets/*.js` (`0` matches verified).

### 4.2 Hardcoded / Stale URL & Redirect Audit

| File & Line | Finding | Purpose | Proposed Fix (P1) |
|---|---|---|---|
| `public/sitemap.xml:3–17` | Hardcodes `https://vespera.in/...` (15 URLs) | SEO sitemap | Parameterize / align with confirmed production domain via build/config or owner domain (`D-040`). |
| `public/robots.txt:1–12` | Relative `Sitemap: /sitemap.xml`; missing `Disallow: /staff` | Search crawler policy | Add `Disallow: /staff` and canonical absolute `Sitemap:` URL using confirmed domain. |
| `src/components/storefront/RouteMeta.jsx:40` | Uses `window.location.origin` | `<link rel="canonical">` | Read canonical origin from central `src/lib/appUrl.js` helper (`VITE_APP_URL` validated). |
| `src/context/AuthContext.jsx:59–60` | Uses `window.location.origin` in `requestPasswordReset` | Password reset redirect | Build via central `buildAppUrl('/sign-in' \| '/login' \| '/staff/login')`. |
| `src/context/AuthContext.jsx:307–355` | `signUpWithPassword`, `sendEmailOtp`, `sendCustomerEmailOtp` omit `emailRedirectTo` | Auth email link targets | Pass explicit `emailRedirectTo: buildAppUrl('/auth/callback')` / route URLs. |
| `src/services/commerceService.js:454,468,543,548,596` & `StaffLifecycleModals.jsx:138` | Uses `window.location.origin` inline (6 places) | Staff invite / signup / reset redirects | Centralize through `buildAppUrl(...)`. |
| `src/pages/LoginPage.jsx:233,293,333`, `StaffPortalPages.jsx:223,251`, `StaffLifecycleModals.jsx:684` | Placeholder `admin@vesperascent.com`, `name@vesperascent.com` | Input placeholders | Non-executable UI hints only; keep or replace with generic `you@domain.com` / brand domain once confirmed. |
| `supabase/functions/manage-staff/index.ts:3–11,200–225` | `DEFAULT_ALLOWED_ORIGINS` lists `localhost:*` & `127.0.0.1:*`; Vercel preview regex allows `vespera-*.vercel.app`; no `APP_URL` server secret | Edge CORS & redirect URL | Add server-side `APP_URL` secret (`Deno.env.get('APP_URL')`) to build invite/email links reliably; move localhost fallback behind explicit env flag or keep strictly for local dev; use explicit `ALLOWED_ORIGINS` secret. |
| `vercel.json:1–12` | Has SPA rewrite `/(.*) -> /index.html`, **no `headers` block** | Hosting SPA & CSP | Add security headers + CSP allowing `'self'`, Supabase project domain (`connect-src`/`img-src`), Razorpay (`script-src https://checkout.razorpay.com`, `frame-src https://api.razorpay.com https://checkout.razorpay.com`, `connect-src https://api.razorpay.com https://lumberjack.razorpay.com`). |
| `src/App.jsx` | Missing `/auth/callback` route | Dedicated PKCE / hash token exchange & confirmation result view | Add `/auth/callback` route (`RouteMeta noindex`) to handle email confirmation, recovery, and error feedback cleanly on hard refresh or cross-device email clicks. |

*(CI workflow `.github/workflows/ci.yml` runs lint/test/build only; zero localhost URLs.)*

---

## 5. Security Review of Existing Payment, Order & Invoice Schema

1. **Direct Client Writes to `orders` (`Section 26`, lines `1528–1536`) + `guard_order_financial_columns()` (`Section 47`, lines `4130–4157`):**
   - `Authorized create orders` (`INSERT`) and `Authorized edit orders` (`UPDATE`) exist for authenticated staff holding `orders:create`/`orders:edit`.
   - While `guard_order_financial_columns()` blocks non-Master-Admin staff from altering monetary columns or `payment_status`/`payment_method` on `UPDATE`, there is **no `BEFORE INSERT` financial guard** on `orders`, and `Master admin manages invoices` (`lines 1555–1565`) permits direct PostgREST `INSERT`/`UPDATE`/`DELETE` on draft `invoices` and `invoice_items`.
   - **Phase 5 Remediation:** New ledger tables (`payments`, `payment_attempts`, `razorpay_orders`, `webhook_events`, `refunds`, `credit_notes`, `credit_note_items`, `invoice_sequences`, `email_outbox`) will have **zero** client write policies (`service_role` and `SECURITY DEFINER` RPCs only). Existing `invoices`/`invoice_items` write policies should also be tightened (or replaced with `SECURITY DEFINER` RPCs under owner approval) so even admins cannot forge totals directly via PostgREST.
2. **Missing Customer Read Policy on `invoice_items`:**
   - `Section 36` (`line 2166`) defines `"Customers view own invoices"`, **but omits `"Customers view own invoice_items"`**. Customers cannot view line-level invoice details without a server RPC or added SELECT policy scoped to `orders.customer_id = public.current_customer_id()`.
3. **Guest Payment & Invoice Access (`§4.6` & `§9.6`):**
   - Existing `orders.guest_token_hash` (`sha256` hex) protects `track_order_public`, `request_order_cancellation`, and `request_order_return`. Reusing this exact hashed token pattern inside `create-payment`, `verify-payment`, `payment-status`, and signed-invoice download RPC/Edge Functions keeps guest checkout secure without weakening `orders` RLS.
4. **Online Stock Reservation Not Active:**
   - `inventory.reserved_stock` exists in `Section 12` (`available_stock GENERATED ALWAYS AS (current_stock - reserved_stock) STORED`), and `staff_update_order_status` decrements `reserved_stock` on cancel, **but `place_cod_order` deducts `current_stock` immediately without touching `reserved_stock`**. Phase 5 will activate timed `reserved_stock` holds (`order_stock_reservations` / `orders.reservation_expires_at`) for `pending_payment` online orders + atomic finalization in the shared confirmation routine (`§4.4`).
5. **Payment Status Gap in `order_payments` vs `orders`:**
   - `place_cod_order()` and `staff_mark_cod_collected()` do **not** insert/update `order_payments`, leaving `order_payments` unpopulated for COD orders.
   - `OrdersPage.jsx` calls direct table `.update(patch)` (`commerceService.js:31`) rather than `staff_update_order_status()`, bypassing state-machine enforcement.

---

## 6. Module-by-Module Gap Analysis (`P1–P9`)

| Module | Current State | Classification | Required Additions |
|---|---|---|---|
| **Prod URLs, Routing, Auth & CSP** | `vercel.json` SPA rewrite exists; `VITE_APP_URL` unreferenced; no CSP or `/auth/callback` | `needs-ui` / `needs-config` | `src/lib/appUrl.js`, `/auth/callback`, update `AuthContext`/`RouteMeta`/`commerceService`/`StaffLifecycleModals`, CSP headers in `vercel.json`, `APP_URL` Edge secret, sync `.env.example` & `sitemap.xml`/`robots.txt`. |
| **Payments Ledger & Razorpay Orders** | Only `order_payments` (`Section 35`) exists, unused | `needs-table` / `needs-function` / `needs-edge-function` | Extend enums; add `payments`, `payment_attempts`, `razorpay_orders`, `webhook_events`, `refunds`, `payment_reconciliation_cases`; `confirm_online_payment()` SQL RPC; Edge Functions `create-payment`, `verify-payment`, `razorpay-webhook`, `reconcile-payments`, `refund-payment`. |
| **Stock Reservations (`§4.4`)** | `inventory.reserved_stock` column exists | `needs-column` / `needs-function` | `orders.reservation_expires_at`, `orders.needs_review`; `place_online_order()` (reserve stock), `release_expired_reservations()` (lazy + scheduled), late-payment re-reserve/needs-review branch in confirmation RPC. |
| **GST Engine & Product Tax Assignment** | `tax_categories`, `tax_rates`, `product_tax_assignments`, partial quote tax exist | `needs-column` / `needs-function` / `needs-ui` | Add `indian_states.is_ut_without_legislature`, `invoice_settings` (`gst_registration_mode`, `shipping_tax_mode`, `enable_round_off`, `invoice_issue_trigger`, `print_bank_details`, `bank_details`), `orders` (`tax_summary_snapshot`, `round_off_amount`, `utgst_amount`), `order_items` (`hsn_snapshot`, `utgst_rate_snapshot`, `cgst/sgst/utgst/igst_amount`); rewrite `calculate_storefront_quote` GST engine; add HSN/category picker in `ProductsPage.jsx` + `TaxesPage.jsx` edit/slabs UI. |
| **Invoices & Credit Notes** | `invoices` & `invoice_items` + immutability trigger exist | `needs-table` / `needs-column` / `needs-policy` / `needs-function` / `needs-edge-function` / `needs-ui` | Add `invoice_sequences` (FY row lock), `credit_notes`, `credit_note_items`; private `invoices` Storage bucket; `issue_invoice_for_order()`, `issue_credit_note_for_refund()`; `issue-invoice` PDF Edge Function (embedded ₹ font); customer `invoice_items` RLS + signed URL download UI on Order Detail & `/admin/orders`. |
| **Checkout & Customer Payment UX** | COD-only `CheckoutPage.jsx`, Razorpay stub disabled in `paymentAdapter.js` | `needs-ui` | Feature-flagged Razorpay option (`payment_settings.online_payments_enabled`), `create-payment` -> Razorpay modal/redirect (`callback_url`) -> `verify-payment` -> status polling; Pending / Failed (+ retry & switch to COD) / Cancelled / Expired states; GST CGST/SGST/UTGST/IGST display once state known; resume payment on Order Detail. |
| **Admin Settings, Payments & Reconciliation UI** | `TaxesPage`, `StoreSettingsPage`, `BrandProfilePage`, `OrdersPage` exist | `needs-table` / `needs-policy` / `needs-ui` | Non-secret `payment_settings` + `email_settings` tables + admin status panels (secret checks & last webhook timestamp); `/admin/payments` (transactions, attempts, refunds, flagged review, webhook log + retry, reconciliation queue); `/admin/invoices` & credit notes view. |
| **Transactional Email Outbox** | No outbox or Edge Function | `needs-table` / `needs-edge-function` | `email_outbox` table + `send-email` Edge Function (adapter for Resend/SMTP + dev mock, exponential retry, non-blocking to payment TX). |
| **Shipping Settings & Pincodes** | `shipping_zones`, `shipping_rules`, `shipments` exist | `needs-table` / `needs-function` / `needs-ui` | `serviceable_pincodes` (+ CSV import UI in `ShippingSettingsPage.jsx`), free-shipping threshold mode (`pre_discount` vs `post_discount`), server PIN check in `calculate_storefront_quote` & PDP/Checkout, tracking links in emails & `AccountOrderDetailPage`/`TrackOrderPage`. |
| **Permissions Catalog** | Phase 1–3 permissions active | `needs-seed` | Add `payments.view/refund/resync`, `webhooks.view`, `invoices.view/issue`, `settings.payments/tax/invoice/business/email/shipping` mapped cleanly (`master_admin` all; `store_manager` `payments.view`, `invoices.view`; other roles none). |

---

## 7. Proposed Database Migration SQL (Sections `53–59` — Owner Review Only)

> **Important:** Nothing below has been executed or appended to `database/database_setup.sql` yet. Per P0 rules, review these proposed schema objects and design choices before P2 implementation.

### 7.1 Mapping to Existing Objects (Zero Destructive Changes)
- **Extends existing `orders`, `order_items`, `order_payments`, `invoices`, `invoice_items`, `invoice_settings`, `store_settings`, `indian_states`, `shipping_rules`, `tax_rates` additively** (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `ALTER TYPE ... ADD VALUE IF NOT EXISTS`).
- Preserves existing `NUMERIC(12,2)` columns (`D-005`/`D-025`) while adding `amount_paise BIGINT` on gateway tables (`D-039`).
- Tightens `invoices`/`invoice_items` client write policies (`DROP POLICY "Master admin manages invoices"`) so issuing happens strictly via `SECURITY DEFINER` RPCs / `service_role` Edge Functions; adds `"Customers view own invoice_items"`.

### 7.2 Candidate SQL Architecture (Sections `53–59`)

```sql
-- ============================================================================
-- SECTION 53 (PROPOSED): PHASE 5 ENUMS, STATE UT FLAGS, SETTINGS & PERMISSIONS
-- ============================================================================
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'pending_payment';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'payment_failed';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'refunded';

ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'refund_pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'disputed';

ALTER TYPE invoice_type_enum ADD VALUE IF NOT EXISTS 'bill_of_supply';

-- Distinguish UTs without legislature (CGST + UTGST) vs legislature UTs (DL, PY, JK = CGST + SGST)
ALTER TABLE public.indian_states
  ADD COLUMN IF NOT EXISTS is_ut_without_legislature BOOLEAN NOT NULL DEFAULT false;

UPDATE public.indian_states
SET is_ut_without_legislature = true
WHERE code IN ('CH', 'DH', 'LD', 'AN', 'LA');

ALTER TABLE public.invoice_settings
  ADD COLUMN IF NOT EXISTS trade_name TEXT,
  ADD COLUMN IF NOT EXISTS pan TEXT,
  ADD COLUMN IF NOT EXISTS gst_registration_mode TEXT NOT NULL DEFAULT 'unregistered'
    CHECK (gst_registration_mode IN ('unregistered', 'regular', 'composition')),
  ADD COLUMN IF NOT EXISTS shipping_tax_mode TEXT NOT NULL DEFAULT 'apportion_goods_rate'
    CHECK (shipping_tax_mode IN ('apportion_goods_rate', 'fixed_rate', 'exempt')),
  ADD COLUMN IF NOT EXISTS shipping_fixed_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS enable_round_off BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invoice_issue_trigger TEXT NOT NULL DEFAULT 'online_paid_cod_shipped'
    CHECK (invoice_issue_trigger IN ('online_paid_cod_shipped', 'all_confirmed', 'manual_only')),
  ADD COLUMN IF NOT EXISTS print_bank_details BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bank_details JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Non-secret payment configuration (NO key_secret, webhook_secret, or SMTP passwords stored here)
CREATE TABLE IF NOT EXISTS public.payment_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_mode TEXT NOT NULL DEFAULT 'test' CHECK (gateway_mode IN ('test', 'live')),
  razorpay_key_id TEXT,
  online_payments_enabled BOOLEAN NOT NULL DEFAULT false,
  enabled_methods JSONB NOT NULL DEFAULT '{"upi": true, "card": true, "netbanking": true, "wallet": true}'::jsonb,
  capture_mode TEXT NOT NULL DEFAULT 'automatic' CHECK (capture_mode IN ('automatic', 'manual')),
  reservation_window_minutes INTEGER NOT NULL DEFAULT 30 CHECK (reservation_window_minutes BETWEEN 5 AND 120),
  late_payment_policy TEXT NOT NULL DEFAULT 'manual_review' CHECK (late_payment_policy IN ('manual_review', 'auto_refund')),
  post_payment_order_status order_status_enum NOT NULL DEFAULT 'confirmed',
  last_webhook_verified_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.email_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'mock' CHECK (provider IN ('mock', 'resend', 'smtp')),
  from_name TEXT NOT NULL DEFAULT 'Vespera',
  from_address TEXT,
  reply_to_address TEXT,
  enabled_events JSONB NOT NULL DEFAULT '{"order_confirmed": true, "payment_failed": true, "shipped": true, "delivered": true, "refunded": true, "invoice_ready": true}'::jsonb,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 54 (PROPOSED): PAYMENTS, ATTEMPTS, RAZORPAY ORDERS, WEBHOOKS & REFUNDS
-- ============================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS needs_payment_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS round_off_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_summary_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS hsn_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS utgst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS utgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS igst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_complimentary BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('razorpay', 'cod', 'manual')),
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'attempted', 'authorized', 'paid', 'failed', 'cancelled', 'pending', 'refund_pending', 'partially_refunded', 'refunded', 'disputed')
  ),
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  razorpay_payment_id TEXT UNIQUE,
  gateway_method_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  failure_code TEXT,
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.razorpay_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  receipt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'attempted', 'paid', 'superseded', 'expired')),
  superseded BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  razorpay_order_id TEXT REFERENCES public.razorpay_orders(razorpay_order_id),
  razorpay_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  method_type TEXT,
  error_code TEXT,
  error_description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (order_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT false,
  raw_payload JSONB NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'received' CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  processing_error TEXT,
  related_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  related_payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  razorpay_refund_id TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  method TEXT NOT NULL DEFAULT 'razorpay' CHECK (method IN ('razorpay', 'cod_manual', 'manual')),
  manual_reference TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  initiated_by UUID REFERENCES public.profiles(id),
  failure_reason TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN ('amount_mismatch', 'currency_mismatch', 'order_mismatch', 'duplicate_capture', 'expired_reservation_capture', 'stale_pending', 'refund_failure')),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  resolution_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 55 (PROPOSED): INVOICE SEQUENCES, CREDIT NOTES & STORAGE
-- ============================================================================
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS series_code TEXT,
  ADD COLUMN IF NOT EXISTS financial_year TEXT,
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS round_off_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pdf_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS amount_in_words TEXT;

ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_shipping_line BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_complimentary BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  series_code TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (series_code, financial_year)
);

CREATE TABLE IF NOT EXISTS public.credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number TEXT NOT NULL UNIQUE,
  series_code TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  original_invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  refund_id UUID REFERENCES public.refunds(id) ON DELETE RESTRICT,
  seller_snapshot JSONB NOT NULL,
  buyer_snapshot JSONB NOT NULL,
  place_of_supply TEXT,
  taxable_value NUMERIC(12,2) NOT NULL CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued')),
  pdf_storage_path TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  issued_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.credit_note_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_id UUID NOT NULL REFERENCES public.credit_notes(id) ON DELETE RESTRICT,
  invoice_item_id UUID REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  description_snapshot TEXT NOT NULL,
  hsn_snapshot TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  taxable_value NUMERIC(12,2) NOT NULL CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0)
);

-- ============================================================================
-- SECTION 56 (PROPOSED): EMAIL OUTBOX & SERVICEABLE PINCODES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  template_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  last_error TEXT,
  provider_message_id TEXT,
  related_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.serviceable_pincodes (
  pincode TEXT PRIMARY KEY CHECK (pincode ~ '^[0-9]{6}$'),
  city TEXT,
  state TEXT,
  is_serviceable BOOLEAN NOT NULL DEFAULT true,
  cod_allowed BOOLEAN NOT NULL DEFAULT true,
  extra_charge NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (extra_charge >= 0),
  estimated_days TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.shipping_rules
  ADD COLUMN IF NOT EXISTS threshold_basis TEXT NOT NULL DEFAULT 'post_discount'
    CHECK (threshold_basis IN ('pre_discount', 'post_discount'));
```

*(Sections `57–59` in P2 will contain: [57] GST + reservation + confirmation + invoice issuing + refund + pincode `SECURITY DEFINER` RPCs; [58] private `invoices` Storage bucket + immutable `credit_notes` triggers + tight zero-client-write RLS + customer `invoice_items` policy; [59] new permissions seed for `payments`, `webhooks`, `invoices`, `settings`.)*

---

## 8. Owner Checklist (`§14`)

Before/during Milestones P1–P9, the owner completes these actions (agent provides SQL & instructions, never handles live secrets):

1. **Production Hosting & Domain (P1):**
   - Confirm launch domain (Vercel `https://vespera-nu-nine.vercel.app` vs custom domain `vesperascent.com`) and paid-plan commercial terms (`D-010`).
   - In Vercel → Project Settings → Environment Variables: ensure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV=production`, and canonical `VITE_APP_URL` are set, and redeploy after any change.
2. **Supabase Auth Dashboard (P1):**
   - Authentication → URL Configuration: set **Site URL** to canonical production URL, add production Redirect URLs (`/auth/callback`, `/sign-in`, `/login`, `/staff/login`), restrict localhost to dev.
   - Authentication → Email Templates: verify confirmation, OTP code, recovery, and invite links point to canonical URLs.
   - Authentication → SMTP Settings: configure Custom SMTP (`D-033` / `R-09`) + domain SPF/DKIM/DMARC DNS records.
3. **Database Execution (P2):**
   - Review P2 SQL (and re-run pending `database_setup.sql` Sections `39–40` if `237639b` hasn't been executed yet), execute in Supabase SQL Editor, and run verification queries.
   - *(Optional for timed reservation expiry)* Enable Supabase `pg_cron` / scheduled invocation if desired; lazy release guarantees correctness even without `pg_cron`.
4. **Accountant & Legal Business Inputs (P3):**
   - Confirm GST registration mode (`unregistered` / `regular` / `composition`), legal name, trade name, GSTIN, registered state, address, bank details (if printed), HSN code + effective GST rate per fragrance/item, inclusive vs exclusive pricing, shipping tax rule (`§9.2` rule 5), invoice number format, and rounding preference (`§9.2` rule 7).
5. **Razorpay Test & Live Setup (P4 & P9):**
   - Activate Razorpay merchant account (UPI/Cards/Netbanking/Wallets), confirm automatic capture vs manual capture.
   - Provide **Test Key ID**, set Supabase Edge Secrets (`APP_URL`, `ALLOWED_ORIGINS`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `EMAIL_PROVIDER_API_KEY`).
   - Create separate Test & Live webhooks at `<VITE_SUPABASE_URL>/functions/v1/razorpay-webhook` subscribed strictly to handled events (`payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed`).
   - Deploy Edge Functions via CLI (keeping `--no-verify-jwt` ONLY on `razorpay-webhook` per `§4.1`, JWT verification ON for all other functions).
   - Enable Live Mode ONLY after completing all P9 test & reconciliation checks.

---

## 9. Decisions Needed From Owner (`§13` + Audit Decisions)

| ID | Topic | Proposed Default | Status |
|---|---|---|---|
| `D-039` | Monetary storage compatibility: keep `NUMERIC(12,2)` on Phases 1–3 tables + `amount_paise BIGINT` on gateway tables (`§0`/`§8`) | Additive `amount_paise BIGINT` alongside `NUMERIC(12,2)` | **Proposed** |
| `D-040` | Canonical Production Domain (`VITE_APP_URL` / `APP_URL`) | Confirm `https://vespera-nu-nine.vercel.app` vs custom domain `vesperascent.com` (fixes `sitemap.xml` `vespera.in`) | **Pending** |
| `D-041` | GST registration status, legal name, GSTIN, state & address (`D-019`) | Keep in `"not configured"` mode (`unregistered`, zero GST billed) until confirmed | **Pending** |
| `D-042` | Per-product HSN code & GST rate slab (`0%`/`5%`/`18%`/`40%`; `12%` & `28%` inactive per Sep 2025 council revision) | Unassigned by default; block Tax Invoice issue until assigned | **Pending** |
| `D-043` | Shipping & COD fee GST treatment (`§9.2` rule 5) | Option (a): apportion at goods' rates | **Pending (accountant)** |
| `D-044` | Invoice issue trigger & numbering series (`§9.6`) | Online: when `paid`; COD: when `shipped`; FY prefix configurable (`VSP/25-26/00001`) | **Pending (accountant)** |
| `D-045` | Grand-total rupee round-off & complimentary ₹0 samples (`§9.2` rules 6–7) | Per-line half-up rounding, grand-total round-off OFF; ₹0 lines retained cleanly | **Pending (accountant)** |
| `D-046` | Guest online Razorpay payments (`§4.6`) | Allowed for guests holding valid hashed `guest_access_token` (or require sign-in) | **Proposed** |
| `D-047` | Stock reservation window & late-payment-after-expiry policy (`§4.4`) | `30` minutes window; `manual_review` (admin alerts & manual refund decision) | **Proposed** |
| `D-048` | Razorpay capture mode (`§4.2`) | `automatic` capture | **Pending** |
| `D-049` | Transactional email provider, sender address & sending domain (`§11`) | Provider adapter (`mock` in dev, `resend` or custom SMTP in prod) | **Pending** |
| `D-050` | Refund approval authority (`§9.7`) | Master Admin only (`payments:refund`) | **Proposed** |
| `D-051` | Pincode serviceability table vs Pan-India zones + courier integration (`§12`) | Pincode table optional (off until CSV loaded); manual tracking only unless courier chosen | **Pending** |
| `D-052` | Sales register CSV export for accountant (`§9.6`) | Excluded unless approved in P0 | **Pending** |
| `D-053` | Server-side PDF engine for ₹ glyph (`§9.6`) | Pure Deno `pdf-lib` + embedded TTF/OTF font containing `₹` + HTML print fallback | **Proposed** |
| `D-054` | Commercial hosting plan confirmation (`§13` #14 / `D-010`) | Owner confirms production runs on Vercel Pro / Supabase Pro before Live launch | **Pending** |

---

## 10. Milestone Task Breakdown (`P0–P9`)

- **P0 (Current — Done pending approval):** Repo/DB/security/URL audit, `docs/PHASE5_AUDIT.md`, `.ai/` sync. **STOP here for approval.**
- **P1:** URL helper (`src/lib/appUrl.js`), `/auth/callback`, `AuthContext`/`RouteMeta`/`commerceService`/`sitemap.xml`/`robots.txt` cleanup, `vercel.json` CSP + security headers, `.env.example` & `DEPLOYMENT.md` updates, owner dashboard URL/SMTP config + live deployed auth verification.
- **P2:** Consolidated SQL Sections `53–59` added to `database/database_setup.sql`, `docs/PHASE5_SETUP_GUIDE.md` + verification queries, owner SQL execution & verification run.
- **P3:** Admin Business/Tax/GST UI extensions (`TaxesPage`, `ProductsPage` tax category mapping, `StoreSettingsPage`), rewritten server GST engine in `calculate_storefront_quote`, Checkout CGST/SGST/UTGST/IGST breakdown + accountant worked-example unit tests.
- **P4:** Deno Edge Functions (`create-payment`, `verify-payment`, `razorpay-webhook` with `--no-verify-jwt`, `reconcile-payments`, `refund-payment`), `confirm_online_payment()` atomic SQL routine, `place_online_order()` timed reservation, owner CLI deploy & test secrets.
- **P5:** `CheckoutPage.jsx` Razorpay modal + `callback_url` + status polling, Result screens (Success/Pending/Failed+Retry+Switch COD/Cancelled/Expired), Order Detail resume payment, end-to-end test-mode checks.
- **P6:** Admin `/admin/payments` (payments list/detail, refunds, re-sync, webhook log + retry, flagged reconciliation cases, Master-Admin financial summaries) + customer payment/refund status UI + tighten direct `OrdersPage` status mutation through `staff_update_order_status`.
- **P7:** Gap-free `issue_invoice_for_order` & `issue_credit_note_for_refund` SQL, `issue-invoice` Deno PDF generator (`₹` glyph font + private bucket signed URLs), `email_outbox` + `send-email` Edge worker + Admin Email/Invoice settings & retry queue.
- **P8:** `serviceable_pincodes` table + Admin CSV importer/manager, server PIN check at PDP/Cart/Checkout, shipping discount basis toggle, tracking URLs across emails & tracking views.
- **P9:** Security audit, automated concurrency/GST/payment/webhook regression tests, zero-leak bundle/git scan, full live deployed domain test-mode checklist, and owner-controlled **Go-Live Checklist** (live mode never enabled by agent).
