import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import {
  GUEST_SAVED_ADDRESSES_KEY,
  loadGuestSavedAddresses,
  removeGuestSavedAddress,
  upsertGuestSavedAddress,
} from '@/lib/guestAddresses';
import { CheckoutPage } from '@/pages/storefront/CheckoutPage';

const mocks = vi.hoisted(() => ({
  user: null,
  customerProfile: null,
  refreshCustomerProfile: vi.fn(async () => null),
  addresses: [],
  saveCustomerAddress: vi.fn(async (payload) => ({
    id: 'addr-saved-1',
    country: 'India',
    ...payload,
  })),
  ensureCustomerProfile: vi.fn(async () => ({ id: 'cust-fallback-1' })),
  placeCodOrder: vi.fn(async () => ({
    order_id: 'ord-1',
    order_number: 'VSP-2026-0101',
    total_amount: 1500,
    guest_access_token: 'vsp_tok_abc_123456',
  })),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mocks.user,
    customerProfile: mocks.customerProfile,
    refreshCustomerProfile: mocks.refreshCustomerProfile,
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
      indian_states: [{ name: 'Maharashtra', code: 'MH' }, { name: 'Karnataka', code: 'KA' }],
    })),
    calculateStorefrontQuote: vi.fn(async () => ({
      lines: [{ variant_id: 'var-1', quantity: 1, unit_price: 1500, mrp: 1500, stock_ok: true }],
      subtotal: 1500,
      discount_amount: 0,
      shipping_amount: 0,
      cod_available: true,
      cod_fee: 0,
      tax_configured: false,
      grand_total: 1500,
      has_stock_issue: false,
      maintenance_mode: false,
      quote_hash: 'hash_save_addr',
    })),
    fetchCustomerAddresses: vi.fn(async () => mocks.addresses),
    saveCustomerAddress: (...args) => mocks.saveCustomerAddress(...args),
    ensureCustomerProfile: (...args) => mocks.ensureCustomerProfile(...args),
    placeCodOrder: (...args) => mocks.placeCodOrder(...args),
  };
});

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <ToastProvider>
        <StoreConfigProvider>
          <CartProvider>
            <WishlistProvider>
              <Routes>
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/order-confirmed/:orderNumber" element={<div>Confirmed</div>} />
              </Routes>
            </WishlistProvider>
          </CartProvider>
        </StoreConfigProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Save Address on Checkout (Guest & Signed-in)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.user = null;
    mocks.customerProfile = null;
    mocks.addresses = [];
    mocks.saveCustomerAddress.mockClear();
    mocks.ensureCustomerProfile.mockClear();
    mocks.placeCodOrder.mockClear();
    window.localStorage.setItem(
      'vespera_cart_v1',
      JSON.stringify([
        {
          variant_id: 'var-1',
          product_id: 'prod-1',
          product_name: 'Discovery Set',
          product_slug: 'discovery-set',
          variant_name: '5 x 2 ml',
          unit_price: 1500,
          mrp: 1500,
          quantity: 1,
        },
      ]),
    );
  });

  it('stores, deduplicates, switches default, and removes guest browser addresses', () => {
    const first = upsertGuestSavedAddress({
      label: 'Home',
      recipient_name: 'Aarav Mehta',
      phone: '9876543210',
      address_line1: '12 Lavelle Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      is_default: true,
    });
    expect(first.list).toHaveLength(1);
    expect(first.saved.is_default).toBe(true);

    const second = upsertGuestSavedAddress({
      label: 'Studio',
      recipient_name: 'Aarav Mehta',
      phone: '9876543210',
      address_line1: '88 Pali Hill',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
      is_default: true,
    });
    expect(second.list).toHaveLength(2);
    expect(second.list[0].label).toBe('Studio');
    expect(second.list[0].is_default).toBe(true);
    expect(second.list[1].is_default).toBe(false);

    const afterRemove = removeGuestSavedAddress(second.saved.id);
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].is_default).toBe(true);
    expect(loadGuestSavedAddresses()).toHaveLength(1);
  });

  it('allows guest shoppers to save and remove an address directly on /checkout', async () => {
    renderCheckout();
    expect(await screen.findByText(/2\. Delivery Address/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), {
      target: { value: 'Rhea Kapoor' },
    });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), {
      target: { value: '9820123456' },
    });
    fireEvent.change(screen.getByLabelText(/House \/ Flat/i), {
      target: { value: '42 Carter Road' },
    });
    fireEvent.change(screen.getByLabelText(/^City/i), {
      target: { value: 'Mumbai' },
    });
    fireEvent.change(screen.getByLabelText(/6-Digit PIN Code/i), {
      target: { value: '400050' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Work' }));

    fireEvent.click(screen.getByRole('button', { name: /Save Address/i }));

    expect(await screen.findByText(/Saved Addresses \(This Browser\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Work — Rhea Kapoor/i)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(GUEST_SAVED_ADDRESSES_KEY) || '[]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Use New Address/i }));
    expect(screen.getByLabelText(/House \/ Flat/i)).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: /Remove saved Work address/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Work — Rhea Kapoor/i)).not.toBeInTheDocument();
    });
  });

  it('focuses House / street field with inline alert when empty, and accepts 3+ char house numbers', async () => {
    renderCheckout();
    expect(await screen.findByText(/2\. Delivery Address/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), {
      target: { value: 'Rhea Kapoor' },
    });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), {
      target: { value: '9820123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Address/i }));

    const errorEls = await screen.findAllByText(/House \/ street address is required\./i);
    expect(errorEls.length).toBeGreaterThanOrEqual(1);
    expect(document.activeElement).toBe(screen.getByLabelText(/House \/ Flat/i));

    fireEvent.change(screen.getByLabelText(/House \/ Flat/i), {
      target: { value: '12A' },
    });
    fireEvent.change(screen.getByLabelText(/^City/i), {
      target: { value: 'Mumbai' },
    });
    fireEvent.change(screen.getByLabelText(/6-Digit PIN Code/i), {
      target: { value: '400050' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Address/i }));

    expect(await screen.findByText(/Home — Rhea Kapoor/i)).toBeInTheDocument();
  });

  it('saves signed-in customer address to Supabase with ensureCustomerProfile fallback', async () => {
    mocks.user = { id: 'auth-u1', email: 'patron@vespera.in' };
    mocks.customerProfile = null;
    mocks.addresses = [];

    renderCheckout();
    expect(await screen.findByText(/saved to your account/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), {
      target: { value: 'Devika Nair' },
    });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), {
      target: { value: '9845098450' },
    });
    fireEvent.change(screen.getByLabelText(/House \/ Flat/i), {
      target: { value: '18 Indiranagar 100ft Rd' },
    });
    fireEvent.change(screen.getByLabelText(/^City/i), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/State \/ UT/i), {
      target: { value: 'Karnataka' },
    });
    fireEvent.change(screen.getByLabelText(/6-Digit PIN Code/i), {
      target: { value: '560038' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Studio' }));

    fireEvent.click(screen.getByRole('button', { name: /Save Address/i }));

    await waitFor(() => {
      expect(mocks.ensureCustomerProfile).toHaveBeenCalledTimes(1);
      expect(mocks.saveCustomerAddress).toHaveBeenCalledWith(
        expect.objectContaining({
          customer_id: 'cust-fallback-1',
          label: 'Studio',
          recipient_name: 'Devika Nair',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
          is_default: true,
        }),
      );
    });
  });
});
