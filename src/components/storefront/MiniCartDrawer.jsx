import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { getStoragePublicUrl } from '@/lib/supabase';
import { calculateStorefrontQuote } from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { StoreButton } from './StoreButton';

/**
 * Right slide-over Shopping Bag Drawer (DESIGN.md §6.6).
 */
export function MiniCartDrawer() {
  const {
    items,
    totalCount,
    couponCode,
    drawerOpen,
    setDrawerOpen,
    updateQuantity,
    removeItem,
  } = useCart();
  const { shippingRules } = useStoreConfig();

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const clientEstimatedSubtotal = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0,
      ),
    [items],
  );

  const fallbackThreshold = useMemo(() => {
    const activeRule = shippingRules.find((r) => Number(r.free_shipping_threshold || 0) > 0);
    return activeRule ? Number(activeRule.free_shipping_threshold) : null;
  }, [shippingRules]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, setDrawerOpen]);

  useEffect(() => {
    if (!drawerOpen || items.length === 0) {
      setQuote(null);
      return;
    }
    let active = true;
    setQuoteLoading(true);
    calculateStorefrontQuote({
      items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
      couponCode: couponCode || null,
    })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch(() => {
        if (active) setQuote(null);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [drawerOpen, items, couponCode]);

  if (!drawerOpen) return null;

  const subtotal = quote ? Number(quote.subtotal || 0) : clientEstimatedSubtotal;
  const threshold =
    quote?.free_shipping_threshold != null
      ? Number(quote.free_shipping_threshold)
      : fallbackThreshold;
  const remaining =
    quote?.free_shipping_remaining != null
      ? Number(quote.free_shipping_remaining)
      : threshold != null
        ? Math.max(0, threshold - subtotal)
        : null;
  const progressPct =
    threshold && threshold > 0 ? Math.min(100, Math.round((subtotal / threshold) * 100)) : 100;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
    >
      <div
        className="fixed inset-0 bg-forest-900/55 transition-opacity"
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[440px] flex-col bg-cream-50 text-sf-ink-900 shadow-2xl border-l border-cream-300">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cream-300 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-forest-800" aria-hidden="true" />
            <h2 className="font-serif text-2xl font-medium text-sf-ink-900">
              Your Bag ({totalCount})
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close shopping bag"
            onClick={() => setDrawerOpen(false)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-sf-ink-900 hover:bg-cream-200 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Free Shipping Progress Bar */}
        {items.length > 0 && threshold != null && threshold > 0 && (
          <div className="border-b border-cream-300 bg-cream-100 px-6 py-3 space-y-2">
            <div className="flex items-center gap-2 text-xs text-sf-ink-900">
              <Truck className="h-4 w-4 shrink-0 text-forest-800" aria-hidden="true" />
              {remaining > 0 ? (
                <span>
                  Add <strong className="tabular-nums">{formatPrice(remaining)}</strong> more for
                  complimentary delivery
                </span>
              ) : (
                <span className="font-medium text-forest-800">
                  Your order qualifies for complimentary delivery
                </span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream-300">
              <div
                className="h-full rounded-full bg-sf-gold-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12 space-y-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-cream-200 text-forest-800">
                <ShoppingBag className="h-7 w-7" strokeWidth={1.4} />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-2xl text-sf-ink-900">Your shopping bag is empty</p>
                <p className="text-sm text-sf-ink-600 max-w-xs">
                  Explore our Extrait de Parfum flacons, 10 ml travel atomizers, and discovery sets.
                </p>
              </div>
              <StoreButton to="/shop" onClick={() => setDrawerOpen(false)}>
                Explore Fragrances
              </StoreButton>
            </div>
          ) : (
            items.map((item) => {
              const imgUrl = item.image_path
                ? getStoragePublicUrl('product-images', item.image_path)
                : '';
              const quoteLine = quote?.lines?.find((l) => l.variant_id === item.variant_id);
              const unitPrice = quoteLine ? Number(quoteLine.unit_price) : Number(item.unit_price);
              const lineTotal = unitPrice * Number(item.quantity);

              return (
                <div
                  key={item.variant_id}
                  className="flex gap-4 rounded-sm border border-cream-300 bg-white p-3"
                >
                  <Link
                    to={`/products/${item.product_slug}`}
                    onClick={() => setDrawerOpen(false)}
                    className="h-24 w-20 shrink-0 overflow-hidden rounded-xs bg-cream-200"
                  >
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt={item.product_name}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/products/${item.product_slug}`}
                          onClick={() => setDrawerOpen(false)}
                          className="block font-medium text-sm text-sf-ink-900 hover:text-forest-800 truncate"
                        >
                          {item.product_name}
                        </Link>
                        <p className="text-xs text-sf-ink-600 truncate">{item.variant_name}</p>
                        {quoteLine && !quoteLine.stock_ok && (
                          <p className="mt-1 text-xs font-medium text-semantic-error">
                            Only {quoteLine.available_stock} left in stock
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${item.product_name} (${item.variant_name})`}
                        onClick={() => removeItem(item.variant_id)}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sf-ink-400 hover:bg-cream-200 hover:text-semantic-error transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <div className="inline-flex items-center rounded-pill border border-cream-300 bg-cream-50">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.product_name}`}
                          onClick={() => updateQuantity(item.variant_id, item.quantity - 1)}
                          className="inline-flex h-8 w-8 items-center justify-center text-sf-ink-900 hover:bg-cream-200 rounded-l-pill"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.product_name}`}
                          onClick={() => updateQuantity(item.variant_id, item.quantity + 1)}
                          className="inline-flex h-8 w-8 items-center justify-center text-sf-ink-900 hover:bg-cream-200 rounded-r-pill"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="text-sm font-semibold text-sf-ink-900 tabular-nums">
                        {formatPrice(lineTotal)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        {items.length > 0 && (
          <div className="border-t border-cream-300 bg-cream-100 px-6 py-5 space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-sf-ink-600">
                  {quote ? 'Subtotal' : quoteLoading ? 'Calculating quote…' : 'Estimated Subtotal'}
                </span>
                <span className="text-base font-semibold text-sf-ink-900 tabular-nums">
                  {formatPrice(subtotal)}
                </span>
              </div>
              {quote && Number(quote.discount_amount) > 0 && (
                <div className="flex items-center justify-between text-xs text-semantic-success">
                  <span>Offer ({quote.coupon_code})</span>
                  <span className="tabular-nums">−{formatPrice(quote.discount_amount)}</span>
                </div>
              )}
              <p className="text-xs text-sf-ink-400">
                Shipping &amp; state-wise GST calculated in bag and at checkout.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <StoreButton
                to="/cart"
                variant="outline"
                fullWidth
                onClick={() => setDrawerOpen(false)}
              >
                View Bag
              </StoreButton>
              <StoreButton
                to="/checkout"
                variant="primary"
                fullWidth
                disabled={Boolean(quote?.has_stock_issue || quote?.maintenance_mode)}
                onClick={() => setDrawerOpen(false)}
              >
                Checkout
              </StoreButton>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
