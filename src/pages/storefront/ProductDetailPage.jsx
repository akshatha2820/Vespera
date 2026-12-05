import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Heart,
  Minus,
  Plus,
  ShoppingBag,
  Star,
  Tag,
  Truck,
  ZoomIn,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useCart } from '@/hooks/useCart';
import { useWishlist } from '@/hooks/useWishlist';
import { useToast } from '@/hooks/useToast';
import { getStoragePublicUrl } from '@/lib/supabase';
import {
  fetchEligibleReviewItem,
  fetchPublicCatalogue,
  fetchPublicOffers,
  fetchPublicProductDetail,
  submitProductReview,
} from '@/services/storefrontService';
import { computeDiscountPercent, formatPrice, getEffectiveVariantPrice } from '@/utils/price';
import { IndianPincodeSchema, ReviewSchema } from '@/lib/schemas';
import { ArchFrame } from '@/components/storefront/ArchFrame';
import { StoreButton } from '@/components/storefront/StoreButton';
import { ProductCard } from '@/components/storefront/ProductCard';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { NotFoundPage } from '@/pages/NotFoundPage';

const RECENT_VIEWED_KEY = 'vespera_recently_viewed_v1';

function recordRecentlyViewed(slug) {
  try {
    const raw = window.localStorage.getItem(RECENT_VIEWED_KEY);
    const prev = raw ? JSON.parse(raw) : [];
    const next = [slug, ...(Array.isArray(prev) ? prev.filter((s) => s !== slug) : [])].slice(
      0,
      6,
    );
    window.localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function ProductDetailPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const { store, shippingRules } = useStoreConfig();
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { pushToast } = useToast();

  const [product, setProduct] = useState(null);
  const [catalogue, setCatalogue] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [openAccordion, setOpenAccordion] = useState('description');
  const [taxDetailsOpen, setTaxDetailsOpen] = useState(false);
  const [pincode, setPincode] = useState('');
  const [pincodeStatus, setPincodeStatus] = useState(null);
  const [recentlyViewedSlugs, setRecentlyViewedSlugs] = useState([]);
  const [eligibleReview, setEligibleReview] = useState(null);
  const [revRating, setRevRating] = useState(5);
  const [revLongevity, setRevLongevity] = useState(5);
  const [revSillage, setRevSillage] = useState(4);
  const [revNoteAccuracy, setRevNoteAccuracy] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revSubmitting, setRevSubmitting] = useState(false);
  const [revSubmittedMsg, setRevSubmittedMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedImageIdx(0);
    setQuantity(1);
    Promise.all([
      fetchPublicProductDetail(slug),
      fetchPublicCatalogue().catch(() => []),
      fetchPublicOffers().catch(() => []),
    ])
      .then(([detail, list, publicOffers]) => {
        if (!active) return;
        setProduct(detail);
        setCatalogue(list);
        setOffers(publicOffers);
        if (detail?.variants?.length) {
          const def = detail.variants.find((v) => v.in_stock) ?? detail.variants[0];
          setSelectedVariantId(def.id);
        }
        if (detail?.slug) {
          recordRecentlyViewed(detail.slug);
          try {
            const raw = window.localStorage.getItem(RECENT_VIEWED_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            setRecentlyViewedSlugs(
              Array.isArray(parsed) ? parsed.filter((s) => s !== detail.slug) : [],
            );
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        if (active) setProduct(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const variants = useMemo(() => product?.variants ?? [], [product]);
  const selectedVariant =
    variants.find((v) => v.id === selectedVariantId) ?? variants[0] ?? null;

  // Variant-specific images when present; otherwise fall back to product images
  const galleryImages = useMemo(() => {
    const all = (product?.images ?? [])
      .slice()
      .sort((a, b) => Number(b.is_main) - Number(a.is_main) || a.display_order - b.display_order);
    if (!selectedVariant) return all;
    const variantSpecific = all.filter((img) => img.variant_id === selectedVariant.id);
    if (variantSpecific.length > 0) {
      const rest = all.filter((img) => img.variant_id !== selectedVariant.id);
      return [...variantSpecific, ...rest];
    }
    return all;
  }, [product, selectedVariant]);

  useEffect(() => {
    setSelectedImageIdx(0);
  }, [selectedVariantId]);

  useEffect(() => {
    if (!user || !product?.id) {
      setEligibleReview(null);
      return;
    }
    let active = true;
    fetchEligibleReviewItem(product.id)
      .then((item) => {
        if (active) setEligibleReview(item);
      })
      .catch(() => {
        if (active) setEligibleReview(null);
      });
    return () => {
      active = false;
    };
  }, [user, product?.id]);

  async function handleSubmitReview(e) {
    e.preventDefault();
    if (!eligibleReview || !product?.id) return;
    const parsed = ReviewSchema.safeParse({
      rating: Number(revRating),
      longevity_rating: Number(revLongevity),
      sillage_rating: Number(revSillage),
      note_accuracy_rating: Number(revNoteAccuracy),
      title: revTitle,
      body: revBody,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check your review fields.', 'error');
      return;
    }
    setRevSubmitting(true);
    try {
      await submitProductReview({
        productId: product.id,
        orderItemId: eligibleReview.order_item_id,
        rating: parsed.data.rating,
        longevity: parsed.data.longevity_rating,
        sillage: parsed.data.sillage_rating,
        noteAccuracy: parsed.data.note_accuracy_rating,
        title: parsed.data.title || '',
        body: parsed.data.body,
      });
      setEligibleReview(null);
      setRevSubmittedMsg('Thank you — your verified review has been submitted for moderation.');
      pushToast('Review submitted for moderation.', 'success');
    } catch (err) {
      pushToast(err.message || 'Unable to submit review.', 'error');
    } finally {
      setRevSubmitting(false);
    }
  }

  if (loading) {
    return (
      <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-12" aria-busy="true">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 sf-arch-shape aspect-[4/5] animate-pulse bg-cream-200" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-8 w-2/3 animate-pulse rounded bg-cream-200" />
            <div className="h-12 w-full animate-pulse rounded bg-cream-200" />
            <div className="h-32 w-full animate-pulse rounded bg-cream-200" />
          </div>
        </div>
      </section>
    );
  }

  if (!product) {
    return <NotFoundPage />;
  }

  const activeImage = galleryImages[selectedImageIdx] ?? galleryImages[0] ?? null;
  const activeImageUrl = activeImage
    ? getStoragePublicUrl('product-images', activeImage.storage_path)
    : '';

  const effectiveUnitPrice = getEffectiveVariantPrice(selectedVariant, quantity);
  const mrp = Number(selectedVariant?.mrp ?? 0);
  const discountPct = computeDiscountPercent(mrp, effectiveUnitPrice);
  const maxQty = Math.max(1, Math.min(20, Number(selectedVariant?.available_stock ?? 0)));
  const inStock = Boolean(selectedVariant?.in_stock);
  const isLowStock =
    inStock &&
    Number(selectedVariant.available_stock) <= Number(selectedVariant.low_stock_threshold ?? 5);
  const wishlisted = isWishlisted(product.id, selectedVariant?.id ?? null);

  const freeThreshold = shippingRules.find((r) => r.free_shipping_threshold != null)
    ?.free_shipping_threshold;

  const taxInfo = product.tax_info;
  const taxConfigured = Boolean(taxInfo?.tax_configured);
  const approvedReviews = product.reviews ?? [];
  const ratingCount = Number(product.rating_summary?.count ?? 0);
  const ratingAvg = Number(product.rating_summary?.average ?? 0);

  const notesByTier = {
    top: (product.scent_notes ?? []).filter((n) => n.tier === 'top'),
    heart: (product.scent_notes ?? []).filter((n) => n.tier === 'heart'),
    base: (product.scent_notes ?? []).filter((n) => n.tier === 'base'),
  };
  const hasNotes =
    notesByTier.top.length > 0 || notesByTier.heart.length > 0 || notesByTier.base.length > 0;

  const relatedProducts = catalogue
    .filter(
      (p) =>
        p.id !== product.id &&
        (p.scent_family?.id === product.scent_family?.id ||
          p.category?.id === product.category?.id),
    )
    .slice(0, 4);

  const recentlyViewed = recentlyViewedSlugs
    .map((s) => catalogue.find((p) => p.slug === s))
    .filter(Boolean)
    .slice(0, 4);

  function handleAddToBag() {
    if (!selectedVariant || !inStock) return;
    addItem(
      {
        variant_id: selectedVariant.id,
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        variant_name: selectedVariant.variant_name,
        unit_price: effectiveUnitPrice,
        mrp,
        image_path: activeImage?.storage_path ?? null,
      },
      quantity,
    );
    pushToast(`${product.name} added to bag.`, 'success');
  }

  function handleCheckPincode(e) {
    e.preventDefault();
    const parsed = IndianPincodeSchema.safeParse(pincode);
    if (!parsed.success) {
      setPincodeStatus({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Enter a valid 6-digit Indian PIN code.',
      });
      return;
    }
    setPincodeStatus({
      ok: true,
      message: store.dispatch_time_text
        ? `PIN ${parsed.data} formatted cleanly. ${store.dispatch_time_text}`
        : `PIN ${parsed.data} validated for Pan-India dispatch.`,
    });
  }

  return (
    <div className="bg-cream-100 pb-24 lg:pb-16">
      <RouteMeta
        title={product.seo_title || product.name}
        description={product.seo_description || product.short_description}
      />

      <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-8 md:py-12">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-sf-ink-600">
          <Link to="/" className="hover:text-forest-800">
            Home
          </Link>
          <span>/</span>
          <Link to="/shop" className="hover:text-forest-800">
            Shop
          </Link>
          {product.category && (
            <>
              <span>/</span>
              <Link to={`/collections/${product.category.slug}`} className="hover:text-forest-800">
                {product.category.name}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="font-medium text-sf-ink-900">{product.name}</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Gallery (~55%) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="relative">
              <ArchFrame goldOutline aspect="aspect-[4/5]">
                {activeImageUrl ? (
                  <img
                    src={activeImageUrl}
                    alt={activeImage?.alt_text || product.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-cream-200 flex items-center justify-center">
                    <span className="font-serif text-3xl text-sf-ink-600">{product.name}</span>
                  </div>
                )}
              </ArchFrame>
              {activeImageUrl && (
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Zoom product image"
                  className="absolute right-4 bottom-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-cream-50/70 bg-cream-50/80 backdrop-blur-md text-sf-ink-900 hover:bg-cream-50"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {galleryImages.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`View image ${idx + 1}`}
                    onClick={() => setSelectedImageIdx(idx)}
                    className={`h-20 w-16 shrink-0 overflow-hidden rounded-sm border-2 transition-all ${
                      idx === selectedImageIdx ? 'border-forest-800' : 'border-cream-300 opacity-75'
                    }`}
                  >
                    <img
                      src={getStoragePublicUrl('product-images', img.storage_path)}
                      alt={img.alt_text || `${product.name} view ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Buy Box (~45%, Sticky on Desktop) */}
          <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-6">
            <div className="space-y-2 border-b border-cream-300 pb-5">
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-sf-gold-700">
                {[product.scent_family?.name, product.concentration].filter(Boolean).join(' · ') ||
                  product.category?.name}
              </p>
              <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">
                {product.name}
              </h1>
              {product.short_description && (
                <p className="text-base text-sf-ink-600">{product.short_description}</p>
              )}
              {ratingCount > 0 && (
                <a
                  href="#reviews-section"
                  className="inline-flex items-center gap-1.5 text-sm text-sf-ink-900 pt-1"
                >
                  <Star className="h-4 w-4 fill-sf-gold-500 text-sf-gold-500" />
                  <span className="font-semibold tabular-nums">{ratingAvg}</span>
                  <span className="text-sf-ink-600">({ratingCount} verified reviews)</span>
                </a>
              )}
            </div>

            {/* Price & Conditional GST */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-semibold text-sf-ink-900 tabular-nums">
                  {formatPrice(effectiveUnitPrice)}
                </span>
                {mrp > effectiveUnitPrice && (
                  <>
                    <span className="text-base text-sf-ink-400 line-through tabular-nums">
                      {formatPrice(mrp)}
                    </span>
                    <span className="rounded-pill bg-blush-300 px-2.5 py-0.5 text-xs font-semibold text-sf-ink-900">
                      Save {discountPct}%
                    </span>
                  </>
                )}
              </div>

              {taxConfigured && (
                <div className="text-xs text-sf-ink-600 space-y-1">
                  <button
                    type="button"
                    onClick={() => setTaxDetailsOpen((v) => !v)}
                    className="inline-flex items-center gap-1 underline hover:text-forest-800"
                  >
                    <span>
                      {taxInfo.is_tax_inclusive
                        ? 'Inclusive of all taxes (GST)'
                        : 'GST applied at checkout'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {taxDetailsOpen && (
                    <p className="rounded-sm border border-cream-300 bg-cream-50 p-2.5">
                      {taxInfo.category_name} {taxInfo.hsn_code ? `(HSN ${taxInfo.hsn_code})` : ''}:{' '}
                      CGST {taxInfo.cgst_rate}% + SGST {taxInfo.sgst_rate}% (intra-state) or IGST{' '}
                      {taxInfo.igst_rate}% (inter-state), determined from delivery state at checkout.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Generic Variant Selector (volume / concentration / label — zero color attribute) */}
            {variants.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-ink-600">
                  Select Size / Edition
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {variants.map((v) => {
                    const active = v.id === selectedVariant?.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          setQuantity(1);
                        }}
                        className={`rounded-pill border px-4 py-2 text-sm font-medium transition-all ${
                          active
                            ? 'border-forest-800 bg-forest-800 text-cream-50'
                            : 'border-cream-300 bg-cream-50 text-sf-ink-900 hover:border-forest-800'
                        } ${!v.in_stock ? 'opacity-55' : ''}`}
                      >
                        {v.variant_name}
                        {!v.in_stock ? ' (Sold Out)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Configured Volume-Pricing Tiers (only shown when configured) */}
            {selectedVariant?.tiers?.length > 0 && (
              <div className="rounded-sm border border-cream-300 bg-cream-50 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold uppercase tracking-wider text-sf-gold-700">
                  Volume Savings
                </p>
                <div className="flex flex-wrap gap-3">
                  {selectedVariant.tiers.map((tier) => (
                    <span key={tier.min_quantity} className="text-sf-ink-900">
                      Buy {tier.min_quantity}+ → <strong>{formatPrice(tier.unit_price)}</strong> each
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Real Stock Status */}
            <div className="text-sm">
              {!inStock ? (
                <p className="font-medium text-semantic-error">Currently out of stock</p>
              ) : isLowStock ? (
                <p className="font-medium text-semantic-warning">
                  Low stock — only {selectedVariant.available_stock} left
                </p>
              ) : (
                <p className="inline-flex items-center gap-1.5 font-medium text-semantic-success">
                  <Check className="h-4 w-4" /> In stock &amp; ready to dispatch
                </p>
              )}
            </div>

            {/* Quantity + Add to Bag + Wishlist */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex h-[52px] items-center rounded-pill border border-cream-300 bg-cream-50 px-2">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={!inStock || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sf-ink-900 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={!inStock || quantity >= maxQty}
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sf-ink-900 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <StoreButton
                variant="primary"
                disabled={!inStock}
                onClick={handleAddToBag}
                className="flex-1 min-w-[200px]"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span>{inStock ? 'Add to Bag' : 'Sold Out'}</span>
              </StoreButton>

              <button
                type="button"
                aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                aria-pressed={wishlisted}
                onClick={() =>
                  void toggleWishlist({
                    product_id: product.id,
                    variant_id: selectedVariant?.id ?? null,
                  })
                }
                className="inline-flex h-[52px] w-[52px] items-center justify-center rounded-full border border-cream-300 bg-cream-50 text-sf-ink-900 hover:border-forest-800"
              >
                <Heart
                  className={`h-5 w-5 ${wishlisted ? 'fill-blush-500 text-blush-500' : ''}`}
                />
              </button>
            </div>

            {/* Public Offers Panel */}
            {offers.length > 0 && (
              <div className="rounded-md border border-sf-gold-500/40 bg-cream-50 p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" /> Available Offers
                </p>
                <ul className="space-y-1.5 text-xs text-sf-ink-900">
                  {offers.map((offer) => (
                    <li key={offer.id}>
                      Code <strong className="font-mono text-forest-800">{offer.code}</strong>:{' '}
                      {offer.description ||
                        (offer.discount_type === 'percentage'
                          ? `${offer.discount_value}% off`
                          : `${formatPrice(offer.discount_value)} off`)}{' '}
                      {Number(offer.minimum_order_amount) > 0 &&
                        `(min ${formatPrice(offer.minimum_order_amount)})`}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Shipping Note & PIN Format Checker */}
            <div className="rounded-md border border-cream-300 bg-cream-50 p-4 space-y-3 text-xs text-sf-ink-600">
              <div className="flex items-start gap-2.5">
                <Truck className="h-4 w-4 shrink-0 text-forest-800 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  {freeThreshold != null && (
                    <p className="text-sf-ink-900 font-medium">
                      Free Pan-India shipping on orders above {formatPrice(freeThreshold)}.
                    </p>
                  )}
                  {store.dispatch_time_text && <p>{store.dispatch_time_text}</p>}
                </div>
              </div>
              <form onSubmit={handleCheckPincode} className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  aria-label="Delivery PIN code"
                  placeholder="Enter 6-digit PIN"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="h-9 flex-1 rounded-sm border border-cream-300 bg-white px-3 text-xs text-sf-ink-900"
                />
                <button
                  type="submit"
                  className="h-9 rounded-sm border border-forest-800 px-3 text-xs font-medium text-forest-800 hover:bg-forest-800 hover:text-cream-50"
                >
                  Validate PIN
                </button>
              </form>
              {pincodeStatus && (
                <p className={pincodeStatus.ok ? 'text-semantic-success' : 'text-semantic-error'}>
                  {pincodeStatus.message}
                </p>
              )}
            </div>

            {/* Olfactory Note Pyramid */}
            {hasNotes && (
              <div className="rounded-md border border-cream-300 bg-cream-50 p-5 space-y-4">
                <h2 className="font-serif text-2xl font-medium text-sf-ink-900">
                  Olfactory Note Pyramid
                </h2>
                <div className="space-y-3">
                  {['top', 'heart', 'base'].map((tier) =>
                    notesByTier[tier].length > 0 ? (
                      <div key={tier} className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
                          {tier} Notes
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {notesByTier[tier].map((n) => (
                            <span
                              key={`${tier}-${n.id}`}
                              className="rounded-pill border border-cream-300 bg-cream-200/70 px-3 py-1 text-xs text-sf-ink-900"
                            >
                              {n.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null,
                  )}
                </div>
              </div>
            )}

            {/* Accordions */}
            <div className="divide-y divide-cream-300 border-y border-cream-300">
              {[
                { key: 'description', title: 'Description & Character', body: product.description },
                {
                  key: 'ingredients',
                  title: 'Ingredients & Allergens',
                  body: product.ingredients_info,
                },
                { key: 'usage', title: 'How to Wear', body: product.usage_info },
              ]
                .filter((sec) => Boolean(sec.body))
                .map((sec) => {
                  const isOpen = openAccordion === sec.key;
                  return (
                    <div key={sec.key}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenAccordion(isOpen ? '' : sec.key)}
                        className="flex w-full items-center justify-between py-4 text-left font-serif text-xl text-sf-ink-900"
                      >
                        <span>{sec.title}</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {isOpen && (
                        <div className="pb-4 text-sm text-sf-ink-600 leading-relaxed whitespace-pre-line">
                          {sec.body}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Approved Customer Reviews */}
        <section id="reviews-section" className="mt-16 border-t border-cream-300 pt-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-sf-gold-700">
                Verified Impressions
              </p>
              <h2 className="font-serif text-3xl font-medium text-sf-ink-900">Customer Reviews</h2>
            </div>
            {ratingCount > 0 && (
              <p className="text-sm font-medium text-sf-ink-900">
                {ratingAvg} out of 5 ({ratingCount} reviews)
              </p>
            )}
          </div>

          {approvedReviews.length === 0 ? (
            <p className="rounded-md border border-cream-300 bg-cream-50 p-6 text-sm text-sf-ink-600">
              No verified reviews published yet for {product.name}.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {approvedReviews.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-md border border-cream-300 bg-cream-50 p-5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-sf-ink-900">{rev.reviewer_name}</span>
                    {rev.is_verified_buyer && (
                      <span className="rounded-pill bg-forest-800 px-2.5 py-0.5 text-[10px] text-cream-50">
                        Verified Buyer
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-sf-gold-700">{rev.rating} / 5</p>
                  {(rev.longevity_rating || rev.sillage_rating || rev.note_accuracy_rating) && (
                    <p className="text-[11px] text-sf-ink-400">
                      {rev.longevity_rating ? `Longevity ${rev.longevity_rating}/5` : ''}
                      {rev.sillage_rating ? ` · Sillage ${rev.sillage_rating}/5` : ''}
                      {rev.note_accuracy_rating ? ` · Notes ${rev.note_accuracy_rating}/5` : ''}
                    </p>
                  )}
                  {rev.title && <h3 className="font-serif text-xl text-sf-ink-900">{rev.title}</h3>}
                  <p className="text-sm text-sf-ink-600">{rev.body}</p>
                </article>
              ))}
            </div>
          )}

          {revSubmittedMsg && (
            <p className="rounded-sm border border-semantic-success/40 bg-cream-50 p-4 text-sm text-semantic-success">
              {revSubmittedMsg}
            </p>
          )}

          {eligibleReview && (
            <form
              onSubmit={handleSubmitReview}
              className="rounded-md border border-cream-300 bg-cream-50 p-6 space-y-4"
              noValidate
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                  Verified Delivered Purchase ({eligibleReview.order_number})
                </p>
                <h3 className="font-serif text-2xl text-sf-ink-900">Share Your Impression</h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-sf-ink-900">Overall Rating</span>
                  <select
                    value={revRating}
                    onChange={(e) => setRevRating(Number(e.target.value))}
                    className="h-10 w-full rounded-sm border border-cream-300 bg-white px-2"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-sf-ink-900">Longevity</span>
                  <select
                    value={revLongevity}
                    onChange={(e) => setRevLongevity(Number(e.target.value))}
                    className="h-10 w-full rounded-sm border border-cream-300 bg-white px-2"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-sf-ink-900">Sillage</span>
                  <select
                    value={revSillage}
                    onChange={(e) => setRevSillage(Number(e.target.value))}
                    className="h-10 w-full rounded-sm border border-cream-300 bg-white px-2"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-sf-ink-900">Note Accuracy</span>
                  <select
                    value={revNoteAccuracy}
                    onChange={(e) => setRevNoteAccuracy(Number(e.target.value))}
                    className="h-10 w-full rounded-sm border border-cream-300 bg-white px-2"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                </label>
              </div>

              <input
                type="text"
                placeholder="Headline (optional)"
                value={revTitle}
                onChange={(e) => setRevTitle(e.target.value)}
                className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm"
              />
              <textarea
                rows={3}
                required
                placeholder="Describe opening notes, wear longevity, and projection (minimum 10 characters)..."
                value={revBody}
                onChange={(e) => setRevBody(e.target.value)}
                className="w-full rounded-sm border border-cream-300 bg-white p-3 text-sm"
              />
              <StoreButton type="submit" variant="primary" size="sm" loading={revSubmitting}>
                Submit Review for Moderation
              </StoreButton>
            </form>
          )}
        </section>

        {/* Related Fragrances */}
        {relatedProducts.length > 0 && (
          <section className="mt-16 space-y-8">
            <h2 className="font-serif text-3xl font-medium text-sf-ink-900">Pairs Well With</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {relatedProducts.map((rel) => (
                <ProductCard key={rel.id} product={rel} />
              ))}
            </div>
          </section>
        )}

        {/* Recently Viewed */}
        {recentlyViewed.length > 0 && (
          <section className="mt-16 space-y-8">
            <h2 className="font-serif text-3xl font-medium text-sf-ink-900">Recently Viewed</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {recentlyViewed.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </section>

      {/* Mobile Sticky Bottom Buy Bar (DESIGN.md §12.2) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-cream-50/95 backdrop-blur-md px-4 py-3 lg:hidden shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs text-sf-ink-600">{selectedVariant?.variant_name}</p>
            <p className="text-base font-semibold text-sf-ink-900 tabular-nums">
              {formatPrice(effectiveUnitPrice)}
            </p>
          </div>
          <StoreButton variant="primary" size="sm" disabled={!inStock} onClick={handleAddToBag}>
            {inStock ? 'Add to Bag' : 'Sold Out'}
          </StoreButton>
        </div>
      </div>

      {/* Image Zoom Lightbox */}
      {zoomOpen && activeImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-forest-900/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed product image"
          onClick={() => setZoomOpen(false)}
        >
          <img
            src={activeImageUrl}
            alt={activeImage?.alt_text || product.name}
            className="max-h-[90dvh] max-w-full rounded-md object-contain"
          />
        </div>
      )}
    </div>
  );
}
