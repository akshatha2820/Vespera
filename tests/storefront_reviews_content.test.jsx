import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { ProductDetailPage } from '@/pages/storefront/ProductDetailPage';
import { StaticContentPage } from '@/pages/storefront/StorePlaceholderPages';

const mockSubmitReview = vi.fn(async () => ({ id: 'rev-new', status: 'pending' }));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'buyer@vespera.in' },
    customerProfile: { id: 'cust-1', full_name: 'Verified Buyer' },
  }),
}));

vi.mock('@/services/storefrontService', async () => {
  const actual = await vi.importActual('@/services/storefrontService');
  return {
    ...actual,
    fetchPublicStoreConfig: vi.fn(async () => ({
      brand: { brand_name: 'Vespera' },
      store: { store_email: 'concierge@vespera.in' },
      shipping_rules: [],
      categories: [],
      scent_families: [],
      banners: [],
      content_sections: [
        {
          section_key: 'privacy-policy',
          title: 'Privacy Policy',
          body: '[OWNER TO PROVIDE] Final grievance officer details and policy text.',
        },
      ],
      indian_states: [],
    })),
    fetchPublicCatalogue: vi.fn(async () => []),
    fetchPublicOffers: vi.fn(async () => []),
    fetchPublicProductDetail: vi.fn(async () => ({
      id: 'prod-1',
      name: 'Noir Oud',
      slug: 'noir-oud',
      scent_family: { name: 'Woody & Oud', slug: 'woody-oud' },
      variants: [
        {
          id: 'var-1',
          variant_name: '50 ml Extrait',
          selling_price: 7200,
          mrp: 7800,
          in_stock: true,
          available_stock: 10,
          price_tiers: [],
        },
      ],
      images: [],
      scent_notes: [],
      reviews: [
        {
          id: 'r-1',
          reviewer_name: 'Meera K.',
          is_verified_buyer: true,
          rating: 5,
          longevity_rating: 5,
          title: 'Unmatched oud depth',
          body: 'Lasts well past twelve hours on evening linen.',
        },
      ],
      rating_summary: { count: 1, average: 5 },
    })),
    fetchEligibleReviewItem: vi.fn(async () => ({
      order_item_id: 'oi-99',
      order_number: 'VSP-2026-0001',
      variant_name: '50 ml Extrait',
    })),
    submitProductReview: (...args) => mockSubmitReview(...args),
  };
});

describe('Phase 2 Milestone M6 — Reviews & Static Legal Pages', () => {
  it('renders approved reviews and allows verified delivered buyer submission for moderation', async () => {
    render(
      <MemoryRouter initialEntries={['/products/noir-oud']}>
        <ToastProvider>
          <StoreConfigProvider>
            <CartProvider>
              <WishlistProvider>
                <Routes>
                  <Route path="/products/:slug" element={<ProductDetailPage />} />
                </Routes>
              </WishlistProvider>
            </CartProvider>
          </StoreConfigProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Unmatched oud depth')).toBeInTheDocument();
    expect(await screen.findByText(/Verified Delivered Purchase/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Describe opening notes/i), {
      target: { value: 'Rich saffron opening settling into smoky Mysore sandalwood.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Review for Moderation/i }));

    await waitFor(() => {
      expect(mockSubmitReview).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'prod-1',
          orderItemId: 'oi-99',
          rating: 5,
        }),
      );
    });
    expect(
      await screen.findByText(/Thank you — your verified review has been submitted for moderation/i),
    ).toBeInTheDocument();
  });

  it('displays [OWNER TO PROVIDE] indicator on unfinalized legal static pages', async () => {
    render(
      <MemoryRouter initialEntries={['/pages/privacy-policy']}>
        <ToastProvider>
          <StoreConfigProvider>
            <Routes>
              <Route path="/pages/:slug" element={<StaticContentPage />} />
            </Routes>
          </StoreConfigProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Privacy Policy')).toBeInTheDocument();
    expect(screen.getByText(/must be finalized in Admin before live store launch/i)).toBeInTheDocument();
  });
});
