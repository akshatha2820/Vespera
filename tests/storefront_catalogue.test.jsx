import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { matchesProductQuery } from '@/utils/search';
import { ProductCard } from '@/components/storefront/ProductCard';
import { ProductDetailPage } from '@/pages/storefront/ProductDetailPage';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { ToastProvider } from '@/context/ToastContext';
import { AuthProvider } from '@/context/AuthContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';

const MOCK_PRODUCT = {
  id: 'prod-1',
  name: 'Noir Oud',
  slug: 'noir-oud',
  product_type: 'extrait_de_parfum',
  concentration: 'Extrait de Parfum (28% Oil Blend)',
  scent_profile: 'Smoky agarwood and saffron',
  short_description: 'Nocturnal oud wrapped in saffron.',
  description: 'Full editorial description.',
  is_featured: true,
  category: { id: 'cat-1', name: 'Extrait de Parfum', slug: 'extrait-de-parfum' },
  scent_family: { id: 'fam-1', name: 'Woody & Oud', slug: 'woody-oud' },
  variants: [
    {
      id: 'var-1',
      sku: 'VSP-NOIR-50',
      variant_name: '50 ml Extrait',
      volume_ml: 50,
      mrp: 7800,
      selling_price: 7200,
      in_stock: true,
      available_stock: 20,
      low_stock_threshold: 5,
      tiers: [],
    },
  ],
  images: [{ id: 'img-1', storage_path: 'products/1/main.jpg', is_main: true, display_order: 1 }],
  scent_notes: [
    { id: 'n1', name: 'Saffron', tier: 'top' },
    { id: 'n2', name: 'Damascus Rose', tier: 'heart' },
    { id: 'n3', name: 'Aged Agarwood (Oud)', tier: 'base' },
  ],
  tax_info: { tax_configured: false },
  reviews: [],
  rating_summary: { average: null, count: 0 },
};

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getStoragePublicUrl: (_b, p) => `https://cdn.example/${p}`,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc: vi.fn((fnName, args) => {
      if (fnName === 'get_public_product_detail') {
        return Promise.resolve({
          data: args?.p_slug === 'noir-oud' ? MOCK_PRODUCT : null,
          error: null,
        });
      }
      return Promise.resolve({ data: [], error: null });
    }),
  },
}));

function renderWithProviders(ui, initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <AuthProvider>
          <StoreConfigProvider>
            <CartProvider>
              <WishlistProvider>{ui}</WishlistProvider>
            </CartProvider>
          </StoreConfigProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Phase 2 Milestone M2 — Catalogue, Search & Product Detail', () => {
  it('matches product search across names, notes, and scent family without SKU leak', () => {
    expect(matchesProductQuery(MOCK_PRODUCT, 'saffron')).toBe(true);
    expect(matchesProductQuery(MOCK_PRODUCT, 'woody')).toBe(true);
    expect(matchesProductQuery(MOCK_PRODUCT, 'VSP-NOIR')).toBe(false);
  });

  it('renders ProductCard with INR price, discount badge, and no fake rating when count is 0', () => {
    renderWithProviders(<ProductCard product={MOCK_PRODUCT} />);
    expect(screen.getByText('Noir Oud')).toBeInTheDocument();
    expect(screen.getByText('₹7,200')).toBeInTheDocument();
    expect(screen.getByText('8% Off')).toBeInTheDocument();
    expect(screen.queryByText(/verified reviews/i)).not.toBeInTheDocument();
  });

  it('renders ProductDetailPage with scent pyramid and hides GST when tax_configured is false', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/products/:slug" element={<ProductDetailPage />} />
      </Routes>,
      '/products/noir-oud',
    );

    expect(await screen.findByRole('heading', { name: 'Noir Oud' })).toBeInTheDocument();
    expect(screen.getByText('Saffron')).toBeInTheDocument();
    expect(screen.getByText('Aged Agarwood (Oud)')).toBeInTheDocument();
    expect(screen.queryByText(/Inclusive of all taxes/i)).not.toBeInTheDocument();
  });

  it('returns Not Found view for unpublished or missing product slug', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/products/:slug" element={<ProductDetailPage />} />
      </Routes>,
      '/products/draft-secret',
    );

    expect(await screen.findByRole('heading', { name: /Page Not Found/i })).toBeInTheDocument();
  });
});
