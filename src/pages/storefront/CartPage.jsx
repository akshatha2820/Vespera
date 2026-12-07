import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Minus, Plus, ShieldCheck, Tag, Trash2, Truck } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { getStoragePublicUrl } from '@/lib/supabase';
import { calculateStorefrontQuote, fetchPublicOffers } from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Full Shopping Bag page (/cart) backed by server calculate_storefront_quote RPC.
 */
export function CartPage() {
  const { items, couponCode, setCouponCode, updateQuantity, removeItem } = useCart();

  const [promoInput, setPromoInput] = useState(couponCode || '');
  const [promoOpen, setPromoOpen] = useState(Boolean(couponCode));
  const [offers, setOffers] = useState([]);
  const [offersOpen, setOffersOpen] = useState(false);
  const [quote, setQuote] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState(null);

  useEffect(() => {
    setPromoInput(couponCode || '');
  }, [couponCode]);

  useEffect(() => {
    fetchPublicOffers()
      .then((rows) => setOffers(Array.isArray(rows) ? rows : []))
      .catch(() => setOffers([]));
  }, []);

  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let active = true;
    setLoadingQuote(true);
    setQuoteError(null);

    calculateStorefrontQuote({
      items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
      couponCode: couponCode || null,
    })
      .then((res) => {
        if (!active) return;
        setQuote(res);
      })
      .catch((err) => {
        if (!active) return;
        setQuote(null);
        const msg = String(err?.message || '');
        if (msg.includes('digest(') || msg.includes('gen_random_bytes')) {
          setQuoteError(
            'Live server shipping & promo calculation requires re-running Sections 39–40 of database_setup.sql in Supabase SQL Editor.',
          );
        } else if (msg.includes('v_coupon')) {
          setQuoteError(
            'Live bag quote requires running the updated Section 39 calculate_storefront_quote SQL in Supabase SQL Editor (fixes empty coupon error).',
          );
        } else {
          setQuoteError(msg || 'Unable to verify server quote right now.');
        }
      })
      .finally(() => {
        if (active) setLoadingQuote(false);
      });

    return () => {
      active = false;
    };
  }, [items, couponCode]);

  const fallbackSubtotal = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0,
      ),
    [items],
  );

  function handleApplyCoupon(e) {
    e.preventDefault();
    setCouponCode(promoInput.trim().toUpperCase());
  }

  function handlePickOffer(code) {
    const clean = String(code || '').trim().toUpperCase();
    setPromoInput(clean);
    setCouponCode(clean);
    setOffersOpen(false);
  }

  const subtotal = quote ? Number(quote.subtotal || 0) : fallbackSubtotal;
  const threshold = quote?.free_shipping_threshold != null ? Number(quote.free_shipping_threshold) : null;
  const remaining = quote?.free_shipping_remaining != null ? Number(quote.free_shipping_remaining) : null;
  const progressPct =
    threshold && threshold > 0 ? Math.min(100, Math.round((subtotal / threshold) * 100)) : 100;

  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-10 md:py-14 space-y-8">
      <RouteMeta title="Shopping Bag" description="Review your Vespera fragrance selection." noindex />

      <div className="border-b border-cream-300 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
            Vespera Bag
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
            Shopping Bag
          </h1>
        </div>
        <Link to="/shop" className="text-sm font-medium text-forest-800 hover:underline">
          Continue Shopping →
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="rounded-md border border-cream-300 bg-cream-50 p-12 text-center space-y-4">
          <p className="font-serif text-3xl text-sf-ink-900">Your shopping bag is currently empty</p>
          <p className="text-sm text-sf-ink-600 max-w-md mx-auto">
            Discover small-batch Extrait de Parfum flacons, travel atomizers, and our curated 5 × 2 ml Discovery Set.
          </p>
          <StoreButton to="/shop">Browse Collection</StoreButton>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Bag Items Column */}
          <div className="lg:col-span-7 space-y-5">
            {threshold != null && threshold > 0 && (
              <div className="rounded-md border border-cream-300 bg-cream-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm text-sf-ink-900">
                  <Truck className="h-4 w-4 text-forest-800 shrink-0" aria-hidden="true" />
                  {remaining > 0 ? (
                    <span>
                      Add <strong className="tabular-nums">{formatPrice(remaining)}</strong> more for
                      complimentary shipping across India.
                    </span>
                  ) : (
                    <span className="font-medium text-forest-800">
                      Complimentary delivery unlocked on this order.
                    </span>
                  )}
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-cream-200">
                  <div
                    className="h-full rounded-full bg-sf-gold-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {quoteError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-sm border border-semantic-warning/40 bg-cream-50 p-4 text-xs text-semantic-warning"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{quoteError}</span>
              </div>
            )}

            <div className="space-y-4">
              {items.map((item) => {
                const imgUrl = item.image_path
                  ? getStoragePublicUrl('product-images', item.image_path)
                  : '';
                const line = quote?.lines?.find((l) => l.variant_id === item.variant_id);
                const unitPrice = line ? Number(line.unit_price) : Number(item.unit_price);
                const mrp = line ? Number(line.mrp) : Number(item.mrp || 0);
                const lineTotal = unitPrice * Number(item.quantity);

                return (
                  <article
                    key={item.variant_id}
                    className="flex flex-col sm:flex-row gap-4 rounded-md border border-cream-300 bg-cream-50 p-4 sm:p-5"
                  >
                    <Link
                      to={`/products/${item.product_slug}`}
                      className="h-28 w-24 shrink-0 overflow-hidden rounded-sm bg-cream-200"
                    >
                      {imgUrl && (
                        <img
                          src={imgUrl}
                          alt={item.product_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </Link>

                    <div className="flex flex-1 flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Link
                            to={`/products/${item.product_slug}`}
                            className="font-serif text-2xl font-medium text-sf-ink-900 hover:text-forest-800"
                          >
                            {item.product_name}
                          </Link>
                          <p className="text-xs text-sf-ink-600 mt-0.5">{item.variant_name}</p>
                          {line && line.available === false && (
                            <p className="mt-1.5 text-xs font-medium text-semantic-error">
                              Insufficient stock: only {line.available_stock} unit(s) remaining.
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          aria-label={`Remove ${item.product_name} from bag`}
                          onClick={() => removeItem(item.variant_id)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-sf-ink-400 hover:bg-cream-200 hover:text-semantic-error transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-cream-300/60 pt-3">
                        <div className="inline-flex items-center rounded-pill border border-cream-300 bg-white">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${item.product_name}`}
                            onClick={() => updateQuantity(item.variant_id, item.quantity - 1)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-l-pill hover:bg-cream-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[34px] text-center text-sm font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${item.product_name}`}
                            onClick={() => updateQuantity(item.variant_id, item.quantity + 1)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-r-pill hover:bg-cream-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="text-right">
                          <p className="text-base font-semibold text-sf-ink-900 tabular-nums">
                            {formatPrice(lineTotal)}
                          </p>
                          <p className="text-xs text-sf-ink-400 tabular-nums">
                            {formatPrice(unitPrice)} each
                            {mrp > unitPrice ? ` (MRP ${formatPrice(mrp)})` : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Order Summary + Offers Column */}
          <aside className="lg:col-span-5 space-y-5 rounded-md border border-cream-300 bg-cream-50 p-6">
            <h2 className="font-serif text-2xl font-medium text-sf-ink-900">Order Summary</h2>

            {/* Optional Promo Code Form */}
            <form onSubmit={handleApplyCoupon} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                {offers.length === 0 && !promoOpen && !couponCode ? (
                  <button
                    type="button"
                    onClick={() => setPromoOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-800 hover:underline"
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Have a promo code? (Optional)</span>
                  </button>
                ) : (
                  <label
                    htmlFor="cart-coupon-input"
                    className="text-xs font-semibold uppercase tracking-wider text-sf-ink-600"
                  >
                    Promo Code <span className="font-normal normal-case text-sf-ink-400">(Optional)</span>
                  </label>
                )}
                {offers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOffersOpen((o) => !o)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-forest-800 hover:underline"
                  >
                    <Tag className="h-3.5 w-3.5" />
                    <span>{offersOpen ? 'Hide offers' : `View Offers (${offers.length})`}</span>
                  </button>
                )}
              </div>

              {(promoOpen || offers.length > 0 || Boolean(couponCode)) && (
                <div className="flex gap-2">
                  <input
                    id="cart-coupon-input"
                    type="text"
                    placeholder="Enter code (optional)"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    className="h-11 flex-1 rounded-pill border border-cream-300 bg-white px-4 text-sm uppercase tracking-wider text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-11 rounded-pill border border-forest-800 px-5 text-xs font-semibold text-forest-800 hover:bg-forest-800 hover:text-cream-50 transition-colors"
                  >
                    Apply
                  </button>
                  {(couponCode || promoInput) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPromoInput('');
                        setCouponCode('');
                      }}
                      className="h-11 rounded-pill px-3 text-xs text-sf-ink-600 hover:text-semantic-error"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}

              {quote?.coupon_message && (
                <p
                  role="status"
                  className={`flex items-center gap-1.5 text-xs ${
                    quote.coupon_valid ? 'text-semantic-success' : 'text-semantic-error'
                  }`}
                >
                  {quote.coupon_valid ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{quote.coupon_message}</span>
                </p>
              )}

              {offersOpen && offers.length > 0 && (
                <div className="rounded-sm border border-cream-300 bg-white p-3 space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sf-gold-700">
                    Active Vespera Offers
                  </p>
                  {offers.map((offer) => (
                    <div
                      key={offer.id}
                      className="flex items-center justify-between gap-3 border-t border-cream-200 pt-2 first:border-t-0 first:pt-0"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-forest-800">
                          {offer.code}
                        </p>
                        {offer.description && (
                          <p className="text-xs text-sf-ink-600 line-clamp-1">{offer.description}</p>
                        )}
                        {Number(offer.minimum_order_amount) > 0 && (
                          <p className="text-[11px] text-sf-ink-400">
                            Min. order {formatPrice(offer.minimum_order_amount)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Apply offer ${offer.code}`}
                        onClick={() => handlePickOffer(offer.code)}
                        className="shrink-0 rounded-pill bg-cream-200 px-3 py-1.5 text-xs font-medium text-forest-800 hover:bg-forest-800 hover:text-cream-50 transition-colors"
                      >
                        Apply
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </form>

            {/* Totals Breakdown */}
            <dl className="space-y-2.5 border-t border-cream-300 pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">
                  Subtotal {loadingQuote ? '(updating…)' : ''}
                </dt>
                <dd className="font-medium text-sf-ink-900 tabular-nums">{formatPrice(subtotal)}</dd>
              </div>
              {quote && Number(quote.savings_from_mrp) > 0 && (
                <div className="flex justify-between text-xs text-semantic-success">
                  <dt>Collection Savings vs MRP</dt>
                  <dd className="tabular-nums">−{formatPrice(quote.savings_from_mrp)}</dd>
                </div>
              )}
              {quote && Number(quote.discount_amount) > 0 && (
                <div className="flex justify-between text-semantic-success">
                  <dt>Promo Discount ({quote.coupon_code})</dt>
                  <dd className="font-medium tabular-nums">−{formatPrice(quote.discount_amount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">Estimated Shipping</dt>
                <dd className="font-medium text-sf-ink-900 tabular-nums">
                  {quote
                    ? Number(quote.shipping_amount) === 0
                      ? 'Complimentary'
                      : formatPrice(quote.shipping_amount)
                    : 'Calculated at checkout'}
                </dd>
              </div>
              <div className="flex justify-between text-xs text-sf-ink-600">
                <dt>GST</dt>
                <dd>
                  {quote?.tax_configured
                    ? quote?.gst_registration_mode && quote.gst_registration_mode !== 'regular'
                      ? 'No GST charged (Bill of Supply)'
                      : 'Included / calculated by delivery state'
                    : 'Pending tax schedule configuration'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-cream-300 pt-3 text-base font-semibold text-sf-ink-900">
                <dt>{quote ? 'Estimated Total' : 'Bag Subtotal'}</dt>
                <dd className="tabular-nums">
                  {formatPrice(quote ? quote.grand_total : subtotal)}
                </dd>
              </div>
            </dl>

            <StoreButton
              to="/checkout"
              fullWidth
              size="lg"
              disabled={Boolean(quote?.has_stock_issue || quote?.maintenance_mode)}
            >
              Proceed to Checkout
            </StoreButton>

            {quote?.maintenance_mode && (
              <p className="text-xs text-center text-semantic-warning">
                Checkout is temporarily paused for store maintenance.
              </p>
            )}

            <p className="flex items-center justify-center gap-1.5 text-xs text-sf-ink-600 pt-1">
              <ShieldCheck className="h-4 w-4 text-forest-800" aria-hidden="true" />
              <span>Small-batch Extrait · Cash on Delivery available across eligible rules</span>
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}
