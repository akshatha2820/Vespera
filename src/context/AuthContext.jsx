import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { buildAppUrl } from '@/lib/appUrl';
import { hasGrantedPermission, validateStaffPasswordStrength } from '@/lib/rbac';
import { AuthContext } from '@/hooks/useAuth';
import { ensureCustomerProfile } from '@/services/storefrontService';

const AUTH_BOOT_TIMEOUT_MS = 8_000;
const PERMISSIONS_TIMEOUT_MS = 10_000;

function formatAuthError(error) {
  const msg = error?.message ?? null;
  if (!msg) return null;
  if (/email rate limit exceeded/i.test(msg)) {
    return 'Email rate limit reached on Supabase default mailer (~2–4 emails/hr). Use Email & Password Sign In, Guest Checkout, or turn off "Confirm email" in Supabase Auth -> Providers -> Email.';
  }
  return msg;
}

function withTimeout(promise, ms, label = 'Request') {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });
  return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [staffRole, setStaffRole] = useState(null);
  const [staffRoleName, setStaffRoleName] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [staffContext, setStaffContext] = useState(null);
  const [requiresPasswordReset, setRequiresPasswordReset] = useState(false);
  const [customerProfile, setCustomerProfile] = useState(null);
  const [sessionError, setSessionError] = useState(null);
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
  const permReqIdRef = useRef(0);
  const loadedUserIdRef = useRef(null);
  const deferredPermTimerRef = useRef(null);

  const requestPasswordReset = async (email, redirectPath = '/sign-in') => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Please enter your email address.');
    }
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Authentication service is not configured.');
    }
    const safePath = String(redirectPath || '/sign-in').startsWith('/')
      ? redirectPath
      : `/${redirectPath}`;
    const redirectTo = buildAppUrl(`/auth/callback?next=${encodeURIComponent(safePath)}`);
    const { error } = await supabase.auth.resetPasswordForEmail(
      cleanEmail,
      redirectTo ? { redirectTo } : undefined
    );
    if (error) {
      throw new Error(error.message || 'Unable to send password reset email.');
    }
    return true;
  };

  const completePasswordRecovery = async (newPassword, { isStaffFlow = false } = {}) => {
    const pwd = String(newPassword || '');
    const minLen = isStaffFlow ? 10 : 8;
    if (pwd.length < minLen) {
      throw new Error(`Password must be at least ${minLen} characters.`);
    }
    if (isStaffFlow && (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/[0-9]/.test(pwd))) {
      throw new Error('Staff password must include uppercase, lowercase, and a number.');
    }
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Authentication service is not configured.');
    }
    const { data, error } = await supabase.auth.updateUser({ password: pwd });
    if (error) {
      throw new Error(error.message || 'Unable to update password.');
    }
    try {
      await supabase.rpc('clear_requires_password_reset');
    } catch {
      // Safe no-op for customer accounts or environments without staff RPC
    }
    setRequiresPasswordReset(false);
    setPasswordRecoveryPending(false);
    return data?.user ?? null;
  };

  const loadPermissions = useCallback(async (activeSession, options = {}) => {
    const reqId = ++permReqIdRef.current;
    const activeUserId = activeSession?.user?.id ?? null;

    if (!supabase || !activeSession || !activeUserId) {
      loadedUserIdRef.current = null;
      setStaffRole(null);
      setStaffRoleName(null);
      setPermissions([]);
      setStaffContext(null);
      setRequiresPasswordReset(false);
      setCustomerProfile(null);
      setPermissionsLoading(false);
      return;
    }

    const silent =
      options.silent !== undefined
        ? Boolean(options.silent)
        : loadedUserIdRef.current === activeUserId;

    if (!silent) {
      setPermissionsLoading(true);
    }

    try {
      const [permOutcome, customerOutcome, staffCtxOutcome] = await Promise.allSettled([
        withTimeout(supabase.rpc('get_my_permissions'), PERMISSIONS_TIMEOUT_MS, 'get_my_permissions'),
        withTimeout(ensureCustomerProfile(), PERMISSIONS_TIMEOUT_MS, 'ensure_customer_profile'),
        withTimeout(
          supabase.rpc('get_my_staff_context'),
          PERMISSIONS_TIMEOUT_MS,
          'get_my_staff_context',
        ),
      ]);
      if (reqId !== permReqIdRef.current) return;

      const customer = customerOutcome.status === 'fulfilled' ? customerOutcome.value : null;
      if (customer !== null || !silent) {
        setCustomerProfile(customer ?? null);
      }

      const staffCtxRes =
        staffCtxOutcome.status === 'fulfilled' ? staffCtxOutcome.value : { data: null, error: null };
      const ctxData = staffCtxRes?.error ? null : staffCtxRes?.data ?? null;
      if (staffCtxOutcome.status === 'fulfilled' || !silent) {
        setStaffContext(ctxData);
      }

      if (permOutcome.status === 'rejected') {
        // Preserve already-verified permissions if a background refresh stalls or times out.
        if (!silent) {
          loadedUserIdRef.current = activeUserId;
          setStaffRole(null);
          setStaffRoleName(null);
          setPermissions([]);
          setRequiresPasswordReset(false);
        }
        return;
      }

      const { data, error } = permOutcome.value ?? {};
      if (error && silent) {
        return;
      }

      loadedUserIdRef.current = activeUserId;

      if (error || !Array.isArray(data) || data.length === 0) {
        setStaffRole(null);
        setStaffRoleName(null);
        setPermissions([]);
        setRequiresPasswordReset(false);
        return;
      }

      const resetPending = Boolean(
        ctxData?.requires_password_reset || data.some((row) => row.resource === 'staff_self_reset'),
      );
      setStaffRole(data[0]?.role_slug ?? null);
      setStaffRoleName(data[0]?.role_name ?? null);
      setPermissions(data.map((row) => ({ resource: row.resource, action: row.action })));
      setRequiresPasswordReset(resetPending);
    } finally {
      if (reqId === permReqIdRef.current) {
        setPermissionsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    withTimeout(supabase.auth.getSession(), AUTH_BOOT_TIMEOUT_MS, 'auth.getSession')
      .then(async ({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setSessionError(error.message);
        }
        const initialSession = data?.session ?? null;
        setSession(initialSession);
        await loadPermissions(initialSession, { silent: false });
      })
      .catch((err) => {
        if (!mounted) return;
        setSessionError(err?.message || 'Unable to verify session. Please retry or sign in again.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (deferredPermTimerRef.current) {
        clearTimeout(deferredPermTimerRef.current);
        deferredPermTimerRef.current = null;
      }

      if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESH_FAILED') {
        permReqIdRef.current += 1;
        loadedUserIdRef.current = null;
        setSession(null);
        setPasswordRecoveryPending(false);
        setStaffRole(null);
        setStaffRoleName(null);
        setPermissions([]);
        setStaffContext(null);
        setRequiresPasswordReset(false);
        setCustomerProfile(null);
        setPermissionsLoading(false);
        setLoading(false);
        if (event === 'TOKEN_REFRESH_FAILED') {
          setSessionError('Your session expired. Please sign in again.');
        }
        return;
      }

      setSessionError(null);
      setSession(nextSession ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryPending(true);
      }

      const nextUserId = nextSession?.user?.id ?? null;
      if (!nextUserId) {
        permReqIdRef.current += 1;
        loadedUserIdRef.current = null;
        setStaffRole(null);
        setStaffRoleName(null);
        setPermissions([]);
        setStaffContext(null);
        setRequiresPasswordReset(false);
        setCustomerProfile(null);
        setPermissionsLoading(false);
        return;
      }

      // Never unmount/lock UI on token refresh or same-user tab-regain events.
      const isBackgroundSameUser =
        event === 'TOKEN_REFRESHED' || nextUserId === loadedUserIdRef.current;

      if (!isBackgroundSameUser) {
        setPermissionsLoading(true);
      }

      // Defer RPC calls outside the synchronous onAuthStateChange callback so
      // @supabase/supabase-js releases its internal Auth lock before RPCs call getSession().
      deferredPermTimerRef.current = setTimeout(() => {
        deferredPermTimerRef.current = null;
        if (mounted) {
          void loadPermissions(nextSession, { silent: isBackgroundSameUser });
        }
      }, 0);
    });

    return () => {
      mounted = false;
      if (deferredPermTimerRef.current) {
        clearTimeout(deferredPermTimerRef.current);
        deferredPermTimerRef.current = null;
      }
      subscription.unsubscribe();
    };
  }, [loadPermissions]);

  const signInWithPassword = useCallback(async (email, password) => {
    if (!supabase) {
      return { error: 'Supabase is not configured. Check .env.local.' };
    }
    setSessionError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    return { error: error?.message ?? null };
  }, []);

  const signUpWithPassword = useCallback(
    async ({ email, password, fullName = '', phone = '' }) => {
      if (!supabase) {
        return { error: 'Supabase is not configured.', needsConfirmation: false };
      }
      setSessionError(null);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: buildAppUrl('/auth/callback?next=/sign-in'),
          data: {
            full_name: fullName.trim() || undefined,
            phone: phone.trim() || undefined,
          },
        },
      });
      if (error) {
        return { error: formatAuthError(error), needsConfirmation: false };
      }
      if (data?.session) {
        const profile = await ensureCustomerProfile({
          full_name: fullName.trim() || null,
          phone: phone.trim() || null,
        }).catch(() => null);
        if (profile) setCustomerProfile(profile);
        return { error: null, needsConfirmation: false };
      }
      return { error: null, needsConfirmation: true };
    },
    [],
  );

  const sendEmailOtp = useCallback(async (email) => {
    if (!supabase) {
      return { error: 'Supabase is not configured. Check .env.' };
    }
    setSessionError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: buildAppUrl('/auth/callback?next=/login'),
      },
    });
    return { error: formatAuthError(error) };
  }, []);

  const sendCustomerEmailOtp = useCallback(async (email) => {
    if (!supabase) {
      return { error: 'Supabase is not configured. Check .env.' };
    }
    setSessionError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: buildAppUrl('/auth/callback?next=/account'),
      },
    });
    return { error: formatAuthError(error) };
  }, []);

  const verifyEmailOtp = useCallback(async (email, token) => {
    if (!supabase) {
      return { error: 'Supabase is not configured.' };
    }
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: 'email',
    });
    return { error: error?.message ?? null };
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    permReqIdRef.current += 1;
    loadedUserIdRef.current = null;
    if (deferredPermTimerRef.current) {
      clearTimeout(deferredPermTimerRef.current);
      deferredPermTimerRef.current = null;
    }
    await supabase.auth.signOut().catch(() => null);
    setSession(null);
    setStaffRole(null);
    setStaffRoleName(null);
    setPermissions([]);
    setStaffContext(null);
    setRequiresPasswordReset(false);
    setCustomerProfile(null);
    setPermissionsLoading(false);
    setLoading(false);
  }, []);

  const completeStaffPasswordReset = useCallback(
    async (newPassword) => {
      if (!supabase || !session?.user) {
        return { error: 'An active staff session is required.' };
      }
      const strength = validateStaffPasswordStrength(newPassword);
      if (!strength.valid) {
        return { error: strength.error };
      }
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        return { error: updateErr.message };
      }
      const { error: rpcErr } = await supabase.rpc('clear_requires_password_reset');
      if (rpcErr) {
        return { error: rpcErr.message };
      }
      const { data: sessionData } = await supabase.auth.getSession();
      await loadPermissions(sessionData?.session ?? session);
      return { error: null };
    },
    [loadPermissions, session],
  );

  const can = useCallback(
    (resource, action = 'view') =>
      hasGrantedPermission(permissions, staffRole, resource, action, requiresPasswordReset),
    [permissions, staffRole, requiresPasswordReset],
  );

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading: loading || permissionsLoading,
        isConfigured: isSupabaseConfigured,
        staffRole,
        staffRoleName,
        permissions,
        staffContext,
        requiresPasswordReset,
        customerProfile,
        setCustomerProfile,
        phoneOtpEnabled: false,
        isStaff: staffRole !== null,
        isMasterAdmin: staffRole === 'master_admin' && !requiresPasswordReset,
        sessionError,
        passwordRecoveryPending,
        can,
        signInWithPassword,
        signUpWithPassword,
        sendEmailOtp,
        sendCustomerEmailOtp,
        verifyEmailOtp,
        signOut,
        completeStaffPasswordReset,
        requestPasswordReset,
        completePasswordRecovery,
        refreshPermissions: () => loadPermissions(session),
        refreshCustomerProfile: async () => {
          const profile = await ensureCustomerProfile().catch(() => null);
          setCustomerProfile(profile);
          return profile;
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
