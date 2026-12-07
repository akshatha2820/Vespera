import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { CustomerSignInPage } from '@/pages/storefront/CustomerSignInPage';
import { LoginPage } from '@/pages/LoginPage';
import StaffRoutes from '@/pages/staff/StaffPortalPages';
import { CartPage } from '@/pages/storefront/CartPage';
import { CheckoutPage } from '@/pages/storefront/CheckoutPage';
import { StoreLayout } from '@/components/storefront/StoreLayout';

const authMocks = {
  requestPasswordReset: vi.fn(async () => true),
  completePasswordRecovery: vi.fn(async () => ({ id: 'u-1' })),
  signInWithPassword: vi.fn(async () => ({ error: null })),
  signUpWithPassword: vi.fn(async () => ({ error: null })),
  sendEmailOtp: vi.fn(async () => ({ error: null })),
  sendCustomerEmailOtp: vi.fn(async () => ({ error: null })),
  verifyEmailOtp: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => {}),
  can: vi.fn(() => false),
};

let mockAuthState = {
  user: null,
  isStaff: false,
  isMasterAdmin: false,
  loading: false,
  isConfigured: true,
  phoneOtpEnabled: false,
  sessionError: null,
  requiresPasswordReset: false,
  passwordRecoveryPending: false,
  customerProfile: null,
  ...authMocks,
};

let mockQuoteResponse = {
  lines: [{ variant_id: 'var-1', quantity: 1, unit_price: 7200, mrp: 7800, available: true, available_stock: 12 }],
  subtotal: 7200,
  mrp_total: 7800,
  savings_from_mrp: 600,
  coupon_code: null,
  coupon_valid: false,
  coupon_message: null,
  discount_amount: 0,
  shipping_amount: 0,
  free_shipping_threshold: 2500,
  free_shipping_remaining: 0,
  cod_available: true,
  cod_fee: 0,
  tax_configured: false,
  grand_total: 7200,
  has_stock_issue: false,
  maintenance_mode: false,
  quote_hash: 'hash_test_1',
};

const mockCalculateQuote = vi.fn(async ({ couponCode }) => {
  if (couponCode === 'BADCODE') {
    return {
      ...mockQuoteResponse,
      coupon_code: null,
      coupon_valid: false,
      coupon_message: 'Invalid coupon code BADCODE.',
    };
  }
  return mockQuoteResponse;
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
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
      scent_families: [{ id: 'sf-1', name: 'Woody & Oud', slug: 'woody-oud' }],
      banners: [],
      content_sections: [],
      indian_states: [{ name: 'Maharashtra', code: 'MH' }],
    })),
    fetchPublicCatalogue: vi.fn(async () => []),
    fetchPublicOffers: vi.fn(async () => []),
    calculateStorefrontQuote: (...args) => mockCalculateQuote(...args),
    placeCodOrder: vi.fn(),
  };
});

function renderStore(ui, initialEntry = '/') {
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

describe('Auth Recovery, Forgot Email Help, Promo Toggle & Checkout Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockAuthState = {
      user: null,
      isStaff: false,
      isMasterAdmin: false,
      loading: false,
      isConfigured: true,
      phoneOtpEnabled: false,
      sessionError: null,
      requiresPasswordReset: false,
      passwordRecoveryPending: false,
      customerProfile: null,
      ...authMocks,
    };
    mockQuoteResponse = {
      lines: [
        {
          variant_id: 'var-1',
          quantity: 1,
          unit_price: 7200,
          mrp: 7800,
          available: true,
          available_stock: 12,
        },
      ],
      subtotal: 7200,
      mrp_total: 7800,
      savings_from_mrp: 600,
      coupon_code: null,
      coupon_valid: false,
      coupon_message: null,
      discount_amount: 0,
      shipping_amount: 0,
      free_shipping_threshold: 2500,
      free_shipping_remaining: 0,
      cod_available: true,
      cod_fee: 0,
      tax_configured: false,
      grand_total: 7200,
      has_stock_issue: false,
      maintenance_mode: false,
      quote_hash: 'hash_test_1',
    };
  });

  it('supports Customer Forgot Password, Forgot Email help, and Set New Password recovery', async () => {
    const { rerender } = renderStore(<CustomerSignInPage />);

    fireEvent.click(screen.getByRole('button', { name: /Forgot which email you used/i }));
    expect(screen.getByText(/previous/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'patron@vesperascent.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(authMocks.requestPasswordReset).toHaveBeenCalledWith(
        'patron@vesperascent.com',
        '/sign-in',
      );
    });
    expect(await screen.findByText(/Reset link sent to/i)).toBeInTheDocument();

    mockAuthState = { ...mockAuthState, passwordRecoveryPending: true };
    rerender(
      <MemoryRouter initialEntries={['/sign-in']}>
        <ToastProvider>
          <StoreConfigProvider>
            <CartProvider>
              <WishlistProvider>
                <CustomerSignInPage />
              </WishlistProvider>
            </CartProvider>
          </StoreConfigProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /Set New Password/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'NewVespera123' } });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'NewVespera123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password & Continue/i }));

    await waitFor(() => {
      expect(authMocks.completePasswordRecovery).toHaveBeenCalledWith('NewVespera123', {
        isStaffFlow: false,
      });
    });
  });

  it('supports Admin and Staff Forgot Password, email guidance, and recovery completion', async () => {
    renderStore(<LoginPage />, '/login');
    fireEvent.click(screen.getByRole('button', { name: /Forgot your sign-in email/i }));
    expect(screen.getByText(/Admin → Staff/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    fireEvent.change(screen.getByLabelText(/Admin Email/i), {
      target: { value: 'admin@vesperascent.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(authMocks.requestPasswordReset).toHaveBeenCalledWith(
        'admin@vesperascent.com',
        '/login',
      );
    });

    mockAuthState = { ...mockAuthState, passwordRecoveryPending: true };
    renderStore(<StaffRoutes />, '/login');
    expect(screen.getByRole('heading', { name: /Set New Staff Password/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^New Password/i), { target: { value: 'StaffPass99' } });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'StaffPass99' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password & Enter Portal/i }));

    await waitFor(() => {
      expect(authMocks.completePasswordRecovery).toHaveBeenCalledWith('StaffPass99', {
        isStaffFlow: true,
      });
    });
  });

  it('Cart hides false insufficient-stock error when SQL available=true and collapses optional promo when 0 offers exist', async () => {
    window.localStorage.setItem(
      'vespera_cart_v1',
      JSON.stringify([
        {
          variant_id: 'var-1',
          product_id: 'prod-1',
          product_name: 'Noir Oud',
          variant_name: '50 ml Extrait',
          selling_price: 7200,
          mrp: 7800,
          quantity: 1,
        },
      ]),
    );

    renderStore(<CartPage />, '/cart');

    expect(await screen.findByText('Noir Oud')).toBeInTheDocument();
    expect(screen.queryByText(/Insufficient stock/i)).not.toBeInTheDocument();

    const promoToggle = screen.getByRole('button', { name: /Have a promo code\? \(Optional\)/i });
    expect(screen.queryByPlaceholderText(/Enter code/i)).not.toBeInTheDocument();
    fireEvent.click(promoToggle);

    const input = await screen.findByPlaceholderText(/Enter code/i);
    fireEvent.change(input, { target: { value: 'BADCODE' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));

    expect(await screen.findByText(/Invalid coupon code BADCODE\./i)).toBeInTheDocument();
  });

  it('Checkout keeps promo optional and shows explicit disabled-COD alert when cod_available is false', async () => {
    mockQuoteResponse = { ...mockQuoteResponse, cod_available: false };
    window.localStorage.setItem(
      'vespera_cart_v1',
      JSON.stringify([
        {
          variant_id: 'var-1',
          product_id: 'prod-1',
          product_name: 'Noir Oud',
          variant_name: '50 ml Extrait',
          selling_price: 7200,
          mrp: 7800,
          quantity: 1,
        },
      ]),
    );

    renderStore(<CheckoutPage />, '/checkout');

    expect(
      await screen.findByText(/Cash on Delivery is currently disabled in Store Shipping Settings/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Have a promo code\? \(Optional\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place Cash on Delivery Order/i })).toBeDisabled();
  });

  it('StoreLayout Shop mega-menu stays open cleanly when moving pointer from Shop down to dropdown items', async () => {
    renderStore(<StoreLayout />, '/shop');

    const shopLinks = await screen.findAllByRole('link', { name: /^Shop$/i });
    const desktopShopLink = shopLinks[0];
    fireEvent.mouseEnter(desktopShopLink.parentElement);

    const heading = await screen.findByText('By Scent Family');
    const panel = heading.closest('div.bg-cream-50');
    expect(panel).toBeInTheDocument();

    // Moving cursor across header gap toward panel must not immediately vanish
    fireEvent.mouseLeave(desktopShopLink.parentElement);
    fireEvent.mouseEnter(panel);
    expect(screen.getByText('By Scent Family')).toBeInTheDocument();

    // Clicking Shop trigger while on /shop also keeps menu open
    fireEvent.click(desktopShopLink);
    expect(screen.getByText('By Scent Family')).toBeInTheDocument();

    // Pressing Escape closes cleanly
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText('By Scent Family')).not.toBeInTheDocument();
    });
  });

  it('redirects signed-in staff on /sign-in directly to /staff and shows Staff Panel button only for staff', async () => {
    mockAuthState = {
      ...mockAuthState,
      user: { id: 'staff-10', email: 'manager@vesperascent.com' },
      isStaff: true,
      isMasterAdmin: false,
    };

    renderStore(
      <Routes>
        <Route path="/sign-in" element={<CustomerSignInPage />} />
        <Route path="/staff" element={<div>STAFF_DASHBOARD_TARGET</div>} />
      </Routes>,
      '/sign-in',
    );

    expect(await screen.findByText('STAFF_DASHBOARD_TARGET')).toBeInTheDocument();

    const { rerender } = renderStore(<StoreLayout />, '/');
    const panelLink = await screen.findByRole('link', { name: /Switch to Staff Panel/i });
    expect(panelLink).toHaveAttribute('href', '/staff');

    mockAuthState = {
      ...mockAuthState,
      user: { id: 'cust-10', email: 'patron@vesperascent.com' },
      isStaff: false,
      isMasterAdmin: false,
    };
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <ToastProvider>
          <StoreConfigProvider>
            <CartProvider>
              <WishlistProvider>
                <StoreLayout />
              </WishlistProvider>
            </CartProvider>
          </StoreConfigProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /Switch to Staff Panel/i })).not.toBeInTheDocument();
  });
});
