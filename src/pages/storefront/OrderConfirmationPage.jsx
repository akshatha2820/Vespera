import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, CheckCircle2, Copy, KeyRound, PackageCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { formatPrice } from '@/utils/price';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Post-Checkout Order Confirmation Page (/order-confirmed/:orderNumber).
 * Displays the one-time guest_access_token cleanly without embedding it in the URL.
 */
export function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);

  const receipt = (() => {
    if (location.state?.order_number) return location.state;
    try {
      const raw = window.sessionStorage.getItem(`vespera_last_order_${orderNumber}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const token = receipt?.guest_access_token || null;

  async function handleCopyToken() {
    if (!token || !navigator.clipboard) return;
    await navigator.clipboard.writeText(token).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="mx-auto max-w-3xl px-5 md:px-8 py-14 space-y-8">
      <RouteMeta title={`Order Confirmed — ${orderNumber}`} noindex />

      <div className="rounded-md border border-cream-300 bg-cream-50 p-8 sm:p-10 text-center shadow-sf-card space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-forest-800 text-cream-50">
          <CheckCircle2 className="h-8 w-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sf-gold-700">
            Order Received
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
            Thank You for Your Order
          </h1>
          <p className="text-sm text-sf-ink-600">
            Order Reference:{' '}
            <strong className="font-mono text-sf-ink-900">{orderNumber}</strong>
            {receipt?.total_amount != null && (
              <>
                {' '}
                · Total Payable (COD):{' '}
                <strong className="tabular-nums text-sf-ink-900">
                  {formatPrice(receipt.total_amount)}
                </strong>
              </>
            )}
          </p>
        </div>

        {token && (
          <div className="rounded-sm border border-sf-gold-400 bg-white p-5 text-left space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>One-Time Guest Tracking Token (Save Now)</span>
            </div>
            <p className="text-xs text-sf-ink-600">
              Keep this token to view shipment status or request cancellation/return on our order
              tracker. For security, it is shown once right after checkout.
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
