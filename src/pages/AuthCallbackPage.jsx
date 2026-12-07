import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { sanitizeRelativeRedirect } from '@/lib/appUrl';
import { supabase } from '@/lib/supabase';
import { RouteMeta } from '@/components/storefront/RouteMeta';

/**
 * Handles Supabase Auth email verification, OTP magic links, PKCE `?code=` callbacks,
 * and cross-device password-recovery links cleanly even on hard refresh.
 */
export function AuthCallbackPage() {
  const location = useLocation();
  const {
    user,
    loading,
    isStaff = false,
    isMasterAdmin = false,
    requiresPasswordReset = false,
    passwordRecoveryPending = false,
  } = useAuth();

  const [exchanging, setExchanging] = useState(false);
  const [callbackError, setCallbackError] = useState(null);

  const params = useMemo(() => {
    const query = new URLSearchParams(location.search);
    const hashStr = location.hash?.startsWith('#') ? location.hash.slice(1) : location.hash || '';
    const hash = new URLSearchParams(hashStr);
    return {
      code: query.get('code'),
      type: query.get('type') || hash.get('type') || '',
      next: sanitizeRelativeRedirect(query.get('next'), '/account'),
      errorDesc:
        query.get('error_description') ||
        hash.get('error_description') ||
        query.get('error') ||
        hash.get('error') ||
        '',
    };
  }, [location.search, location.hash]);

  useEffect(() => {
    let active = true;
    if (params.errorDesc) {
      setCallbackError(params.errorDesc);
      return () => {
        active = false;
      };
    }

    if (!params.code || !supabase?.auth?.exchangeCodeForSession) {
      return () => {
        active = false;
      };
    }

    setExchanging(true);
    supabase.auth
      .exchangeCodeForSession(params.code)
      .then(({ error }) => {
        if (active && error) {
          setCallbackError(error.message || 'Verification link could not be validated.');
        }
      })
      .catch((err) => {
        if (active) {
          setCallbackError(err?.message || 'Unable to verify authentication link.');
        }
      })
      .finally(() => {
        if (active) setExchanging(false);
      });

    return () => {
      active = false;
    };
  }, [params.code, params.errorDesc]);

  if (callbackError) {
    return (
      <main className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
        <RouteMeta title="Authentication Error" noindex />
        <div className="max-w-md w-full rounded-md border border-cream-300 bg-cream-50 p-8 text-center space-y-4 shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-semantic-error" aria-hidden="true" />
          <h1 className="font-serif text-3xl text-sf-ink-900">Link Expired or Invalid</h1>
          <p role="alert" className="text-sm text-sf-ink-600">
            {callbackError}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/sign-in"
              className="inline-flex h-10 items-center rounded-pill bg-forest-800 px-5 text-xs font-medium text-cream-50 hover:bg-forest-600"
            >
              Customer Sign In
            </Link>
            <Link
              to="/staff/login"
              className="inline-flex h-10 items-center rounded-pill border border-forest-800 px-5 text-xs font-medium text-forest-800 hover:bg-cream-200"
            >
              Staff Sign In
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (loading || exchanging) {
    return (
      <main className="min-h-screen bg-cream-100 flex items-center justify-center p-6" aria-busy="true">
        <RouteMeta title="Verifying Authentication" noindex />
        <div className="text-center space-y-3">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-forest-800" aria-hidden="true" />
          <p className="font-serif text-2xl text-sf-ink-900">Verifying your Vespera session…</p>
        </div>
      </main>
    );
  }

  if (passwordRecoveryPending || params.type === 'recovery') {
    if (params.next.startsWith('/staff') || (isStaff && !isMasterAdmin)) {
      return <Navigate to="/staff/login" replace />;
    }
    if (params.next.startsWith('/login') || params.next.startsWith('/admin') || isMasterAdmin) {
      return <Navigate to="/login" replace />;
    }
    return <Navigate to="/sign-in" replace />;
  }

  if (user) {
    if (requiresPasswordReset || (isStaff && !isMasterAdmin)) {
      return <Navigate to="/staff" replace />;
    }
    if (isMasterAdmin && (params.next.startsWith('/admin') || params.next === '/login')) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to={params.next} replace />;
  }

  return (
    <main className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
      <RouteMeta title="Email Verified" noindex />
      <div className="max-w-md w-full rounded-md border border-cream-300 bg-cream-50 p-8 text-center space-y-4 shadow-sm">
        <CheckCircle2 className="mx-auto h-10 w-10 text-semantic-success" aria-hidden="true" />
        <h1 className="font-serif text-3xl text-sf-ink-900">Verification Confirmed</h1>
        <p className="text-sm text-sf-ink-600">
          Your email link has been processed. Continue to sign in to your Vespera account.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to={params.next.startsWith('/staff') ? '/staff/login' : '/sign-in'}
            className="inline-flex h-10 items-center rounded-pill bg-forest-800 px-5 text-xs font-medium text-cream-50 hover:bg-forest-600"
          >
            Continue to Sign In
          </Link>
          <Link
            to="/"
            className="inline-flex h-10 items-center rounded-pill border border-forest-800 px-5 text-xs font-medium text-forest-800 hover:bg-cream-200"
          >
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
}
