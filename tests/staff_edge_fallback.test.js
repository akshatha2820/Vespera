import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockInvoke = vi.fn();
const mockRpc = vi.fn();
const mockResend = vi.fn();
const mockResetPasswordForEmail = vi.fn();

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabase: () => ({
    functions: { invoke: mockInvoke },
    rpc: mockRpc,
    auth: {
      resend: mockResend,
      resetPasswordForEmail: mockResetPasswordForEmail,
    },
  }),
  createEphemeralAuthClient: vi.fn(),
}));

import {
  deleteUnusedStaffMember,
  resendStaffInvite,
  resetStaffTempPassword,
} from '@/services/commerceService';

describe('Staff Lifecycle Edge Fallbacks when manage-staff is 404', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockResolvedValue({
      data: null,
      error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
    });
    mockRpc.mockImplementation(async (fn) => {
      if (fn === 'list_staff_detail') {
        return { data: { profile: { email: 'staff@vesperascent.com' } }, error: null };
      }
      return { data: 1, error: null };
    });
    mockResend.mockResolvedValue({ error: null });
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it('falls back to mark_staff_password_reset_required + resetPasswordForEmail on Reset Password', async () => {
    const res = await resetStaffTempPassword('user-1');
    expect(mockRpc).toHaveBeenCalledWith('mark_staff_password_reset_required', {
      p_user_id: 'user-1',
      p_required: true,
    });
    expect(mockRpc).toHaveBeenCalledWith('revoke_staff_sessions', { p_user_id: 'user-1' });
    expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
      'staff@vesperascent.com',
      expect.any(Object),
    );
    expect(res).toMatchObject({ ok: true, edgeFallback: true, email: 'staff@vesperascent.com' });
  });

  it('falls back to auth resend or password reset email on Resend Invite', async () => {
    const res = await resendStaffInvite('user-1');
    expect(mockResend).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'signup', email: 'staff@vesperascent.com' }),
    );
    expect(res).toMatchObject({ ok: true, edgeFallback: true });
  });

  it('throws EDGE_DELETE_REQUIRES_DEPLOY instead of creation guidance when deleting unused staff', async () => {
    await expect(deleteUnusedStaffMember('user-1')).rejects.toThrow(/EDGE_DELETE_REQUIRES_DEPLOY/);
  });
});
