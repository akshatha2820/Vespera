import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignOut = vi.fn();
const mockRpc = vi.fn();
const mockEnsureCustomerProfile = vi.fn();

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
      onAuthStateChange: (...args) => mockOnAuthStateChange(...args),
      signOut: (...args) => mockSignOut(...args),
    },
    rpc: (...args) => mockRpc(...args),
  },
}));

vi.mock('@/services/storefrontService', () => ({
  ensureCustomerProfile: (...args) => mockEnsureCustomerProfile(...args),
}));

import { AuthProvider } from '@/context/AuthContext';
import { useAuth } from '@/hooks/useAuth';

function Probe() {
  const { loading, user, isStaff, isMasterAdmin, staffRole, sessionError } = useAuth();
  if (loading) {
    return <div>Verifying Session...</div>;
  }
  return (
    <div>
      <span data-testid="user-email">{user?.email || 'anon'}</span>
      <span data-testid="staff-flag">{String(isStaff)}</span>
      <span data-testid="master-flag">{String(isMasterAdmin)}</span>
      <span data-testid="role-slug">{staffRole || 'none'}</span>
      <span data-testid="session-error">{sessionError || ''}</span>
    </div>
  );
}

describe('AuthContext Resilience — Prevent Stale / Infinite Loading After Idle & Refresh', () => {
  let authListeners = [];

  beforeEach(() => {
    vi.clearAllMocks();
    authListeners = [];
    mockSignOut.mockResolvedValue({ error: null });
    mockEnsureCustomerProfile.mockResolvedValue(null);
    mockOnAuthStateChange.mockImplementation((cb) => {
      authListeners.push(cb);
      return {
        data: {
          subscription: {
            unsubscribe: vi.fn(),
          },
        },
      };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('never flashes or freezes loading during TOKEN_REFRESHED or same-user tab-regain SIGNED_IN', async () => {
    const userSession = {
      access_token: 'tok-1',
      user: { id: 'uid-admin-1', email: 'akshatha2820@gmail.com' },
    };

    mockGetSession.mockResolvedValue({ data: { session: userSession }, error: null });
    mockRpc.mockImplementation((fnName) => {
      if (fnName === 'get_my_permissions') {
        return Promise.resolve({
          data: [{ role_slug: 'master_admin', role_name: 'Master Admin', resource: 'orders', action: 'view' }],
          error: null,
        });
      }
      if (fnName === 'get_my_staff_context') {
        return Promise.resolve({ data: { requires_password_reset: false }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(await screen.findByTestId('user-email')).toHaveTextContent('akshatha2820@gmail.com');
    expect(screen.getByTestId('master-flag')).toHaveTextContent('true');

    // Now simulate an hour passing -> Supabase refreshes token in background, then delays RPCs.
    let resolveDelayedPerm;
    mockRpc.mockImplementation((fnName) => {
      if (fnName === 'get_my_permissions') {
        return new Promise((resolve) => {
          resolveDelayedPerm = resolve;
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    act(() => {
      for (const listener of authListeners) {
        listener('TOKEN_REFRESHED', {
          access_token: 'tok-2',
          user: { id: 'uid-admin-1', email: 'akshatha2820@gmail.com' },
        });
      }
    });

    // Must remain mounted cleanly without reverting to loading screen
    expect(screen.queryByText('Verifying Session...')).not.toBeInTheDocument();
    expect(screen.getByTestId('master-flag')).toHaveTextContent('true');

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.queryByText('Verifying Session...')).not.toBeInTheDocument();

    await act(async () => {
      resolveDelayedPerm?.({
        data: [{ role_slug: 'master_admin', role_name: 'Master Admin', resource: 'orders', action: 'view' }],
        error: null,
      });
    });

    expect(screen.getByTestId('role-slug')).toHaveTextContent('master_admin');
  });

  it('recovers cleanly via boot timeout if getSession stalls on browser lock or sleep wake', async () => {
    vi.useFakeTimers();
    mockGetSession.mockImplementation(() => new Promise(() => {}));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByText('Verifying Session...')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8500);
    });

    expect(screen.queryByText('Verifying Session...')).not.toBeInTheDocument();
    expect(screen.getByTestId('user-email')).toHaveTextContent('anon');
    expect(screen.getByTestId('session-error')).toHaveTextContent(/timed out/i);
  });

  it('preserves existing roles when background permission refresh times out, and clears cleanly on TOKEN_REFRESH_FAILED', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const staffSession = {
      access_token: 'tok-staff',
      user: { id: 'uid-staff-1', email: 'nikhil@vesperascent.com' },
    };

    mockGetSession.mockResolvedValue({ data: { session: staffSession }, error: null });
    mockRpc.mockImplementation((fnName) => {
      if (fnName === 'get_my_permissions') {
        return Promise.resolve({
          data: [{ role_slug: 'order_manager', role_name: 'Order Manager', resource: 'orders', action: 'view' }],
          error: null,
        });
      }
      return Promise.resolve({ data: { requires_password_reset: false }, error: null });
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('role-slug')).toHaveTextContent('order_manager');
    });

    // Simulate stalled RPC during background refresh after idle wake
    mockRpc.mockImplementation(() => new Promise(() => {}));

    act(() => {
      for (const listener of authListeners) {
        listener('TOKEN_REFRESHED', {
          access_token: 'tok-staff-2',
          user: { id: 'uid-staff-1', email: 'nikhil@vesperascent.com' },
        });
      }
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10500);
    });

    // UI did not freeze and existing verified role remained intact
    expect(screen.queryByText('Verifying Session...')).not.toBeInTheDocument();
    expect(screen.getByTestId('role-slug')).toHaveTextContent('order_manager');

    // Now simulate TOKEN_REFRESH_FAILED -> clears loading & shows session expiry cleanly
    act(() => {
      for (const listener of authListeners) {
        listener('TOKEN_REFRESH_FAILED', null);
      }
    });

    expect(screen.queryByText('Verifying Session...')).not.toBeInTheDocument();
    expect(screen.getByTestId('user-email')).toHaveTextContent('anon');
    expect(screen.getByTestId('session-error')).toHaveTextContent(/expired/i);
  });
});
