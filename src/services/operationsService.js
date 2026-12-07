import { requireSupabase } from '@/lib/supabase';
import { logAdminAction } from './catalogueService';

// ============================================================================
// DASHBOARD METRICS (Honest DB counts; no fake data)
// ============================================================================
export async function fetchDashboardOverview({ fromDate, toDate, isMasterAdmin } = {}) {
  const client = requireSupabase();

  const [productsRes, inventoryRes, ordersRes, customersRes, activityRes] = await Promise.all([
    client.from('products').select('id, status, product_type, category:product_categories(name)'),
    client
      .from('inventory')
      .select(
        'variant_id, current_stock, reserved_stock, available_stock, low_stock_threshold, variant:product_variants(sku, variant_name, product:products(name))',
      ),
    (() => {
      let q = client
        .from('orders')
        .select(
          'id, order_number, customer_name_snapshot, order_status, payment_status, total_amount, refunded_amount, is_test_data, placed_at',
        )
        .order('placed_at', { ascending: false });
      if (fromDate) q = q.gte('placed_at', fromDate);
      if (toDate) q = q.lte('placed_at', `${toDate}T23:59:59Z`);
      return q;
    })(),
    client.from('customers').select('id', { count: 'exact', head: true }),
    isMasterAdmin
      ? client.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(8)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (productsRes.error) throw productsRes.error;
  if (inventoryRes.error) throw inventoryRes.error;
  if (ordersRes.error) throw ordersRes.error;
  if (customersRes.error) throw customersRes.error;

  const products = productsRes.data ?? [];
  const inventory = inventoryRes.data ?? [];
  const orders = ordersRes.data ?? [];

  const realOrders = orders.filter((o) => !o.is_test_data);
  const outOfStock = inventory.filter((i) => i.available_stock <= 0);
  const lowStock = inventory.filter(
    (i) => i.available_stock > 0 && i.available_stock <= i.low_stock_threshold,
  );

  const grossOrderValue = realOrders
    .filter((o) => o.order_status !== 'cancelled')
    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

  const collectedPayments = realOrders
    .filter((o) => o.payment_status === 'paid' || o.payment_status === 'partially_refunded')
    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

  const totalRefunds = realOrders.reduce((sum, o) => sum + Number(o.refunded_amount || 0), 0);

  return {
    productCounts: {
      total: products.length,
      active: products.filter((p) => p.status === 'active').length,
      draft: products.filter((p) => p.status === 'draft').length,
    },
    stockCounts: {
      outOfStockCount: outOfStock.length,
      lowStockCount: lowStock.length,
      alerts: [...outOfStock, ...lowStock].slice(0, 8),
    },
    orderCounts: {
      total: realOrders.length,
      pending: realOrders.filter((o) => ['pending', 'confirmed', 'processing'].includes(o.order_status))
        .length,
      completed: realOrders.filter((o) => o.order_status === 'delivered').length,
    },
    customerCount: customersRes.count ?? 0,
    financialSummary: isMasterAdmin
      ? {
          grossOrderValue,
          collectedPayments,
          totalRefunds,
          averageOrderValue: realOrders.length > 0 ? grossOrderValue / realOrders.length : null,
        }
      : null,
    recentOrders: orders.slice(0, 8),
    recentActivity: activityRes.data ?? [],
  };
}

// ============================================================================
// SUPPLIERS & STOCK RECEIPTS
// ============================================================================
export async function listSuppliers() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('suppliers')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function saveSupplier(payload) {
  const client = requireSupabase();
  if (payload.id) {
    const { data, error } = await client
      .from('suppliers')
      .update(payload)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    await logAdminAction('supplier_updated', 'supplier', data.id, { name: data.supplier_name });
    return data;
  }
  const { data, error } = await client.from('suppliers').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('supplier_created', 'supplier', data.id, { name: data.supplier_name });
  return data;
}

export async function listStockReceipts() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('stock_receipts')
    .select('*')
    .order('received_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function recordStockReceipt({
  receiptNumber,
  supplier,
  variantId,
  quantityReceived,
  unitCost,
  batchNumber,
  notes,
}) {
  const client = requireSupabase();
  const { data: receipt, error: recErr } = await client
    .from('stock_receipts')
    .insert({
      receipt_number: receiptNumber,
      supplier_id: supplier?.id ?? null,
      supplier_name_snapshot: supplier?.supplier_name ?? 'Direct / Unspecified',
      supplier_gstin_snapshot: supplier?.gstin ?? null,
      notes: notes ?? null,
    })
    .select()
    .single();
  if (recErr) throw recErr;

  const { error: itemErr } = await client.from('stock_receipt_items').insert({
    receipt_id: receipt.id,
    variant_id: variantId,
    quantity_received: Number(quantityReceived),
    unit_cost: unitCost !== '' && unitCost !== null ? Number(unitCost) : null,
    batch_number: batchNumber || null,
    notes: notes || null,
  });
  if (itemErr) throw itemErr;

  const { error: rpcErr } = await client.rpc('adjust_inventory_stock', {
    p_variant_id: variantId,
    p_movement_type: 'purchase_receipt',
    p_quantity_delta: Number(quantityReceived),
    p_reason: `Stock receipt ${receiptNumber}`,
    p_reference_type: 'stock_receipt',
    p_reference_id: receipt.id,
  });
  if (rpcErr) throw rpcErr;

  return receipt;
}

// ============================================================================
// INVENTORY & MOVEMENTS
// ============================================================================
export async function listInventory() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory')
    .select(
      `
      *,
      variant:product_variants(
        id, sku, variant_name, concentration, volume_ml, mrp, selling_price,
        product:products(id, name, status)
      )
    `,
    )
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listInventoryMovements() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_movements')
    .select('*, variant:product_variants(sku, variant_name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function adjustInventory({ variantId, movementType, quantityDelta, reason }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('adjust_inventory_stock', {
    p_variant_id: variantId,
    p_movement_type: movementType,
    p_quantity_delta: Number(quantityDelta),
    p_reason: reason,
    p_reference_type: 'manual',
    p_reference_id: null,
  });
  if (error) throw error;
  return data;
}

export async function updateLowStockThreshold(variantId, threshold) {
  const client = requireSupabase();
  const { error } = await client
    .from('inventory')
    .update({ low_stock_threshold: Number(threshold) })
    .eq('variant_id', variantId);
  if (error) throw error;
}

// ============================================================================
// TAXES & COUPONS
// ============================================================================
export async function listIndianStates() {
  const client = requireSupabase();
  const { data, error } = await client.from('indian_states').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function listTaxCategories() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tax_categories')
    .select('*, rates:tax_rates(*)')
    .order('name');
  if (error) throw error;
  return (data ?? []).map((cat) => ({
    ...cat,
    rates: [...(cat.rates ?? [])].sort(
      (a, b) => new Date(b.effective_from || 0).getTime() - new Date(a.effective_from || 0).getTime(),
    ),
  }));
}

export async function saveTaxCategory(payload) {
  const client = requireSupabase();
  const clean = {
    ...payload,
    name: String(payload.name || '').trim(),
    hsn_code: payload.hsn_code ? String(payload.hsn_code).trim() : null,
    description: payload.description ? String(payload.description).trim() : null,
  };
  const { data, error } = clean.id
    ? await client.from('tax_categories').update(clean).eq('id', clean.id).select().single()
    : await client.from('tax_categories').insert(clean).select().single();
  if (error) throw error;
  await logAdminAction('tax_category_saved', 'tax_category', data.id, {
    name: data.name,
    hsn_code: data.hsn_code,
  });
  return data;
}

export async function saveTaxRate(payload) {
  const client = requireSupabase();
  const cgst = Number(payload.cgst_rate || 0);
  const sgst = Number(payload.sgst_rate || 0);
  const utgst = Number(payload.utgst_rate ?? sgst);
  const igst = Number(payload.igst_rate || 0);
  const rateBps = Number.isFinite(Number(payload.rate_bps))
    ? Math.round(Number(payload.rate_bps))
    : Math.round((igst || cgst + sgst) * 100);

  const insertPayload = {
    tax_category_id: payload.tax_category_id,
    cgst_rate: cgst,
    sgst_rate: sgst,
    utgst_rate: utgst,
    igst_rate: igst,
    rate_bps: rateBps,
    label: payload.label?.trim() || `${(rateBps / 100).toFixed(rateBps % 100 === 0 ? 0 : 2)}% GST`,
    is_tax_inclusive: payload.is_tax_inclusive !== false,
    effective_from: payload.effective_from || new Date().toISOString(),
    effective_to: payload.effective_to || null,
    is_active: payload.is_active !== false,
  };

  const { data, error } = await client.from('tax_rates').insert(insertPayload).select().single();
  if (error) throw error;
  await logAdminAction('tax_rate_created', 'tax_rate', data.id, {
    cgst: data.cgst_rate,
    sgst: data.sgst_rate,
    igst: data.igst_rate,
    rate_bps: data.rate_bps,
    is_tax_inclusive: data.is_tax_inclusive,
  });
  return data;
}

export async function toggleTaxRateActive(rateId, isActive) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tax_rates')
    .update({ is_active: Boolean(isActive) })
    .eq('id', rateId)
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('tax_rate_toggled', 'tax_rate', rateId, { is_active: Boolean(isActive) });
  return data;
}

export async function listCoupons() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('coupons')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function saveCoupon(payload) {
  const client = requireSupabase();
  const clean = { ...payload, code: String(payload.code).trim().toUpperCase() };
  const { data, error } = clean.id
    ? await client.from('coupons').update(clean).eq('id', clean.id).select().single()
    : await client.from('coupons').insert(clean).select().single();
  if (error) throw error;
  await logAdminAction('coupon_saved', 'coupon', data.id, { code: data.code });
  return data;
}

export async function listDiscoveryCredits() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('discovery_credits')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}
