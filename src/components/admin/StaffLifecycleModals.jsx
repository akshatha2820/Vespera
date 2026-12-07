import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  ALL_ACTIONS,
  hasRolePermission,
  mapStaffError,
  validateStaffPasswordStrength,
} from '@/lib/rbac';
import {
  StaffLinkSchema,
  StaffOverrideSchema,
  StaffProfileEditSchema,
} from '@/lib/schemas';
import {
  changeStaffRole,
  createStaffWithTempPassword,
  deleteUnusedStaffMember,
  forceSignOutStaff,
  getStaffDetail,
  inviteStaffMember,
  linkExistingStaffAccount,
  listAdminRoles,
  probeManageStaffHealth,
  resendStaffInvite,
  resetStaffTempPassword,
  setStaffActiveWithRevoke,
  setUserPermissionOverride,
  updateStaffProfileAdmin,
} from '@/services/commerceService';
import { formatDateTime } from '@/utils/format';
import {
  Badge,
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';

function computeRolePermissionList(role, permissions, rolePermissions) {
  if (!role) return [];
  if (role.slug === 'master_admin') {
    return permissions.map((p) => ({ resource: p.resource, action: p.action }));
  }
  const permById = new Map(permissions.map((p) => [p.id, p]));
  const dbRows = rolePermissions
    .filter((rp) => rp.role_id === role.id)
    .map((rp) => permById.get(rp.permission_id))
    .filter(Boolean)
    .map((p) => ({ resource: p.resource, action: p.action }));

  if (dbRows.length > 0) return dbRows;

  // Fallback for static matrix before DB role_permissions loaded
  return permissions.filter((p) => hasRolePermission(role.slug, p.resource, p.action));
}

function summarizeEffectivePermissions(baseList, overrides = []) {
  const activeMap = new Map(
    baseList.map((p) => [`${p.resource}:${p.action}`, { ...p, source: 'role' }]),
  );
  for (const ov of overrides) {
    const key = `${ov.resource}:${ov.action}`;
    if (ov.granted) {
      activeMap.set(key, { resource: ov.resource, action: ov.action, source: 'override_grant' });
    } else {
      activeMap.delete(key);
    }
  }
  const grouped = {};
  for (const item of activeMap.values()) {
    if (!grouped[item.resource]) grouped[item.resource] = [];
    grouped[item.resource].push(item.action);
  }
  return Object.entries(grouped)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([resource, actions]) => ({ resource, actions }));
}

function generateBrowserTempPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_';
  const all = upper + lower + digits + symbols;
  const pickIndex = (max) => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };
  const chars = [
    upper[pickIndex(upper.length)],
    lower[pickIndex(lower.length)],
    digits[pickIndex(digits.length)],
    symbols[pickIndex(symbols.length)],
  ];
  for (let i = 4; i < length; i += 1) {
    chars.push(all[pickIndex(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = pickIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function OneTimeCredentialsModal({ credentials, onClose }) {
  const [copiedField, setCopiedField] = useState(null);

  useEffect(() => {
    setCopiedField(null);
  }, [credentials]);

  if (!credentials) return null;

  const staffPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/staff/login` : '/staff/login';

  async function handleCopy(text, field) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
    } catch {
      setCopiedField(null);
    }
  }

  const fullSummary = [
    `Hello ${credentials.fullName || 'Team Member'},`,
    '',
    `Your Vespera Staff Portal account is ready (${credentials.roleName}).`,
    `Sign-In URL: ${staffPortalUrl}`,
    `Email: ${credentials.email}`,
    `Temporary Password: ${credentials.temporaryPassword}`,
    '',
    'For security, you will be required to change this temporary password immediately on first sign-in.',
  ].join('\n');

  const mailtoHref = `mailto:${encodeURIComponent(credentials.email)}?subject=${encodeURIComponent(
    'Your Vespera Staff Portal Login Credentials',
  )}&body=${encodeURIComponent(fullSummary)}`;

  return (
    <Modal
      open={Boolean(credentials)}
      onClose={onClose}
      title="One-Time Staff Credentials"
      subtitle="Shown only once — never saved or retrievable after closing."
      maxWidth="max-w-lg"
      footer={
        <Button variant="primary" onClick={onClose}>
          I Saved These Credentials — Close
        </Button>
      }
    >
      <div className="space-y-4">
        {credentials.emailSent ? (
          <div
            role="status"
            className="rounded-sm border border-semantic-success/40 bg-semantic-success/10 p-3.5 text-xs text-ink space-y-1"
          >
            <p className="font-semibold">Credentials Emailed Automatically</p>
            <p className="text-ink-muted">
              A welcome email with sign-in instructions and the temporary password was sent to{' '}
              <strong>{credentials.email}</strong>.
            </p>
          </div>
        ) : (
          <div
            role="alert"
            className="rounded-sm border border-semantic-warning/50 bg-semantic-warning/10 p-3.5 text-xs text-ink space-y-1"
          >
            <p className="font-semibold">Send Temporary Password by Email (Shown Only Once)</p>
            <p className="text-ink-muted">
              Click <strong>Send via Email App</strong> below to email{' '}
              <strong>{credentials.fullName}</strong> ({credentials.email}), or copy these
              credentials. Once you close this dialog, the password is cleared from memory.
            </p>
          </div>
        )}

        {credentials.needsEmailConfirm && (
          <div
            role="alert"
            className="rounded-sm border border-semantic-warning/50 bg-ivory-secondary p-3 text-xs text-ink"
          >
            <strong>Email verification pending:</strong> Supabase “Confirm email” is enabled, so ask{' '}
            <strong>{credentials.email}</strong> to click the confirmation email before signing in
            with their temporary password (or turn off Confirm email in Supabase Auth).
          </div>
        )}

        <div className="rounded-sm border border-champagne bg-ivory-secondary p-4 space-y-3 text-xs">
          <div>
            <p className="text-taupe uppercase">Staff Sign-In URL</p>
            <p className="font-mono text-ink mt-0.5 break-all">{staffPortalUrl}</p>
          </div>
          <div>
            <p className="text-taupe uppercase">Email ({credentials.roleName})</p>
            <p className="font-mono text-ink mt-0.5">{credentials.email}</p>
          </div>
          <div>
            <p className="text-taupe uppercase">Temporary Password</p>
            <div className="mt-1 flex items-center justify-between gap-2 rounded-xs border border-champagne bg-white px-3 py-2">
              <code className="font-mono text-sm font-semibold text-ink select-all">
                {credentials.temporaryPassword}
              </code>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleCopy(credentials.temporaryPassword, 'password')}
              >
                {copiedField === 'password' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={mailtoHref}
            className="inline-flex items-center justify-center gap-2 rounded-sm bg-espresso px-3.5 py-2 text-xs font-medium text-ivory hover:bg-espresso-hover transition-colors"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Send via Email App
          </a>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleCopy(fullSummary, 'summary')}
          >
            {copiedField === 'summary' ? 'Copied full sign-in instructions' : 'Copy Full Sign-In Instructions'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AddStaffModal({
  open,
  onClose,
  roles = [],
  rolesLoading = false,
  rolesError = null,
  onRetryRoles,
  permissions = [],
  rolePermissions = [],
  onCreated,
  onCredentialsIssued,
}) {
  const { isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();
  const [fallbackRoles, setFallbackRoles] = useState([]);
  const [fetchingFallbackRoles, setFetchingFallbackRoles] = useState(false);
  const [fallbackRolesError, setFallbackRolesError] = useState(null);
  const [edgeHealth, setEdgeHealth] = useState(null);
  const [showAdvancedOverrides, setShowAdvancedOverrides] = useState(false);

  const effectiveRoles = roles.length > 0 ? roles : fallbackRoles;

  useEffect(() => {
    if (!open || typeof probeManageStaffHealth !== 'function') return;
    let active = true;
    Promise.resolve(probeManageStaffHealth())
      .then((res) => {
        if (active && res && typeof res.deployed === 'boolean') {
          setEdgeHealth(res);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || roles.length > 0 || typeof listAdminRoles !== 'function') return;
    let active = true;
    setFetchingFallbackRoles(true);
    setFallbackRolesError(null);
    Promise.resolve(listAdminRoles())
      .then((rows) => {
        if (active && Array.isArray(rows)) {
          setFallbackRoles(rows);
        }
      })
      .catch((err) => {
        if (active) {
          setFallbackRolesError(mapStaffError(err));
        }
      })
      .finally(() => {
        if (active) setFetchingFallbackRoles(false);
      });
    return () => {
      active = false;
    };
  }, [open, roles.length]);

  const assignableRoles = useMemo(
    () =>
      effectiveRoles.filter((r) => {
        if (isMasterAdmin) return true;
        if (r.slug === 'master_admin') return false;
        const rpList = computeRolePermissionList(r, permissions, rolePermissions);
        return rpList.every((p) => can(p.resource, p.action));
      }),
    [effectiveRoles, permissions, rolePermissions, isMasterAdmin, can],
  );

  const defaultRoleId = useMemo(() => {
    const preferred = assignableRoles.find((r) => r.slug === 'store_manager') ?? assignableRoles[0];
    return preferred?.id ?? '';
  }, [assignableRoles]);

  const [pathTab, setPathTab] = useState('temp_password'); // 'temp_password' | 'invite' | 'link'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleId, setRoleId] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateBrowserTempPassword());
  const [showTempPassword, setShowTempPassword] = useState(true);
  const [notes, setNotes] = useState('');
  const [forceReset, setForceReset] = useState(true);
  const [customerConflict, setCustomerConflict] = useState(false);
  const [confirmConversion, setConfirmConversion] = useState(false);

  const [overrides, setOverrides] = useState([]);
  const [ovResource, setOvResource] = useState('orders');
  const [ovAction, setOvAction] = useState('view');
  const [ovGranted, setOvGranted] = useState('true');
  const [ovReason, setOvReason] = useState('');
  const [ovExpiresAt, setOvExpiresAt] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    if (open) {
      setPathTab('temp_password');
      setFullName('');
      setEmail('');
      setPhone('');
      setTempPassword(generateBrowserTempPassword());
      setShowTempPassword(true);
      setNotes('');
      setForceReset(true);
      setCustomerConflict(false);
      setConfirmConversion(false);
      setOverrides([]);
      setOvReason('');
      setOvExpiresAt('');
      setFormError(null);
      setShowAdvancedOverrides(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!roleId || !assignableRoles.some((r) => r.id === roleId)) {
      setRoleId(defaultRoleId);
    }
  }, [open, defaultRoleId, assignableRoles, roleId]);

  const selectedRole = useMemo(
    () => assignableRoles.find((r) => r.id === roleId) ?? null,
    [assignableRoles, roleId],
  );

  const effectivePreview = useMemo(() => {
    const base = computeRolePermissionList(selectedRole, permissions, rolePermissions);
    return summarizeEffectivePermissions(base, overrides);
  }, [selectedRole, permissions, rolePermissions, overrides]);

  const resourceChoices = useMemo(() => {
    const unique = [...new Set(permissions.map((p) => p.resource))].sort();
    return unique.length > 0 ? unique : ['orders', 'inventory', 'products', 'customers'];
  }, [permissions]);

  function handleAddOverrideRow() {
    setFormError(null);
    const parsed = StaffOverrideSchema.safeParse({
      resource: ovResource,
      action: ovAction,
      granted: ovGranted === 'true',
      reason: ovReason,
      expires_at: ovExpiresAt,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check permission override inputs.');
      return;
    }
    if (!isMasterAdmin && !can(ovResource, ovAction)) {
      setFormError('You cannot grant an override permission that you do not hold yourself.');
      return;
    }
    setOverrides((prev) => [
      ...prev.filter((o) => !(o.resource === ovResource && o.action === ovAction)),
      {
        resource: ovResource,
        action: ovAction,
        granted: ovGranted === 'true',
        reason: ovReason.trim(),
        expires_at: ovExpiresAt ? new Date(ovExpiresAt).toISOString() : null,
      },
    ]);
    setOvReason('');
    setOvExpiresAt('');
  }

  async function handleSubmit(e) {
    e?.preventDefault?.();
    setFormError(null);

    const parsed = StaffLinkSchema.safeParse({
      full_name: fullName,
      email,
      phone: phone || '',
      role_id: roleId,
      notes: notes || '',
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check staff details and try again.');
      return;
    }

    if (customerConflict && !confirmConversion) {
      setFormError('Check the confirmation box below to convert this customer account to staff.');
      return;
    }

    if (pathTab === 'temp_password') {
      const pwdCheck = validateStaffPasswordStrength(tempPassword);
      if (!pwdCheck.valid) {
        setFormError(pwdCheck.error);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        email: parsed.data.email,
        fullName: parsed.data.full_name,
        phone: parsed.data.phone || null,
        roleId: parsed.data.role_id,
        temporaryPassword: tempPassword,
        forceReset,
        confirmCustomerConversion: confirmConversion,
        notes: parsed.data.notes || null,
        overrides,
      };

      if (pathTab === 'invite') {
        await inviteStaffMember(payload);
        pushToast(`Invitation email sent to ${parsed.data.email}.`, 'success');
        await onCreated?.();
        onClose();
      } else if (pathTab === 'temp_password') {
        const res = await createStaffWithTempPassword(payload);
        pushToast(`Staff account created for ${parsed.data.email}.`, 'success');
        await onCreated?.();
        onClose();
        if (res?.temporary_password) {
          onCredentialsIssued?.({
            email: parsed.data.email,
            fullName: parsed.data.full_name,
            roleName: selectedRole?.name || 'Staff',
            temporaryPassword: res.temporary_password,
            emailSent: Boolean(res.email_sent),
            needsEmailConfirm: Boolean(res.needs_email_confirm),
          });
        }
      } else {
        await linkExistingStaffAccount(payload);
        pushToast(`Staff access linked for ${parsed.data.email}.`, 'success');
        await onCreated?.();
        onClose();
      }
    } catch (err) {
      const raw = String(err?.message || '');
      if (raw.includes('CUSTOMER_ACCOUNT_CONFLICT')) {
        setCustomerConflict(true);
      }
      setFormError(mapStaffError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const canSetOverrides = isMasterAdmin || can('staff_overrides', 'edit');
  const submitLabel =
    pathTab === 'invite'
      ? 'Send Invite Email'
      : pathTab === 'temp_password'
        ? 'Create With Temp Password'
        : 'Link Staff Account';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Staff Account"
      subtitle="Create or link a staff login and assign a role."
      maxWidth="max-w-3xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            variant="primary"
            loading={submitting}
            disabled={assignableRoles.length === 0}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div role="tablist" aria-label="Staff creation method" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={pathTab === 'invite'}
            onClick={() => {
              setPathTab('invite');
              setFormError(null);
            }}
            className={`rounded-sm border px-3 py-2.5 text-left text-xs transition-colors ${
              pathTab === 'invite'
                ? 'border-espresso bg-espresso text-ivory'
                : 'border-champagne bg-white text-ink hover:bg-ivory-secondary'
            }`}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Send Invite Email
            </span>
            <span className={`block mt-0.5 ${pathTab === 'invite' ? 'text-champagne' : 'text-ink-muted'}`}>
              Email link (needs SMTP)
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pathTab === 'temp_password'}
            onClick={() => {
              setPathTab('temp_password');
              setFormError(null);
            }}
            className={`rounded-sm border px-3 py-2.5 text-left text-xs transition-colors ${
              pathTab === 'temp_password'
                ? 'border-espresso bg-espresso text-ivory'
                : 'border-champagne bg-white text-ink hover:bg-ivory-secondary'
            }`}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Temporary Password
            </span>
            <span className={`block mt-0.5 ${pathTab === 'temp_password' ? 'text-champagne' : 'text-ink-muted'}`}>
              One-click create &amp; share
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pathTab === 'link'}
            onClick={() => {
              setPathTab('link');
              setFormError(null);
            }}
            className={`rounded-sm border px-3 py-2.5 text-left text-xs transition-colors ${
              pathTab === 'link'
                ? 'border-espresso bg-espresso text-ivory'
                : 'border-champagne bg-white text-ink hover:bg-ivory-secondary'
            }`}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Link Existing Account
            </span>
            <span className={`block mt-0.5 ${pathTab === 'link' ? 'text-champagne' : 'text-ink-muted'}`}>
              Works immediately
            </span>
          </button>
        </div>

        <form id="add-staff-link-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="rounded-sm border border-champagne bg-ivory-secondary p-3.5 text-xs text-ink space-y-1">
            {pathTab === 'invite' && (
              <>
                <p className="font-semibold">Invite by Email (Requires Edge Function + Custom SMTP)</p>
                <p className="text-ink-muted">
                  Sends an official Supabase invitation email so the staff member sets their own password at <code>/staff</code>.
                </p>
              </>
            )}
            {pathTab === 'temp_password' && (
              <>
                <p className="font-semibold">Create With Temporary Password</p>
                <p className="text-ink-muted">
                  Set or generate a temporary password below, save, and email the credentials to the staff member. They will be required to change it immediately on first login at <code>/staff/login</code>.
                </p>
              </>
            )}
            {pathTab === 'link' && (
              <>
                <p className="font-semibold">Link Existing Supabase Auth User</p>
                <p className="text-ink-muted">
                  1. Add the user in <strong>Supabase Dashboard → Authentication → Users → Add user</strong> (check <strong>Auto Confirm User</strong>). 2. Enter that same email and choose their role below. 3. Staff signs in at <code>/staff/login</code>.
                </p>
              </>
            )}
            {edgeHealth && !edgeHealth.deployed && pathTab === 'invite' && (
              <p className="mt-2 rounded-xs border border-semantic-warning/50 bg-semantic-warning/10 p-2 text-ink">
                <strong>Not deployed yet (404):</strong> Email invites require deploying{' '}
                <code>manage-staff</code> via CLI + Custom SMTP. Use <strong>Temporary Password</strong> instead.
              </p>
            )}
          </div>

            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-3 text-xs text-semantic-error"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Name"
                required
                placeholder="e.g., Meera Nair"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                label="Auth Account Email"
                type="email"
                required
                placeholder="meera@vesperascent.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setCustomerConflict(false);
                  setConfirmConversion(false);
                }}
              />
              <Input
                label="Mobile Number (Optional)"
                type="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Select
                label="Assigned Role"
                required
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
              >
                <option value="" disabled>
                  {rolesLoading || fetchingFallbackRoles
                    ? 'Loading roles…'
                    : assignableRoles.length === 0
                      ? 'No assignable roles available'
                      : 'Select a staff role…'}
                </option>
                {assignableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>

            {pathTab === 'temp_password' && (
              <div className="space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <div className="relative flex-1">
                    <Input
                      label="Temporary Password (Required for First Sign-In)"
                      type={showTempPassword ? 'text' : 'password'}
                      required
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="At least 10 chars with upper, lower & number"
                      helperText="Share via email after saving. Staff must set a new personal password immediately upon signing in."
                    />
                    <button
                      type="button"
                      aria-label={showTempPassword ? 'Hide temporary password' : 'Show temporary password'}
                      onClick={() => setShowTempPassword((prev) => !prev)}
                      className="absolute right-3 top-9 text-ink-muted hover:text-ink"
                    >
                      {showTempPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setTempPassword(generateBrowserTempPassword())}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate
                  </Button>
                </div>
              </div>
            )}

            {!rolesLoading && !fetchingFallbackRoles && assignableRoles.length === 0 && (
              <div
                role="alert"
                className="rounded-sm border border-semantic-warning/50 bg-semantic-warning/10 p-3 text-xs text-ink space-y-2"
              >
                <p className="font-semibold">No staff roles loaded for assignment.</p>
                <p className="text-ink-muted">
                  {rolesError || fallbackRolesError
                    ? rolesError || fallbackRolesError
                    : effectiveRoles.length === 0
                      ? 'No rows were returned from public.admin_roles. Verify database_setup.sql Sections 29 & 44 have been run and your active staff profile can read admin_roles.'
                      : 'None of the available roles fall within your current staff permissions.'}
                </p>
                {onRetryRoles && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void onRetryRoles()}
                  >
                    Retry Loading Roles
                  </Button>
                )}
              </div>
            )}

            <Textarea
              label="Onboarding Note (Optional)"
              rows={2}
              placeholder="Team / shift / onboarding note recorded in audit log"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            {pathTab === 'link' && (
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceReset}
                  onChange={(e) => setForceReset(e.target.checked)}
                  className="h-4 w-4 rounded-xs border-sand accent-espresso"
                />
                <span>Require password change on first sign-in at <code>/staff</code> (recommended)</span>
              </label>
            )}

            {customerConflict && (
              <div className="rounded-sm border border-semantic-warning/50 bg-semantic-warning/10 p-3.5 space-y-2 text-xs">
                <div className="flex items-start gap-2 font-semibold text-ink">
                  <ShieldAlert className="h-4 w-4 text-semantic-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Existing Customer Account Detected</span>
                </div>
                <p className="text-ink-muted">
                  Staff should normally use dedicated company accounts rather than personal shopper accounts. Confirm only if you intentionally want to grant staff access to this email.
                </p>
                <label className="flex items-center gap-2 font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmConversion}
                    onChange={(e) => setConfirmConversion(e.target.checked)}
                    className="h-4 w-4 rounded-xs border-sand accent-espresso"
                  />
                  <span>I confirm converting this existing customer account into a staff account (logged).</span>
                </label>
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvancedOverrides((prev) => !prev)}
                className="text-xs font-medium text-espresso underline underline-offset-4 hover:text-ink"
              >
                {showAdvancedOverrides
                  ? 'Hide Role Permissions & Custom Overrides'
                  : `Optional: View Role Permissions & Custom Overrides (${overrides.length} added)`}
              </button>
            </div>

            {showAdvancedOverrides && canSetOverrides && (
              <div className="rounded-sm border border-champagne bg-white p-3.5 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-taupe">
                  Optional Initial Permission Overrides
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Select
                    aria-label="Override resource"
                    value={ovResource}
                    onChange={(e) => setOvResource(e.target.value)}
                  >
                    {resourceChoices.map((res) => (
                      <option key={res} value={res}>
                        {res}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Override action"
                    value={ovAction}
                    onChange={(e) => setOvAction(e.target.value)}
                  >
                    {ALL_ACTIONS.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Grant or revoke"
                    value={ovGranted}
                    onChange={(e) => setOvGranted(e.target.value)}
                  >
                    <option value="true">Grant</option>
                    <option value="false">Revoke</option>
                  </Select>
                  <Input
                    aria-label="Override expiry"
                    type="datetime-local"
                    value={ovExpiresAt}
                    onChange={(e) => setOvExpiresAt(e.target.value)}
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    aria-label="Override reason"
                    placeholder="Reason for override (required to add)"
                    value={ovReason}
                    onChange={(e) => setOvReason(e.target.value)}
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={handleAddOverrideRow}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Override
                  </Button>
                </div>
                {overrides.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {overrides.map((ov) => (
                      <span
                        key={`${ov.resource}:${ov.action}`}
                        className="inline-flex items-center gap-1.5 rounded-pill border border-champagne bg-ivory-secondary px-2.5 py-1 text-xs"
                      >
                        <Badge tone={ov.granted ? 'success' : 'error'}>
                          {ov.granted ? 'Allow' : 'Deny'}
                        </Badge>
                        <span>
                          {ov.resource}:{ov.action}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove override ${ov.resource} ${ov.action}`}
                          onClick={() =>
                            setOverrides((prev) =>
                              prev.filter((x) => !(x.resource === ov.resource && x.action === ov.action)),
                            )
                          }
                          className="text-ink-muted hover:text-semantic-error"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showAdvancedOverrides && (
              <div className="rounded-sm border border-champagne bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-taupe">
                    Effective Permissions Preview ({selectedRole?.name || 'No role'})
                  </p>
                  <span className="text-xs text-ink-muted">{effectivePreview.length} resources</span>
                </div>
                {effectivePreview.length === 0 ? (
                  <p className="text-xs text-ink-muted">No permissions assigned to this role yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto text-xs">
                    {effectivePreview.map((item) => (
                      <div key={item.resource} className="rounded-xs bg-ivory-secondary px-2.5 py-1.5">
                        <span className="font-medium capitalize text-ink">
                          {item.resource.replace(/_/g, ' ')}:
                        </span>{' '}
                        <span className="text-ink-muted">{item.actions.join(', ')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>
      </div>
    </Modal>
  );
}

export function StaffDetailModal({
  open,
  userId,
  onClose,
  roles,
  permissions,
  onUpdated,
  onCredentialsIssued,
}) {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [pendingRoleId, setPendingRoleId] = useState('');
  const [confirmRoleOpen, setConfirmRoleOpen] = useState(false);
  const [confirmActiveOpen, setConfirmActiveOpen] = useState(false);
  const [confirmEdgeAction, setConfirmEdgeAction] = useState(null); // 'reset_password' | 'force_sign_out' | 'delete_unused'
  const [statusReason, setStatusReason] = useState('');
  const [changingAccess, setChangingAccess] = useState(false);

  const [ovResource, setOvResource] = useState('orders');
  const [ovAction, setOvAction] = useState('view');
  const [ovGranted, setOvGranted] = useState('true');
  const [ovExpiresAt, setOvExpiresAt] = useState('');
  const [ovReason, setOvReason] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!open || !userId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getStaffDetail(userId);
      setDetail(data);
      setEditName(data?.profile?.full_name || '');
      setEditPhone(data?.profile?.phone || '');
      setPendingRoleId(data?.role?.id || '');
      setStatusReason('');
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [open, userId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const resourceChoices = useMemo(() => {
    const unique = [...new Set(permissions.map((p) => p.resource))].sort();
    return unique.length > 0 ? unique : ['orders', 'inventory', 'products', 'customers'];
  }, [permissions]);

  const isSelf = detail?.profile?.id === user?.id;
  const targetIsMaster = detail?.role?.slug === 'master_admin';
  const canEditStaff = can('staff', 'edit') && (!targetIsMaster || isMasterAdmin);
  const canEditOverrides = isMasterAdmin || can('staff_overrides', 'edit');

  async function handleSaveProfile(e) {
    e.preventDefault();
    const parsed = StaffProfileEditSchema.safeParse({
      full_name: editName,
      phone: editPhone || '',
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check profile inputs.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateStaffProfileAdmin(userId, {
        fullName: parsed.data.full_name,
        phone: parsed.data.phone || null,
      });
      pushToast('Staff profile updated.', 'success');
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleConfirmRoleChange() {
    setChangingAccess(true);
    try {
      await changeStaffRole(userId, pendingRoleId);
      pushToast('Staff role updated and audited.', 'success');
      setConfirmRoleOpen(false);
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setChangingAccess(false);
    }
  }

  async function handleConfirmActiveToggle() {
    if (!detail) return;
    setChangingAccess(true);
    try {
      await setStaffActiveWithRevoke(userId, !detail.profile.is_active, statusReason);
      pushToast(
        detail.profile.is_active
          ? 'Staff account deactivated and active sessions revoked.'
          : 'Staff account reactivated.',
        'success',
      );
      setConfirmActiveOpen(false);
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setChangingAccess(false);
    }
  }

  async function handleResendInvite() {
    setChangingAccess(true);
    try {
      await resendStaffInvite(userId);
      pushToast(`Invitation resent to ${detail?.profile?.email}.`, 'success');
      await loadDetail();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setChangingAccess(false);
    }
  }

  async function handleConfirmEdgeAction() {
    if (!detail || !confirmEdgeAction) return;
    setChangingAccess(true);
    try {
      if (confirmEdgeAction === 'reset_password') {
        const res = await resetStaffTempPassword(userId, 'temp_password');
        pushToast(
          res?.edgeFallback
            ? `Password reset email sent to ${res.email || detail.profile.email}; sessions revoked and reset enforced on next sign-in.`
            : 'New one-time temporary password issued; sessions revoked.',
          'success',
        );
        setConfirmEdgeAction(null);
        await Promise.all([loadDetail(), onUpdated?.()]);
        if (res?.temporary_password) {
          onCredentialsIssued?.({
            email: detail.profile.email,
            fullName: detail.profile.full_name,
            roleName: detail.role.name,
            temporaryPassword: res.temporary_password,
          });
        }
      } else if (confirmEdgeAction === 'force_sign_out') {
        const res = await forceSignOutStaff(userId);
        pushToast(`Signed out active sessions (${res?.sessions_revoked ?? 0}).`, 'success');
        setConfirmEdgeAction(null);
        await loadDetail();
      } else if (confirmEdgeAction === 'delete_unused') {
        await deleteUnusedStaffMember(userId);
        pushToast('Unused staff account removed permanently.', 'success');
        setConfirmEdgeAction(null);
        await onUpdated?.();
        onClose();
      }
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
      setConfirmEdgeAction(null);
    } finally {
      setChangingAccess(false);
    }
  }

  async function handleSaveOverride(e) {
    e.preventDefault();
    const parsed = StaffOverrideSchema.safeParse({
      resource: ovResource,
      action: ovAction,
      granted: ovGranted === 'true',
      reason: ovReason,
      expires_at: ovExpiresAt,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check override fields.', 'error');
      return;
    }
    setSavingOverride(true);
    try {
      await setUserPermissionOverride({
        userId,
        resource: parsed.data.resource,
        action: parsed.data.action,
        granted: parsed.data.granted,
        expiresAt: parsed.data.expires_at ? new Date(parsed.data.expires_at).toISOString() : null,
        reason: parsed.data.reason,
      });
      pushToast('Permission override saved and audited.', 'success');
      setOvReason('');
      setOvExpiresAt('');
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleRemoveOverride(ov) {
    setSavingOverride(true);
    try {
      await setUserPermissionOverride({
        userId,
        resource: ov.resource,
        action: ov.action,
        granted: null,
        expiresAt: null,
        reason: 'Override cleared by admin',
      });
      pushToast('Permission override removed.', 'success');
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingOverride(false);
    }
  }

  const groupedEffective = useMemo(() => {
    const list = detail?.effective_permissions ?? [];
    return summarizeEffectivePermissions(list, []);
  }, [detail]);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={detail?.profile?.full_name || 'Staff Account Detail'}
        subtitle={detail?.profile?.email || ''}
        maxWidth="max-w-4xl"
        footer={
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        }
      >
        {loading ? (
          <div className="py-10 text-center text-sm text-ink-muted" aria-busy="true">
            Loading staff details…
          </div>
        ) : error ? (
          <div className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-4 space-y-3 text-xs text-semantic-error">
            <p>{error}</p>
            <Button size="sm" variant="secondary" onClick={() => void loadDetail()}>
              Retry
            </Button>
          </div>
        ) : detail ? (
          <div className="space-y-6">
            {/* Status summary */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-champagne bg-ivory-secondary p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="espresso">{detail.role.name}</Badge>
                <Badge tone={detail.profile.is_active ? 'success' : 'error'}>
                  {detail.profile.is_active ? 'Active' : 'Inactive'}
                </Badge>
                {detail.profile.requires_password_reset && (
                  <Badge tone="warning">Password Reset Pending</Badge>
                )}
              </div>
              <div className="text-xs text-ink-muted space-x-4">
                <span>Created: {formatDateTime(detail.profile.created_at)}</span>
                <span>Last seen: {formatDateTime(detail.profile.last_seen_at)}</span>
              </div>
            </div>

            {/* Profile & Access actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <form
                onSubmit={handleSaveProfile}
                className="rounded-sm border border-champagne bg-white p-4 space-y-3"
              >
                <h3 className="font-serif text-lg font-semibold text-ink">Profile Details</h3>
                <Input
                  label="Full Name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={!canEditStaff}
                  required
                />
                <Input
                  label="Mobile Phone"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  disabled={!canEditStaff}
                  placeholder="+91 98765 43210"
                />
                {canEditStaff && (
                  <Button type="submit" size="sm" loading={savingProfile}>
                    Save Profile
                  </Button>
                )}
              </form>

              <div className="rounded-sm border border-champagne bg-white p-4 space-y-4">
                <h3 className="font-serif text-lg font-semibold text-ink">Role &amp; Account Access</h3>
                <div className="space-y-2">
                  <Select
                    label="Assigned Role"
                    value={pendingRoleId}
                    onChange={(e) => setPendingRoleId(e.target.value)}
                    disabled={!canEditStaff || isSelf}
                  >
                    {roles
                      .filter((r) => isMasterAdmin || r.slug !== 'master_admin')
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </Select>
                  {canEditStaff && !isSelf && pendingRoleId !== detail.role.id && (
                    <Button size="sm" onClick={() => setConfirmRoleOpen(true)}>
                      Apply Role Change
                    </Button>
                  )}
                </div>

                {canEditStaff && !isSelf && (
                  <div className="border-t border-champagne pt-3 space-y-2">
                    <Input
                      label="Access Change Reason (Optional)"
                      placeholder="e.g., Role concluded / temporary leave"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant={detail.profile.is_active ? 'danger' : 'primary'}
                      onClick={() => setConfirmActiveOpen(true)}
                    >
                      {detail.profile.is_active ? 'Deactivate Staff Account' : 'Reactivate Staff Account'}
                    </Button>
                  </div>
                )}

                {canEditStaff && !isSelf && (
                  <div className="border-t border-champagne pt-3 space-y-2">
                    <p className="text-xs font-medium text-taupe uppercase">
                      Security &amp; Session Controls
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={changingAccess}
                        onClick={() => setConfirmEdgeAction('reset_password')}
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Reset Password
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={changingAccess}
                        onClick={() => void handleResendInvite()}
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        Resend Invite
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={changingAccess}
                        onClick={() => setConfirmEdgeAction('force_sign_out')}
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        Force Sign-Out
                      </Button>
                      {(isMasterAdmin || can('staff', 'delete')) && !targetIsMaster && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={changingAccess}
                          onClick={() => setConfirmEdgeAction('delete_unused')}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete Unused
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Individual permission overrides */}
            <div className="rounded-sm border border-champagne bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Individual Permission Overrides
                </h3>
                <span className="text-xs text-ink-muted">
                  {(detail.overrides ?? []).length} configured
                </span>
              </div>

              {(detail.overrides ?? []).length > 0 ? (
                <div className="space-y-2">
                  {detail.overrides.map((ov) => (
                    <div
                      key={`${ov.resource}:${ov.action}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-champagne bg-ivory-secondary px-3 py-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge tone={ov.granted ? 'success' : 'error'}>
                            {ov.granted ? 'Granted' : 'Denied'}
                          </Badge>
                          <span className="font-medium text-ink">
                            {ov.resource}:{ov.action}
                          </span>
                          {ov.expires_at && (
                            <span className="text-ink-muted">
                              Expires: {formatDateTime(ov.expires_at)}
                            </span>
                          )}
                        </div>
                        <p className="text-ink-muted">Reason: {ov.reason}</p>
                      </div>
                      {canEditOverrides && !isSelf && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={savingOverride}
                          onClick={() => void handleRemoveOverride(ov)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">
                  No individual overrides set; role matrix governs all permissions.
                </p>
              )}

              {canEditOverrides && !isSelf && (
                <form onSubmit={handleSaveOverride} className="border-t border-champagne pt-3 space-y-2">
                  <p className="text-xs font-semibold text-taupe uppercase">Add or Update Override</p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Select
                      aria-label="Detail override resource"
                      value={ovResource}
                      onChange={(e) => setOvResource(e.target.value)}
                    >
                      {resourceChoices.map((res) => (
                        <option key={res} value={res}>
                          {res}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label="Detail override action"
                      value={ovAction}
                      onChange={(e) => setOvAction(e.target.value)}
                    >
                      {ALL_ACTIONS.map((act) => (
                        <option key={act} value={act}>
                          {act}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label="Detail override allow or deny"
                      value={ovGranted}
                      onChange={(e) => setOvGranted(e.target.value)}
                    >
                      <option value="true">Grant Permission</option>
                      <option value="false">Revoke Permission</option>
                    </Select>
                    <Input
                      aria-label="Detail override expiry"
                      type="datetime-local"
                      value={ovExpiresAt}
                      onChange={(e) => setOvExpiresAt(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      aria-label="Detail override reason"
                      placeholder="Audit reason (required)"
                      value={ovReason}
                      onChange={(e) => setOvReason(e.target.value)}
                      required
                    />
                    <Button type="submit" size="sm" loading={savingOverride}>
                      Save Override
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Effective Permissions Summary */}
            <div className="rounded-sm border border-champagne bg-white p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">Effective Permissions</h3>
                <CheckCircle2 className="h-4 w-4 text-semantic-success" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {groupedEffective.map((item) => (
                  <div key={item.resource} className="rounded-xs bg-ivory-secondary px-2.5 py-1.5">
                    <span className="font-medium capitalize text-ink">
                      {item.resource.replace(/_/g, ' ')}:
                    </span>{' '}
                    <span className="text-ink-muted">{item.actions.join(', ')}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Activity Log */}
            <div className="rounded-sm border border-champagne bg-white p-4 space-y-2">
              <h3 className="font-serif text-lg font-semibold text-ink">Recent Staff Activity</h3>
              {(detail.recent_activity ?? []).length === 0 ? (
                <p className="text-xs text-ink-muted">No recorded activity for this account yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-champagne text-xs">
                  {detail.recent_activity.map((ev) => (
                    <div key={ev.id} className="py-2 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-medium text-ink">{ev.action}</span>{' '}
                        <span className="text-ink-muted">({ev.resource_type})</span>
                      </div>
                      <span className="text-ink-muted shrink-0">{formatDateTime(ev.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Select a staff member to inspect.</span>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmRoleOpen}
        onClose={() => setConfirmRoleOpen(false)}
        onConfirm={() => void handleConfirmRoleChange()}
        loading={changingAccess}
        tone="primary"
        title="Confirm Role Change"
        confirmLabel="Change Role"
        message={`Change ${detail?.profile?.email}'s role to ${
          roles.find((r) => r.id === pendingRoleId)?.name || 'selected role'
        }? Permissions update on their next request and this action is logged.`}
      />

      <ConfirmDialog
        open={confirmActiveOpen}
        onClose={() => setConfirmActiveOpen(false)}
        onConfirm={() => void handleConfirmActiveToggle()}
        loading={changingAccess}
        tone={detail?.profile?.is_active ? 'danger' : 'primary'}
        title={detail?.profile?.is_active ? 'Deactivate Staff Account' : 'Reactivate Staff Account'}
        confirmLabel={detail?.profile?.is_active ? 'Deactivate' : 'Reactivate'}
        message={
          detail?.profile?.is_active
            ? `Deactivate ${detail?.profile?.email}? All PostgreSQL permissions are blocked immediately and active sessions will be revoked.`
            : `Reactivate ${detail?.profile?.email}? They will regain access matching their assigned role.`
        }
      />

      <ConfirmDialog
        open={Boolean(confirmEdgeAction)}
        onClose={() => setConfirmEdgeAction(null)}
        onConfirm={() => void handleConfirmEdgeAction()}
        loading={changingAccess}
        tone={confirmEdgeAction === 'delete_unused' ? 'danger' : 'primary'}
        title={
          confirmEdgeAction === 'reset_password'
            ? 'Issue New Temporary Password'
            : confirmEdgeAction === 'force_sign_out'
              ? 'Force Global Sign-Out'
              : 'Delete Unused Staff Account'
        }
        confirmLabel={
          confirmEdgeAction === 'reset_password'
            ? 'Confirm Reset Password'
            : confirmEdgeAction === 'force_sign_out'
              ? 'Sign Out Sessions'
              : 'Delete Permanently'
        }
        message={
          confirmEdgeAction === 'reset_password'
            ? `Generate a one-time temporary password for ${detail?.profile?.email}? Active sessions will be revoked and they must set a new password on next sign-in.`
            : confirmEdgeAction === 'force_sign_out'
              ? `Terminate all active authentication sessions for ${detail?.profile?.email} across every device?`
              : `Permanently delete ${detail?.profile?.email}? This only succeeds if the account has zero recorded operational activity.`
        }
      />
    </>
  );
}
