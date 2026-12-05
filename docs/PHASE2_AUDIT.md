# PHASE 2 AUDIT & PLAN (`Milestone M0`) — Vespera Customer Website

> **Status:** Complete (M0 Audit Gate — **Awaiting Owner Approval before writing any Phase 2 feature code**)  
> **Scope:** Customer-facing Vespera website (React + Vite + JavaScript + Tailwind CSS + Supabase)  
> **Exclusions Maintained:** Separate Staff Panel, live Razorpay payment processing, courier API integrations, invoice PDF generation, transactional email/SMS sending, Discovery Set credit logic, reward points, Scent Finder, and journal/blog.

---

## 1. Completed in Phase 1 (Verified Against Actual Code & Live Supabase)

Phase 1 was built and verified in pure JavaScript (React 19 + Vite 7 + Tailwind CSS 3 + Supabase JS v2):

- **Core App & Auth:**
  - `src/lib/supabase.js`: Browser Supabase client (`VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` with `VITE_SUPABASE_ANON_KEY` fallback) and Storage helpers (`getStoragePublicUrl`, `uploadStorageObject`, `removeStorageObject`).
  - `src/context/AuthContext.jsx` + `src/components/auth/ProtectedRoute.jsx`: Password & Email OTP sign-in, `get_my_permissions()` RBAC loading (with `permissionsLoading` guard), and permission-gated route protection.
  - `src/pages/LoginPage.jsx`: Admin login only (public registration disabled).
- **Admin Layout & Shared UI Primitives (`src/components/ui/`):**
  - `Button`, `Input`, `Select`, `Textarea`, `Badge`, `statusTone`, `SectionCard`, `StatCard`, `DataTable`, `Modal`, `ConfirmDialog`, `PageHeader`.
- **17 Connected Admin Modules (`src/pages/admin/` + `src/services/`):**
  - `DashboardPage` (live DB counts, date filter, Master-Admin-only financial summary, stock alerts, recent activity)
  - `ProductsPage` (CRUD products, variants, Olfactory Note Pyramid `product_scent_notes`, multi-image Supabase Storage upload/main-toggle/delete)
  - `CategoriesPage` (hierarchical `product_categories` with DB cycle guard + separate `scent_families`)
  - `BrandProfilePage`, `StoreSettingsPage`
  - `SuppliersPage` (suppliers + `stock_receipts` / `stock_receipt_items`)
  - `InventoryPage` (stock levels + `inventory_movements` via `adjust_inventory_stock` RPC)
  - `PricingPage` (variant MRP & selling price in INR)
  - `TaxesPage` (`invoice_settings`, `tax_categories`, `tax_rates` — `is_gst_confirmed = false` compliance guard)
  - `CouponsPage` (`coupons` CRUD + read-only `discovery_credits` separation)
  - `OrdersPage` (`orders`, `order_items`, `order_addresses`, `order_status_history`, `invoices` inspection & status updates)
  - `CustomersPage` (customer directory + Master-Admin-only `get_customer_lifetime_value` RPC)
  - `StaffPage` (`user_roles` + `admin_roles` + permission matrix)
  - `BannersPage` (`homepage_banners` with `campaign-images` Storage upload + `content_sections`)
  - `ShippingSettingsPage` (`shipping_zones` + `shipping_rules`)
  - `NotificationsPage` (`admin_notifications`) and `ActivityLogsPage` (`activity_logs`).
- **Live Supabase State (Verified 2026-12-04):**
  - `database/database_setup.sql` has been executed on Supabase and Master Admin (`akshatha.mca.2025@pim.ac.in`) is bootstrapped.
  - Populated with Brand Profile, Store Settings, `7` categories, `4` fragrance families, `24` scent notes, `10` active products with Storage images and note pyramids, `18` variants with stock, `3` suppliers, `1` reference HSN `3303` tax category (`is_gst_confirmed = false`), `2` coupons, `2` shipping zones/rules, `2` published banners, and `2` editorial content sections.
- **Verification Baseline:** `npm run lint` (`0` errors, including custom ESLint rule forbidding hardcoded hex colors outside `tokens.js`/`tests/`), `npm test` (`4` files, `18` tests passed), `npm run build` (`vite build` succeeded).

---

## 2. Discrepancies Found & Reconciled

| # | Item | Prompt / `.ai/` Assumption | Actual Code / DB Reality | Recommended Resolution |
|---|---|---|---|---|
| **1** | **Monetary Type (INR vs Paise)** | Phase 2 Prompt §4.7 & §9.7 specify *"Money is integer paise everywhere."* | `DECISIONS.md` (`D-005`, Confirmed) and `database/database_setup.sql` store all money as **`NUMERIC(12,2)` INR** (rupees). Changing existing column types violates §4.2 (additive-only). | **Keep `NUMERIC(12,2)` INR** across PostgreSQL tables, quote RPC, and order snapshots (`D-005` wins per Source-of-Truth #1). Convert to integer paise only at future Razorpay adapter boundaries (Phase 5). |
| **2** | **Design Palette & Primitives** | Prompt §2 assumes Phase 1 already uses `DESIGN.md` cream/forest-green/champagne-gold tokens + `ArchFrame`/`WaveEdge`. | Phase 1 Admin uses **Espresso + Warm Ivory** (`D-002`, `src/styles/tokens.css`), and has **no** Forest Green/Blush tokens, **no** script font, and **no** `ArchFrame`/`WaveEdge`. | Preserve Espresso tokens for `/admin/*` (`D-002`) and add scoped Storefront tokens (`--sf-cream-100`, `--sf-forest-800`, `--sf-gold-500`, etc. per `DESIGN.md` §2) + `@fontsource/pinyon-script` + `ArchFrame` & `WaveEdge` primitives. |
| **3** | **`.ai/` Execution Status** | `.ai/DATABASE_SCHEMA.md`, `DEPLOYMENT.md`, `TASKS.md` (`P1-08`), `TESTING.md` state `database_setup.sql` is *"not yet executed"*. | Live Supabase DB **is** executed, Master Admin is active, and 10 products + operations data are live. | Update `.ai/` files (done in M0) and note `ISSUE-03`: owner still needs to run the `adjust_inventory_stock` `CREATE OR REPLACE FUNCTION` patch in Supabase SQL Editor. |
| **4** | **Table Count in `.ai/DATABASE_SCHEMA.md`** | Header says `(42 Tables)`, footer says `45 tables` (`6+3+8+6+8+8+6`). | `database/database_setup.sql` defines **45 tables** in `public`. | Correct header text to `45 Tables` in `.ai/DATABASE_SCHEMA.md`. |
| **5** | **Variant Color Column** | Prompt §3 says *"Do not invent a color attribute."* | `product_variants` already includes `colour TEXT`. | Do **not** render color swatches/filters in the storefront UI; drive the variant selector strictly from `variant_name`, `volume_ml`, and `concentration`. |
| **6** | **Root Route & Code Splitting** | `src/App.jsx` redirects `/` -> `/admin` and eagerly imports all 17 admin pages; `index.html` sets global `noindex, nofollow`. | Customer storefront must live at `/` while `/admin/*` is lazy-loaded so shoppers never download admin code. | Move storefront to `/`, lazy-load `/login` and `/admin/*` via `React.lazy`, and manage `<meta name="robots">` per route (`noindex` on `/admin/*`, `/login`, `/account/*`, `/checkout`). |
| **7** | **Missing Phase 2 Packages** | Prompt §7.5 requires Zod validation; §12.1 requires Playwright E2E; `DESIGN.md` §3.2 uses Pinyon Script; §7.2 requires SEO/prerender. | `package.json` currently lacks `zod`, `@fontsource/pinyon-script`, `@playwright/test`, and prerender dependencies. | Install `zod` and `@fontsource/pinyon-script` in M1; `@playwright/test` in M7; evaluate lightweight Vite static prerender plugin/script in M7. |

---

## 3. Reuse Map (Phase 1 → Phase 2)

| Asset / Module | How Phase 2 Reuses It |
|---|---|
| `src/lib/supabase.js` | Reuse `supabase`, `isSupabaseConfigured`, `requireSupabase`, `getStoragePublicUrl` for all storefront data & Storage URLs (`product-images`, `brand-assets`, `campaign-images`). |
| `src/utils/format.js` | Reuse `formatINR`, `formatDateTime`, `slugify` (already uses `en-IN` INR grouping and `Asia/Kolkata`). |
| `src/utils/validation.js` | Reuse `validateGstin`, `validatePincode`, `validateRequired` alongside Zod schemas in `src/lib/schemas/`. |
| `src/context/ToastContext.jsx` & `src/hooks/useToast.js` | Reuse toast notifications across storefront add-to-cart, wishlist, and account actions. |
| `src/context/AuthContext.jsx` & `src/hooks/useAuth.js` | Extend/reuse for customer Email OTP sign-in (`sendEmailOtp` / `verifyEmailOtp`) while keeping `isStaff` strictly separate from customer storefront access (staff signing into storefront operate as customers only). |
| `src/components/ui/` (`Modal`, `Badge`, `FormFields`, `Button`) | Reuse `Modal` focus-trap logic (`onCloseRef` fix) and `FormFields` patterns; build storefront pill buttons/cards per `DESIGN.md` §8 without altering admin appearance. |
| `src/styles/tokens.css` + `eslint.config.js` | Keep zero-hardcoded-hex discipline; add storefront `--sf-*` custom properties in `src/styles/tokens.css` and map in `tailwind.config.js`. |

---

## 4. Schema Inventory Relevant to Storefront (Existing in `database/database_setup.sql`)

- **Catalogue (8 tables):** `product_categories` (hierarchical, `is_archived`), `scent_families` (`is_archived`), `scent_notes` (`note_group`), `products` (`status`, `product_type`, `concentration`, `scent_profile`, `short_description`, `description`, `ingredients_info`, `usage_info`, `is_featured`, `seo_title`, `seo_description`), `product_variants` (`sku`, `variant_name`, `concentration`, `volume_ml`, `packaging_type`, `mrp`, `selling_price`, `discount_amount`, `is_active`), `discovery_kit_items`, `product_scent_notes` (`tier`: `top`/`heart`/`base`), `product_images` (`variant_id`, `storage_path`, `alt_text`, `display_order`, `is_main`, `image_type`).
- **Inventory (2 tables + RPC):** `inventory` (`current_stock`, `reserved_stock`, `available_stock` generated, `low_stock_threshold`), `inventory_movements`, `adjust_inventory_stock()` (note: currently admin-gated and needs `ISSUE-03` SQL patch).
- **Brand, Store & Shipping (5 tables):** `brand_profiles`, `store_settings` (`store_name`, `store_email`, `store_phone`, `store_address_*`, `store_city`, `store_state`, `store_pincode`, `currency`, `operating_settings`), `invoice_settings` (`is_gst_confirmed`, `state_code`), `shipping_zones`, `shipping_rules` (`flat_rate`, `free_shipping_threshold`, `cod_available`, `cod_fee`, `return_shipping_policy`, `is_active`).
- **Taxes & Promotions (7 relevant tables):** `tax_categories`, `tax_rates` (`cgst_rate`, `sgst_rate`, `igst_rate`, `is_tax_inclusive`, `effective_from`, `effective_to`, `is_active`), `product_tax_assignments`, `coupons` (`code`, `description`, `discount_type`, `discount_value`, `minimum_order_amount`, `usage_limit`, `per_customer_limit`, `times_used`, `starts_at`, `ends_at`, `is_active`), `coupon_products`, `coupon_categories`, `coupon_redemptions`.
- **Customers, Orders & Invoices (8 tables):** `customers` (`auth_user_id`, `full_name`, `email`, `phone`), `customer_addresses` (`pincode ~ '^[0-9]{6}$'`), `orders`, `order_addresses`, `order_items` (full tax/price/SKU snapshots), `order_status_history` (trigger-logged), `invoices`, `invoice_items`.
- **Content & Operations (3 relevant tables):** `homepage_banners` (`starts_at`, `ends_at`, `is_published`), `content_sections` (`section_key`, `section_type`, `title`, `body`, `metadata`, `is_published`), `admin_notifications`.
- **Storage Buckets:** `product-images`, `brand-assets`, `campaign-images` (all already `public = true` with public `SELECT` policy on `storage.objects`).

---

## 5. Gap Analysis Against Prompt §7–§13

| Capability | Status | Details / Needed Work |
|---|---|---|
| Public catalogue & taxonomy read | `needs-view/RPC` & `needs-policy` | All catalogue tables currently block `anon` and non-staff `authenticated`. Must create safe public views/RPCs excluding costs/suppliers/drafts/archived items and exposing derived stock (`in_stock`, `available_stock`, `low_stock_threshold`). |
| Storefront search (typo/note tolerant) | `needs-RPC` | `search_public_products(p_query)` RPC (using `pg_trgm` or normalized match across product names, scent profiles, families, and notes). |
| Public store settings, banners, content, shipping | `needs-view/RPC` | Safe `get_public_store_config()` RPC + public `SELECT` policies (or views) for published `homepage_banners`, published `content_sections`, active `shipping_zones`/`shipping_rules`, and non-sensitive `brand_profiles`/`store_settings`/`invoice_settings.is_gst_confirmed`. |
| Variant-specific images & variant selector | `ready` | `product_images.variant_id` already exists; `product_variants` exposes `variant_name`, `volume_ml`, `concentration`. |
| Volume-pricing tiers | `needs-table` (optional-ready) | No tier table exists; propose additive `variant_price_tiers` (empty by default until owner configures tiers) so quote RPC supports it cleanly. |
| Server quote (`calculate_storefront_quote`) | `needs-RPC` | Must compute line prices, tier discounts, coupon validity/discount, shipping, COD fee, GST place-of-supply (`tax_configured` flag), stock limits, and `quote_hash` server-side. |
| Publicly listed offers/coupons | `needs-column` | `coupons` lacks `is_public` (and `max_discount_amount`). Add columns + `get_public_offers()` RPC so private codes are never exposed. |
| Customer auth & profile auto-linking | `needs-RPC` & `needs-policy` | `customers.auth_user_id` exists; need `ensure_customer_profile()` `SECURITY DEFINER` RPC (links by `auth.uid()` or verified `auth.jwt()->>'email'` where `auth_user_id IS NULL`) + self-only RLS on `customers` & `customer_addresses`. |
| Address book (soft archive for order-linked) | `needs-column` & `needs-policy` | Add `is_archived BOOLEAN DEFAULT false` and optional `gstin` on `customer_addresses` (or `customers`), plus self-only RLS & RPC/trigger guarding referenced addresses. |
| Wishlist (guest merge + persistent) | `needs-table` & `needs-RPC` | Add `wishlist_items` table + self-only RLS + `merge_wishlist_items()` RPC. |
| Cart | `ready` (device-local) | No `carts` table in Phase 1. Per Prompt §9.5, keep cart device-local (`localStorage`) + backed by live `calculate_storefront_quote` RPC (logged as Phase 2 limitation unless owner requests DB cart sync). |
| Atomic COD checkout & payment adapter | `needs-column`, `needs-table`, `needs-RPC` | Add `idempotency_key`, `guest_token_hash`, `payment_method`, `coupon_code_snapshot`, tracking & cancel/return request columns to `orders`; add `order_payments` table; add `place_cod_order(...)` RPC. |
| Guest order lookup & customer tracking | `needs-RPC` & `needs-policy` | Add `track_order_public(p_order_number, p_token_or_email)` RPC verifying SHA-256 `guest_token_hash` (never order number alone!) + customer-own `SELECT` RLS on `orders`/`order_items`/`order_addresses`/`order_status_history`. |
| Cancel & return requests (customer self-service) | `needs-RPC` | Add `request_order_cancellation` & `request_order_return` RPCs validating ownership/token and allowed statuses, logging to `order_status_history` & `admin_notifications`. |
| Product reviews & admin moderation | `needs-table`, `needs-RPC` | Add `product_reviews` table (status `pending`/`approved`/`rejected`/`hidden`), `submit_product_review` RPC (checks delivered order item), public view/policy for `approved` only, and minimal `/admin/reviews` moderation screen. |
| Newsletter subscription | `needs-table`, `needs-RPC` | Add `newsletter_subscribers` table (admin-only `SELECT`) + `subscribe_newsletter(p_email, p_consent)` RPC returning neutral response (anti-enumeration). |
| Indian states + GST state codes | `needs-table` | Add `indian_states` lookup table seeded with official 28 states + 8 UTs and 2-digit GST codes (`01`–`38`) for validated address forms and place-of-supply. |
| Static legal & info pages | `ready` (`content_sections`) + `needs-policy` | Reuse `content_sections` (`section_type = 'legal_page'` / `'static_page'`) with `[OWNER TO PROVIDE]` placeholders flagged in admin. |

---

## 6. Proposed Additive Schema Changes (`database/database_setup.sql` Sections 31–41)

All changes follow §4: **additive only**, idempotent, appended as numbered sections (`SECTION 31` onward) in [database_setup.sql](file:///c:/Vespera/database/database_setup.sql), and documented in `docs/PHASE2_SETUP_GUIDE.md`.

1. **Section 31 — Fix `adjust_inventory_stock` (`ISSUE-03`):** Re-declare with `#variable_conflict use_column` and `ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING`.
2. **Section 32 — `indian_states` Lookup Table & Seed:** Official Indian states/UTs + 2-digit GST state codes, public read-only policy.
3. **Section 33 — Additive Columns on Existing Tables:**
   - `coupons`: `is_public BOOLEAN NOT NULL DEFAULT false`, `max_discount_amount NUMERIC(12,2) CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0)`.
   - `customer_addresses`: `landmark TEXT`, `is_archived BOOLEAN NOT NULL DEFAULT false`.
   - `orders`: `idempotency_key TEXT UNIQUE`, `guest_token_hash TEXT`, `payment_method TEXT NOT NULL DEFAULT 'cod'`, `coupon_code_snapshot TEXT`, `carrier_name TEXT`, `tracking_number TEXT`, `tracking_url TEXT`, `shipped_at TIMESTAMPTZ`, `delivered_at TIMESTAMPTZ`, `cancellation_requested_at TIMESTAMPTZ`, `cancel_reason TEXT`, `return_requested_at TIMESTAMPTZ`, `return_reason TEXT`.
   - `store_settings`: `announcement_text TEXT`, `dispatch_time_text TEXT` (safe public operational strings).
4. **Section 34 — Optional Volume-Pricing Tiers (`variant_price_tiers`):** `(id, variant_id, min_quantity >= 2, unit_price >= 0, is_active)` — empty by default until owner configures tiers.
5. **Section 35 — `wishlist_items`, `order_payments`, `product_reviews`, `newsletter_subscribers` Tables:**
   - `wishlist_items` (customer-own RLS).
   - `order_payments` (`order_id`, `method` `'cod'|'razorpay'`, `status`, `amount`, `provider_order_id`, `provider_payment_id`, `metadata`, `created_at`) — prepares Phase 5 Razorpay adapter cleanly.
   - `product_reviews` (`product_id`, `customer_id`, `order_id`, `order_item_id`, `rating 1..5`, `longevity_rating 1..5`, `sillage_rating 1..5`, `note_accuracy_rating 1..5`, `title`, `body`, `status` `'pending'|'approved'|'rejected'|'hidden'`, `is_verified_buyer`, `moderated_by`, `moderated_at`) — UNIQUE `(order_item_id)`.
   - `newsletter_subscribers` (`email UNIQUE`, `consent_given`, `subscribed_at`) — no public `SELECT` policy.
6. **Section 36 — Customer-Own & Public Content RLS Policies:**
   - Self-only `SELECT`/`UPDATE` on `customers`; self-only `SELECT`/`INSERT`/`UPDATE` on `customer_addresses`; self-only `SELECT` on `orders`, `order_items`, `order_addresses`, `order_status_history`, `invoices`, `order_payments`.
   - Public `SELECT` on published `homepage_banners` (within `starts_at`/`ends_at`) and published `content_sections`.
   - Staff `SELECT`/`UPDATE` on `product_reviews` (and `SELECT` on `newsletter_subscribers` for Master Admin).
7. **Section 37 — Public Catalogue & Store Config Views / Read RPCs (`SECURITY DEFINER` / `security_invoker`):**
   - `get_public_store_config()`, `get_public_catalogue()`, `get_public_product_detail(p_slug)`, `search_public_products(p_query)`, `get_public_offers()`.
   - Strictly excludes `unit_cost`, `suppliers`, `stock_receipts`, `internal_notes`, `activity_logs`, unconfirmed GSTINs, unpublished/archived products, and private coupons.
8. **Section 38 — Customer Profile Sync, Wishlist Merge & Newsletter RPCs:**
   - `ensure_customer_profile(p_full_name, p_phone)`, `merge_wishlist_items(p_items JSONB)`, `subscribe_newsletter(p_email, p_consent)`.
9. **Section 39 — Trusted Pricing, Tax, Coupon & Quote RPC (`calculate_storefront_quote`):**
   - Server-authoritative quote returning per-line prices, discounts, coupon validation + safe rejection reason, shipping/COD fee, place-of-supply GST (`CGST+SGST` vs `IGST`, or `tax_configured = false` when `invoice_settings.is_gst_confirmed = false`), stock limits, grand total, and deterministic `quote_hash`.
10. **Section 40 — Atomic Idempotent COD Order Placement & Customer Order Actions:**
    - `place_cod_order(...)` (idempotency check -> quote verification -> `FOR UPDATE` stock deduction + `inventory_movements` -> `coupon_redemptions` -> `orders` + `order_items` + `order_addresses` + `order_payments` -> `admin_notifications`), returning `order_number` + `guest_access_token` (SHA-256 hashed in `guest_token_hash`).
    - `track_order_public(p_order_number, p_token)` (constant-time hash comparison; never order number alone).
    - `request_order_cancellation(...)`, `request_order_return(...)`, `submit_product_review(...)`.
11. **Section 41 — Legal/Static Page Placeholders Seed (`[OWNER TO PROVIDE]`):**
    - Idempotent `INSERT` into `content_sections` (`privacy-policy`, `terms-of-service`, `shipping-policy`, `returns-policy`, `faq`, `about-vespera`) marked `is_published = true` with explicit `[OWNER TO PROVIDE]` markers where legal copy is missing.

---

## 7. Admin Additions Required by Phase 2 (Minimal Only)

1. **`/admin/reviews` (`ReviewsPage.jsx`):** Minimal moderation list with status filter (`pending`, `approved`, `rejected`, `hidden`), ratings display (overall, longevity, sillage, note accuracy), and **Approve / Reject / Hide** actions (`products:approve` / `banners:approve` permission).
2. **`CouponsPage.jsx`:** Add `is_public` ("Show in Storefront Available Offers") checkbox and `max_discount_amount` optional input.
3. **`OrdersPage.jsx`:** Add tracking fields (`carrier_name`, `tracking_number`, `tracking_url`) in the order inspection update form so admin fulfilment updates appear in customer order tracking, plus visibility of `cancel_reason` / `return_reason` if submitted by a customer.
4. **`StoreSettingsPage.jsx`:** Add optional `announcement_text` and `dispatch_time_text` fields.

*(No other admin modules will be altered.)*

---

## 8. Routing & Structure Plan (Lazy-Loaded Admin)

Mount the customer storefront at the root of the single Vite app (`src/App.jsx`), keeping admin completely code-split via `React.lazy` + `<Suspense>`:

- **Public Storefront Routes (`StoreLayout`: AnnouncementBar + Header + Footer + MiniCartDrawer + SearchOverlay + AuthDrawer):**
  - `/` (`HomePage`)
  - `/shop` (`CollectionPage` — all products + URL-synced filters/sort)
  - `/collections/:slug` (`CollectionPage` — category/collection)
  - `/scents/:slug` (`CollectionPage` — scent family)
  - `/search` (`CollectionPage` — search results)
  - `/products/:slug` (`ProductDetailPage`)
  - `/cart` (`CartPage`)
  - `/wishlist` (`WishlistPage`)
  - `/checkout` (`CheckoutPage` — guest or signed-in COD + payment adapter boundary)
  - `/order-confirmed/:orderNumber` (`OrderConfirmationPage`)
  - `/track-order` (`TrackOrderPage`)
  - `/pages/:slug` (`StaticPage` — about, contact, privacy, terms, shipping, returns, faq)
  - `/sign-in` (`CustomerSignInPage` — Email OTP)
- **Customer Account Routes (`CustomerProtectedRoute` + `AccountLayout`):**
  - `/account` (`ProfilePage`), `/account/addresses` (`AddressesPage`), `/account/orders` (`AccountOrdersPage`), `/account/orders/:orderNumber` (`AccountOrderDetailPage`), `/account/reviews` (`AccountReviewsPage`)
- **Lazy-Loaded Admin Routes (separate bundle chunk; shoppers never download admin code):**
  - `/login` (`lazy(() => import('@/pages/LoginPage'))`)
  - `/admin/*` (`lazy(() => import('@/AdminRoutes'))`, including `/admin/reviews`)
- **404:** Arch-motif `NotFoundPage` at `*`.

---

## 9. Risks & Open Questions (with Recommended Defaults)

| Risk / Question | Impact | Recommended Default (Recorded as `Proposed`) |
|---|---|---|
| **1. `NUMERIC(12,2)` INR vs Paise** | Breaking change if existing DB columns are altered. | Keep `NUMERIC(12,2)` INR everywhere in DB & UI; convert to paise only at Razorpay Phase 5 boundary. |
| **2. COD Verification OTP (D-012) & PIN Serviceability** | No SMS provider or courier API in Phase 2. | Default `cod_otp_required = false` (configurable in `store_settings` via email OTP if enabled later); validate 6-digit Indian PIN format only (no courier check). |
| **3. Cross-Device Cart Sync vs Device-Local** | Phase 1 has no `carts` table. | Keep cart device-local (`localStorage`) + live server quote validation per Prompt §9.5; avoid unrequested cart table unless owner asks. |
| **4. Return/Cancel Window & Review Edit Window** | Undefined exact day counts. | Default cancellation allowed while status in `('pending','confirmed')`; return request allowed within `7` days of `delivered_at`; customer can edit/delete review while `status = 'pending'`. |
| **5. `order_status_enum` vs Return Requested** | Adding enum values inside `DO $$` transactions in Postgres requires care. | Use `cancellation_requested_at` / `return_requested_at` timestamps + reason columns on `orders` without altering `order_status_enum` destructively. |
| **6. Build-Time Prerendering in Vite SPA** | Supabase public views are dynamic; static prerendering needs build-time snapshot or Playwright/Puppeteer crawl. | In M7, implement a Node build-time prerender script (using Playwright/local preview + public Supabase anon reads) for `/`, `/shop`, `/collections/*`, `/products/*`, `/pages/*` + `sitemap.xml`; report clearly if any environment constraint arises. |
| **7. Live `adjust_inventory_stock` Patch (`ISSUE-03`)** | Existing DB still has pre-patch `adjust_inventory_stock`. | Owner will run Sections 31–41 together in M1 via `docs/PHASE2_SETUP_GUIDE.md`. |

---

## 10. Milestone Task Breakdown

- **M0 (Current — Stop Gate):** Audit repo, produce `docs/PHASE2_AUDIT.md`, update `.ai/` (`CURRENT_STATE.md`, `TASKS.md`, `DECISIONS.md`), await owner approval.
- **M1 (Foundation + SQL + Auth):** Write `database/database_setup.sql` Sections 31–41 + `docs/PHASE2_SETUP_GUIDE.md` -> **Owner runs SQL** -> Install `zod` & `@fontsource/pinyon-script`, add `DESIGN.md` storefront tokens, `ArchFrame`, `WaveEdge`, `StoreLayout`, lazy-loaded `/admin/*`, query cache, `storefrontService`, Email OTP customer sign-in + profile linking.
- **M2 (Catalogue):** Homepage (hero, 5 Shop by Scent arches, featured scents, discovery highlight, brand story), mega-menu, live search overlay, listing/collection/search pages with URL-synced filters & "Load more", full PDP (arch gallery, variant selector + variant images, scent pyramid, GST conditional display, offers panel, related products, mobile sticky buy bar).
- **M3 (Cart, Wishlist, Offers):** `localStorage` cart + slide-out `MiniCartDrawer` + `CartPage` wired to `calculate_storefront_quote` RPC, free-shipping progress bar, coupon validation & public offers drawer, guest + DB-persisted `WishlistPage` with login merge.
- **M4 (Accounts & Addresses):** Customer profile, Indian address book with `indian_states` & 6-digit PIN + soft-archive, order history & detail, customer reviews list.
- **M5 (Checkout, COD Order Placement & Tracking):** Multi-step guest/auth COD checkout, idempotent `place_cod_order` RPC, order confirmation + secure guest token link, `/track-order`, customer cancel/return requests, Razorpay payment adapter interface (mock dev-only behind flag, disabled in prod), minimal `OrdersPage` tracking fields, end-to-end Admin ↔ Storefront verification.
- **M6 (Reviews, Newsletter & Static Pages):** Verified-buyer review submission & ratings summary, `/admin/reviews` moderation screen, anti-enumeration footer newsletter signup, static/legal pages with `[OWNER TO PROVIDE]` flagging.
- **M7 (Quality, Security, Accessibility, Performance, SEO):** Unit + mocked integration + Playwright E2E suites, `docs/PHASE2_DB_VERIFICATION.md`, security/secret audit of `dist/`, WCAG 2.2 AA & 320px/200% zoom pass, CWV & bundle-split verification, SEO tags/JSON-LD/sitemap/prerender.
