import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { deriveOnlinePaymentUiState, formatRemainingHold } from '@/lib/paymentAdapter';
import { CheckoutPage } from '@/pages/storefront/CheckoutPage';
import { OrderConfirmationPage } from '@/pages/storefront/OrderConfirmationPage';
import { AccountOrderDetailPage } from '@/pages/storefront/AccountOrderDetailPage';

const mocks = vi.hoisted(() => ({
  onlineEnabled: true,
  user: null,
  createReservation: vi.fn(),
  createSession: vi.fn(),
  verifySession: vi.fn(),
  markDismissed: vi.fn(),
  cancelPending: vi.fn(),
  trackOrder: vi.fn(),
  fetchCustomerOrderDetail: vi.fn(),
  placeCodOrder: vi.fn(),
  lastRzpOptions: null,
  rzpHandlers: {},
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mocks.user,
    customerProfile: mocks.user ? { id: 'cust-1', full_name: 'Rhea Kapoor', phone: '9876543210' } : null,
  }),
}));

vi.mock('@/services/storefrontService', async () => {
  const actual = await vi.importActual('@/services/storefrontService');
  return {
    ...actual,
    fetchPublicStoreConfig: vi.fn(async () => ({
      brand: { brand_name: 'Vespera' },
      store: { dispatch_time_text: 'Ships in 24–48 hrs' },
      tax_configured: true,
      gst_registration_mode: 'regular',
      payment_options: {
        online_payments_enabled: mocks.onlineEnabled,
        gateway_mode: 'test',
        enabled_methods: { upi: true, card: true, netbanking: true, wallet: true },
      },
      shipping_rules: [],
      categories: [],
      scent_families: [],
      banners: [],
      content_sections: [],
      indian_states: [{ name: 'Maharashtra', code: 'MH' }],
    })),
    fetchCustomerAddresses: vi.fn(async () => []),
    calculateStorefrontQuote: vi.fn(async () => ({
      lines: [{ variant_id: 'var-1', quantity: 1, unit_price: 7200, mrp: 7800, stock_ok: true }],
      subtotal: 7200,
      discount_amount: 0,
      shipping_amount: 0,
      cod_available: true,
      cod_fee: 0,
      tax_configured: true,
      gst_registration_mode: 'regular',
      taxable_value: 6101.69,
      cgst_amount: 549.15,
      sgst_amount: 549.16,
      utgst_amount: 0,
      igst_amount: 0,
      round_off_amount: 0,
      grand_total: 7200,
      has_stock_issue: false,
      maintenance_mode: false,
      place_of_supply_supported: true,
      quote_hash: 'hash_p5_123',
    })),
    placeCodOrder: (...args) => mocks.placeCodOrder(...args),
    cancelPendingOnlineOrder: (...args) => mocks.cancelPending(...args),
    trackOrderPublic: (...args) => mocks.trackOrder(...args),
    fetchCustomerOrderDetail: (...args) => mocks.fetchCustomerOrderDetail(...args),
  };
});

vi.mock('@/lib/paymentAdapter', async () => {
  const actual = await vi.importActual('@/lib/paymentAdapter');
  return {
    ...actual,
    createOnlineOrderReservation: (...args) => mocks.createReservation(...args),
    createRazorpayPaymentSession: (...args) => mocks.createSession(...args),
    verifyRazorpayPaymentSession: (...args) => mocks.verifySession(...args),
    markRazorpayCheckoutDismissed: (...args) => mocks.markDismissed(...args),
    loadRazorpayCheckoutScript: vi.fn(async () => window.Razorpay),
  };
});

function renderWithRouter(ui, initialEntry = '/checkout') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <StoreConfigProvider>
          <CartProvider>
            <WishlistProvider>{ui}</WishlistProvider>
          </CartProvider>
        </StoreConfigProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

function seedCartItem() {
  window.localStorage.setItem(
    'vespera_cart_v1',
    JSON.stringify([
      {
        variant_id: 'var-1',
        product_id: 'prod-1',
        product_name: 'Noir Oud',
        product_slug: 'noir-oud',
        variant_name: '50 ml Extrait',
        unit_price: 7200,
        mrp: 7800,
        quantity: 1,
      },
    ]),
  );
}

function fillGuestCheckoutForm() {
  fireEvent.change(screen.getByLabelText(/Email Address/i), {
    target: { value: 'patron@vespera.in' },
  });
  fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), {
    target: { value: 'Rhea Kapoor' },
  });
  fireEvent.change(screen.getByLabelText(/Mobile Number/i), {
    target: { value: '9876543210' },
  });
  fireEvent.change(screen.getByLabelText(/House \/ Flat/i), {
    target: { value: '14 Marine Drive' },
  });
  fireEvent.change(screen.getByLabelText(/^City/i), {
    target: { value: 'Mumbai' },
  });
  fireEvent.change(screen.getByLabelText(/6-Digit PIN Code/i), {
    target: { value: '400001' },
  });
}

describe('Phase 5 Milestone P5 — Customer Razorpay Checkout, Polling & Recovery UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    mocks.onlineEnabled = true;
    mocks.user = null;
    mocks.lastRzpOptions = null;
    mocks.rzpHandlers = {};

    const futureIso = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    mocks.createReservation.mockResolvedValue({
      order_id: 'ord-p5-1',
      order_number: 'VSP-2026-0501',
      total_amount: 7200,
      amount_paise: 720000,
      reservation_expires_at: futureIso,
      guest_access_token: 'vsp_guest_tok_p5',
    });
    mocks.createSession.mockResolvedValue({
      orderId: 'ord-p5-1',
      orderNumber: 'VSP-2026-0501',
      razorpayOrderId: 'order_RzpTest123',
      amountPaise: 720000,
      currency: 'INR',
      keyId: 'rzp_test_123456',
      reservationExpiresAt: futureIso,
      callbackUrl: 'https://vespera-nu-nine.vercel.app/checkout?verify_order=ord-p5-1',
      prefill: { name: 'Rhea Kapoor', email: 'patron@vespera.in', contact: '9876543210' },
    });
    mocks.verifySession.mockResolvedValue({
      status: 'confirmed',
      orderId: 'ord-p5-1',
      orderNumber: 'VSP-2026-0501',
      paymentId: 'pay-p5-1',
    });
    mocks.markDismissed.mockResolvedValue({ ok: true, status: 'cancelled' });
    mocks.cancelPending.mockResolvedValue({ status: 'cancelled', order_id: 'ord-p5-1' });
    mocks.trackOrder.mockResolvedValue({
      order_id: 'ord-p5-1',
      order_number: 'VSP-2026-0501',
      order_status: 'confirmed',
      payment_status: 'paid',
      payment_method: 'razorpay',
      total_amount: 7200,
      placed_at: new Date().toISOString(),
      items: [],
      history: [],
    });

    window.Razorpay = vi.fn(function MockRazorpay(opts) {
      mocks.lastRzpOptions = opts;
      return {
        on: (event, cb) => {
          mocks.rzpHandlers[event] = cb;
        },
        open: vi.fn(),
      };
    });
  });

  it('derives accurate UI states and countdown hold windows across all payment outcomes', () => {
    const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 5 * 1000).toISOString();

    expect(formatRemainingHold(future).expired).toBe(false);
    expect(formatRemainingHold(past)).toMatchObject({ expired: true, formatted: '00:00' });

    expect(deriveOnlinePaymentUiState({ order_status: 'confirmed', payment_status: 'paid', payment_method: 'razorpay' }).state).toBe('confirmed');
    expect(deriveOnlinePaymentUiState({ order_status: 'pending_payment', payment_status: 'pending', payment_method: 'razorpay', reservation_expires_at: future }).state).toBe('pending');
    expect(deriveOnlinePaymentUiState({ order_status: 'payment_failed', payment_status: 'failed', payment_method: 'razorpay', reservation_expires_at: future }).state).toBe('failed');
    expect(deriveOnlinePaymentUiState({ order_status: 'pending_payment', payment_status: 'cancelled', payment_method: 'razorpay', reservation_expires_at: future, payment_detail: { status: 'cancelled' } }).state).toBe('cancelled');
    expect(deriveOnlinePaymentUiState({ order_status: 'pending_payment', payment_status: 'pending', payment_method: 'razorpay', reservation_expires_at: past }).state).toBe('expired');
    expect(deriveOnlinePaymentUiState({ order_status: 'pending_payment', payment_status: 'pending', payment_method: 'razorpay', needs_payment_review: true }).state).toBe('needs_review');
  });

  it('hides Razorpay when online_payments_enabled is false and reveals it when enabled', async () => {
    seedCartItem();
    mocks.onlineEnabled = false;
    const { unmount } = renderWithRouter(<CheckoutPage />);
    expect(await screen.findByText(/Cash on Delivery \(COD\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Online Payment \(UPI, Cards, Netbanking\)/i)).not.toBeInTheDocument();
    unmount();

    seedCartItem();
    mocks.onlineEnabled = true;
    renderWithRouter(<CheckoutPage />);
    expect(await screen.findByText(/Online Payment \(UPI, Cards, Netbanking\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Powered by Razorpay/i)).toBeInTheDocument();
  });

  it('completes reservation -> create-payment -> Razorpay modal handler -> server verify -> confirmed order', async () => {
    seedCartItem();
    renderWithRouter(
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/order-confirmed/:orderNumber" element={<OrderConfirmationPage />} />
      </Routes>,
    );

    const rzpRadio = await screen.findByRole('radio', { name: /Online Payment/i });
    fireEvent.click(rzpRadio);
    fillGuestCheckoutForm();

    fireEvent.click(screen.getByRole('button', { name: /Pay Online Securely/i }));

    await waitFor(() => {
      expect(mocks.createReservation).toHaveBeenCalledTimes(1);
      expect(mocks.createSession).toHaveBeenCalledWith({
        orderId: 'ord-p5-1',
        guestToken: 'vsp_guest_tok_p5',
      });
      expect(mocks.lastRzpOptions).toBeTruthy();
    });

    expect(mocks.lastRzpOptions.order_id).toBe('order_RzpTest123');
    expect(mocks.lastRzpOptions.amount).toBe(720000);
    expect(mocks.lastRzpOptions.callback_url).toContain('verify_order=ord-p5-1');

    await act(async () => {
      await mocks.lastRzpOptions.handler({
        razorpay_order_id: 'order_RzpTest123',
        razorpay_payment_id: 'pay_RzpSuccess99',
        razorpay_signature: 'sig_valid',
      });
    });

    expect(mocks.verifySession).toHaveBeenCalledWith({
      orderId: 'ord-p5-1',
      razorpayOrderId: 'order_RzpTest123',
      razorpayPaymentId: 'pay_RzpSuccess99',
      razorpaySignature: 'sig_valid',
      guestToken: 'vsp_guest_tok_p5',
    });

    expect(await screen.findByText('Thank You for Your Order')).toBeInTheDocument();
    expect(screen.getByText('VSP-2026-0501')).toBeInTheDocument();
    expect(screen.getByText('vsp_guest_tok_p5')).toBeInTheDocument();
  });

  it('handles gateway failure, retry on same order, modal dismiss, and switching to COD', async () => {
    seedCartItem();
    renderWithRouter(
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
      </Routes>,
    );

    fireEvent.click(await screen.findByRole('radio', { name: /Online Payment/i }));
    fillGuestCheckoutForm();
    fireEvent.click(screen.getByRole('button', { name: /Pay Online Securely/i }));

    await waitFor(() => expect(mocks.rzpHandlers['payment.failed']).toBeTypeOf('function'));

    // Simulate payment failure
    act(() => {
      mocks.rzpHandlers['payment.failed']({
        error: { description: 'UPI mandate declined by bank' },
      });
    });

    expect(await screen.findByText(/Payment Could Not Be Completed/i)).toBeInTheDocument();
    expect(screen.getByText(/UPI mandate declined by bank/i)).toBeInTheDocument();

    // Retry payment reuses the same order (does NOT call createReservation a second time!)
    fireEvent.click(screen.getByRole('button', { name: /Retry Payment/i }));
    await waitFor(() => expect(mocks.createSession).toHaveBeenCalledTimes(2));
    expect(mocks.createReservation).toHaveBeenCalledTimes(1);

    // Simulate closing checkout modal
    await act(async () => {
      await mocks.lastRzpOptions.modal.ondismiss();
    });
    expect(await screen.findByText('Payment Window Closed')).toBeInTheDocument();
    expect(mocks.markDismissed).toHaveBeenCalledWith({
      orderId: 'ord-p5-1',
      razorpayOrderId: 'order_RzpTest123',
      guestToken: 'vsp_guest_tok_p5',
    });

    // Switch to Cash on Delivery cancels unpaid reservation cleanly
    fireEvent.click(screen.getByRole('button', { name: /Switch to Cash on Delivery/i }));
    await waitFor(() => {
      expect(mocks.cancelPending).toHaveBeenCalledWith(
        expect.objectContaining({ orderNumber: 'VSP-2026-0501', token: 'vsp_guest_tok_p5' }),
      );
    });
    expect(await screen.findByRole('button', { name: /Place Cash on Delivery Order/i })).toBeInTheDocument();
  });

  it('allows polling recovery when verify-payment is delayed and resume from AccountOrderDetailPage', async () => {
    // 1. OrderConfirmationPage pending -> poll confirmed flow
    let pollCount = 0;
    mocks.trackOrder.mockImplementation(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          order_id: 'ord-p5-2',
          order_number: 'VSP-2026-0502',
          order_status: 'pending_payment',
          payment_status: 'pending',
          payment_method: 'razorpay',
          total_amount: 7200,
          reservation_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        };
      }
      return {
        order_id: 'ord-p5-2',
        order_number: 'VSP-2026-0502',
        order_status: 'confirmed',
        payment_status: 'paid',
        payment_method: 'razorpay',
        total_amount: 7200,
      };
    });

    const { unmount } = renderWithRouter(
      <Routes>
        <Route path="/order-confirmed/:orderNumber" element={<OrderConfirmationPage />} />
      </Routes>,
      '/order-confirmed/VSP-2026-0502?token=tok_poll_123',
    );

    expect(
      await screen.findByRole('heading', { name: /Confirming Your Payment/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/please do not pay again/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Refresh Status/i }));
    expect(await screen.findByText(/Thank You for Your Order/i)).toBeInTheDocument();
    unmount();

    // 2. Signed-in AccountOrderDetailPage resume & GST breakdown
    mocks.user = { id: 'user-1', email: 'patron@vespera.in' };
    mocks.fetchCustomerOrderDetail.mockResolvedValue({
      id: 'ord-p5-3',
      order_number: 'VSP-2026-0503',
      order_status: 'payment_failed',
      payment_status: 'failed',
      payment_method: 'razorpay',
      subtotal_amount: 7200,
      discount_amount: 0,
      shipping_amount: 0,
      tax_amount: 1098.31,
      cgst_amount: 549.15,
      sgst_amount: 549.16,
      utgst_amount: 0,
      igst_amount: 0,
      total_amount: 7200,
      placed_at: '2026-12-07T10:00:00Z',
      reservation_expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
      payment_detail: { status: 'failed', failure_reason: 'Issuer timeout' },
      order_items: [],
      order_addresses: [],
      order_status_history: [],
    });

    renderWithRouter(
      <Routes>
        <Route path="/account/orders/:orderNumber" element={<AccountOrderDetailPage />} />
      </Routes>,
      '/account/orders/VSP-2026-0503',
    );

    expect(await screen.findByText(/Payment Could Not Be Completed/i)).toBeInTheDocument();
    expect(screen.getByText(/Issuer timeout/i)).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Payment/i })).toBeInTheDocument();
  });
});
