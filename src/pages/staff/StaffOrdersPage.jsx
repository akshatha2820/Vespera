import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  assignStaffOrder,
  fetchAssignableStaffList,
  fetchStaffOrderDetail,
  fetchStaffOrdersQueue,
  markOrderCodCollected,
  reviewOrderRequest,
  updateStaffOrderStatus,
  upsertOrderShipment,
} from '@/services/staffService';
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
  Textarea,
  statusTone,
} from '@/components/ui';

const ORDER_FILTERS = [
  'all',
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
];

const SHIPMENT_STATUSES = [
  'pending',
  'ready_for_dispatch',
  'dispatched',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'failed_attempt',
  'returned',
];

export function StaffOrdersPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [orders, setOrders] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const [assigneeId, setAssigneeId] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);

  const [carrierName, setCarrierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [shipmentStatus, setShipmentStatus] = useState('pending');
  const [shipmentNote, setShipmentNote] = useState('');
  const [savingShipment, setSavingShipment] = useState(false);

  const [codAmount, setCodAmount] = useState('');
  const [codNote, setCodNote] = useState('');
  const [savingCod, setSavingCod] = useState(false);

  const [reviewStatus, setReviewStatus] = useState('approved');
  const [refundStatus, setRefundStatus] = useState('requested');
  const [reviewNote, setReviewNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const [packingSlipOpen, setPackingSlipOpen] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, team] = await Promise.all([
        fetchStaffOrdersQueue({ status: statusFilter, search, limit: 60 }),
        can('orders_assign', 'edit') ? fetchAssignableStaffList().catch(() => []) : Promise.resolve([]),
      ]);
      setOrders(rows);
      setStaffList(team);
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, can]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const loadOrderDetail = useCallback(async (orderId) => {
    if (!orderId) return;
    setDetailLoading(true);
    setDetailError(null);
    try {
      const data = await fetchStaffOrderDetail(orderId);
      setDetail(data);
      const ord = data.order;
      setNextStatus(ord.order_status);
      setStatusNote('');
      setAssigneeId(ord.assigned_to || '');
      setCarrierName(data.shipment?.carrier_name || ord.carrier_name || '');
      setTrackingNumber(data.shipment?.tracking_number || ord.tracking_number || '');
      setTrackingUrl(data.shipment?.tracking_url || ord.tracking_url || '');
      setShipmentStatus(data.shipment?.shipment_status || 'pending');
      setShipmentNote('');
      setCodAmount(ord.total_amount ? String(ord.total_amount) : '');
      setCodNote('');
      setReviewStatus(ord.return_review_status || 'approved');
      setRefundStatus(ord.refund_status || 'requested');
      setReviewNote('');
    } catch (err) {
      setDetailError(mapStaffError(err));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  function openDetail(orderId) {
    setSelectedOrderId(orderId);
    void loadOrderDetail(orderId);
  }

  const legalTransitions = useMemo(() => {
    if (!detail?.order) return [];
    return (detail.transitions ?? [])
      .filter(
        (t) =>
          t.from_status === detail.order.order_status &&
          (isMasterAdmin ||
            can(t.required_resource, t.required_action) ||
            can('orders', 'edit')),
      )
      .map((t) => t.to_status);
  }, [detail, isMasterAdmin, can]);

  async function handleStatusSubmit(e) {
    e.preventDefault();
    if (!detail?.order || !nextStatus) return;
    setSavingStatus(true);
    try {
      await updateStaffOrderStatus({
        orderId: detail.order.id,
        nextStatus,
        note: statusNote,
      });
      pushToast(`Order ${detail.order.order_number} updated to ${nextStatus}.`, 'success');
      await Promise.all([loadOrderDetail(detail.order.id), loadOrders()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleAssignSubmit(e) {
    e.preventDefault();
    if (!detail?.order) return;
    setSavingAssign(true);
    try {
      await assignStaffOrder({ orderId: detail.order.id, assigneeId: assigneeId || null });
      pushToast('Order assignment saved.', 'success');
      await Promise.all([loadOrderDetail(detail.order.id), loadOrders()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingAssign(false);
    }
  }

  async function handleShipmentSubmit(e) {
    e.preventDefault();
    if (!detail?.order) return;
    if (!carrierName.trim()) {
      pushToast('Enter a courier or delivery carrier name.', 'error');
      return;
    }
    setSavingShipment(true);
    try {
      await upsertOrderShipment({
        orderId: detail.order.id,
        carrierName,
        trackingNumber,
        trackingUrl,
        shipmentStatus,
        note: shipmentNote,
      });
      pushToast('Shipment & tracking updated.', 'success');
      await Promise.all([loadOrderDetail(detail.order.id), loadOrders()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingShipment(false);
    }
  }

  async function handleCodSubmit(e) {
    e.preventDefault();
    if (!detail?.order) return;
    setSavingCod(true);
    try {
      await markOrderCodCollected({
        orderId: detail.order.id,
        amount: codAmount || detail.order.total_amount,
        note: codNote,
      });
      pushToast('COD payment marked collected.', 'success');
      await Promise.all([loadOrderDetail(detail.order.id), loadOrders()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingCod(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!detail?.order) return;
    const actionKind = detail.order.return_requested_at ? 'return' : 'cancellation';
    setSavingReview(true);
    try {
      await reviewOrderRequest({
        orderId: detail.order.id,
        actionKind,
        reviewStatus,
        refundStatus,
        note: reviewNote,
      });
      pushToast('Customer request review saved.', 'success');
      await Promise.all([loadOrderDetail(detail.order.id), loadOrders()]);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingReview(false);
    }
  }

  const visibleOrders = useMemo(
    () => (assignedToMe ? orders.filter((o) => o.assigned_to === user?.id) : orders),
    [orders, assignedToMe, user?.id],
  );

  const canFinancial = isMasterAdmin || can('analytics_financial', 'view');
  const shippingAddr = detail?.addresses?.find((a) => a.address_type === 'shipping') ?? detail?.addresses?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Orders & Shipments' }]}
        title="Orders, Fulfilment & Shipments"
        description="Process assigned orders through legal workflow transitions, manage manual shipments, and record COD collection."
      />

      <div className="flex flex-wrap items-center gap-2">
        {ORDER_FILTERS.map((st) => (
          <Button
            key={st}
            size="sm"
            variant={statusFilter === st ? 'primary' : 'secondary'}
            onClick={() => setStatusFilter(st)}
          >
            <span className="capitalize">{st}</span>
          </Button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={assignedToMe}
            onChange={(e) => setAssignedToMe(e.target.checked)}
            className="h-4 w-4 rounded-xs border-sand accent-espresso"
          />
          <span>Assigned to me only</span>
        </label>
      </div>

      <div className="max-w-sm">
        <Input
          label="Search Queue"
          placeholder="Order number or customer name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <SectionCard title="Fulfilment Queue">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void loadOrders()}
          rows={visibleOrders}
          rowKey={(r) => r.id}
          emptyTitle="No matching orders"
          emptyDescription="Adjust your filter or search query."
          columns={[
            {
              key: 'order_number',
              header: 'Order',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.order_number}</p>
                  <p className="text-xs text-ink-muted">{formatDateTime(r.placed_at)}</p>
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer',
              render: (r) => (
                <div>
                  <p className="text-sm text-ink">{r.customer_name_snapshot}</p>
                  {r.customer_email_snapshot && (
                    <p className="text-xs text-ink-muted">{r.customer_email_snapshot}</p>
                  )}
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={statusTone(r.order_status)}>{r.order_status}</Badge>
                  {(r.cancellation_requested_at || r.return_requested_at) && !r.return_review_status && (
                    <Badge tone="warning">Request Pending</Badge>
                  )}
                </div>
              ),
            },
            {
              key: 'payment',
              header: 'Payment / COD',
              render: (r) => (
                <div className="text-xs">
                  <p className="uppercase font-medium text-ink">{r.payment_method}</p>
                  <p className="text-ink-muted">
                    {r.total_amount !== null ? formatINR(r.total_amount) : 'Protected'}
                  </p>
                </div>
              ),
            },
            {
              key: 'tracking',
              header: 'Shipment',
              render: (r) =>
                r.carrier_name ? (
                  <div className="text-xs">
                    <p className="font-medium text-ink">{r.carrier_name}</p>
                    <p className="text-ink-muted">{r.tracking_number || 'Pending AWB'}</p>
                  </div>
                ) : (
                  <span className="text-xs text-ink-muted">Unshipped</span>
                ),
            },
            {
              key: 'manage',
              header: 'Manage',
              render: (r) => (
                <Button size="sm" variant="secondary" onClick={() => openDetail(r.id)}>
                  Process
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId(null)}
        title={detail?.order ? `Order ${detail.order.order_number}` : 'Order Processing'}
        subtitle={detail?.order ? `Placed ${formatDateTime(detail.order.placed_at)}` : ''}
        maxWidth="max-w-4xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <div>
              {detail?.order && (isMasterAdmin || can('orders_packing_slip', 'view')) && (
                <Button variant="secondary" onClick={() => setPackingSlipOpen(true)}>
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Packing Slip
                </Button>
              )}
            </div>
            <Button variant="ghost" onClick={() => setSelectedOrderId(null)}>
              Close
            </Button>
          </div>
        }
      >
        {detailLoading ? (
          <div className="py-10 text-center text-sm text-ink-muted" aria-busy="true">
            Loading order details…
          </div>
        ) : detailError ? (
          <div className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-4 text-xs text-semantic-error">
            {detailError}
          </div>
        ) : detail?.order ? (
          <div className="space-y-6">
            {/* Items & Shipping Address */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-sm border border-champagne bg-white p-4 space-y-2 text-xs">
                <p className="font-semibold text-taupe uppercase">Line Items ({detail.items.length})</p>
                <div className="divide-y divide-champagne">
                  {detail.items.map((it) => (
                    <div key={it.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-ink">{it.product_name_snapshot}</p>
                        <p className="text-ink-muted">
                          {it.variant_name_snapshot} · SKU {it.sku_snapshot} · Qty {it.quantity}
                        </p>
                      </div>
                      {(canFinancial || detail.order.payment_method === 'cod') && (
                        <span className="font-medium text-ink">{formatINR(it.line_total)}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-sm border border-champagne bg-white p-4 space-y-2 text-xs">
                <p className="font-semibold text-taupe uppercase">Delivery Address</p>
                {shippingAddr ? (
                  <div className="space-y-1 text-ink">
                    <p className="font-medium">{shippingAddr.recipient_name}</p>
                    <p>{shippingAddr.address_line1}</p>
                    {shippingAddr.address_line2 && <p>{shippingAddr.address_line2}</p>}
                    <p>
                      {shippingAddr.city}, {shippingAddr.state} — {shippingAddr.pincode}
                    </p>
                  </div>
                ) : (
                  <p className="text-ink-muted">No shipping address recorded.</p>
                )}
              </div>
            </div>

            {/* Workflow Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(legalTransitions.length > 0 || can('orders', 'edit')) && (
                <form
                  onSubmit={handleStatusSubmit}
                  className="rounded-sm border border-champagne bg-ivory-secondary p-4 space-y-3"
                >
                  <p className="font-serif text-lg font-semibold text-ink">Update Order Status</p>
                  <Select
                    label="Legal Next Status"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                  >
                    <option value={detail.order.order_status}>
                      Keep current ({detail.order.order_status})
                    </option>
                    {legalTransitions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Status Note (Optional)"
                    placeholder="e.g., Packed with tamper seal"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={savingStatus}>
                    Save Order Status
                  </Button>
                </form>
              )}

              {(isMasterAdmin || can('orders_assign', 'edit')) && (
                <form
                  onSubmit={handleAssignSubmit}
                  className="rounded-sm border border-champagne bg-white p-4 space-y-3"
                >
                  <p className="font-serif text-lg font-semibold text-ink">Assign Staff Owner</p>
                  <Select
                    label="Assigned Staff Member"
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {staffList.map((s) => (
                      <option key={s.user_id} value={s.user_id}>
                        {s.profile?.full_name || s.profile?.email} ({s.role?.name})
                      </option>
                    ))}
                  </Select>
                  <Button type="submit" size="sm" variant="secondary" loading={savingAssign}>
                    Update Assignment
                  </Button>
                </form>
              )}
            </div>

            {/* Shipments & COD */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(isMasterAdmin || can('shipments', 'edit') || can('shipments', 'create')) && (
                <form
                  onSubmit={handleShipmentSubmit}
                  className="rounded-sm border border-champagne bg-white p-4 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-espresso" aria-hidden="true" />
                    <p className="font-serif text-lg font-semibold text-ink">Manual Shipment &amp; Tracking</p>
                  </div>
                  <Input
                    label="Carrier / Courier"
                    required
                    placeholder="e.g., BlueDart Express or In-House"
                    value={carrierName}
                    onChange={(e) => setCarrierName(e.target.value)}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      label="Tracking Number"
                      placeholder="AWB / Docket #"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                    />
                    <Select
                      label="Shipment Status"
                      value={shipmentStatus}
                      onChange={(e) => setShipmentStatus(e.target.value)}
                    >
                      {SHIPMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Input
                    label="Tracking URL (Optional)"
                    type="url"
                    placeholder="https://..."
                    value={trackingUrl}
                    onChange={(e) => setTrackingUrl(e.target.value)}
                  />
                  <Input
                    label="Dispatch / Delivery Note"
                    value={shipmentNote}
                    onChange={(e) => setShipmentNote(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={savingShipment}>
                    Save Shipment
                  </Button>
                </form>
              )}

              {detail.order.payment_method === 'cod' &&
                !detail.order.cod_collected_at &&
                (isMasterAdmin || can('orders_cod_collect', 'approve')) && (
                  <form
                    onSubmit={handleCodSubmit}
                    className="rounded-sm border border-champagne bg-white p-4 space-y-3"
                  >
                    <p className="font-serif text-lg font-semibold text-ink">Record COD Collection</p>
                    <Input
                      label="Collected Amount (INR)"
                      type="number"
                      step="0.01"
                      value={codAmount}
                      onChange={(e) => setCodAmount(e.target.value)}
                    />
                    <Input
                      label="Collection Note / Receipt Ref"
                      value={codNote}
                      onChange={(e) => setCodNote(e.target.value)}
                    />
                    <Button type="submit" size="sm" variant="gold" loading={savingCod}>
                      Mark COD Collected
                    </Button>
                  </form>
                )}
            </div>

            {/* Customer Request Triage */}
            {(detail.order.cancellation_requested_at || detail.order.return_requested_at) &&
              (isMasterAdmin || can('returns', 'approve') || can('orders_cancel', 'approve')) && (
                <form
                  onSubmit={handleReviewSubmit}
                  className="rounded-sm border border-semantic-warning/50 bg-semantic-warning/10 p-4 space-y-3 text-xs"
                >
                  <p className="font-serif text-lg font-semibold text-ink">
                    Customer Request Review ({detail.order.return_requested_at ? 'Return' : 'Cancellation'})
                  </p>
                  <p className="text-ink-muted">
                    Reason submitted: {detail.order.return_reason || detail.order.cancellation_reason || 'None'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select
                      label="Review Decision"
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value)}
                    >
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="pickup_arranged">Pickup Arranged</option>
                      <option value="received">Returned Item Received</option>
                      <option value="closed">Closed</option>
                    </Select>
                    <Select
                      label="Refund Status (Manual Tracking — Phase 5 Gateway)"
                      value={refundStatus}
                      onChange={(e) => setRefundStatus(e.target.value)}
                    >
                      <option value="not_applicable">Not Applicable</option>
                      <option value="requested">Refund Requested</option>
                      <option value="pending">Refund Pending</option>
                    </Select>
                  </div>
                  <Textarea
                    label="Review Note"
                    rows={2}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={savingReview}>
                    Save Request Decision
                  </Button>
                </form>
              )}

            {/* Status History */}
            <div className="rounded-sm border border-champagne bg-white p-4 space-y-2 text-xs">
              <p className="font-semibold text-taupe uppercase">Order Status History</p>
              <div className="divide-y divide-champagne max-h-40 overflow-y-auto">
                {detail.history.map((h) => (
                  <div key={h.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-ink">{h.new_status}</span>
                      {h.note && <span className="text-ink-muted"> — {h.note}</span>}
                    </div>
                    <span className="text-ink-muted">{formatDateTime(h.changed_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Printable Packing Slip */}
      <Modal
        open={packingSlipOpen && Boolean(detail?.order)}
        onClose={() => setPackingSlipOpen(false)}
        title={`Packing Slip — ${detail?.order?.order_number || ''}`}
        maxWidth="max-w-xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPackingSlipOpen(false)}>
              Close
            </Button>
            <Button variant="primary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print Packing Slip
            </Button>
          </>
        }
      >
        {detail?.order && (
          <div className="space-y-4 text-xs text-ink">
            <div className="flex items-start justify-between border-b border-champagne pb-3">
              <div>
                <p className="font-serif text-xl font-semibold">Vespera Atelier</p>
                <p className="text-ink-muted">Dispatch Packing Checklist</p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{detail.order.order_number}</p>
                <p className="text-ink-muted">{formatDateTime(detail.order.placed_at)}</p>
              </div>
            </div>
            {shippingAddr && (
              <div>
                <p className="font-semibold uppercase text-taupe">Deliver To</p>
                <p className="font-medium">{shippingAddr.recipient_name}</p>
                <p>{shippingAddr.address_line1}</p>
                {shippingAddr.address_line2 && <p>{shippingAddr.address_line2}</p>}
                <p>
                  {shippingAddr.city}, {shippingAddr.state} — {shippingAddr.pincode}
                </p>
              </div>
            )}
            <table className="w-full border-collapse border border-champagne">
              <thead className="bg-ivory-secondary">
                <tr>
                  <th className="border border-champagne px-2.5 py-1.5 text-left">SKU</th>
                  <th className="border border-champagne px-2.5 py-1.5 text-left">Fragrance / Variant</th>
                  <th className="border border-champagne px-2.5 py-1.5 text-right">Qty</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id}>
                    <td className="border border-champagne px-2.5 py-1.5 font-mono">{it.sku_snapshot}</td>
                    <td className="border border-champagne px-2.5 py-1.5">
                      {it.product_name_snapshot} ({it.variant_name_snapshot})
                    </td>
                    <td className="border border-champagne px-2.5 py-1.5 text-right font-semibold">
                      {it.quantity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-ink-muted">
              Payment Method: <span className="uppercase font-medium">{detail.order.payment_method}</span>
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
