import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { fetchPublicCatalogue } from '@/services/storefrontService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { getPriceRangeSummary } from '@/utils/price';
import { ArchFrame } from '@/components/storefront/ArchFrame';
import { HeroScrollFilm } from '@/components/storefront/HeroScrollFilm';
import { StoreButton } from '@/components/storefront/StoreButton';
import { SectionHeader } from '@/components/storefront/SectionHeader';
import { ProductCard } from '@/components/storefront/ProductCard';
import { RouteMeta } from '@/components/storefront/RouteMeta';

const SCENT_TILES = [
  { slug: 'woody-oud', label: 'Woody & Oud', toneClass: 'bg-tile-woody', to: '/scents/woody-oud' },
  { slug: 'fresh-citrus', label: 'Fresh & Citrus', toneClass: 'bg-tile-fresh', to: '/scents/fresh-citrus' },
  { slug: 'amber-spicy', label: 'Amber & Spicy', toneClass: 'bg-tile-amber', to: '/scents/amber-spicy' },
  { slug: 'floral-musky', label: 'Floral & Musky', toneClass: 'bg-tile-floral', to: '/scents/floral-musky' },
  {
    slug: 'discovery-sets',
    label: 'Discovery Sets',
    toneClass: 'bg-forest-800 border border-sf-gold-500/70',
    to: '/collections/discovery-sets',
  },
];

export function HomePage() {
  const { brand, banners, shippingRules, contentSections } = useStoreConfig();
  const [catalogue, setCatalogue] = useState([]);
  const [loadingCatalogue, setLoadingCatalogue] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPublicCatalogue()
      .then((list) => {
        if (active) setCatalogue(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCatalogue(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const heroBanner = banners.find((b) => b.banner_type === 'hero') ?? banners[0] ?? null;
  const heroImageUrl = heroBanner?.desktop_image_path
    ? getStoragePublicUrl('campaign-images', heroBanner.desktop_image_path)
    : null;

  const freeThreshold = shippingRules.find((r) => r.free_shipping_threshold != null)
    ?.free_shipping_threshold;
  const storySection = contentSections.find((s) => s.section_key === 'brand-craftsmanship');

  const featuredProducts = catalogue.filter((p) => p.is_featured).slice(0, 8);
  const collectionList = featuredProducts.length > 0 ? featuredProducts : catalogue.slice(0, 8);
  const discoveryProducts = catalogue.filter((p) =>
    ['discovery_sample_set', 'curated_duo_set'].includes(p.product_type),
  );

  // Use real product imagery on Scent Tiles when matching family products exist
  function getTileImage(slug) {
    const match =
      slug === 'discovery-sets'
        ? catalogue.find((p) => p.product_type === 'discovery_sample_set')
        : catalogue.find((p) => p.scent_family?.slug === slug);
    const img = match?.images?.[0];
    return img ? getStoragePublicUrl('product-images', img.storage_path) : null;
  }

  return (
    <div className="bg-cream-100">
      <RouteMeta
        title="Luxury Editorial Fragrances"
        description={
          brand.description ||
          'Explore Vespera Extrait de Parfum, Eau de Parfum, 10 ml travel atomizers, and discovery sample sets crafted in India.'
        }
      />

      {/* Hero Scroll Film (replaces static hero, falls back to ArchFrame when reduced-motion or WebGL off) */}
      <HeroScrollFilm
        brand={brand}
        heroBanner={heroBanner}
        heroImageUrl={heroImageUrl}
        freeThreshold={freeThreshold}
        spotlightProduct={collectionList[0] ?? null}
        loadingCatalogue={loadingCatalogue}
      />

      {/* Shop by Scent — Five Arches (DESIGN.md §5.2 & Addendum V-3) */}
      <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-14 md:py-20 space-y-10">
        <SectionHeader eyebrow="Shop by Scent" title="Explore the Five Olfactory Worlds" />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-6">
          {SCENT_TILES.map((tile) => {
            const tileImg = getTileImage(tile.slug);
            return (
              <Link
                key={tile.slug}
                to={tile.to}
                className={`group relative overflow-hidden sf-arch-shape aspect-[3/4.2] ${tile.toneClass} shadow-sf-card hover:shadow-sf-card-hover transition-all duration-300`}
              >
                {tileImg && (
                  <img
                    src={tileImg}
                    alt={tile.label}
                    loading="lazy"
                    className="h-full w-full object-cover opacity-80 transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <div className="sf-gradient-tile-scrim absolute inset-0" aria-hidden="true" />
                <div className="absolute inset-x-4 bottom-6 text-center space-y-1.5 text-cream-50">
                  <h3 className="font-serif text-xl sm:text-2xl font-medium text-cream-50">
                    {tile.label}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs text-cream-100/90 group-hover:translate-x-1 transition-transform">
                    Shop Now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured / Signature Collection (4 visible + 5th peek on desktop) */}
      {(loadingCatalogue || collectionList.length > 0) && (
        <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-12 md:py-16 space-y-10">
          <SectionHeader
            eyebrow="Our Signature Collection"
            title="Crafted Fragrances"
            actionLabel="View All"
            actionTo="/shop"
          />

          {loadingCatalogue ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5" aria-busy="true">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="sf-arch-shape aspect-[3/4.3] animate-pulse bg-cream-200" />
              ))}
            </div>
          ) : (
            <div className="flex gap-5 overflow-x-auto pb-4 snap-x snap-mandatory lg:gap-6">
              {collectionList.map((prod) => (
                <div
                  key={prod.id}
                  className="snap-start shrink-0 w-[68%] sm:w-[44%] md:w-[31%] lg:w-[23%]"
                >
                  <ProductCard product={prod} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Discovery & Curated Sets Highlight (hidden if empty) */}
      {discoveryProducts.length > 0 && (
        <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-12 md:py-16 space-y-8">
          <SectionHeader
            eyebrow="Discovery &amp; Gifting"
            title="Test at Home or Gift a Layering Duo"
            actionLabel="Shop Discovery"
            actionTo="/collections/discovery-sets"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {discoveryProducts.slice(0, 2).map((item) => {
              const imgUrl = item.images?.[0]
                ? getStoragePublicUrl('product-images', item.images[0].storage_path)
                : '';
              return (
                <div
                  key={item.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center rounded-md border border-cream-300 bg-cream-50 p-5 shadow-sf-card"
                >
                  <div className="sm:col-span-5">
                    <ArchFrame aspect="aspect-[4/5]">
                      {imgUrl && (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </ArchFrame>
                  </div>
                  <div className="sm:col-span-7 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                      {item.category?.name}
                    </p>
                    <h3 className="font-serif text-2xl font-medium text-sf-ink-900">{item.name}</h3>
                    <p className="text-sm text-sf-ink-600">{item.short_description}</p>
                    <p className="text-base font-semibold text-forest-800 tabular-nums">
                      {getPriceRangeSummary(item.variants).label}
                    </p>
                    <StoreButton to={`/products/${item.slug}`} variant="outline" size="sm">
                      Explore Set
                    </StoreButton>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Brand Story (only rendered when real brand/content data exists) */}
      {(storySection?.body || brand.brand_story) && (
        <section className="bg-cream-200/60 py-14 md:py-20">
          <div className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-7 space-y-4">
              <SectionHeader
                align="left"
                eyebrow="Our Story"
                title={storySection?.title || 'Crafted in Small Botanical Batches'}
              />
              <p className="text-base text-sf-ink-600 max-w-prose leading-relaxed">
                {storySection?.body || brand.brand_story}
              </p>
              <StoreButton to="/pages/about-vespera" variant="primary" size="sm">
                <span>Read Our Story</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </StoreButton>
            </div>
            <div className="md:col-span-5 rounded-md border border-cream-300 bg-cream-50 p-6 space-y-3 text-sm text-sf-ink-600">
              <p className="font-serif text-xl text-sf-ink-900">Vespera Standards</p>
              <ul className="space-y-2">
                <li>• Extrait de Parfum (25%–30% oil blend) &amp; Eau de Parfum (18%–22%)</li>
                <li>• Heavy sculptural glass flacons with 10 ml travel formats</li>
                <li>• 5 × 2 ml Discovery Sample Sets for unhurried skin testing</li>
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
