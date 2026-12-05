import { useEffect, useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError, validateStaffPasswordStrength } from '@/lib/rbac';
import { StaffProfileEditSchema } from '@/lib/schemas';
import { supabase } from '@/lib/supabase';
import { updateOwnStaffProfile } from '@/services/staffService';
import { formatDateTime } from '@/utils/format';
import { Badge, Button, Input, PageHeader, SectionCard } from '@/components/ui';

export function StaffProfilePage() {
  const { user, staffContext, staffRoleName, permissions, refreshPermissions } = useAuth();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState(staffContext?.full_name || '');
  const [phone, setPhone] = useState(staffContext?.phone || '');
  const [emailAlerts, setEmailAlerts] = useState(
    Boolean(staffContext?.notification_preferences?.email_alerts ?? true),
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setFullName(staffContext?.full_name || '');
    setPhone(staffContext?.phone || '');
    setEmailAlerts(Boolean(staffContext?.notification_preferences?.email_alerts ?? true));
  }, [staffContext]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    const parsed = StaffProfileEditSchema.safeParse({ full_name: fullName, phone: phone || '' });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check your profile details.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnStaffProfile({
        fullName: parsed.data.full_name,
        phone: parsed.data.phone || null,
        notificationPreferences: { email_alerts: emailAlerts },
      });
      await refreshPermissions();
      pushToast('Staff profile saved.', 'success');
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUpdatePassword(e) {
    e.preventDefault();
    if (!supabase) return;
    const strength = validateStaffPasswordStrength(newPassword);
    if (!strength.valid) {
      pushToast(strength.error, 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      pushToast('Password confirmation does not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      pushToast('Your password has been updated.', 'success');
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingPassword(false);
    }
  }

  const grouped = permissions.reduce((acc, row) => {
    if (!acc[row.resource]) acc[row.resource] = [];
    if (!acc[row.resource].includes(row.action)) acc[row.resource].push(row.action);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'My Profile' }]}
        title="Staff Profile & Account"
        description="Update your contact details, notification preferences, or password. Roles and permissions are governed by Master Admin."
      />

      <div className="rounded-sm border border-champagne bg-ivory-secondary p-4 flex items-start gap-3 text-xs text-ink">
        <ShieldCheck className="h-4 w-4 text-gold-deep shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold">Operational Audit Transparency Notice</p>
          <p className="text-ink-muted">
            Only work actions inside Vespera (order status transitions, stock adjustments, customer contact reveals, and task updates) are recorded in the audit log. Last active check-in: {formatDateTime(staffContext?.last_seen_at)}.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Profile & Notifications" subtitle={`Role: ${staffRoleName || 'Staff'}`}>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <Input label="Work Email" value={user?.email || ''} disabled />
            <Input
              label="Full Name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              label="Mobile Phone"
              placeholder="+91 98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="h-4 w-4 rounded-xs border-sand accent-espresso"
              />
              <span>Receive assignment &amp; priority notification highlights</span>
            </label>
            <Button type="submit" loading={savingProfile}>
              Save Profile Changes
            </Button>
          </form>
        </SectionCard>

        <SectionCard title="Update Password" subtitle="Requires at least 10 characters with uppercase, lowercase, and a number.">
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="relative">
              <Input
                label="New Password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                onClick={() => setShowPasswords((p) => !p)}
                className="absolute right-3 top-9 text-ink-muted hover:text-ink"
              >
                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <Input
              label="Confirm New Password"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <Button type="submit" variant="secondary" loading={savingPassword}>
              Change Password
            </Button>
          </form>
        </SectionCard>
      </div>

      <SectionCard
        title="My Active Permissions"
        subtitle="Read-only reflection of effective grants enforced in PostgreSQL."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {Object.entries(grouped)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([res, actions]) => (
              <div key={res} className="rounded-xs border border-champagne bg-ivory-secondary p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold capitalize text-ink">{res.replace(/_/g, ' ')}</span>
                  <Badge tone="neutral">{actions.length}</Badge>
                </div>
                <p className="text-ink-muted">{actions.join(', ')}</p>
              </div>
            ))}
        </div>
      </SectionCard>
    </div>
  );
}
