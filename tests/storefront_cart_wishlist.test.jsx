import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { MiniCartDrawer } from '@/components/storefront/MiniCartDrawer';
import { CartPage } from '@/pages/storefront/CartPage';
import { WishlistPage } from '@/pages/storefront/WishlistPage';

vi.mock('@/services/storefrontService', async () => {
  const actual = await vi.importActual('@/services/storefrontService');
  return {
    ...actual,
    fetchPublicStoreConfig: vi.fn(async () => ({
      brand: { brand_name: 'Vespera' },
      store: {},
      shipping_rules: [{ id: 'sr-1', free_shipping_threshold: 5000 }],
      categories: [],
      scent_families: [],
      banners: [],
      content_sections: [],
      indian_states: [],
    })),
    fetchPublicCatalogue: vi.fn(async () => [
      {
        id: 'prod-1',
        name: 'Noir Oud',
        slug: 'noir-oud',
        scent_family: { name: 'Woody & Oud', slug: 'woody-oud' },
        images: [{ storage_path: 'products/noir.jpg', is_main: true }],
        variants: [
          {
            id: 'var-1',
            variant_name: '50 ml Extrait',
            selling_price: 7200,
            mrp: 7800,
            in_stock: true,
          },
        ],
      },
    ]),
    fetchPublicOffers: vi.fn(async () => [
      {
        id: 'off-1',
        code: 'WELCOME10',
        description: '10% off your first order',
        discount_type: 'percentage',
        discount_value: 10,
        minimum_order_amount: 1000,
      },
    ]),
    calculateStorefrontQuote: vi.fn(async ({ items, couponCode }) => {
      const subtotal = items.reduce((s, it) => s + 7200 * Number(it.quantity), 0);
      const valid = couponCode === 'WELCOME10';
      const discount = valid ? Math.round(subtotal * 0.1) : 0;
      const threshold = 5000;
      return {
        lines: items.map((it) => ({
          variant_id: it.variant_id,
          quantity: it.quantity,
          unit_price: 7200,
          mrp: 7800,
          stock_ok: true,
          available_stock: 15,
        })),
        subtotal,
        mrp_total: items.reduce((s, it) => s + 7800 * Number(it.quantity), 0),
        savings_from_mrp: 600,
        coupon_code: couponCode || null,
        coupon_valid: valid,
        coupon_message: couponCode
          ? valid
            ? 'WELCOME10 applied cleanly'
            : 'Invalid coupon code'
          : null,
        discount_amount: discount,
        shipping_amount: subtotal >= threshold ? 0 : 150,
        free_shipping_threshold: threshold,
        free_shipping_remaining: Math.max(0, threshold - subtotal),
        cod_available: true,
        cod_fee: 0,
        tax_configured: false,
        grand_total: Math.max(0, subtotal - discount),
        has_stock_issue: false,
        maintenance_mode: false,
      };
    }),
  };
});

function renderWithProviders(ui) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <StoreConfigProvider>
            <CartProvider>
              <WishlistProvider>{ui}</WishlistProvider>
            </CartProvider>
          </StoreConfigProvider>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Phase 2 Milestone M3 — Cart, MiniCartDrawer, Offers & Wishlist', () => {
  it('shows empty shopping bag state in CartPage cleanly', () => {
    window.localStorage.clear();
    renderWithProviders(<CartPage />);
    expect(screen.getByText(/Your shopping bag is currently empty/i)).toBeInTheDocument();
  });

  it('renders CartPage items, applies public offer coupon, and updates totals', async () => {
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

    renderWithProviders(<CartPage />);
    expect(await screen.findByText('Noir Oud')).toBeInTheDocument();
    expect(await screen.findByText(/Complimentary delivery unlocked/i)).toBeInTheDocument();

    const offersBtn = await screen.findByRole('button', { name: /View Offers/i });
    fireEvent.click(offersBtn);
    const applyOfferBtn = await screen.findByRole('button', { name: /Apply offer WELCOME10/i });
    fireEvent.click(applyOfferBtn);

    await waitFor(() => {
      expect(screen.getByText(/WELCOME10 applied cleanly/i)).toBeInTheDocument();
    });
  });

  it('renders WishlistPage and moves saved item to Shopping Bag', async () => {
    window.localStorage.removeItem('vespera_cart_v1');
    window.localStorage.setItem(
      'vespera_wishlist_v1',
      JSON.stringify([{ product_id: 'prod-1', variant_id: 'var-1' }]),
    );

    renderWithProviders(
      <>
        <WishlistPage />
        <MiniCartDrawer />
      </>,
    );

    expect(await screen.findByText('Noir Oud')).toBeInTheDocument();
    const moveBtn = screen.getByRole('button', { name: /Move to Bag/i });
    fireEvent.click(moveBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Shopping Bag' })).toBeInTheDocument();
    });
  });
});
