/**
 * Lightweight stale-while-revalidate in-memory cache for public storefront queries.
 */
const cacheStore = new Map();
const inflightRequests = new Map();

/**
 * Fetch with TTL caching and in-flight deduplication.
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} fetcher
 * @param {{ ttlMs?: number, forceRefresh?: boolean }} [options]
 * @returns {Promise<T>}
 */
export async function cachedQuery(key, fetcher, { ttlMs = 60_000, forceRefresh = false } = {}) {
  const now = Date.now();
  const entry = cacheStore.get(key);

  if (!forceRefresh && entry && now - entry.timestamp < ttlMs) {
    return entry.data;
  }

  if (inflightRequests.has(key)) {
    return inflightRequests.get(key);
  }

  const promise = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      cacheStore.set(key, { data, timestamp: Date.now() });
      return data;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}

/**
 * Invalidate one cache key or all keys sharing a prefix.
 * @param {string} [prefix]
 */
export function invalidateQueryCache(prefix = '') {
  if (!prefix) {
    cacheStore.clear();
    return;
  }
  for (const k of cacheStore.keys()) {
    if (k.startsWith(prefix)) cacheStore.delete(k);
  }
}
