import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Search, X } from 'lucide-react';
import { fetchPublicCatalogue } from '@/services/storefrontService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { getPriceRangeSummary } from '@/utils/price';
import { matchesProductQuery, readRecentSearches, saveRecentSearch } from '@/utils/search';

/**
 * Full-width Storefront Live Search Overlay (DESIGN.md §6.3).
 */
export function SearchOverlay({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [catalogue, setCatalogue] = useState([]);
  const [recent, setRecent] = useState([]);

  useEffect(() => {
    if (!open) return;
    setRecent(readRecentSearches());
    void fetchPublicCatalogue().then(setCatalogue).catch(() => {});
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 160);
    return () => clearTimeout(t);
  }, [query]);

  const suggestions = useMemo(() => {
    if (!debouncedQuery.trim()) return [];
    return catalogue.filter((p) => matchesProductQuery(p, debouncedQuery)).slice(0, 6);
  }, [catalogue, debouncedQuery]);

  if (!open) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    saveRecentSearch(clean);
    onClose();
    navigate(`/search?q=${encodeURIComponent(clean)}`);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Search fragrances"
    >
      <div className="fixed inset-0 bg-forest-900/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full border-b border-cream-300 bg-cream-50 shadow-lg">
        <div className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-6 space-y-6">
          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-sf-ink-400"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                aria-label="Search by fragrance name, note, or scent family"
                placeholder="Search by fragrance, note (oud, saffron, jasmine), or mood…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-[52px] w-full rounded-pill border border-cream-300 bg-white pl-12 pr-5 text-base text-sf-ink-900 placeholder:text-sf-ink-400 focus:border-forest-800 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="hidden sm:inline-flex h-[52px] items-center gap-2 rounded-pill bg-forest-800 px-6 text-sm font-medium text-cream-50 hover:bg-forest-600"
            >
              Search
            </button>
            <button
              type="button"
              aria-label="Close search"
              onClick={onClose}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-cream-300 text-sf-ink-900 hover:bg-cream-200/70"
            >
              <X className="h-5 w-5" />
            </button>
          </form>

          {debouncedQuery.trim() ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs uppercase tracking-[0.2em] text-sf-gold-700">
                <span>Matching Fragrances</span>
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-1 font-medium text-forest-800 hover:text-forest-600"
                >
                  View all results <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {suggestions.length === 0 ? (
                <p className="py-4 text-sm text-sf-ink-600">
                  No scents matched &ldquo;{debouncedQuery}&rdquo;. Try &ldquo;oud&rdquo;,
                  &ldquo;bergamot&rdquo;, &ldquo;sandalwood&rdquo;, or &ldquo;discovery&rdquo;.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pb-2">
                  {suggestions.map((item) => {
                    const img = item.images?.[0];
                    const imgUrl = img
                      ? getStoragePublicUrl('product-images', img.storage_path)
                      : '';
                    return (
                      <Link
                        key={item.id}
                        to={`/products/${item.slug}`}
                        onClick={() => {
                          saveRecentSearch(query);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-sm border border-cream-300 bg-white p-2.5 hover:border-forest-800 transition-colors"
                      >
                        <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xs bg-cream-200">
                          {imgUrl && (
                            <img
                              src={imgUrl}
                              alt={item.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-sf-ink-900">{item.name}</p>
                          <p className="truncate text-xs text-sf-ink-600">
                            {item.scent_family?.name || item.category?.name}
                          </p>
                          <p className="text-xs font-semibold text-forest-800 tabular-nums">
                            {getPriceRangeSummary(item.variants).label}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-2">
              {recent.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                    Recent Searches
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/search?q=${encodeURIComponent(term)}`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-pill border border-cream-300 bg-white px-3.5 py-1.5 text-xs text-sf-ink-900 hover:border-forest-800"
                      >
                        <Clock className="h-3 w-3 text-sf-ink-400" aria-hidden="true" />
                        <span>{term}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-700">
                  Popular Notes &amp; Collections
                </p>
                <div className="flex flex-wrap gap-2">
                  {['Oud', 'Saffron', 'Sandalwood', 'Bergamot', 'Discovery'].map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => {
                        saveRecentSearch(kw);
                        onClose();
                        navigate(`/search?q=${encodeURIComponent(kw)}`);
                      }}
                      className="rounded-pill bg-cream-200 px-3.5 py-1.5 text-xs font-medium text-sf-ink-900 hover:bg-forest-800 hover:text-cream-50 transition-colors"
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
