/**
 * Central Canonical URL Helper for Vespera Frontend (Phase 5 P1).
 *
 * Reads `VITE_APP_URL` once, normalizes trailing slashes, enforces `https:` in
 * production, and builds all Auth redirects, canonical tags, and share links.
 * Never hardcode deployment domains elsewhere in `src/`.
 */

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isDevOrTestEnv() {
  const appEnv = String(import.meta.env?.VITE_APP_ENV || '').toLowerCase();
  return (
    Boolean(import.meta.env?.DEV) ||
    import.meta.env?.MODE === 'test' ||
    appEnv === 'development' ||
    appEnv === 'test'
  );
}

/**
 * Validates and normalizes an app origin URL (returns `scheme://host[:port]` without trailing slash).
 * Rejects non-https origins in strict production mode.
 */
export function normalizeAppOrigin(rawUrl, { allowLocalhost = isDevOrTestEnv() } = {}) {
  const value = String(rawUrl || '').trim();
  if (!value) return null;

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  const isLocal = LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase());
  if (parsed.protocol === 'https:') {
    return parsed.origin;
  }
  if (allowLocalhost && parsed.protocol === 'http:' && isLocal) {
    return parsed.origin;
  }
  return null;
}

/**
 * Returns the canonical app origin without trailing slash.
 * Prefers validated `VITE_APP_URL`; falls back cleanly to `window.location.origin`.
 */
export function getAppOrigin() {
  const configured = normalizeAppOrigin(import.meta.env?.VITE_APP_URL);
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.location?.origin) {
    const fallback = normalizeAppOrigin(window.location.origin, { allowLocalhost: true });
    if (fallback) return fallback;
  }
  return '';
}

/**
 * Joins the canonical origin with a relative path (e.g. `/auth/callback?next=/account`).
 */
export function buildAppUrl(path = '/') {
  const raw = String(path || '/');
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  const origin = getAppOrigin();
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

/**
 * Prevents open redirects by accepting strictly same-origin relative paths (`/...`).
 */
export function sanitizeRelativeRedirect(target, fallback = '/account') {
  const val = String(target || '').trim();
  if (!val || !val.startsWith('/') || val.startsWith('//') || val.includes('\\')) {
    return fallback;
  }
  return val;
}
