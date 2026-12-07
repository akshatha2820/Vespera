import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import {
  computeFinancialSummaries,
  getRemainingRefundablePaise,
  maskWebhookCustomerPayload,
} from '@/services/paymentsService';
import { PaymentsPage } from '@/pages/admin/PaymentsPage';
import { OrdersPage } from '@/pages/admin/OrdersPage';

const mocks = vi.hoisted(() => ({
  isMasterAdmin: true,
  perms: new Set([
    'payments:view',
    'payments:edit',
    'payments:approve',
    'webhooks:view',
    'webhooks:edit',
    'orders:view',
    'orders:edit',
  ]),
  resync: vi.fn(),
  retryWebhook: vi.fn(),
  issueRefund: vi.fn(),
  resolveCase: vi.fn(),
  updateOrderStatus: vi.fn(),
  snapshot: null,
  orders: [],
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    isMasterAdmin: mocks.isMasterAdmin,
    can: (resource, action) =>
      mocks.isMasterAdmin || mocks.perms.has(`${resource}:${action}`),
  }),
}));

vi.mock('@/services/paymentsService', async () => {
  const actual = await vi.importActual('@/services/paymentsService');
  return {
    ...actual,
    fetchAdminPaymentsSnapshot: vi.fn(async () => mocks.snapshot),
    resyncRazorpayPayments: (...args) => mocks.resync(...args),
    retryWebhookEvent: (...args) => mocks.retryWebhook(...args),
    issueAdminRefund: (...args) => mocks.issueRefund(...args),
    resolveReconciliationCase: (...args) => mocks.resolveCase(...args),
  };
});

vi.mock('@/services/commerceService', async () => {
  const actual = await vi.importActual('@/services/commerceService');
  return {
    ...actual,
    listOrders: vi.fn(async () => mocks.orders),
    updateOrderStatus: (...args) => mocks.updateOrderStatus(...args),
  };
});

function renderAdmin(ui) {
  return render(
    <MemoryRouter>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('Phase 5 Milestone P6 — Admin Payments, Refunds, Webhooks & Orders Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMasterAdmin = true;
    mocks.perms = new Set([
      'payments:view',
      'payments:edit',
      'payments:approve',
      'webhooks:view',
      'webhooks:edit',
      'orders:view',
      'orders:edit',
    ]);

    mocks.snapshot = {
      schemaReady: true,
      payments: [
        {
          id: 'pay-1',
          order_id: 'ord-1',
          method: 'razorpay',
          status: 'paid',
          amount_paise: 720000,
          currency: 'INR',
          razorpay_payment_id: 'pay_Rzp111',
          gateway_method_detail: { method: 'upi' },
          gateway_fee_paise: 14400,
          gateway_tax_paise: 2592,
          paid_at: '2026-12-07T09:00:00Z',
          created_at: '2026-12-07T08:59:00Z',
          order: {
            id: 'ord-1',
            order_number: 'VSP-2026-0601',
            order_status: 'confirmed',
            payment_status: 'paid',
            payment_method: 'razorpay',
            total_amount: 7200,
            needs_payment_review: true,
            customer_name_snapshot: 'Kavya Nair',
            customer_email_snapshot: 'kavya@vespera.in',
          },
        },
        {
          id: 'pay-2',
          order_id: 'ord-2',
          method: 'cod',
          status: 'paid',
          amount_paise: 320000,
          currency: 'INR',
          created_at: '2026-12-07T08:00:00Z',
          order: {
            id: 'ord-2',
            order_number: 'VSP-2026-0602',
            order_status: 'delivered',
            payment_status: 'paid',
            payment_method: 'cod',
            total_amount: 3200,
            customer_name_snapshot: 'Arjun Dev',
            customer_email_snapshot: 'arjun@vespera.in',
          },
        },
      ],
      razorpayOrders: [
        { id: 'ro-1', order_id: 'ord-1', razorpay_order_id: 'order_RzpOrd1', superseded: false },
      ],
      attempts: [
        {
          id: 'att-1',
          order_id: 'ord-1',
          attempt_number: 1,
          razorpay_order_id: 'order_RzpOrd1',
          razorpay_payment_id: 'pay_Rzp111',
          status: 'paid',
          method_type: 'upi',
          created_at: '2026-12-07T08:59:30Z',
        },
      ],
      refunds: [
        {
          id: 'ref-1',
          payment_id: 'pay-1',
          order_id: 'ord-1',
          amount_paise: 120000,
          reason: 'Sample missing',
          status: 'processed',
          method: 'razorpay',
          razorpay_refund_id: 'rfnd_123',
          created_at: '2026-12-07T09:10:00Z',
          order: { order_number: 'VSP-2026-0601' },
        },
      ],
      reconciliationCases: [
        {
          id: 'case-1',
          case_type: 'expired_reservation_capture',
          order_id: 'ord-1',
          payment_id: 'pay-1',
          razorpay_payment_id: 'pay_Rzp111',
          status: 'open',
          details: { late_seconds: 95 },
          created_at: '2026-12-07T09:01:00Z',
          order: { order_number: 'VSP-2026-0601' },
        },
      ],
      webhookEvents: [
        {
          id: 'wh-1',
          event_id: 'evt_fail_1',
          event_type: 'payment.captured',
          signature_verified: true,
          processing_status: 'failed',
          processing_error: 'Temporary DB deadlock',
          received_at: '2026-12-07T09:00:05Z',
          order: { order_number: 'VSP-2026-0601' },
          raw_payload: {
            event: 'payment.captured',
            payload: {
              payment: {
                entity: {
                  email: 'kavya@vespera.in',
                  contact: '+919876543210',
                  vpa: 'kavya@okaxis',
                },
              },
            },
          },
        },
      ],
      returnRefundOrders: [],
    };

    mocks.orders = [
      {
        id: 'ord-1',
        order_number: 'VSP-2026-0601',
        customer_name_snapshot: 'Kavya Nair',
        customer_email_snapshot: 'kavya@vespera.in',
        order_status: 'confirmed',
        payment_status: 'paid',
        payment_method: 'razorpay',
        fulfilment_status: 'unfulfilled',
        subtotal_amount: 6101.69,
        discount_amount: 0,
        cgst_amount: 549.15,
        sgst_amount: 549.16,
        utgst_amount: 0,
        igst_amount: 0,
        tax_amount: 1098.31,
        shipping_amount: 0,
        total_amount: 7200,
        placed_at: '2026-12-07T08:59:00Z',
        items: [
          {
            id: 'oi-1',
            product_name_snapshot: 'Noir Oud',
            variant_name_snapshot: '50 ml Extrait',
            sku_snapshot: 'VSP-NO-50',
            hsn_snapshot: '33030050',
            quantity: 1,
            line_total: 7200,
          },
        ],
      },
    ];

    mocks.resync.mockResolvedValue({ ok: true, inspected: 1, releasedExpiredReservations: 0 });
    mocks.retryWebhook.mockResolvedValue({ ok: true, status: 'processed' });
    mocks.issueRefund.mockResolvedValue({ ok: true, refund_id: 'ref-2' });
    mocks.resolveCase.mockResolvedValue({ id: 'case-1', status: 'resolved' });
    mocks.updateOrderStatus.mockResolvedValue({ order_id: 'ord-1', order_status: 'shipped' });
  });

  it('computes financial summaries, caps refundable balances, and masks webhook customer PII', () => {
    const summary = computeFinancialSummaries(mocks.snapshot.payments, mocks.snapshot.refunds);
    expect(summary.capturedPaise).toBe(1040000);
    expect(summary.refundedPaise).toBe(120000);
    expect(summary.netPaise).toBe(920000);
    expect(summary.byMethod.map((m) => m.method)).toContain('razorpay (upi)');

    const remPaise = getRemainingRefundablePaise(
      mocks.snapshot.payments[0],
      mocks.snapshot.refunds,
    );
    expect(remPaise).toBe(600000); // ₹7,200 captured - ₹1,200 processed refund

    const masked = maskWebhookCustomerPayload(mocks.snapshot.webhookEvents[0].raw_payload);
    expect(masked.payload.payment.entity.email).toBe('ka***@vespera.in');
    expect(masked.payload.payment.entity.contact).toBe('******3210');
    expect(masked.payload.payment.entity.vpa).toBe('ka***@okaxis');
  });

  it('hides Master Admin financial metrics, refunds, resync & webhook log from Store Manager', async () => {
    mocks.isMasterAdmin = false;
    mocks.perms = new Set(['payments:view']);

    renderAdmin(<PaymentsPage />);

    expect(await screen.findByText('VSP-2026-0601')).toBeInTheDocument();
    expect(screen.queryByText('Gross Captured')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Run Batch Reconcile/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Webhook Log/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Inspect/i })[0]);
    expect(await screen.findByText(/Razorpay Orders & Attempts/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Issue Refund/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Re-sync with Razorpay/i })).not.toBeInTheDocument();
  });

  it('allows Master Admin to inspect, cap & issue refunds, resolve cases, and retry masked webhooks', async () => {
    renderAdmin(<PaymentsPage />);

    expect(await screen.findByText('Gross Captured')).toBeInTheDocument();
    expect(screen.getByText('VSP-2026-0601')).toBeInTheDocument();

    // Open payment inspect modal & start refund
    fireEvent.click(screen.getAllByRole('button', { name: /Inspect/i })[0]);
    expect(await screen.findByText(/₹6,000(\.00)? refundable/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Issue Refund/i }));

    // Enter amount exceeding remaining ₹6,000 -> caught by cap validation
    fireEvent.change(screen.getByLabelText(/Refund Amount \(INR\)/i), {
      target: { value: '6500' },
    });
    fireEvent.change(screen.getByLabelText(/Refund Reason/i), {
      target: { value: 'Customer requested partial adjustment' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review & Issue Refund/i }));
    expect(await screen.findByText(/cannot exceed remaining balance/i)).toBeInTheDocument();

    // Enter valid ₹1,000 partial refund -> confirm dialog -> Edge Function
    fireEvent.change(screen.getByLabelText(/Refund Amount \(INR\)/i), {
      target: { value: '1000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review & Issue Refund/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm Refund$/i }));

    await waitFor(() => {
      expect(mocks.issueRefund).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentId: 'pay-1',
          amountPaise: 100000,
          reason: 'Customer requested partial adjustment',
        }),
      );
    });

    // Close inspect modal & switch to Reconciliation tab
    fireEvent.click(screen.getByRole('button', { name: /^Close Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: /Reconciliation \(1\)/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Review/i }));
    fireEvent.change(screen.getByLabelText(/^Resolution Note/i), {
      target: { value: 'Stock confirmed in warehouse; keep order active' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Case Update/i }));
    await waitFor(() => {
      expect(mocks.resolveCase).toHaveBeenCalledWith(
        expect.objectContaining({
          caseId: 'case-1',
          resolutionNote: 'Stock confirmed in warehouse; keep order active',
        }),
      );
    });

    // Switch to Webhook Log tab -> inspect masked payload & retry
    fireEvent.click(screen.getByRole('button', { name: /Webhook Log \(1\)/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Payload/i }));
    expect(await screen.findByText(/ka\*\*\*@vespera\.in/)).toBeInTheDocument();
    expect(screen.queryByText('kavya@vespera.in')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close Webhook Event/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    await waitFor(() => {
      expect(mocks.retryWebhook).toHaveBeenCalledWith('wh-1');
    });
  });

  it('hardens OrdersPage transitions with validated RPC update, GST breakdown, and HSN display', async () => {
    renderAdmin(<OrdersPage />);

    expect(await screen.findByText('VSP-2026-0601')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));

    expect(await screen.findByText(/HSN 33030050/i)).toBeInTheDocument();
    expect(screen.getByText(/CGST \/ SGST/i)).toBeInTheDocument();
    expect(screen.getByText(/Manage Payment \/ Refund/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Order Status$/i), {
      target: { value: 'shipped' },
    });
    fireEvent.change(screen.getByLabelText(/Carrier Name/i), {
      target: { value: 'BlueDart' },
    });
    fireEvent.change(screen.getByLabelText(/Status \/ Shipment Audit Note/i), {
      target: { value: 'Dispatched from Mumbai atelier' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Order & Tracking/i }));

    await waitFor(() => {
      expect(mocks.updateOrderStatus).toHaveBeenCalledWith(
        'ord-1',
        expect.objectContaining({
          order_status: 'shipped',
          carrier_name: 'BlueDart',
          note: 'Dispatched from Mumbai atelier',
        }),
      );
    });
  });
});
