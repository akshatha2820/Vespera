import { requireSupabase } from '@/lib/supabase';

/**
 * Vespera Storefront Payment Adapter Interface (Phase 2 D-022 / D-025 + Phase 5 P4).
 *
 * Money throughout UI & RPCs remains NUMERIC(12,2) INR.
 * Conversion to integer paise happens ONLY at the gateway adapter boundary.
 */

export function toPaise(amountInr) {
  const num = Number(amountInr || 0);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function isOnlinePaymentEnabled(storeConfig) {
  return Boolean(storeConfig?.payment_options?.online_payments_enabled);
}

export const PAYMENT_ADAPTERS = {
  cod: {
    id: 'cod',
    label: 'Cash on Delivery (COD)',
    description: 'Pay in cash or UPI upon delivery to your doorstep.',
    isConfigured: true,
    async prepareOrder({ totalAmountInr }) {
      return {
        method: 'cod',
        amountInr: Number(totalAmountInr || 0),
        amountPaise: toPaise(totalAmountInr),
        currency: 'INR',
      };
    },
  },
  razorpay: {
    id: 'razorpay',
    label: 'Online Payment (UPI, Cards, Netbanking)',
    description: 'Pay securely via Razorpay UPI, Debit/Credit Card, Netbanking, or Wallet.',
    isConfigured: false,
    isDevMockEnabled:
      Boolean(import.meta.env.DEV) && import.meta.env.VITE_ENABLE_DEV_PAYMENT_MOCK === 'true',
    async prepareOrder({ totalAmountInr, storeConfig }) {
      if (!isOnlinePaymentEnabled(storeConfig) && !this.isConfigured && !this.isDevMockEnabled) {
        throw new Error(
          'Online payment gateway is not enabled in this build. Please use Cash on Delivery.',
        );
      }
      return {
        method: 'razorpay',
        amountInr: Number(totalAmountInr || 0),
        amountPaise: toPaise(totalAmountInr),
        currency: 'INR',
      };
    },
  },
};

export function getAvailablePaymentMethods(storeConfig = null) {
  const rzpEnabled = isOnlinePaymentEnabled(storeConfig);
  return [
    PAYMENT_ADAPTERS.cod,
    {
      ...PAYMENT_ADAPTERS.razorpay,
      isConfigured: rzpEnabled,
    },
  ];
}

let razorpayScriptPromise = null;

export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new Error('Razorpay Checkout failed to initialize.'));
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout script. Check your network connection.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export async function createOnlineOrderReservation({
  idempotencyKey,
  quoteHash,
  customer,
  shippingAddress,
  billingAddress = null,
  items,
  couponCode = null,
  notes = null,
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('place_online_order', {
    p_idempotency_key: idempotencyKey,
    p_quote_hash: quoteHash || '',
    p_customer: customer,
    p_shipping_address: shippingAddress,
    p_billing_address: billingAddress,
    p_items: items,
    p_coupon_code: couponCode || null,
    p_notes: notes || null,
  });
  if (error) throw error;
  return data;
}

export async function createRazorpayPaymentSession({ orderId, guestToken = null }) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('create-payment', {
    body: { orderId, guestToken, action: 'create' },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function verifyRazorpayPaymentSession({
  orderId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  guestToken = null,
}) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('verify-payment', {
    body: {
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      guestToken,
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function markRazorpayCheckoutDismissed({
  orderId,
  razorpayOrderId = null,
  guestToken = null,
}) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('create-payment', {
    body: {
      orderId,
      razorpayOrderId,
      guestToken,
      action: 'mark_cancelled',
    },
  });
  if (error) throw error;
  return data;
}

export function formatRemainingHold(reservationExpiresAt, nowMs = Date.now()) {
  if (!reservationExpiresAt) {
    return { hasWindow: false, expired: false, totalSeconds: 0, formatted: '' };
  }
  const expiresMs = Date.parse(reservationExpiresAt);
  if (!Number.isFinite(expiresMs)) {
    return { hasWindow: false, expired: false, totalSeconds: 0, formatted: '' };
  }
  const diffSec = Math.floor((expiresMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return { hasWindow: true, expired: true, totalSeconds: 0, formatted: '00:00' };
  }
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    hasWindow: true,
    expired: false,
    totalSeconds: diffSec,
    formatted: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  };
}

export function deriveOnlinePaymentUiState(order, nowMs = Date.now()) {
  if (!order) return { state: 'unknown', needsReview: false, failureReason: null };
  const orderStatus = String(order.order_status || '').toLowerCase();
  const payStatus = String(order.payment_status || '').toLowerCase();
  const payDetailStatus = String(order.payment_detail?.status || '').toLowerCase();
  const failureReason = order.payment_detail?.failure_reason || null;
  const needsReview = Boolean(order.needs_payment_review) || payDetailStatus === 'disputed';

  if (needsReview && payStatus !== 'paid') {
    return { state: 'needs_review', needsReview: true, failureReason };
  }

  if (
    payStatus === 'paid' ||
    payDetailStatus === 'paid' ||
    ['confirmed', 'packed', 'shipped', 'delivered', 'returned'].includes(orderStatus)
  ) {
    return { state: 'confirmed', needsReview, failureReason: null };
  }

  if (payStatus === 'refunded' || orderStatus === 'refunded') {
    return { state: 'refunded', needsReview: false, failureReason: null };
  }

  if (String(order.payment_method || 'cod').toLowerCase() === 'cod') {
    return { state: 'cod', needsReview: false, failureReason: null };
  }

  const hold = formatRemainingHold(order.reservation_expires_at, nowMs);
  if (orderStatus === 'cancelled' || (hold.hasWindow && hold.expired)) {
    return { state: 'expired', needsReview, failureReason };
  }

  if (orderStatus === 'payment_failed' || payStatus === 'failed' || payDetailStatus === 'failed') {
    return { state: 'failed', needsReview, failureReason };
  }

  if (payDetailStatus === 'cancelled' || payStatus === 'cancelled') {
    return { state: 'cancelled', needsReview, failureReason };
  }

  return { state: 'pending', needsReview, failureReason };
}

export async function openRazorpayCheckoutSession(
  session,
  {
    brandName = 'Vespera',
    description = 'Vespera Botanical Perfumery Order',
    enabledMethods = null,
    onHandler,
    onDismiss,
    onPaymentFailed,
  } = {},
) {
  const RazorpayCtor = await loadRazorpayCheckoutScript();

  const methodConfig = enabledMethods
    ? {
        config: {
          display: {
            blocks: {
              allowed: {
                name: 'Available Payment Methods',
                instruments: [
                  ...(enabledMethods.upi !== false ? [{ method: 'upi' }] : []),
                  ...(enabledMethods.card !== false ? [{ method: 'card' }] : []),
                  ...(enabledMethods.netbanking !== false ? [{ method: 'netbanking' }] : []),
                  ...(enabledMethods.wallet !== false ? [{ method: 'wallet' }] : []),
                ],
              },
            },
            sequence: ['block.allowed'],
            preferences: { show_default_blocks: false },
          },
        },
      }
    : {};

  const options = {
    key: session.keyId,
    amount: session.amountPaise,
    currency: session.currency || 'INR',
    name: brandName,
    description: `${description} · ${session.orderNumber || ''}`.trim(),
    order_id: session.razorpayOrderId,
    prefill: session.prefill || {},
    notes: {
      order_number: session.orderNumber || '',
    },
    ...(session.callbackUrl ? { callback_url: session.callbackUrl } : {}),
    ...methodConfig,
    handler: (response) => {
      if (typeof onHandler === 'function') {
        void onHandler(response);
      }
    },
    modal: {
      ondismiss: () => {
        if (typeof onDismiss === 'function') {
          void onDismiss();
        }
      },
    },
  };

  const instance = new RazorpayCtor(options);
  if (typeof instance.on === 'function' && typeof onPaymentFailed === 'function') {
    instance.on('payment.failed', (failureEvt) => {
      void onPaymentFailed(failureEvt);
    });
  }
  instance.open();
  return instance;
}
