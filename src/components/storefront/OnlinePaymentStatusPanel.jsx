import { AlertCircle, CheckCircle2, Clock, CreditCard, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Shared accessible payment status & recovery panel rendered across Checkout,
 * OrderConfirmation, AccountOrderDetail, and TrackOrder pages.
 */
export function OnlinePaymentStatusPanel({
  state,
  orderNumber,
  failureReason = null,
  statusMessage = null,
  hold = null,
  busy = false,
  canSwitchToCod = false,
  onRetry = null,
  onRefreshStatus = null,
  onSwitchToCod = null,
  onCancelOrder = null,
  onReplaceOrder = null,
  refunds = [],
}) {
  const showRefunds = Array.isArray(refunds) && refunds.length > 0;

  if (!state || state === 'idle' || state === 'cod') {
    return showRefunds ? <RefundsList refunds={refunds} /> : null;
  }

  return (
    <div className="space-y-4">
      {(state === 'creating' || state === 'modal_open' || state === 'verifying' || state === 'pending') && (
        <div
          role="status"
          className="rounded-md border border-sf-gold-400 bg-white p-5 space-y-3 text-left"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-sf-gold-700 shrink-0 mt-0.5 animate-pulse" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-serif text-xl font-medium text-sf-ink-900">
                  {state === 'verifying'
                    ? 'Verifying Payment with Razorpay'
                    : "We're Confirming Your Payment"}
                </p>
                <p className="text-xs text-sf-ink-600 leading-relaxed">
                  {statusMessage ||
                    "We're confirming your payment with your bank or UPI app — please do not pay again."}
                </p>
              </div>
            </div>
            {hold?.hasWindow && !hold.expired && (
              <span className="shrink-0 rounded-pill border border-cream-300 bg-cream-100 px-3 py-1 text-xs font-mono font-semibold text-forest-900 tabular-nums">
                Hold: {hold.formatted}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            {onRefreshStatus && (
              <StoreButton variant="outline" size="sm" loading={busy} onClick={onRefreshStatus}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh Status</span>
              </StoreButton>
            )}
            {state === 'pending' && onRetry && (!hold?.hasWindow || !hold.expired) && (
              <StoreButton size="sm" loading={busy} onClick={onRetry}>
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume Checkout</span>
              </StoreButton>
            )}
          </div>
        </div>
      )}

      {state === 'cancelled' && (
        <div
          role="status"
          className="rounded-md border border-semantic-warning/50 bg-white p-5 space-y-3 text-left"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-semantic-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-serif text-xl font-medium text-sf-ink-900">
                  Payment Window Closed
                </p>
                <p className="text-xs text-sf-ink-600 leading-relaxed">
                  {statusMessage ||
                    `Your order ${orderNumber || ''} is saved and inventory is temporarily held. Resume payment before the reservation expires, or cancel to release your items.`}
                </p>
              </div>
            </div>
            {hold?.hasWindow && !hold.expired && (
              <span className="shrink-0 rounded-pill border border-cream-300 bg-cream-100 px-3 py-1 text-xs font-mono font-semibold text-forest-900 tabular-nums">
                Hold: {hold.formatted}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            {onRetry && (
              <StoreButton size="sm" loading={busy} onClick={onRetry}>
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume Payment</span>
              </StoreButton>
            )}
            {canSwitchToCod && onSwitchToCod && (
              <StoreButton variant="outline" size="sm" loading={busy} onClick={onSwitchToCod}>
                Switch to Cash on Delivery
              </StoreButton>
            )}
            {onCancelOrder && (
              <StoreButton variant="outline" size="sm" loading={busy} onClick={onCancelOrder}>
                Cancel Order
              </StoreButton>
            )}
          </div>
        </div>
      )}

      {state === 'failed' && (
        <div
          role="alert"
          className="rounded-md border border-semantic-error/40 bg-white p-5 space-y-3 text-left"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <XCircle className="h-5 w-5 text-semantic-error shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-serif text-xl font-medium text-sf-ink-900">
                  Payment Could Not Be Completed
                </p>
                <p className="text-xs text-semantic-error font-medium">
                  {failureReason || 'Your payment was declined by the bank or UPI app.'}
                </p>
                <p className="text-xs text-sf-ink-600">
                  No amount was confirmed on this order. You can retry with UPI, another card, or
                  Netbanking while your bottle reservation remains active.
                </p>
              </div>
            </div>
            {hold?.hasWindow && !hold.expired && (
              <span className="shrink-0 rounded-pill border border-cream-300 bg-cream-100 px-3 py-1 text-xs font-mono font-semibold text-forest-900 tabular-nums">
                Hold: {hold.formatted}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            {onRetry && (!hold?.hasWindow || !hold.expired) && (
              <StoreButton size="sm" loading={busy} onClick={onRetry}>
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Payment</span>
              </StoreButton>
            )}
            {canSwitchToCod && onSwitchToCod && (
              <StoreButton variant="outline" size="sm" loading={busy} onClick={onSwitchToCod}>
                Switch to Cash on Delivery
              </StoreButton>
            )}
            {onCancelOrder && (
              <StoreButton variant="outline" size="sm" loading={busy} onClick={onCancelOrder}>
                Cancel Order
              </StoreButton>
            )}
          </div>
        </div>
      )}

      {state === 'expired' && (
        <div
          role="alert"
          className="rounded-md border border-cream-300 bg-white p-5 space-y-3 text-left"
        >
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-sf-ink-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-serif text-xl font-medium text-sf-ink-900">
                Reservation Window Expired
              </p>
              <p className="text-xs text-sf-ink-600 leading-relaxed">
                {statusMessage ||
                  'Your temporary stock reservation expired before payment confirmation, so the reserved items were released. Please re-place the order to check current stock.'}
              </p>
            </div>
          </div>
          {onReplaceOrder ? (
            <StoreButton size="sm" onClick={onReplaceOrder}>
              Re-place Order
            </StoreButton>
          ) : (
            <StoreButton to="/checkout" size="sm">
              Re-place Order
            </StoreButton>
          )}
        </div>
      )}

      {state === 'needs_review' && (
        <div
          role="status"
          className="rounded-md border border-semantic-warning/60 bg-white p-5 space-y-2 text-left"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-semantic-warning shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-serif text-xl font-medium text-sf-ink-900">
                Payment Under Manual Verification
              </p>
              <p className="text-xs text-sf-ink-600 leading-relaxed">
                {statusMessage ||
                  'Your payment was received after the reservation window closed or showed a discrepancy. Our team has been alerted to verify stock or arrange an immediate refund — please do not pay again.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {state === 'confirmed' && statusMessage && (
        <div
          role="status"
          className="rounded-md border border-semantic-success/40 bg-white p-4 flex items-center gap-2.5 text-xs text-semantic-success text-left"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {showRefunds && <RefundsList refunds={refunds} />}
    </div>
  );
}

function RefundsList({ refunds }) {
  return (
    <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-2 text-left">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
        Refund Status
      </h3>
      <ul className="divide-y divide-cream-200 text-xs">
        {refunds.map((ref) => (
          <li key={ref.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="font-medium text-sf-ink-900">
                ₹{(Number(ref.amount_paise || 0) / 100).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                · <span className="capitalize">{String(ref.status || '').replace(/_/g, ' ')}</span>
              </p>
              {ref.reason && <p className="text-sf-ink-600">{ref.reason}</p>}
            </div>
            <span className="text-sf-ink-400">
              {new Date(ref.processed_at || ref.created_at).toLocaleString('en-IN')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
