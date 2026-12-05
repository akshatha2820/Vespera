import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { StaffPage } from '@/pages/admin/StaffPage';
import StaffRoutes from '@/pages/staff/StaffPortalPages';
import { mapStaffError, validateStaffPasswordStrength } from '@/lib/rbac';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const mockUseAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/services/staffService', () => ({
  fetchStaffDashboardSummary: vi.fn(async () => ({
    pending_orders: 3,
    my_assigned_orders: 1,
    pending_requests: 0,
  })),
  fetchStaffNotifications: vi.fn(async () => []),
  touchStaffLastSeen: vi.fn(async () => true),
}));

const mockListStaffAndRoles = vi.fn();
const mockSetStaffActiveWithRevoke = vi.fn();

vi.mock('@/services/commerceService', () => ({
  listStaffAndRoles: (...args) => mockListStaffAndRoles(...args),
  listAdminRoles: vi.fn().mockResolvedValue([]),
  probeManageStaffHealth: vi.fn().mockResolvedValue({ deployed: true, status: 204 }),
  setStaffActiveWithRevoke: (...args) => mockSetStaffActiveWithRevoke(...args),
  linkExistingStaffAccount: vi.fn(),
  inviteStaffMember: vi.fn(),
  createStaffWithTempPassword: vi.fn(),
  resendStaffInvite: vi.fn(),
  resetStaffTempPassword: vi.fn(),
  forceSignOutStaff: vi.fn(),
  deleteUnusedStaffMember: vi.fn(),
  getStaffDetail: vi.fn(),
  updateStaffProfileAdmin: vi.fn(),
  changeStaffRole: vi.fn(),
  setUserPermissionOverride: vi.fn(),
}));

describe('Staff Creation Milestone S3 — End-to-End Security & Regression Matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListStaffAndRoles.mockResolvedValue({
      staff: [
        {
          user_id: '22222222-2222-4222-8222-222222222222',
          role_id: '11111111-1111-4111-8111-111111111113',
          is_active: true,
          profile: {
            id: '22222222-2222-4222-8222-222222222222',
            full_name: 'Nikhil Rao',
            email: 'nikhil@vesperascent.com',
            phone: null,
            is_active: true,
            requires_password_reset: false,
            last_seen_at: null,
          },
          role: {
            id: '11111111-1111-4111-8111-111111111113',
            slug: 'fulfilment_staff',
            name: 'Fulfilment Staff',
          },
        },
      ],
      roles: [
        { id: '11111111-1111-4111-8111-111111111111', slug: 'master_admin', name: 'Master Admin' },
        { id: '11111111-1111-4111-8111-111111111112', slug: 'store_manager', name: 'Store Manager' },
        {
          id: '11111111-1111-4111-8111-111111111113',
          slug: 'fulfilment_staff',
          name: 'Fulfilment Staff',
        },
      ],
      permissions: [
        { id: 'p-1', resource: 'orders', action: 'view' },
        { id: 'p-2', resource: 'pricing', action: 'edit' },
        { id: 'p-3', resource: 'staff', action: 'create' },
        { id: 'p-4', resource: 'staff', action: 'edit' },
      ],
      rolePermissions: [
        { role_id: '11111111-1111-4111-8111-111111111112', permission_id: 'p-1' },
        { role_id: '11111111-1111-4111-8111-111111111112', permission_id: 'p-2' },
        { role_id: '11111111-1111-4111-8111-111111111113', permission_id: 'p-1' },
      ],
    });
  });

  it('redirects staff with requiresPasswordReset away from /admin/* straight to /staff reset', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'nikhil@vesperascent.com' },
      loading: false,
      isStaff: true,
      requiresPasswordReset: true,
      staffRoleName: 'Fulfilment Staff',
      can: () => false,
      completeStaffPasswordReset: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/admin/orders']}>
        <Routes>
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute resource="orders">
                <div>Secret Admin Orders</div>
              </ProtectedRoute>
            }
          />
          <Route path="/staff/*" element={<StaffRoutes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Secret Admin Orders')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /Set Your New Password/i })).toBeInTheDocument();
  });

  it('shows only active permitted modules after /staff forced password change is complete', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'nikhil@vesperascent.com' },
      loading: false,
      isStaff: true,
      isMasterAdmin: false,
      requiresPasswordReset: false,
      staffRoleName: 'Fulfilment Staff',
      staffContext: { full_name: 'Nikhil Rao', requires_password_reset: false },
      permissions: [
        { resource: 'orders', action: 'view' },
        { resource: 'shipments', action: 'edit' },
      ],
      can: (res) => res === 'orders' || res === 'shipments',
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff/*" element={<StaffRoutes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Welcome, Nikhil Rao/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Orders & Shipments$/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Inventory & Stock/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open Admin Studio/i })).not.toBeInTheDocument();
  });

  it('excludes Master Admin and higher-privilege roles from non-Master-Admin staff creators', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'delegated-admin', email: 'hr@vesperascent.com' },
      isMasterAdmin: false,
      can: (res, act) =>
        (res === 'staff' && ['view', 'create', 'edit'].includes(act)) ||
        (res === 'orders' && act === 'view'),
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Nikhil Rao');
    fireEvent.click(screen.getByRole('button', { name: /Add Staff/i }));

    const roleSelect = screen.getByLabelText(/Assigned Role/i);
    const options = Array.from(roleSelect.querySelectorAll('option')).map((o) => o.textContent);
    expect(options).not.toContain('Master Admin');
    // Store Manager holds pricing:edit which delegated caller lacks
    expect(options).not.toContain('Store Manager');
    expect(options).toContain('Fulfilment Staff');
  });

  it('requires confirmation before deactivating a staff member and triggers revocation path', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'admin-1', email: 'akshatha2820@gmail.com' },
      isMasterAdmin: true,
      can: () => true,
    });
    mockSetStaffActiveWithRevoke.mockResolvedValue({ ok: true });

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Nikhil Rao');
    fireEvent.click(screen.getByRole('button', { name: /^Deactivate$/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: /Deactivate Staff Account/i }),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Deactivate$/i }));

    await waitFor(() => {
      expect(mockSetStaffActiveWithRevoke).toHaveBeenCalledWith(
        '22222222-2222-4222-8222-222222222222',
        false,
        'Updated from staff list',
      );
    });
  });

  it('rejects weak passwords cleanly and keeps activity logs and repo free of secrets', () => {
    expect(validateStaffPasswordStrength('abc').valid).toBe(false);
    expect(validateStaffPasswordStrength('alllowercase12').valid).toBe(false);
    expect(validateStaffPasswordStrength('NoDigitsHere!').valid).toBe(false);
    expect(mapStaffError(new Error('LAST_MASTER_ADMIN'))).toMatch(/last active Master Admin/i);

    const sql = fs.readFileSync(path.join(ROOT, 'database/database_setup.sql'), 'utf8');
    // Ensure Section 51/52 RPCs enforce server-side checks & never log temporary secrets
    expect(sql).toContain('ESCALATION_DENIED');
    expect(sql).toContain('RESET_REQUIRED');
    expect(sql).toContain('STAFF_HAS_HISTORY');
    expect(sql).toContain("'staff_account_created'");
    expect(sql).toContain("'staff_sessions_revoked'");
    expect(sql).toContain("'staff_account_deleted_unused'");

    const edgeSource = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/manage-staff/index.ts'),
      'utf8',
    );
    expect(edgeSource).toContain('staff_temp_password_reset');
    expect(edgeSource).not.toMatch(/p_metadata:\s*\{[^}]*(password|token|link)/i);
  });
});
