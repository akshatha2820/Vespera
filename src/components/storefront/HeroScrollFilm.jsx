import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ShoppingBag, Sparkles } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { useToast } from '@/hooks/useToast';
import { getStoragePublicUrl } from '@/lib/supabase';
import { formatPrice, getPriceRangeSummary } from '@/utils/price';
import { ArchFrame } from './ArchFrame';
import { StoreButton } from './StoreButton';
import { WaveEdge } from './WaveEdge';
import { isWebGLAvailable } from './hero3d/createHeroFilmScene';
import { clamp01, evaluateHeroTimeline } from './hero3d/timeline';

function prefersReducedMotionEnabled() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
}

/**
 * Shared editorial hero headline, copy, CTAs, and shipping note used by both
 * Act I of the 3D scroll film and the static reduced-motion / non-WebGL fallback.
 */
function HeroEditorialCopy({ brand, heroBanner, freeThreshold }) {
  return (
    <div className="space-y-6">
      <p className="text-xs font-medium uppercase tracking-[0.26em] text-sf-gold-700">
        {brand?.brand_name || 'Vespera'} · Fine Fragrance House
      </p>
      <h1 className="font-serif text-[44px] sm:text-[60px] xl:text-[74px] font-medium leading-[1.04] tracking-[-0.01em] text-sf-ink-900">
        {heroBanner?.title ? (
          heroBanner.title
        ) : (
          <>
            Quiet Luxury,
            <span className="block -mt-2">
              Bottled in{' '}
              <span className="font-script text-[58px] sm:text-[80px] xl:text-[104px] font-normal text-forest-800">
                Dusk
              </span>
            </span>
          </>
        )}
      </h1>
      <p className="text-lg text-sf-ink-600 max-w-[44ch] leading-relaxed">
        {heroBanner?.subtitle ||
          brand?.description ||
          'High-concentration Extrait and Eau de Parfum crafted in sculptural glass flacons.'}
      </p>
      <div className="flex flex-wrap items-center gap-4 pt-1">
        <StoreButton to={heroBanner?.cta_url || '/shop'} variant="primary">
          <span>{heroBanner?.cta_label || 'Explore Collection'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </StoreButton>
        <StoreButton to="/collections/discovery-sets" variant="outline">
          Discovery Sets
        </StoreButton>
      </div>
      {freeThreshold != null && (
        <p className="text-xs text-sf-ink-600">
          Complimentary shipping over {formatPrice(freeThreshold)} across India.
        </p>
      )}
    </div>
  );
}

/**
 * Static two-column ArchFrame hero rendered automatically when
 * prefers-reduced-motion is active or WebGL is unavailable.
 */
function StaticArchHero({ brand, heroBanner, heroImageUrl, freeThreshold }) {
  return (
    <section className="relative overflow-hidden bg-cream-50 pt-8 pb-20 md:pt-12 md:pb-24">
      <div className="sf-gradient-hero-wash pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="order-2 lg:order-1 lg:col-span-6">
            <HeroEditorialCopy brand={brand} heroBanner={heroBanner} freeThreshold={freeThreshold} />
          </div>

          <div className="order-1 lg:order-2 lg:col-span-6 flex justify-center">
            <div className="relative w-full max-w-[360px] sm:max-w-[420px]">
              <ArchFrame goldOutline aspect="aspect-[3/4]">
                {heroImageUrl ? (
                  <img
                    src={heroImageUrl}
                    alt={heroBanner?.title || 'Vespera signature fragrance flacons'}
                    fetchPriority="high"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-cream-200 flex items-center justify-center p-8 text-center">
                    <span className="font-serif text-2xl text-sf-ink-600">Vespera Atelier</span>
                  </div>
                )}
              </ArchFrame>
              <div
                aria-hidden="true"
                className="hidden sm:flex absolute -right-4 top-8 h-24 w-24 flex-col items-center justify-center rounded-full bg-forest-800 text-cream-50 ring-1 ring-sf-gold-500 ring-offset-4 ring-offset-cream-50 shadow-md text-center px-2"
              >
                <Sparkles className="h-4 w-4 text-sf-gold-400 mb-1" />
                <span className="font-serif text-xs leading-tight">18–30% Oil Blend</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <WaveEdge className="absolute bottom-0 left-0 right-0" />
    </section>
  );
}

/**
 * Scroll-driven 3D fragrance film sequence (Three.js + Lenis) spanning a
 * 320vh sticky track and exiting seamlessly across WaveEdge into Shop by Scent.
 */
export function HeroScrollFilm({
  brand,
  heroBanner,
  heroImageUrl,
  freeThreshold,
  spotlightProduct = null,
  loadingCatalogue = false,
}) {
  const { addItem } = useCart();
  const { pushToast } = useToast();

  const [useStaticFallback, setUseStaticFallback] = useState(
    () => prefersReducedMotionEnabled() || !isWebGLAvailable(),
  );

  const trackRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const copyOverlayRef = useRef(null);
  const scrollCueRef = useRef(null);
  const spotlightCardRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => {
      setUseStaticFallback(Boolean(mq.matches) || !isWebGLAvailable());
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (useStaticFallback) return undefined;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!canvas || !stage || !track) return undefined;

    let cancelled = false;
    let rafId = 0;
    let sceneController = null;
    let lenisInstance = null;
    let resizeObserver = null;
    let lastProgress = -1;

    const applyOverlayTransforms = (progress) => {
      const tl = evaluateHeroTimeline(progress);

      if (copyOverlayRef.current) {
        copyOverlayRef.current.style.opacity = String(tl.heroCopyOpacity);
        copyOverlayRef.current.style.transform = `translate3d(0, ${(1 - tl.heroCopyOpacity) * -28}px, 0)`;
        copyOverlayRef.current.style.pointerEvents = tl.heroCopyOpacity > 0.08 ? 'auto' : 'none';
      }

      if (scrollCueRef.current) {
        scrollCueRef.current.style.opacity = String(tl.scrollCueOpacity);
      }

      if (spotlightCardRef.current) {
        spotlightCardRef.current.style.opacity = String(tl.spotlightCardT);
        spotlightCardRef.current.style.transform = `translate3d(0, ${(1 - tl.spotlightCardT) * 28}px, 0)`;
        spotlightCardRef.current.style.pointerEvents = tl.spotlightCardT > 0.12 ? 'auto' : 'none';
      }
    };

    const syncScrollProgress = () => {
      const rect = track.getBoundingClientRect();
      const maxScrollable = Math.max(1, track.offsetHeight - window.innerHeight);
      const nextProgress = clamp01(-rect.top / maxScrollable);
      if (Math.abs(nextProgress - lastProgress) > 0.0002) {
        lastProgress = nextProgress;
        sceneController?.setProgress(nextProgress);
        applyOverlayTransforms(nextProgress);
      }
    };

    const initFilm = async () => {
      try {
        const [{ createHeroFilmScene }, { default: Lenis }] = await Promise.all([
          import('./hero3d/createHeroFilmScene'),
          import('lenis'),
        ]);
        if (cancelled) return;

        sceneController = createHeroFilmScene(canvas);
        const bounds = stage.getBoundingClientRect();
        sceneController.resize(bounds.width || window.innerWidth, bounds.height || window.innerHeight);

        const handleWindowResize = () => {
          const nextBounds = stage.getBoundingClientRect();
          sceneController?.resize(
            nextBounds.width || window.innerWidth,
            nextBounds.height || window.innerHeight,
          );
        };

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            sceneController?.resize(entry.contentRect.width, entry.contentRect.height);
          });
          resizeObserver.observe(stage);
        } else {
          window.addEventListener('resize', handleWindowResize);
        }

        lenisInstance = new Lenis({
          duration: 1.15,
          smoothWheel: true,
          touchMultiplier: 1.15,
        });
        lenisInstance.on('scroll', syncScrollProgress);
        window.addEventListener('scroll', syncScrollProgress, { passive: true });
        syncScrollProgress();

        const startTime = performance.now();
        const tick = (now) => {
          if (cancelled) return;
          lenisInstance?.raf(now);
          syncScrollProgress();
          sceneController?.renderFrame((now - startTime) * 0.001);
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);

        return () => {
          window.removeEventListener('resize', handleWindowResize);
        };
      } catch {
        if (!cancelled) {
          setUseStaticFallback(true);
        }
      }
      return undefined;
    };

    applyOverlayTransforms(0);
    let cleanupResize = undefined;
    void initFilm().then((cleanupFn) => {
      cleanupResize = cleanupFn;
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (typeof cleanupResize === 'function') cleanupResize();
      window.removeEventListener('scroll', syncScrollProgress);
      resizeObserver?.disconnect();
      lenisInstance?.destroy();
      sceneController?.dispose();
    };
  }, [useStaticFallback]);

  const spotlightMeta = useMemo(() => {
    const variants = spotlightProduct?.variants ?? [];
    const defaultVariant = variants.find((v) => v.in_stock) ?? variants[0] ?? null;
    const sortedImages = (spotlightProduct?.images ?? [])
      .slice()
      .sort((a, b) => Number(b.is_main) - Number(a.is_main) || a.display_order - b.display_order);
    const primaryImage = sortedImages[0] ?? null;
    const imageUrl = primaryImage
      ? getStoragePublicUrl('product-images', primaryImage.storage_path)
      : heroImageUrl || '';

    const descriptor = spotlightProduct
      ? [defaultVariant?.variant_name, spotlightProduct.concentration || spotlightProduct.category?.name]
          .filter(Boolean)
          .join(' · ')
      : loadingCatalogue
        ? '50 ml · Extrait de Parfum'
        : '18–30% Fragrance Oil Blend';

    const priceLabel = spotlightProduct
      ? getPriceRangeSummary(variants).label
      : formatPrice(6800);

    return {
      name: spotlightProduct?.name || 'Noir Oud',
      scentFamily: spotlightProduct?.scent_family?.name || 'Signature Edition',
      descriptor: descriptor || 'Extrait de Parfum',
      priceLabel,
      to: spotlightProduct?.slug ? `/products/${spotlightProduct.slug}` : '/shop',
      imageUrl,
      primaryImage,
      defaultVariant,
    };
  }, [spotlightProduct, loadingCatalogue, heroImageUrl]);

  function handleSpotlightQuickAdd() {
    if (!spotlightProduct || !spotlightMeta.defaultVariant?.in_stock) return;
    addItem({
      variant_id: spotlightMeta.defaultVariant.id,
      product_id: spotlightProduct.id,
      product_name: spotlightProduct.name,
      product_slug: spotlightProduct.slug,
      variant_name: spotlightMeta.defaultVariant.variant_name,
      unit_price: Number(spotlightMeta.defaultVariant.selling_price),
      mrp: Number(spotlightMeta.defaultVariant.mrp),
      image_path: spotlightMeta.primaryImage?.storage_path ?? null,
    });
    pushToast(
      `${spotlightProduct.name} (${spotlightMeta.defaultVariant.variant_name}) added to bag.`,
      'success',
    );
  }

  if (useStaticFallback) {
    return (
      <StaticArchHero
        brand={brand}
        heroBanner={heroBanner}
        heroImageUrl={heroImageUrl}
        freeThreshold={freeThreshold}
      />
    );
  }

  return (
    <section
      ref={trackRef}
      aria-label="Vespera Featured Fragrance Film"
      className="relative h-[320vh] bg-cream-50"
    >
      <div ref={stageRef} className="sticky top-0 h-[100svh] w-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />

        {/* Act I Left-Column Overlay (fades out cleanly by 0.32 scroll progress) */}
        <div
          ref={copyOverlayRef}
          className="absolute inset-0 z-10 flex items-center pointer-events-auto"
        >
          <div className="mx-auto w-full max-w-[1280px] px-5 md:px-8 xl:px-16">
            <div className="max-w-xl rounded-2xl bg-cream-50/80 backdrop-blur-md border border-sf-gold-500/35 p-6 sm:p-8 shadow-sm">
              <HeroEditorialCopy
                brand={brand}
                heroBanner={heroBanner}
                freeThreshold={freeThreshold}
              />
            </div>
          </div>
        </div>

        {/* Opening Scroll Cue */}
        <div
          ref={scrollCueRef}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 rounded-pill bg-cream-50/75 backdrop-blur-sm border border-sf-gold-500/30 px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.24em] text-sf-ink-600"
        >
          <span>Scroll to Unveil</span>
          <ChevronDown className="h-4 w-4 animate-bounce text-sf-gold-700" />
        </div>

        {/* Act III Frosted Glass Spotlight Product Card (0.82 - 1.00 scroll progress) */}
        <div
          ref={spotlightCardRef}
          style={{ opacity: 0, pointerEvents: 'none' }}
          className="absolute inset-x-4 bottom-16 sm:left-auto sm:right-8 md:right-14 lg:right-20 sm:bottom-20 z-10 sm:w-[370px]"
        >
          <div className="bg-cream-50/75 backdrop-blur-md border border-sf-gold-500/60 shadow-lg rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-4">
              {spotlightMeta.imageUrl && (
                <div className="w-16 shrink-0">
                  <ArchFrame goldOutline aspect="aspect-[3/4]">
                    <img
                      src={spotlightMeta.imageUrl}
                      alt={spotlightMeta.name}
                      className="h-full w-full object-cover"
                    />
                  </ArchFrame>
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                  {spotlightMeta.scentFamily}
                </p>
                <h2 className="font-serif text-2xl font-medium leading-tight text-sf-ink-900 truncate">
                  {spotlightMeta.name}
                </h2>
                <p className="text-xs text-sf-ink-600">{spotlightMeta.descriptor}</p>
                <p className="pt-1 text-base font-semibold text-forest-800 tabular-nums">
                  {spotlightMeta.priceLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <StoreButton to={spotlightMeta.to} variant="primary" size="sm" className="flex-1">
                <span>{spotlightProduct ? 'Explore Fragrance' : 'Explore Collection'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </StoreButton>
              {spotlightProduct && spotlightMeta.defaultVariant?.in_stock && (
                <StoreButton
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Quick add ${spotlightMeta.name}`}
                  onClick={handleSpotlightQuickAdd}
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                </StoreButton>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Seamless Divider into Shop by Scent */}
      <WaveEdge className="absolute bottom-0 left-0 right-0 z-20 pointer-events-none" />
    </section>
  );
}
