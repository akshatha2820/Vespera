import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { EmailSchema, IndianPhoneSchema } from '@/lib/schemas';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';
import {
  CapsLockNotice,
  ConfirmPasswordMatchBadge,
  PasswordStrengthMeter,
} from '@/components/auth/PasswordStrengthMeter';
import {
  evaluateCustomerPassword,
  formatFriendlyAuthError,
} from '@/utils/passwordStrength';

const EMAIL_TYPO_MAP = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
};

function getEmailTypoSuggestion(rawEmail) {
  const parts = String(rawEmail || '').trim().toLowerCase().split('@');
  if (parts.length !== 2) return null;
  const fixedDomain = EMAIL_TYPO_MAP[parts[1]];
  return fixedDomain ? `${parts[0]}@${fixedDomain}` : null;
}

const ATELIER_PERKS = [
  {
    icon: ShieldCheck,
    title: 'Verified GST Tax Invoices',
    detail: 'Instant downloadable HSN & GST breakdowns saved on every order.',
  },
  {
    icon: Sparkles,
    title: 'Saved Bag & Fragrance Wishlist',
    detail: 'Sync Extrait de Parfum discoveries and quick reorders across devices.',
  },
  {
    icon: KeyRound,
    title: 'Seamless Guest Order Linking',
    detail: 'Orders placed earlier with the same email appear automatically in your account.',
  },
];

export function CustomerSignInPage({ initialMode = 'signin' }) {
  const {
    user,
    loading,
    isStaff = false,
    isMasterAdmin = false,
    requiresPasswordReset = false,
    phoneOtpEnabled,
    passwordRecoveryPending = false,
    signInWithPassword,
    signUpWithPassword,
    sendCustomerEmailOtp,
    verifyEmailOtp,
    requestPasswordReset,
    completePasswordRecovery,
  } = useAuth();
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState(null);
  const [forgotEmailHelpOpen, setForgotEmailHelpOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryShowPass, setRecoveryShowPass] = useState(false);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [recoveryError, setRecoveryError] = useState(null);
  const [recoveryDone, setRecoveryDone] = useState(false);
  const location = useLocation();
  const redirectTarget = location.state?.from ?? '/account';

  const [mode, setMode] = useState(initialMode); // 'signin' | 'signup' | 'otp'
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState(null);
  const [infoMessage, setInfoMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfoMessage(null);
  }, [initialMode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (!loading && user && !passwordRecoveryPending) {
    if (
      requiresPasswordReset ||
      (isStaff && !isMasterAdmin && !['/checkout', '/cart'].includes(redirectTarget))
    ) {
      return <Navigate to="/staff" replace />;
    }
    return <Navigate to={redirectTarget} replace />;
  }

  function handleKeyCapsLock(e) {
    setCapsLockOn(Boolean(e.getModifierState?.('CapsLock')));
  }

  const handleRecoveryRequest = async (e) => {
    e.preventDefault();
    setForgotError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setForgotError('Enter the email address associated with your account.');
      return;
    }
    if (typeof requestPasswordReset !== 'function') {
      setForgotError('Password recovery is unavailable right now.');
      return;
    }
    setForgotLoading(true);
    try {
      await requestPasswordReset(email, '/sign-in');
      setForgotSent(true);
    } catch (err) {
      setForgotError(formatFriendlyAuthError(err) || 'Unable to send reset link.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleRecoveryComplete = async (e) => {
    e.preventDefault();
    setRecoveryError(null);
    if (recoveryPassword.length < 8) {
      setRecoveryError('New password must be at least 8 characters.');
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    if (typeof completePasswordRecovery !== 'function') {
      setRecoveryError('Password update is unavailable right now.');
      return;
    }
    setRecoverySubmitting(true);
    try {
      await completePasswordRecovery(recoveryPassword, { isStaffFlow: false });
      setRecoveryDone(true);
    } catch (err) {
      setRecoveryError(formatFriendlyAuthError(err) || 'Unable to save new password.');
    } finally {
      setRecoverySubmitting(false);
    }
  };

  if (passwordRecoveryPending && !recoveryDone) {
    return (
      <section className="mx-auto max-w-md px-5 py-12 md:py-16">
        <RouteMeta title="Set New Password" noindex />
        <div className="rounded-md border border-cream-300 bg-cream-50 p-7 md:p-8 shadow-sf-card space-y-6">
          <div className="text-center space-y-2">
            <span className="inline-block text-[11px] font-medium uppercase tracking-[0.2em] text-sf-gold-700">
              Account Recovery
            </span>
            <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Set New Password</h1>
            <p className="text-sm text-sf-ink-600">
              Choose a strong password (minimum 8 characters) to continue into your account.
            </p>
          </div>
          <form onSubmit={handleRecoveryComplete} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="recovery-pass" className="block text-sm font-medium text-sf-ink-900">
                New Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                  aria-hidden="true"
                />
                <input
                  id="recovery-pass"
                  type={recoveryShowPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  placeholder="Min 8 characters"
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  onKeyUp={handleKeyCapsLock}
                  className="h-[52px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-11 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={recoveryShowPass ? 'Hide password' : 'Show password'}
                  onClick={() => setRecoveryShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-400 hover:text-sf-ink-900"
                >
                  {recoveryShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <CapsLockNotice active={capsLockOn} />
            </div>

            <PasswordStrengthMeter password={recoveryPassword} minLength={8} />

            <div className="space-y-1.5">
              <label htmlFor="recovery-confirm" className="block text-sm font-medium text-sf-ink-900">
                Confirm New Password
              </label>
              <input
                id="recovery-confirm"
                type={recoveryShowPass ? 'text' : 'password'}
                autoComplete="new-password"
                required
                placeholder="Repeat new password"
                value={recoveryConfirm}
                onChange={(e) => setRecoveryConfirm(e.target.value)}
                className="h-[52px] w-full rounded-sm border border-cream-300 bg-white px-4 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
              />
              <ConfirmPasswordMatchBadge
                password={recoveryPassword}
                confirmPassword={recoveryConfirm}
              />
            </div>

            {recoveryError && (
              <p role="alert" className="text-xs text-semantic-error">
                {recoveryError}
              </p>
            )}
            <StoreButton type="submit" variant="primary" fullWidth loading={recoverySubmitting}>
              <span>Update Password &amp; Continue</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </StoreButton>
          </form>
        </div>
      </section>
    );
  }

  if (forgotMode) {
    const emailTypo = getEmailTypoSuggestion(email);
    return (
      <section className="mx-auto max-w-md px-5 py-12 md:py-16">
        <RouteMeta title="Reset Your Password" noindex />
        <div className="rounded-md border border-cream-300 bg-cream-50 p-7 md:p-8 shadow-sf-card space-y-6">
          <div className="text-center space-y-2">
            <span className="inline-block text-[11px] font-medium uppercase tracking-[0.2em] text-sf-gold-700">
              Vespera Account Help
            </span>
            <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Reset Your Password</h1>
            <p className="text-sm text-sf-ink-600">
              Enter your account email and we will send you a password reset link.
            </p>
          </div>
          {forgotSent ? (
            <div className="space-y-4 text-center">
              <p className="rounded-sm border border-forest-800/20 bg-cream-100 px-4 py-3 text-sm text-sf-ink-900">
                Reset link sent to <strong>{email}</strong>. Open the link in your email to choose
                a new password.
              </p>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotSent(false);
                  setForgotError(null);
                }}
                className="text-xs font-semibold text-forest-800 underline"
              >
                Back to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleRecoveryRequest} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="forgot-email" className="block text-sm font-medium text-sf-ink-900">
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-[52px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-base text-sf-ink-900 placeholder:text-sf-ink-400 focus:border-forest-800 focus:outline-none"
                  />
                </div>
                {emailTypo && (
                  <p className="text-xs text-semantic-warning">
                    Did you mean <strong>{emailTypo}</strong>?{' '}
                    <button
                      type="button"
                      onClick={() => setEmail(emailTypo)}
                      className="font-semibold underline text-forest-800"
                    >
                      Fix email
                    </button>
                  </p>
                )}
              </div>
              {forgotError && (
                <p role="alert" className="text-xs text-semantic-error">
                  {forgotError}
                </p>
              )}
              <StoreButton type="submit" variant="primary" fullWidth loading={forgotLoading}>
                <span>Send Reset Link</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </StoreButton>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setForgotError(null);
                  }}
                  className="text-xs font-medium text-forest-800 underline"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    );
  }

  function switchMode(next) {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    setOtpSent(false);
  }

  async function handlePasswordSignIn(e) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    const parsedEmail = EmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setError(parsedEmail.error.issues[0]?.message || 'Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setSubmitting(true);
    const res = await signInWithPassword(parsedEmail.data, password);
    setSubmitting(false);
    if (res.error) setError(formatFriendlyAuthError(res.error));
  }

  async function handleSignUp(e) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    const parsedEmail = EmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setError(parsedEmail.error.issues[0]?.message || 'Enter a valid email address.');
      return;
    }
    if (phone.trim()) {
      const parsedPhone = IndianPhoneSchema.safeParse(phone);
      if (!parsedPhone.success) {
        setError(parsedPhone.error.issues[0]?.message || 'Enter a valid Indian mobile number.');
        return;
      }
    }
    const strength = evaluateCustomerPassword(password, 8);
    if (!strength.checks.minLength) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!strength.meetsMinimum) {
      setError('Use a stronger password including lowercase letters and a number or uppercase letter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const res = await signUpWithPassword({
      email: parsedEmail.data,
      password,
      fullName: fullName.trim(),
      phone: phone.trim(),
    });
    setSubmitting(false);

    if (res.error) {
      setError(formatFriendlyAuthError(res.error));
      return;
    }
    if (res.needsConfirmation) {
      setInfoMessage(
        'Account created. Please check your inbox and confirm your email address, then sign in.',
      );
      setPassword('');
      setConfirmPassword('');
      setMode('signin');
    }
  }

  async function handleSendOtp(e) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (cooldown > 0) {
      setError(`Please wait ${cooldown}s before requesting another code.`);
      return;
    }
    const parsed = EmailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    const res = await sendCustomerEmailOtp(parsed.data);
    setSubmitting(false);
    if (res.error) {
      setError(formatFriendlyAuthError(res.error));
      return;
    }
    setOtpSent(true);
    setCooldown(30);
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError(null);
    if (otp.trim().length < 6) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    setSubmitting(true);
    const res = await verifyEmailOtp(email, otp);
    setSubmitting(false);
    if (res.error) {
      setError(formatFriendlyAuthError(res.error));
    }
  }

  const emailTypo = getEmailTypoSuggestion(email);

  return (
    <section className="mx-auto max-w-5xl px-5 md:px-8 py-10 sm:py-16">
      <RouteMeta
        title={mode === 'signup' ? 'Create Account' : 'Sign In'}
        description="Sign in or create your Vespera account to manage addresses, wishlist, and orders."
        noindex
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Atelier Benefits Showcase */}
        <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between rounded-md border border-cream-300 bg-forest-800 p-8 text-cream-50 shadow-sf-card">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <img
                src="/assets/vespera-logo.png"
                alt="Vespera"
                className="h-10 w-10 rounded-full object-contain bg-cream-50/10 p-1"
              />
              <span className="text-xs font-semibold uppercase tracking-[0.25em] text-sf-gold-400">
                Vespera Atelier
              </span>
            </div>

            <div className="space-y-3">
              <h2 className="font-serif text-4xl font-medium leading-tight text-cream-50">
                Your Private Fragrance Sanctuary
              </h2>
              <p className="text-sm text-cream-200 leading-relaxed">
                Crafted in small batches for India. Manage saved delivery destinations, download GST
                invoices, and resume checkout seamlessly.
              </p>
            </div>

            <ul className="space-y-4 pt-2 border-t border-cream-50/15">
              {ATELIER_PERKS.map((perk) => {
                const PerkIcon = perk.icon;
                return (
                  <li key={perk.title} className="flex items-start gap-3">
                    <PerkIcon className="h-4 w-4 text-sf-gold-400 shrink-0 mt-1" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-cream-50">{perk.title}</p>
                      <p className="text-xs text-cream-200/85 leading-relaxed">{perk.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="pt-6 border-t border-cream-50/15 flex items-center justify-between text-xs text-cream-200/90">
            <span>Prefer guest checkout?</span>
            <Link to="/track-order" className="font-semibold text-sf-gold-400 underline hover:text-cream-50">
              Track Guest Order →
            </Link>
          </div>
        </aside>

        {/* Right Primary Credential Panel */}
        <div className="lg:col-span-7 mx-auto w-full max-w-lg lg:max-w-none rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.25em] text-sf-gold-700">
              Vespera Account
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium text-sf-ink-900">
              {mode === 'signup'
                ? 'Create Account'
                : mode === 'otp'
                  ? 'Sign In with Email Code'
                  : 'Welcome Back'}
            </h1>
            <p className="text-sm text-sf-ink-600">
              {mode === 'signup'
                ? 'Save Indian delivery addresses, sync your wishlist, and track orders cleanly.'
                : 'Access your saved addresses, wishlist, and Vespera order history.'}
            </p>
          </div>

          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Account authentication method"
            className="grid grid-cols-3 rounded-pill border border-cream-300 bg-cream-100 p-1 text-xs font-medium"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`rounded-pill py-2 transition-colors ${
                mode === 'signin'
                  ? 'bg-forest-800 text-cream-50'
                  : 'text-sf-ink-600 hover:text-sf-ink-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`rounded-pill py-2 transition-colors ${
                mode === 'signup'
                  ? 'bg-forest-800 text-cream-50'
                  : 'text-sf-ink-600 hover:text-sf-ink-900'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'otp'}
              onClick={() => switchMode('otp')}
              className={`rounded-pill py-2 transition-colors ${
                mode === 'otp'
                  ? 'bg-forest-800 text-cream-50'
                  : 'text-sf-ink-600 hover:text-sf-ink-900'
              }`}
            >
              Email OTP
            </button>
          </div>

          {infoMessage && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-sm border border-semantic-success/40 bg-white p-3.5 text-xs text-semantic-success"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoMessage}</span>
            </div>
          )}

          {mode === 'signin' && (
            <form onSubmit={handlePasswordSignIn} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="signin-email" className="block text-sm font-medium text-sf-ink-900">
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-[52px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                </div>
                {emailTypo && (
                  <p className="text-xs text-semantic-warning">
                    Did you mean <strong>{emailTypo}</strong>?{' '}
                    <button
                      type="button"
                      onClick={() => setEmail(emailTypo)}
                      className="font-semibold underline text-forest-800"
                    >
                      Fix email
                    </button>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="signin-password" className="block text-sm font-medium text-sf-ink-900">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setForgotSent(false);
                      setForgotError(null);
                    }}
                    className="text-xs font-medium text-forest-800 underline hover:text-forest-900"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={handleKeyCapsLock}
                    className="h-[52px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-11 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-400 hover:text-sf-ink-900"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <CapsLockNotice active={capsLockOn} />
              </div>

              {error && (
                <div role="alert" className="space-y-1 text-xs text-semantic-error">
                  <p>{error}</p>
                  {/invalid login credentials/i.test(error) && (
                    <p className="text-sf-ink-600">
                      Double-check your email spelling &amp; password, or try{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('otp')}
                        className="font-semibold underline text-forest-800"
                      >
                        Email OTP
                      </button>{' '}
                      if your account uses passwordless verification.
                    </p>
                  )}
                </div>
              )}

              <StoreButton type="submit" variant="primary" fullWidth loading={submitting}>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </StoreButton>

              <p className="text-center text-xs text-sf-ink-600">
                New to Vespera?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-forest-800 underline"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-sm font-medium text-sf-ink-900">
                  Full Name *
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    required
                    placeholder="Aarav Mehta"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-[48px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-sm font-medium text-sf-ink-900">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-[48px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                </div>
                {emailTypo && (
                  <p className="text-xs text-semantic-warning">
                    Did you mean <strong>{emailTypo}</strong>?{' '}
                    <button
                      type="button"
                      onClick={() => setEmail(emailTypo)}
                      className="font-semibold underline text-forest-800"
                    >
                      Fix email
                    </button>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-phone" className="block text-sm font-medium text-sf-ink-900">
                  Mobile Number (+91, Optional)
                </label>
                <div className="relative">
                  <Phone
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+91 9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-[48px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-pass" className="block text-sm font-medium text-sf-ink-900">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      id="signup-pass"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      placeholder="Min 8 chars"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={handleKeyCapsLock}
                      className="h-[48px] w-full rounded-sm border border-cream-300 bg-white pl-3 pr-10 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-400 hover:text-sf-ink-900"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-pass-confirm"
                    className="block text-sm font-medium text-sf-ink-900"
                  >
                    Confirm *
                  </label>
                  <div className="relative">
                    <input
                      id="signup-pass-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      placeholder="Repeat password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-[48px] w-full rounded-sm border border-cream-300 bg-white pl-3 pr-10 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setShowConfirmPassword((s) => !s)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-400 hover:text-sf-ink-900"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <CapsLockNotice active={capsLockOn} />
              <PasswordStrengthMeter password={password} minLength={8} />
              <ConfirmPasswordMatchBadge password={password} confirmPassword={confirmPassword} />

              {error && (
                <p role="alert" className="text-xs text-semantic-error">
                  {error}
                </p>
              )}

              <StoreButton type="submit" variant="primary" fullWidth loading={submitting}>
                <span>Create Account</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </StoreButton>

              <p className="text-center text-xs text-sf-ink-600">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-forest-800 underline"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}

          {mode === 'otp' &&
            (!otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="customer-email"
                    className="block text-sm font-medium text-sf-ink-900"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-sf-ink-400"
                      aria-hidden="true"
                    />
                    <input
                      id="customer-email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-[52px] w-full rounded-sm border border-cream-300 bg-white pl-11 pr-4 text-base text-sf-ink-900 placeholder:text-sf-ink-400 focus:border-forest-800 focus:outline-none"
                    />
                  </div>
                  {emailTypo && (
                    <p className="text-xs text-semantic-warning">
                      Did you mean <strong>{emailTypo}</strong>?{' '}
                      <button
                        type="button"
                        onClick={() => setEmail(emailTypo)}
                        className="font-semibold underline text-forest-800"
                      >
                        Fix email
                      </button>
                    </p>
                  )}
                </div>

                {error && (
                  <p role="alert" className="text-xs text-semantic-error">
                    {error}
                  </p>
                )}

                <StoreButton type="submit" variant="primary" fullWidth loading={submitting}>
                  <span>Send Verification Code</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </StoreButton>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
                <p className="text-sm text-sf-ink-600">
                  We sent a verification code to{' '}
                  <strong className="text-sf-ink-900">{email}</strong>.
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="customer-otp" className="block text-sm font-medium text-sf-ink-900">
                    6-Digit Code
                  </label>
                  <input
                    id="customer-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className="h-[52px] w-full rounded-sm border border-cream-300 bg-white px-4 text-base tracking-[0.2em] text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs text-semantic-error">
                    {error}
                  </p>
                )}

                <StoreButton type="submit" variant="primary" fullWidth loading={submitting}>
                  Verify &amp; Continue
                </StoreButton>
                <div className="flex items-center justify-between text-xs text-sf-ink-600">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtp('');
                      setError(null);
                    }}
                    className="underline hover:text-forest-800"
                  >
                    Use a different email
                  </button>
                  <button
                    type="button"
                    disabled={cooldown > 0 || submitting}
                    onClick={handleSendOtp}
                    className="underline hover:text-forest-800 disabled:opacity-50"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                  </button>
                </div>
              </form>
            ))}

          <div className="border-t border-cream-300 pt-4 space-y-2 text-xs text-sf-ink-600">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setForgotEmailHelpOpen((open) => !open)}
                className="font-medium text-forest-800 underline hover:text-forest-900"
              >
                Forgot which email you used?
              </button>
              <Link
                to="/staff/login"
                className="font-medium text-forest-800 underline hover:text-forest-900"
              >
                Staff Portal Sign In →
              </Link>
            </div>
            {forgotEmailHelpOpen && (
              <div className="rounded-sm border border-cream-300 bg-white p-3 space-y-1 text-xs text-sf-ink-600">
                <p>
                  Check your inbox for a previous <strong>Vespera</strong> order confirmation or
                  verification code email to find your registered address.
                </p>
                <p>
                  You can also check out anytime without signing in, or track any order with your
                  order number at <strong>/track-order</strong>.
                </p>
              </div>
            )}
          </div>

          {/* Phone OTP stays disabled behind feature adapter per D-008 */}
          {!phoneOtpEnabled && (
            <div className="border-t border-cream-300 pt-4 flex items-start gap-2.5 text-xs text-sf-ink-600">
              <Smartphone className="h-4 w-4 shrink-0 text-sf-ink-400 mt-0.5" aria-hidden="true" />
              <span>Phone OTP sign-in is disabled for launch; use Email &amp; Password or Email OTP.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
