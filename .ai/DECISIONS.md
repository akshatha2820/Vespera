# DECISIONS.md

> Statuses: **Confirmed** | **Proposed** | **Pending** | **Superseded**

## Confirmed Decisions (Updated for Phase 1 Master Development Prompt — 2026-12-03)

### D-001 — JavaScript (Not TypeScript) for Phase 1 Admin Application
- **Status:** Confirmed (2026-12-03) — supersedes earlier v2 TS baseline
- **Decision:** React + Vite + JavaScript (`.js`/`.jsx`) + Tailwind CSS consistently throughout the codebase, with `tsconfig.*` and TypeScript code removed.

### D-002 — Admin Panel Visual Identity (Warm Ivory, Espresso & Muted Gold)
- **Status:** Confirmed (2026-12-03) — owner-approved for Phase 1 Admin Panel
- **Decision:** Admin UI uses Warm Ivory (`#FBF7F1`), Secondary Ivory (`#F4EADF`), Champagne (`#E8D6C1`), Sand (`#D8BEA2`), Taupe (`#A58B73`), Muted Gold (`#B58A4A`), Espresso (`#493326`), Deep Espresso (`#241710`), and Ink (`#211812`) with **Cormorant Garamond** headings and **Manrope** UI text.

### D-003 — Phase 1 Scope: Complete Admin Panel + Consolidated Database Only
- **Status:** Confirmed (2026-12-03)
- **Decision:** Phase 1 builds the complete Admin Panel and consolidated database foundation. Customer-facing storefront, separate Staff Panel, Razorpay webhooks, and courier API integrations are explicitly excluded from Phase 1.

### D-004 — Consolidated Single SQL Setup Script (`database/database_setup.sql`)
- **Status:** Confirmed (2026-12-03)
- **Decision:** All initial PostgreSQL schema, functions, triggers, indexes, RLS policies, Storage buckets/policies, and system-only seeds live in one 30-section file (`database/database_setup.sql`), manually executed by the owner in Supabase SQL Editor. Previous split files in `supabase/migrations/` were removed.

### D-005 — Decimal Monetary Precision (`NUMERIC(12,2)` INR)
- **Status:** Confirmed (2026-12-03) — supersedes earlier paise integer assumption
- **Decision:** Monetary columns use `NUMERIC(12,2)` with `>= 0` constraints and INR formatting (`en-IN`). Historical order items, addresses, tax breakdowns, stock receipts, and issued invoices store immutable snapshots.

### D-006 — System-Only Seed Data (Zero Fake Business Records)
- **Status:** Confirmed (2026-12-03)
- **Decision:** `database_setup.sql` seeds only roles, permissions, role-permission mappings, currency `INR`, and brand name `Vespera`. No fake fragrances, prices, suppliers, customers, orders, or GST rates are seeded.

### D-007 — Security & RBAC Enforcement
- **Status:** Confirmed (2026-12-03)
- **Decision:** Public admin registration is disabled. First Master Admin is onboarded via Supabase Auth + `bootstrap_first_master_admin(email)`. Sensitive financial margins, supplier unit costs, tax settings, staff management, and activity logs are restricted to Master Admin and enforced in PostgreSQL RLS + `SECURITY DEFINER` RPCs (`SET search_path = public`).

---

## Pending Owner Decisions / Business Inputs

| ID | Topic | What is needed from Owner | Current Safeguard |
|---|---|---|---|
| `D-018` | **Six Signature Scents** | Names, notes, sizes, SKUs, MRPs, selling prices, stock quantities | **Populated (2026-12-04)** — 6 signature scents + travel/discovery/duo/gift items live in Supabase |
| `D-019` | **GST & Legal Tax Config** | Legal business name, GSTIN, registered address, state code, HSN codes, CGST/SGST/IGST rates | `invoice_settings` & `tax_rates` inactive with `is_gst_confirmed = false` |
| `D-020` | **Shipping & COD Rules** | Flat rates, free-shipping threshold, zones, COD fee & availability | Configurable `shipping_zones` & `shipping_rules` (COD disabled by default) |
| `D-021` | **Discovery Set Credit Rules** | Eligibility, expiry, stacking, refund effects | `discovery_credits` table kept separate from `coupons`; rules left unimplemented |
| `D-022` | **Live Supabase Execution & Env** | Execute `database_setup.sql`, create Auth admin user, run `bootstrap_first_master_admin`, set `.env` | **Completed (2026-12-04)** — live DB active; `ISSUE-03` SQL patch pending |

---

## Phase 2 Decisions (Reconciled in Milestone M0 — 2026-12-04)

| ID | Topic | Status | Decision / Recommendation |
|---|---|---|---|
| `D-023` | **Single-Brand & Generic Variants** | Confirmed | No brand filter/listing on storefront. Variant selector driven by `variant_name` / `volume_ml` / `concentration` (no colour UI); variant-specific images via `product_images.variant_id`. |
| `D-024` | **Scent Finder, Discovery Credit, Points, Tickets, Blog** | Confirmed (Deferred) | Excluded from Phase 2 per Prompt §3 & §13. |
| `D-025` | **`NUMERIC(12,2)` INR vs Integer Paise** | Confirmed (2026-12-04) | Keep Phase 1 `NUMERIC(12,2)` INR (`D-005`) in PostgreSQL tables/quotes/orders (additive-only rule §4.2). Convert to paise only at Razorpay adapter boundary in Phase 5. |
| `D-026` | **Scoped Storefront vs Admin Design Tokens** | Confirmed (2026-12-04) | Keep Admin on Espresso/Warm Ivory (`D-002`); scope `DESIGN.md` Forest Green + Cream + Champagne Gold + Pinyon Script tokens to storefront routes (`--sf-*`). |
| `D-027` | **Device-Local Cart + Server Quote** | Confirmed (2026-12-04) | Store cart in `localStorage` and validate every view/step against `calculate_storefront_quote` RPC (no unrequested `carts` table in Phase 2). |
| `D-028` | **COD OTP & Cancel/Return/Review Windows** | Confirmed (2026-12-04) | Default `cod_otp_required = false` (configurable); cancellation allowed while `'pending'`/`'confirmed'`; return requests within `7` days of `delivered_at`; reviews editable while `'pending'`. |
| `D-029` | **Trusted Server Logic via PostgreSQL RPCs** | Confirmed (2026-12-04) | Implement quote, atomic COD placement, wishlist merge, newsletter, and review eligibility as `SECURITY DEFINER` RPCs in `database/database_setup.sql` (manual SQL Editor workflow). |

---

## Phase 3 Decisions (Confirmed upon Owner M0 Approval — 2026-12-04)

| ID | Topic | Status | Decision / Policy |
|---|---|---|---|
| `D-030` | **Dual Route Architecture (`/staff/*` vs `/admin/*`)** | Confirmed | Separate lazy-loaded `/staff/*` route tree inside same Vite app; shoppers never load staff/admin chunks; staff routes exclude admin-only settings. |
| `D-031` | **`/admin/*` Access Restriction (`panel_admin`)** | Confirmed | Restrict `/admin/*` to **Master Admin** (`panel_admin:view`), moving Store Manager, Fulfilment Staff & Inventory Staff into `/staff/*`. |
| `D-032` | **Delivery & Shipments Model** | Confirmed | Manual shipment tracking (`shipments` + `shipment_status_history` synced to `orders`) supporting courier or in-house dispatch with no third-party courier APIs. |
| `D-033` | **Staff Account Creation (`manage-staff` Edge Function)** | Confirmed | Supabase Edge Function (`SERVICE_ROLE_KEY` server-side) supporting temporary password (`requires_password_reset = true`) immediately + email invite when Custom SMTP is configured. |
| `D-034` | **Role Catalog & Monetary Precision** | Confirmed | Preserve `master_admin`, `store_manager`, `fulfilment_staff`, `inventory_staff`; support Master Admin creating custom roles; include `support_agent` role. Keep `NUMERIC(12,2)` INR (`D-005`/`D-025`). |
| `D-035` | **Tightening Broad Phase 1 Policies & Column Guards** | Confirmed | Enforce `orders` financial column locks, `products`/`variants` price/publish column guards, `inventory` RPC-only stock writes, and hardened Section 22/49 function grants. |
| `D-036` | **MFA, Customer Ticket Form & Stock Threshold** | Confirmed | Support optional TOTP MFA for Master Admin & Store Manager when plan allows; keep customer-facing support ticket form off until Phase 5; `large_stock_adjustment_threshold` configurable (`NULL` default). |
| `D-037` | **Activity Log Retention & Monitoring Notice** | Confirmed | Retain immutable `activity_logs` indefinitely until formal retention policy; surface explicit notice at staff sign-in/profile that only work actions are logged. |
| `D-038` | **Staff First-Login Reset Verification (`credential_marker`)** | Confirmed (S1 — 2026-12-05) | Store SHA-256 of `auth.users.encrypted_password` in `profiles.credential_marker` (zero raw passwords stored). `get_my_permissions()` exposes only `staff_self_reset:edit` while `requires_password_reset = true`, and `clear_requires_password_reset()` rejects until `auth.users` credential digest changes. |

---

## Phase 5 Decisions (Reconciled in P0 Audit — 2026-12-07)

| ID | Topic | Status | Decision / Default |
|---|---|---|---|
| `D-039` | **Monetary Compatibility (`NUMERIC(12,2)` + Gateway `amount_paise`)** | Proposed | Preserve existing `NUMERIC(12,2)` INR (`D-005`/`D-025`) on Phases 1–3 tables for zero breaking schema changes; store explicit `amount_paise BIGINT` + `currency = 'INR'` on all new Phase 5 payment/attempt/razorpay_order/refund tables. |
| `D-040` | **Canonical Production Domain (`VITE_APP_URL` / `APP_URL`)** | Pending | Currently configured in `.env` as `https://vespera-nu-nine.vercel.app/`; owner to confirm Vercel domain vs custom domain (`vesperascent.com`) so `sitemap.xml`, auth links, Edge CORS & emails align without trailing slash mismatch. |
| `D-041` | **GST Registration, Legal Name, GSTIN & Address (`D-019`)** | Pending | Keep `"not configured"` (`gst_registration_mode = 'unregistered'`) with zero GST charged until accountant/owner supplies legal registration details. |
| `D-042` | **Effective-Dated GST Slabs & Product HSNs (§0.2)** | Pending | Store effective-dated slabs (`0%`, `5%`, `18%` active; `12%` & `28%` inactive/historical per 22 Sep 2025 GST Council revision; `40%` selectable). Never hard-code rates; require accountant confirmation per product/HSN before enabling Tax Invoices. |
| `D-043` | **Shipping & COD Fee Tax Treatment (§9.2 #5)** | Pending | Default option `(a)` apportion shipping/COD tax at goods rates; support fixed rate and exempt as settings pending accountant confirmation. |
| `D-044` | **Invoice Issue Trigger & Numbering Format (§9.6)** | Pending | Default online on `paid`, COD on `shipped`; gap-free per-FY sequence (`invoice_sequences`) with configurable prefix. |
| `D-045` | **Invoice Rounding & Complimentary ₹0 Items (§9.2 #6–7)** | Pending | Per-line half-up rounding to paise; grand-total rupee round-off OFF by default; retain ₹0 lines visibly. |
| `D-046` | **Guest Online Payment Ownership (`§4.6`)** | Proposed | Signed-in customer (owns customer ID) OR guest holding valid hashed `guest_access_token`. |
| `D-047` | **Online Stock Reservation Window & Late-Payment Policy (`§4.4`)** | Proposed | `30` minutes hold in `reserved_stock`; expired-reservation capture defaults to `manual_review` with admin alert (no auto-refund unless enabled). |
| `D-048` | **Razorpay Capture Mode (`§4.2`)** | Pending | Default `automatic` capture; webhook URL `<SUPABASE_URL>/functions/v1/razorpay-webhook` (`--no-verify-jwt` strictly for signature-verified webhook). |
| `D-049` | **Transactional Email Outbox & Provider (`§0.2` / `§11`)** | Pending | Durable `email_outbox` + retry worker decoupled from payment verification; provider adapter (`mock` in dev, `resend` or custom SMTP in prod via Edge secrets). |
| `D-050` | **Refund Approval Authority (`§9.7`)** | Proposed | Master Admin only (`payments:refund`). |
| `D-051` | **Pincode Serviceability & Courier Adapter (`§12`)** | Pending | Optional `serviceable_pincodes` table + CSV import; manual shipment tracking remains active unless a courier API is chosen. |
| `D-052` | **Sales Register CSV Export (`§9.6`)** | Pending | Excluded unless requested by owner/accountant in P0 review. |
| `D-053` | **Server PDF Generator & ₹ Glyph Font (`§9.6`)** | Proposed | Deno `pdf-lib` + embedded font with `₹` glyph stored in private `invoices` bucket + printable HTML fallback. |
| `D-054` | **Production Commercial Hosting Plan (`§13` #14)** | Pending | Owner confirms Supabase Pro & commercial frontend host plan before Live payment activation. |
| `D-055` | **Phase 5 Permission Catalog Resource Mapping (P2 — 2026-12-07)** | Confirmed | Maps §8 action names onto fixed `permission_action_enum`: `payments:view`, `payments:approve` (refunds), `payments:edit` (resync/reconcile), `webhooks:view`, `webhooks:edit`, `invoices:view`, `invoices:create` (issue/regenerate), and `settings_{payments,tax,invoice,business,email,shipping}:manage_settings`; Master Admin receives all, Store Manager receives ONLY `payments:view` + `invoices:view`. |
