import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/context/ThemeContext';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CustomerSignInPage } from '@/pages/storefront/CustomerSignInPage';
import { LoginPage } from '@/pages/LoginPage';
import {
  evaluateCustomerPassword,
  formatFriendlyAuthError,
} from '@/utils/passwordStrength';

const authMock = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUpWithPassword: vi.fn(),
  sendCustomerEmailOtp: vi.fn(),
  verifyEmailOtp: vi.fn(),
  requestPasswordReset: vi.fn(),
  completePasswordRecovery: vi.fn(),
  sendEmailOtp: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    isStaff: false,
    isMasterAdmin: false,
    can: () => false,
    isConfigured: true,
    sessionError: null,
    phoneOtpEnabled: false,
    passwordRecoveryPending: false,
    requiresPasswordReset: false,
    ...authMock,
  }),
}));

describe('Theme System & Professional Auth UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
  });

  it('toggles Light & Dark theme cleanly and persists in localStorage + CSS tokens', () => {
    render(
      <ThemeProvider>
        <ThemeToggle showLabel />
      </ThemeProvider>,
    );

    const btn = screen.getByRole('button', { name: /Switch to dark theme/i });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.dataset.theme).toBe('light');

    fireEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('vespera_theme_v1')).toBe('dark');
    expect(screen.getByRole('button', { name: /Switch to light theme/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const tokensCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    expect(tokensCss).toContain(":root[data-theme='dark']");
    expect(tokensCss).toContain('--sf-cream-100:');
    expect(tokensCss).toContain('--color-ivory:');
  });

  it('evaluates password strength and formats rate-limit auth errors clearly', () => {
    expect(evaluateCustomerPassword('abc').score).toBe(1);
    expect(evaluateCustomerPassword('Vespera@2026')).toMatchObject({
      score: 4,
      label: 'Strong',
      meetsMinimum: true,
    });
    expect(formatFriendlyAuthError('email rate limit exceeded')).toMatch(/wait a few minutes/i);
  });

  it('renders editorial Sign Up UX with strength meter, confirm match, typo fix & toggles', async () => {
    authMock.signUpWithPassword.mockResolvedValue({
      error: 'For security purposes, email rate limit exceeded',
    });

    render(
      <MemoryRouter>
        <ThemeProvider>
          <CustomerSignInPage initialMode="signup" />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Your Private Fragrance Sanctuary/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Meera Iyer' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'meera@gamil.com' },
    });

    expect(screen.getByText(/meera@gmail\.com/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Fix email/i }));
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('meera@gmail.com');

    const passInput = screen.getByLabelText(/^Password \*/i);
    const confirmInput = screen.getByLabelText(/^Confirm \*/i);

    fireEvent.change(passInput, { target: { value: 'Vespera@2026' } });
    expect(screen.getByText('Strong')).toBeInTheDocument();

    fireEvent.change(confirmInput, { target: { value: 'Vespera@202' } });
    expect(screen.getByText(/Passwords do not match yet/i)).toBeInTheDocument();

    fireEvent.change(confirmInput, { target: { value: 'Vespera@2026' } });
    expect(screen.getByText(/Passwords match/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Show password$/i }));
    expect(passInput).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    await waitFor(() => {
      expect(authMock.signUpWithPassword).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Email sending limit reached/i);
  });

  it('renders Admin LoginPage with ThemeToggle, storefront return link & password visibility toggle', () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <LoginPage />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /Return to Storefront/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Switch to dark theme/i })).toBeInTheDocument();

    const adminPass = screen.getByLabelText(/^Password/i);
    expect(adminPass).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /^Show password$/i }));
    expect(adminPass).toHaveAttribute('type', 'text');
  });
});
