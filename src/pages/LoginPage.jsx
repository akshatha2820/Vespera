import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button, Input, ThemeToggle } from '@/components/ui';
import {
  CapsLockNotice,
  ConfirmPasswordMatchBadge,
  PasswordStrengthMeter,
} from '@/components/auth/PasswordStrengthMeter';
import { formatFriendlyAuthError } from '@/utils/passwordStrength';

export function LoginPage() {
  const {
    user,
    isStaff,
    isMasterAdmin,
    can,
    loading,
    isConfigured,
    sessionError,
    passwordRecoveryPending = false,
    signInWithPassword,
    sendEmailOtp,
    verifyEmailOtp,
    requestPasswordReset,
    completePasswordRecovery,
  } = useAuth();
  const location = useLocation();
  const redirectTarget = location.state?.from ?? '/admin';

  const [mode, setMode] = useState('password'); // 'password' | 'otp'
  const [otpSent, setOtpSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotEmailHelpOpen, setForgotEmailHelpOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryShowPass, setRecoveryShowPass] = useState(false);
  const [recoveryDone, setRecoveryDone] = useState(false);

  if (!loading && user && isStaff && !passwordRecoveryPending) {
    const canEnterAdmin = isMasterAdmin || can('panel_admin', 'view');
    return <Navigate to={canEnterAdmin ? redirectTarget : '/staff'} replace />;
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Enter your registered admin email address.');
      return;
    }
    if (typeof requestPasswordReset !== 'function') {
      setError('Password recovery is unavailable.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(email, '/login');
      setForgotSent(true);
    } catch (err) {
      setError(err?.message || 'Unable to send reset email.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecoveryComplete(e) {
    e.preventDefault();
    setError(null);
    if (recoveryPassword.length < 10) {
      setError('Admin password must be at least 10 characters.');
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setError('Passwords do not match.');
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
      setError(err?.message || 'Unable to update admin password.');
    } finally {
      setSubmitting(false);
    }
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
    if (res.error) setError(formatFriendlyAuthError(res.error));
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
      setError(formatFriendlyAuthError(res.error));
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
    <main className="min-h-screen bg-ivory flex flex-col justify-between p-6">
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
            className="mx-auto h-16 w-auto object-contain"
          />
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-deep">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Authorized Operations Console</span>
          </p>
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

          {passwordRecoveryPending && !recoveryDone ? (
            <form onSubmit={handleRecoveryComplete} className="space-y-4" noValidate>
              <div className="space-y-1">
                <h2 className="font-serif text-xl font-semibold text-ink">Set New Admin Password</h2>
                <p className="text-xs text-ink-muted">
                  Minimum 10 characters including uppercase, lowercase, and a number.
                </p>
              </div>
              <div className="relative">
                <Input
                  label="New Password"
                  type={recoveryShowPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Min 10 chars with uppercase, lowercase, number"
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState?.('CapsLock')))}
                />
                <button
                  type="button"
                  aria-label={recoveryShowPass ? 'Hide password' : 'Show password'}
                  onClick={() => setRecoveryShowPass((s) => !s)}
                  className="absolute right-3 top-9 text-ink-muted hover:text-ink"
                >
                  {recoveryShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <CapsLockNotice active={capsLockOn} />
              <PasswordStrengthMeter password={recoveryPassword} minLength={10} />
              <Input
                label="Confirm New Password"
                type={recoveryShowPass ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Repeat new password"
                value={recoveryConfirm}
                onChange={(e) => setRecoveryConfirm(e.target.value)}
                error={error ?? undefined}
              />
              <ConfirmPasswordMatchBadge
                password={recoveryPassword}
                confirmPassword={recoveryConfirm}
              />
              <Button type="submit" variant="primary" fullWidth loading={submitting}>
                Update Admin Password
              </Button>
            </form>
          ) : forgotMode ? (
            forgotSent ? (
              <div className="space-y-4 text-center">
                <p className="rounded-sm border border-champagne bg-ivory-secondary p-3 text-xs text-ink">
                  If <strong>{email}</strong> matches an admin account, a password reset link has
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
                  Back to Admin Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                <p className="text-xs text-ink-muted">
                  Enter your registered admin or staff email to receive a password reset link.
                </p>
                <Input
                  label="Admin Email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="admin@vesperascent.com"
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
            <>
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
            </>
          )}

          <div className="border-t border-champagne pt-3 space-y-2 text-center text-xs text-ink-muted">
            <button
              type="button"
              onClick={() => setForgotEmailHelpOpen((open) => !open)}
              className="font-medium text-ink underline hover:text-espresso"
            >
              Forgot your sign-in email?
            </button>
            {forgotEmailHelpOpen && (
              <p className="rounded-sm border border-champagne bg-ivory-secondary p-2.5 text-left text-xs text-ink">
                Check your inbox for Vespera admin invitations or OTP emails. Non-master staff can
                ask the Master Admin to look up their work email in <strong>Admin → Staff</strong>.
              </p>
            )}
            <p>
              Public administrator registration is disabled. New staff accounts are provisioned by
              the Master Admin.
            </p>
          </div>
        </div>
      </div>
      <div className="text-center text-[11px] text-ink-muted">
        Zero client secrets · Protected by Supabase RLS &amp; activity auditing
      </div>
    </main>
  );
}
