import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { fetchCustomerLifetimeValue, listCustomers } from '@/services/commerceService';
import { formatDateTime, formatINR } from '@/utils/format';
import { Button, DataTable, Modal, PageHeader, SectionCard } from '@/components/ui';

export function CustomersPage() {
  const { isMasterAdmin } = useAuth();
  const { pushToast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [ltv, setLtv] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCustomers(await listCustomers());
    } catch (err) {
      setError(err.message || 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function inspectCustomer(customer) {
    setSelected(customer);
    setLtv(null);
    if (isMasterAdmin) {
      try {
        const val = await fetchCustomerLifetimeValue(customer.id);
        setLtv(val);
      } catch (err) {
        pushToast(err.message || 'Unable to fetch lifetime value.', 'error');
      }
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Customers' }]}
        title="Customer Directory"
        description="Least-privilege customer records. Lifetime financial spend is restricted to Master Admin."
      />

      <SectionCard>
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={customers}
          searchFields={['full_name', 'email', 'phone']}
          emptyTitle="No customer records yet"
          emptyDescription="Real customer profiles appear here as accounts or orders are recorded."
          columns={[
            { key: 'full_name', header: 'Name', render: (r) => r.full_name || '—' },
            { key: 'email', header: 'Email', render: (r) => r.email || '—' },
            { key: 'phone', header: 'Phone', render: (r) => r.phone || '—' },
            {
              key: 'registered_at',
              header: 'Registered',
              render: (r) => formatDateTime(r.registered_at),
            },
            {
              key: 'actions',
              header: 'Details',
              render: (r) => (
                <Button variant="secondary" size="sm" onClick={() => void inspectCustomer(r)}>
                  View
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.full_name || 'Customer Details'}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <p>
              <strong>Email:</strong> {selected.email || '—'}
            </p>
            <p>
              <strong>Phone:</strong> {selected.phone || '—'}
            </p>
            {isMasterAdmin && (
              <p>
                <strong>Lifetime Order Value (Master Admin):</strong>{' '}
                {ltv !== null ? formatINR(ltv) : 'Calculating…'}
              </p>
            )}
            <div>
              <p className="font-semibold mb-1">Saved Addresses</p>
              {selected.addresses?.length ? (
                <ul className="space-y-2">
                  {selected.addresses.map((a) => (
                    <li key={a.id} className="rounded border border-champagne p-3 text-xs">
                      {a.recipient_name} — {a.address_line1}, {a.city}, {a.state} {a.pincode}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-ink-muted">No saved addresses.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
