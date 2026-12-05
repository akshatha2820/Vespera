import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { AccountAddressesPage } from '@/pages/storefront/AccountAddressesPage';
import { AccountOrdersPage } from '@/pages/storefront/AccountOrdersPage';
import { AccountOrderDetailPage } from '@/pages/storefront/AccountOrderDetailPage';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'patron@vespera.in' },
    customerProfile: { id: 'cust-1', full_name: 'Aarav Rao', phone: '9876543210' },
    signOut: vi.fn(),
  }),
}));

vi.mock('@/services/storefrontService', async () => {
  const actual = await vi.importActual('@/services/storefrontService');
  return {
    ...actual,
    fetchPublicStoreConfig: vi.fn(async () => ({
      brand: { brand_name: 'Vespera' },
      store: {},
      shipping_rules: [],
      categories: [],
      scent_families: [],
      banners: [],
      content_sections: [],
      indian_states: [{ name: 'Maharashtra', code: 'MH' }],
    })),
    fetchPublicCatalogue: vi.fn(async () => [
      {
        id: 'prod-1',
        name: 'Noir Oud',
        slug: 'noir-oud',
        images: [{ storage_path: 'products/noir.jpg' }],
        variants: [{ id: 'var-1', variant_name: '50 ml Extrait', selling_price: 7200, mrp: 7800, in_stock: true }],
      },
    ]),
    fetchCustomerAddresses: vi.fn(async () => [
      {
        id: 'addr-1',
        label: 'Studio',
        recipient_name: 'Aarav Rao',
        phone: '+91 9876543210',
        address_line1: '12 Kala Ghoda Lane',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        is_default: true,
      },
    ]),
    saveCustomerAddress: vi.fn(async (p) => ({ id: 'addr-2', ...p })),
    archiveCustomerAddress: vi.fn(async () => true),
    fetchCustomerOrders: vi.fn(async () => [
      {
        id: 'ord-1',
        order_number: 'VSP-2026-0001',
        order_status: 'delivered',
        payment_method: 'cod',
        total_amount: 7200,
        placed_at: '2026-12-01T10:00:00Z',
        order_items: [
          {
            id: 'oi-1',
            product_id: 'prod-1',
            variant_id: 'var-1',
            product_name_snapshot: 'Noir Oud',
            variant_name_snapshot: '50 ml Extrait',
            quantity: 1,
            unit_price_snapshot: 7200,
            line_total: 7200,
          },
        ],
      },
    ]),
    fetchCustomerOrderDetail: vi.fn(async (orderNumber) => ({
      id: 'ord-1',
      order_number: orderNumber,
      order_status: 'shipped',
      payment_method: 'cod',
      subtotal_amount: 7200,
      discount_amount: 0,
      shipping_amount: 0,
      tax_amount: 0,
      total_amount: 7200,
      carrier_name: 'BlueDart Express',
      tracking_number: 'BD123456789',
      placed_at: '2026-12-01T10:00:00Z',
      order_items: [
        {
          id: 'oi-1',
          product_name_snapshot: 'Noir Oud',
          variant_name_snapshot: '50 ml Extrait',
          quantity: 1,
          unit_price_snapshot: 7200,
          line_total: 7200,
        },
      ],
      order_addresses: [
        {
          address_type: 'shipping',
          recipient_name: 'Aarav Rao',
          address_line1: '12 Kala Ghoda Lane',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
        },
      ],
      order_status_history: [
        { id: 'h-1', new_status: 'pending', note: 'COD confirmed', changed_at: '2026-12-01T10:00:00Z' },
      ],
    })),
  };
});

function renderAccount(ui, initialEntry = '/') {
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

describe('Phase 2 Milestone M4 — Customer Addresses & Orders', () => {
  it('renders saved Indian addresses and validates add-address form', async () => {
    renderAccount(<AccountAddressesPage />);
    expect(await screen.findByText(/12 Kala Ghoda Lane/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add New Address/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Address/i }));

    await waitFor(() => {
      expect(screen.getByText(/House \/ street address is required/i)).toBeInTheDocument();
    });
  });

  it('renders customer order list and allows reorder', async () => {
    renderAccount(<AccountOrdersPage />);
    expect(await screen.findByText('VSP-2026-0001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reorder/i }));
    await waitFor(() => {
      expect(screen.getByText(/Added 1 item\(s\) back to your shopping bag/i)).toBeInTheDocument();
    });
  });

  it('renders order detail page with carrier tracking and timeline', async () => {
    renderAccount(
      <Routes>
        <Route path="/account/orders/:orderNumber" element={<AccountOrderDetailPage />} />
      </Routes>,
      '/account/orders/VSP-2026-0001',
    );
    expect(await screen.findByText(/Order VSP-2026-0001/i)).toBeInTheDocument();
    expect(screen.getByText(/BlueDart Express/i)).toBeInTheDocument();
    expect(screen.getByText(/COD confirmed/i)).toBeInTheDocument();
  });
});
