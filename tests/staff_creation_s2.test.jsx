import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StaffPage } from '@/pages/admin/StaffPage';
import { mapStaffError } from '@/lib/rbac';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const mockUseAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockListStaffAndRoles = vi.fn();
const mockInviteStaffMember = vi.fn();
const mockCreateStaffWithTempPassword = vi.fn();
const mockResendStaffInvite = vi.fn();
const mockResetStaffTempPassword = vi.fn();
const mockForceSignOutStaff = vi.fn();
const mockDeleteUnusedStaffMember = vi.fn();
const mockGetStaffDetail = vi.fn();
const mockSetStaffActiveWithRevoke = vi.fn();

vi.mock('@/services/commerceService', () => ({
  listStaffAndRoles: (...args) => mockListStaffAndRoles(...args),
  listAdminRoles: vi.fn().mockResolvedValue([]),
  probeManageStaffHealth: vi.fn().mockResolvedValue({ deployed: true, status: 204 }),
  inviteStaffMember: (...args) => mockInviteStaffMember(...args),
  createStaffWithTempPassword: (...args) => mockCreateStaffWithTempPassword(...args),
  resendStaffInvite: (...args) => mockResendStaffInvite(...args),
  resetStaffTempPassword: (...args) => mockResetStaffTempPassword(...args),
  forceSignOutStaff: (...args) => mockForceSignOutStaff(...args),
  deleteUnusedStaffMember: (...args) => mockDeleteUnusedStaffMember(...args),
  getStaffDetail: (...args) => mockGetStaffDetail(...args),
  setStaffActiveWithRevoke: (...args) => mockSetStaffActiveWithRevoke(...args),
  linkExistingStaffAccount: vi.fn(),
  updateStaffProfileAdmin: vi.fn(),
  changeStaffRole: vi.fn(),
  setUserPermissionOverride: vi.fn(),
}));

describe('Staff Creation Milestone S2 — Paths A & B, One-Time Credentials & Edge Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: '11111111-1111-4111-8111-111111111199', email: 'akshatha2820@gmail.com' },
      isMasterAdmin: true,
      can: () => true,
    });
    mockListStaffAndRoles.mockResolvedValue({
      staff: [
        {
          user_id: '22222222-2222-4222-8222-222222222222',
          role_id: '11111111-1111-4111-8111-111111111112',
          is_active: true,
          profile: {
            id: '22222222-2222-4222-8222-222222222222',
            full_name: 'Kavya Sharma',
            email: 'kavya@vesperascent.com',
            phone: '+91 98765 00112',
            is_active: true,
            requires_password_reset: true,
            last_seen_at: null,
          },
          role: {
            id: '11111111-1111-4111-8111-111111111112',
            slug: 'store_manager',
            name: 'Store Manager',
          },
        },
      ],
      roles: [
        { id: '11111111-1111-4111-8111-111111111111', slug: 'master_admin', name: 'Master Admin' },
        { id: '11111111-1111-4111-8111-111111111112', slug: 'store_manager', name: 'Store Manager' },
      ],
      permissions: [{ id: 'p-1', resource: 'orders', action: 'view' }],
      rolePermissions: [{ role_id: '11111111-1111-4111-8111-111111111112', permission_id: 'p-1' }],
    });
  });

  it('creates staff via Path B Temporary Password, shows one-time password, and wipes it on close', async () => {
    mockCreateStaffWithTempPassword.mockResolvedValue({
      ok: true,
      temporary_password: 'Vsp!9xQm#4KpZr2W',
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Kavya Sharma');
    fireEvent.click(screen.getByRole('button', { name: /Add Staff/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Temporary Password/i }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Arjun Dev' } });
    fireEvent.change(screen.getByLabelText(/Auth Account Email/i), {
      target: { value: 'arjun@vesperascent.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Temporary Password/i), {
      target: { value: 'CustomTemp2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create With Temp Password/i }));

    await waitFor(() => {
      expect(mockCreateStaffWithTempPassword).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'arjun@vesperascent.com',
          temporaryPassword: 'CustomTemp2026!',
        }),
      );
    });

    expect(await screen.findByText('Vsp!9xQm#4KpZr2W')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /One-Time Staff Credentials/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Send via Email App/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:arjun%40vesperascent.com'),
    );

    fireEvent.click(screen.getByRole('button', { name: /I Saved These Credentials — Close/i }));
    await waitFor(() => {
      expect(screen.queryByText('Vsp!9xQm#4KpZr2W')).not.toBeInTheDocument();
    });
  });

  it('sends invite email via Path A and maps SMTP / existing-user errors cleanly', async () => {
    mockInviteStaffMember
      .mockRejectedValueOnce(new Error('EMAIL_DELIVERY_FAILED: smtp missing'))
      .mockResolvedValueOnce({ ok: true });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Kavya Sharma');
    fireEvent.click(screen.getByRole('button', { name: /Add Staff/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Send Invite Email/i }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Tara Menon' } });
    fireEvent.change(screen.getByLabelText(/Auth Account Email/i), {
      target: { value: 'tara@vesperascent.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));

    expect(await screen.findByText(/Check your Custom SMTP provider settings/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));
    await waitFor(() => {
      expect(mockInviteStaffMember).toHaveBeenCalledTimes(2);
    });
  });

  it('executes Resend Invite, Force Sign-Out, and Reset Password from StaffDetailModal', async () => {
    mockGetStaffDetail.mockResolvedValue({
      profile: {
        id: '22222222-2222-4222-8222-222222222222',
        full_name: 'Kavya Sharma',
        email: 'kavya@vesperascent.com',
        phone: '+91 98765 00112',
        is_active: true,
        requires_password_reset: true,
        created_at: '2026-12-05T04:00:00Z',
        last_seen_at: null,
      },
      role: {
        id: '11111111-1111-4111-8111-111111111112',
        slug: 'store_manager',
        name: 'Store Manager',
      },
      overrides: [],
      effective_permissions: [{ resource: 'orders', action: 'view' }],
      recent_activity: [],
    });
    mockResendStaffInvite.mockResolvedValue({ ok: true });
    mockForceSignOutStaff.mockResolvedValue({ ok: true, sessions_revoked: 2 });
    mockResetStaffTempPassword.mockResolvedValue({
      ok: true,
      mode: 'temp_password',
      temporary_password: 'Reset!8LpQv4Mn2Z',
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Kavya Sharma');
    fireEvent.click(screen.getByRole('button', { name: /Manage/i }));

    expect(await screen.findByText(/Security & Session Controls/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Resend Invite/i }));
    await waitFor(() => {
      expect(mockResendStaffInvite).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
    });

    fireEvent.click(screen.getByRole('button', { name: /Force Sign-Out/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Sign Out Sessions/i }));
    await waitFor(() => {
      expect(mockForceSignOutStaff).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
    });

    fireEvent.click(screen.getByRole('button', { name: /^Reset Password$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm Reset Password$/i }));
    expect(await screen.findByText('Reset!8LpQv4Mn2Z')).toBeInTheDocument();
  });

  it('maps Edge error codes and enforces server-side security invariants in manage-staff/index.ts', () => {
    expect(mapStaffError(new Error('AUTH_USER_EXISTS: dup'))).toMatch(/Link Existing Account/i);
    expect(mapStaffError(new Error('STAFF_HAS_HISTORY: used'))).toMatch(/Deactivate it instead/i);
    expect(mapStaffError(new Error('EDGE_DELETE_REQUIRES_DEPLOY: missing'))).toMatch(
      /deactivate this staff account instead/i,
    );

    const edgeSource = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/manage-staff/index.ts'),
      'utf8',
    );
    expect(edgeSource).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(edgeSource).toContain("callerClient.rpc('get_my_permissions')");
    expect(edgeSource).toContain('verify_staff_creation_preflight');
    expect(edgeSource).toContain('check_and_increment_staff_rate_limit');
    expect(edgeSource).toContain('adminClient.auth.admin.deleteUser');
    expect(edgeSource).toContain('crypto.getRandomValues');
    expect(edgeSource).toContain('vercel\\.app');
    expect(edgeSource).not.toContain('--no-verify-jwt');
  });
});
