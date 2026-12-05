# Vespera Phase 3 Audit & Implementation Plan (`M0`)

> **Audit Scope:** Complete read-only inspection of `ref/`, `.ai/`, `src/`, `public/`, `tests/`, and `database/database_setup.sql` (Sections 1–41, 3,626 lines).
> **Status:** Complete — **STOPPING for Owner Approval before modifying code, SQL, or Edge Functions.**

---

## 1. Existing Implementation Overview (Verified in Code & Schema)

### 1.1 Application Structure
- **Single Vite + React 19 + JavaScript + Tailwind CSS app** backed by one Supabase project (`buxaiepmocyeadokpsxx.supabase.co`).
- **Customer Storefront (Phase 2):** Public routes (`/`, `/shop`, `/collections/:slug`, `/scents/:slug`, `/products/:slug`, `/search`, `/cart`, `/wishlist`, `/checkout`, `/order-confirmed/:orderNumber`, `/track-order`, `/sign-in`, `/sign-up`, `/account/*`, `/pages/:slug`) using scoped `--sf-*` tokens (`DESIGN.md` cream/forest/champagne gold). Shoppers never load admin code.
- **Admin Portal (Phase 1 + M6 Review Extension):** Lazy-loaded via `src/AdminRoutes.jsx` + `src/components/layout/AdminLayout.jsx` (`18` modules under `/login` & `/admin/*`: Dashboard, Notifications, Products, Categories, Brand Profile, Suppliers, Inventory, Pricing, Taxes, Coupons, Orders, Customers, Reviews, Banners, Shipping, Settings, Staff, Activity Logs) using Espresso/Warm Ivory tokens (`--color-*`).
- **Supabase Folder:** `supabase/functions/` does **not** exist yet.

### 1.2 Existing Staff, RBAC & Operations State
- **Database RBAC Tables (`database/database_setup.sql` Sections 5–6 & 29):**
  - `profiles` (`id` -> `auth.users(id)`, `email`, `full_name`, `phone`, `is_active`, timestamps).
  - `admin_roles` (`master_admin`, `store_manager`, `fulfilment_staff`, `inventory_staff`).
  - `user_roles` (`user_id UNIQUE` -> strict 1 role per staff member, `role_id`, `is_active`, `assigned_by`, `assigned_at`).
  - `permissions` (`16` resources × `7` actions from `permission_action_enum`: `'view'`, `'create'`, `'edit'`, `'delete'`, `'approve'`, `'export'`, `'manage_settings'`).
  - `role_permissions` & `user_permission_overrides` (`user_id`, `permission_id`, `granted`, `updated_by`, `updated_at`).
- **Database RBAC Functions (`Section 22`):** `is_active_staff()`, `has_role()`, `has_permission()`, `get_my_permissions()`, `record_activity_log()`, `prevent_self_master_admin()`.
- **Existing Admin Staff Management (`src/pages/admin/StaffPage.jsx`):** Displays assigned staff (`user_roles` joined to `profiles` & `admin_roles`), allows Master Admin to switch `role_id` and toggle `is_active`, and renders a read-only Role Permission Matrix. Cannot create Auth users, edit `role_permissions`, create custom roles, or manage `user_permission_overrides`.
- **Existing Operational Capabilities:**
  - `adjust_inventory_stock()` RPC is concurrency-safe (`FOR UPDATE` lock, negative available-stock guard, logs `inventory_movements`, creates `low_stock` row in `admin_notifications`).
  - `trg_log_order_status_change` logs `order_status` changes to `order_status_history`.
  - Phase 2 added `orders` tracking & cancel/return columns (`carrier_name`, `tracking_number`, `tracking_url`, `shipped_at`, `delivered_at`, `cancellation_requested_at`, `cancel_reason`, `return_requested_at`, `return_reason`).

---

## 2. Discrepancies Between `.ai/` Memory & Codebase Reality

1. **`ARCHITECTURE.md` / `FILE_MAP.md` / `PROJECT_CONTEXT.md`:** `PROJECT_CONTEXT.md` still described Phase 1 only, while `ARCHITECTURE.md` lagged behind completed M2–M7 routes (`/cart`, `/checkout`, `/track-order`, `/sign-up`, `ReviewsPage.jsx`).
2. **`DATABASE_SCHEMA.md` & `DEPLOYMENT.md` & `BUGS_AND_ISSUES.md`:** Marked Phase 2 Sections 31–41 and `ISSUE-03` (`adjust_inventory_stock`) as unexecuted, whereas Sections 31–41 were initially executed (`get_public_store_config`, `get_public_catalogue`, `get_public_product_detail`, `adjust_inventory_stock` are live) and **only the patched `sha256` fix in Sections 39–40 (`calculate_storefront_quote` / `place_cod_order`) remains pending owner execution**.
3. **Money Units (Prompt §3 vs Confirmed `D-005` / `D-025`):** Phase 3 Prompt §3 mentions *"Integer paise"*, whereas Owner-Confirmed `D-005` & `D-025` establish **`NUMERIC(12,2)` INR** across PostgreSQL tables, RPCs, and UI (converting to integer paise strictly at the future Razorpay adapter boundary). Per Source-of-Truth Order (§2), `DECISIONS.md` governs and `NUMERIC(12,2)` INR is preserved.
4. **`/admin` Access Boundary (Prompt §3 vs Phase 1 `ProtectedRoute`):** Currently, `ProtectedRoute.jsx` grants access to `/admin/*` for **any** active staff role (`isStaff`) if they hold a module permission. Phase 3 §3 specifies Master Admin only for `/admin` (via a dedicated `panel.admin` permission) and `/staff/*` for all other staff roles. **Flagged for explicit Owner approval below — not changed silently.**
5. **Customer Auth Modes:** Phase 2 added Password Sign In & `/sign-up` alongside Email OTP due to Supabase's built-in mailer rate limit. Existing staff Auth in `LoginPage.jsx` uses Email+Password & Email OTP cleanly.

---

## 3. Security Audit of Existing Schema, RLS, Functions & Storage

### 3.1 Policy & Access Coverage Summary (`51` Tables, `22` `SECURITY DEFINER` Functions, `3` Buckets)
- **RLS Enablement:** Enabled on **100%** of `public.*` tables (`Section 25` + `Section 35`).
- **Zero Sensitive `USING (true)` Leaks:** The **only** `USING (true)` policy is `indian_states` (`FOR SELECT TO anon, authenticated`), which is non-sensitive reference metadata. Customer tables (`customers`, `customer_addresses`, `orders`, `wishlist_items`, `product_reviews`) strictly check `auth_user_id = auth.uid()` or `current_customer_id()`.
- **Storage Buckets (`Section 28`):** `product-images`, `brand-assets`, `campaign-images` have public read (`SELECT TO public`) and permission-gated authenticated writes (`products:edit`, `website_settings:manage_settings`, `banners:edit`).

### 3.2 Security & Least-Privilege Findings Requiring Phase 3 Hardening

| Severity | Finding | Current Behavior in DB / Code | Required Phase 3 Fix |
|---|---|---|---|
| **High** | **Direct Financial/Ownership Mutation on `orders`** | Policy `"Authorized edit orders"` (`orders:edit`) grants row-wide `UPDATE` on `orders`. Fulfilment or manager staff could send direct REST `UPDATE` changing `total_amount`, `payment_status = 'paid'`, `discount_amount`, `customer_id`, or `tax_amount`. | Lock direct staff `UPDATE` on `orders` (or enforce `BEFORE UPDATE` protected-column trigger) and route status/tracking/COD collection exclusively through validated `SECURITY DEFINER` RPCs (`staff_update_order_status`, `staff_mark_cod_collected`). |
| **High** | **Coarse Financial Exposure to Non-Financial Staff** | `orders` `SELECT` policy exposes `subtotal_amount`, `discount_amount`, `tax_amount`, `refunded_amount`, and `payment_status` to `fulfilment_staff`. `listInventory()` selects `selling_price, mrp` on `inventory` queries. | Serve role-minimized projections (`get_staff_orders()`, `get_staff_inventory()`, column-scoped customer/order RPCs) so Fulfilment sees delivery details + COD collectible amount only, and Inventory sees zero selling prices/costs. |
| **High** | **Coarse `products` & `product_variants` Permissions** | Single `products:edit` policy controls product copy, SEO, media, pricing (`mrp`, `selling_price` via `saveVariant`!), and publish status (`status = 'active'`). Store Manager (`products:edit`) can change prices & publish status directly even though `pricing:edit` is Master Admin only. | Add fine-grained checks (`products.edit_content`, `products.edit_media`, `products.edit_price`, `products.publish`) enforced via validated `BEFORE UPDATE` trigger on `products` & `product_variants` comparing `OLD` vs `NEW` columns against caller permissions. |
| **Medium** | **Direct `inventory` `UPDATE` Bypasses Ledger** | Policy `"Authorized manage inventory"` (`FOR ALL` for `inventory:edit`) allows direct client `UPDATE inventory SET current_stock = ...` skipping `inventory_movements`. Also `createStockReceipt()` runs 3 un-wrapped client requests. | Restrict direct `UPDATE` on `inventory` to RPCs (`adjust_inventory_stock()`, `update_inventory_threshold()`, atomic `process_stock_receipt()`). |
| **Medium** | **`prevent_self_master_admin()` Deactivation Gap & `role_permissions` Write Gap** | Trigger `prevent_self_master_admin()` blocks role slug demotion by self, but does **not** prevent Master Admin setting `is_active = false` on their own `user_roles` row or ensuring at least 1 active Master Admin always remains. `role_permissions` lacks Master Admin write policy. | Harden trigger (`last active Master Admin` guard + no self-deactivation + no self-override); add Master Admin policy on `role_permissions`. |
| **Medium** | **`SECURITY DEFINER` Public `EXECUTE` Hygiene in Section 22** | Section 22 Phase 1 functions rely on internal permission checks (`IF NOT public.has_role(...)`) rather than explicit `REVOKE ALL FROM PUBLIC` (whereas Section 41 locked all Phase 2 RPCs cleanly). | Add explicit `REVOKE ALL FROM PUBLIC` and minimal `GRANT EXECUTE` statements for Section 22 functions (`bootstrap_first_master_admin` restricted to `service_role` / SQL Editor only). |
| **Medium** | **Global Notifications & Missing Self-Activity Read** | `admin_notifications` is shared globally (`read_by` single column); `activity_logs` blocks staff from reading their own `actor_id = auth.uid()` work history while allowing arbitrary `record_activity_log()` strings from any staff client. | Add recipient targeting (`recipient_user_id`, `recipient_role_slug`) + per-user `staff_notification_reads`; add self-read policy on `activity_logs` (`actor_id = auth.uid()`) & prefer DB triggers/RPCs over raw client log inserts. |
| **Low** | **Staff Self-Profile Update Blocked** | `profiles` allows only `master_admin` to `UPDATE`, preventing staff from updating their own `full_name` or `phone`. | Add `update_own_staff_profile()` RPC (validates `is_active_staff()`, updates only `full_name`, `phone`, `notification_preferences`, never `is_active` or role). |

---

## 4. Reuse Map & Gap Analysis (§7–§14)

### 4.1 Reuse Map
- **Auth & RBAC Core:** Reuse [AuthContext.jsx](file:///c:/Vespera/src/context/AuthContext.jsx), `get_my_permissions()`, `has_permission()`, `ProtectedRoute.jsx` (extended with `allowPanels` / `panel.staff` & `must_change_password` check).
- **UI Design System:** Reuse `src/components/ui/*` (`Badge`, `Button`, `Card`, `DataTable`, `FormFields`, `Modal`, `ConfirmDialog`, `PageHeader`, `SectionCard`, `StatCard`, `statusTone`) and Espresso/Warm Ivory CSS variables (`--color-*`) — or scope shared Staff shell layout under `src/staff/` keeping consistent typography (`Cormorant Garamond` + `Manrope`), `44px` touch targets, and WCAG 2.2 AA contrast. *(Note: Phase 1 established Warm Ivory + Espresso for internal staff/admin ops `D-002`, while Storefront uses Forest/Cream `--sf-*` `D-026`.)*
- **Utilities & Validators:** Reuse `src/utils/format.js`, `src/utils/validation.js`, and Zod schemas in `src/lib/schemas.js`.
- **Services:** Reuse [catalogueService.js](file:///c:/Vespera/src/services/catalogueService.js), [operationsService.js](file:///c:/Vespera/src/services/operationsService.js), [commerceService.js](file:///c:/Vespera/src/services/commerceService.js) via permission-safe staff wrappers (`src/staff/services/`).

### 4.2 Capability Gap Summary

| Capability | Status | Required Action |
|---|---|---|
| Staff routes (`/staff/*`), lazy chunk, `/staff/login` | `needs-ui` | Add lazy `StaffRoutes.jsx` + `StaffLogin.jsx` + `StaffLayout.jsx` |
| Effective permission engine + expiry + `must_change_password` | `needs-column`, `needs-function` | Extend `profiles` (`must_change_password`, `last_seen_at`, `created_by`, `notification_preferences`), `user_permission_overrides` (`expires_at`, `reason`), upgrade `has_permission()` |
| Custom roles & Admin Permission Matrix / Override UI | `needs-policy`, `needs-function`, `needs-ui` | Add Master Admin RLS on `role_permissions`/`admin_roles`, RPCs (`save_custom_role`, `set_user_permission_override`), and UI in `StaffPage.jsx` |
| Staff account creation, invite, temp password, force sign-out | `needs-edge-function` | Create `supabase/functions/manage-staff/index.ts` (service-role server-only) |
| Staff profile management & password change | `needs-function`, `needs-ui` | `update_own_staff_profile()`, password update + `clear_must_change_password()` |
| Role-adaptive Staff Dashboard | `needs-function`, `needs-ui` | `get_staff_dashboard_summary()` RPC + `StaffDashboard.jsx` |
| Targeted Staff Notifications + DB triggers | `needs-column`, `needs-table`, `needs-ui` | Extend `admin_notifications` + `staff_notification_reads` + triggers + `/staff/notifications` |
| Order status transition state machine + packing slip + COD collected | `needs-table`, `needs-function`, `needs-ui` | `order_status_transitions` table, `staff_update_order_status()`, `staff_assign_order()`, `staff_mark_cod_collected()`, Packing Slip print page |
| Dedicated Manual Shipments & Timeline Sync | `needs-table`, `needs-function`, `needs-ui` | `shipments` & `shipment_status_history` tables + `staff_upsert_shipment()` syncing `orders` |
| Inventory atomic stock receipt + cost hiding | `needs-function`, `needs-policy`, `needs-ui` | `process_stock_receipt()` RPC, `get_staff_inventory()`, tighten direct `inventory` writes |
| Fine-grained Product column guard (price/publish/content) | `needs-trigger` | `guard_product_restricted_columns()` trigger on `products` & `product_variants` |
| Tiered Customer Lookup + PII reveal audit + Notes | `needs-table`, `needs-function`, `needs-ui` | `customer_internal_notes`, `get_staff_customer_directory()`, `reveal_customer_contact()` (logged in `activity_logs`) |
| Support Tickets (`open`, `in_progress`, `waiting_on_customer`, `resolved`, `closed`) | `needs-table`, `needs-function`, `needs-ui` | `support_tickets` & `support_ticket_messages` + shared Admin/Staff component |
| Tasks & Assignments (`todo`, `in_progress`, `blocked`, `done`) | `needs-table`, `needs-function`, `needs-ui` | `staff_tasks` + shared Admin/Staff component |
| Activity monitoring & Operational Performance Reports | `needs-policy`, `needs-function`, `needs-ui` | `activity_logs` self-read + flag anomaly queries + `get_staff_operational_report()` |

---

## 5. Proposed Additive Database Changes & Permission Catalog Reconciliation (§4 & §8.2)

All database additions will append **numbered, idempotent Sections (Section 42+)** to `database/database_setup.sql` with **zero breaking drops/renames**.

### 5.1 Mapping Old Phase 1 Permissions to Phase 3 Catalog (Preserves Admin Compatibility)
Phase 1 `permissions` stores `(resource TEXT, action permission_action_enum)` where `permission_action_enum` = `{view, create, edit, delete, approve, export, manage_settings}`.
To keep all existing Phase 1 queries (`can('products', 'edit')`, `has_permission('orders', 'edit')`) working seamlessly while adding fine-grained controls:
- Keep all existing Phase 1 `(resource, action)` rows intact.
- Add **additive resource keys** inside `permissions` (using existing `permission_action_enum` actions) so zero enum DDL breakage occurs and existing `has_permission(resource, action)` handles everything uniformly:
  - `'panel_admin'` (`view`), `'panel_staff'` (`view`)
  - `'analytics_financial'` (`view`, `export`)
  - `'orders_assign'` (`edit`), `'orders_cancel'` (`approve`), `'orders_cod_collect'` (`approve`), `'orders_packing_slip'` (`view`)
  - `'shipments'` (`view`, `create`, `edit`)
  - `'returns'` (`view`, `approve`)
  - `'inventory_costs'` (`view`)
  - `'products_content'` (`edit`), `'products_media'` (`edit`), `'products_price'` (`edit`), `'products_publish'` (`approve`)
  - `'customers_contact'` (`view`), `'customers_notes'` (`create`, `view`), `'customers_spend'` (`view`), `'customers_pii_export'` (`export`)
  - `'support'` (`view`, `create`, `edit`, `approve`)
  - `'tasks'` (`view`, `create`, `edit`, `approve`, `manage_settings`)
  - `'staff_overrides'` (`edit`), `'staff_roles'` (`manage_settings`)
  - `'reports'` (`view`, `export`)
  - `'activity_logs_team'` (`view`), `'activity_logs_own'` (`view`)

### 5.2 New/Extended Schema Objects Summary (Appended in M1)
1. **`profiles` extensions:** `must_change_password BOOLEAN DEFAULT false`, `last_seen_at TIMESTAMPTZ`, `avatar_storage_path TEXT`, `created_by UUID`, `notification_preferences JSONB DEFAULT '{}'::jsonb`.
2. **`user_permission_overrides` extensions:** `expires_at TIMESTAMPTZ`, `reason TEXT`.
3. **`order_status_transitions`:** Allowed `(from_status, to_status, required_resource, required_action)` seed table; **`orders`** adds optional `assigned_to UUID REFERENCES profiles(id)`.
4. **`shipments` + `shipment_status_history`:** Manual carrier/tracking/proof lifecycle synchronized with `orders` for Phase 2 `track_order_public()`.
5. **`customer_internal_notes`:** Append-only staff support notes on `customers`.
6. **`support_tickets` + `support_ticket_messages`:** `ticket_number`, `customer_id`, `order_id`, `channel`, `priority`, `status` (`open`, `in_progress`, `waiting_on_customer`, `resolved`, `closed`), `assigned_to`, `first_responded_at`, `resolved_at`.
7. **`staff_tasks`:** `title`, `description`, `task_type`, `priority`, `status`, `assigned_to`, `created_by`, `related_resource_type`, `related_resource_id`, `due_at`, `completed_at`, `completion_note`.
8. **`admin_notifications` extensions + `staff_notification_reads`:** `recipient_user_id`, `recipient_role_slug`, and per-user read tracking + triggers for orders, assignments, tickets, low stock.
9. **Triggers & RPCs:** `has_permission()` (honoring `must_change_password`, `expires_at`, deny-wins), `guard_product_restricted_columns()`, `guard_order_financial_columns()`, `prevent_self_master_admin()` (hardened with last-Master-Admin check), `staff_update_order_status()`, `staff_upsert_shipment()`, `staff_mark_cod_collected()`, `process_stock_receipt()`, `reveal_customer_contact()`, `get_staff_dashboard_summary()`, `get_staff_operational_report()`.

---

## 6. Decisions Needed From the Owner (§15)

| # | Decision Topic | Recommended Default (Used if Approved) |
|---|---|---|
| **1** | **Who enters `/admin/*` vs `/staff/*`?** *(Phase 1 currently lets all active staff enter `/admin/*`.)* | Restrict `/admin/*` to **Master Admin** (`panel_admin:view`); move Store Manager, Fulfilment Staff, and Inventory Staff exclusively to `/staff/*` (with temporary redirect notice if needed). |
| **2** | **Delivery model** | **Manual shipment tracking** (`carrier_name`, `tracking_number`, status updates) — works identically for third-party couriers and in-house delivery without courier APIs. |
| **3** | **Role matrix & Support role** | Approve the 4 default roles (`master_admin`, `store_manager`, `fulfilment_staff`, `inventory_staff`) per §8.2 rules + optionally seed a 5th configurable **Support Agent** role (`support_agent`) or let Master Admin create custom roles in UI. |
| **4** | **Staff onboarding / Edge Function (`manage-staff`)** | Deploy **`manage-staff` Edge Function** using server-side `SERVICE_ROLE_KEY`: supports **temp password** (`must_change_password = true`, works immediately without SMTP) AND **email invites** once Custom SMTP is configured, plus session revocation. |
| **5** | **MFA for Master Admin & Store Manager** | Enable **TOTP MFA** if supported on your Supabase Auth plan (optional prompt/enforcement configurable in Auth settings). |
| **6** | **Customer-facing support ticket submission (Storefront)** | Keep **off** during Phase 3 default build (staff/admin log tickets & resolve return/cancel requests; customer-facing ticket submission & email notifications defer to Phase 5 unless explicitly requested as M8 add-on). |
| **7** | **Tightening overly broad Phase 1 RLS policies** | **Tighten** (`orders`, `inventory`, `products`/`variants` column guards, Section 22 function grants) with documented regression tests proving Admin & Storefront remain unbroken. |
| **8** | **Large Stock Adjustment Notification Threshold** | Configurable in `store_settings` (default `NULL` / disabled until you specify a unit count threshold). |
| **9** | **Activity Log Retention & Monitoring Notice** | Retain indefinitely in append-only `activity_logs`, display clear in-app notice at staff sign-in & profile (work actions logged; no keystroke/screen tracking). |

---

## 7. Milestone Breakdown (`M0`–`M8`)

- **M0 (Current):** Complete read-only audit & plan (`docs/PHASE3_AUDIT.md`, `.ai/` reconciliation) -> **Awaiting Owner Approval.**
- **M1:** Appended SQL Sections 42+ (permission engine upgrades, column guards, `shipments`, `staff_tasks`, `support_tickets`, `customer_internal_notes`, notification targeting/triggers, reporting RPCs) + `docs/PHASE3_SETUP_GUIDE.md`. *(Owner SQL Gate)*
- **M2:** `supabase/functions/manage-staff/index.ts` + Admin `StaffPage.jsx` extensions (Create/Invite/Deactivate/Revoke, Custom Roles Editor, Individual Overrides Editor, Activity Monitor). *(Owner Edge Deploy Gate)*
- **M3:** `/staff/login`, forced password change flow, `StaffLayout.jsx`, `StaffDashboard.jsx`, `StaffProfile.jsx`, targeted `StaffNotifications.jsx`.
- **M4:** `/staff/orders`, `/staff/orders/:orderNumber`, `staff_update_order_status()`, `/staff/shipments`, Packing Slip print view, COD collection, Return/Cancel review queue.
- **M5:** `/staff/inventory`, atomic `/staff/stock-receipts`, permission-scoped product content/media management (server-enforced price/publish blocks).
- **M6:** Tiered `/staff/customers` lookup + logged reveal/notes + shared `/staff/support` & `/admin/support` ticket workflows. *(Owner SQL check if deferred/verified)*
- **M7:** Shared `/staff/tasks` & `/admin/tasks`, `/staff/activity` (own/team/all), `/staff/reports` (operational summaries).
- **M8:** `docs/PHASE3_PERMISSION_TESTS.md`, automated RBAC/RLS/UI/security test suite, mobile/accessibility QA, production build & secret scan, final `.ai/` synchronization.

---

**STOPPING HERE FOR APPROVAL.** Please review the findings and Section 6 decisions (especially **Decision #1** on restricting `/admin/*` to Master Admin vs `/staff/*` and **Decision #7** on tightening `orders`/`inventory`/`products` RLS), and confirm when I may begin **Milestone M1**.
