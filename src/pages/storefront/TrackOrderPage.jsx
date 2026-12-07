import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ExternalLink, PackageSearch, Truck } from 'lucide-react';
import { useOnlinePaymentFlow } from '@/hooks/useOnlinePaymentFlow';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { deriveOnlinePaymentUiState } from '@/lib/paymentAdapter';
import { TrackOrderSchema } from '@/lib/schemas';
import {
  cancelPendingOnlineOrder,
  requestOrderCancellation,
  requestOrderReturn,
  trackOrderPublic,
} from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { OnlinePaymentStatusPanel } from '@/components/storefront/OnlinePaymentStatusPanel';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Token-verified Public Order Tracking + Cancel/Return Request + Online Payment Resume Page (/track-order).
 */
export function TrackOrderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { paymentOptions, brand } = useStoreConfig();
  const { pushToast } = useToast();

  const [orderNumber, setOrderNumber] = useState(searchParams.get('order') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const [reasonInput, setReasonInput] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const runLookup = useCallback(async (num, tok) => {
    const parsed = TrackOrderSchema.safeParse({ order_number: num, token: tok });
    if (!parsed.success) return null;
    setLoading(true);
    setNotFound(false);
    try {
      const data = await trackOrderPublic({
        orderNumber: parsed.data.order_number,
        token: parsed.data.token,
      });
      setOrder(data);
      setNotFound(!data);
      return data;
    } catch (err) {
      setOrder(null);
      pushToast(err.message || 'Unable to look up order.', 'error');
      return null;
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const paymentFlow = useOnlinePaymentFlow({
    reservationExpiresAt: order?.reservation_expires_at || null,
    onFetchOrderStatus: () => runLookup(order?.order_number || orderNumber, token),
    onConfirmed: () => {
      pushToast('Payment confirmed!', 'success');
      void runLookup(order?.order_number || orderNumber, token);
    },
    enabledMethods: paymentOptions?.enabled_methods || null,
    brandName: brand?.brand_name || 'Vespera',
  });

  useEffect(() => {
    const qOrder = searchParams.get('order');
    const qToken = searchParams.get('token');
    if (qOrder && qToken) {
      void runLookup(qOrder, qToken);
    }
  }, [searchParams, runLookup]);

  async function handleSubmit(e) {
    e.preventDefault();
    const parsed = TrackOrderSchema.safeParse({ order_number: orderNumber, token });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Enter order number and token.', 'error');
      return;
    }
    await runLookup(parsed.data.order_number, parsed.data.token);
  }

  async function handleCancelOrReturn(type) {
    if (!order) return;
    const reason = reasonInput.trim();
    if (reason.length < 5) {
      pushToast('Please share a brief reason (at least 5 characters).', 'error');
      return;
    }
    setSubmittingAction(true);
    try {
      if (type === 'cancel') {
        await requestOrderCancellation({
          orderNumber: order.order_number,
          reason,
          token: token.trim(),
        });
        pushToast('Cancellation request recorded for staff review.', 'success');
      } else {
        await requestOrderReturn({
          orderNumber: order.order_number,
          reason,
          token: token.trim(),
        });
        pushToast('Return request recorded for staff review.', 'success');
      }
      setReasonInput('');
      await runLookup(order.order_number, token.trim());
    } catch (err) {
      pushToast(err.message || 'Unable to submit request.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  const canCancel =
    order &&
    ['pending', 'confirmed'].includes(order.order_status) &&
    !order.cancellation_requested_at;
  const canReturn =
    order && order.order_status === 'delivered' && !order.return_requested_at;
  const derivedPay = deriveOnlinePaymentUiState(order);
  const activePayState =
    order?.payment_method === 'razorpay'
      ? paymentFlow.phase !== 'idle' &&
        (derivedPay.state === 'pending' ||
          derivedPay.state === 'failed' ||
          derivedPay.state === 'cancelled' ||
          paymentFlow.phase === 'confirmed')
        ? paymentFlow.phase
        : derivedPay.state
      : derivedPay.state;

  async function handleGuestResumePayment() {
    const ordId = order?.order_id || order?.id;
    if (!ordId) return;
    setSubmittingAction(true);
    try {
      await paymentFlow.launchCheckout({
        orderId: ordId,
        orderNumber: order.order_number,
        guestToken: token.trim(),
        reservationExpiresAt: order.reservation_expires_at || null,
      });
    } catch (err) {
      pushToast(err.message || 'Unable to launch payment checkout.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleGuestCancelUnpaid() {
    if (!order) return;
    setSubmittingAction(true);
    try {
      await cancelPendingOnlineOrder({
        orderNumber: order.order_number,
        token: token.trim(),
      });
      pushToast('Unpaid order cancelled and stock reservation released.', 'info');
      await runLookup(order.order_number, token.trim());
    } catch (err) {
      pushToast(err.message || 'Unable to cancel pending order.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 md:px-8 py-12 space-y-8">
      <RouteMeta
        title="Track Your Order"
        description="Track your Vespera fragrance shipment status with your order number and token."
        noindex
      />

      <div className="space-y-2 border-b border-cream-300 pb-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
          Shipment &amp; Order Status
        </p>
        <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
          Track Your Order
        </h1>
        <p className="text-sm text-sf-ink-600 max-w-lg mx-auto">
          Enter your Vespera Order Number and secure Guest Tracking Token from your order confirmation.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-md border border-cream-300 bg-cream-50 p-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end shadow-sf-card"
        noValidate
      >
        <div className="sm:col-span-5 space-y-1">
          <label htmlFor="track-order-num" className="text-xs font-medium text-sf-ink-900">
            Order Number
          </label>
          <input
            id="track-order-num"
            type="text"
            placeholder="VSP-2026-0001"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
            className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm font-mono text-sf-ink-900"
          />
        </div>
        <div className="sm:col-span-5 space-y-1">
          <label htmlFor="track-token" className="text-xs font-medium text-sf-ink-900">
            Tracking Token
          </label>
          <input
            id="track-token"
            type="text"
            placeholder="Paste token from confirmation"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm font-mono text-sf-ink-900"
          />
        </div>
        <div className="sm:col-span-2">
          <StoreButton type="submit" fullWidth loading={loading}>
            <PackageSearch className="h-4 w-4" aria-hidden="true" />
            <span>Track</span>
          </StoreButton>
        </div>
      </form>

      {notFound && (
        <div className="rounded-sm border border-semantic-error/40 bg-cream-50 p-6 text-center text-sm text-semantic-error space-y-1">
          <AlertCircle className="h-5 w-5 mx-auto" />
          <p className="font-medium">No matching order was found for that number and token.</p>
        </div>
      )}

      {order && (
        <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-300 pb-4">
            <div>
              <p className="font-mono text-lg font-semibold text-sf-ink-900">
                {order.order_number}
              </p>
              <p className="text-xs text-sf-ink-600">
                Placed on {new Date(order.placed_at).toLocaleString('en-IN')} · Destination:{' '}
                {order.shipping_summary?.city}, {order.shipping_summary?.state} —{' '}
                {order.shipping_summary?.pincode}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-pill bg-forest-800 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-cream-50">
                {String(order.order_status || '').replace(/_/g, ' ')}
              </span>
              <p className="mt-1 text-sm font-semibold tabular-nums text-sf-ink-900">
                {formatPrice(order.total_amount)} ({String(order.payment_method || 'cod').toUpperCase()})
              </p>
            </div>
          </div>

          {order.payment_method === 'razorpay' && activePayState !== 'confirmed' && (
            <OnlinePaymentStatusPanel
              state={activePayState}
              orderNumber={order.order_number}
              failureReason={paymentFlow.failureReason || derivedPay.failureReason}
              statusMessage={paymentFlow.statusMessage}
              hold={paymentFlow.hold}
              busy={submittingAction}
              onRetry={() => void handleGuestResumePayment()}
              onRefreshStatus={() => void runLookup(order.order_number, token)}
              onCancelOrder={() => void handleGuestCancelUnpaid()}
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

          {(order.carrier_name || order.tracking_number) && (
            <div className="rounded-sm border border-cream-300 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-forest-800" />
                <span>
                  Carrier: <strong>{order.carrier_name || 'Assigned'}</strong>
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
                  Open Carrier Tracking <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {order.cancellation_requested_at && (
            <p className="flex items-center gap-2 rounded-sm bg-white p-3 text-xs text-semantic-warning border border-cream-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Cancellation request logged on{' '}
                {new Date(order.cancellation_requested_at).toLocaleString('en-IN')}.
              </span>
            </p>
          )}

          {order.return_requested_at && (
            <p className="flex items-center gap-2 rounded-sm bg-white p-3 text-xs text-semantic-warning border border-cream-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Return request logged on {new Date(order.return_requested_at).toLocaleString('en-IN')}.
              </span>
            </p>
          )}

          <div className="space-y-2">
            <h2 className="font-serif text-xl font-medium text-sf-ink-900">Items</h2>
            <div className="divide-y divide-cream-200 rounded-sm border border-cream-300 bg-white">
              {(order.items ?? []).map((item, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 text-sm">
                  <span>
                    {item.product_name} ({item.variant_name}) × {item.quantity}
                  </span>
                  <span className="font-semibold tabular-nums">{formatPrice(item.line_total)}</span>
                </div>
              ))}
            </div>
          </div>

          {Array.isArray(order.history) && order.history.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-serif text-xl font-medium text-sf-ink-900">Timeline</h2>
              <ol className="space-y-2 rounded-sm border border-cream-300 bg-white p-4 text-xs">
                {order.history.map((h, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <div>
                      <strong className="capitalize text-sf-ink-900">{h.new_status}</strong>
                      {h.note ? ` — ${h.note}` : ''}
                    </div>
                    <span className="text-sf-ink-400">
                      {new Date(h.changed_at).toLocaleString('en-IN')}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {(canCancel || canReturn) && (
            <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
                {canCancel ? 'Request Order Cancellation' : 'Request Return'}
              </h3>
              <textarea
                rows={2}
                placeholder={
                  canCancel
                    ? 'Reason for requesting cancellation...'
                    : 'Reason for requesting return...'
                }
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                className="w-full rounded-sm border border-cream-300 p-2.5 text-sm"
              />
              <StoreButton
                variant="outline"
                size="sm"
                loading={submittingAction}
                onClick={() => void handleCancelOrReturn(canCancel ? 'cancel' : 'return')}
              >
                {canCancel ? 'Submit Cancellation Request' : 'Submit Return Request'}
              </StoreButton>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
