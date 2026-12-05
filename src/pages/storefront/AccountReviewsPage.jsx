import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { fetchCustomerReviews } from '@/services/storefrontService';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

/**
 * Signed-in Customer Submitted Reviews page (/account/reviews).
 */
export function AccountReviewsPage() {
  const { pushToast } = useToast();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCustomerReviews()
      .then((list) => {
        if (active) setReviews(list);
      })
      .catch((err) => {
        if (active) pushToast(err.message || 'Unable to load reviews.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pushToast]);

  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
      <RouteMeta title="My Reviews" noindex />

      <div className="border-b border-cream-300 pb-4">
        <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Your Reviews</h1>
        <p className="text-sm text-sf-ink-600">
          Verified-buyer reviews appear on product pages after editorial approval.
        </p>
      </div>

      {loading ? (
        <div className="h-28 rounded-sm bg-cream-200 animate-pulse" />
      ) : reviews.length === 0 ? (
        <div className="rounded-sm border border-cream-300 bg-white p-8 text-center space-y-3">
          <Star className="h-8 w-8 mx-auto text-sf-gold-700" strokeWidth={1.5} />
          <p className="text-sm text-sf-ink-600">
            You have not submitted any fragrance reviews yet. Once an order is delivered, you can
            review your creation directly from its product page or order details.
          </p>
          <StoreButton to="/account/orders" variant="outline" size="sm">
            View Orders
          </StoreButton>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <article key={rev.id} className="rounded-sm border border-cream-300 bg-white p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={`/products/${rev.product?.slug || ''}`}
                  className="font-serif text-xl font-medium text-sf-ink-900 hover:underline"
                >
                  {rev.product?.name || 'Fragrance'}
                </Link>
                <span className="rounded-pill bg-cream-200 px-3 py-0.5 text-xs font-semibold capitalize text-sf-ink-900">
                  {rev.status}
                </span>
              </div>
              <p className="text-xs font-semibold text-sf-gold-700">
                Rating: {rev.rating}/5
                {rev.longevity_rating ? ` · Longevity: ${rev.longevity_rating}/5` : ''}
                {rev.sillage_rating ? ` · Sillage: ${rev.sillage_rating}/5` : ''}
              </p>
              {rev.title && <p className="text-sm font-medium text-sf-ink-900">{rev.title}</p>}
              <p className="text-sm text-sf-ink-600">{rev.body}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
