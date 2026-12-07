import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Package, RotateCcw } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { useToast } from '@/hooks/useToast';
import { fetchCustomerOrders, fetchPublicCatalogue } from '@/services/storefrontService';
import { formatPrice } from '@/utils/price';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

const STATUS_BADGE = {
  pending_payment: 'bg-cream-200 text-sf-gold-700',
  payment_failed: 'bg-cream-200 text-semantic-error',
  pending: 'bg-cream-200 text-sf-ink-900',
  confirmed: 'bg-forest-800 text-cream-50',
  packed: 'bg-forest-600 text-cream-50',
  shipped: 'bg-sf-info text-cream-50',
  delivered: 'bg-semantic-success text-cream-50',
  cancelled: 'bg-cream-200 text-semantic-error',
  returned: 'bg-cream-200 text-semantic-warning',
  refunded: 'bg-cream-200 text-sf-ink-900',
};

/**
 * Signed-in Customer Order History page (/account/orders).
 */
export function AccountOrdersPage() {
  const { addItem } = useCart();
  const { pushToast } = useToast();

  const [orders, setOrders] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([fetchCustomerOrders(), fetchPublicCatalogue()])
      .then(([ordList, catList]) => {
        if (!active) return;
        setOrders(ordList);
        setCatalogue(catList);
      })
      .catch((err) => {
        if (active) pushToast(err.message || 'Unable to load order history.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pushToast]);

  function handleReorder(order) {
    let added = 0;
    const byVariant = new Map();
    for (const prod of catalogue) {
      for (const v of prod.variants ?? []) {
        byVariant.set(v.id, { product: prod, variant: v });
      }
    }

    for (const line of order.order_items ?? []) {
      const match = line.variant_id ? byVariant.get(line.variant_id) : null;
      if (match && match.variant.in_stock) {
        addItem(
          {
            variant_id: match.variant.id,
            product_id: match.product.id,
            product_name: match.product.name,
            product_slug: match.product.slug,
            variant_name: match.variant.variant_name,
            unit_price: Number(match.variant.selling_price),
            mrp: Number(match.variant.mrp),
            image_path: match.product.images?.[0]?.storage_path ?? null,
          },
          line.quantity,
          { openDrawer: true },
        );
        added += 1;
      }
    }

    if (added === 0) {
      pushToast('None of the items from this order are currently in stock.', 'error');
    } else {
      pushToast(`Added ${added} item(s) back to your shopping bag.`, 'success');
    }
  }

  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
      <RouteMeta title="Order History" noindex />

      <div className="border-b border-cream-300 pb-4">
        <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Your Orders</h1>
        <p className="text-sm text-sf-ink-600">
          Review order status, delivery details, and reorder past selections.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 rounded-sm bg-cream-200 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-sm border border-cream-300 bg-white p-8 text-center space-y-3">
          <Package className="h-8 w-8 mx-auto text-sf-gold-700" strokeWidth={1.5} />
          <p className="text-sm text-sf-ink-600">You have not placed any Vespera orders yet.</p>
          <StoreButton to="/shop" size="sm">
            Explore Collection
          </StoreButton>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article
              key={order.id}
              className="rounded-sm border border-cream-300 bg-white p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-200 pb-3">
                <div>
                  <p className="font-mono text-sm font-semibold text-sf-ink-900">
                    {order.order_number}
                  </p>
                  <p className="text-xs text-sf-ink-600">
                    Placed on {new Date(order.placed_at).toLocaleDateString('en-IN')} ·{' '}
                    <span className="uppercase">{order.payment_method || 'cod'}</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-pill px-3 py-1 text-xs font-semibold capitalize ${
                      STATUS_BADGE[order.order_status] || 'bg-cream-200 text-sf-ink-900'
                    }`}
                  >
                    {String(order.order_status || '').replace(/_/g, ' ')}
                  </span>
                  <span className="text-base font-semibold text-sf-ink-900 tabular-nums">
                    {formatPrice(order.total_amount)}
                  </span>
                </div>
              </div>

              {['pending_payment', 'payment_failed'].includes(order.order_status) &&
                (!order.reservation_expires_at ||
                  Date.parse(order.reservation_expires_at) > Date.now()) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-sf-gold-400 bg-cream-50 px-3 py-2 text-xs">
                    <span className="text-sf-ink-900 font-medium">
                      {order.order_status === 'payment_failed'
                        ? 'Payment attempt was not completed — your reservation hold is still active.'
                        : 'Awaiting online payment confirmation.'}
                    </span>
                    <Link
                      to={`/account/orders/${order.order_number}`}
                      className="font-semibold text-forest-800 underline"
                    >
                      Resume Payment →
                    </Link>
                  </div>
                )}

              <ul className="space-y-1.5 text-sm text-sf-ink-600">
                {(order.order_items ?? []).map((item) => (
                  <li key={item.id} className="flex justify-between gap-4">
                    <span>
                      {item.product_name_snapshot} ({item.variant_name_snapshot}) × {item.quantity}
                    </span>
                    <span className="tabular-nums font-medium text-sf-ink-900">
                      {formatPrice(item.line_total)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => handleReorder(order)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-800 hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reorder</span>
                </button>
                <Link
                  to={`/account/orders/${order.order_number}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-forest-800 hover:underline"
                >
                  <span>View Details &amp; Timeline</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
