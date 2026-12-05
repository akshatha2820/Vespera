import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { fetchPublicCatalogue } from '@/services/storefrontService';
import { computeDiscountPercent, getPriceRangeSummary } from '@/utils/price';
import { matchesProductQuery } from '@/utils/search';
import { ProductCard } from '@/components/storefront/ProductCard';
import { StoreButton } from '@/components/storefront/StoreButton';
import { RouteMeta } from '@/components/storefront/RouteMeta';

const PAGE_STEP = 12;

export function CollectionPage({ mode = 'all' }) {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories, scentFamilies } = useStoreConfig();

  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicCatalogue()
      .then((list) => {
        if (active) setCatalogue(list);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load fragrances.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Reset pagination when route or query filters change
  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [slug, mode, searchParams]);

  const queryParam = searchParams.get('q') || '';
  const selectedFamily = mode === 'scent' ? slug : searchParams.get('family') || '';
  const selectedCategory = mode === 'collection' ? slug : searchParams.get('category') || '';
  const selectedConcentration = searchParams.get('concentration') || '';
  const selectedSize = searchParams.get('size') || '';
  const maxPriceParam = searchParams.get('maxPrice') || '';
  const inStockOnly = searchParams.get('inStock') === '1';
  const onOfferOnly = searchParams.get('offer') === '1';
  const sortBy = searchParams.get('sort') || 'featured';

  function updateParam(key, value) {
    const next = new URLSearchParams(searchParams);
    if (!value) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: false });
  }

  function clearAllFilters() {
    const next = new URLSearchParams();
    if (queryParam) next.set('q', queryParam);
    setSearchParams(next);
  }

  // Derive available sizes and concentrations dynamically from real catalogue
  const availableSizes = useMemo(() => {
    const set = new Set();
    catalogue.forEach((p) =>
      (p.variants ?? []).forEach((v) => {
        if (v.volume_ml) set.add(String(v.volume_ml));
      }),
    );
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [catalogue]);

  const availableConcentrations = useMemo(() => {
    const set = new Set();
    catalogue.forEach((p) => {
      if (p.product_type === 'extrait_de_parfum') set.add('Extrait de Parfum');
      if (p.product_type === 'eau_de_parfum') set.add('Eau de Parfum');
    });
    return Array.from(set);
  }, [catalogue]);

  // Match category or its child categories (e.g. signature-fragrances includes extrait + edp)
  const matchingCategoryIds = useMemo(() => {
    if (!selectedCategory) return null;
    const cat = categories.find((c) => c.slug === selectedCategory);
    if (!cat) return null;
    const children = categories.filter((c) => c.parent_id === cat.id).map((c) => c.id);
    return new Set([cat.id, ...children]);
  }, [selectedCategory, categories]);

  const filtered = useMemo(() => {
    const list = catalogue.filter((p) => {
      if (queryParam && !matchesProductQuery(p, queryParam)) return false;
      if (selectedFamily && p.scent_family?.slug !== selectedFamily) return false;
      if (selectedCategory) {
        if (matchingCategoryIds) {
          if (!matchingCategoryIds.has(p.category?.id)) return false;
        } else if (p.category?.slug !== selectedCategory) {
          return false;
        }
      }
      if (selectedConcentration) {
        const isExtrait = p.product_type === 'extrait_de_parfum';
        const isEdp = p.product_type === 'eau_de_parfum';
        if (selectedConcentration === 'Extrait de Parfum' && !isExtrait) return false;
        if (selectedConcentration === 'Eau de Parfum' && !isEdp) return false;
      }
      if (selectedSize) {
        if (!(p.variants ?? []).some((v) => String(v.volume_ml) === selectedSize)) return false;
      }
      if (maxPriceParam) {
        const minP = getPriceRangeSummary(p.variants).minPrice;
        if (minP > Number(maxPriceParam)) return false;
      }
      if (inStockOnly) {
        if (!(p.variants ?? []).some((v) => v.in_stock)) return false;
      }
      if (onOfferOnly) {
        if (
          !(p.variants ?? []).some(
            (v) => computeDiscountPercent(v.mrp, v.selling_price) > 0,
          )
        ) {
          return false;
        }
      }
      return true;
    });

    return list.slice().sort((a, b) => {
      const aMin = getPriceRangeSummary(a.variants).minPrice;
      const bMin = getPriceRangeSummary(b.variants).minPrice;
      if (sortBy === 'price-asc') return aMin - bMin;
      if (sortBy === 'price-desc') return bMin - aMin;
      if (sortBy === 'newest') return new Date(b.created_at) - new Date(a.created_at);
      if (sortBy === 'discount') {
        const aDisc = Math.max(
          0,
          ...(a.variants ?? []).map((v) => computeDiscountPercent(v.mrp, v.selling_price)),
        );
        const bDisc = Math.max(
          0,
          ...(b.variants ?? []).map((v) => computeDiscountPercent(v.mrp, v.selling_price)),
        );
        return bDisc - aDisc;
      }
      return Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured));
    });
  }, [
    catalogue,
    queryParam,
    selectedFamily,
    selectedCategory,
    matchingCategoryIds,
    selectedConcentration,
    selectedSize,
    maxPriceParam,
    inStockOnly,
    onOfferOnly,
    sortBy,
  ]);

  const visibleRows = filtered.slice(0, visibleCount);
  const currentFamilyObj = scentFamilies.find((f) => f.slug === slug);
  const currentCategoryObj = categories.find((c) => c.slug === slug);

  const pageTitle =
    mode === 'search'
      ? queryParam
        ? `Search: "${queryParam}"`
        : 'Search Fragrances'
      : mode === 'scent'
        ? currentFamilyObj?.name || (slug || '').replace(/-/g, ' ')
        : mode === 'collection'
          ? currentCategoryObj?.name || (slug || '').replace(/-/g, ' ')
          : 'All Fragrances';

  const pageIntro =
    currentFamilyObj?.description ||
    currentCategoryObj?.description ||
    'Explore signature Extrait de Parfum, Eau de Parfum, 10 ml travel atomizers, and discovery sample sets.';

  const activeChips = [
    mode !== 'scent' && selectedFamily
      ? {
          label: `Scent: ${scentFamilies.find((f) => f.slug === selectedFamily)?.name || selectedFamily}`,
          clear: () => updateParam('family', ''),
        }
      : null,
    mode !== 'collection' && selectedCategory
      ? {
          label: `Collection: ${categories.find((c) => c.slug === selectedCategory)?.name || selectedCategory}`,
          clear: () => updateParam('category', ''),
        }
      : null,
    selectedConcentration
      ? { label: selectedConcentration, clear: () => updateParam('concentration', '') }
      : null,
    selectedSize ? { label: `${selectedSize} ml`, clear: () => updateParam('size', '') } : null,
    maxPriceParam ? { label: `Under ₹${maxPriceParam}`, clear: () => updateParam('maxPrice', '') } : null,
    inStockOnly ? { label: 'In stock', clear: () => updateParam('inStock', '') } : null,
    onOfferOnly ? { label: 'On offer', clear: () => updateParam('offer', '') } : null,
  ].filter(Boolean);

  const filterPanel = (
    <div className="space-y-6 text-sm">
      {mode !== 'scent' && scentFamilies.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
            Scent Family
          </p>
          <div className="space-y-1.5">
            {scentFamilies.map((f) => (
              <label key={f.id} className="flex items-center gap-2 cursor-pointer text-sf-ink-900">
                <input
                  type="radio"
                  name="family-filter"
                  checked={selectedFamily === f.slug}
                  onChange={() =>
                    updateParam('family', selectedFamily === f.slug ? '' : f.slug)
                  }
                  className="accent-forest-800"
                />
                <span>{f.name}</span>
              </label>
            ))}
            {selectedFamily && (
              <button
                type="button"
                onClick={() => updateParam('family', '')}
                className="text-xs underline text-sf-ink-600"
              >
                All families
              </button>
            )}
          </div>
        </div>
      )}

      {mode !== 'collection' && categories.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
            Collection
          </p>
          <select
            aria-label="Filter by collection"
            value={selectedCategory}
            onChange={(e) => updateParam('category', e.target.value)}
            className="h-10 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900"
          >
            <option value="">All Collections</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {availableConcentrations.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
            Concentration
          </p>
          <div className="flex flex-wrap gap-2">
            {availableConcentrations.map((conc) => {
              const active = selectedConcentration === conc;
              return (
                <button
                  key={conc}
                  type="button"
                  onClick={() => updateParam('concentration', active ? '' : conc)}
                  className={`rounded-pill border px-3 py-1.5 text-xs transition-colors ${
                    active
                      ? 'border-forest-800 bg-forest-800 text-cream-50'
                      : 'border-cream-300 bg-white text-sf-ink-900 hover:border-forest-800'
                  }`}
                >
                  {conc}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {availableSizes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
            Size / Volume
          </p>
          <div className="flex flex-wrap gap-2">
            {availableSizes.map((sz) => {
              const active = selectedSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updateParam('size', active ? '' : sz)}
                  className={`rounded-pill border px-3 py-1.5 text-xs transition-colors ${
                    active
                      ? 'border-forest-800 bg-forest-800 text-cream-50'
                      : 'border-cream-300 bg-white text-sf-ink-900 hover:border-forest-800'
                  }`}
                >
                  {sz} ml
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
          Max Price (INR)
        </p>
        <select
          aria-label="Filter by maximum price"
          value={maxPriceParam}
          onChange={(e) => updateParam('maxPrice', e.target.value)}
          className="h-10 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900"
        >
          <option value="">Any price</option>
          <option value="2000">Under ₹2,000</option>
          <option value="5500">Under ₹5,500</option>
          <option value="8000">Under ₹8,000</option>
          <option value="12000">Under ₹12,000</option>
        </select>
      </div>

      <div className="space-y-2 pt-2 border-t border-cream-300">
        <label className="flex items-center gap-2 cursor-pointer text-sf-ink-900">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => updateParam('inStock', e.target.checked ? '1' : '')}
            className="accent-forest-800"
          />
          <span>In stock only</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-sf-ink-900">
          <input
            type="checkbox"
            checked={onOfferOnly}
            onChange={(e) => updateParam('offer', e.target.checked ? '1' : '')}
            className="accent-forest-800"
          />
          <span>On special offer</span>
        </label>
      </div>
    </div>
  );

  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-10 md:py-14 space-y-8">
      <RouteMeta title={pageTitle} description={pageIntro} />

      {/* Header + Breadcrumb */}
      <div className="space-y-3 border-b border-cream-300 pb-6">
        <nav aria-label="Breadcrumb" className="text-xs text-sf-ink-600 flex items-center gap-2">
          <Link to="/" className="hover:text-forest-800">
            Home
          </Link>
          <span>/</span>
          <span className="capitalize text-sf-ink-900 font-medium">{pageTitle}</span>
        </nav>
        <h1 className="font-serif text-4xl sm:text-5xl font-medium capitalize text-sf-ink-900">
          {pageTitle}
        </h1>
        <p className="text-base text-sf-ink-600 max-w-2xl">{pageIntro}</p>

        {mode === 'search' && (
          <div className="pt-2 max-w-md">
            <input
              type="search"
              aria-label="Refine search query"
              placeholder="Search by fragrance name, note, or family..."
              value={queryParam}
              onChange={(e) => updateParam('q', e.target.value)}
              className="h-11 w-full rounded-pill border border-cream-300 bg-white px-5 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex h-11 items-center gap-2 rounded-pill border border-forest-800 px-5 text-sm font-medium text-forest-800"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Filters</span>
            {activeChips.length > 0 && <span>({activeChips.length})</span>}
          </button>
          <p className="text-sm text-sf-ink-600 tabular-nums">
            Showing {visibleRows.length} of {filtered.length} creations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="sort-select" className="text-xs uppercase tracking-wider text-sf-ink-600">
            Sort
          </label>
          <select
            id="sort-select"
            value={sortBy}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="h-10 rounded-pill border border-cream-300 bg-white px-4 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest</option>
            <option value="discount">Highest Savings</option>
          </select>
        </div>
      </div>

      {/* Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.clear}
              className="inline-flex items-center gap-1.5 rounded-pill border border-cream-300 bg-cream-50 px-3 py-1 text-xs text-sf-ink-900 hover:border-forest-800"
            >
              <span>{chip.label}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium underline text-forest-800 px-2"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Main Grid: Desktop Sidebar + Product Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="hidden lg:block lg:col-span-3">
          <div className="sticky top-24 rounded-md border border-cream-300 bg-cream-50 p-5 shadow-xs">
            {filterPanel}
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-10">
          {error ? (
            <div role="alert" className="rounded-md border border-semantic-error/30 bg-cream-50 p-6">
              <p className="text-sm text-semantic-error">{error}</p>
            </div>
          ) : loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-5" aria-busy="true">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="sf-arch-shape aspect-[3/4.3] animate-pulse bg-cream-200" />
              ))}
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="rounded-md border border-dashed border-cream-300 bg-cream-50 p-12 text-center space-y-4">
              <h2 className="font-serif text-3xl text-sf-ink-900">No fragrances matched</h2>
              <p className="text-sm text-sf-ink-600 max-w-md mx-auto">
                Adjust your selected filters or explore our signature scents and Discovery Sets.
              </p>
              <StoreButton variant="outline" size="sm" onClick={clearAllFilters}>
                Reset Filters
              </StoreButton>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6">
                {visibleRows.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {visibleCount < filtered.length && (
                <div className="flex flex-col items-center gap-3 pt-4">
                  <p className="text-xs text-sf-ink-600 tabular-nums">
                    Showing {visibleRows.length} of {filtered.length}
                  </p>
                  <div className="h-0.5 w-48 overflow-hidden rounded-full bg-cream-300">
                    <div
                      className="h-full bg-forest-800 transition-all"
                      style={{ width: `${Math.round((visibleRows.length / filtered.length) * 100)}%` }}
                    />
                  </div>
                  <StoreButton
                    variant="outline"
                    onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
                  >
                    Load More Fragrances
                  </StoreButton>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Bottom Sheet */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal="true" aria-label="Filter fragrances">
          <div
            className="fixed inset-0 bg-forest-900/50"
            onClick={() => setMobileFiltersOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[85dvh] w-full rounded-t-lg bg-cream-50 p-6 overflow-y-auto shadow-lg space-y-5">
            <div className="flex items-center justify-between border-b border-cream-300 pb-3">
              <h2 className="font-serif text-2xl text-sf-ink-900">Filter Collection</h2>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterPanel}
            <div className="sticky bottom-0 bg-cream-50 pt-3 border-t border-cream-300">
              <StoreButton
                variant="primary"
                fullWidth
                onClick={() => setMobileFiltersOpen(false)}
              >
                Apply ({filtered.length} results)
              </StoreButton>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
