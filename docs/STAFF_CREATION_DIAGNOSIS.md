# Vespera — Staff Account Creation Diagnosis (`Step D0`)

> **Scope:** Admin staff creation & lifecycle management, plus staff first sign-in / forced password change (`/staff`).
> **Status:** `Step D0 Complete — Awaiting Owner Evidence & Approval before Milestone S1`.
> **Rule Compliance:** Zero application code or SQL schema fixes have been modified in this step.

---

## 1. Confirmed Root Causes

1. **Primary Cause #1 — No staff creation, linking, or lifecycle mechanism exists in the Admin UI or client services:**
   - [StaffPage.jsx](file:///c:/Vespera/src/pages/admin/StaffPage.jsx#L15-L164) only lists existing `public.user_roles` rows, edits an existing member's `role_id`, and toggles `is_active` via direct `.from('user_roles').update(...)` in [commerceService.js](file:///c:/Vespera/src/services/commerceService.js#L231-L239).
   - There is **no** Add Staff button/modal, no Path C ("Link existing auth user"), no Path B ("Create with temporary password"), no Path A ("Invite by email"), no staff profile edit, no individual permission override UI, no password reset, no resend invite, and no force sign-out.
2. **Primary Cause #2 — Edge Function `manage-staff` does not exist:**
   - There is currently no `supabase/` directory or `supabase/functions/manage-staff/index.ts` in the repository.
3. **Secondary Defect #3 — Forced-password-change defects found in existing Phase 3 M1 SQL ([database_setup.sql](file:///c:/Vespera/database/database_setup.sql)) & missing `/staff` gate:**
   - **`get_my_permissions()` locks new staff out before password change ([database_setup.sql](file:///c:/Vespera/database/database_setup.sql#L3872-L3903)):** Uses an `INNER JOIN public.permissions pm ON (p.requires_password_reset = false AND ...)`. Whenever `requires_password_reset = true`, `get_my_permissions()` returns **0 rows**, causing [AuthContext.jsx](file:///c:/Vespera/src/context/AuthContext.jsx#L44-L53) to mark `staffRole = null` and `isStaff = false` — treating the new staff user as unauthorized instead of routing them to password change.
   - **`clear_requires_password_reset()` lacks password-change verification ([database_setup.sql](file:///c:/Vespera/database/database_setup.sql#L4540-L4557)):** Currently flips `requires_password_reset = false` for any active staff session without verifying that `auth.users.encrypted_password` actually changed.
   - **No `/staff` sign-in or forced password reset UI exists yet:** Only Admin `/login` and Storefront `/sign-in` exist.

---

## 2. 12-Point Cause Inspection Matrix (§3.3)

| # | Candidate Cause | Verified Result in Repo | Evidence / Remaining Live Verification |
|---|---|---|---|
| 1 | **No creation mechanism exists** | **CONFIRMED** | [StaffPage.jsx](file:///c:/Vespera/src/pages/admin/StaffPage.jsx#L59-L122) has no Add/Create/Link UI; `updateStaffRoleAssignment()` only updates existing rows in `user_roles`. |
| 2 | **Edge Function missing / not deployed** | **CONFIRMED** | No `supabase/functions/manage-staff/` directory exists in workspace. Owner to confirm Edge Functions list in Supabase Dashboard. |
| 3 | **Service-role access missing / leaked** | **CONFIRMED SAFE IN REPO; MISSING SERVER-SIDE** | `.env` & `.env.example` contain only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV`. No service-role secret exists in client or repo. Server-side `SUPABASE_SERVICE_ROLE_KEY` is needed for S2 Edge Function. |
| 4 | **Caller authorization fails for Master Admin** | **PENDING LIVE CHECK** | SQL Sections 29 & 43 grant `master_admin` all permissions (`staff:*`, `staff_overrides:edit`, `staff_roles:manage_settings`), **but** Phase 3 Sections 42–50 have not yet been confirmed run in live Supabase, and Master Admin was recently transferred to `akshatha2820@gmail.com` (`8f1382b8-df2c-4a32-a285-cfaad2e16a23`). Verify with Diagnostic Query #1. |
| 5 | **RLS blocks profile/role writes** | **PARTIAL GAP FOR DELEGATED MANAGEMENT** | `profiles` and `user_roles` policies ([database_setup.sql](file:///c:/Vespera/database/database_setup.sql#L1241-L1285)) restrict `ALL` writes to `has_role('master_admin')`, and there are no `SECURITY DEFINER` RPCs for linking/creating/deactivating staff or blocking direct client mutations to role/active/permissions. |
| 6 | **Trigger on `auth.users` fails** | **NONE IN REPO; VERIFY LIVE** | `database_setup.sql` defines **0 triggers on `auth.users`** (customer profiles are created via `ensure_customer_profile()`). Diagnostic Query #4 checks whether any trigger exists on live `auth.users`. |
| 7 | **Authentication settings** | **NEEDS OWNER DASHBOARD CHECK** | Confirm Email provider is enabled, password min-length policy, and admin/user invite settings in Supabase Dashboard → Authentication. |
| 8 | **Invite email fails / rate limited** | **CONFIRMED RISK** | User previously hit `email rate limit exceeded` on Supabase's default mailer (intended for testing, low hourly cap, project-team restricted). Until Custom SMTP is configured, Path C and Path B must not depend on email delivery. |
| 9 | **CORS / Auth header** | **N/A UNTIL S2** | Must enforce strict origin allowlist + verified caller JWT (`--no-verify-jwt` never used) when building `manage-staff` in S2. |
| 10 | **Constraint / protection triggers** | **INSPECTED — WATCH EDGE CASE** | `prevent_self_master_admin()` & `prevent_delete_last_master_admin()` ([database_setup.sql](file:///c:/Vespera/database/database_setup.sql#L3906-L3978)) protect last Master Admin & self-escalation. Line 3922 checks `IF auth.uid() IS NOT NULL AND NOT public.has_role('master_admin')`, so future delegated staff managers (holding `staff:create`/`staff:edit` without `master_admin`) must act via validated `SECURITY DEFINER` RPCs that enforce anti-escalation. |
| 11 | **Forced-password-change lock (`requires_password_reset`)** | **CONFIRMED BUGS (3)** | (a) `get_my_permissions()` returns 0 rows when `requires_password_reset = true` -> locks staff out as non-staff; (b) `clear_requires_password_reset()` does not verify `auth.users.encrypted_password` actually changed; (c) no `/staff` password-change screen exists yet. |
| 12 | **Environment variables** | **VERIFIED LOCALLY** | `.env` & `.env.example` both define `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV`. Owner to confirm any hosting platform env vars if deployed. |

---

## 3. Existing Assets vs. Missing Pieces

### What Already Exists (Reuse)
- **Tables & Columns:** `profiles` (+ Phase 3 Section 42 columns `requires_password_reset`, `last_seen_at`, `created_by`, `avatar_storage_path`, `notification_preferences`), `admin_roles` (+ `support_agent`), `user_roles`, `permissions`, `role_permissions`, `user_permission_overrides` (+ `expires_at`, `reason`), `activity_logs`, `customers.auth_user_id`.
- **SQL Functions & Triggers:** `is_active_staff()`, `has_role()`, `has_permission()`, `get_my_permissions()`, `get_my_staff_context()`, `update_own_staff_profile()`, `touch_staff_last_seen()`, `set_user_permission_override()`, `save_custom_admin_role()`, `record_activity_log()`, `prevent_self_master_admin()`, `prevent_delete_last_master_admin()`.
- **Frontend UI & Modules:** [StaffPage.jsx](file:///c:/Vespera/src/pages/admin/StaffPage.jsx), [AdminLayout.jsx](file:///c:/Vespera/src/components/layout/AdminLayout.jsx), [ProtectedRoute.jsx](file:///c:/Vespera/src/components/auth/ProtectedRoute.jsx), [AuthContext.jsx](file:///c:/Vespera/src/context/AuthContext.jsx), [ui components](file:///c:/Vespera/src/components/ui/index.js) (`Modal`, `ConfirmDialog`, `DataTable`, `Badge`, `Input`, `Select`, `Button`, `SectionCard`, `PageHeader`), [rbac.js](file:///c:/Vespera/src/lib/rbac.js), [commerceService.js](file:///c:/Vespera/src/services/commerceService.js).

### What Is Missing or Needs Repair
1. **Database (`database/database_setup.sql` — Additive Section 51, Milestone S1):**
   - `ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_change_marker TEXT;`
   - Fix `get_my_permissions()` (or companion context in `get_my_staff_context()` + `AuthContext`) so `requires_password_reset = true` preserves staff identity (`role_slug`, `role_name`, `requires_password_reset = true`) and grants **only** own profile read + password change, while `has_permission()` still denies every operational/admin resource (`orders`, `products`, `staff`, etc.) until reset completes.
   - Harden `clear_requires_password_reset()` to compute SHA-256 of `auth.users.encrypted_password` and **reject** the call if it still matches `profiles.password_change_marker` (proving the user did not actually change their password via Supabase Auth).
   - Shared permission-checked `SECURITY DEFINER` RPC `create_staff_profile_record(...)` + Path C wrapper `link_existing_auth_user_to_staff(...)` enforcing:
     - `staff:create` + `staff:edit` (and `staff:manage_settings` or `master_admin` for privileged roles)
     - Anti-escalation (caller cannot assign `master_admin` unless Master Admin, nor assign a role holding permissions the caller lacks)
     - Customer-account conflict detection (`customers` email/uid check: blocked by default unless explicit `p_confirm_customer_conversion = true`, audited)
     - Capture initial `password_change_marker` from `auth.users.encrypted_password` + `requires_password_reset = true`
     - Audit entry in `activity_logs` (zero secrets).
   - Validated `SECURITY DEFINER` RPCs for `set_staff_active_status()`, `change_staff_role()`, `update_staff_profile_admin()`, plus RLS tightening preventing direct non-RPC mutations to role/active/permissions.
   - `REVOKE ALL ... FROM PUBLIC, anon` and explicit `GRANT EXECUTE ... TO authenticated`.
2. **Milestone S1 Frontend (Path C + First Sign-In + Staff Lifecycle UI):**
   - Update `AuthContext.jsx` to track `requiresPasswordReset` and `staffContext` from `get_my_staff_context()`.
   - Build `/staff` minimal auth entry (`/staff/login` + forced **"Set your new password"** guard + permission-gated placeholder home until full M3–M7 Staff Panel resumes) so S1 Path C end-to-end testing works immediately.
   - Upgrade `StaffPage.jsx` + Staff Detail drawer/view: **Add Staff** modal (Path C active immediately; Path A Invite & Path B Temporary Password disabled/labelled pending S2 Edge Function deployment), customer-conversion confirmation warning, effective-permission preview, profile edit, role change, individual permission overrides + expiry, deactivate/reactivate, and recent staff activity.
3. **Milestone S2 (`manage-staff` Edge Function + Paths A & B + Session Revocation):**
   - Author `supabase/functions/manage-staff/index.ts` supporting `create_invite`, `create_with_password`, `resend_invite`, `reset_password`, `set_active` (calls `auth.admin.signOut(userId, 'global')` / bans or revokes sessions), `delete_unused` (blocked if any activity/orders/audit rows exist).
   - Caller JWT verified + DB permission checked via user-scoped Supabase client; `SERVICE_ROLE_KEY` used strictly for `auth.admin.*`; compensating `auth.admin.deleteUser` if profile DB RPC fails; server-side CSPRNG temp password shown once in a secure dialog and cleared on close; per-caller rate limiting; restricted CORS; safe non-sensitive error codes mapped cleanly in UI.
   - Author `docs/STAFF_CREATION_SETUP_GUIDE.md` with SQL Editor instructions, CLI deployment steps for `manage-staff`, SMTP guidance, and owner verification queries.

---

## 4. Diagnostic SQL Queries for Owner (Read-Only)

Please run these in **Supabase Dashboard -> SQL Editor** while signed in / impersonating or as `postgres` (for query #1, pass your UID `'8f1382b8-df2c-4a32-a285-cfaad2e16a23'` to `has_permission`), and share the outputs:

```sql
-- 1. Verify Master Admin (akshatha2820@gmail.com) exists, is active, and holds required staff permissions
SELECT
  p.id,
  p.email,
  p.is_active AS profile_active,
  ur.is_active AS role_active,
  ar.slug AS role_slug,
  public.has_permission('staff', 'view', p.id) AS can_staff_view,
  public.has_permission('staff', 'create', p.id) AS can_staff_create,
  public.has_permission('staff', 'edit', p.id) AS can_staff_edit
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
LEFT JOIN public.admin_roles ar ON ar.id = ur.role_id
WHERE p.id = '8f1382b8-df2c-4a32-a285-cfaad2e16a23'
   OR lower(p.email) = 'akshatha2820@gmail.com';

-- 2. Verify seeded roles & whether Phase 3 Sections 42-50 are active yet
SELECT slug, name, is_system FROM public.admin_roles ORDER BY slug;
SELECT COUNT(*) AS total_permissions FROM public.permissions;
SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles'
ORDER BY ordinal_position;

-- 3. Verify all current user_roles assignments (confirm old account deleted / no stray roles)
SELECT ur.user_id, p.email, p.is_active AS profile_active, ur.is_active AS role_active, ar.slug
FROM public.user_roles ur
JOIN public.profiles p ON p.id = ur.user_id
JOIN public.admin_roles ar ON ar.id = ur.role_id
ORDER BY p.email;

-- 4. Check for ANY triggers attached to auth.users on the live project
SELECT trigger_name, event_manipulation, action_timing, action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'auth'
  AND event_object_table = 'users';

-- 5. Inspect RLS policies on profiles, user_roles, user_permission_overrides
SELECT tablename, policyname, cmd, permissive, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'user_roles', 'user_permission_overrides')
ORDER BY tablename, policyname;
```

---

## 5. Pending Owner Inputs & Gate (§3.2)

Before I begin **Milestone S1**, please reply with:
1. Results of the **5 Diagnostic SQL Queries** above (especially confirming whether Sections 42–50 of `database_setup.sql` have been run and `akshatha2820@gmail.com` passes Query #1).
2. Confirmation of **Edge Functions** status in Supabase Dashboard (expected: none deployed yet) and whether **Email Provider / Custom SMTP** is configured under **Authentication → Settings / SMTP**.
3. Any error message or network response (status + body) you saw previously when trying to create/sign in a staff member.
4. Approval to proceed with **Milestone S1** (`Section 51` SQL + Path C UI + `/staff` sign-in & verified forced password change + staff lifecycle actions).
