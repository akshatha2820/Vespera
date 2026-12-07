import { useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { mapStaffError, validateStaffPasswordStrength } from '@/lib/rbac';
import { Badge, Button, Input, ThemeToggle } from '@/components/ui';
import {
  CapsLockNotice,
  ConfirmPasswordMatchBadge,
  PasswordStrengthMeter,
} from '@/components/auth/PasswordStrengthMeter';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StaffLayout } from '@/components/layout/StaffLayout';
import { StaffDashboardPage } from '@/pages/staff/StaffDashboardPage';
import { StaffProfilePage } from '@/pages/staff/StaffProfilePage';
import { StaffNotificationsPage } from '@/pages/staff/StaffNotificationsPage';
import { StaffOrdersPage } from '@/pages/staff/StaffOrdersPage';
import { StaffInventoryPage } from '@/pages/staff/StaffInventoryPage';
import { StaffProductsPage } from '@/pages/staff/StaffProductsPage';
import { StaffCustomersPage } from '@/pages/staff/StaffCustomersPage';
import { StaffSupportTicketsPage } from '@/pages/staff/StaffSupportTicketsPage';
import { StaffTasksPage } from '@/pages/staff/StaffTasksPage';
import { StaffActivityPage } from '@/pages/staff/StaffActivityPage';
import { StaffReportsPage } from '@/pages/staff/StaffReportsPage';

function StaffLoginPage() {
  const {
    user,
    isStaff,
    loading,
    isConfigured,
    sessionError,
    passwordRecoveryPending = false,
    signInWithPassword,
    signOut,
    requestPasswordReset,
    completePasswordRecovery,
  } = useAuth();
  const location = useLocation();
  const redirectTarget = location.state?.from ?? '/staff';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotEmailHelpOpen, setForgotEmailHelpOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryDone, setRecoveryDone] = useState(false);

  if (!loading && user && isStaff && !passwordRecoveryPending) {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Enter your assigned staff email address.');
      return;
    }
    if (typeof requestPasswordReset !== 'function') {
      setError('Password recovery is unavailable.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(email, '/staff/login');
      setForgotSent(true);
    } catch (err) {
      setError(err?.message || 'Unable to send reset link.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecoveryComplete(e) {
    e.preventDefault();
    setError(null);
    const strength = validateStaffPasswordStrength(recoveryPassword);
    if (!strength.valid) {
      setError(strength.error);
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (typeof completePasswordRecovery !== 'function') {
      setError('Password update is unavailable.');
      return;
    }
    setSubmitting(true);
    try {
      await completePasswordRecovery(recoveryPassword, { isStaffFlow: true });
      setRecoveryDone(true);
    } catch (err) {
      setError(err?.message || 'Unable to update staff password.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter both your staff email and password.');
      return;
    }
    setSubmitting(true);
    const res = await signInWithPassword(email, password);
    setSubmitting(false);
    if (res.error) {
      setError('Invalid sign-in credentials. Verify your email and password or contact Admin.');
    }
  }

  if (!loading && user && !isStaff) {
    return (
      <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
        <RouteMeta title="Staff Access Restricted" noindex />
        <div className="max-w-md w-full rounded-md border border-champagne bg-white p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-serif text-3xl font-semibold text-ink">Access Unavailable</h1>
          <p className="text-sm text-ink-muted">
            The signed-in account ({user.email}) does not currently hold an active Vespera staff
            assignment. If your account was deactivated, contact your administrator.
          </p>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-ivory flex flex-col justify-between p-6">
      <RouteMeta title="Staff Sign In" noindex />
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Return to Storefront</span>
        </Link>
        <ThemeToggle variant="console" showLabel />
      </div>

      <div className="mx-auto w-full max-w-md space-y-6 my-auto py-8">
        <div className="text-center space-y-2">
          <img
            src="/assets/vespera-logo.png"
            alt="Vespera"
            className="mx-auto h-14 w-auto object-contain"
          />
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-deep">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vespera Atelier Team</span>
          </p>
          <h1 className="font-serif text-4xl font-semibold text-ink">Vespera Staff Portal</h1>
          <p className="text-sm text-ink-muted">
            Sign in with your assigned staff credentials. Only operational work actions are logged.
          </p>
        </div>

        <div className="rounded-md border border-champagne bg-white p-7 shadow-sm space-y-4">
          {!isConfigured && (
            <p role="status" className="text-xs text-semantic-warning">
              Supabase environment is not configured.
            </p>
          )}
          {sessionError && (
            <p role="alert" className="text-xs text-semantic-error">
              {sessionError}
            </p>
          )}
          {passwordRecoveryPending && !recoveryDone ? (
            <form onSubmit={handleRecoveryComplete} className="space-y-4" noValidate>
              <div className="space-y-1">
                <h2 className="font-serif text-xl font-semibold text-ink">Set New Staff Password</h2>
                <p className="text-xs text-ink-muted">
                  Minimum 10 characters including uppercase, lowercase, and a number.
                </p>
              </div>
              <Input
                label="New Password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Min 10 chars with uppercase, lowercase, number"
                value={recoveryPassword}
                onChange={(e) => setRecoveryPassword(e.target.value)}
              />
              <Input
                label="Confirm New Password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Repeat new password"
                value={recoveryConfirm}
                onChange={(e) => setRecoveryConfirm(e.target.value)}
                error={error ?? undefined}
              />
              <PasswordStrengthMeter password={recoveryPassword} minLength={10} />
              <ConfirmPasswordMatchBadge
                password={recoveryPassword}
                confirmPassword={recoveryConfirm}
              />
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                Update Password &amp; Enter Portal
              </Button>
            </form>
          ) : forgotMode ? (
            forgotSent ? (
              <div className="space-y-4 text-center">
                <p className="rounded-sm border border-champagne bg-ivory-secondary p-3 text-xs text-ink">
                  If <strong>{email}</strong> matches a staff account, a password reset link has
                  been sent.
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  fullWidth
                  onClick={() => {
                    setForgotMode(false);
                    setForgotSent(false);
                    setError(null);
                  }}
                >
                  Back to Staff Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                <p className="text-xs text-ink-muted">
                  Enter your assigned work email to receive a password reset link.
                </p>
                <Input
                  label="Staff Email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@vesperascent.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={error ?? undefined}
                />
                <Button type="submit" variant="primary" fullWidth loading={submitting}>
                  Send Reset Link
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  fullWidth
                  onClick={() => {
                    setForgotMode(false);
                    setError(null);
                  }}
                >
                  Back to Sign In
                </Button>
              </form>
            )
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label="Staff Email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@vesperascent.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div className="space-y-1.5">
                <div className="relative">
                  <Input
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState?.('CapsLock')))}
                    error={error ?? undefined}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-9 text-ink-muted hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <CapsLockNotice active={capsLockOn} />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setForgotSent(false);
                      setError(null);
                    }}
                    className="text-xs font-medium text-ink underline hover:text-espresso"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                <Lock className="h-4 w-4" aria-hidden="true" />
                Sign In to Staff Portal
              </Button>
            </form>
          )}

          <div className="border-t border-champagne pt-3 space-y-2 text-center text-xs text-ink-muted">
            <button
              type="button"
              onClick={() => setForgotEmailHelpOpen((open) => !open)}
              className="font-medium text-ink underline hover:text-espresso"
            >
              Forgot your work email?
            </button>
            {forgotEmailHelpOpen && (
              <p className="rounded-sm border border-champagne bg-ivory-secondary p-2.5 text-left text-xs text-ink">
                Check your staff onboarding email for your temporary credentials, or ask your Master
                Admin to verify your work email in <strong>Admin → Staff</strong>.
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="text-center text-[11px] text-ink-muted">
        Role-scoped access · Operational actions recorded in activity history
      </div>
    </main>
  );
}

function StaffForcePasswordResetScreen() {
  const { user, staffRoleName, completeStaffPasswordReset, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const strength = validateStaffPasswordStrength(newPassword);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (!strength.valid) {
      setError(strength.error);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    const res = await completeStaffPasswordReset(newPassword);
    setSubmitting(false);
    if (res.error) {
      setError(mapStaffError({ message: res.error }));
    }
  }

  return (
    <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
      <RouteMeta title="Set New Staff Password" noindex />
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <Badge tone="warning">First-Login Security Step</Badge>
          <h1 className="font-serif text-3xl font-semibold text-ink">Set Your New Password</h1>
          <p className="text-sm text-ink-muted">
            Signed in as <strong className="text-ink">{user?.email}</strong> ({staffRoleName}).
            Set a personal password before accessing Vespera operations.
          </p>
        </div>

        <div className="rounded-md border border-champagne bg-white p-6 shadow-sm space-y-4">
          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="relative">
              <Input
                label="New Password"
                type={showPasswords ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="At least 10 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                onClick={() => setShowPasswords((prev) => !prev)}
                className="absolute right-3 top-9 text-ink-muted hover:text-ink"
              >
                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <Input
              label="Confirm New Password"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />

            <ul className="rounded-sm bg-ivory-secondary p-3 space-y-1 text-xs">
              <li className={strength.checks.minLength ? 'text-semantic-success' : 'text-ink-muted'}>
                • At least 10 characters
              </li>
              <li className={strength.checks.hasUpper ? 'text-semantic-success' : 'text-ink-muted'}>
                • Contains an uppercase letter (A–Z)
              </li>
              <li className={strength.checks.hasLower ? 'text-semantic-success' : 'text-ink-muted'}>
                • Contains a lowercase letter (a–z)
              </li>
              <li className={strength.checks.hasNumber ? 'text-semantic-success' : 'text-ink-muted'}>
                • Contains at least one number (0–9)
              </li>
            </ul>

            <Button type="submit" variant="primary" fullWidth loading={submitting}>
              Save Password &amp; Continue
            </Button>
            <Button
              type="button"
              variant="ghost"
              fullWidth
              onClick={() => void signOut()}
              disabled={submitting}
            >
              Sign Out
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}

function StaffPermissionGate({ resource, anyResource, children }) {
  const { isMasterAdmin, can } = useAuth();
  const allowed =
    isMasterAdmin ||
    (anyResource ? anyResource.some((r) => can(r, 'view')) : !resource || can(resource, 'view'));

  if (!allowed) {
    return (
      <div className="rounded-md border border-champagne bg-white p-8 text-center space-y-2">
        <h2 className="font-serif text-2xl font-semibold text-ink">Permission Restricted</h2>
        <p className="text-sm text-ink-muted">
          Your staff role or permission overrides do not grant access to this section.
        </p>
      </div>
    );
  }
  return children;
}

function StaffProtectedShell() {
  const { user, loading, isStaff, requiresPasswordReset, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center p-8" aria-busy="true">
        <p className="font-serif text-2xl text-espresso">Verifying Staff Session…</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/staff/login" replace state={{ from: location.pathname }} />;
  }

  if (!isStaff) {
    return (
      <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-md border border-champagne bg-white p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-serif text-3xl font-semibold text-ink">Access Revoked or Unassigned</h1>
          <p className="text-sm text-ink-muted">
            Your account ({user.email}) is deactivated or does not have an active staff assignment.
          </p>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>
      </main>
    );
  }

  if (requiresPasswordReset) {
    return <StaffForcePasswordResetScreen />;
  }

  return <StaffLayout />;
}

export default function StaffRoutes() {
  return (
    <>
      <RouteMeta title="Staff Operations" noindex />
      <Routes>
        <Route path="login" element={<StaffLoginPage />} />
        <Route element={<StaffProtectedShell />}>
          <Route index element={<StaffDashboardPage />} />
          <Route path="profile" element={<StaffProfilePage />} />
          <Route
            path="notifications"
            element={
              <StaffPermissionGate resource="notifications">
                <StaffNotificationsPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="orders"
            element={
              <StaffPermissionGate resource="orders">
                <StaffOrdersPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="inventory"
            element={
              <StaffPermissionGate resource="inventory">
                <StaffInventoryPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="products"
            element={
              <StaffPermissionGate resource="products">
                <StaffProductsPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="customers"
            element={
              <StaffPermissionGate resource="customers">
                <StaffCustomersPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="support"
            element={
              <StaffPermissionGate resource="support">
                <StaffSupportTicketsPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="tasks"
            element={
              <StaffPermissionGate resource="tasks">
                <StaffTasksPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="activity"
            element={
              <StaffPermissionGate
                anyResource={['activity_logs_own', 'activity_logs_team', 'activity_logs']}
              >
                <StaffActivityPage />
              </StaffPermissionGate>
            }
          />
          <Route
            path="reports"
            element={
              <StaffPermissionGate resource="reports">
                <StaffReportsPage />
              </StaffPermissionGate>
            }
          />
          <Route path="*" element={<Navigate to="/staff" replace />} />
        </Route>
      </Routes>
    </>
  );
}
