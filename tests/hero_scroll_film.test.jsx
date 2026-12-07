import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { CartProvider } from '@/context/CartContext';
import { evaluateHeroTimeline } from '@/components/storefront/hero3d/timeline';

const mocks = vi.hoisted(() => ({
  webglEnabled: false,
  reducedMotion: false,
  setProgress: vi.fn(),
  renderFrame: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  lenisOn: vi.fn(),
  lenisRaf: vi.fn(),
  lenisDestroy: vi.fn(),
}));

vi.mock('@/components/storefront/hero3d/createHeroFilmScene', () => ({
  isWebGLAvailable: () => mocks.webglEnabled,
  createHeroFilmScene: () => ({
    setProgress: mocks.setProgress,
    renderFrame: mocks.renderFrame,
    resize: mocks.resize,
    dispose: mocks.dispose,
  }),
}));

vi.mock('lenis', () => ({
  default: class MockLenis {
    on(...args) {
      mocks.lenisOn(...args);
    }
    raf(...args) {
      mocks.lenisRaf(...args);
    }
    destroy() {
      mocks.lenisDestroy();
    }
  },
}));

import { HeroScrollFilm } from '@/components/storefront/HeroScrollFilm';

function renderWithProviders(ui) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <CartProvider>{ui}</CartProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

const SAMPLE_SPOTLIGHT = {
  id: 'prod-noir-1',
  name: 'Noir Oud',
  slug: 'noir-oud',
  concentration: 'Extrait de Parfum',
  scent_family: { name: 'Woody & Oud', slug: 'woody-oud' },
  images: [{ storage_path: 'products/noir-oud.jpg', is_main: true, display_order: 1 }],
  variants: [
    {
      id: 'var-noir-50',
      variant_name: '50 ml Extrait',
      mrp: 7600,
      selling_price: 6800,
      in_stock: true,
    },
  ],
};

describe('HeroScrollFilm — 3D Scroll Film & Accessible Fallbacks', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.webglEnabled = false;
    mocks.reducedMotion = false;
    mocks.setProgress.mockClear();
    mocks.renderFrame.mockClear();
    mocks.resize.mockClear();
    mocks.dispose.mockClear();
    mocks.lenisOn.mockClear();
    mocks.lenisRaf.mockClear();
    mocks.lenisDestroy.mockClear();

    window.matchMedia = vi.fn(() => ({
      matches: mocks.reducedMotion,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  it('evaluates 3-act timeline curves accurately across scroll progress 0 -> 1', () => {
    const start = evaluateHeroTimeline(0);
    expect(start.shellOpenT).toBe(0);
    expect(start.shellVisibilityT).toBe(1);
    expect(start.heroCopyOpacity).toBe(1);
    expect(start.duskT).toBe(0);
    expect(start.underwaterT).toBe(0);
    expect(start.spotlightCardT).toBe(0);

    const endActOne = evaluateHeroTimeline(0.35);
    expect(endActOne.shellOpenT).toBe(1);
    expect(endActOne.heroCopyOpacity).toBe(0);
    expect(endActOne.bottleRevealT).toBe(1);

    const midActTwo = evaluateHeroTimeline(0.6);
    expect(midActTwo.shellVisibilityT).toBe(0);
    expect(midActTwo.duskT).toBe(1);
    expect(midActTwo.underwaterT).toBe(0);

    const endActThree = evaluateHeroTimeline(1);
    expect(endActThree.diveT).toBe(1);
    expect(endActThree.underwaterT).toBe(1);
    expect(endActThree.spotlightCardT).toBe(1);
  });

  it('renders original static ArchFrame hero when WebGL is unavailable or reduced-motion is active', () => {
    mocks.webglEnabled = false;
    renderWithProviders(
      <HeroScrollFilm
        brand={{ brand_name: 'Vespera', description: 'High-oil Indian perfumes.' }}
        heroBanner={null}
        heroImageUrl="/assets/hero.jpg"
        freeThreshold={2500}
        spotlightProduct={SAMPLE_SPOTLIGHT}
      />,
    );

    expect(screen.getByText(/Quiet Luxury,/i)).toBeInTheDocument();
    expect(screen.getByText('Dusk')).toBeInTheDocument();
    expect(screen.getByText('18–30% Oil Blend')).toBeInTheDocument();
    expect(screen.getByText(/Complimentary shipping over/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Collection/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Discovery Sets/i })).toBeInTheDocument();
  });

  it('mounts 320vh sticky WebGL film + Lenis, populates frosted spotlight card, and disposes cleanly on unmount', async () => {
    mocks.webglEnabled = true;
    mocks.reducedMotion = false;

    const { unmount } = renderWithProviders(
      <HeroScrollFilm
        brand={{ brand_name: 'Vespera', description: 'High-oil Indian perfumes.' }}
        heroBanner={null}
        heroImageUrl="/assets/hero.jpg"
        freeThreshold={2500}
        spotlightProduct={SAMPLE_SPOTLIGHT}
        loadingCatalogue={false}
      />,
    );

    const section = screen.getByLabelText(/Vespera Featured Fragrance Film/i);
    expect(section.className).toContain('h-[320vh]');

    expect(screen.getByText('Noir Oud')).toBeInTheDocument();
    expect(screen.getByText('Woody & Oud')).toBeInTheDocument();
    expect(screen.getByText(/50 ml Extrait · Extrait de Parfum/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Fragrance/i })).toHaveAttribute(
      'href',
      '/products/noir-oud',
    );

    await waitFor(() => {
      expect(mocks.resize).toHaveBeenCalled();
      expect(mocks.lenisOn).toHaveBeenCalledWith('scroll', expect.any(Function));
    });

    fireEvent.click(screen.getByRole('button', { name: /Quick add Noir Oud/i }));
    const savedCart = JSON.parse(window.localStorage.getItem('vespera_cart_v1') || '[]');
    expect(savedCart).toHaveLength(1);
    expect(savedCart[0].variant_id).toBe('var-noir-50');

    unmount();
    expect(mocks.lenisDestroy).toHaveBeenCalledTimes(1);
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
  });
});
