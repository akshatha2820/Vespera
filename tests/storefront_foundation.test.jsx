import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  computeDiscountPercent,
  formatPrice,
  getEffectiveVariantPrice,
  getPriceRangeSummary,
} from '@/utils/price';
import { AddressSchema, EmailSchema, NewsletterSchema } from '@/lib/schemas';
import { INDIAN_STATES } from '@/utils/indianStates';
import { ArchFrame } from '@/components/storefront/ArchFrame';
import { StoreButton } from '@/components/storefront/StoreButton';
import { CustomerSignInPage } from '@/pages/storefront/CustomerSignInPage';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
      verifyOtp: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn(),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

describe('Phase 2 Milestone M1 — Foundation Utilities, Schemas & Auth', () => {
  it('formats INR prices, computes discounts, and resolves variant tiers', () => {
    expect(formatPrice(7200)).toBe('₹7,200');
    expect(computeDiscountPercent(7800, 7200)).toBe(8);
    expect(computeDiscountPercent(5000, 5000)).toBe(0);

    const variant = {
      selling_price: 5000,
      tiers: [
        { min_quantity: 2, unit_price: 4600 },
        { min_quantity: 5, unit_price: 4200 },
      ],
    };
    expect(getEffectiveVariantPrice(variant, 1)).toBe(5000);
    expect(getEffectiveVariantPrice(variant, 2)).toBe(4600);
    expect(getEffectiveVariantPrice(variant, 5)).toBe(4200);

    const range = getPriceRangeSummary([{ selling_price: 7200 }, { selling_price: 11400 }]);
    expect(range.label).toBe('From ₹7,200');
  });

  it('validates Indian addresses, emails, newsletter consent, and state list', () => {
    expect(INDIAN_STATES.length).toBe(36);
    expect(EmailSchema.safeParse('Shopper@Example.com').data).toBe('shopper@example.com');
    expect(NewsletterSchema.safeParse({ email: 'a@b.com', consent: false }).success).toBe(false);
    expect(
      AddressSchema.safeParse({
        recipient_name: 'Ananya Rao',
        phone: '9876543210',
        address_line1: '12 Lavelle Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      }).success,
    ).toBe(true);
    expect(
      AddressSchema.safeParse({
        recipient_name: 'Ananya Rao',
        phone: '12345',
        address_line1: '12 Lavelle Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '000123',
      }).success,
    ).toBe(false);
  });

  it('renders ArchFrame and StoreButton primitives cleanly', () => {
    render(
      <div>
        <ArchFrame goldOutline>
          <span>Bottle</span>
        </ArchFrame>
        <StoreButton variant="primary">Explore Collection</StoreButton>
      </div>,
    );
    expect(screen.getByText('Bottle')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explore Collection' })).toBeInTheDocument();
  });

  it('renders CustomerSignInPage Sign In, Sign Up, and Email OTP tabs cleanly', async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <CustomerSignInPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Welcome Back/i })).toBeInTheDocument();
    expect(screen.getByText(/Phone OTP sign-in is disabled for launch/i)).toBeInTheDocument();

    // Switch to Sign Up tab
    fireEvent.click(screen.getByRole('tab', { name: /Sign Up/i }));
    expect(screen.getByRole('heading', { name: /Create Account/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Enter your full name/i);

    // Switch to Email OTP tab
    fireEvent.click(screen.getByRole('tab', { name: /Email OTP/i }));
    expect(screen.getByRole('heading', { name: /Sign In with Email Code/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Send Verification Code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Enter a valid email address/i);
  });
});
