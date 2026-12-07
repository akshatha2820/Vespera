# BUGS_AND_ISSUES.md

## Resolved Bugs (2026-12-04)
- **Staff & Roles PostgREST embed ambiguity (`src/services/commerceService.js`):** Fixed `user_roles` query to use `profile:profiles!user_roles_user_id_fkey(*)` so `StaffPage` loads cleanly without `more than one relationship was found for 'user_roles' and 'profiles'`.
- **Variant editing payload error (`src/pages/admin/ProductsPage.jsx`):** Fixed `Edit Variant` to pick only editable columns (omitting nested `inventory`, generated `discount_amount`, and timestamps). Added safe `inventory` array/object handling, Olfactory Note Pyramid management, and `try/catch` around image actions.
- **Modal focus stealing on typing (`src/components/ui/Modal.jsx`):** Stabilized `useEffect` dependencies (`[open]`) with `onCloseRef` so typing inside modal inputs does not steal focus.
- **Inventory DataTable missing `rowKey` (`src/pages/admin/InventoryPage.jsx`):** Passed `rowKey={(r) => r.variant_id}` to resolve React unique key warning.
- **Auth permission-loading flash (`src/context/AuthContext.jsx`):** Added `permissionsLoading` state so `ProtectedRoute` waits for `get_my_permissions()` after sign-in instead of flashing Unauthorized.
- **Edit/completeness gaps:** Added edit/complete forms in `CategoriesPage` (Fragrance Families), `CouponsPage`, `ShippingSettingsPage` (zones & rules), `BannersPage` (banners & content sections), `SuppliersPage`, `TaxesPage`, `StoreSettingsPage`, and `BrandProfilePage`.
- **`adjust_inventory_stock` SQL ambiguity (`database/database_setup.sql`):** Added `#variable_conflict use_column` and `ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING` to resolve PostgreSQL `42702` (`column reference "variant_id" is ambiguous`).

## Open Owner Action
| ID | Description | Found | Cause / Control | Status | Date |
|---|---|---|---|---|---|
| `ISSUE-03` | Live Supabase `adjust_inventory_stock` function needs re-run | 2026-12-04 | Re-run executed & live verified on `2026-12-04` | **Resolved** | 2026-12-04 |
| `ISSUE-04` | `calculate_storefront_quote` / `place_cod_order` `digest(text, unknown)` PG error (`42883`) + unassigned `v_coupon` (`55000`) + `cod_available` priority | 2026-12-04 | `digest()` fixed on live DB; `v_coupon_code` & `cod_available` priority fixed locally in `database_setup.sql` Sections 39–40 (`237639b`, `9869d1c`) — awaits owner SQL re-run if not yet executed | Pending Owner SQL Re-Run (Section 39–40) | 2026-12-07 |
| `ISSUE-05` | Master Admin cannot create/link/reset staff accounts (`StaffPage` + missing `manage-staff` Edge Function) | 2026-12-05 | Implemented & verified **S1–S3** + client/SQL fallbacks (`6a55672`) for Reset Password/Resend Invite/Deactivate/Force Sign-Out; SQL executed by owner (`2026-12-05`); awaits CLI deploy of `manage-staff` | Fallbacks Active (Awaiting CLI Deploy for Path A/Delete Unused) | 2026-12-07 |
| `ISSUE-06` | `get_my_permissions()` returns `0` rows when `requires_password_reset = true` & `clear_requires_password_reset()` does not verify password change | 2026-12-05 | Fixed in `database_setup.sql` **Section 51** (`staff_self_reset` row + `profiles.credential_marker` verification against `auth.users.encrypted_password` + race-safe `AuthContext` & `/staff` reset gate) — SQL run confirmed | **Resolved** | 2026-12-05 |
| `ISSUE-07` | Phase 5 P0 Findings: missing customer `invoice_items` RLS SELECT policy, `orders` direct `INSERT`/draft `invoices` client write policy, `OrdersPage` direct `.update()`, hardcoded `vespera.in` in `sitemap.xml`, `VITE_APP_URL` unread in `src/` | 2026-12-07 | Audited & documented in [PHASE5_AUDIT.md](file:///c:/Vespera/docs/PHASE5_AUDIT.md); queued in Milestones P1 & P2 | Open (Queued P1/P2) | 2026-12-07 |
