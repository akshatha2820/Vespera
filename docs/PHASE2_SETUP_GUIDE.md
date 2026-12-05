# Phase 2 Manual Supabase Setup & Verification Guide (Sections 31–41)

Follow these steps in order after reviewing [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) Sections 31–41. **Never share or commit your `service_role` key or database password.**

---

## Step 1 — Run Additive Sections 31–41 in Supabase SQL Editor
1. Sign in to [Supabase Dashboard](https://supabase.com/dashboard) and open your **Vespera** project.
2. Go to **SQL Editor → + New query**.
3. Copy **Sections 31 through 41** from [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) (starting from `-- SECTION 31: FIX adjust_inventory_stock...` to the end of the file).
4. Click **Run** and confirm `Success. No rows returned` (or clean completion without errors).
   - If any PostgreSQL error appears, copy the exact error message and line number before continuing.

---

## Step 2 — Configure Supabase Authentication for Customer Email OTP
1. Go to **Authentication → Providers → Email**:
   - Ensure **Email** provider is enabled.
   - Ensure **Allow new users to sign up** is **Enabled** so customers can sign in with Email OTP (Admin/Staff registration remains locked because staff permissions require explicit `user_roles` assignment by Master Admin).
2. Go to **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:5173` (update to your production URL when launching).
   - **Redirect URLs:** Add `http://localhost:5173/**` (and your staging/production domain later).
3. Go to **Authentication → Email Templates → Magic Link / One-Time Password**:
   - Update the email template so it clearly renders the 6-digit OTP token (`{{ .Token }}`) for passwordless Email OTP sign-in.
4. *(Before live launch)* Configure **Project Settings → Authentication → SMTP Settings** with a custom SMTP provider (Supabase's built-in email is rate-limited for testing only).

---

## Step 3 — Confirm Public Read on Storefront Storage Buckets
Run in **SQL Editor**:
```sql
SELECT id, name, public
FROM storage.buckets
WHERE id IN ('product-images', 'brand-assets', 'campaign-images');
```
All three buckets must show `public = true`.

---

## Step 4 — Verify Phase 2 Tables, RLS, States & RPCs
Run in **SQL Editor**:
```sql
-- 1. Confirm zero unprotected public tables (must return 0 rows)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND rowsecurity = false;

-- 2. Confirm Indian states & GST codes seeded (expected: 36 rows)
SELECT COUNT(*) AS states_count FROM public.indian_states;

-- 3. Confirm Phase 2 tables exist
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'indian_states',
    'variant_price_tiers',
    'wishlist_items',
    'order_payments',
    'product_reviews',
    'newsletter_subscribers'
  )
ORDER BY tablename;

-- 4. Test safe public store config & catalogue RPCs
SELECT public.get_public_store_config()->'store'->>'store_name' AS store_name,
       jsonb_array_length(public.get_public_catalogue()) AS active_products;

-- 5. Confirm anonymous role CANNOT read protected admin tables
SET LOCAL ROLE anon;
SELECT COUNT(*) FROM public.suppliers; -- Expected: permission denied / 0 rows via RLS
RESET ROLE;
```

---

## Step 5 — Confirm Storefront Business Settings & Offers in Admin
1. Sign in to `/admin` as Master Admin.
2. In **Store Settings**, review contact details, address, and optional `Announcement Bar Text` / `Dispatch Time`.
3. In **Shipping Settings**, confirm whether **COD Available** should be enabled (`is_active = true`, `cod_available = true`, optional `cod_fee`) on your active shipping rule before testing COD checkout in M5.
4. In **Coupons & Credits**, mark public launch coupons (e.g. `VESPERA10`) as **Show in Storefront Available Offers** (`is_public = true`) when ready.
5. In **Banners & Content**, replace `[OWNER TO PROVIDE]` copy in legal/static pages (`privacy-policy`, `terms-of-service`, `shipping-policy`, `returns-policy`, `faq`, `about-vespera`, `contact-vespera`) before launch.
