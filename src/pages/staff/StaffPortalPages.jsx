import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { mapStaffError, validateStaffPasswordStrength } from '@/lib/rbac';
import { Badge, Button, Input } from '@/components/ui';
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
  const { user, isStaff, loading, isConfigured, sessionError, signInWithPassword, signOut } =
    useAuth();
  const location = useLocation();
  const redirectTarget = location.state?.from ?? '/staff';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!loading && user && isStaff) {
    return <Navigate to={redirectTarget} replace />;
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
    <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
      <RouteMeta title="Staff Sign In" noindex />
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/assets/vespera-logo.png"
            alt="Vespera"
            className="mx-auto h-14 w-auto object-contain"
          />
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
            <div className="relative">
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
            <Button type="submit" variant="primary" fullWidth loading={submitting}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              Sign In to Staff Portal
            </Button>
          </form>
        </div>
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
