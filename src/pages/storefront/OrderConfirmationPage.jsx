import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, Check, CheckCircle2, Clock, Copy, KeyRound, PackageCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useOnlinePaymentFlow } from '@/hooks/useOnlinePaymentFlow';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { deriveOnlinePaymentUiState } from '@/lib/paymentAdapter';
import {
  cancelPendingOnlineOrder,
  fetchCustomerOrderDetail,
  trackOrderPublic,
} from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { OnlinePaymentStatusPanel } from '@/components/storefront/OnlinePaymentStatusPanel';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Post-Checkout Order Confirmation & Live Payment Status Page (/order-confirmed/:orderNumber).
 * - Displays the one-time guest_access_token cleanly without embedding it in the URL.
 * - For online orders, never confirms solely from client hints: polls server state and exposes
 *   retry/resume/cancel/expired recovery controls within the reservation window.
 */
export function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { paymentOptions, brand } = useStoreConfig();
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const initialReceipt = (() => {
    if (location.state?.order_number) return location.state;
    try {
      const raw = window.sessionStorage.getItem(`vespera_last_order_${orderNumber}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [serverOrder, setServerOrder] = useState(null);
  const token = initialReceipt?.guest_access_token || searchParams.get('token') || null;
  const paymentMethod = serverOrder?.payment_method || initialReceipt?.payment_method || 'cod';
  const totalAmount = serverOrder?.total_amount ?? initialReceipt?.total_amount ?? null;

  const fetchServerStatus = useCallback(async () => {
    if (!orderNumber) return null;
    try {
      if (token) {
        const res = await trackOrderPublic({ orderNumber, token });
        if (res) setServerOrder(res);
        return res;
      }
      if (user) {
        const res = await fetchCustomerOrderDetail(orderNumber);
        if (res) setServerOrder(res);
        return res;
      }
    } catch {
      // Transient fetch failures fall back to existing receipt/polling state
    }
    return null;
  }, [orderNumber, token, user]);

  const paymentFlow = useOnlinePaymentFlow({
    reservationExpiresAt:
      serverOrder?.reservation_expires_at || initialReceipt?.reservation_expires_at || null,
    onFetchOrderStatus: fetchServerStatus,
    onConfirmed: () => {
      void fetchServerStatus();
    },
    enabledMethods: paymentOptions?.enabled_methods || null,
    brandName: brand?.brand_name || 'Vespera',
  });

  // Fetch initial server status & handle Razorpay callback query params if present
  useEffect(() => {
    const rzpPaymentId = searchParams.get('razorpay_payment_id');
    const rzpOrderId = searchParams.get('razorpay_order_id');
    const rzpSignature = searchParams.get('razorpay_signature');
    const orderIdHint =
      searchParams.get('verify_order') || serverOrder?.order_id || initialReceipt?.order_id;

    if (rzpPaymentId && rzpOrderId && rzpSignature && orderIdHint) {
      setSearchParams({}, { replace: true });
      void paymentFlow.verifyPayment({
        orderId: orderIdHint,
        orderNumber,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: rzpSignature,
        guestToken: token,
      });
      return;
    }

    if (paymentMethod === 'razorpay' || !initialReceipt) {
      void fetchServerStatus().then((latest) => {
        const derived = deriveOnlinePaymentUiState(latest);
        if (latest && derived.state === 'pending') {
          paymentFlow.setPhase('pending');
          paymentFlow.startPolling(
            {
              orderId: latest.order_id || latest.id,
              orderNumber,
              guestToken: token,
            },
            { immediate: false },
          );
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber]);

  const effectiveOrder = serverOrder || (initialReceipt ? {
    ...initialReceipt,
    order_status:
      initialReceipt.payment_status === 'paid'
        ? 'confirmed'
        : initialReceipt.payment_method === 'razorpay'
          ? 'pending_payment'
          : 'pending',
    payment_status: initialReceipt.payment_status || 'pending',
  } : null);

  const derivedState = deriveOnlinePaymentUiState(effectiveOrder);
  const activePanelState =
    paymentMethod === 'razorpay'
      ? paymentFlow.phase !== 'idle' &&
        (derivedState.state === 'pending' ||
          derivedState.state === 'failed' ||
          derivedState.state === 'cancelled' ||
          paymentFlow.phase === 'confirmed')
        ? paymentFlow.phase
        : derivedState.state
      : 'cod';

  const isConfirmedUi =
    paymentMethod === 'cod' ||
    activePanelState === 'confirmed' ||
    derivedState.state === 'confirmed';

  async function handleCopyToken() {
    if (!token || !navigator.clipboard) return;
    await navigator.clipboard.writeText(token).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleResumeOrRetry() {
    const orderId = serverOrder?.order_id || serverOrder?.id || initialReceipt?.order_id;
    if (!orderId) {
      pushToast('Order session details are missing. Open Track Order or Orders to resume.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      await paymentFlow.launchCheckout({
        orderId,
        orderNumber,
        guestToken: token,
        reservationExpiresAt:
          serverOrder?.reservation_expires_at || initialReceipt?.reservation_expires_at || null,
      });
    } catch (err) {
      pushToast(err.message || 'Unable to launch payment window.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCancelPending() {
    setBusyAction(true);
    try {
      await cancelPendingOnlineOrder({ orderNumber, token });
      pushToast('Unpaid order cancelled and stock reservation released.', 'info');
      await fetchServerStatus();
    } catch (err) {
      pushToast(err.message || 'Unable to cancel pending order.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-5 md:px-8 py-14 space-y-8">
      <RouteMeta
        title={isConfirmedUi ? `Order Confirmed — ${orderNumber}` : `Order Status — ${orderNumber}`}
        noindex
      />

      <div className="rounded-md border border-cream-300 bg-cream-50 p-8 sm:p-10 text-center shadow-sf-card space-y-5">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
            isConfirmedUi
              ? 'bg-forest-800 text-cream-50'
              : activePanelState === 'failed' || activePanelState === 'expired'
                ? 'bg-cream-200 text-semantic-error'
                : 'bg-cream-200 text-sf-gold-700'
          }`}
        >
          {isConfirmedUi ? (
            <CheckCircle2 className="h-8 w-8" />
          ) : activePanelState === 'failed' || activePanelState === 'expired' ? (
            <AlertCircle className="h-8 w-8" />
          ) : (
            <Clock className="h-8 w-8" />
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sf-gold-700">
            {isConfirmedUi
              ? 'Order Received'
              : activePanelState === 'expired'
                ? 'Reservation Expired'
                : 'Awaiting Payment Verification'}
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
            {isConfirmedUi
              ? 'Thank You for Your Order'
              : activePanelState === 'expired'
                ? 'Order Reservation Expired'
                : activePanelState === 'failed'
                  ? 'Complete Your Payment'
                  : 'Confirming Your Payment'}
          </h1>
          <p className="text-sm text-sf-ink-600">
            Order Reference:{' '}
            <strong className="font-mono text-sf-ink-900">{orderNumber}</strong>
            {totalAmount != null && (
              <>
                {' '}
                · Total ({paymentMethod === 'razorpay' ? 'Online' : 'COD'}):{' '}
                <strong className="tabular-nums text-sf-ink-900">
                  {formatPrice(totalAmount)}
                </strong>
              </>
            )}
          </p>
        </div>

        {paymentMethod === 'razorpay' && !isConfirmedUi && (
          <OnlinePaymentStatusPanel
            state={activePanelState}
            orderNumber={orderNumber}
            failureReason={paymentFlow.failureReason || derivedState.failureReason}
            statusMessage={paymentFlow.statusMessage}
            hold={paymentFlow.hold}
            busy={busyAction}
            onRetry={() => void handleResumeOrRetry()}
            onRefreshStatus={() =>
              void paymentFlow.startPolling(
                {
                  orderId: serverOrder?.order_id || serverOrder?.id || initialReceipt?.order_id,
                  orderNumber,
                  guestToken: token,
                },
                { immediate: true },
              )
            }
            onCancelOrder={() => void handleCancelPending()}
            onReplaceOrder={() => navigate('/checkout')}
            refunds={serverOrder?.refunds || []}
          />
        )}

        {token && (
          <div className="rounded-sm border border-sf-gold-400 bg-white p-5 text-left space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>One-Time Guest Tracking Token (Save Now)</span>
            </div>
            <p className="text-xs text-sf-ink-600">
              Keep this token to view shipment status, resume payment if interrupted, or request
              cancellation/return on our order tracker. For security, it is shown once right after checkout.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm bg-cream-100 px-4 py-2.5">
              <code className="font-mono text-xs sm:text-sm font-semibold text-forest-900 break-all">
                {token}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="inline-flex items-center gap-1.5 rounded-pill border border-forest-800 px-3 py-1 text-xs font-medium text-forest-800 hover:bg-forest-800 hover:text-cream-50"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <StoreButton
            to={
              token
                ? `/track-order?order=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(token)}`
                : `/track-order?order=${encodeURIComponent(orderNumber)}`
            }
          >
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
            <span>Track Order</span>
          </StoreButton>

          {user ? (
            <StoreButton to={`/account/orders/${encodeURIComponent(orderNumber)}`} variant="outline">
              View in My Account
            </StoreButton>
          ) : (
            <StoreButton to="/sign-in" variant="outline">
              Sign In with Email OTP
            </StoreButton>
          )}
        </div>

        {!user && (
          <p className="text-xs text-sf-ink-400">
            Signed-in accounts placed with the same email link automatically in{' '}
            <Link to="/sign-in" className="underline text-forest-800">
              My Account
            </Link>
            .
          </p>
        )}
      </div>
    </section>
  );
}
