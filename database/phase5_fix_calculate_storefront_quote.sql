-- Vespera Phase 5 Hotfix: Fix unassigned RECORD v_coupon in calculate_storefront_quote
-- Run this single script in Supabase SQL Editor to resolve HTTP 500 record v_coupon is not assigned yet.

CREATE OR REPLACE FUNCTION public.calculate_storefront_quote(
  p_items JSONB,
  p_coupon_code TEXT DEFAULT NULL,
  p_shipping_state TEXT DEFAULT NULL,
  p_pincode TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'cod'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
  v_item JSONB;
  v_variant_id UUID;
  v_qty INTEGER;
  v_raw_lines JSONB := '[]'::jsonb;
  v_final_lines JSONB := '[]'::jsonb;
  v_subtotal_paise BIGINT := 0;
  v_mrp_paise BIGINT := 0;
  v_discount_paise BIGINT := 0;
  v_shipping_paise BIGINT := 0;
  v_cod_fee_paise BIGINT := 0;
  v_subtotal NUMERIC(12,2) := 0;
  v_mrp_total NUMERIC(12,2) := 0;
  v_discount_total NUMERIC(12,2) := 0;
  v_coupon_discount NUMERIC(12,2) := 0;
  v_shipping_amount NUMERIC(12,2) := 0;
  v_cod_fee NUMERIC(12,2) := 0;
  v_taxable_total_paise BIGINT := 0;
  v_cgst_paise BIGINT := 0;
  v_sgst_paise BIGINT := 0;
  v_utgst_paise BIGINT := 0;
  v_igst_paise BIGINT := 0;
  v_exclusive_tax_paise BIGINT := 0;
  v_shipping_taxable_paise BIGINT := 0;
  v_shipping_tax_paise BIGINT := 0;
  v_round_off_paise BIGINT := 0;
  v_raw_payable_paise BIGINT := 0;
  v_grand_total_paise BIGINT := 0;
  v_grand_total NUMERIC(12,2) := 0;

  v_inv RECORD;
  v_store_state TEXT;
  v_tax_configured BOOLEAN := false;
  v_gst_mode TEXT := 'unregistered';
  v_gst_billable BOOLEAN := false;
  v_seller_state RECORD;
  v_delivery_state RECORD;
  v_place_supported BOOLEAN := true;
  v_supply_type TEXT := 'none';

  v_coupon RECORD;
  v_coupon_id UUID := NULL;
  v_coupon_code TEXT := NULL;
  v_coupon_valid BOOLEAN := false;
  v_coupon_message TEXT := NULL;
  v_has_coupon_scope BOOLEAN := false;
  v_line_disc_ok BOOLEAN := false;
  v_eligible_subtotal NUMERIC(12,2) := 0;
  v_eligible_paise BIGINT := 0;

  v_shipping_rule RECORD;
  v_pin_info JSONB := '{}'::jsonb;
  v_pin_serviceable BOOLEAN := true;
  v_cod_allowed BOOLEAN := false;
  v_free_threshold NUMERIC(12,2) := NULL;
  v_threshold_compare NUMERIC(12,2) := 0;
  v_has_stock_issue BOOLEAN := false;
  v_maintenance BOOLEAN := false;

  v_variant RECORD;
  v_tier_price NUMERIC(12,2);
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_avail INTEGER;
  v_tax_rec RECORD;

  v_line_gross_paise BIGINT;
  v_line_disc_paise BIGINT;
  v_alloc_disc_acc BIGINT := 0;
  v_disc_elig_indices INTEGER[] := '{}'::integer[];
  v_disc_elig_count INTEGER := 0;
  v_last_disc_idx INTEGER := 0;
  v_line_idx INTEGER := 0;
  v_rate_bps INTEGER := 0;
  v_net_paise BIGINT;
  v_line_taxable_paise BIGINT;
  v_line_tax_paise BIGINT;
  v_line_cgst_paise BIGINT;
  v_line_sgst_paise BIGINT;
  v_line_utgst_paise BIGINT;
  v_line_igst_paise BIGINT;
  v_line_final_paise BIGINT;
  v_line_inc BOOLEAN;

  v_ancillary_paise BIGINT := 0;
  v_anc_elig_net_paise BIGINT := 0;
  v_anc_acc BIGINT := 0;
  v_anc_slice BIGINT;
  v_anc_taxable BIGINT;
  v_anc_tax BIGINT;
  v_anc_cgst BIGINT;
  v_anc_sgst BIGINT;
  v_anc_utgst BIGINT;
  v_anc_igst BIGINT;
  v_anc_fixed_bps INTEGER := 0;

  v_bucket_map JSONB := '{}'::jsonb;
  v_bucket_key TEXT;
  v_bucket_cur JSONB;
  v_tax_summary JSONB := '[]'::jsonb;
  v_quote_payload TEXT;
  v_quote_hash TEXT;
BEGIN
  SELECT COALESCE((operating_settings->>'maintenance_mode')::BOOLEAN, false), store_state
  INTO v_maintenance, v_store_state
  FROM public.store_settings
  LIMIT 1;

  SELECT * INTO v_inv FROM public.invoice_settings LIMIT 1;
  v_tax_configured := COALESCE(v_inv.is_gst_confirmed, false);
  v_gst_mode := COALESCE(v_inv.gst_registration_mode, 'unregistered');

  -- Resolve seller state (never hardcoded)
  SELECT code, name, gst_state_code, COALESCE(is_ut_without_legislature, false) AS is_ut_wo_leg
  INTO v_seller_state
  FROM public.indian_states
  WHERE upper(code) = upper(trim(COALESCE(v_inv.state_code, '')))
     OR lower(name) = lower(trim(COALESCE(v_inv.state_code, v_store_state, '')))
  LIMIT 1;

  IF p_shipping_state IS NOT NULL AND trim(p_shipping_state) <> '' THEN
    SELECT code, name, gst_state_code, COALESCE(is_ut_without_legislature, false) AS is_ut_wo_leg
    INTO v_delivery_state
    FROM public.indian_states
    WHERE lower(name) = lower(trim(p_shipping_state))
       OR upper(code) = upper(trim(p_shipping_state))
    LIMIT 1;

    IF v_delivery_state.code IS NULL THEN
      v_place_supported := false;
      v_supply_type := 'unsupported';
    ELSIF v_seller_state.code IS NOT NULL AND v_delivery_state.code = v_seller_state.code THEN
      IF v_delivery_state.is_ut_wo_leg THEN
        v_supply_type := 'intra_ut';
      ELSE
        v_supply_type := 'intra_state';
      END IF;
    ELSIF v_seller_state.code IS NOT NULL THEN
      v_supply_type := 'inter_state';
    END IF;
  END IF;

  v_gst_billable := v_tax_configured AND v_gst_mode = 'regular' AND v_place_supported AND v_supply_type IN ('intra_state', 'intra_ut', 'inter_state');

  -- Step 1: Resolve product lines, effective tax slabs & HSNs
  IF p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      v_variant_id := NULLIF(v_item->>'variant_id', '')::UUID;
      v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1));

      SELECT
        pv.id, pv.sku, pv.variant_name, pv.concentration, pv.volume_ml,
        pv.mrp, pv.selling_price, pv.is_active AS variant_active,
        pv.tax_category_id AS variant_tax_category_id,
        pv.hsn_code_override,
        p.id AS product_id, p.name AS product_name, p.slug AS product_slug,
        p.category_id, p.status AS product_status,
        COALESCE(inv.available_stock, 0) AS available_stock,
        (SELECT pi.storage_path FROM public.product_images pi
         WHERE pi.product_id = p.id
         ORDER BY (pi.variant_id = pv.id) DESC NULLS LAST, pi.is_main DESC, pi.display_order
         LIMIT 1) AS image_path
      INTO v_variant
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      LEFT JOIN public.inventory inv ON inv.variant_id = pv.id
      WHERE pv.id = v_variant_id;

      IF v_variant.id IS NULL OR NOT v_variant.variant_active OR v_variant.product_status <> 'active' THEN
        v_has_stock_issue := true;
        v_raw_lines := v_raw_lines || jsonb_build_object(
          'variant_id', v_variant_id,
          'requested_quantity', v_qty,
          'available', false,
          'available_stock', 0,
          'line_total', 0,
          'issue', 'This item is currently unavailable.'
        );
        CONTINUE;
      END IF;

      v_avail := GREATEST(0, v_variant.available_stock);
      IF v_avail < v_qty THEN
        v_has_stock_issue := true;
      END IF;

      SELECT vpt.unit_price INTO v_tier_price
      FROM public.variant_price_tiers vpt
      WHERE vpt.variant_id = v_variant.id
        AND vpt.is_active = true
        AND vpt.min_quantity <= v_qty
      ORDER BY vpt.min_quantity DESC
      LIMIT 1;

      v_unit_price := COALESCE(v_tier_price, v_variant.selling_price);
      v_line_total := ROUND(v_unit_price * v_qty, 2);
      v_line_gross_paise := ROUND(v_line_total * 100)::BIGINT;
      v_subtotal_paise := v_subtotal_paise + v_line_gross_paise;
      v_mrp_paise := v_mrp_paise + ROUND(v_variant.mrp * v_qty * 100)::BIGINT;

      -- Resolve effective-dated tax category (variant override -> product assignment)
      v_tax_rec := NULL;
      SELECT
        tc.id AS tax_category_id,
        tc.name AS tax_category_name,
        COALESCE(NULLIF(trim(v_variant.hsn_code_override), ''), tc.hsn_code) AS hsn_code,
        COALESCE(
          NULLIF(tr.rate_bps, 0),
          ROUND(
            CASE
              WHEN COALESCE(tr.igst_rate, 0) > 0 THEN tr.igst_rate
              ELSE COALESCE(tr.cgst_rate, 0) + GREATEST(COALESCE(tr.sgst_rate, 0), COALESCE(tr.utgst_rate, 0))
            END * 100
          )::INTEGER,
          0
        ) AS rate_bps,
        COALESCE(tr.is_tax_inclusive, true) AS is_tax_inclusive
      INTO v_tax_rec
      FROM public.tax_categories tc
      LEFT JOIN public.product_tax_assignments pta ON pta.product_id = v_variant.product_id
      JOIN LATERAL (
        SELECT *
        FROM public.tax_rates r
        WHERE r.tax_category_id = tc.id
          AND r.is_active = true
          AND r.effective_from <= timezone('utc', now())
          AND (r.effective_to IS NULL OR r.effective_to >= timezone('utc', now()))
        ORDER BY r.effective_from DESC
        LIMIT 1
      ) tr ON true
      WHERE tc.is_active = true
        AND tc.id = COALESCE(v_variant.variant_tax_category_id, pta.tax_category_id)
      LIMIT 1;

      v_raw_lines := v_raw_lines || jsonb_build_object(
        'variant_id', v_variant.id,
        'product_id', v_variant.product_id,
        'product_name', v_variant.product_name,
        'product_slug', v_variant.product_slug,
        'category_id', v_variant.category_id,
        'variant_name', v_variant.variant_name,
        'sku', v_variant.sku,
        'concentration', v_variant.concentration,
        'volume_ml', v_variant.volume_ml,
        'image_path', v_variant.image_path,
        'mrp', v_variant.mrp,
        'unit_price', v_unit_price,
        'quantity', v_qty,
        'line_total', v_line_total,
        'line_gross_paise', v_line_gross_paise,
        'hsn_code', COALESCE(v_tax_rec.hsn_code, v_variant.hsn_code_override),
        'tax_category_name', v_tax_rec.tax_category_name,
        'rate_bps', COALESCE(v_tax_rec.rate_bps, 0),
        'is_tax_inclusive', COALESCE(v_tax_rec.is_tax_inclusive, true),
        'is_complimentary', (v_line_gross_paise = 0),
        'available', v_avail >= v_qty,
        'available_stock', v_avail,
        'issue', CASE WHEN v_avail = 0 THEN 'Out of stock' WHEN v_avail < v_qty THEN format('Only %s available', v_avail) ELSE NULL END
      );
    END LOOP;
  END IF;

  v_subtotal := ROUND(v_subtotal_paise / 100.0, 2);
  v_mrp_total := ROUND(v_mrp_paise / 100.0, 2);

  -- Step 2: Coupon validation & discount
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon
    FROM public.coupons c
    WHERE upper(c.code) = upper(trim(p_coupon_code))
    LIMIT 1;
    v_coupon_id := v_coupon.id;

    IF v_coupon.id IS NULL OR NOT v_coupon.is_active THEN
      v_coupon_message := 'Coupon code is invalid or inactive.';
    ELSIF v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > timezone('utc', now()) THEN
      v_coupon_message := 'This coupon is not active yet.';
    ELSIF v_coupon.ends_at IS NOT NULL AND v_coupon.ends_at < timezone('utc', now()) THEN
      v_coupon_message := 'This coupon has expired.';
    ELSIF v_coupon.usage_limit IS NOT NULL AND v_coupon.times_used >= v_coupon.usage_limit THEN
      v_coupon_message := 'This coupon has reached its redemption limit.';
    ELSIF v_cust_id IS NOT NULL AND v_coupon.per_customer_limit IS NOT NULL AND (
      SELECT COUNT(*) FROM public.coupon_redemptions cr
      WHERE cr.coupon_id = v_coupon.id AND cr.customer_id = v_cust_id
    ) >= v_coupon.per_customer_limit THEN
      v_coupon_message := 'You have already used this coupon the maximum number of times.';
    ELSIF v_subtotal < v_coupon.minimum_order_amount THEN
      v_coupon_message := format('Minimum order of ₹%s required for this code.', v_coupon.minimum_order_amount);
    ELSE
      v_has_coupon_scope := EXISTS (SELECT 1 FROM public.coupon_products cp WHERE cp.coupon_id = v_coupon.id)
        OR EXISTS (SELECT 1 FROM public.coupon_categories cc WHERE cc.coupon_id = v_coupon.id);

      IF v_has_coupon_scope THEN
        SELECT COALESCE(SUM((el->>'line_total')::NUMERIC), 0) INTO v_eligible_subtotal
        FROM jsonb_array_elements(v_raw_lines) el
        WHERE (el->>'available')::BOOLEAN = true
          AND (
            EXISTS (SELECT 1 FROM public.coupon_products cp WHERE cp.coupon_id = v_coupon.id AND cp.product_id = (el->>'product_id')::UUID)
            OR EXISTS (SELECT 1 FROM public.coupon_categories cc WHERE cc.coupon_id = v_coupon.id AND cc.category_id = NULLIF(el->>'category_id', '')::UUID)
          );
      ELSE
        v_eligible_subtotal := v_subtotal;
      END IF;

      IF v_eligible_subtotal <= 0 THEN
        v_coupon_message := 'Coupon does not apply to items in your bag.';
      ELSE
        IF v_coupon.discount_type = 'percentage' THEN
          v_coupon_discount := ROUND(v_eligible_subtotal * (v_coupon.discount_value / 100.0), 2);
        ELSE
          v_coupon_discount := LEAST(v_eligible_subtotal, v_coupon.discount_value);
        END IF;

        IF v_coupon.max_discount_amount IS NOT NULL THEN
          v_coupon_discount := LEAST(v_coupon_discount, v_coupon.max_discount_amount);
        END IF;
        v_coupon_discount := LEAST(v_subtotal, GREATEST(0, v_coupon_discount));
        v_coupon_valid := true;
        v_coupon_code := v_coupon.code;
        v_coupon_message := format('Applied %s', v_coupon.code);
      END IF;
    END IF;
  END IF;

  v_discount_total := v_coupon_discount;
  v_discount_paise := ROUND(v_discount_total * 100)::BIGINT;

  -- Step 3: Shipping, free-shipping threshold basis, pincode serviceability & COD rules
  IF p_pincode IS NOT NULL AND trim(p_pincode) <> '' THEN
    v_pin_info := public.check_pincode_serviceability(p_pincode);
    v_pin_serviceable := COALESCE((v_pin_info->>'serviceable')::BOOLEAN, true);
  END IF;

  SELECT sr.*
  INTO v_shipping_rule
  FROM public.shipping_rules sr
  LEFT JOIN public.shipping_zones sz ON sz.id = sr.zone_id
  WHERE sr.is_active = true
    AND (sz.id IS NULL OR sz.is_active = true)
  ORDER BY
    (CASE WHEN lower(COALESCE(p_payment_method, 'cod')) = 'cod' THEN sr.cod_available ELSE true END) DESC,
    (sr.shipping_method = 'standard') DESC,
    sr.created_at ASC
  LIMIT 1;

  IF v_shipping_rule.id IS NOT NULL THEN
    v_free_threshold := v_shipping_rule.free_shipping_threshold;
    v_cod_allowed := COALESCE(v_shipping_rule.cod_available, false)
      AND COALESCE((v_pin_info->>'cod_allowed')::BOOLEAN, true);
    v_threshold_compare := CASE
      WHEN COALESCE(v_shipping_rule.threshold_basis, 'post_discount') = 'pre_discount' THEN v_subtotal
      ELSE GREATEST(0, v_subtotal - v_discount_total)
    END;

    IF v_subtotal > 0 THEN
      IF v_free_threshold IS NOT NULL AND v_threshold_compare >= v_free_threshold THEN
        v_shipping_amount := 0;
      ELSE
        v_shipping_amount := COALESCE(v_shipping_rule.flat_rate, 0) + COALESCE((v_pin_info->>'extra_charge')::NUMERIC, 0);
      END IF;
      IF lower(COALESCE(p_payment_method, 'cod')) = 'cod' AND v_cod_allowed THEN
        v_cod_fee := COALESCE(v_shipping_rule.cod_fee, 0);
      END IF;
    END IF;
  END IF;

  v_shipping_paise := ROUND(v_shipping_amount * 100)::BIGINT;
  v_cod_fee_paise := ROUND(v_cod_fee * 100)::BIGINT;

  -- Step 4: Identify discount-eligible lines for exact remainder-safe pre-tax discount allocation
  v_line_idx := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_raw_lines)
  LOOP
    v_line_idx := v_line_idx + 1;
    IF COALESCE((v_item->>'available')::BOOLEAN, false) AND COALESCE((v_item->>'line_gross_paise')::BIGINT, 0) > 0 THEN
      v_line_disc_ok := NOT v_has_coupon_scope;
      IF NOT v_line_disc_ok AND v_coupon_id IS NOT NULL THEN
        v_line_disc_ok := EXISTS (SELECT 1 FROM public.coupon_products cp WHERE cp.coupon_id = v_coupon_id AND cp.product_id = (v_item->>'product_id')::UUID)
          OR EXISTS (SELECT 1 FROM public.coupon_categories cc WHERE cc.coupon_id = v_coupon_id AND cc.category_id = NULLIF(v_item->>'category_id', '')::UUID);
      END IF;
      IF v_line_disc_ok THEN
        v_eligible_paise := v_eligible_paise + (v_item->>'line_gross_paise')::BIGINT;
        v_disc_elig_indices := array_append(v_disc_elig_indices, v_line_idx);
        v_last_disc_idx := v_line_idx;
      END IF;
    END IF;
  END LOOP;
  v_disc_elig_count := COALESCE(array_length(v_disc_elig_indices, 1), 0);

  -- Step 5: Per-line tax & totals in integer paise
  v_line_idx := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_raw_lines)
  LOOP
    v_line_idx := v_line_idx + 1;
    v_line_gross_paise := COALESCE((v_item->>'line_gross_paise')::BIGINT, 0);

    IF v_discount_paise > 0 AND v_eligible_paise > 0 AND v_line_idx = ANY(v_disc_elig_indices) THEN
      IF v_line_idx = v_last_disc_idx THEN
        v_line_disc_paise := GREATEST(0, v_discount_paise - v_alloc_disc_acc);
      ELSE
        v_line_disc_paise := LEAST(v_line_gross_paise, FLOOR((v_discount_paise::NUMERIC * v_line_gross_paise) / v_eligible_paise)::BIGINT);
        v_alloc_disc_acc := v_alloc_disc_acc + v_line_disc_paise;
      END IF;
    ELSE
      v_line_disc_paise := 0;
    END IF;

    v_net_paise := GREATEST(0, v_line_gross_paise - v_line_disc_paise);
    v_rate_bps := CASE WHEN v_gst_billable THEN COALESCE((v_item->>'rate_bps')::INTEGER, 0) ELSE 0 END;
    v_line_inc := COALESCE((v_item->>'is_tax_inclusive')::BOOLEAN, true);

    IF v_gst_billable AND v_net_paise > 0 AND v_rate_bps > 0 THEN
      IF v_line_inc THEN
        v_line_taxable_paise := ROUND((v_net_paise::NUMERIC * 10000.0) / (10000 + v_rate_bps))::BIGINT;
        v_line_tax_paise := v_net_paise - v_line_taxable_paise;
        v_line_final_paise := v_net_paise;
      ELSE
        v_line_taxable_paise := v_net_paise;
        v_line_tax_paise := ROUND((v_line_taxable_paise::NUMERIC * v_rate_bps) / 10000.0)::BIGINT;
        v_line_final_paise := v_line_taxable_paise + v_line_tax_paise;
        v_exclusive_tax_paise := v_exclusive_tax_paise + v_line_tax_paise;
      END IF;

      IF v_supply_type = 'intra_state' THEN
        v_line_cgst_paise := ROUND(v_line_tax_paise / 2.0)::BIGINT;
        v_line_sgst_paise := v_line_tax_paise - v_line_cgst_paise;
        v_line_utgst_paise := 0;
        v_line_igst_paise := 0;
      ELSIF v_supply_type = 'intra_ut' THEN
        v_line_cgst_paise := ROUND(v_line_tax_paise / 2.0)::BIGINT;
        v_line_sgst_paise := 0;
        v_line_utgst_paise := v_line_tax_paise - v_line_cgst_paise;
        v_line_igst_paise := 0;
      ELSE
        v_line_cgst_paise := 0;
        v_line_sgst_paise := 0;
        v_line_utgst_paise := 0;
        v_line_igst_paise := v_line_tax_paise;
      END IF;

      v_bucket_key := v_rate_bps::TEXT;
      v_bucket_cur := COALESCE(v_bucket_map->v_bucket_key, jsonb_build_object(
        'rate_bps', v_rate_bps,
        'rate_pct', ROUND(v_rate_bps / 100.0, 2),
        'taxable_paise', 0,
        'cgst_paise', 0,
        'sgst_paise', 0,
        'utgst_paise', 0,
        'igst_paise', 0
      ));
      v_bucket_map := jsonb_set(v_bucket_map, ARRAY[v_bucket_key], jsonb_build_object(
        'rate_bps', v_rate_bps,
        'rate_pct', ROUND(v_rate_bps / 100.0, 2),
        'taxable_paise', (v_bucket_cur->>'taxable_paise')::BIGINT + v_line_taxable_paise,
        'cgst_paise', (v_bucket_cur->>'cgst_paise')::BIGINT + v_line_cgst_paise,
        'sgst_paise', (v_bucket_cur->>'sgst_paise')::BIGINT + v_line_sgst_paise,
        'utgst_paise', (v_bucket_cur->>'utgst_paise')::BIGINT + v_line_utgst_paise,
        'igst_paise', (v_bucket_cur->>'igst_paise')::BIGINT + v_line_igst_paise
      ));
    ELSE
      v_line_taxable_paise := v_net_paise;
      v_line_tax_paise := 0;
      v_line_cgst_paise := 0;
      v_line_sgst_paise := 0;
      v_line_utgst_paise := 0;
      v_line_igst_paise := 0;
      v_line_final_paise := v_net_paise;
    END IF;

    v_taxable_total_paise := v_taxable_total_paise + v_line_taxable_paise;
    v_cgst_paise := v_cgst_paise + v_line_cgst_paise;
    v_sgst_paise := v_sgst_paise + v_line_sgst_paise;
    v_utgst_paise := v_utgst_paise + v_line_utgst_paise;
    v_igst_paise := v_igst_paise + v_line_igst_paise;

    v_final_lines := v_final_lines || (v_item || jsonb_build_object(
      'discount_allocated', ROUND(v_line_disc_paise / 100.0, 2),
      'net_paise', v_net_paise,
      'taxable_value', ROUND(v_line_taxable_paise / 100.0, 2),
      'tax_amount', ROUND(v_line_tax_paise / 100.0, 2),
      'cgst_amount', ROUND(v_line_cgst_paise / 100.0, 2),
      'sgst_amount', ROUND(v_line_sgst_paise / 100.0, 2),
      'utgst_amount', ROUND(v_line_utgst_paise / 100.0, 2),
      'igst_amount', ROUND(v_line_igst_paise / 100.0, 2),
      'cgst_rate', CASE WHEN v_supply_type IN ('intra_state', 'intra_ut') THEN ROUND(v_rate_bps / 200.0, 2) ELSE 0 END,
      'sgst_rate', CASE WHEN v_supply_type = 'intra_state' THEN ROUND(v_rate_bps / 200.0, 2) ELSE 0 END,
      'utgst_rate', CASE WHEN v_supply_type = 'intra_ut' THEN ROUND(v_rate_bps / 200.0, 2) ELSE 0 END,
      'igst_rate', CASE WHEN v_supply_type = 'inter_state' THEN ROUND(v_rate_bps / 100.0, 2) ELSE 0 END,
      'line_payable_total', ROUND(v_line_final_paise / 100.0, 2)
    ));
  END LOOP;

  -- Step 6: Shipping & COD tax treatment
  v_ancillary_paise := v_shipping_paise + v_cod_fee_paise;
  IF v_gst_billable AND v_ancillary_paise > 0 AND COALESCE(v_inv.shipping_tax_mode, 'apportion_goods_rate') <> 'exempt' THEN
    IF COALESCE(v_inv.shipping_tax_mode, 'apportion_goods_rate') = 'fixed_rate' THEN
      v_anc_fixed_bps := ROUND(COALESCE(v_inv.shipping_fixed_tax_rate, 0) * 100)::INTEGER;
      IF v_anc_fixed_bps > 0 THEN
        IF COALESCE(v_inv.shipping_tax_inclusive, true) THEN
          v_anc_taxable := ROUND((v_ancillary_paise::NUMERIC * 10000.0) / (10000 + v_anc_fixed_bps))::BIGINT;
          v_anc_tax := v_ancillary_paise - v_anc_taxable;
        ELSE
          v_anc_taxable := v_ancillary_paise;
          v_anc_tax := ROUND((v_anc_taxable::NUMERIC * v_anc_fixed_bps) / 10000.0)::BIGINT;
          v_exclusive_tax_paise := v_exclusive_tax_paise + v_anc_tax;
        END IF;

        IF v_supply_type = 'intra_state' THEN
          v_anc_cgst := ROUND(v_anc_tax / 2.0)::BIGINT;
          v_anc_sgst := v_anc_tax - v_anc_cgst;
          v_anc_utgst := 0; v_anc_igst := 0;
        ELSIF v_supply_type = 'intra_ut' THEN
          v_anc_cgst := ROUND(v_anc_tax / 2.0)::BIGINT;
          v_anc_sgst := 0; v_anc_utgst := v_anc_tax - v_anc_cgst; v_anc_igst := 0;
        ELSE
          v_anc_cgst := 0; v_anc_sgst := 0; v_anc_utgst := 0; v_anc_igst := v_anc_tax;
        END IF;

        v_shipping_taxable_paise := v_anc_taxable;
        v_shipping_tax_paise := v_anc_tax;
        v_taxable_total_paise := v_taxable_total_paise + v_anc_taxable;
        v_cgst_paise := v_cgst_paise + v_anc_cgst;
        v_sgst_paise := v_sgst_paise + v_anc_sgst;
        v_utgst_paise := v_utgst_paise + v_anc_utgst;
        v_igst_paise := v_igst_paise + v_anc_igst;

        v_bucket_key := v_anc_fixed_bps::TEXT;
        v_bucket_cur := COALESCE(v_bucket_map->v_bucket_key, jsonb_build_object(
          'rate_bps', v_anc_fixed_bps, 'rate_pct', ROUND(v_anc_fixed_bps / 100.0, 2),
          'taxable_paise', 0, 'cgst_paise', 0, 'sgst_paise', 0, 'utgst_paise', 0, 'igst_paise', 0
        ));
        v_bucket_map := jsonb_set(v_bucket_map, ARRAY[v_bucket_key], jsonb_build_object(
          'rate_bps', v_anc_fixed_bps, 'rate_pct', ROUND(v_anc_fixed_bps / 100.0, 2),
          'taxable_paise', (v_bucket_cur->>'taxable_paise')::BIGINT + v_anc_taxable,
          'cgst_paise', (v_bucket_cur->>'cgst_paise')::BIGINT + v_anc_cgst,
          'sgst_paise', (v_bucket_cur->>'sgst_paise')::BIGINT + v_anc_sgst,
          'utgst_paise', (v_bucket_cur->>'utgst_paise')::BIGINT + v_anc_utgst,
          'igst_paise', (v_bucket_cur->>'igst_paise')::BIGINT + v_anc_igst
        ));
      END IF;
    ELSE
      -- Apportion across taxable product lines in proportion to net line value
      SELECT COALESCE(SUM((el->>'net_paise')::BIGINT), 0) INTO v_anc_elig_net_paise
      FROM jsonb_array_elements(v_final_lines) el
      WHERE COALESCE((el->>'available')::BOOLEAN, false)
        AND COALESCE((el->>'net_paise')::BIGINT, 0) > 0;

      IF v_anc_elig_net_paise > 0 THEN
        v_line_idx := 0;
        v_last_disc_idx := 0;
        FOR v_item IN SELECT * FROM jsonb_array_elements(v_final_lines)
        LOOP
          v_line_idx := v_line_idx + 1;
          IF COALESCE((v_item->>'available')::BOOLEAN, false) AND COALESCE((v_item->>'net_paise')::BIGINT, 0) > 0 THEN
            v_last_disc_idx := v_line_idx;
          END IF;
        END LOOP;

        v_line_idx := 0;
        FOR v_item IN SELECT * FROM jsonb_array_elements(v_final_lines)
        LOOP
          v_line_idx := v_line_idx + 1;
          IF COALESCE((v_item->>'available')::BOOLEAN, false) AND COALESCE((v_item->>'net_paise')::BIGINT, 0) > 0 THEN
            IF v_line_idx = v_last_disc_idx THEN
              v_anc_slice := GREATEST(0, v_ancillary_paise - v_anc_acc);
            ELSE
              v_anc_slice := FLOOR((v_ancillary_paise::NUMERIC * (v_item->>'net_paise')::BIGINT) / v_anc_elig_net_paise)::BIGINT;
              v_anc_acc := v_anc_acc + v_anc_slice;
            END IF;
            v_rate_bps := COALESCE((v_item->>'rate_bps')::INTEGER, 0);
            IF v_rate_bps > 0 AND v_anc_slice > 0 THEN
              IF COALESCE(v_inv.shipping_tax_inclusive, true) THEN
                v_anc_taxable := ROUND((v_anc_slice::NUMERIC * 10000.0) / (10000 + v_rate_bps))::BIGINT;
                v_anc_tax := v_anc_slice - v_anc_taxable;
              ELSE
                v_anc_taxable := v_anc_slice;
                v_anc_tax := ROUND((v_anc_taxable::NUMERIC * v_rate_bps) / 10000.0)::BIGINT;
                v_exclusive_tax_paise := v_exclusive_tax_paise + v_anc_tax;
              END IF;

              IF v_supply_type = 'intra_state' THEN
                v_anc_cgst := ROUND(v_anc_tax / 2.0)::BIGINT;
                v_anc_sgst := v_anc_tax - v_anc_cgst;
                v_anc_utgst := 0; v_anc_igst := 0;
              ELSIF v_supply_type = 'intra_ut' THEN
                v_anc_cgst := ROUND(v_anc_tax / 2.0)::BIGINT;
                v_anc_sgst := 0; v_anc_utgst := v_anc_tax - v_anc_cgst; v_anc_igst := 0;
              ELSE
                v_anc_cgst := 0; v_anc_sgst := 0; v_anc_utgst := 0; v_anc_igst := v_anc_tax;
              END IF;

              v_shipping_taxable_paise := v_shipping_taxable_paise + v_anc_taxable;
              v_shipping_tax_paise := v_shipping_tax_paise + v_anc_tax;
              v_taxable_total_paise := v_taxable_total_paise + v_anc_taxable;
              v_cgst_paise := v_cgst_paise + v_anc_cgst;
              v_sgst_paise := v_sgst_paise + v_anc_sgst;
              v_utgst_paise := v_utgst_paise + v_anc_utgst;
              v_igst_paise := v_igst_paise + v_anc_igst;

              v_bucket_key := v_rate_bps::TEXT;
              v_bucket_cur := COALESCE(v_bucket_map->v_bucket_key, jsonb_build_object(
                'rate_bps', v_rate_bps, 'rate_pct', ROUND(v_rate_bps / 100.0, 2),
                'taxable_paise', 0, 'cgst_paise', 0, 'sgst_paise', 0, 'utgst_paise', 0, 'igst_paise', 0
              ));
              v_bucket_map := jsonb_set(v_bucket_map, ARRAY[v_bucket_key], jsonb_build_object(
                'rate_bps', v_rate_bps, 'rate_pct', ROUND(v_rate_bps / 100.0, 2),
                'taxable_paise', (v_bucket_cur->>'taxable_paise')::BIGINT + v_anc_taxable,
                'cgst_paise', (v_bucket_cur->>'cgst_paise')::BIGINT + v_anc_cgst,
                'sgst_paise', (v_bucket_cur->>'sgst_paise')::BIGINT + v_anc_sgst,
                'utgst_paise', (v_bucket_cur->>'utgst_paise')::BIGINT + v_anc_utgst,
                'igst_paise', (v_bucket_cur->>'igst_paise')::BIGINT + v_anc_igst
              ));
            END IF;
          END IF;
        END LOOP;
      END IF;
    END IF;
  END IF;

  -- Build formatted tax summary by rate slab
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'rate_bps', (b.value->>'rate_bps')::INTEGER,
    'rate_pct', (b.value->>'rate_pct')::NUMERIC,
    'taxable_value', ROUND(((b.value->>'taxable_paise')::BIGINT) / 100.0, 2),
    'cgst_amount', ROUND(((b.value->>'cgst_paise')::BIGINT) / 100.0, 2),
    'sgst_amount', ROUND(((b.value->>'sgst_paise')::BIGINT) / 100.0, 2),
    'utgst_amount', ROUND(((b.value->>'utgst_paise')::BIGINT) / 100.0, 2),
    'igst_amount', ROUND(((b.value->>'igst_paise')::BIGINT) / 100.0, 2),
    'tax_amount', ROUND((((b.value->>'cgst_paise')::BIGINT + (b.value->>'sgst_paise')::BIGINT + (b.value->>'utgst_paise')::BIGINT + (b.value->>'igst_paise')::BIGINT) / 100.0), 2)
  ) ORDER BY (b.value->>'rate_bps')::INTEGER), '[]'::jsonb)
  INTO v_tax_summary
  FROM jsonb_each(v_bucket_map) b;

  -- Step 7: Final payable & optional rupee round-off
  v_raw_payable_paise := GREATEST(0, v_subtotal_paise - v_discount_paise + v_ancillary_paise + v_exclusive_tax_paise);
  IF COALESCE(v_inv.enable_round_off, false) THEN
    v_grand_total_paise := ROUND(v_raw_payable_paise / 100.0)::BIGINT * 100;
    v_round_off_paise := v_grand_total_paise - v_raw_payable_paise;
  ELSE
    v_grand_total_paise := v_raw_payable_paise;
    v_round_off_paise := 0;
  END IF;
  v_grand_total := ROUND(v_grand_total_paise / 100.0, 2);

  v_quote_payload := concat_ws('|',
    v_final_lines::TEXT,
    COALESCE(upper(trim(p_coupon_code)), ''),
    v_subtotal::TEXT,
    v_discount_total::TEXT,
    v_shipping_amount::TEXT,
    v_cod_fee::TEXT,
    v_cgst_paise::TEXT,
    v_sgst_paise::TEXT,
    v_utgst_paise::TEXT,
    v_igst_paise::TEXT,
    v_round_off_paise::TEXT,
    v_grand_total::TEXT,
    v_supply_type,
    v_gst_mode
  );
  v_quote_hash := encode(sha256(convert_to(v_quote_payload, 'UTF8')), 'hex');

  RETURN jsonb_build_object(
    'lines', v_final_lines,
    'subtotal', v_subtotal,
    'mrp_total', v_mrp_total,
    'savings_from_mrp', GREATEST(0, v_mrp_total - v_subtotal),
    'coupon_code', v_coupon_code,
    'coupon_valid', v_coupon_valid,
    'coupon_message', v_coupon_message,
    'discount_amount', v_discount_total,
    'shipping_amount', v_shipping_amount,
    'free_shipping_threshold', v_free_threshold,
    'free_shipping_remaining', CASE
      WHEN v_free_threshold IS NULL THEN NULL
      ELSE GREATEST(0, v_free_threshold - CASE WHEN COALESCE(v_shipping_rule.threshold_basis, 'post_discount') = 'pre_discount' THEN v_subtotal ELSE GREATEST(0, v_subtotal - v_discount_total) END)
    END,
    'pincode_serviceable', v_pin_serviceable,
    'pincode_message', v_pin_info->>'message',
    'cod_available', v_cod_allowed,
    'cod_fee', v_cod_fee,
    'tax_configured', v_tax_configured,
    'gst_registration_mode', v_gst_mode,
    'place_of_supply_supported', v_place_supported,
    'supply_type', v_supply_type,
    'taxable_value', ROUND(v_taxable_total_paise / 100.0, 2),
    'cgst_amount', ROUND(v_cgst_paise / 100.0, 2),
    'sgst_amount', ROUND(v_sgst_paise / 100.0, 2),
    'utgst_amount', ROUND(v_utgst_paise / 100.0, 2),
    'igst_amount', ROUND(v_igst_paise / 100.0, 2),
    'tax_amount', ROUND((v_cgst_paise + v_sgst_paise + v_utgst_paise + v_igst_paise) / 100.0, 2),
    'shipping_taxable_amount', ROUND(v_shipping_taxable_paise / 100.0, 2),
    'shipping_tax_amount', ROUND(v_shipping_tax_paise / 100.0, 2),
    'round_off_amount', ROUND(v_round_off_paise / 100.0, 2),
    'tax_summary', v_tax_summary,
    'grand_total', v_grand_total,
    'has_stock_issue', v_has_stock_issue,
    'maintenance_mode', v_maintenance,
    'quote_hash', v_quote_hash
  );
END;
$$;
