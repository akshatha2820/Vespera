import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { PAYMENT_ADAPTERS, toPaise } from '@/lib/paymentAdapter';
import { CheckoutPage } from '@/pages/storefront/CheckoutPage';
import { OrderConfirmationPage } from '@/pages/storefront/OrderConfirmationPage';
import { TrackOrderPage } from '@/pages/storefront/TrackOrderPage';

const mockPlaceCodOrder = vi.fn(async () => ({
  order_id: 'ord-99',
  order_number: 'VSP-2026-0099',
  total_amount: 7200,
  guest_access_token: 'vsp_tok_secret_123456',
  idempotent_replay: false,
}));

const mockTrackOrder = vi.fn(async ({ orderNumber, token }) => {
  if (orderNumber === 'VSP-2026-0099' && token === 'vsp_tok_secret_123456') {
    return {
      order_number: 'VSP-2026-0099',
      order_status: 'pending',
      payment_method: 'cod',
      total_amount: 7200,
      placed_at: '2026-12-04T09:00:00Z',
      shipping_summary: { city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      items: [{ product_name: 'Noir Oud', variant_name: '50 ml Extrait', quantity: 1, line_total: 7200 }],
      history: [{ new_status: 'pending', note: 'COD placed', changed_at: '2026-12-04T09:00:00Z' }],
    };
  }
  return null;
});

const mockRequestCancel = vi.fn(async () => true);

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: null,
    customerProfile: null,
  }),
}));

vi.mock('@/services/storefrontService', async () => {
  const actual = await vi.importActual('@/services/storefrontService');
  return {
    ...actual,
    fetchPublicStoreConfig: vi.fn(async () => ({
      brand: { brand_name: 'Vespera' },
      store: { dispatch_time_text: 'Ships in 24–48 hrs' },
      shipping_rules: [],
      categories: [],
      scent_families: [],
      banners: [],
      content_sections: [],
      indian_states: [{ name: 'Maharashtra', code: 'MH' }],
    })),
    calculateStorefrontQuote: vi.fn(async () => ({
      lines: [{ variant_id: 'var-1', quantity: 1, unit_price: 7200, mrp: 7800, stock_ok: true }],
      subtotal: 7200,
      discount_amount: 0,
      shipping_amount: 0,
      cod_available: true,
      cod_fee: 0,
      tax_configured: false,
      grand_total: 7200,
      has_stock_issue: false,
      maintenance_mode: false,
      quote_hash: 'hash_abc_123',
    })),
    placeCodOrder: (...args) => mockPlaceCodOrder(...args),
    trackOrderPublic: (...args) => mockTrackOrder(...args),
    requestOrderCancellation: (...args) => mockRequestCancel(...args),
  };
});

function renderStoreRoute(ui, initialEntry = '/') {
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

describe('Phase 2 Milestone M5 — Checkout, Payment Adapter & Order Tracking', () => {
  it('keeps razorpay stub disabled cleanly and converts INR to paise only at boundary', async () => {
    expect(toPaise(7200.5)).toBe(720050);
    expect(PAYMENT_ADAPTERS.cod.isConfigured).toBe(true);
    expect(PAYMENT_ADAPTERS.razorpay.isConfigured).toBe(false);
    await expect(PAYMENT_ADAPTERS.razorpay.prepareOrder({ totalAmountInr: 7200 })).rejects.toThrow(
      /not enabled/i,
    );
  });

  it('places an idempotent guest COD order and displays one-time tracking token', async () => {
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

    renderStoreRoute(
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/order-confirmed/:orderNumber" element={<OrderConfirmationPage />} />
      </Routes>,
      '/checkout',
    );

    expect(await screen.findByText(/Place Cash on Delivery Order/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'guest@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), {
      target: { value: 'Ananya Sen' },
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

    fireEvent.click(screen.getByRole('button', { name: /Place Cash on Delivery Order/i }));

    await waitFor(() => {
      expect(mockPlaceCodOrder).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('VSP-2026-0099')).toBeInTheDocument();
    expect(screen.getByText('vsp_tok_secret_123456')).toBeInTheDocument();
  });

  it('tracks an order via token and submits cancellation request', async () => {
    renderStoreRoute(
      <TrackOrderPage />,
      '/track-order?order=VSP-2026-0099&token=vsp_tok_secret_123456',
    );

    expect(await screen.findByText('VSP-2026-0099')).toBeInTheDocument();
    expect(screen.getByText(/COD placed/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Reason for requesting cancellation/i), {
      target: { value: 'Ordered incorrect bottle size' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Cancellation Request/i }));

    await waitFor(() => {
      expect(mockRequestCancel).toHaveBeenCalledWith({
        orderNumber: 'VSP-2026-0099',
        reason: 'Ordered incorrect bottle size',
        token: 'vsp_tok_secret_123456',
      });
    });
  });
});
