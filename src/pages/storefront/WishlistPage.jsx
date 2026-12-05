import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useWishlist } from '@/hooks/useWishlist';
import { useCart } from '@/hooks/useCart';
import { fetchPublicCatalogue } from '@/services/storefrontService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { formatPrice, getPriceRangeSummary } from '@/utils/price';
import { ArchFrame } from '@/components/storefront/ArchFrame';
import { StoreButton } from '@/components/storefront/StoreButton';
import { RouteMeta } from '@/components/storefront/RouteMeta';

/**
 * Saved Wishlist page (/wishlist) with guest/account merge support & Move to Bag.
 */
export function WishlistPage() {
  const { user } = useAuth();
  const { items: wishlistItems, toggleWishlist, syncing } = useWishlist();
  const { addItem } = useCart();

  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPublicCatalogue()
      .then((list) => {
        if (active) setCatalogue(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const enriched = useMemo(() => {
    const byId = new Map(catalogue.map((p) => [p.id, p]));
    return wishlistItems
      .map((entry) => {
        const product = byId.get(entry.product_id);
        if (!product) return null;
        const chosenVariant =
          (entry.variant_id &&
            product.variants?.find((v) => v.id === entry.variant_id)) ||
          product.variants?.find((v) => v.in_stock) ||
          product.variants?.[0] ||
          null;
        return {
          ...entry,
          product,
          variant: chosenVariant,
        };
      })
      .filter(Boolean);
  }, [wishlistItems, catalogue]);

  async function handleMoveToBag(entry) {
    const { product, variant } = entry;
    if (!variant || !variant.in_stock) return;
    const primaryImage = product.images?.[0] ?? null;
    addItem({
      variant_id: variant.id,
      product_id: product.id,
      product_name: product.name,
      product_slug: product.slug,
      variant_name: variant.variant_name,
      unit_price: Number(variant.selling_price),
      mrp: Number(variant.mrp),
      image_path: primaryImage?.storage_path ?? null,
    });
    await toggleWishlist({
      product_id: entry.product_id,
      variant_id: entry.variant_id ?? null,
    });
  }

  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-10 md:py-14 space-y-8">
      <RouteMeta title="Saved Wishlist" description="Your saved Vespera fragrance selections." noindex />

      <div className="border-b border-cream-300 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
            Personal Curation
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
            Saved Wishlist
          </h1>
        </div>
        {!user && (
          <Link
            to="/sign-in"
            className="text-sm font-medium text-forest-800 hover:underline"
          >
            Sign in to sync across devices →
          </Link>
        )}
      </div>

      {!user && wishlistItems.length > 0 && (
        <div className="rounded-sm border border-sf-gold-400/70 bg-cream-50 px-4 py-3 text-xs text-sf-ink-600">
          Your wishlist is saved in this browser. Sign in with Email OTP to merge these scents into your Vespera account.
        </div>
      )}

      {loading || syncing ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="aspect-[3/4] sf-arch-shape bg-cream-200 animate-pulse" />
          ))}
        </div>
      ) : enriched.length === 0 ? (
        <div className="rounded-md border border-cream-300 bg-cream-50 p-12 text-center space-y-4">
          <Heart className="h-9 w-9 mx-auto text-sf-gold-700" strokeWidth={1.4} />
          <p className="font-serif text-3xl text-sf-ink-900">No saved fragrances yet</p>
          <p className="text-sm text-sf-ink-600 max-w-md mx-auto">
            Tap the heart on any Vespera flacon or discovery set to curate your scent wardrobe.
          </p>
          <StoreButton to="/shop">Explore Fragrances</StoreButton>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {enriched.map((entry) => {
            const { product, variant } = entry;
            const img = product.images?.[0];
            const imgUrl = img ? getStoragePublicUrl('product-images', img.storage_path) : '';
            const priceSummary = getPriceRangeSummary(product.variants);

            return (
              <article
                key={`${entry.product_id}-${entry.variant_id || 'default'}`}
                className="flex flex-col overflow-hidden sf-arch-shape border border-cream-300 bg-cream-50 shadow-sf-card"
              >
                <Link to={`/products/${product.slug}`} className="block">
                  <ArchFrame aspect="aspect-[4/5]" className="bg-cream-200">
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt={img?.alt_text || product.name}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </ArchFrame>
                </Link>
                <div className="flex flex-1 flex-col justify-between p-4 text-center space-y-3">
                  <div>
                    <Link
                      to={`/products/${product.slug}`}
                      className="font-serif text-xl font-medium text-sf-ink-900 hover:text-forest-800"
                    >
                      {product.name}
                    </Link>
                    <p className="text-xs text-sf-ink-600 mt-0.5">
                      {variant?.variant_name || product.scent_family?.name}
                    </p>
                    <p className="text-sm font-semibold text-sf-ink-900 tabular-nums mt-1">
                      {variant ? formatPrice(variant.selling_price) : priceSummary.label}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-cream-300/60">
                    <StoreButton
                      variant="primary"
                      size="sm"
                      fullWidth
                      disabled={!variant?.in_stock}
                      onClick={() => handleMoveToBag(entry)}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{variant?.in_stock ? 'Move to Bag' : 'Sold Out'}</span>
                    </StoreButton>
                    <button
                      type="button"
                      aria-label={`Remove ${product.name} from wishlist`}
                      onClick={() =>
                        toggleWishlist({
                          product_id: entry.product_id,
                          variant_id: entry.variant_id ?? null,
                        })
                      }
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cream-300 text-sf-ink-600 hover:text-semantic-error hover:border-semantic-error"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
