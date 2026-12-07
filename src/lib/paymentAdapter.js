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
