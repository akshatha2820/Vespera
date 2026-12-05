import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import StaffRoutes from '@/pages/staff/StaffPortalPages';
import { StaffOrdersPage } from '@/pages/staff/StaffOrdersPage';
import { StaffInventoryPage } from '@/pages/staff/StaffInventoryPage';
import { StaffProductsPage } from '@/pages/staff/StaffProductsPage';
import { StaffCustomersPage } from '@/pages/staff/StaffCustomersPage';
import { StaffSupportTicketsPage } from '@/pages/staff/StaffSupportTicketsPage';
import { StaffTasksPage } from '@/pages/staff/StaffTasksPage';
import { StaffReportsPage } from '@/pages/staff/StaffReportsPage';

const mockUseAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockFetchOrdersQueue = vi.fn();
const mockFetchOrderDetail = vi.fn();
const mockUpdateOrderStatus = vi.fn();
const mockUpsertShipment = vi.fn();
const mockMarkCodCollected = vi.fn();
const mockFetchInventory = vi.fn();
const mockProcessReceipt = vi.fn();
const mockUpdateProductContent = vi.fn();
const mockFetchCustomers = vi.fn();
const mockRevealContact = vi.fn();
const mockAddCustomerNote = vi.fn();
const mockFetchCustomerNotes = vi.fn();
const mockCreateTicket = vi.fn();
const mockCreateTask = vi.fn();

vi.mock('@/services/staffService', () => ({
  fetchStaffDashboardSummary: vi.fn(async () => ({
    pending_orders: 4,
    my_assigned_orders: 2,
    pending_requests: 1,
    low_stock_variants: 2,
    out_of_stock_variants: 0,
    open_tickets: 1,
    my_open_tasks: 2,
    unread_notifications: 1,
  })),
  fetchStaffNotifications: vi.fn(async () => []),
  touchStaffLastSeen: vi.fn(async () => true),
  updateOwnStaffProfile: vi.fn(),
  markStaffNotificationRead: vi.fn(),
  markAllStaffNotificationsRead: vi.fn(),
  fetchStaffOrdersQueue: (...args) => mockFetchOrdersQueue(...args),
  fetchStaffOrderDetail: (...args) => mockFetchOrderDetail(...args),
  fetchAssignableStaffList: vi.fn(async () => []),
  updateStaffOrderStatus: (...args) => mockUpdateOrderStatus(...args),
  assignStaffOrder: vi.fn(),
  markOrderCodCollected: (...args) => mockMarkCodCollected(...args),
  upsertOrderShipment: (...args) => mockUpsertShipment(...args),
  reviewOrderRequest: vi.fn(),
  fetchStaffInventory: (...args) => mockFetchInventory(...args),
  fetchStaffStockReceipts: vi.fn(async () => []),
  processStaffStockReceipt: (...args) => mockProcessReceipt(...args),
  updateStaffInventoryThreshold: vi.fn(),
  updateStaffProductContent: (...args) => mockUpdateProductContent(...args),
  fetchStaffCustomerDirectory: (...args) => mockFetchCustomers(...args),
  revealStaffCustomerContact: (...args) => mockRevealContact(...args),
  fetchCustomerInternalNotes: (...args) => mockFetchCustomerNotes(...args),
  addCustomerInternalNote: (...args) => mockAddCustomerNote(...args),
  fetchSupportTickets: vi.fn(async () => [
    {
      id: 'tkt-1',
      ticket_number: 'TKT-001',
      channel: 'phone',
      category: 'delivery',
      priority: 'high',
      status: 'open',
      subject: 'Update delivery instruction',
      description: 'Leave at concierge.',
      created_at: '2026-12-05T04:00:00Z',
    },
  ]),
  createSupportTicket: (...args) => mockCreateTicket(...args),
  updateSupportTicket: vi.fn(),
  fetchSupportTicketMessages: vi.fn(async () => []),
  addSupportTicketMessage: vi.fn(),
  fetchStaffTasks: vi.fn(async () => []),
  createStaffTask: (...args) => mockCreateTask(...args),
  updateStaffTask: vi.fn(),
  fetchStaffActivityLogs: vi.fn(async () => []),
  fetchStaffOperationalReport: vi.fn(async () => ({
    order_transitions_handled: 12,
    shipments_dispatched: 8,
    inventory_movements_recorded: 5,
    tickets_resolved: 3,
    tasks_completed: 6,
  })),
}));

vi.mock('@/services/catalogueService', () => ({
  listProducts: vi.fn(async () => [
    {
      id: 'prod-1',
      name: 'Noir Oud',
      subtitle: 'Smoky Agarwood & Saffron',
      status: 'active',
      variants: [{ id: 'var-1' }],
      images: [],
    },
  ]),
  uploadProductImage: vi.fn(),
  setMainProductImage: vi.fn(),
  deleteProductImage: vi.fn(),
}));

vi.mock('@/services/operationsService', () => ({
  adjustInventory: vi.fn(),
  listInventoryMovements: vi.fn(async () => []),
  listSuppliers: vi.fn(async () => []),
}));

describe('Phase 3 Milestones M3–M8 — Staff Operations & RBAC Boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 'staff-1', email: 'ops@vesperascent.com' },
      loading: false,
      isStaff: true,
      isMasterAdmin: false,
      requiresPasswordReset: false,
      staffRoleName: 'Store Manager',
      staffContext: { full_name: 'Riya Patel', requires_password_reset: false },
      permissions: [],
      can: (res) => res !== 'panel_admin' && res !== 'analytics_financial' && res !== 'inventory_costs',
      signOut: vi.fn(),
    });
  });

  it('enforces D-031 by redirecting non-Master-Admin staff from /admin/* to /staff', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/orders']}>
        <Routes>
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute resource="orders">
                <div>Master Admin Only Console</div>
              </ProtectedRoute>
            }
          />
          <Route path="/staff/*" element={<StaffRoutes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Master Admin Only Console')).not.toBeInTheDocument();
    expect(await screen.findByText(/Welcome, Riya Patel/i)).toBeInTheDocument();
  });

  it('processes order status transitions, manual shipments, and COD collection inside StaffOrdersPage', async () => {
    mockFetchOrdersQueue.mockResolvedValue([
      {
        id: 'ord-1',
        order_number: 'VSP-2026-0100',
        customer_name_snapshot: 'Aarav Mehta',
        order_status: 'confirmed',
        payment_method: 'cod',
        total_amount: 6800,
        placed_at: '2026-12-05T03:00:00Z',
      },
    ]);
    mockFetchOrderDetail.mockResolvedValue({
      order: {
        id: 'ord-1',
        order_number: 'VSP-2026-0100',
        order_status: 'confirmed',
        payment_method: 'cod',
        total_amount: 6800,
        placed_at: '2026-12-05T03:00:00Z',
        cod_collected_at: null,
      },
      items: [
        {
          id: 'oi-1',
          sku_snapshot: 'VSP-NOIR-50',
          product_name_snapshot: 'Noir Oud',
          variant_name_snapshot: '50 ml Extrait',
          quantity: 1,
          line_total: 6800,
        },
      ],
      addresses: [
        {
          address_type: 'shipping',
          recipient_name: 'Aarav Mehta',
          address_line1: '21 Church Street',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560001',
        },
      ],
      history: [],
      shipment: null,
      transitions: [
        {
          from_status: 'confirmed',
          to_status: 'packed',
          required_resource: 'orders',
          required_action: 'edit',
        },
      ],
    });
    mockUpdateOrderStatus.mockResolvedValue({ order_status: 'packed' });
    mockUpsertShipment.mockResolvedValue('ship-1');
    mockMarkCodCollected.mockResolvedValue(true);

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffOrdersPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('VSP-2026-0100');
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));

    expect(await screen.findByText(/Update Order Status/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Legal Next Status/i), { target: { value: 'packed' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Order Status/i }));
    await waitFor(() => {
      expect(mockUpdateOrderStatus).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1', nextStatus: 'packed' }),
      );
    });

    fireEvent.change(screen.getByLabelText(/Carrier \/ Courier/i), {
      target: { value: 'BlueDart Express' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Shipment/i }));
    await waitFor(() => {
      expect(mockUpsertShipment).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1', carrierName: 'BlueDart Express' }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Mark COD Collected/i }));
    await waitFor(() => {
      expect(mockMarkCodCollected).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1' }),
      );
    });
  });

  it('hides unit cost without inventory_costs permission and edits copy without prices in M5', async () => {
    mockFetchInventory.mockResolvedValue([
      {
        variant_id: 'var-1',
        sku: 'VSP-NOIR-50',
        product_name: 'Noir Oud',
        variant_name: '50 ml Extrait',
        current_stock: 10,
        reserved_stock: 2,
        available_stock: 8,
        low_stock_threshold: 5,
        selling_price: null,
      },
    ]);
    mockProcessReceipt.mockResolvedValue('rcpt-1');

    const { unmount } = render(
      <MemoryRouter>
        <ToastProvider>
          <StaffInventoryPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Protected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Record Stock Receipt/i }));
    expect(screen.queryByLabelText(/Unit Cost/i)).not.toBeInTheDocument();
    unmount();

    mockUpdateProductContent.mockResolvedValue({ id: 'prod-1', name: 'Noir Oud Updated' });
    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffProductsPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Noir Oud');
    fireEvent.click(screen.getByRole('button', { name: /Edit Copy/i }));
    fireEvent.change(screen.getByLabelText(/Fragrance Name/i), {
      target: { value: 'Noir Oud Reserve' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Content/i }));

    await waitFor(() => {
      expect(mockUpdateProductContent).toHaveBeenCalledWith(
        'prod-1',
        expect.objectContaining({ name: 'Noir Oud Reserve' }),
      );
    });
  });

  it('masks customer contacts by default, logs contact reveals, and manages tickets/tasks/reports cleanly', async () => {
    mockFetchCustomers.mockResolvedValue([
      {
        id: 'cust-1',
        full_name: 'Diya Kapoor',
        email_masked: 'd***@gmail.com',
        phone_masked: '***9812',
        registered_at: '2026-12-01T00:00:00Z',
        lifetime_spend: null,
      },
    ]);
    mockRevealContact.mockResolvedValue({
      id: 'cust-1',
      email: 'diya@gmail.com',
      phone: '9876509812',
    });
    mockFetchCustomerNotes.mockResolvedValue([]);
    mockAddCustomerNote.mockResolvedValue({ id: 'note-1' });

    const { unmount } = render(
      <MemoryRouter>
        <ToastProvider>
          <StaffCustomersPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('d***@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Protected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reveal Contact/i }));
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), {
      target: { value: 'Verify delivery PIN' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reveal & Log Access/i }));

    expect(await screen.findByText('diya@gmail.com')).toBeInTheDocument();
    unmount();

    mockCreateTicket.mockResolvedValue({ id: 'tkt-2' });
    const { unmount: unmountTkt } = render(
      <MemoryRouter>
        <ToastProvider>
          <StaffSupportTicketsPage />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('TKT-001')).toBeInTheDocument();
    unmountTkt();

    const { unmount: unmountTask } = render(
      <MemoryRouter>
        <ToastProvider>
          <StaffTasksPage />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Operational Tasks/i)).toBeInTheDocument();
    unmountTask();

    render(
      <MemoryRouter>
        <ToastProvider>
          <StaffReportsPage />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText(/Order Transitions Handled/i)).toBeInTheDocument();
  });
});
