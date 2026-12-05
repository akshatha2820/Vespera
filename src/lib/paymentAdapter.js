/**
 * Vespera Storefront Payment Adapter Interface (Phase 2 D-022 / D-025).
 *
 * Money throughout UI & RPCs remains NUMERIC(12,2) INR.
 * Conversion to integer paise happens ONLY at the gateway adapter boundary.
 */

export function toPaise(amountInr) {
  const num = Number(amountInr || 0);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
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
    label: 'Online Payment (Razorpay — Coming Soon)',
    description: 'UPI, Cards, and Netbanking activation awaits merchant keys in a later release.',
    isConfigured: false,
    isDevMockEnabled:
      Boolean(import.meta.env.DEV) && import.meta.env.VITE_ENABLE_DEV_PAYMENT_MOCK === 'true',
    async prepareOrder({ totalAmountInr }) {
      if (!this.isConfigured && !this.isDevMockEnabled) {
        throw new Error('Online payment gateway is not enabled in this build. Please use Cash on Delivery.');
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

export function getAvailablePaymentMethods() {
  return [PAYMENT_ADAPTERS.cod, PAYMENT_ADAPTERS.razorpay];
}
