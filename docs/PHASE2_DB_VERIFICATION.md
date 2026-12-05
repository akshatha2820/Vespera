# Phase 2 Database Verification & Owner Action Gates

## 1. Executed & Live-Verified Checks (M1 / M2)

Executed against live Supabase project (`buxaiepmocyeadokpsxx.supabase.co`):
- `get_public_store_config()` -> returned HTTP 200 with 36 `indian_states`, 2 banners, and 7 active categories.
- `get_public_catalogue()` -> returned HTTP 200 with 11 active products and zero SKU exposure in public storefront cards/search UI.
- `get_public_product_detail('noir-oud')` -> returned HTTP 200 with 2 active variants and 9 olfactory pyramid notes.
- Anonymous RLS isolation -> direct anon queries to `suppliers`, `stock_receipts`, `activity_logs`, `orders`, `customers`, and `newsletter_subscribers` returned 0 rows.
- `adjust_inventory_stock` trigger conflict fix -> active on live DB (`#variable_conflict use_column` + `ON CONFLICT ON CONSTRAINT inventory_pkey`).

## 2. Pending Owner SQL & Admin Actions (Required for Live M3 Quote & M5 Checkout)

During live testing of M1, `calculate_storefront_quote` returned PostgreSQL error `42883` (`function digest(text, unknown) does not exist`) because Supabase installs `pgcrypto` in `extensions`, not `public`.

This was patched locally in [`database/database_setup.sql`](../database/database_setup.sql) Sections 39–40 by replacing `digest()` and `gen_random_bytes()` with PostgreSQL built-in `sha256(convert_to(..., 'UTF8'))` and `gen_random_uuid()`.

**Owner checklist to activate live checkout & quotes:**
1. Open Supabase SQL Editor and re-run [`database/database_setup.sql`](../database/database_setup.sql) (or at minimum Sections 39–40).
2. Sign in to `/admin/shipping` and enable **Cash on Delivery Available (`cod_available = true`)** on an active shipping rule.
3. Review `[OWNER TO PROVIDE]` legal & editorial placeholders under `/admin/banners` (Privacy Policy, Terms of Service, Shipping Policy, Returns & Refunds, FAQ, About Vespera, Contact Concierge).
