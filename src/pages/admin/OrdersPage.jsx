import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listOrders, updateOrderStatus } from '@/services/commerceService';
import { formatDateTime, formatINR } from '@/utils/format';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  statusTone,
} from '@/components/ui';

const ORDER_STATUSES = [
  'pending_payment',
  'payment_failed',
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
  'refunded',
];

const ALLOWED_NEXT_STATUSES = {
  pending_payment: ['pending_payment', 'confirmed', 'payment_failed', 'cancelled'],
  payment_failed: ['payment_failed', 'pending_payment', 'confirmed', 'cancelled'],
  pending: ['pending', 'confirmed', 'processing', 'cancelled'],
  confirmed: ['confirmed', 'processing', 'packed', 'shipped', 'cancelled'],
  processing: ['processing', 'packed', 'shipped', 'cancelled'],
  packed: ['packed', 'shipped', 'cancelled'],
  shipped: ['shipped', 'delivered', 'returned'],
  delivered: ['delivered', 'returned', 'refunded'],
  cancelled: ['cancelled', 'refunded'],
  returned: ['returned', 'refunded'],
  refunded: ['refunded'],
};

export function OrdersPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canEdit = can('orders', 'edit');
  const canViewPayments = can('payments', 'view');

  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState('pending');
  const [nextFulfilment, setNextFulfilment] = useState('unfulfilled');
  const [carrierName, setCarrierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [transitionNote, setTransitionNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listOrders();
      setOrders(data);
      if (selected) {
        const refreshed = data.find((o) => o.id === selected.id);
        if (refreshed) setSelected(refreshed);
      }
    } catch (err) {
      setError(err.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [selected]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUpdateOrder(e) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const patch = {
        order_status: nextStatus,
        fulfilment_status: nextFulfilment,
        carrier_name: carrierName.trim() || null,
        tracking_number: trackingNumber.trim() || null,
        tracking_url: trackingUrl.trim() || null,
        note: transitionNote.trim() || '',
      };
      await updateOrderStatus(selected.id, patch);
      setTransitionNote('');
      pushToast('Order status and shipment tracking updated via validated RPC.', 'success');
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update order.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
    if (fromDate && o.placed_at < fromDate) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Orders & Invoices' }]}
        title="Orders & Historical Snapshots"
        description="Order items, addresses, tax breakdowns, and issued invoices preserve immutable point-in-time snapshots."
      />

      <SectionCard>
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={filtered}
          searchPlaceholder="Search order #, customer name, email..."
          searchFields={['order_number', 'customer_name_snapshot', 'customer_email_snapshot']}
          emptyTitle="No orders recorded"
          emptyDescription="Orders appear here once recorded; payment gateway integration is excluded in Phase 1."
          filters={
            <div className="flex flex-wrap gap-2">
              <div className="w-40">
                <Select
                  aria-label="Filter order status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-40">
                <Input
                  aria-label="Filter from date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
            </div>
          }
          columns={[
            {
              key: 'order_number',
              header: 'Order #',
              render: (r) => (
                <div>
                  <span className="font-mono font-medium">{r.order_number}</span>
                  {r.is_test_data && <Badge tone="info" className="ml-2">Test</Badge>}
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.customer_name_snapshot}</p>
                  <p className="text-xs text-ink-muted">{r.customer_email_snapshot || '—'}</p>
                </div>
              ),
            },
            {
              key: 'total_amount',
              header: 'Total',
              render: (r) => <span className="tabular-nums">{formatINR(r.total_amount)}</span>,
            },
            {
              key: 'order_status',
              header: 'Order',
              render: (r) => <Badge tone={statusTone(r.order_status)}>{r.order_status}</Badge>,
            },
            {
              key: 'payment_status',
              header: 'Payment',
              render: (r) => <Badge tone={statusTone(r.payment_status)}>{r.payment_status}</Badge>,
            },
            {
              key: 'placed_at',
              header: 'Placed',
              render: (r) => formatDateTime(r.placed_at),
            },
            {
              key: 'actions',
              header: 'Action',
              render: (r) => (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelected(r);
                    setNextStatus(r.order_status);
                    setNextFulfilment(r.fulfilment_status);
                    setCarrierName(r.carrier_name ?? '');
                    setTrackingNumber(r.tracking_number ?? '');
                    setTrackingUrl(r.tracking_url ?? '');
                    setTransitionNote('');
                  }}
                >
                  Inspect
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Order ${selected.order_number}` : ''}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded border border-champagne bg-ivory-secondary/50 p-4">
              <div>
                <p className="text-xs font-semibold uppercase text-taupe">Customer Snapshot</p>
                <p className="font-medium text-ink">{selected.customer_name_snapshot}</p>
                <p className="text-xs text-ink-muted">{selected.customer_email_snapshot}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-taupe">Financial Breakdown</p>
                <p>Method: <strong className="uppercase">{selected.payment_method || 'cod'}</strong></p>
                <p>Subtotal: {formatINR(selected.subtotal_amount)}</p>
                <p>Discount: {formatINR(selected.discount_amount)}</p>
                {Number(selected.igst_amount || 0) > 0 ? (
                  <p>IGST: {formatINR(selected.igst_amount)}</p>
                ) : Number(selected.utgst_amount || 0) > 0 ? (
                  <p>CGST / UTGST: {formatINR(selected.cgst_amount || 0)} / {formatINR(selected.utgst_amount)}</p>
                ) : Number(selected.cgst_amount || 0) > 0 || Number(selected.sgst_amount || 0) > 0 ? (
                  <p>CGST / SGST: {formatINR(selected.cgst_amount || 0)} / {formatINR(selected.sgst_amount || 0)}</p>
                ) : (
                  <p>Tax: {formatINR(selected.tax_amount)}</p>
                )}
                <p>Shipping: {formatINR(selected.shipping_amount)}</p>
                <p className="font-semibold">Total: {formatINR(selected.total_amount)}</p>
                {canViewPayments && (
                  <Link to="/admin/payments" className="inline-block mt-1.5 text-xs font-medium text-forest underline">
                    Manage Payment / Refund →
                  </Link>
                )}
              </div>
            </div>

            {(selected.cancellation_requested_at || selected.return_requested_at) && (
              <div className="rounded border border-gold bg-ivory-secondary p-3 space-y-1 text-xs">
                {selected.cancellation_requested_at && (
                  <p>
                    <strong>Customer Cancellation Request:</strong>{' '}
                    {selected.cancellation_reason || 'No reason specified'}
                  </p>
                )}
                {selected.return_requested_at && (
                  <p>
                    <strong>Customer Return Request:</strong>{' '}
                    {selected.return_reason || 'No reason specified'}
                  </p>
                )}
              </div>
            )}

            {canEdit && (
              <form
                onSubmit={handleUpdateOrder}
                className="space-y-3 rounded border border-champagne p-4"
              >
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-44">
                    <Select
                      label="Order Status"
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                    >
                      {((ALLOWED_NEXT_STATUSES[selected.order_status] || ORDER_STATUSES)).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-44">
                    <Select
                      label="Fulfilment Status"
                      value={nextFulfilment}
                      onChange={(e) => setNextFulfilment(e.target.value)}
                    >
                      <option value="unfulfilled">Unfulfilled</option>
                      <option value="packed">Packed</option>
                      <option value="dispatched">Dispatched</option>
                      <option value="in_transit">In Transit</option>
                      <option value="delivered">Delivered</option>
                      <option value="returned">Returned</option>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    label="Carrier Name"
                    placeholder="e.g. BlueDart"
                    value={carrierName}
                    onChange={(e) => setCarrierName(e.target.value)}
                  />
                  <Input
                    label="Tracking Number"
                    placeholder="AWB / Waybill"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                  />
                  <Input
                    label="Tracking URL"
                    placeholder="https://..."
                    value={trackingUrl}
                    onChange={(e) => setTrackingUrl(e.target.value)}
                  />
                </div>
                <Input
                  label="Status / Shipment Audit Note (Optional)"
                  placeholder="Reason or dispatch note logged in status history..."
                  value={transitionNote}
                  onChange={(e) => setTransitionNote(e.target.value)}
                />
                <Button type="submit" loading={saving}>
                  Update Order &amp; Tracking
                </Button>
              </form>
            )}

            <div>
              <h3 className="font-serif text-lg font-semibold mb-2">Line Item Snapshots</h3>
              {selected.items?.length ? (
                <table className="w-full text-xs border border-champagne">
                  <thead className="bg-ivory-secondary text-taupe uppercase">
                    <tr>
                      <th className="px-3 py-2 text-left">Item</th>
                      <th className="px-3 py-2 text-left">SKU / HSN</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-champagne">
                    {selected.items.map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2">
                          {it.product_name_snapshot} — {it.variant_name_snapshot}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {it.sku_snapshot}
                          {it.hsn_snapshot ? ` · HSN ${it.hsn_snapshot}` : ''}
                        </td>
                        <td className="px-3 py-2 text-right">{it.quantity}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatINR(it.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-ink-muted">No line items recorded.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
