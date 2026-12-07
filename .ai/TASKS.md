# TASKS.md

## Phase 1 (Admin Panel & Consolidated Database)
| ID | Module / Task | Status | Files | Acceptance Check |
|---|---|---|---|---|
| `P1-01`–`P1-08` | Phase 1 Admin Panel, DB setup, Master Admin & live catalogue populated | `done` | `src/`, `database/database_setup.sql`, Live Supabase | Lint/tests/build & live browser verification passed |
| `P1-09` | Re-run `adjust_inventory_stock` SQL patch (`ISSUE-03`) on live Supabase | `blocked: awaiting owner SQL execution` | `database/database_setup.sql` Section 31 | Bundled into Phase 2 SQL setup run |

## Phase 2 (Customer Storefront — Milestones M0–M7)
| ID | Milestone / Task | Status | Files | Acceptance Check |
|---|---|---|---|---|
| `M0-01` | Audit Phase 1 codebase, `ref/`, `.ai/`, & schema; write `docs/PHASE2_AUDIT.md` | `done` | `docs/PHASE2_AUDIT.md`, `.ai/*` | Approved by owner (`2026-12-04`) |
| `M1-01` | Append additive SQL Sections 31–41 & author `docs/PHASE2_SETUP_GUIDE.md` | `done` | `database/database_setup.sql`, `docs/PHASE2_SETUP_GUIDE.md` | `tests/database_sql.test.js` (`5/5`) passes |
| `M1-02` | Owner executes SQL Sections 31–41 & Email OTP template setup in Supabase | `done (initial run); Sections 39–40 sha256 re-run pending` | Owner Supabase Dashboard | `get_public_store_config`/`get_public_catalogue` live HTTP 200; Section 39–40 patch pending re-run |
| `M1-03` | Foundation: `DESIGN.md` tokens, primitives, `StoreLayout`, lazy `/admin/*`, data layer, Email OTP auth, `CartContext`/`WishlistContext` | `done` | `src/` | `npm run lint` (`0`), `npm test`, `npm run build` pass |
| `M2-01` | Homepage, Mega-menu, Live Search, Collection/Filter/Sort/Load-More, PDP | `done` | `src/components/storefront/`, `src/pages/storefront/`, `src/utils/search.js` | Live browser verified (`11` products, variant switch, Note Pyramid) |
| `M3-01` | Cart (`localStorage` + server quote), MiniCartDrawer, Offers/Coupons, Wishlist + Merge | `done` | `MiniCartDrawer.jsx`, `CartPage.jsx`, `WishlistPage.jsx` | `tests/storefront_cart_wishlist.test.jsx` & production preview verified |
| `M4-01` | Customer Account (Profile, Indian Address Book + soft archive, Orders, Reviews) | `done` | `AccountAddressesPage.jsx`, `AccountOrdersPage.jsx`, `AccountOrderDetailPage.jsx`, `AccountReviewsPage.jsx` | `tests/storefront_account.test.jsx` (`3/3`) passes |
| `M5-01` | Guest/Auth COD Checkout, Atomic `place_cod_order`, Order Tracking, Cancel/Return, Payment Adapter, Admin fields | `done` | `paymentAdapter.js`, `CheckoutPage.jsx`, `OrderConfirmationPage.jsx`, `TrackOrderPage.jsx`, Admin pages | `tests/storefront_checkout_tracking.test.jsx` (`3/3`) passes; live quote/order awaits Section 39–40 SQL re-run |
| `M6-01` | Product Reviews + `/admin/reviews` Moderation, Newsletter, Legal/Static Pages | `done` | `ProductDetailPage.jsx`, `ReviewsPage.jsx`, `AdminRoutes.jsx`, `AdminLayout.jsx` | `tests/storefront_reviews_content.test.jsx` (`2/2`) passes |
| `M7-01` | Security scan, WCAG/mobile QA, lazy chunk optimization, SEO files, DB verification docs | `done` | `dist/`, `public/`, `docs/PHASE2_DB_VERIFICATION.md`, `tests/` | `npm run lint` (`0`), `npm test` (`10` files, `37` tests), `npm run build`, preview QA passed |

## Phase 3 (Staff Panel & Management System — Milestones M0–M8)
| ID | Milestone / Task | Status | Files | Acceptance Check |
|---|---|---|---|---|
| `P3-M0` | Inspect codebase, `.ai/`, & Supabase RLS/functions; author `docs/PHASE3_AUDIT.md` | `done` | `docs/PHASE3_AUDIT.md`, `.ai/*` | Approved by owner (`go`) |
| `P3-M1` | Permission engine, `profiles`/`orders`/`notifications` extensions, `shipments`, `staff_tasks`, `support_tickets`, RLS hardening SQL (`Sections 42–50`) & `PHASE3_SETUP_GUIDE.md` | `done` | `database/database_setup.sql`, `docs/PHASE3_SETUP_GUIDE.md` | Owner confirmed SQL Sections `1–52` executed; `tests/database_sql.test.js` (`5/5`) passes |
| `P3-M2` | `manage-staff` Edge Function & Admin Staff/Role/Override/Activity UI (`StaffPage.jsx`) | `done (awaiting CLI deploy)` | `supabase/functions/manage-staff/index.ts`, `src/pages/admin/StaffPage.jsx`, `src/components/admin/StaffLifecycleModals.jsx` | Master Admin creates (Paths A/B/C), edits, deactivates, overrides & revokes sessions |
| `P3-M3` | Staff Shell: `/staff/login`, forced password change, `StaffLayout`, `StaffDashboard`, `StaffProfile`, targeted `StaffNotifications` | `done` | `src/components/layout/StaffLayout.jsx`, `src/pages/staff/StaffPortalPages.jsx`, `StaffDashboardPage.jsx`, `StaffProfilePage.jsx`, `StaffNotificationsPage.jsx` | Role-filtered UI + server-enforced dashboard & read tracking (`staff_creation_s3.test.jsx`) |
| `P3-M4` | Order Queue/Detail, validated `staff_update_order_status()`, Shipments, Packing Slip, COD collection, Cancel/Return review | `done` | `src/pages/staff/StaffOrdersPage.jsx`, `src/services/staffService.js` | Illegal transitions & financial tampering blocked (`staff_panel_phase3.test.jsx`) |
| `P3-M5` | Staff Inventory, atomic `process_stock_receipt()`, threshold alerts, column-guarded Product edits | `done` | `src/pages/staff/StaffInventoryPage.jsx`, `src/pages/staff/StaffProductsPage.jsx`, `src/services/staffService.js` | Costs/prices/publish blocked without specific permission (`staff_panel_phase3.test.jsx`) |
| `P3-M6` | Tiered Customer Directory (logged PII reveal + internal notes) & Support Tickets (shared Admin/Staff) | `done` | `src/pages/staff/StaffCustomersPage.jsx`, `StaffSupportTicketsPage.jsx`, `AdminRoutes.jsx`, `AdminLayout.jsx` | Data minimization & reveal audit verified (`staff_panel_phase3.test.jsx`) |
| `P3-M7` | Shared Tasks & Assignments, Staff Activity History (`/staff/activity`), Operational Reports (`/staff/reports`) | `done` | `src/pages/staff/StaffTasksPage.jsx`, `StaffActivityPage.jsx`, `StaffReportsPage.jsx`, `AdminRoutes.jsx` | Reports CSV export & scoped activity timeline (`staff_panel_phase3.test.jsx`) |
| `P3-M8` | `docs/PHASE3_PERMISSION_TESTS.md`, RBAC/UI/Security tests, mobile/a11y/bundle audit, `.ai/` finalization | `done` | `docs/PHASE3_PERMISSION_TESTS.md`, `tests/staff_panel_phase3.test.jsx`, `.ai/*` | `14/14` test files (`56/56` tests), `eslint`, `vite build` & secret scan pass |

## Staff Creation Repair Track (Sub-phase Milestones D0, S1–S3)
| ID | Milestone / Task | Status | Files | Acceptance Check |
|---|---|---|---|---|
| `SC-D0` | Diagnose staff creation & forced password reset causes; author `docs/STAFF_CREATION_DIAGNOSIS.md` | `done` | `docs/STAFF_CREATION_DIAGNOSIS.md`, `.ai/*` | Owner approved proceeding to S1 |
| `SC-S1` | SQL Section 51 (`credential_marker`, `get_my_permissions` fix, Path C link & lifecycle RPCs) + Path C UI + `/staff` first-login reset | `done` | `database/database_setup.sql`, `src/pages/admin/StaffPage.jsx`, `src/components/admin/StaffLifecycleModals.jsx`, `src/pages/staff/StaffPortalPages.jsx` | Owner cleared S1 gate |
| `SC-S2` | Edge Function `manage-staff` (Paths A & B, resend invite, temp password reset, global session revoke, `delete_unused`) + SQL Section 52 + setup guide | `done (SQL run; awaiting CLI deploy)` | `supabase/functions/manage-staff/index.ts`, `database/database_setup.sql`, `docs/STAFF_CREATION_SETUP_GUIDE.md`, `tests/staff_creation_s2.test.jsx` | Owner deploys `manage-staff` & confirms Path A/B/revoke |
| `SC-S3` | Verification, security scenario tests (§9.2), race-safe `AuthContext` & `.ai/` finalization | `done (awaiting owner sign-off)` | `src/context/AuthContext.jsx`, `tests/staff_creation_s3.test.jsx`, `.ai/*`, `docs/STAFF_CREATION_SETUP_GUIDE.md` | `52/52` automated tests pass; owner live checklist |

## Phase 5 (Razorpay, GST, Invoices, Shipping & Production Config — `P0–P9`)
| ID | Milestone / Task | Status | Files | Acceptance Check |
|---|---|---|---|---|
| `P5-P0` | Complete repo, DB, security & production URL audit; author `docs/PHASE5_AUDIT.md` | `done (owner approved 2026-12-07)` | `docs/PHASE5_AUDIT.md`, `.ai/*` | Approved by owner (`approve`) |
| `P5-P1` | Canonical URL helper (`VITE_APP_URL` / `APP_URL`), `/auth/callback`, auth `emailRedirectTo`, `vercel.json` CSP/headers, `sitemap.xml`/`robots.txt` | `done (code & tests verified; awaiting owner dashboard config & live-domain check)` | `src/lib/appUrl.js`, `src/pages/AuthCallbackPage.jsx`, `vercel.json`, `manage-staff`, `docs/PHASE5_SETUP_GUIDE.md` | `18` test files / `81` tests + build/CSP pass; owner executes [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md) |
| `P5-P2` | Consolidated SQL Sections `53–59` (`payments`, `razorpay_orders`, `webhook_events`, `refunds`, `invoice_sequences`, `credit_notes`, `email_outbox`, `serviceable_pincodes`, tight RLS) + `PHASE5_SETUP_GUIDE.md` | `done (SQL authored; blocked: awaiting owner SQL execution & verification)` | `database/database_setup.sql`, `docs/PHASE5_SETUP_GUIDE.md`, `tests/database_sql.test.js` | `database_sql.test.js` (`6/6`) passes; owner executes Sections `53–59` & queries in [PHASE5_SETUP_GUIDE.md](file:///c:/Vespera/docs/PHASE5_SETUP_GUIDE.md) |
| `P5-P3` | Admin Business/GST/Tax settings, product HSN assignment UI, rewritten server GST quote engine (`Section 60`), Checkout CGST/SGST/UTGST/IGST breakdown | `done (code & tests verified; live GST activation awaits owner SQL Sections 53–60 & accountant inputs)` | `TaxesPage.jsx`, `ProductsPage.jsx`, `StoreSettingsPage.jsx`, `CheckoutPage.jsx`, `src/utils/gst.js`, `database/database_setup.sql` | Worked-example GST tests (`13/13`) + SQL/UI checks pass (`19` files / `95` tests) |
| `P5-P4` | Razorpay Edge Functions (`create-payment`, `verify-payment`, `razorpay-webhook`, `reconcile-payments`, `refund-payment`) & atomic `confirm_online_payment()` + stock reservations | `ready (next milestone)` | `supabase/functions/*`, `database_setup.sql` | Owner deploys functions + test secrets; test-mode webhook & confirmation verified |
| `P5-P5` | Customer Razorpay Checkout modal/redirect + polling + Failed/Pending/Cancelled/Expired UX + Order resume | `pending` | `CheckoutPage.jsx`, `OrderConfirmationPage.jsx`, `AccountOrderDetailPage.jsx`, `paymentAdapter.js` | E2E Razorpay test-mode scenarios pass |
| `P5-P6` | Admin Payments, Refunds, Webhook Log & Reconciliation Dashboard + `OrdersPage` RPC hardening | `pending` | `src/pages/admin/*`, `AdminRoutes.jsx`, `AdminLayout.jsx` | Permissioned admin payment inspection, retry, refund & reconciliation pass |
| `P5-P7` | Immutable PDF Invoices (`₹` font, private bucket, signed links), Credit Notes, `email_outbox` + `send-email` worker | `pending` | `supabase/functions/issue-invoice/`, `supabase/functions/send-email/`, UI | Concurrent gap-free invoice & email retry tests pass |
| `P5-P8` | Shipping rules threshold mode, `serviceable_pincodes` CSV & server validation, tracking links | `pending` | `ShippingSettingsPage.jsx`, `CheckoutPage.jsx`, `TrackOrderPage.jsx` | PIN serviceability, COD rules & tracking links pass |
| `P5-P9` | Security & concurrency tests, live-domain QA, zero-secret verification & Go-Live Checklist | `pending` | `tests/*`, `.ai/TESTING.md`, `.ai/DEPLOYMENT.md` | Full test suite + owner live-switch checklist ready |
