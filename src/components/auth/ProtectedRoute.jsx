import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui';

export function ProtectedRoute({ children, resource, action = 'view' }) {
  const { user, loading, isStaff, isMasterAdmin, requiresPasswordReset, can, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center p-8" aria-busy="true">
        <div className="w-full max-w-md space-y-4 text-center">
          <p className="font-serif text-2xl text-espresso">Verifying Admin Session…</p>
          <div className="h-2 w-full rounded-pill bg-champagne overflow-hidden">
            <div className="h-full w-1/2 animate-pulse bg-gold" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!isStaff) {
    return (
      <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-md border border-champagne bg-white p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-serif text-3xl font-semibold text-ink">Unauthorized Access</h1>
          <p className="text-sm text-ink-muted">
            Your account ({user.email}) does not have an active Vespera administrative role. Ask
            the Master Admin to assign your role or follow the manual bootstrap instructions.
          </p>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>
      </main>
    );
  }

  if (requiresPasswordReset) {
    return <Navigate to="/staff" replace state={{ from: location.pathname }} />;
  }

  if (!isMasterAdmin && !can('panel_admin', 'view')) {
    return <Navigate to="/staff" replace state={{ from: location.pathname }} />;
  }

  if (resource && !can(resource, action)) {
    return (
      <div className="rounded-md border border-champagne bg-white p-8 text-center space-y-2">
        <h2 className="font-serif text-2xl font-semibold text-ink">Permission Restricted</h2>
        <p className="text-sm text-ink-muted">
          Your role does not have <code>{resource}:{action}</code> access.
        </p>
      </div>
    );
  }

  return children;
}
