import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedQuery, invalidateQueryCache } from '@/lib/queryCache';
import { INDIAN_STATES } from '@/utils/indianStates';

const DEFAULT_PUBLIC_CONFIG = {
  brand: {
    brand_name: 'Vespera',
    tagline: 'Quiet Luxury, Bottled in Dusk',
    description: null,
    brand_story: null,
    logo_storage_path: null,
    hero_image_storage_path: null,
    contact_email: null,
    contact_phone: null,
    website_url: null,
    social_links: {},
  },
  store: {
    store_name: 'Vespera',
    store_email: null,
    store_phone: null,
    store_city: null,
    store_state: null,
    store_country: 'India',
    currency: 'INR',
    announcement_text: null,
    dispatch_time_text: null,
    maintenance_mode: false,
  },
  tax_configured: false,
  shipping_rules: [],
  banners: [],
  content_sections: [],
  categories: [],
  scent_families: [],
  indian_states: INDIAN_STATES,
  sqlReady: false,
};

function isMissingPhase2RpcError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === 'PGRST202' || msg.includes('could not find the function');
}

/**
 * Load public storefront configuration (never exposes private/admin settings).
 * @param {{ forceRefresh?: boolean }} [options]
 */
export async function fetchPublicStoreConfig(options = {}) {
  if (!isSupabaseConfigured || !supabase) return DEFAULT_PUBLIC_CONFIG;

  return cachedQuery(
    'storefront:config',
    async () => {
      const { data, error } = await supabase.rpc('get_public_store_config');
      if (error) {
        if (isMissingPhase2RpcError(error)) {
          return DEFAULT_PUBLIC_CONFIG;
        }
        throw error;
      }
      return {
        ...DEFAULT_PUBLIC_CONFIG,
        ...(data ?? {}),
        indian_states: data?.indian_states?.length ? data.indian_states : INDIAN_STATES,
        sqlReady: true,
      };
    },
    { ttlMs: 120_000, ...options },
  );
}

/**
 * Load active storefront catalogue via safe public RPC.
 * @param {{ forceRefresh?: boolean }} [options]
 */
export async function fetchPublicCatalogue(options = {}) {
  if (!isSupabaseConfigured || !supabase) return [];
  return cachedQuery(
    'storefront:catalogue',
    async () => {
      const { data, error } = await supabase.rpc('get_public_catalogue');
      if (error) {
        if (isMissingPhase2RpcError(error)) return [];
        throw error;
      }
      return Array.isArray(data) ? data : [];
    },
    { ttlMs: 60_000, ...options },
  );
}

/**
 * Fetch a single active product's full details (tax_info, approved reviews, notes, variants).
 * Returns null if draft, archived, or missing.
 * @param {string} slug
 */
export async function fetchPublicProductDetail(slug) {
  if (!isSupabaseConfigured || !supabase || !slug) return null;
  return cachedQuery(
    `storefront:product:${slug}`,
    async () => {
      const { data, error } = await supabase.rpc('get_public_product_detail', {
        p_slug: slug,
      });
      if (error) {
        if (isMissingPhase2RpcError(error)) return null;
        throw error;
      }
      return data ?? null;
    },
    { ttlMs: 60_000 },
  );
}

/**
 * Ensure signed-in user has a linked row in public.customers.
 * Staff accounts signing into storefront also use this ordinary customer record.
 * @param {{ full_name?: string, phone?: string }} [defaults]
 */
export async function ensureCustomerProfile(defaults = {}) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('ensure_customer_profile', {
    p_full_name: defaults.full_name ?? null,
    p_phone: defaults.phone ?? null,
  });
  if (error) {
    if (isMissingPhase2RpcError(error)) return null;
    throw error;
  }
  return data;
}

/**
 * Update signed-in customer's own profile fields.
 */
export async function updateOwnCustomerProfile({ full_name, phone, gstin }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Please sign in first.');

  const { data, error } = await supabase
    .from('customers')
    .update({
      full_name: full_name?.trim() ?? '',
      phone: phone?.trim() || null,
      gstin: gstin?.trim().toUpperCase() || null,
    })
    .eq('auth_user_id', user.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Subscribe email to newsletter using anti-enumeration RPC.
 * @param {string} email
 * @param {boolean} consent
 */
export async function subscribeNewsletter(email, consent) {
  if (!supabase) {
    throw new Error('Storefront backend is not configured yet.');
  }
  const { data, error } = await supabase.rpc('subscribe_newsletter', {
    p_email: email,
    p_consent: consent,
  });
  if (error) {
    if (isMissingPhase2RpcError(error)) {
      throw new Error('Newsletter signup requires Phase 2 SQL setup (Sections 31–41).');
    }
    throw error;
  }
  return data;
}

/**
 * Server-authoritative cart/checkout quote RPC.
 */
export async function calculateStorefrontQuote({
  items,
  couponCode = null,
  shippingState = null,
  pincode = null,
  paymentMethod = 'cod',
}) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('calculate_storefront_quote', {
    p_items: items,
    p_coupon_code: couponCode || null,
    p_shipping_state: shippingState || null,
    p_pincode: pincode || null,
    p_payment_method: paymentMethod || 'cod',
  });
  if (error) {
    if (isMissingPhase2RpcError(error)) return null;
    throw error;
  }
  return data;
}

export async function fetchPublicOffers() {
  if (!supabase) return [];
  return cachedQuery('storefront:offers', async () => {
    const { data, error } = await supabase.rpc('get_public_offers');
    if (error) {
      if (isMissingPhase2RpcError(error)) return [];
      throw error;
    }
    return Array.isArray(data) ? data : [];
  });
}

export async function fetchCustomerWishlist() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('wishlist_items')
    .select('id, product_id, variant_id, created_at')
    .order('created_at', { ascending: false });
  if (error) {
    if (error.code === '42P01') return [];
    throw error;
  }
  return data ?? [];
}

export async function mergeGuestWishlist(items) {
  if (!supabase || !items?.length) return 0;
  const { data, error } = await supabase.rpc('merge_wishlist_items', {
    p_items: items,
  });
  if (error) {
    if (isMissingPhase2RpcError(error)) return 0;
    throw error;
  }
  return Number(data ?? 0);
}

export async function addCustomerWishlistItem({ customerId, productId, variantId = null }) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('wishlist_items')
    .insert({ customer_id: customerId, product_id: productId, variant_id: variantId })
    .select()
    .single();
  if (error && error.code !== '23505') throw error;
  return data;
}

export async function removeCustomerWishlistItem({ productId, variantId = null }) {
  if (!supabase) return;
  let query = supabase.from('wishlist_items').delete().eq('product_id', productId);
  if (variantId) {
    query = query.eq('variant_id', variantId);
  } else {
    query = query.is('variant_id', null);
  }
  const { error } = await query;
  if (error) throw error;
}

/**
 * M4 — Customer Addresses CRUD + Archive RPC.
 */
export async function fetchCustomerAddresses() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('customer_addresses')
    .select(
      'id, customer_id, label, recipient_name, phone, address_line1, address_line2, city, state, pincode, country, is_default, created_at',
    )
    .eq('is_archived', false)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    if (error.code === '42703' || error.code === '42P01') return [];
    throw error;
  }
  return data ?? [];
}

export async function saveCustomerAddress({
  id = null,
  customer_id,
  label = null,
  recipient_name,
  phone,
  address_line1,
  address_line2 = null,
  city,
  state,
  pincode,
  is_default = false,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!customer_id) throw new Error('Customer profile is required.');

  if (is_default) {
    await supabase
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', customer_id);
  }

  const payload = {
    customer_id,
    label: label?.trim() || null,
    recipient_name: recipient_name.trim(),
    phone: phone.trim(),
    address_line1: address_line1.trim(),
    address_line2: address_line2?.trim() || null,
    city: city.trim(),
    state: state.trim(),
    pincode: pincode.trim(),
    country: 'India',
    is_default: Boolean(is_default),
  };

  if (id) {
    const { data, error } = await supabase
      .from('customer_addresses')
      .update(payload)
      .eq('id', id)
      .eq('customer_id', customer_id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('customer_addresses')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function archiveCustomerAddress(addressId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('archive_or_delete_customer_address', {
    p_address_id: addressId,
  });
  if (error) throw error;
  return Boolean(data);
}

/**
 * M4 — Customer Order History & Detail.
 */
export async function fetchCustomerOrders() {
  if (!supabase) return [];
  const p5Select = `
      id, order_number, order_status, payment_status, fulfilment_status,
      payment_method, subtotal_amount, discount_amount, tax_amount,
      shipping_amount, total_amount, placed_at, shipped_at, delivered_at,
      reservation_expires_at, needs_payment_review,
      order_items(id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, quantity, unit_price_snapshot, line_total)
    `;
  const baseSelect = `
      id, order_number, order_status, payment_status, fulfilment_status,
      payment_method, subtotal_amount, discount_amount, tax_amount,
      shipping_amount, total_amount, placed_at, shipped_at, delivered_at,
      order_items(id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, quantity, unit_price_snapshot, line_total)
    `;

  let { data, error } = await supabase
    .from('orders')
    .select(p5Select)
    .order('placed_at', { ascending: false });
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    ({ data, error } = await supabase
      .from('orders')
      .select(baseSelect)
      .order('placed_at', { ascending: false }));
  }
  if (error) {
    if (error.code === '42P01') return [];
    throw error;
  }
  return data ?? [];
}

export async function fetchCustomerOrderDetail(orderNumber) {
  if (!supabase || !orderNumber) return null;
  const p5Select = `
      id, order_number, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot,
      order_status, payment_status, fulfilment_status, payment_method,
      subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount,
      place_of_supply_state, carrier_name, tracking_number, tracking_url,
      placed_at, shipped_at, delivered_at,
      cancellation_requested_at, cancel_reason,
      return_requested_at, return_reason,
      reservation_expires_at, needs_payment_review,
      cgst_amount, sgst_amount, utgst_amount, igst_amount, round_off_amount,
      tax_summary_snapshot,
      order_items(id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, concentration_snapshot, quantity, mrp_snapshot, unit_price_snapshot, line_total, hsn_snapshot),
      order_addresses(id, address_type, recipient_name, phone, address_line1, address_line2, city, state, pincode, country),
      order_payments(id, method, status, amount, currency, created_at),
      order_status_history(id, previous_status, new_status, note, changed_at)
    `;
  const baseSelect = `
      id, order_number, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot,
      order_status, payment_status, fulfilment_status, payment_method,
      subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount,
      place_of_supply_state, carrier_name, tracking_number, tracking_url,
      placed_at, shipped_at, delivered_at,
      cancellation_requested_at, cancel_reason,
      return_requested_at, return_reason,
      order_items(id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, concentration_snapshot, quantity, mrp_snapshot, unit_price_snapshot, line_total),
      order_addresses(id, address_type, recipient_name, phone, address_line1, address_line2, city, state, pincode, country),
      order_payments(id, method, status, amount, currency, created_at),
      order_status_history(id, previous_status, new_status, note, changed_at)
    `;

  let { data, error } = await supabase
    .from('orders')
    .select(p5Select)
    .eq('order_number', orderNumber)
    .maybeSingle();
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    ({ data, error } = await supabase
      .from('orders')
      .select(baseSelect)
      .eq('order_number', orderNumber)
      .maybeSingle());
  }
  if (error) throw error;
  if (!data) return null;

  let paymentDetail = null;
  let refunds = [];
  try {
    const payRes = await supabase
      .from('customer_payment_status_v')
      .select('id, order_id, method, status, amount_paise, currency, paid_at, failure_reason, created_at')
      .eq('order_id', data.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!payRes.error && payRes.data) paymentDetail = payRes.data;
  } catch {
    // Ignore when Phase 5 SQL view is not yet deployed
  }
  try {
    const refRes = await supabase
      .from('refunds')
      .select('id, amount_paise, reason, status, created_at, processed_at')
      .eq('order_id', data.id)
      .order('created_at', { ascending: false });
    if (!refRes.error && Array.isArray(refRes.data)) refunds = refRes.data;
  } catch {
    // Ignore when Phase 5 SQL refunds table is not yet deployed
  }

  return {
    ...data,
    payment_detail: paymentDetail,
    refunds,
  };
}

export async function fetchCustomerReviews() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('product_reviews')
    .select(
      `
      id, product_id, order_id, order_item_id, rating, longevity_rating, sillage_rating,
      note_accuracy_rating, title, body, status, created_at,
      product:products(name, slug)
    `,
    )
    .order('created_at', { ascending: false });
  if (error) {
    if (error.code === '42P01') return [];
    throw error;
  }
  return data ?? [];
}

/**
 * M5 — Idempotent Cash on Delivery Order Placement & Public Tracking.
 */
export async function placeCodOrder({
  idempotencyKey,
  quoteHash,
  customer,
  shippingAddress,
  billingAddress = null,
  items,
  couponCode = null,
  notes = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('place_cod_order', {
    p_idempotency_key: idempotencyKey,
    p_quote_hash: quoteHash || null,
    p_customer: customer,
    p_shipping_address: shippingAddress,
    p_billing_address: billingAddress || shippingAddress,
    p_items: items,
    p_coupon_code: couponCode || null,
    p_notes: notes || null,
  });
  if (error) throw error;
  return data;
}

export async function trackOrderPublic({ orderNumber, token }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('track_order_public', {
    p_order_number: orderNumber,
    p_token: token,
  });
  if (error) throw error;
  return data ?? null;
}

export async function cancelPendingOnlineOrder({ orderNumber, token = null, reason = null }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('cancel_pending_online_order', {
    p_order_number: orderNumber,
    p_token: token,
    p_reason: reason || 'Customer cancelled pending online order.',
  });
  if (error) throw error;
  return data;
}

export async function requestOrderCancellation({ orderNumber, reason, token = null }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('request_order_cancellation', {
    p_order_number: orderNumber,
    p_reason: reason,
    p_token: token,
  });
  if (error) throw error;
  return Boolean(data);
}

export async function requestOrderReturn({ orderNumber, reason, token = null }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('request_order_return', {
    p_order_number: orderNumber,
    p_reason: reason,
    p_token: token,
  });
  if (error) throw error;
  return Boolean(data);
}

/**
 * M6 — Verified-buyer Product Review Submission.
 */
export async function submitProductReview({
  productId,
  orderItemId,
  rating,
  longevity = null,
  sillage = null,
  noteAccuracy = null,
  title = '',
  body = '',
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('submit_product_review', {
    p_product_id: productId,
    p_order_item_id: orderItemId,
    p_rating: rating,
    p_longevity: longevity,
    p_sillage: sillage,
    p_note_accuracy: noteAccuracy,
    p_title: title,
    p_body: body,
  });
  if (error) throw error;
  return data;
}

export async function fetchEligibleReviewItem(productId) {
  if (!supabase || !productId) return null;
  const { data: deliveredOrders, error } = await supabase
    .from('orders')
    .select('id, order_number, order_items(id, product_id, variant_name_snapshot)')
    .eq('order_status', 'delivered')
    .order('placed_at', { ascending: false });
  if (error || !deliveredOrders?.length) return null;

  const { data: existingReviews } = await supabase
    .from('product_reviews')
    .select('order_item_id')
    .eq('product_id', productId);
  const reviewedItemIds = new Set((existingReviews ?? []).map((r) => r.order_item_id));

  for (const ord of deliveredOrders) {
    for (const oi of ord.order_items ?? []) {
      if (oi.product_id === productId && !reviewedItemIds.has(oi.id)) {
        return {
          order_item_id: oi.id,
          order_number: ord.order_number,
          variant_name: oi.variant_name_snapshot,
        };
      }
    }
  }
  return null;
}

export function clearStorefrontCache() {
  invalidateQueryCache('storefront:');
}
