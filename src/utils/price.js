import { formatINR } from './format';

/**
 * Format INR price per DESIGN.md §7.5 (Indian digit grouping, no decimals when whole).
 * @param {number|string|null|undefined} amount
 * @returns {string}
 */
export function formatPrice(amount) {
  return formatINR(amount);
}

/**
 * Compute discount percentage from MRP and selling price.
 * @param {number|string} mrp
 * @param {number|string} sellingPrice
 * @returns {number}
 */
export function computeDiscountPercent(mrp, sellingPrice) {
  const m = Number(mrp);
  const s = Number(sellingPrice);
  if (!Number.isFinite(m) || !Number.isFinite(s) || m <= 0 || s >= m) return 0;
  return Math.round(((m - s) / m) * 100);
}

/**
 * Resolve effective unit price for a variant given quantity and configured tiers.
 * Note: Authoritative cart/checkout totals always come from calculate_storefront_quote RPC.
 * @param {{ selling_price: number, tiers?: Array<{ min_quantity: number, unit_price: number }> }} variant
 * @param {number} [quantity=1]
 * @returns {number}
 */
export function getEffectiveVariantPrice(variant, quantity = 1) {
  if (!variant) return 0;
  const tiers = Array.isArray(variant.tiers) ? variant.tiers : [];
  const matching = tiers
    .filter((t) => Number(t.min_quantity) <= quantity)
    .sort((a, b) => Number(b.min_quantity) - Number(a.min_quantity))[0];
  return Number(matching ? matching.unit_price : variant.selling_price ?? 0);
}

/**
 * Format "From ₹X" or single price label for product cards with multiple variants.
 * @param {Array<{ selling_price: number }>} variants
 * @returns {{ minPrice: number, maxPrice: number, label: string }}
 */
export function getPriceRangeSummary(variants = []) {
  const prices = variants.map((v) => Number(v.selling_price)).filter((n) => Number.isFinite(n));
  if (prices.length === 0) return { minPrice: 0, maxPrice: 0, label: '—' };
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const label = minPrice < maxPrice ? `From ${formatPrice(minPrice)}` : formatPrice(minPrice);
  return { minPrice, maxPrice, label };
}
