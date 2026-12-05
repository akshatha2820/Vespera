# Vespera Phase 3 Manual Setup & Verification Guide (`M1` / `M2`)

> **Owner Gate:** Execute Sections 42–50 in your Supabase SQL Editor cleanly before testing Phase 3 Staff workflows (`M1` -> `M2`).

---

## Step 1: Execute Phase 3 SQL (`Sections 42–50`)

1. Open your Supabase Project → **SQL Editor**.
2. Open [`database/database_setup.sql`](../database/database_setup.sql).
3. **Important PostgreSQL note on `ALTER TYPE ... ADD VALUE`:**
   - The 5 `ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS ...` lines at the top of **Section 42** should be executed either as **the full consolidated script** OR run Sections 42–50 cleanly in SQL Editor (`database_setup.sql` uses idempotent `IF NOT EXISTS`, `CREATE OR REPLACE`, and `DROP POLICY IF EXISTS`).
   - Running the full file also ensures **Sections 39–40** (`sha256` / `gen_random_uuid()` fix for Phase 2 cart quote & COD placement) are active.
4. Click **Run** and report any error message & line number if one occurs.

---

## Step 2: Run M1 SQL Verification Queries

Run these read-only checks in Supabase SQL Editor after executing Sections 42–50:

```sql
-- 1. Verify all 50 sections created the new Phase 3 tables with RLS enabled
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'order_status_transitions',
    'shipments',
    'shipment_status_history',
    'customer_internal_notes',
    'support_tickets',
    'support_ticket_messages',
    'staff_tasks',
    'staff_notification_reads'
  )
ORDER BY tablename;

-- 2. Verify roles & Phase 3 permission seeds
SELECT slug, name, is_system FROM public.admin_roles ORDER BY slug;
SELECT COUNT(*) AS total_permissions FROM public.permissions;

-- 3. Verify transition table seeded (expect 11 rows)
SELECT from_status, to_status, required_resource, required_action
FROM public.order_status_transitions
ORDER BY from_status, to_status;

-- 4. Verify Section 39–40 sha256 quote fix is live
SELECT (public.calculate_storefront_quote('[]'::jsonb))->>'maintenance_mode' AS maintenance_mode;
```

---

## Step 3: Optional — Realtime & MFA Setup

- **Realtime Notifications (Optional):** In Supabase Dashboard → **Database → Replication**, toggle Realtime ON for `public.admin_notifications` if you want live push notifications inside `/staff` without waiting for refresh polling.
- **MFA for Admin / Managers (Optional, Plan-dependent):** Under **Authentication → Multi-Factor**, confirm whether App Authenticator (TOTP) is enabled for your Supabase plan.
- **Master Admin Recovery Procedure:** If the only active Master Admin loses access, open Supabase SQL Editor (which runs as `postgres` bypassing RLS), update `public.profiles` (`is_active = true`, `requires_password_reset = false`), or execute `INSERT INTO public.user_roles` / reset password in **Authentication → Users**.
