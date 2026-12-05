import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import {
  hasGrantedPermission,
  mapStaffError,
  validateStaffPasswordStrength,
} from '@/lib/rbac';
import { StaffPage } from '@/pages/admin/StaffPage';
import StaffRoutes from '@/pages/staff/StaffPortalPages';

const mockUseAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockListStaffAndRoles = vi.fn();
const mockListAdminRoles = vi.fn();
const mockLinkExistingStaffAccount = vi.fn();
const mockSetStaffActiveStatus = vi.fn();
const mockGetStaffDetail = vi.fn();

vi.mock('@/services/commerceService', () => ({
  listStaffAndRoles: (...args) => mockListStaffAndRoles(...args),
  listAdminRoles: (...args) => mockListAdminRoles(...args),
  probeManageStaffHealth: vi.fn().mockResolvedValue({ deployed: true, status: 204 }),
  linkExistingStaffAccount: (...args) => mockLinkExistingStaffAccount(...args),
  setStaffActiveStatus: (...args) => mockSetStaffActiveStatus(...args),
  getStaffDetail: (...args) => mockGetStaffDetail(...args),
  updateStaffProfileAdmin: vi.fn(),
  changeStaffRole: vi.fn(),
  setUserPermissionOverride: vi.fn(),
}));

describe('Staff Creation Milestone S1 — RBAC Lock, Error Mapping, Path C & Forced Reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListAdminRoles.mockResolvedValue([]);
    mockListStaffAndRoles.mockResolvedValue({
      staff: [
        {
          user_id: 'staff-2',
          role_id: '11111111-1111-4111-8111-111111111112',
          is_active: true,
          profile: {
            id: 'staff-2',
            full_name: 'Meera Nair',
            email: 'meera@vesperascent.com',
            phone: '+91 9876543210',
            is_active: true,
            requires_password_reset: true,
            last_seen_at: null,
          },
          role: { id: '11111111-1111-4111-8111-111111111112', slug: 'store_manager', name: 'Store Manager' },
        },
      ],
      roles: [
        { id: '11111111-1111-4111-8111-111111111111', slug: 'master_admin', name: 'Master Admin' },
        { id: '11111111-1111-4111-8111-111111111112', slug: 'store_manager', name: 'Store Manager' },
        { id: '11111111-1111-4111-8111-111111111113', slug: 'fulfilment_staff', name: 'Fulfilment Staff' },
      ],
      permissions: [
        { id: 'p-1', resource: 'orders', action: 'view' },
        { id: 'p-2', resource: 'staff', action: 'create' },
      ],
      rolePermissions: [{ role_id: '11111111-1111-4111-8111-111111111112', permission_id: 'p-1' }],
    });
  });

  it('denies all operational permissions while requiresPasswordReset is true even for master_admin', () => {
    expect(hasGrantedPermission([], 'master_admin', 'orders', 'view', true)).toBe(false);
    expect(hasGrantedPermission([], 'master_admin', 'staff', 'create', true)).toBe(false);
    expect(hasGrantedPermission([], 'store_manager', 'staff_self_reset', 'edit', true)).toBe(true);
    expect(hasGrantedPermission([], 'master_admin', 'staff', 'create', false)).toBe(true);
  });

  it('validates staff password strength and maps backend error codes cleanly', () => {
    expect(validateStaffPasswordStrength('weak123').valid).toBe(false);
    expect(validateStaffPasswordStrength('VesperaStaff10!').valid).toBe(true);

    expect(mapStaffError(new Error('CUSTOMER_ACCOUNT_CONFLICT: customer exists'))).toMatch(
      /customer account/i,
    );
    expect(mapStaffError(new Error('AUTH_USER_NOT_FOUND: missing'))).toMatch(
      /No Supabase Auth user/i,
    );
    expect(mapStaffError(new Error('ESCALATION_DENIED: higher role'))).toMatch(
      /do not have permission/i,
    );
    expect(mapStaffError(new Error('FunctionsFetchError: Failed to fetch'))).toMatch(
      /not deployed yet/i,
    );
  });

  it('hides Add Staff when lacking staff:create permission and handles Path C + customer conflict when Master Admin', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'viewer-1', email: 'viewer@vesperascent.com' },
      isMasterAdmin: false,
      can: (res, act) => res === 'staff' && act === 'view',
    });

    const { unmount } = render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Meera Nair')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Staff/i })).not.toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      user: { id: 'admin-1', email: 'akshatha2820@gmail.com' },
      isMasterAdmin: true,
      can: () => true,
    });
    mockLinkExistingStaffAccount
      .mockRejectedValueOnce(new Error('CUSTOMER_ACCOUNT_CONFLICT: customer exists'))
      .mockResolvedValueOnce({ user_id: 'u-new' });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Meera Nair');
    fireEvent.click(screen.getByRole('button', { name: /Add Staff/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Link Existing Account/i }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Kulkarni' } });
    fireEvent.change(screen.getByLabelText(/Auth Account Email/i), {
      target: { value: 'rohan@vesperascent.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Link Staff Account/i }));

    expect(
      await screen.findByText(/Existing Customer Account Detected/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByLabelText(/I confirm converting this existing customer account/i),
    );
    fireEvent.click(screen.getByRole('button', { name: /Link Staff Account/i }));

    await waitFor(() => {
      expect(mockLinkExistingStaffAccount).toHaveBeenCalledTimes(2);
    });
    expect(mockLinkExistingStaffAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({
        email: 'rohan@vesperascent.com',
        confirmCustomerConversion: true,
      }),
    );
  });

  it('routes first-login /staff user with requiresPasswordReset directly to Set Your New Password', async () => {
    const mockReset = vi.fn().mockResolvedValue({ error: null });
    mockUseAuth.mockReturnValue({
      user: { id: 'staff-2', email: 'meera@vesperascent.com' },
      loading: false,
      isStaff: true,
      isMasterAdmin: false,
      staffRoleName: 'Store Manager',
      staffContext: { full_name: 'Meera Nair', requires_password_reset: true },
      requiresPasswordReset: true,
      permissions: [{ resource: 'staff_self_reset', action: 'edit' }],
      completeStaffPasswordReset: mockReset,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff/*" element={<StaffRoutes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Set Your New Password/i })).toBeInTheDocument();
    expect(screen.queryByText(/Your Active Permissions/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^New Password/i), {
      target: { value: 'VesperaStaff10!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'VesperaStaff10!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Password & Continue/i }));

    await waitFor(() => {
      expect(mockReset).toHaveBeenCalledWith('VesperaStaff10!');
    });
  });

  it('blocks deactivated or non-staff users on /staff', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'ex-staff', email: 'ex@vesperascent.com' },
      loading: false,
      isStaff: false,
      requiresPasswordReset: false,
      permissions: [],
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff/*" element={<StaffRoutes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /Access Revoked or Unassigned/i }),
    ).toBeInTheDocument();
  });

  it('fetches fallback roles via listAdminRoles if initial list is empty without wiping typed input', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'admin-1', email: 'akshatha2820@gmail.com' },
      isMasterAdmin: true,
      can: () => true,
    });
    mockListStaffAndRoles.mockResolvedValueOnce({
      staff: [],
      roles: [],
      permissions: [],
      rolePermissions: [],
    });
    mockListAdminRoles.mockResolvedValueOnce([
      { id: '11111111-1111-4111-8111-111111111112', slug: 'store_manager', name: 'Store Manager' },
    ]);

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Add Staff/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Aarav Sen' } });

    expect(await screen.findByRole('option', { name: 'Store Manager' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Aarav Sen');
  });
});
