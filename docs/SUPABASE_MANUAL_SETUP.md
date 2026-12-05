# Manual Supabase Setup & Verification Guide (`database/database_setup.sql`)

Follow every step below in order. **Never share or commit your `service_role` key or database password.**

---

## Step 1 — Open Your Supabase Project
1. Sign in at [Supabase Dashboard](https://supabase.com/dashboard).
2. Open your **Vespera** project (recommended region: **Mumbai / South Asia `ap-south-1`**).

## Step 2 — Open SQL Editor
1. In the left navigation bar, select **SQL Editor**.
2. Click **+ New query**.

## Step 3 — Inspect Existing Application Tables (Safety Check)
Before running the setup script, verify whether the `public` schema already contains tables:
```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```
- If your project already has tables or data, **back up your database first** (Settings → Database → Backups) and confirm there are no conflicting table names.

## Step 4 — Review `database/database_setup.sql`
Open [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) locally and review the 30 numbered sections. Confirm:
- No `DROP TABLE` or `DROP SCHEMA` statements are present.
- Only system roles, permissions, currency (`INR`), and brand name (`Vespera`) are seeded (no fake fragrances, prices, or GST rates).

## Step 5 — Execute the Consolidated Script
1. Copy the entire contents of `database/database_setup.sql`.
2. Paste into the Supabase **SQL Editor** and click **Run**.

## Step 6 — Inspect Execution Output
- Confirm the SQL Editor reports `Success. No rows returned` (or clean completion without errors).
- If any error appears, **stop**, copy the exact PostgreSQL error message and line number, and resolve before proceeding.

## Step 7 — Verify Tables, Constraints & Triggers
Run:
```sql
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```
Confirm core tables exist (`profiles`, `admin_roles`, `permissions`, `role_permissions`, `user_roles`, `brand_profiles`, `store_settings`, `invoice_settings`, `product_categories`, `scent_families`, `scent_notes`, `products`, `product_variants`, `product_images`, `suppliers`, `stock_receipts`, `stock_receipt_items`, `inventory`, `inventory_movements`, `tax_categories`, `tax_rates`, `coupons`, `customers`, `orders`, `order_items`, `order_status_history`, `invoices`, `invoice_items`, `shipping_zones`, `shipping_rules`, `homepage_banners`, `content_sections`, `admin_notifications`, `activity_logs`).

## Step 8 — Verify RLS Enablement & Policies
Run:
```sql
-- Every public table must show rowsecurity = true
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND rowsecurity = false;

-- Policy counts per table
SELECT tablename, COUNT(*) AS policy_count
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;
```
The first query must return **0 rows** (no unprotected tables).

## Step 9 — Verify Storage Buckets & Policies
Run:
```sql
SELECT id, name, public
FROM storage.buckets
WHERE id IN ('product-images', 'brand-assets', 'campaign-images');

SELECT policyname, cmd
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;
```

## Step 10 — Verify Seeded Roles & Permissions
Run:
```sql
SELECT ar.slug, ar.name, COUNT(rp.permission_id) AS permission_count
FROM public.admin_roles ar
LEFT JOIN public.role_permissions rp ON rp.role_id = ar.id
GROUP BY ar.id, ar.slug, ar.name
ORDER BY ar.slug;
```

## Step 11 — Create Initial Admin Auth Account
1. In Supabase Dashboard, go to **Authentication → Users**.
2. Click **Add user → Invite user** (or Create user with email & strong password).
3. Enter the owner's email address and confirm the user is created in `auth.users`.
   *(Do NOT allow public registration in the Admin UI; leave public sign-ups restricted or managed through Auth settings.)*

## Step 12 — Assign the First Master Admin Role Securely
In **SQL Editor**, run the one-time guarded bootstrap function (replace with the owner's exact Auth email):
```sql
SELECT public.bootstrap_first_master_admin('owner@example.com');
```
This creates the `profiles` and `user_roles` (`master_admin`) records and locks itself so it cannot be run a second time once a Master Admin exists.

## Step 13 — Configure Application Environment Variables & Connect
1. In Supabase Dashboard → **Project Settings → API** (or **Connect**), copy:
   - **Project URL** (`https://<ref>.supabase.co`)
   - **Publishable / anon key** (NEVER copy `service_role` into frontend `.env`)
2. Create `c:\Vespera\.env`:
   ```env
   VITE_SUPABASE_URL=https://<ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
   VITE_APP_ENV=development
   ```
3. Run `npm run dev` locally and sign in at `/login` with the Master Admin account.
