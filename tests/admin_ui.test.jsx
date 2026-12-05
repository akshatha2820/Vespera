import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { LoginPage } from '@/pages/LoginPage';
import { ConfirmDialog, DataTable, Input, Modal } from '@/components/ui';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithPassword: vi.fn(),
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
      signOut: vi.fn(),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

describe('Admin UI Components, Forms & Auth Guard', () => {
  it('redirects unauthenticated users from /admin to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute resource="dashboard">
                    <div>Admin Dashboard</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Vespera Admin/i })).toBeInTheDocument();
    expect(screen.getByText(/Public administrator registration is disabled/i)).toBeInTheDocument();
    expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
  });

  it('validates LoginPage empty submission with clear error feedback', async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    const submitBtn = await screen.findByRole('button', { name: /Sign In to Admin/i });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter both your admin email and password/i);
  });

  it('supports DataTable search, pagination, and error retry', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <DataTable
        columns={[{ key: 'name', header: 'Name' }]}
        rows={[]}
        error="Database unavailable"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const rows = Array.from({ length: 12 }, (_, idx) => ({ id: idx + 1, name: `Item ${idx + 1}` }));
    rerender(
      <DataTable
        columns={[{ key: 'name', header: 'Name' }]}
        rows={rows}
        searchFields={['name']}
        pageSize={5}
      />,
    );

    expect(screen.getByText('Item 1')).toBeInTheDocument();
    expect(screen.queryByText('Item 6')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'Item 12' } });
    expect(screen.getByText('Item 12')).toBeInTheDocument();
  });

  it('renders accessible Input validation and ConfirmDialog escape handling', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <>
        <Input label="SKU" required error="SKU is required." />
        <ConfirmDialog
          open
          onClose={onClose}
          onConfirm={onConfirm}
          message="Archive this product?"
        />
      </>,
    );

    const input = screen.getByLabelText(/SKU/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps input focus inside Modal when parent re-renders on typing', () => {
    function Harness() {
      const [val, setVal] = useState('');
      return (
        <Modal open onClose={() => {}} title="Test Modal">
          <Input label="Product Name" value={val} onChange={(e) => setVal(e.target.value)} />
        </Modal>
      );
    }
    render(<Harness />);
    const input = screen.getByLabelText(/Product Name/i);
    input.focus();
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Noir Oud' } });
    expect(document.activeElement).toBe(input);
  });
});
