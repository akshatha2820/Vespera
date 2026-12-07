import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Package, Truck } from 'lucide-react';
import { useOnlinePaymentFlow } from '@/hooks/useOnlinePaymentFlow';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { deriveOnlinePaymentUiState } from '@/lib/paymentAdapter';
import {
  cancelPendingOnlineOrder,
  fetchCustomerOrderDetail,
  requestOrderCancellation,
  requestOrderReturn,
} from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { OnlinePaymentStatusPanel } from '@/components/storefront/OnlinePaymentStatusPanel';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Signed-in Customer Order Detail view (/account/orders/:orderNumber).
 */
export function AccountOrderDetailPage() {
  const { orderNumber } = useParams();
  const navigate = useNavigate();
  const { paymentOptions, brand } = useStoreConfig();
  const { pushToast } = useToast();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reasonInput, setReasonInput] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCustomerOrderDetail(orderNumber);
      setOrder(data);
    } catch (err) {
      pushToast(err.message || 'Unable to load order details.', 'error');
    } finally {
      setLoading(false);
    }
  }, [orderNumber, pushToast]);

  const fetchOrderSilent = useCallback(async () => {
    try {
      const data = await fetchCustomerOrderDetail(orderNumber);
      if (data) setOrder(data);
      return data;
    } catch {
      return null;
    }
  }, [orderNumber]);

  const paymentFlow = useOnlinePaymentFlow({
    reservationExpiresAt: order?.reservation_expires_at || null,
    onFetchOrderStatus: fetchOrderSilent,
    onConfirmed: () => {
      pushToast('Payment confirmed!', 'success');
      void fetchOrderSilent();
    },
    enabledMethods: paymentOptions?.enabled_methods || null,
    brandName: brand?.brand_name || 'Vespera',
  });

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  async function handleCancelOrReturn(type) {
    const reason = reasonInput.trim();
    if (reason.length < 5) {
      pushToast('Please share a brief reason (at least 5 characters).', 'error');
      return;
    }
    setSubmittingAction(true);
    try {
      if (type === 'cancel') {
        await requestOrderCancellation({ orderNumber: order.order_number, reason });
        pushToast('Cancellation request submitted for review.', 'success');
      } else {
        await requestOrderReturn({ orderNumber: order.order_number, reason });
        pushToast('Return request submitted for review.', 'success');
      }
      setReasonInput('');
      await loadOrder();
    } catch (err) {
      pushToast(err.message || 'Unable to submit request.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  if (loading) {
    return <div className="h-64 rounded-md bg-cream-200 animate-pulse" />;
  }

  if (!order) {
    return (
      <div className="rounded-md border border-cream-300 bg-cream-50 p-8 text-center space-y-4">
        <RouteMeta title="Order Not Found" noindex />
        <p className="font-serif text-2xl text-sf-ink-900">Order not found</p>
        <StoreButton to="/account/orders" variant="outline" size="sm">
          Back to Orders
        </StoreButton>
      </div>
    );
  }

  const shippingAddr = order.order_addresses?.find((a) => a.address_type === 'shipping');
  const history = (order.order_status_history ?? [])
    .slice()
    .sort((a, b) => new Date(a.changed_at) - new Date(b.changed_at));
  const derivedPay = deriveOnlinePaymentUiState(order);
  const activePayState =
    order.payment_method === 'razorpay'
      ? paymentFlow.phase !== 'idle' &&
        (derivedPay.state === 'pending' ||
          derivedPay.state === 'failed' ||
          derivedPay.state === 'cancelled' ||
          paymentFlow.phase === 'confirmed')
        ? paymentFlow.phase
        : derivedPay.state
      : derivedPay.state;

  async function handleResumeOnlinePayment() {
    setSubmittingAction(true);
    try {
      await paymentFlow.launchCheckout({
        orderId: order.id,
        orderNumber: order.order_number,
        guestToken: null,
        reservationExpiresAt: order.reservation_expires_at || null,
      });
    } catch (err) {
      pushToast(err.message || 'Unable to launch payment checkout.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleCancelUnpaidOnline() {
    setSubmittingAction(true);
    try {
      await cancelPendingOnlineOrder({ orderNumber: order.order_number });
      pushToast('Pending order cancelled and stock reservation released.', 'info');
      await loadOrder();
    } catch (err) {
      pushToast(err.message || 'Unable to cancel pending order.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
      <RouteMeta title={`Order ${order.order_number}`} noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-300 pb-4">
        <div>
          <Link to="/account/orders" className="text-xs font-medium text-forest-800 hover:underline">
            ← Back to Orders
          </Link>
          <h1 className="mt-1 font-serif text-3xl font-medium text-sf-ink-900">
            Order {order.order_number}
          </h1>
          <p className="text-xs text-sf-ink-600">
            Placed on {new Date(order.placed_at).toLocaleString('en-IN')} · Status:{' '}
            <strong className="capitalize">{String(order.order_status || '').replace(/_/g, ' ')}</strong>
            {order.payment_status ? ` · Payment: ${order.payment_status}` : ''}
          </p>
        </div>

        <StoreButton
          to={`/track-order?order=${encodeURIComponent(order.order_number)}`}
          variant="outline"
          size="sm"
        >
          Public Tracker
        </StoreButton>
      </div>

      {(order.payment_method === 'razorpay' || (order.refunds && order.refunds.length > 0)) &&
        activePayState !== 'confirmed' && (
          <OnlinePaymentStatusPanel
            state={activePayState}
            orderNumber={order.order_number}
            failureReason={paymentFlow.failureReason || derivedPay.failureReason}
            statusMessage={paymentFlow.statusMessage}
            hold={paymentFlow.hold}
            busy={submittingAction}
            onRetry={() => void handleResumeOnlinePayment()}
            onRefreshStatus={() => void fetchOrderSilent()}
            onCancelOrder={() => void handleCancelUnpaidOnline()}
            onReplaceOrder={() => navigate('/shop')}
            refunds={order.refunds || []}
          />
        )}

      {order.payment_method === 'razorpay' &&
        activePayState === 'confirmed' &&
        (order.refunds?.length > 0 || paymentFlow.statusMessage) && (
          <OnlinePaymentStatusPanel
            state="confirmed"
            orderNumber={order.order_number}
            statusMessage={paymentFlow.statusMessage}
            refunds={order.refunds || []}
          />
        )}

      {/* Carrier Tracking Info */}
      {(order.carrier_name || order.tracking_number) && (
        <div className="rounded-sm border border-cream-300 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <Truck className="h-4 w-4 text-forest-800" aria-hidden="true" />
            <span>
              Shipped via <strong>{order.carrier_name || 'Courier'}</strong>
              {order.tracking_number ? ` · Waybill: ${order.tracking_number}` : ''}
            </span>
          </div>
          {order.tracking_url && (
            <a
              href={order.tracking_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-forest-800 hover:underline"
            >
              <span>Track Shipment</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Items */}
      <div className="space-y-3">
        <h2 className="font-serif text-xl font-medium text-sf-ink-900 flex items-center gap-2">
          <Package className="h-4 w-4 text-sf-gold-700" aria-hidden="true" />
          <span>Items Ordered</span>
        </h2>
        <div className="divide-y divide-cream-200 rounded-sm border border-cream-300 bg-white">
          {(order.order_items ?? []).map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-4 p-4 text-sm">
              <div>
                <p className="font-medium text-sf-ink-900">{item.product_name_snapshot}</p>
                <p className="text-xs text-sf-ink-600">
                  {item.variant_name_snapshot} · Qty {item.quantity} ×{' '}
                  {formatPrice(item.unit_price_snapshot)}
                </p>
              </div>
              <p className="font-semibold text-sf-ink-900 tabular-nums">
                {formatPrice(item.line_total)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Address & Totals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {shippingAddr && (
          <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-1.5 text-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
              Delivery Address
            </h3>
            <p className="font-medium text-sf-ink-900">{shippingAddr.recipient_name}</p>
            <p className="text-xs text-sf-ink-600 leading-relaxed">
              {shippingAddr.address_line1}
              {shippingAddr.address_line2 ? `, ${shippingAddr.address_line2}` : ''}
              <br />
              {shippingAddr.city}, {shippingAddr.state} — {shippingAddr.pincode}
            </p>
            {shippingAddr.phone && <p className="text-xs text-sf-ink-600">Mobile: {shippingAddr.phone}</p>}
          </div>
        )}

        <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
            Payment &amp; Summary
          </h3>
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-sf-ink-600">Subtotal</dt>
              <dd className="tabular-nums">{formatPrice(order.subtotal_amount)}</dd>
            </div>
            {Number(order.discount_amount) > 0 && (
              <div className="flex justify-between text-semantic-success">
                <dt>Discount</dt>
                <dd className="tabular-nums">−{formatPrice(order.discount_amount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-sf-ink-600">Shipping</dt>
              <dd className="tabular-nums">
                {Number(order.shipping_amount) === 0
                  ? 'Complimentary'
                  : formatPrice(order.shipping_amount)}
              </dd>
            </div>
            {Number(order.igst_amount || 0) > 0 ? (
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">IGST</dt>
                <dd className="tabular-nums">{formatPrice(order.igst_amount)}</dd>
              </div>
            ) : Number(order.utgst_amount || 0) > 0 ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-sf-ink-600">CGST</dt>
                  <dd className="tabular-nums">{formatPrice(order.cgst_amount || 0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-sf-ink-600">UTGST</dt>
                  <dd className="tabular-nums">{formatPrice(order.utgst_amount)}</dd>
                </div>
              </>
            ) : Number(order.cgst_amount || 0) > 0 || Number(order.sgst_amount || 0) > 0 ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-sf-ink-600">CGST</dt>
                  <dd className="tabular-nums">{formatPrice(order.cgst_amount || 0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-sf-ink-600">SGST</dt>
                  <dd className="tabular-nums">{formatPrice(order.sgst_amount || 0)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">GST</dt>
                <dd className="tabular-nums">{formatPrice(order.tax_amount)}</dd>
              </div>
            )}
            {Number(order.round_off_amount || 0) !== 0 && (
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">Round-off</dt>
                <dd className="tabular-nums">{formatPrice(order.round_off_amount)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-cream-200 pt-2 text-sm font-semibold text-sf-ink-900">
              <dt>Grand Total ({String(order.payment_method || 'cod').toUpperCase()})</dt>
              <dd className="tabular-nums">{formatPrice(order.total_amount)}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Status Timeline */}
      {history.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-serif text-xl font-medium text-sf-ink-900">Status Timeline</h2>
          <ol className="space-y-2 rounded-sm border border-cream-300 bg-white p-4 text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-4">
                <div>
                  <span className="font-semibold capitalize text-sf-ink-900">{h.new_status}</span>
                  {h.note && <span className="text-sf-ink-600"> — {h.note}</span>}
                </div>
                <span className="shrink-0 text-sf-ink-400">
                  {new Date(h.changed_at).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {order.cancellation_requested_at && (
        <p className="flex items-center gap-2 rounded-sm border border-cream-300 bg-white p-3 text-xs text-semantic-warning">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Cancellation requested on{' '}
            {new Date(order.cancellation_requested_at).toLocaleString('en-IN')}
            {order.cancel_reason || order.cancellation_reason
              ? ` — "${order.cancel_reason || order.cancellation_reason}"`
              : ''}
          </span>
        </p>
      )}

      {order.return_requested_at && (
        <p className="flex items-center gap-2 rounded-sm border border-cream-300 bg-white p-3 text-xs text-semantic-warning">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Return requested on {new Date(order.return_requested_at).toLocaleString('en-IN')}
            {order.return_reason ? ` — "${order.return_reason}"` : ''}
          </span>
        </p>
      )}

      {(['pending', 'confirmed'].includes(order.order_status) && !order.cancellation_requested_at) ||
      (order.order_status === 'delivered' && !order.return_requested_at) ? (
        <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
            {order.order_status === 'delivered' ? 'Request Return' : 'Request Cancellation'}
          </h3>
          <textarea
            rows={2}
            placeholder="Share a brief reason..."
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            className="w-full rounded-sm border border-cream-300 p-2.5 text-sm"
          />
          <StoreButton
            variant="outline"
            size="sm"
            loading={submittingAction}
            onClick={() =>
              void handleCancelOrReturn(order.order_status === 'delivered' ? 'return' : 'cancel')
            }
          >
            {order.order_status === 'delivered'
              ? 'Submit Return Request'
              : 'Submit Cancellation Request'}
          </StoreButton>
        </div>
      ) : null}
    </div>
  );
}
