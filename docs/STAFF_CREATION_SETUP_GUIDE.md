# Vespera — Staff Creation & Management Setup Guide (`S1` & `S2`)

> **Owner SQL Gate (Milestone S1):** Run `database/database_setup.sql` in the Supabase SQL Editor before testing Path C staff linking or `/staff` first-login password resets.

---

## Step 1: Run Consolidated SQL (`Sections 1–51`)
1. Open **Supabase Dashboard → SQL Editor**.
2. Paste and execute [`database/database_setup.sql`](../database/database_setup.sql) (this includes Phase 3 Sections `42–50` plus **Section 51** staff creation, `credential_marker`, forced password reset fix, Path C linking, and lifecycle RPCs).
3. All statements are additive and idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP ... IF EXISTS`).

---

## Step 2: Run S1 Verification Queries (Read-Only)
Execute these in Supabase SQL Editor and confirm every check succeeds:

```sql
-- 1. Confirm Master Admin holds staff permissions
SELECT
  p.id,
  p.email,
  ar.slug AS role_slug,
  public.has_permission('staff', 'view', p.id) AS can_staff_view,
  public.has_permission('staff', 'create', p.id) AS can_staff_create,
  public.has_permission('staff', 'edit', p.id) AS can_staff_edit
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id
JOIN public.admin_roles ar ON ar.id = ur.role_id
WHERE ar.slug = 'master_admin' AND ur.is_active = true AND p.is_active = true;

-- 2. Confirm Section 51 functions exist and anon CANNOT execute them
SELECT
  p.proname AS function_name,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'compute_auth_credential_marker',
    'create_staff_profile_record',
    'link_existing_auth_user_to_staff',
    'update_staff_profile_admin',
    'change_staff_role',
    'set_staff_active_status',
    'mark_staff_password_reset_required',
    'list_staff_detail',
    'clear_requires_password_reset'
  )
ORDER BY p.proname;
-- Expect: anon_can_exec = false for ALL; compute_auth_credential_marker auth_can_exec = false;
-- all other functions auth_can_exec = true.

-- 3. Confirm credential_marker column & profile mutation guard trigger exist
SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'credential_marker';

SELECT trigger_name, event_manipulation
FROM information_schema.triggers
WHERE event_object_schema = 'public' AND event_object_table = 'profiles';

-- 4. Confirm ZERO triggers exist on auth.users that could break user creation
SELECT trigger_name
FROM information_schema.triggers
WHERE event_object_schema = 'auth' AND event_object_table = 'users';
```

---

## Step 3: Test Path C End-to-End (Immediate, No Edge Function Needed)
1. In **Supabase Dashboard → Authentication → Users → Add user**:
   - Enter a test staff email and initial temporary password.
   - Check **Auto Confirm User** and create the user.
2. In Vespera **Admin Panel → Staff & Roles (`/admin/staff`)**:
   - Click **Add Staff** → **Link Existing Account (Path C)**.
   - Enter the test user's full name, email, optional Indian mobile phone, and choose a role (e.g., `Store Manager`, `Fulfilment Staff`, `Inventory Staff`, or `Support Agent`).
   - Confirm and verify the user appears in the staff list with **Password Reset Pending**.
3. Open a private/incognito window and go to `/staff`:
   - Sign in with the test staff email and initial temporary password.
   - Confirm you are routed directly to **Set Your New Password** and cannot access any other operations yet.
   - Enter a strong new password and save.
   - Confirm `requires_password_reset` clears and you only see navigation matching your assigned role.

---

## Step 4: Milestone S2 — Deploy `manage-staff` Edge Function & Configure Custom SMTP

> **Milestone S2 Gate:** Execute **Section 52** of `database/database_setup.sql` (re-run consolidated file) AND deploy `supabase/functions/manage-staff/index.ts` before testing **Path A (Email Invite)**, **Path B (Temporary Password)**, **Password Reset**, **Force Sign-Out**, or **Delete Unused**.

### 4.1 Verify SQL Section 52 Execution
```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND tablename = 'staff_edge_rate_limits';

SELECT
  p.proname AS function_name,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'verify_staff_creation_preflight',
    'check_and_increment_staff_rate_limit',
    'revoke_staff_sessions',
    'update_staff_email_admin',
    'delete_unused_staff_account'
  )
ORDER BY p.proname;
-- Expect: anon_can_exec = false and auth_can_exec = true for all 5 functions.
```

### 4.2 Configure Custom SMTP (Required Before Path A Invites / Recovery Emails)
- Open **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**.
- Enable **Custom SMTP** (e.g., Resend, Postmark, Amazon SES, or Brevo).
- *(Do not rely on Supabase's default built-in mailer — it enforces tight hourly rate limits and is restricted to project members.)*
- Until Custom SMTP is enabled, use **Path B (Temporary Password)** or **Path C (Link Existing Account)**.

### 4.3 Deploy `manage-staff` via Supabase CLI
1. Install or run Supabase CLI (`npx supabase --version`) and log in:
   ```bash
   npx supabase login
   ```
2. Link to your Vespera Supabase project:
   ```bash
   npx supabase link --project-ref buxaiepmocyeadokpsxx
   ```
3. Confirm environment secrets (**never** paste `service_role` keys into `.env` or frontend code):
   - Supabase **automatically injects** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` into the Edge Function Deno runtime.
   - *(Optional, required for production custom domains)* Set allowed CORS origins:
     ```bash
     npx supabase secrets set ALLOWED_ORIGINS=https://your-production-domain.com
     ```
4. Deploy `manage-staff` **with JWT verification enabled** (never pass `--no-verify-jwt`):
   ```bash
   npx supabase functions deploy manage-staff
   ```
5. Verify deployment & authorization (`401` without JWT, `403` for non-staff / disallowed origin, `200` for Master Admin):
   ```bash
   # Unauthenticated check — MUST return 401
   curl -i -X POST https://buxaiepmocyeadokpsxx.supabase.co/functions/v1/manage-staff \
     -H "Content-Type: application/json" \
     -d '{"action":"create_with_password"}'
   ```

---

## Step 5: Security & End-to-End Acceptance Checklist (§9.2)
After running SQL `Sections 1–52` and deploying `manage-staff`, confirm every item passes:
- [ ] **Path C Link:** Link an existing Auth user in `/admin/staff` -> staff signs in at `/staff` -> forced password change -> sees only permitted permissions.
- [ ] **Path A Invite (with Custom SMTP):** Send Invite Email -> invitee sets password -> signs in at `/staff`.
- [ ] **Path B Temp Password:** Create With Temp Password -> one-time credentials shown once & wiped on modal close -> staff signs in at `/staff` -> forced password change.
- [ ] **Permission Enforcement:** Store Manager / non-permitted user calling `manage-staff` or `link_existing_auth_user_to_staff` directly receives `403` / denied.
- [ ] **Anti-Escalation & Reset Lock:** Staff user attempting self role elevation, clearing `requires_password_reset` without changing password (`RESET_REQUIRED`), or promoting to `master_admin` as non-Master-Admin is denied.
- [ ] **Conflict & Validation Errors:** Duplicate staff email, customer conflict confirmation gate, and invalid inputs show clear plain-language guidance.
- [ ] **Deactivate & Session Revocation:** Deactivating a staff member sets `is_active = false`, bans in Auth, and revokes active `auth.sessions`; next request returns zero data.
- [ ] **Last Master Admin Guard:** Attempt to deactivate or demote the last active Master Admin is denied (`LAST_MASTER_ADMIN`).
- [ ] **Zero Secrets in Logs:** `activity_logs` contains actor, target, action, and role only — zero passwords, tokens, or invite links.
- [ ] **Storefront & Admin Regression:** Existing storefront checkout/catalogue and Admin modules remain unaffected.
