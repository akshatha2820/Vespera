import { createClient } from 'npm:@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:4173',
];

const ALLOWED_KEYS_BY_ACTION: Record<string, string[]> = {
  create_invite: [
    'action',
    'email',
    'fullName',
    'phone',
    'roleId',
    'confirmCustomerConversion',
    'notes',
    'overrides',
    'redirectTo',
  ],
  create_with_password: [
    'action',
    'email',
    'fullName',
    'phone',
    'roleId',
    'temporaryPassword',
    'confirmCustomerConversion',
    'notes',
    'overrides',
    'redirectTo',
  ],
  resend_invite: ['action', 'userId', 'redirectTo'],
  reset_password: ['action', 'userId', 'mode'],
  set_active: ['action', 'userId', 'isActive', 'reason'],
  force_sign_out: ['action', 'userId'],
  change_email: ['action', 'userId', 'newEmail', 'confirmEmailChange'],
  delete_unused: ['action', 'userId', 'confirmDelete'],
};

const RATE_LIMITED_ACTIONS = new Set([
  'create_invite',
  'create_with_password',
  'resend_invite',
  'reset_password',
  'change_email',
]);

function getAppOriginFromEnv(): string | null {
  const raw = (Deno.env.get('APP_URL') ?? '').trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function getAllowedOrigins(): Set<string> {
  const isProd = (Deno.env.get('APP_ENV') ?? '').trim().toLowerCase() === 'production';
  const allowLocal = !isProd || Deno.env.get('ALLOW_LOCALHOST_ORIGINS') === 'true';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => {
      try {
        return new URL(o.trim()).origin;
      } catch {
        return o.trim();
      }
    })
    .filter(Boolean);
  const canonicalAppOrigin = getAppOriginFromEnv();
  return new Set([
    ...(allowLocal ? DEFAULT_ALLOWED_ORIGINS : []),
    ...(canonicalAppOrigin ? [canonicalAppOrigin] : []),
    ...configured,
  ]);
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildCorsHeaders(origin),
  });
}

function extractErrorCode(rawMessage: string): string {
  const known = [
    'CUSTOMER_ACCOUNT_CONFLICT',
    'STAFF_ALREADY_EXISTS',
    'AUTH_USER_EXISTS',
    'AUTH_USER_NOT_FOUND',
    'ESCALATION_DENIED',
    'RATE_LIMITED',
    'STAFF_HAS_HISTORY',
    'FORBIDDEN',
    'INVALID_INPUT',
    'INVALID_ROLE',
    'NOT_FOUND',
  ];
  for (const code of known) {
    if (rawMessage.includes(code)) return code;
  }
  if (/last active Master Admin/i.test(rawMessage)) return 'LAST_MASTER_ADMIN';
  if (/rate limit|too many requests/i.test(rawMessage)) return 'RATE_LIMITED';
  if (/smtp|email|mailer/i.test(rawMessage)) return 'EMAIL_DELIVERY_FAILED';
  if (/already.*registered|already exists/i.test(rawMessage)) return 'AUTH_USER_EXISTS';
  return 'STAFF_OPERATION_FAILED';
}

function generateTempPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [];
  const randomWords = new Uint32Array(length * 2);
  crypto.getRandomValues(randomWords);

  // Guarantee complexity classes first
  chars.push(upper[randomWords[0] % upper.length]);
  chars.push(lower[randomWords[1] % lower.length]);
  chars.push(digits[randomWords[2] % digits.length]);
  chars.push(symbols[randomWords[3] % symbols.length]);

  for (let i = 4; i < length; i += 1) {
    chars.push(all[randomWords[i] % all.length]);
  }

  // Cryptographic Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomWords[length + i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function isEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim()) && value.length <= 200;
}

function isStrongStaffPassword(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 10 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value)
  );
}

async function sendStaffCredentialsEmail(params: {
  to: string;
  fullName: string;
  roleName: string;
  temporaryPassword: string;
  loginUrl: string;
}): Promise<{ sent: boolean }> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const fromAddress = Deno.env.get('STAFF_MAIL_FROM') || 'Vespera Operations <onboarding@resend.dev>';
  if (!apiKey) {
    return { sent: false };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.to],
        subject: 'Your Vespera Staff Portal Sign-In Credentials',
        text: [
          `Hello ${params.fullName},`,
          '',
          `Your Vespera Staff Portal account has been created (${params.roleName}).`,
          '',
          `Sign-In URL: ${params.loginUrl}`,
          `Email: ${params.to}`,
          `Temporary Password: ${params.temporaryPassword}`,
          '',
          'For security, you will be required to change this temporary password immediately on first sign-in.',
        ].join('\n'),
      }),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}

function isOriginAllowed(origin: string | null, allowed: Set<string>): boolean {
  if (!origin) return true;
  if (allowed.has(origin)) return true;
  return /^https:\/\/vespera(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);
}

function resolveRedirectUrl(origin: string | null, requested: unknown): string | undefined {
  const appOrigin = getAppOriginFromEnv();
  if (appOrigin) {
    return `${appOrigin}/auth/callback?next=/staff`;
  }
  const allowed = getAllowedOrigins();
  if (typeof requested === 'string' && requested.startsWith('http')) {
    try {
      const parsed = new URL(requested);
      if (isOriginAllowed(parsed.origin, allowed)) {
        return `${parsed.origin}/auth/callback?next=/staff`;
      }
    } catch {
      // Ignore malformed redirect URL
    }
  }
  if (origin && isOriginAllowed(origin, allowed)) {
    return `${origin}/auth/callback?next=/staff`;
  }
  const primary = Array.from(allowed)[0];
  return primary ? `${primary}/auth/callback?next=/staff` : undefined;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const allowedOrigins = getAllowedOrigins();

  if (origin && !isOriginAllowed(origin, allowedOrigins)) {
    return jsonResponse(
      403,
      {
        code: 'FORBIDDEN_ORIGIN',
        error: `Origin "${origin}" is not allowed. Add it to Supabase ALLOWED_ORIGINS secret.`,
      },
      null,
    );
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(origin) });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' }, origin);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(
      500,
      { code: 'SERVER_CONFIG_ERROR', error: 'Supabase runtime environment variables are incomplete.' },
      origin,
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse(401, { code: 'UNAUTHORIZED', error: 'Authentication token required.' }, origin);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: caller },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !caller) {
    return jsonResponse(401, { code: 'UNAUTHORIZED', error: 'Invalid or expired session.' }, origin);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Invalid JSON request body.' }, origin);
  }

  const action = typeof body?.action === 'string' ? body.action : '';
  const allowedKeys = ALLOWED_KEYS_BY_ACTION[action];
  if (!allowedKeys) {
    return jsonResponse(400, { code: 'UNKNOWN_ACTION', error: 'Unsupported staff action.' }, origin);
  }

  const unexpectedKeys = Object.keys(body).filter((k) => !allowedKeys.includes(k));
  if (unexpectedKeys.length > 0) {
    return jsonResponse(
      400,
      { code: 'INVALID_INPUT', error: 'Request contains unsupported fields.' },
      origin,
    );
  }

  // Verify database permissions via caller-scoped client (never trust token metadata)
  const { data: perms, error: permsErr } = await callerClient.rpc('get_my_permissions');
  if (permsErr || !Array.isArray(perms) || perms.length === 0) {
    return jsonResponse(403, { code: 'FORBIDDEN', error: 'Active staff permissions required.' }, origin);
  }

  const callerRoleSlug = perms[0]?.role_slug ?? '';
  const isMasterAdmin = callerRoleSlug === 'master_admin';
  const hasPerm = (res: string, act: string) =>
    isMasterAdmin || perms.some((p: { resource: string; action: string }) => p.resource === res && p.action === act);

  if ((action === 'create_invite' || action === 'create_with_password') && !(hasPerm('staff', 'create') && hasPerm('staff', 'edit'))) {
    return jsonResponse(403, { code: 'FORBIDDEN', error: 'Staff creation permission required.' }, origin);
  }
  if (['resend_invite', 'reset_password', 'set_active', 'force_sign_out', 'change_email'].includes(action) && !hasPerm('staff', 'edit')) {
    return jsonResponse(403, { code: 'FORBIDDEN', error: 'Staff edit permission required.' }, origin);
  }
  if (action === 'delete_unused' && !(isMasterAdmin || hasPerm('staff', 'delete'))) {
    return jsonResponse(403, { code: 'FORBIDDEN', error: 'Staff delete permission required.' }, origin);
  }

  // Rate limit high-sensitivity creation / reset / email actions
  if (RATE_LIMITED_ACTIONS.has(action)) {
    const { error: rateErr } = await callerClient.rpc('check_and_increment_staff_rate_limit', {
      p_action: action,
    });
    if (rateErr) {
      return jsonResponse(429, { code: 'RATE_LIMITED', error: rateErr.message }, origin);
    }
  }

  try {
    if (action === 'create_invite' || action === 'create_with_password') {
      const cleanEmail = isEmail(body.email) ? body.email.trim().toLowerCase() : '';
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
      const roleId = body.roleId;
      const confirmCustomerConversion = Boolean(body.confirmCustomerConversion);
      const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;
      const overrides = Array.isArray(body.overrides) ? body.overrides : [];

      if (!cleanEmail || fullName.length < 2 || fullName.length > 120 || !isUuid(roleId)) {
        return jsonResponse(
          400,
          { code: 'INVALID_INPUT', error: 'Valid name, email, and role ID are required.' },
          origin,
        );
      }

      // 1. Pre-flight RBAC, anti-escalation, duplicate, & customer-conflict check BEFORE auth creation
      const { error: preErr } = await callerClient.rpc('verify_staff_creation_preflight', {
        p_email: cleanEmail,
        p_role_id: roleId,
        p_confirm_customer_conversion: confirmCustomerConversion,
        p_overrides: overrides,
      });
      if (preErr) {
        const code = extractErrorCode(preErr.message);
        const status = code === 'CUSTOMER_ACCOUNT_CONFLICT' || code === 'AUTH_USER_EXISTS' || code === 'STAFF_ALREADY_EXISTS' ? 409 : 403;
        return jsonResponse(status, { code, error: preErr.message }, origin);
      }

      // 2. Auth creation via service-role client
      let createdUserId: string | null = null;
      let tempPassword: string | null = null;

      if (action === 'create_invite') {
        const redirectTo = resolveRedirectUrl(origin, body.redirectTo);
        const { data: invited, error: invErr } = await adminClient.auth.admin.inviteUserByEmail(
          cleanEmail,
          {
            redirectTo,
            data: { full_name: fullName },
          },
        );
        if (invErr || !invited?.user?.id) {
          const msg = invErr?.message || 'Invite failed.';
          const code = extractErrorCode(msg);
          return jsonResponse(code === 'RATE_LIMITED' ? 429 : 400, { code, error: msg }, origin);
        }
        createdUserId = invited.user.id;
      } else {
        const providedPwd = typeof body.temporaryPassword === 'string' ? body.temporaryPassword : '';
        if (providedPwd) {
          if (!isStrongStaffPassword(providedPwd)) {
            return jsonResponse(
              400,
              {
                code: 'INVALID_INPUT',
                error:
                  'Temporary password must be at least 10 characters with uppercase, lowercase, and a number.',
              },
              origin,
            );
          }
          tempPassword = providedPwd;
        } else {
          tempPassword = generateTempPassword(16);
        }
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email: cleanEmail,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (createErr || !created?.user?.id) {
          const msg = createErr?.message || 'Unable to create auth user.';
          const code = extractErrorCode(msg);
          return jsonResponse(400, { code, error: msg }, origin);
        }
        createdUserId = created.user.id;
      }

      // 3. Create staff profile + role + overrides via single source-of-truth SQL RPC; rollback auth user on failure
      const { data: profileResult, error: rpcErr } = await callerClient.rpc('create_staff_profile_record', {
        p_target_user_id: createdUserId,
        p_email: cleanEmail,
        p_full_name: fullName,
        p_phone: phone,
        p_role_id: roleId,
        p_force_reset: true,
        p_confirm_customer_conversion: confirmCustomerConversion,
        p_notes: notes,
        p_overrides: overrides,
        p_mode: action === 'create_invite' ? 'invite_email' : 'temp_password',
      });

      if (rpcErr) {
        // Compensating rollback prevents orphaned auth.users records
        await adminClient.auth.admin.deleteUser(createdUserId).catch(() => null);
        const code = extractErrorCode(rpcErr.message);
        return jsonResponse(400, { code, error: rpcErr.message }, origin);
      }

      let emailSent = false;
      if (action === 'create_with_password' && tempPassword) {
        const staffBaseUrl = resolveRedirectUrl(origin, body.redirectTo) || '';
        const loginUrl = staffBaseUrl ? `${staffBaseUrl.replace(/\/+$/, '')}/login` : '/staff/login';
        const mailRes = await sendStaffCredentialsEmail({
          to: cleanEmail,
          fullName,
          roleName: String((profileResult as Record<string, unknown> | null)?.role_name || 'Staff'),
          temporaryPassword: tempPassword,
          loginUrl,
        });
        emailSent = mailRes.sent;
      }

      return jsonResponse(
        200,
        {
          ok: true,
          staff: profileResult,
          email_sent: emailSent,
          ...(tempPassword ? { temporary_password: tempPassword } : {}),
        },
        origin,
      );
    }

    if (action === 'resend_invite') {
      if (!isUuid(body.userId)) {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Valid userId required.' }, origin);
      }
      const { data: detail, error: detErr } = await callerClient.rpc('list_staff_detail', {
        p_user_id: body.userId,
      });
      if (detErr || !detail?.profile?.email) {
        return jsonResponse(404, { code: 'NOT_FOUND', error: 'Staff member not found.' }, origin);
      }
      if (detail.role?.slug === 'master_admin' && !isMasterAdmin) {
        return jsonResponse(403, { code: 'ESCALATION_DENIED', error: 'Master Admin required.' }, origin);
      }
      const redirectTo = resolveRedirectUrl(origin, body.redirectTo);
      const { error: invErr } = await adminClient.auth.admin.inviteUserByEmail(
        detail.profile.email,
        { redirectTo, data: { full_name: detail.profile.full_name } },
      );
      if (invErr) {
        const code = extractErrorCode(invErr.message);
        return jsonResponse(code === 'RATE_LIMITED' ? 429 : 400, { code, error: invErr.message }, origin);
      }
      await callerClient.rpc('record_activity_log', {
        p_action: 'staff_invite_resent',
        p_resource_type: 'staff',
        p_resource_id: body.userId,
        p_metadata: { email: detail.profile.email },
      });
      return jsonResponse(200, { ok: true }, origin);
    }

    if (action === 'reset_password') {
      if (!isUuid(body.userId)) {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Valid userId required.' }, origin);
      }
      if (body.userId === caller.id) {
        return jsonResponse(403, { code: 'FORBIDDEN', error: 'Cannot force-reset your own session here.' }, origin);
      }
      const { data: detail, error: detErr } = await callerClient.rpc('list_staff_detail', {
        p_user_id: body.userId,
      });
      if (detErr || !detail?.profile?.email) {
        return jsonResponse(404, { code: 'NOT_FOUND', error: 'Staff member not found.' }, origin);
      }
      if (detail.role?.slug === 'master_admin' && !isMasterAdmin) {
        return jsonResponse(403, { code: 'ESCALATION_DENIED', error: 'Master Admin required.' }, origin);
      }

      const mode = body.mode === 'recovery_email' ? 'recovery_email' : 'temp_password';
      if (mode === 'recovery_email') {
        const redirectTo = resolveRedirectUrl(origin, null);
        const { error: recErr } = await adminClient.auth.resetPasswordForEmail(detail.profile.email, {
          redirectTo,
        });
        if (recErr) {
          const code = extractErrorCode(recErr.message);
          return jsonResponse(400, { code, error: recErr.message }, origin);
        }
        await callerClient.rpc('record_activity_log', {
          p_action: 'staff_recovery_email_sent',
          p_resource_type: 'staff',
          p_resource_id: body.userId,
          p_metadata: { email: detail.profile.email },
        });
        return jsonResponse(200, { ok: true, mode: 'recovery_email' }, origin);
      }

      const tempPassword = generateTempPassword(16);
      const { error: updErr } = await adminClient.auth.admin.updateUserById(body.userId, {
        password: tempPassword,
      });
      if (updErr) {
        return jsonResponse(400, { code: 'STAFF_OPERATION_FAILED', error: updErr.message }, origin);
      }
      const { error: markErr } = await callerClient.rpc('mark_staff_password_reset_required', {
        p_user_id: body.userId,
      });
      if (markErr) {
        return jsonResponse(400, { code: extractErrorCode(markErr.message), error: markErr.message }, origin);
      }
      await callerClient.rpc('revoke_staff_sessions', { p_user_id: body.userId });
      await callerClient.rpc('record_activity_log', {
        p_action: 'staff_temp_password_reset',
        p_resource_type: 'staff',
        p_resource_id: body.userId,
        p_metadata: { force_reset: true },
      });

      return jsonResponse(
        200,
        { ok: true, mode: 'temp_password', temporary_password: tempPassword },
        origin,
      );
    }

    if (action === 'set_active') {
      if (!isUuid(body.userId) || typeof body.isActive !== 'boolean') {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'userId and isActive boolean required.' }, origin);
      }
      const reason = typeof body.reason === 'string' ? body.reason : null;
      const { error: rpcErr } = await callerClient.rpc('set_staff_active_status', {
        p_user_id: body.userId,
        p_is_active: body.isActive,
        p_reason: reason,
      });
      if (rpcErr) {
        return jsonResponse(400, { code: extractErrorCode(rpcErr.message), error: rpcErr.message }, origin);
      }

      const banDuration = body.isActive ? 'none' : '876000h';
      await adminClient.auth.admin.updateUserById(body.userId, { ban_duration: banDuration });
      if (!body.isActive) {
        await callerClient.rpc('revoke_staff_sessions', { p_user_id: body.userId });
      }
      return jsonResponse(200, { ok: true, is_active: body.isActive }, origin);
    }

    if (action === 'force_sign_out') {
      if (!isUuid(body.userId)) {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Valid userId required.' }, origin);
      }
      const { data: revoked, error: revErr } = await callerClient.rpc('revoke_staff_sessions', {
        p_user_id: body.userId,
      });
      if (revErr) {
        return jsonResponse(400, { code: extractErrorCode(revErr.message), error: revErr.message }, origin);
      }
      return jsonResponse(200, { ok: true, sessions_revoked: revoked ?? 0 }, origin);
    }

    if (action === 'change_email') {
      if (!isUuid(body.userId) || !isEmail(body.newEmail) || body.confirmEmailChange !== true) {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Valid userId, email, and confirmation required.' }, origin);
      }
      const newEmail = body.newEmail.trim().toLowerCase();
      const { error: authUpdErr } = await adminClient.auth.admin.updateUserById(body.userId, {
        email: newEmail,
        email_confirm: true,
      });
      if (authUpdErr) {
        return jsonResponse(400, { code: extractErrorCode(authUpdErr.message), error: authUpdErr.message }, origin);
      }
      const { error: syncErr } = await callerClient.rpc('update_staff_email_admin', {
        p_user_id: body.userId,
        p_new_email: newEmail,
      });
      if (syncErr) {
        return jsonResponse(400, { code: extractErrorCode(syncErr.message), error: syncErr.message }, origin);
      }
      await callerClient.rpc('revoke_staff_sessions', { p_user_id: body.userId });
      return jsonResponse(200, { ok: true, email: newEmail }, origin);
    }

    if (action === 'delete_unused') {
      if (!isUuid(body.userId) || body.confirmDelete !== true) {
        return jsonResponse(400, { code: 'INVALID_INPUT', error: 'Confirmation required.' }, origin);
      }
      const { error: rpcErr } = await callerClient.rpc('delete_unused_staff_account', {
        p_user_id: body.userId,
      });
      if (rpcErr) {
        return jsonResponse(400, { code: extractErrorCode(rpcErr.message), error: rpcErr.message }, origin);
      }
      const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(body.userId);
      if (delAuthErr) {
        return jsonResponse(400, { code: 'STAFF_OPERATION_FAILED', error: delAuthErr.message }, origin);
      }
      return jsonResponse(200, { ok: true }, origin);
    }

    return jsonResponse(400, { code: 'UNKNOWN_ACTION', error: 'Unsupported action.' }, origin);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse(500, { code: extractErrorCode(msg), error: msg }, origin);
  }
});
