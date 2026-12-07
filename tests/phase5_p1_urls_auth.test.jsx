import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  buildAppUrl,
  getAppOrigin,
  normalizeAppOrigin,
  sanitizeRelativeRedirect,
} from '@/lib/appUrl';

const mockExchangeCodeForSession = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      exchangeCodeForSession: (...args) => mockExchangeCodeForSession(...args),
    },
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

import { AuthCallbackPage } from '@/pages/AuthCallbackPage';

const ROOT = process.cwd();

describe('Phase 5 Milestone P1 — App URL helpers', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it('normalizes trailing slashes and enforces HTTPS when allowLocalhost is false', () => {
    expect(
      normalizeAppOrigin('https://vespera-nu-nine.vercel.app/', { allowLocalhost: false }),
    ).toBe('https://vespera-nu-nine.vercel.app');
    expect(
      normalizeAppOrigin('http://vespera-nu-nine.vercel.app/', { allowLocalhost: false }),
    ).toBeNull();
    expect(
      normalizeAppOrigin('http://localhost:5173/', { allowLocalhost: false }),
    ).toBeNull();
    expect(
      normalizeAppOrigin('http://localhost:5173/', { allowLocalhost: true }),
    ).toBe('http://localhost:5173');
    expect(normalizeAppOrigin('not-a-url')).toBeNull();
  });

  it('builds canonical app URLs from VITE_APP_URL', () => {
    vi.stubEnv('VITE_APP_URL', 'https://vespera-nu-nine.vercel.app/');
    expect(getAppOrigin()).toBe('https://vespera-nu-nine.vercel.app');
    expect(buildAppUrl('/auth/callback?next=/staff')).toBe(
      'https://vespera-nu-nine.vercel.app/auth/callback?next=/staff',
    );
    expect(buildAppUrl('sign-in')).toBe(
      'https://vespera-nu-nine.vercel.app/sign-in',
    );
  });

  it('sanitizes relative redirect targets against open redirects', () => {
    expect(sanitizeRelativeRedirect('/staff/orders')).toBe('/staff/orders');
    expect(sanitizeRelativeRedirect('https://evil.example/phish', '/account')).toBe('/account');
    expect(sanitizeRelativeRedirect('//evil.example', '/account')).toBe('/account');
    expect(sanitizeRelativeRedirect('', '/account')).toBe('/account');
  });
});

describe('Phase 5 Milestone P1 — AuthCallbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
    mockUseAuth.mockReturnValue({
      loading: false,
      user: null,
      isStaff: false,
      isMasterAdmin: false,
      requiresPasswordReset: false,
      passwordRecoveryPending: false,
    });
  });

  it('displays callback error details when query error_description is present', () => {
    render(
      <MemoryRouter initialEntries={['/auth/callback?error_description=Link+has+expired']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Link has expired/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Customer Sign In/i })).toHaveAttribute('href', '/sign-in');
  });

  it('exchanges PKCE ?code= with Supabase auth client', async () => {
    render(
      <MemoryRouter initialEntries={['/auth/callback?code=pkce-code-123']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123');
    });
  });

  it('routes staff users into /staff when authenticated without recovery pending', async () => {
    mockUseAuth.mockReturnValue({
      loading: false,
      user: { id: 'staff-1', email: 'staff@vespera.in' },
      isStaff: true,
      isMasterAdmin: false,
      requiresPasswordReset: false,
      passwordRecoveryPending: false,
    });

    render(
      <MemoryRouter initialEntries={['/auth/callback?next=/account']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/staff" element={<div>Staff Portal Destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Staff Portal Destination')).toBeInTheDocument();
  });

  it('routes recovery sessions to the matching login surface based on role and next target', async () => {
    mockUseAuth.mockReturnValue({
      loading: false,
      user: { id: 'staff-1', email: 'staff@vespera.in' },
      isStaff: true,
      isMasterAdmin: false,
      requiresPasswordReset: false,
      passwordRecoveryPending: true,
    });

    render(
      <MemoryRouter initialEntries={['/auth/callback?type=recovery&next=/staff']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/staff/login" element={<div>Staff Recovery Login</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Staff Recovery Login')).toBeInTheDocument();
  });
});

describe('Phase 5 Milestone P1 — Production deployment & security static checks', () => {
  it('configures canonical URL in sitemap.xml and robots.txt with zero vespera.in leaks', () => {
    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');

    expect(sitemap).toContain('https://vespera-nu-nine.vercel.app/');
    expect(sitemap).not.toContain('vespera.in');
    expect(robots).toContain('Disallow: /staff');
    expect(robots).toContain('Disallow: /auth');
    expect(robots).toContain('Sitemap: https://vespera-nu-nine.vercel.app/sitemap.xml');
  });

  it('configures Razorpay + Supabase CSP and SPA rewrites in vercel.json', () => {
    const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const headersRule = vercelConfig.headers?.find((item) => item.source === '/(.*)');
    const cspHeader = headersRule?.headers?.find((item) => item.key === 'Content-Security-Policy');

    expect(cspHeader?.value).toContain('https://checkout.razorpay.com');
    expect(cspHeader?.value).toContain('https://api.razorpay.com');
    expect(cspHeader?.value).toContain('https://*.supabase.co');
    expect(vercelConfig.rewrites?.[0]?.destination).toBe('/index.html');
  });

  it('documents VITE_APP_URL and VITE_ENABLE_DEV_PAYMENT_MOCK=false in .env.example without secrets', () => {
    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    expect(envExample).toContain('VITE_APP_URL=');
    expect(envExample).toContain('VITE_ENABLE_DEV_PAYMENT_MOCK=false');
    expect(envExample.toLowerCase()).not.toContain('service_role');
    expect(envExample.toLowerCase()).not.toContain('rzp_live_');
  });

  it('configures APP_URL and ALLOW_LOCALHOST_ORIGINS gating in manage-staff edge function', () => {
    const edgeSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/manage-staff/index.ts'),
      'utf8',
    );
    expect(edgeSrc).toContain("Deno.env.get('APP_URL')");
    expect(edgeSrc).toContain('ALLOW_LOCALHOST_ORIGINS');
    expect(edgeSrc).toContain('/auth/callback?next=/staff');
  });
});
