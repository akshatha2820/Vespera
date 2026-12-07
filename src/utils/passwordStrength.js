export function evaluateCustomerPassword(password, minLength = 8) {
  const value = String(password || '');
  const checks = {
    minLength: value.length >= minLength,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecial: /[^A-Za-z0-9]/.test(value),
  };

  let passed = 0;
  if (checks.minLength) passed += 1;
  if (checks.hasUpper && checks.hasLower) passed += 1;
  if (checks.hasNumber) passed += 1;
  if (checks.hasSpecial) passed += 1;

  const score = value.length === 0 ? 0 : Math.max(1, passed);
  const labelMap = {
    0: 'Enter password',
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };

  return {
    score,
    label: labelMap[score] || 'Weak',
    checks,
    meetsMinimum: checks.minLength && checks.hasLower && (checks.hasUpper || checks.hasNumber),
  };
}

export function formatFriendlyAuthError(rawError) {
  const msg = String(rawError?.message || rawError || '').trim();
  if (!msg) return null;

  if (/rate limit|over_email_send_rate_limit|too many requests|429/i.test(msg)) {
    return 'Email sending limit reached temporarily. Wait a few minutes before requesting another email, or sign in directly with your email and password.';
  }
  if (/user already registered|already exists/i.test(msg)) {
    return 'An account with this email already exists. Switch to Sign In or use Forgot Password to access it.';
  }
  if (/email not confirmed/i.test(msg)) {
    return 'Please verify your email address from your inbox before signing in, or use Email OTP.';
  }
  return msg;
}
