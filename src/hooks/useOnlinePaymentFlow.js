import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createRazorpayPaymentSession,
  formatRemainingHold,
  markRazorpayCheckoutDismissed,
  openRazorpayCheckoutSession,
  verifyRazorpayPaymentSession,
} from '@/lib/paymentAdapter';

/**
 * Shared customer online payment controller (P5):
 * - Coordinates create-payment -> Razorpay Checkout -> verify-payment -> server polling fallback.
 * - Maintains a 1s countdown on reservation_expires_at.
 * - Ensures zero duplicate payments by tracking in-flight verification & polling state.
 */
export function useOnlinePaymentFlow({
  reservationExpiresAt = null,
  onFetchOrderStatus = null,
  onConfirmed = null,
  enabledMethods = null,
  brandName = 'Vespera',
} = {}) {
  const [phase, setPhase] = useState('idle'); // idle | creating | modal_open | verifying | pending | confirmed | failed | cancelled | expired | needs_review
  const [statusMessage, setStatusMessage] = useState(null);
  const [failureReason, setFailureReason] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const pollTimerRef = useRef(null);
  const pollAttemptsRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollAttemptsRef.current = 0;
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const effectiveExpiry = activeOrder?.reservationExpiresAt || reservationExpiresAt;
  const hold = formatRemainingHold(effectiveExpiry, nowMs);

  useEffect(() => {
    if (!effectiveExpiry) return undefined;
    const id = setInterval(() => {
      const ts = Date.now();
      setNowMs(ts);
      if (Date.parse(effectiveExpiry) <= ts) {
        setPhase((prev) =>
          ['idle', 'pending', 'failed', 'cancelled'].includes(prev) ? 'expired' : prev,
        );
      }
    }, 1000);
    return () => clearInterval(id);
  }, [effectiveExpiry]);

  const startPolling = useCallback(
    (orderContext, { immediate = true } = {}) => {
      if (typeof onFetchOrderStatus !== 'function') return;
      stopPolling();

      const tick = async () => {
        pollAttemptsRef.current += 1;
        try {
          const latest = await onFetchOrderStatus(orderContext);
          if (latest) {
            const oStatus = String(latest.order_status || '').toLowerCase();
            const pStatus = String(latest.payment_status || '').toLowerCase();
            if (latest.needs_payment_review) {
              setPhase('needs_review');
              setStatusMessage(
                'Your payment captured after the reservation window expired and is flagged for review by Vespera Care.',
              );
              stopPolling();
              return;
            }
            if (pStatus === 'paid' || ['confirmed', 'packed', 'shipped', 'delivered'].includes(oStatus)) {
              setPhase('confirmed');
              setFailureReason(null);
              setStatusMessage('Payment confirmed.');
              stopPolling();
              if (typeof onConfirmed === 'function') {
                onConfirmed(latest, orderContext);
              }
              return;
            }
            if (oStatus === 'cancelled') {
              setPhase('expired');
              setStatusMessage('Your payment reservation expired or was cancelled.');
              stopPolling();
              return;
            }
            if (oStatus === 'payment_failed' || pStatus === 'failed') {
              setPhase('failed');
              setFailureReason(
                latest.payment_detail?.failure_reason || 'The bank or UPI payment was declined.',
              );
              stopPolling();
              return;
            }
          }
        } catch {
          // Keep polling quietly on transient network hiccups
        }

        if (pollAttemptsRef.current < 15) {
          pollTimerRef.current = setTimeout(() => {
            void tick();
          }, 3000);
        }
      };

      if (immediate) {
        void tick();
      } else {
        pollTimerRef.current = setTimeout(() => {
          void tick();
        }, 3000);
      }
    },
    [onConfirmed, onFetchOrderStatus, stopPolling],
  );

  const verifyPayment = useCallback(
    async ({ orderId, orderNumber, razorpayOrderId, razorpayPaymentId, razorpaySignature, guestToken = null }) => {
      stopPolling();
      setPhase('verifying');
      setFailureReason(null);
      setStatusMessage('Confirming payment securely with Razorpay…');

      try {
        const res = await verifyRazorpayPaymentSession({
          orderId,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySignature,
          guestToken,
        });

        if (res?.status === 'confirmed' || res?.status === 'already_paid') {
          setPhase('confirmed');
          setStatusMessage('Payment verified and order confirmed.');
          if (typeof onConfirmed === 'function') {
            onConfirmed(res, { orderId, orderNumber: res.orderNumber || orderNumber, guestToken });
          }
          return res;
        }

        if (res?.status === 'failed') {
          setPhase('failed');
          setFailureReason(res.reason || 'Payment was declined by the gateway.');
          return res;
        }

        if (res?.status === 'needs_review' || res?.status === 'flagged') {
          setPhase('needs_review');
          setStatusMessage(
            res.reason ||
              'Payment captured after reservation expiry and is under review. Please do not pay again.',
          );
          return res;
        }

        // Server says still pending / authorized / processing -> poll safely
        setPhase('pending');
        setStatusMessage("We're confirming your payment — please do not pay again.");
        startPolling({ orderId, orderNumber, guestToken });
        return res;
      } catch (err) {
        // Callback/network failure does NOT mean payment failed; switch to polling fallback
        setPhase('pending');
        setFailureReason(null);
        setStatusMessage(
          err?.message
            ? `Verification reply delayed (${err.message}). Checking live server status — please do not pay again.`
            : "We're confirming your payment — please do not pay again.",
        );
        startPolling({ orderId, orderNumber, guestToken });
        return { status: 'pending' };
      }
    },
    [onConfirmed, startPolling, stopPolling],
  );

  const launchCheckout = useCallback(
    async ({ orderId, orderNumber, guestToken = null, reservationExpiresAt: ordExpiry = null }) => {
      stopPolling();
      setPhase('creating');
      setFailureReason(null);
      setStatusMessage('Opening secure Razorpay checkout…');

      try {
        const session = await createRazorpayPaymentSession({ orderId, guestToken });
        setActiveOrder({
          orderId: session.orderId || orderId,
          orderNumber: session.orderNumber || orderNumber,
          razorpayOrderId: session.razorpayOrderId,
          guestToken,
          reservationExpiresAt: session.reservationExpiresAt || ordExpiry,
        });

        setPhase('modal_open');
        await openRazorpayCheckoutSession(session, {
          brandName,
          enabledMethods,
          onHandler: async (rzpResponse) => {
            await verifyPayment({
              orderId: session.orderId || orderId,
              orderNumber: session.orderNumber || orderNumber,
              razorpayOrderId: rzpResponse.razorpay_order_id || session.razorpayOrderId,
              razorpayPaymentId: rzpResponse.razorpay_payment_id,
              razorpaySignature: rzpResponse.razorpay_signature,
              guestToken,
            });
          },
          onPaymentFailed: (failureEvt) => {
            const desc =
              failureEvt?.error?.description ||
              failureEvt?.error?.reason ||
              'Your bank or UPI app declined the payment.';
            setPhase('failed');
            setFailureReason(desc);
            setStatusMessage(null);
          },
          onDismiss: async () => {
            setPhase((curr) => {
              if (curr === 'modal_open') {
                setStatusMessage('Payment window closed before completion. You can resume safely below.');
                return 'cancelled';
              }
              return curr;
            });
            try {
              await markRazorpayCheckoutDismissed({
                orderId: session.orderId || orderId,
                razorpayOrderId: session.razorpayOrderId,
                guestToken,
              });
            } catch {
              // Dismiss hint is best-effort only
            }
          },
        });
        return session;
      } catch (err) {
        const msg = err?.message || 'Unable to initialize Razorpay checkout.';
        if (/RESERVATION_EXPIRED|expired/i.test(msg)) {
          setPhase('expired');
          setFailureReason(msg);
        } else {
          setPhase('failed');
          setFailureReason(msg);
        }
        setStatusMessage(null);
        throw err;
      }
    },
    [brandName, enabledMethods, stopPolling, verifyPayment],
  );

  return {
    phase,
    setPhase,
    statusMessage,
    setStatusMessage,
    failureReason,
    setFailureReason,
    activeOrder,
    hold,
    launchCheckout,
    verifyPayment,
    startPolling,
    stopPolling,
  };
}
