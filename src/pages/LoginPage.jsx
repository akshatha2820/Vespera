import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button, Input } from '@/components/ui';

export function LoginPage() {
  const {
    user,
    isStaff,
    isMasterAdmin,
    can,
    loading,
    isConfigured,
    sessionError,
    signInWithPassword,
    sendEmailOtp,
    verifyEmailOtp,
  } = useAuth();
  const location = useLocation();
  const redirectTarget = location.state?.from ?? '/admin';

  const [mode, setMode] = useState('password'); // 'password' | 'otp'
  const [otpSent, setOtpSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user && isStaff) {
    const canEnterAdmin = isMasterAdmin || can('panel_admin', 'view');
    return <Navigate to={canEnterAdmin ? redirectTarget : '/staff'} replace />;
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter both your admin email and password.');
      return;
    }
    setSubmitting(true);
    const res = await signInWithPassword(email, password);
    setSubmitting(false);
    if (res.error) setError(res.error);
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError(null);
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    const res = await sendEmailOtp(email);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setOtpSent(true);
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError(null);
    if (otp.trim().length < 6) {
      setError('Enter the 6-digit code sent to your email.');
      return;
    }
    setSubmitting(true);
    const res = await verifyEmailOtp(email, otp);
    setSubmitting(false);
    if (res.error) setError(res.error);
  }

  return (
    <main className="min-h-screen bg-ivory flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/assets/vespera-logo.png"
            alt="Vespera"
            className="mx-auto h-16 w-auto object-contain"
          />
          <h1 className="font-serif text-4xl font-semibold text-ink">Vespera Admin</h1>
          <p className="text-sm text-ink-muted">
            Secure operations portal. Restricted to authorized staff accounts.
          </p>
        </div>

        <div className="rounded-md border border-champagne bg-white p-7 shadow-sm space-y-5">
          {!isConfigured && (
            <div
              role="status"
              className="rounded-sm border border-semantic-warning/40 bg-ivory-secondary p-3.5 text-xs text-ink"
            >
              Supabase client credentials are not yet configured. Execute{' '}
              <code>database/database_setup.sql</code> and add <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>.env</code>.
            </div>
          )}

          {sessionError && (
            <div
              role="alert"
              className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              {sessionError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 rounded-sm bg-ivory-secondary p-1">
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xs py-2 text-xs font-medium transition-colors ${
                mode === 'password' ? 'bg-espresso text-ivory' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('otp');
                setOtpSent(false);
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xs py-2 text-xs font-medium transition-colors ${
                mode === 'otp' ? 'bg-espresso text-ivory' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Email OTP
            </button>
          </div>

          {mode === 'password' ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
              <Input
                label="Admin Email"
                type="email"
                required
                autoComplete="email"
                placeholder="admin@vesperascent.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label="Password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={error ?? undefined}
              />
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                Sign In to Admin
              </Button>
            </form>
          ) : !otpSent ? (
            <form onSubmit={handleRequestOtp} className="space-y-4" noValidate>
              <Input
                label="Staff Email"
                type="email"
                required
                autoComplete="email"
                placeholder="admin@vesperascent.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={error ?? undefined}
              />
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                Send One-Time Code
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
              <p className="text-xs text-ink-muted">
                Enter the verification code sent to <strong className="text-ink">{email}</strong>.
              </p>
              <Input
                label="Verification Code"
                type="text"
                inputMode="numeric"
                required
                placeholder="6-digit code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                error={error ?? undefined}
              />
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                Verify &amp; Enter Admin
              </Button>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                onClick={() => {
                  setOtpSent(false);
                  setOtp('');
                  setError(null);
                }}
              >
                Use a different email
              </Button>
            </form>
          )}

          <p className="border-t border-champagne pt-3 text-center text-xs text-ink-muted">
            Public administrator registration is disabled. New staff accounts are provisioned by
            the Master Admin.
          </p>
        </div>
      </div>
    </main>
  );
}
