const RECENT_KEY = 'vespera_recent_searches_v1';

export function readRecentSearches() {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(term) {
  const clean = String(term || '').trim();
  if (!clean) return;
  try {
    const prev = readRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase());
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([clean, ...prev].slice(0, 6)));
  } catch {
    // ignore storage errors
  }
}

export function matchesProductQuery(product, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const terms = q.split(/\s+/).filter(Boolean);
  const haystack = [
    product.name,
    product.scent_profile,
    product.short_description,
    product.concentration,
    product.category?.name,
    product.scent_family?.name,
    ...(product.scent_notes ?? []).map((n) => n.name),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return terms.every((t) => haystack.includes(t));
}
