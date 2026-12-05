import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Star } from 'lucide-react';
import { getStoragePublicUrl } from '@/lib/supabase';
import { useCart } from '@/hooks/useCart';
import { useWishlist } from '@/hooks/useWishlist';
import { useToast } from '@/hooks/useToast';
import { computeDiscountPercent, formatPrice, getPriceRangeSummary } from '@/utils/price';

const FAMILY_STAGE_TINT = {
  'floral-musky': 'bg-tile-floral/35',
  'woody-oud': 'bg-tile-woody/35',
  'amber-spicy': 'bg-tile-amber/35',
  'fresh-citrus': 'bg-tile-fresh/35',
};

/**
 * Arch-topped Vespera Product Card (DESIGN.md §7.1–§7.4).
 */
export function ProductCard({ product }) {
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { pushToast } = useToast();

  const variants = product?.variants ?? [];
  const defaultVariant = variants.find((v) => v.in_stock) ?? variants[0] ?? null;
  const anyInStock = variants.some((v) => v.in_stock);
  const allLowStock =
    anyInStock &&
    variants.every((v) => !v.in_stock || v.available_stock <= (v.low_stock_threshold ?? 5));

  const images = (product?.images ?? [])
    .slice()
    .sort((a, b) => Number(b.is_main) - Number(a.is_main) || a.display_order - b.display_order);
  const primaryImage = images[0];
  const secondaryImage = images[1];
  const primaryUrl = primaryImage
    ? getStoragePublicUrl('product-images', primaryImage.storage_path)
    : '';
  const secondaryUrl = secondaryImage
    ? getStoragePublicUrl('product-images', secondaryImage.storage_path)
    : '';

  const priceSummary = getPriceRangeSummary(variants);
  const discountPct = defaultVariant
    ? computeDiscountPercent(defaultVariant.mrp, defaultVariant.selling_price)
    : 0;
  const wishlisted = isWishlisted(product.id);

  const stageTint = FAMILY_STAGE_TINT[product.scent_family?.slug] ?? 'bg-cream-200/70';
  const descriptor = [product.scent_family?.name, product.concentration || product.category?.name]
    .filter(Boolean)
    .join(' · ');

  const ratingCount = Number(product.rating_summary?.count ?? 0);
  const ratingAvg = Number(product.rating_summary?.average ?? 0);

  function handleQuickAdd(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!defaultVariant || !defaultVariant.in_stock) return;
    addItem({
      variant_id: defaultVariant.id,
      product_id: product.id,
      product_name: product.name,
      product_slug: product.slug,
      variant_name: defaultVariant.variant_name,
      unit_price: Number(defaultVariant.selling_price),
      mrp: Number(defaultVariant.mrp),
      image_path: primaryImage?.storage_path ?? null,
    });
    pushToast(`${product.name} (${defaultVariant.variant_name}) added to bag.`, 'success');
  }

  function handleWishlist(e) {
    e.preventDefault();
    e.stopPropagation();
    void toggleWishlist({
      product_id: product.id,
      variant_id: defaultVariant?.id ?? null,
    });
  }

  return (
    <article className="group relative flex flex-col overflow-hidden sf-arch-shape border border-cream-300/70 bg-cream-50 shadow-sf-card transition-all duration-300 hover:-translate-y-1.5 hover:shadow-sf-card-hover">
      {/* Stage Image Area */}
      <div className={`relative aspect-[4/5] w-full overflow-hidden ${stageTint}`}>
        <Link to={`/products/${product.slug}`} className="block h-full w-full">
          {primaryUrl ? (
            <>
              <img
                src={primaryUrl}
                alt={primaryImage?.alt_text || product.name}
                loading="lazy"
                className={`h-full w-full object-cover transition-all duration-500 group-hover:scale-105 ${
                  !anyInStock ? 'saturate-50 opacity-85' : ''
                } ${secondaryUrl ? 'group-hover:opacity-0' : ''}`}
              />
              {secondaryUrl && (
                <img
                  src={secondaryUrl}
                  alt={secondaryImage?.alt_text || `${product.name} alternate view`}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />
              )}
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6 text-center">
              <span className="font-serif text-xl text-sf-ink-600">{product.name}</span>
            </div>
          )}
        </Link>

        {/* Bottom-left Status Badge (positioned along flat image base, clear of arch curve) */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5">
          {!anyInStock ? (
            <span className="rounded-pill bg-cream-100/95 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-semantic-error shadow-sm">
              Sold Out
            </span>
          ) : allLowStock ? (
            <span className="rounded-pill bg-cream-100/95 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-semantic-warning shadow-sm">
              Low Stock
            </span>
          ) : discountPct > 0 ? (
            <span className="rounded-pill bg-blush-300 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-sf-ink-900 shadow-sm">
              {discountPct}% Off
            </span>
          ) : product.is_featured ? (
            <span className="rounded-pill bg-forest-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cream-50 shadow-sm">
              Signature
            </span>
          ) : null}
        </div>

        {/* Desktop Hover Quick-Add Pill */}
        {anyInStock && (
          <button
            type="button"
            onClick={handleQuickAdd}
            className="hidden md:flex absolute right-3 bottom-3 h-9 items-center justify-center gap-1.5 rounded-pill bg-forest-800/95 px-3.5 text-xs font-medium text-cream-50 opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 hover:bg-forest-600 shadow-sm"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add {defaultVariant?.volume_ml ? `${defaultVariant.volume_ml}ml` : 'to Bag'}</span>
          </button>
        )}
      </div>

      {/* Label Panel */}
      <div className="flex flex-1 flex-col justify-between p-3 sm:p-5 text-center space-y-2.5 sm:space-y-3">
        <div className="space-y-1">
          <Link
            to={`/products/${product.slug}`}
            className="block font-sans text-sm sm:text-base font-medium text-sf-ink-900 hover:text-forest-600 transition-colors line-clamp-1"
          >
            {product.name}
          </Link>
          {descriptor && (
            <p className="text-[11px] sm:text-xs text-sf-ink-600 line-clamp-1">{descriptor}</p>
          )}
          {ratingCount > 0 && (
            <p className="inline-flex items-center justify-center gap-1 text-xs text-sf-ink-600 pt-0.5">
              <Star className="h-3.5 w-3.5 fill-sf-gold-500 text-sf-gold-500" aria-hidden="true" />
              <span className="tabular-nums font-medium text-sf-ink-900">{ratingAvg}</span>
              <span>({ratingCount})</span>
            </p>
          )}
        </div>

        <div className="space-y-2.5 border-t border-cream-300/60 pt-2.5 sm:pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-left min-w-0">
              <p className="text-sm sm:text-base font-semibold text-sf-ink-900 tabular-nums">
                {priceSummary.label}
              </p>
              {defaultVariant &&
                variants.length === 1 &&
                Number(defaultVariant.mrp) > Number(defaultVariant.selling_price) && (
                  <p className="text-[11px] sm:text-xs text-sf-ink-400 line-through tabular-nums">
                    {formatPrice(defaultVariant.mrp)}
                  </p>
                )}
            </div>

            <button
              type="button"
              onClick={handleWishlist}
              aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
              aria-pressed={wishlisted}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cream-300 bg-cream-100/70 text-sf-ink-900 hover:border-forest-800 hover:bg-cream-200 transition-colors"
            >
              <Heart
                className={`h-4 w-4 ${wishlisted ? 'fill-blush-500 text-blush-500' : ''}`}
                strokeWidth={1.6}
              />
            </button>
          </div>

          {anyInStock ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleQuickAdd}
                aria-label={`Add ${product.name} (${defaultVariant?.variant_name || ''}) to bag`}
                className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-pill bg-forest-800 px-3 text-xs font-medium text-cream-50 hover:bg-forest-600 transition-colors whitespace-nowrap"
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <span>Add to Bag</span>
              </button>
              {variants.length > 1 && (
                <Link
                  to={`/products/${product.slug}`}
                  aria-label={`Select size for ${product.name}`}
                  className="inline-flex h-9 items-center rounded-pill border border-forest-800 px-2.5 text-[11px] font-medium text-forest-800 hover:bg-forest-800 hover:text-cream-50 transition-colors whitespace-nowrap"
                >
                  Sizes
                </Link>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center h-9 rounded-pill bg-cream-200/70 text-xs font-medium text-sf-ink-400">
              Sold Out
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
