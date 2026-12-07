# PROGRESS.md

## Overall Status
- **Active Phase:** Phase 5 — Razorpay, GST, Invoices, Shipping & Production Config (**`P2` SQL Foundation Authored & Verified — Awaiting Owner SQL Execution**)
- **Phases 1–3 + Hotfixes Status:** Verified `18` test files / `82` tests, `eslint`, and `vite build` cleanly (`2026-12-07`); P0 approved (`approve`), P1 code complete (`c81acbc`), P2 SQL Sections `53–59` + verification queries authored cleanly. Pending owner execution of P1 dashboard setup + P2 SQL Sections `53–59` (and live Sections 39–40 re-run).
- **Phase 5 Milestone Progress (`P0–P9`):**
  - [x] **P0:** Full codebase, `.ai/`, `ref/`, database, security & production URL audit ([PHASE5_AUDIT.md](file:///c:/Vespera/docs/PHASE5_AUDIT.md)) — **Approved (`2026-12-07`)**
  - [x] **P1 (Code/Build):** `src/lib/appUrl.js`, `/auth/callback` (`AuthCallbackPage.jsx`), explicit `emailRedirectTo` redirects across `AuthContext.jsx`/`commerceService.js`/`StaffLifecycleModals.jsx`, `vercel.json` CSP/headers, `sitemap.xml`/`robots.txt`, `manage-staff` `APP_URL` + production origin gating, `.env.example`, [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md), & `phase5_p1_urls_auth.test.jsx` (`11/11`) — **Awaiting owner dashboard config & live-domain check**
  - [x] **P2 (SQL Authored):** Consolidated SQL Sections `53–59` (`payment_settings`, `email_settings`, `payments`, `razorpay_orders`, `payment_attempts`, `webhook_events`, `refunds`, `payment_reconciliation_cases`, `invoice_sequences`, `credit_notes`, `credit_note_items`, `email_outbox`, `serviceable_pincodes`, atomic payment/refund/sequence/pincode RPCs, private `invoices` bucket, immutable invoice/credit-note triggers, zero client write RLS, `D-055` permissions) + verification queries in [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md) — **Awaiting owner SQL execution**
  - [ ] **P3–P9:** Ready to begin P3 (Admin GST/Business/Tax UI & GST quote engine) once owner confirms P2 SQL or gives go-ahead
- **Phase 3 Milestone Progress (`M0–M8`):**
  - [x] **M0:** Phase 3 security/architecture audit ([PHASE3_AUDIT.md](file:///c:/Vespera/docs/PHASE3_AUDIT.md))
  - [x] **M1:** Sections `42–50` hardened RBAC/operational schema & RPCs executed in live Supabase
  - [x] **M2 & Staff Creation (`SC-D0`, `SC-S1`, `SC-S2`, `SC-S3`):** Sections `51–52` SQL executed, `manage-staff` Edge Function, `StaffLifecycleModals`, `StaffPage` lifecycle/overrides, `/staff` forced password reset (`AuthContext` race guard + 13 security scenario checks) — pending CLI deploy (`npx supabase functions deploy manage-staff`)
  - [x] **M3:** `ProtectedRoute`/`LoginPage` `D-031` boundary (`/admin/*` Master Admin/panel_admin only), `StaffLayout`, `StaffDashboardPage`, `StaffProfilePage`, `StaffNotificationsPage`
  - [x] **M4:** `StaffOrdersPage` queue, legal transitions, staff assignment, manual shipments, COD collection, cancel/return triage, packing slip
  - [x] **M5:** `StaffInventoryPage` (cost gating, atomic receipts, adjustments, thresholds) & `StaffProductsPage` (column-guarded copy & media)
  - [x] **M6:** `StaffCustomersPage` (masked contacts, audited reveal, internal notes) & `StaffSupportTicketsPage` (shared Staff + `/admin/support`)
  - [x] **M7:** `StaffTasksPage` (shared Staff + `/admin/tasks`), `StaffActivityPage`, `StaffReportsPage` (CSV export & operational metrics)
  - [x] **M8:** [PHASE3_PERMISSION_TESTS.md](file:///c:/Vespera/docs/PHASE3_PERMISSION_TESTS.md), [staff_panel_phase3.test.jsx](file:///c:/Vespera/tests/staff_panel_phase3.test.jsx), `14/14` test files (`56/56` tests), lint & lazy chunk build pass (`0` secrets in `dist/`)
- **Phase 2 Milestone Progress:**
  - [x] **M0:** Codebase/Schema Audit (`docs/PHASE2_AUDIT.md`) & Owner Approval
  - [x] **M1:** Sections 31–41 in `database_setup.sql`, `docs/PHASE2_SETUP_GUIDE.md`, `DESIGN.md` tokens (with `--sf-*-rgb` opacity channels), primitives, `StoreLayout`, lazy `/admin/*`, `storefrontService.js`, Zod schemas, `CartContext`, `WishlistContext`, Email OTP `CustomerSignInPage`, live DB config/catalogue checks
  - [x] **M2:** Homepage live Signature Collection carousel & 5 scent arches, Mega-menu, Search overlay (`src/utils/search.js`), Collection/Filter/Sort/Load-More, PDP with variant gallery switch, Note Pyramid, conditional GST, & verified live in browser
  - [x] **M3:** `MiniCartDrawer`, `CartPage`, `get_public_offers()`, promo code validation UI, free-shipping progress bar, `WishlistPage` & Move to Bag, verified in `tests/storefront_cart_wishlist.test.jsx` & production preview
  - [x] **M4:** `AccountAddressesPage` (Indian CRUD + archive RPC), `AccountOrdersPage` (+ Reorder), `AccountOrderDetailPage` (+ timeline), `AccountReviewsPage`, verified in `tests/storefront_account.test.jsx`
  - [x] **M5:** `paymentAdapter.js`, single-page India COD `CheckoutPage`, `OrderConfirmationPage` (one-time token), `TrackOrderPage`, Cancel/Return request flows, Admin tracking/coupon/settings fields, verified in `tests/storefront_checkout_tracking.test.jsx`
  - [x] **M6:** Verified-buyer review submission on PDP, `ReviewsPage` moderation (`/admin/reviews`), legal/editorial pages with `[OWNER TO PROVIDE]` alerts, verified in `tests/storefront_reviews_content.test.jsx`
  - [x] **M7 (Code/Build/UI Audit):** Route code-splitting (`index-*.js` 421.87 kB, separate `AdminRoutes`), secret scan (`0` leaks), `robots.txt` & `sitemap.xml`, `docs/PHASE2_DB_VERIFICATION.md`, `10` test files (`37` tests), & live production preview browser check
  - [ ] **Owner Gate:** Re-run Sections 39–40 (`sha256` fix) in Supabase SQL Editor & toggle `cod_available = true` in `/admin/shipping` for live DB quote + COD E2E order placement
