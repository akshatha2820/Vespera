/**
 * RBAC matrix mirroring database/database_setup.sql Section 29.
 * Authoritative enforcement lives in Postgres RLS and SECURITY DEFINER RPCs.
 */

export const ROLES = [
  { slug: 'master_admin', name: 'Master Admin' },
  { slug: 'store_manager', name: 'Store Manager' },
  { slug: 'fulfilment_staff', name: 'Fulfilment Staff' },
  { slug: 'inventory_staff', name: 'Inventory Staff' },
];

export const ALL_RESOURCES = [
  'dashboard',
  'products',
  'categories',
  'suppliers',
  'inventory',
  'pricing',
  'taxes',
  'coupons',
  'orders',
  'customers',
  'staff',
  'banners',
  'shipping_settings',
  'website_settings',
  'notifications',
  'activity_logs',
  'payments',
  'webhooks',
  'invoices',
  'settings_payments',
  'settings_tax',
  'settings_invoice',
  'settings_business',
  'settings_email',
  'settings_shipping',
];

export const ALL_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'manage_settings',
];

export const ROLE_PERMISSION_MATRIX = {
  master_admin: Object.fromEntries(ALL_RESOURCES.map((res) => [res, [...ALL_ACTIONS]])),
  store_manager: {
    dashboard: ['view'],
    products: ['view', 'create', 'edit', 'delete'],
    categories: ['view', 'create', 'edit'],
    suppliers: ['view', 'create', 'edit'],
    inventory: ['view', 'create', 'edit', 'approve'],
    pricing: ['view'],
    coupons: ['view', 'create', 'edit'],
    orders: ['view', 'edit', 'approve', 'export'],
    customers: ['view', 'edit'],
    banners: ['view', 'create', 'edit', 'approve'],
    shipping_settings: ['view'],
    website_settings: ['view'],
    notifications: ['view', 'edit'],
    payments: ['view'],
    invoices: ['view'],
  },
  fulfilment_staff: {
    dashboard: ['view'],
    products: ['view'],
    categories: ['view'],
    inventory: ['view'],
    orders: ['view', 'edit'],
    customers: ['view'],
    notifications: ['view', 'edit'],
  },
  inventory_staff: {
    dashboard: ['view'],
    products: ['view'],
    categories: ['view'],
    suppliers: ['view', 'create'],
    inventory: ['view', 'create', 'edit'],
    notifications: ['view', 'edit'],
  },
};

export function hasRolePermission(roleSlug, resource, action) {
  if (!roleSlug) return false;
  if (roleSlug === 'master_admin') return true;
  const actions = ROLE_PERMISSION_MATRIX[roleSlug]?.[resource];
  return Boolean(actions?.includes(action));
}

export function hasGrantedPermission(grants, roleSlug, resource, action, requiresPasswordReset = false) {
  if (requiresPasswordReset) {
    return resource === 'staff_self_reset' && action === 'edit';
  }
  if (roleSlug === 'master_admin') return true;
  return grants.some((g) => g.resource === resource && g.action === action);
}

/**
 * Validates staff new-password strength before calling Supabase Auth updateUser.
 */
export function validateStaffPasswordStrength(password) {
  const value = String(password || '');
  const checks = {
    minLength: value.length >= 10,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecial: /[^A-Za-z0-9]/.test(value),
  };
  const valid = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber;
  let error = null;
  if (!valid) {
    error =
      'Use at least 10 characters including an uppercase letter, a lowercase letter, and a number.';
  }
  return { valid, checks, error };
}

/**
 * Maps backend/RPC/Auth error codes into plain-language guidance (§6.3).
 */
export function mapStaffError(err) {
  const rawCode = String(err?.code || err?.name || '');
  const rawMsg = String(err?.message || err || '');
  const raw = `${rawCode} ${rawMsg}`.trim();
  if (!raw) return 'Unable to complete this staff action. Please try again.';

  if (raw.includes('CUSTOMER_ACCOUNT_CONFLICT')) {
    return 'This email already belongs to a customer account. Check the confirmation box to grant staff access and log this conversion.';
  }
  if (raw.includes('AUTH_USER_EXISTS') || /already.*registered|already exists/i.test(raw)) {
    return 'An authentication account already exists for this email. Switch to "Link Existing Account (Path C)" to assign their staff role.';
  }
  if (raw.includes('STAFF_ALREADY_EXISTS') || /duplicate key/i.test(raw)) {
    return 'This email is already registered as a Vespera staff account.';
  }
  if (raw.includes('AUTH_USER_NOT_FOUND')) {
    return 'No Supabase Auth user found for that email. Create the user in Supabase Auth (with auto-confirm) first.';
  }
  if (raw.includes('STAFF_HAS_HISTORY')) {
    return 'This account has recorded work history and cannot be permanently deleted. Deactivate it instead.';
  }
  if (raw.includes('ESCALATION_DENIED')) {
    return 'You do not have permission to assign that role or permission level.';
  }
  if (raw.includes('RESET_REQUIRED')) {
    return 'Set and save a new password before clearing the first-login lock.';
  }
  if (raw.includes('LAST_MASTER_ADMIN') || /last active Master Admin/i.test(raw)) {
    return 'The last active Master Admin cannot be deactivated or demoted.';
  }
  if (raw.includes('FORBIDDEN_ORIGIN')) {
    return 'Request origin is not permitted by the manage-staff CORS allowlist.';
  }
  if (/cannot change your own role|cannot deactivate|own active account|force-reset your own/i.test(raw)) {
    return 'You cannot change your own role, deactivate, or delete your own active account.';
  }
  if (raw.includes('RATE_LIMITED') || /rate limit|too many requests|429/i.test(raw)) {
    return 'Too many attempts in a short period. Wait a few minutes and try again.';
  }
  if (raw.includes('EDGE_DELETE_REQUIRES_DEPLOY')) {
    return 'Permanent account deletion requires deploying manage-staff Edge Function. You can deactivate this staff account instead.';
  }
  if (/FunctionsFetchError|Failed to send a request|Failed to fetch|not deployed|404/i.test(raw)) {
    return 'Creation service is unreachable or not deployed yet. Use "Link Existing Account (Path C)" or ask the owner to deploy manage-staff.';
  }
  if (/email rate limit exceeded/i.test(raw)) {
    return 'Supabase default email rate limit reached (~2–4 emails/hr). Turn off "Confirm email" in Supabase Auth → Providers → Email, or deploy manage-staff.';
  }
  if (raw.includes('EMAIL_DELIVERY_FAILED') || /smtp|mailer|email delivery/i.test(raw)) {
    return 'Invite email could not be sent. Check your Custom SMTP provider settings or use Temporary Password / Link Existing Account.';
  }
  if (/password/i.test(raw) && /policy|weak|short|least/i.test(raw)) {
    return 'Password does not meet security policy requirements (at least 10 characters with uppercase, lowercase, and a number).';
  }
  if (/FORBIDDEN|UNAUTHORIZED|permission required|security policy/i.test(raw)) {
    return 'You do not have permission to perform this action.';
  }
  if (/INVALID_INPUT|INVALID_ROLE|NOT_FOUND/i.test(raw)) {
    return raw.replace(/^[A-Z_]+:\s*/, '');
  }
  return 'Unable to complete this operation. Please review the details and try again.';
}

export const DESIGNATED_ADMIN_UID = '8f1382b8-df2c-4a32-a285-cfaad2e16a23';
export const DESIGNATED_ADMIN_EMAIL = 'akshatha2820@gmail.com';

/**
 * Shows the storefront "Admin Panel" switch button strictly when the signed-in
 * user holds an active Master Admin role AND matches the designated owner account.
 * Backend RLS and ProtectedRoute remain authoritative for /admin access.
 */
export function canShowAdminSwitchButton(user, isMasterAdmin) {
  if (!user || !isMasterAdmin) return false;
  const uidMatches = user.id === DESIGNATED_ADMIN_UID;
  const emailMatches =
    typeof user.email === 'string' &&
    user.email.trim().toLowerCase() === DESIGNATED_ADMIN_EMAIL;
  return uidMatches || emailMatches;
}

/**
 * Shows the storefront "Staff Panel" switch button strictly for signed-in
 * operational staff accounts (never guests, customers, or the Master Admin).
 */
export function canShowStaffSwitchButton(user, isStaff, isMasterAdmin) {
  if (!user || !isStaff) return false;
  if (isMasterAdmin || canShowAdminSwitchButton(user, isMasterAdmin)) return false;
  return true;
}
