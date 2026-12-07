-- Vespera Phase 5 (Step 3 of 3): Database Verification Queries
-- Run AFTER phase5_step1_enums.sql and phase5_step2_sections_53_60.sql succeed.

-- 1. Confirm all 13 new tables exist with RLS enabled (rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'payment_settings', 'email_settings', 'payments', 'razorpay_orders',
    'payment_attempts', 'webhook_events', 'refunds', 'payment_reconciliation_cases',
    'invoice_sequences', 'credit_notes', 'credit_note_items',
    'email_outbox', 'serviceable_pincodes'
  )
ORDER BY tablename;

-- 2. Confirm private invoices bucket (public MUST be false)
SELECT id, public FROM storage.buckets WHERE id = 'invoices';

-- 3. Confirm UT-without-legislature GST split flags (must be 5 UTs: AN, CH, DH, LA, LD)
SELECT code, name, gst_state_code, is_union_territory, is_ut_without_legislature
FROM public.indian_states
WHERE is_ut_without_legislature = true
ORDER BY code;

-- 4. Confirm zero client write policies on gateway/immutable tables (Expected: 0 rows)
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'payments', 'razorpay_orders', 'payment_attempts', 'webhook_events',
    'refunds', 'invoices', 'invoice_items', 'invoice_sequences',
    'credit_notes', 'credit_note_items', 'email_outbox'
  )
  AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL');

-- 5. Confirm sensitive Phase 5 atomic routines are revoked from anon & authenticated (only service_role = true)
SELECT p.proname, r.rolname, has_function_privilege(r.rolname, p.oid, 'EXECUTE') AS can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
WHERE n.nspname = 'public'
  AND p.proname IN (
    'allocate_invoice_sequence',
    'release_expired_payment_reservations',
    'confirm_online_payment_atomic',
    'record_refund_atomic'
  )
ORDER BY p.proname, r.rolname;

-- 6. Confirm Phase 5 permission catalog & default role assignment
-- (Master Admin = 13 new permissions; Store Manager = ONLY payments:view + invoices:view)
SELECT ar.slug, pm.resource, pm.action
FROM public.role_permissions rp
JOIN public.admin_roles ar ON ar.id = rp.role_id
JOIN public.permissions pm ON pm.id = rp.permission_id
WHERE pm.resource IN (
  'payments', 'webhooks', 'invoices',
  'settings_payments', 'settings_tax', 'settings_invoice',
  'settings_business', 'settings_email', 'settings_shipping'
)
ORDER BY ar.slug, pm.resource, pm.action;
