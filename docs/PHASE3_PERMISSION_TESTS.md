# Vespera Phase 3 — Permission & Security Verification Matrix (`Milestone M8`)

All Phase 3 staff permissions, workflow rules, and financial boundaries are enforced server-side in PostgreSQL (`database/database_setup.sql` Sections `42–52`) and Supabase Edge Function (`supabase/functions/manage-staff/index.ts`).

---

## 1. Automated Verification Coverage
Run `npm test` (`14` test files) to execute:
- [database_sql.test.js](file:///c:/Vespera/tests/database_sql.test.js) (`5/5`): Validates 52 numbered SQL sections, RLS enabled & policies on every public table, zero destructive drops, and zero hardcoded password assignments.
- [rbac.test.js](file:///c:/Vespera/tests/rbac.test.js) (`5/5`): Role matrix parity + designated Master Admin switch helper.
- [staff_creation_s1.test.jsx](file:///c:/Vespera/tests/staff_creation_s1.test.jsx) (`5/5`), [staff_creation_s2.test.jsx](file:///c:/Vespera/tests/staff_creation_s2.test.jsx) (`4/4`), [staff_creation_s3.test.jsx](file:///c:/Vespera/tests/staff_creation_s3.test.jsx) (`5/5`): Staff onboarding (Paths A, B, C), `requires_password_reset` enforcement & verification, one-time credentials wipe, anti-escalation filtering, deactivation revocation, and zero secret leaks.
- [staff_panel_phase3.test.jsx](file:///c:/Vespera/tests/staff_panel_phase3.test.jsx):
  - `D-031` `/admin/*` -> `/staff` redirect for non-Master-Admin staff.
  - M4 Orders queue financial protection, legal transitions, manual shipments, COD collection.
  - M5 Inventory unit-cost protection, stock receipts, column-guarded non-pricing product copy edits.
  - M6 Masked customer directory, logged contact reveal (`reveal_customer_contact`), internal notes, support tickets.
  - M7 Tasks board, scoped activity history, and non-financial operational reports.

---

## 2. Live PostgreSQL Server-Side Security Checks (Run in SQL Editor)

| Scenario | Database Control Verified | Expected Result |
|---|---|---|
| Non-Master-Admin calls `staff_update_order_status` with illegal jump (`pending` -> `delivered`) | `public.order_status_transitions` check in Section 49 | Rejected: `Order transition from pending to delivered is not permitted` |
| Direct REST `UPDATE public.orders SET total_amount = 1` as `store_manager` | `guard_order_financial_columns()` trigger (Section 47) | Rejected: `Forbidden: financial and payment fields on orders cannot be altered directly by staff` |
| Direct REST `UPDATE public.product_variants SET selling_price = 1` as `store_manager` without `products_price` | `guard_product_restricted_columns()` trigger (Section 47) | Rejected: `Forbidden: variant MRP and selling prices require products_price edit permission` |
| Direct `UPDATE public.inventory` by non-RPC client | Tightened `"Master admin direct inventory manage"` + `adjust_inventory_stock()` RPC (Section 47) | Non-Master-Admin denied; atomic `FOR UPDATE OF inv` enforced inside RPC |
| User with `requires_password_reset = true` calls `clear_requires_password_reset()` without updating Auth password | `compute_auth_credential_marker()` check in Section 51 | Rejected: `RESET_REQUIRED: Set a new password in Auth before clearing first-login lock.` |
| Non-Master-Admin attempts to view `master_admin` audit entries | `"Staff read own activity_logs"` policy (`COALESCE(metadata->>'actor_role', '') <> 'master_admin'`) (Section 47) | Hidden automatically by PostgreSQL RLS |
| Unpermitted staff attempts `reveal_customer_contact()` | `public.has_permission('customers_contact', 'view')` inside Section 49 RPC | Rejected (`Forbidden`); permitted calls record `customer_pii_revealed` in `activity_logs` |
| Staff attempts `manage-staff` without permission or with disallowed `Origin` | Edge Function JWT + `get_my_permissions()` + CORS allowlist | `401` / `403` JSON error with safe code |
