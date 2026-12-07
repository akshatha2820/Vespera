-- Vespera Phase 5 (Step 3 of 3 / Milestone P4): Sections 61-62
-- Run AFTER phase5_step1_enums.sql and phase5_step2_sections_53_60.sql succeed.

-- ============================================================================
-- SECTION 61: TIMED ONLINE STOCK RESERVATION (place_online_order)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.place_online_order(
  p_idempotency_key TEXT,
  p_quote_hash TEXT,
  p_customer JSONB,
  p_shipping_address JSONB,
  p_billing_address JSONB DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_coupon_code TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_existing RECORD;
  v_pay_cfg RECORD;
  v_quote JSONB;
  v_uid UUID := auth.uid();
  v_customer_id UUID;
  v_email TEXT;
  v_phone TEXT;
  v_full_name TEXT;
  v_order_id UUID;
  v_order_number TEXT;
  v_guest_token TEXT;
  v_guest_token_hash TEXT;
  v_window_mins INTEGER := 30;
  v_expires_at TIMESTAMPTZ;
  v_line JSONB;
  v_variant_id UUID;
  v_qty INTEGER;
  v_prev_stock INTEGER;
  v_reserved INTEGER;
  v_avail INTEGER;
  v_threshold INTEGER;
  v_sku TEXT;
  v_billing JSONB;
  v_pay_id UUID;
BEGIN
  IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'Idempotency key is required';
  END IF;

  -- Lazily release expired holds before checking stock & creating reservation
  PERFORM public.release_expired_payment_reservations(50);

  SELECT id, order_number, total_amount, reservation_expires_at
  INTO v_existing
  FROM public.orders
  WHERE idempotency_key = trim(p_idempotency_key)
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'total_amount', v_existing.total_amount,
      'amount_paise', ROUND(v_existing.total_amount * 100)::BIGINT,
      'reservation_expires_at', v_existing.reservation_expires_at,
      'idempotent_replay', true
    );
  END IF;

  SELECT * INTO v_pay_cfg FROM public.payment_settings LIMIT 1;
  IF NOT COALESCE(v_pay_cfg.online_payments_enabled, false) THEN
    RAISE EXCEPTION 'Online payment is currently disabled. Please choose Cash on Delivery or check back later.';
  END IF;
  v_window_mins := GREATEST(5, LEAST(120, COALESCE(v_pay_cfg.reservation_window_minutes, 30)));

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  v_quote := public.calculate_storefront_quote(
    p_items,
    p_coupon_code,
    p_shipping_address->>'state',
    p_shipping_address->>'pincode',
    'razorpay'
  );

  IF COALESCE((v_quote->>'maintenance_mode')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'Store is temporarily in maintenance mode.';
  END IF;

  IF NOT COALESCE((v_quote->>'place_of_supply_supported')::BOOLEAN, true) THEN
    RAISE EXCEPTION 'Delivery is currently supported only within Indian states and Union Territories.';
  END IF;

  IF NOT COALESCE((v_quote->>'pincode_serviceable')::BOOLEAN, true) THEN
    RAISE EXCEPTION '%', COALESCE(v_quote->>'pincode_message', 'Selected PIN code is not serviceable.');
  END IF;

  IF COALESCE((v_quote->>'has_stock_issue')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'One or more items in your bag are out of stock or exceed available stock.';
  END IF;

  IF COALESCE((v_quote->>'grand_total')::NUMERIC, 0) <= 0 THEN
    RAISE EXCEPTION 'Zero-value orders do not require an online gateway payment.';
  END IF;

  IF p_quote_hash IS NOT NULL AND trim(p_quote_hash) <> '' AND v_quote->>'quote_hash' <> trim(p_quote_hash) THEN
    RAISE EXCEPTION 'Prices, stock, or offers changed since your last quote. Please review your updated summary.';
  END IF;

  v_email := lower(trim(COALESCE(p_customer->>'email', '')));
  v_phone := trim(COALESCE(p_customer->>'phone', ''));
  v_full_name := trim(COALESCE(p_customer->>'full_name', p_shipping_address->>'recipient_name', 'Customer'));

  IF v_uid IS NOT NULL THEN
    SELECT id INTO v_customer_id FROM public.customers WHERE auth_user_id = v_uid LIMIT 1;
    IF v_customer_id IS NULL THEN
      SELECT id INTO v_customer_id FROM public.ensure_customer_profile(v_full_name, v_phone);
    END IF;
  ELSE
    IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      RAISE EXCEPTION 'A valid email address is required.';
    END IF;
    SELECT id INTO v_customer_id FROM public.customers WHERE lower(email) = v_email LIMIT 1;
    IF v_customer_id IS NULL THEN
      INSERT INTO public.customers (full_name, email, phone)
      VALUES (v_full_name, v_email, NULLIF(v_phone, ''))
      RETURNING id INTO v_customer_id;
    END IF;
  END IF;

  -- Lock & RESERVE inventory (current_stock stays untouched until confirm_online_payment_atomic)
  FOR v_line IN SELECT * FROM jsonb_array_elements(v_quote->'lines')
  LOOP
    v_variant_id := (v_line->>'variant_id')::UUID;
    v_qty := (v_line->>'quantity')::INTEGER;

    SELECT inv.current_stock, inv.reserved_stock, inv.low_stock_threshold, pv.sku
      INTO v_prev_stock, v_reserved, v_threshold, v_sku
      FROM public.inventory inv
      JOIN public.product_variants pv ON pv.id = inv.variant_id
      WHERE inv.variant_id = v_variant_id
      FOR UPDATE OF inv;

    v_avail := COALESCE(v_prev_stock, 0) - COALESCE(v_reserved, 0);
    IF v_prev_stock IS NULL OR v_avail < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for SKU %', COALESCE(v_sku, v_variant_id::TEXT);
    END IF;

    UPDATE public.inventory
      SET reserved_stock = reserved_stock + v_qty
      WHERE inventory.variant_id = v_variant_id;

    INSERT INTO public.inventory_movements (
      variant_id, movement_type, quantity_change, previous_quantity, resulting_quantity,
      reason, reference_type
    ) VALUES (
      v_variant_id, 'order_reservation', -v_qty, v_avail, v_avail - v_qty,
      'Timed stock reservation for online payment', 'order'
    );
  END LOOP;

  v_expires_at := timezone('utc', now()) + make_interval(mins => v_window_mins);
  v_order_number := 'VSP-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));
  v_guest_token := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  v_guest_token_hash := encode(sha256(convert_to(v_guest_token, 'UTF8')), 'hex');

  INSERT INTO public.orders (
    order_number, customer_id, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot,
    order_status, payment_status, fulfilment_status, currency,
    subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount,
    cgst_amount, sgst_amount, utgst_amount, igst_amount, round_off_amount, tax_summary_snapshot,
    place_of_supply_state, internal_notes, idempotency_key, guest_token_hash, payment_method,
    coupon_code_snapshot, reservation_expires_at
  ) VALUES (
    v_order_number,
    v_customer_id,
    v_full_name,
    NULLIF(v_email, ''),
    NULLIF(v_phone, ''),
    'pending_payment',
    'pending',
    'unfulfilled',
    'INR',
    (v_quote->>'subtotal')::NUMERIC,
    (v_quote->>'discount_amount')::NUMERIC,
    (v_quote->>'tax_amount')::NUMERIC,
    ((v_quote->>'shipping_amount')::NUMERIC + (v_quote->>'cod_fee')::NUMERIC),
    (v_quote->>'grand_total')::NUMERIC,
    COALESCE((v_quote->>'cgst_amount')::NUMERIC, 0),
    COALESCE((v_quote->>'sgst_amount')::NUMERIC, 0),
    COALESCE((v_quote->>'utgst_amount')::NUMERIC, 0),
    COALESCE((v_quote->>'igst_amount')::NUMERIC, 0),
    COALESCE((v_quote->>'round_off_amount')::NUMERIC, 0),
    COALESCE(v_quote->'tax_summary', '[]'::jsonb),
    p_shipping_address->>'state',
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    trim(p_idempotency_key),
    v_guest_token_hash,
    'razorpay',
    v_quote->>'coupon_code',
    v_expires_at
  )
  RETURNING id INTO v_order_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_quote->'lines')
  LOOP
    INSERT INTO public.order_items (
      order_id, product_id, variant_id,
      product_name_snapshot, variant_name_snapshot, sku_snapshot,
      selected_size_snapshot, concentration_snapshot,
      quantity, mrp_snapshot, unit_price_snapshot, discount_snapshot,
      tax_classification_snapshot, hsn_snapshot,
      cgst_rate_snapshot, sgst_rate_snapshot, utgst_rate_snapshot, igst_rate_snapshot,
      cgst_amount_snapshot, sgst_amount_snapshot, utgst_amount_snapshot, igst_amount_snapshot,
      taxable_value, tax_amount, line_total, is_complimentary
    ) VALUES (
      v_order_id,
      (v_line->>'product_id')::UUID,
      (v_line->>'variant_id')::UUID,
      v_line->>'product_name',
      v_line->>'variant_name',
      v_line->>'sku',
      CASE WHEN v_line->>'volume_ml' IS NOT NULL THEN (v_line->>'volume_ml') || ' ml' ELSE NULL END,
      v_line->>'concentration',
      (v_line->>'quantity')::INTEGER,
      (v_line->>'mrp')::NUMERIC,
      (v_line->>'unit_price')::NUMERIC,
      COALESCE((v_line->>'discount_allocated')::NUMERIC, 0),
      v_line->>'tax_category_name',
      v_line->>'hsn_code',
      COALESCE((v_line->>'cgst_rate')::NUMERIC, 0),
      COALESCE((v_line->>'sgst_rate')::NUMERIC, 0),
      COALESCE((v_line->>'utgst_rate')::NUMERIC, 0),
      COALESCE((v_line->>'igst_rate')::NUMERIC, 0),
      COALESCE((v_line->>'cgst_amount')::NUMERIC, 0),
      COALESCE((v_line->>'sgst_amount')::NUMERIC, 0),
      COALESCE((v_line->>'utgst_amount')::NUMERIC, 0),
      COALESCE((v_line->>'igst_amount')::NUMERIC, 0),
      COALESCE((v_line->>'taxable_value')::NUMERIC, (v_line->>'line_total')::NUMERIC),
      COALESCE((v_line->>'tax_amount')::NUMERIC, 0),
      COALESCE((v_line->>'line_payable_total')::NUMERIC, (v_line->>'line_total')::NUMERIC),
      COALESCE((v_line->>'is_complimentary')::BOOLEAN, false)
    );
  END LOOP;

  INSERT INTO public.order_addresses (
    order_id, address_type, recipient_name, phone,
    address_line1, address_line2, city, state, pincode, country
  ) VALUES (
    v_order_id, 'shipping',
    p_shipping_address->>'recipient_name',
    p_shipping_address->>'phone',
    p_shipping_address->>'address_line1',
    NULLIF(p_shipping_address->>'address_line2', ''),
    p_shipping_address->>'city',
    p_shipping_address->>'state',
    p_shipping_address->>'pincode',
    'India'
  );

  v_billing := COALESCE(p_billing_address, p_shipping_address);
  INSERT INTO public.order_addresses (
    order_id, address_type, recipient_name, phone,
    address_line1, address_line2, city, state, pincode, country
  ) VALUES (
    v_order_id, 'billing',
    v_billing->>'recipient_name',
    v_billing->>'phone',
    v_billing->>'address_line1',
    NULLIF(v_billing->>'address_line2', ''),
    v_billing->>'city',
    v_billing->>'state',
    v_billing->>'pincode',
    'India'
  );

  INSERT INTO public.order_payments (order_id, method, status, amount, currency)
  VALUES (v_order_id, 'razorpay', 'pending', (v_quote->>'grand_total')::NUMERIC, 'INR');

  INSERT INTO public.payments (
    order_id, customer_id, method, status, amount_paise, currency
  ) VALUES (
    v_order_id, v_customer_id, 'razorpay', 'created',
    ROUND(((v_quote->>'grand_total')::NUMERIC) * 100)::BIGINT, 'INR'
  )
  RETURNING id INTO v_pay_id;

  INSERT INTO public.admin_notifications (
    notification_type, title, message, related_resource_type, related_resource_id
  ) VALUES (
    'new_order',
    'Online Checkout Initiated: ' || v_order_number,
    format('Order %s created (₹%s) — awaiting Razorpay payment confirmation.', v_order_number, v_quote->>'grand_total'),
    'order',
    v_order_id::TEXT
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', (v_quote->>'grand_total')::NUMERIC,
    'amount_paise', ROUND(((v_quote->>'grand_total')::NUMERIC) * 100)::BIGINT,
    'reservation_expires_at', v_expires_at,
    'guest_access_token', v_guest_token,
    'payment_id', v_pay_id,
    'idempotent_replay', false
  );
END;
$$;

-- ============================================================================
-- SECTION 62: LATE-PAYMENT RE-CHECK, FAILURE MONOTONICITY & EDGE RATE LIMITING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_edge_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 0)
);

ALTER TABLE public.payment_edge_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Master admin views payment_edge_rate_limits" ON public.payment_edge_rate_limits;
CREATE POLICY "Master admin views payment_edge_rate_limits" ON public.payment_edge_rate_limits
  FOR SELECT TO authenticated
  USING (public.has_role('master_admin'));

CREATE OR REPLACE FUNCTION public.check_payment_rate_limit(
  p_bucket TEXT,
  p_max_calls INTEGER DEFAULT 30,
  p_window_seconds INTEGER DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_window INTERVAL := make_interval(secs => GREATEST(5, COALESCE(p_window_seconds, 60)));
BEGIN
  IF p_bucket IS NULL OR trim(p_bucket) = '' THEN
    RETURN true;
  END IF;

  INSERT INTO public.payment_edge_rate_limits (bucket_key, window_started_at, attempt_count)
  VALUES (trim(p_bucket), v_now, 0)
  ON CONFLICT (bucket_key) DO NOTHING;

  SELECT * INTO v_row
  FROM public.payment_edge_rate_limits
  WHERE bucket_key = trim(p_bucket)
  FOR UPDATE;

  IF v_row.window_started_at + v_window <= v_now THEN
    UPDATE public.payment_edge_rate_limits
    SET window_started_at = v_now,
        attempt_count = 1
    WHERE bucket_key = trim(p_bucket);
    RETURN true;
  END IF;

  IF v_row.attempt_count >= GREATEST(1, COALESCE(p_max_calls, 30)) THEN
    RETURN false;
  END IF;

  UPDATE public.payment_edge_rate_limits
  SET attempt_count = attempt_count + 1
  WHERE bucket_key = trim(p_bucket);

  RETURN true;
END;
$$;

-- Upgrade confirmation routine for §4.4 expired-reservation atomic stock re-check
CREATE OR REPLACE FUNCTION public.confirm_online_payment_atomic(
  p_order_id UUID,
  p_razorpay_order_id TEXT,
  p_razorpay_payment_id TEXT,
  p_amount_paise BIGINT,
  p_currency TEXT,
  p_gateway_method JSONB DEFAULT '{}'::jsonb,
  p_fee_paise BIGINT DEFAULT 0,
  p_tax_paise BIGINT DEFAULT 0,
  p_caller_customer_id UUID DEFAULT NULL,
  p_caller_guest_token_hash TEXT DEFAULT NULL,
  p_require_ownership_check BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
  v_rzp RECORD;
  v_pay RECORD;
  v_cfg RECORD;
  v_line RECORD;
  v_expected_paise BIGINT;
  v_next_order_status order_status_enum;
  v_coupon RECORD;
  v_is_expired_or_cancelled BOOLEAN := false;
  v_can_reclaim_stock BOOLEAN := true;
  v_inv RECORD;
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found', 'message', 'Order not found');
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE order_id = p_order_id AND method = 'razorpay'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF p_require_ownership_check THEN
    IF NOT (
      (p_caller_customer_id IS NOT NULL AND v_ord.customer_id = p_caller_customer_id)
      OR (p_caller_guest_token_hash IS NOT NULL AND v_ord.guest_token_hash = p_caller_guest_token_hash)
    ) THEN
      INSERT INTO public.payment_reconciliation_cases (
        case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
      ) VALUES (
        'ownership_mismatch', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
        jsonb_build_object('order_number', v_ord.order_number)
      );
      RETURN jsonb_build_object('status', 'flagged', 'reason', 'ownership_mismatch');
    END IF;
  END IF;

  -- Terminal idempotency check
  IF v_pay.id IS NOT NULL AND v_pay.status IN ('paid', 'refund_pending', 'partially_refunded', 'refunded') THEN
    IF v_pay.razorpay_payment_id IS NOT NULL AND v_pay.razorpay_payment_id <> p_razorpay_payment_id THEN
      INSERT INTO public.payment_reconciliation_cases (
        case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
      ) VALUES (
        'duplicate_capture', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
        jsonb_build_object('existing_payment_id', v_pay.razorpay_payment_id)
      );
      SELECT * INTO v_cfg FROM public.payment_settings LIMIT 1;
      RETURN jsonb_build_object(
        'status', 'flagged',
        'reason', 'duplicate_capture',
        'order_id', p_order_id,
        'auto_refund', COALESCE(v_cfg.late_payment_policy = 'auto_refund', false)
      );
    END IF;
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', p_order_id, 'payment_id', v_pay.id);
  END IF;

  SELECT * INTO v_rzp
  FROM public.razorpay_orders
  WHERE order_id = p_order_id
    AND razorpay_order_id = p_razorpay_order_id
  FOR UPDATE;

  IF v_rzp.id IS NULL THEN
    INSERT INTO public.payment_reconciliation_cases (
      case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
    ) VALUES (
      'order_mismatch', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
      jsonb_build_object('order_number', v_ord.order_number)
    );
    PERFORM set_config('vespera.internal_rpc', 'on', true);
    UPDATE public.orders SET needs_payment_review = true, review_reason = 'Razorpay order mismatch' WHERE id = p_order_id;
    RETURN jsonb_build_object('status', 'flagged', 'reason', 'order_mismatch');
  END IF;

  v_expected_paise := round(v_ord.total_amount * 100)::BIGINT;
  IF upper(COALESCE(p_currency, '')) <> 'INR' OR p_amount_paise IS DISTINCT FROM v_expected_paise THEN
    INSERT INTO public.payment_reconciliation_cases (
      case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
    ) VALUES (
      CASE WHEN upper(COALESCE(p_currency, '')) <> 'INR' THEN 'currency_mismatch' ELSE 'amount_mismatch' END,
      p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
      jsonb_build_object('expected_paise', v_expected_paise, 'received_paise', p_amount_paise, 'currency', p_currency)
    );
    PERFORM set_config('vespera.internal_rpc', 'on', true);
    UPDATE public.orders SET needs_payment_review = true, review_reason = 'Amount or currency mismatch' WHERE id = p_order_id;
    RETURN jsonb_build_object('status', 'flagged', 'reason', 'amount_or_currency_mismatch');
  END IF;

  SELECT * INTO v_cfg FROM public.payment_settings LIMIT 1;

  v_is_expired_or_cancelled := v_ord.order_status = 'cancelled'
    OR (v_ord.reservation_expires_at IS NOT NULL AND v_ord.reservation_expires_at < timezone('utc', now()));

  -- Re-check available stock atomically if reservation expired or order was cancelled (§4.4)
  IF v_is_expired_or_cancelled THEN
    FOR v_line IN
      SELECT variant_id, quantity FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      SELECT inv.current_stock, inv.reserved_stock INTO v_inv
      FROM public.inventory inv
      WHERE inv.variant_id = v_line.variant_id
      FOR UPDATE OF inv;

      IF v_inv IS NULL OR (
        CASE
          WHEN v_ord.order_status = 'cancelled' THEN (v_inv.current_stock - v_inv.reserved_stock) < v_line.quantity
          ELSE v_inv.current_stock < v_line.quantity
        END
      ) THEN
        v_can_reclaim_stock := false;
      END IF;
    END LOOP;

    IF NOT v_can_reclaim_stock THEN
      INSERT INTO public.payment_reconciliation_cases (
        case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
      ) VALUES (
        'expired_reservation_capture', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
        jsonb_build_object('order_status', v_ord.order_status, 'expired_at', v_ord.reservation_expires_at, 'stock_unavailable', true)
      );
      PERFORM set_config('vespera.internal_rpc', 'on', true);
      UPDATE public.orders
      SET needs_payment_review = true,
          review_reason = 'Late captured payment on expired reservation with insufficient stock'
      WHERE id = p_order_id;

      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_role_slug
      ) VALUES (
        'security_alert',
        'Payment Review Needed: ' || v_ord.order_number,
        format('Late capture (%s) on expired/cancelled order %s without available stock.', p_razorpay_payment_id, v_ord.order_number),
        'order',
        p_order_id::TEXT,
        'master_admin'
      );

      RETURN jsonb_build_object(
        'status', 'flagged',
        'reason', 'expired_reservation_capture',
        'order_id', p_order_id,
        'payment_id', v_pay.id,
        'auto_refund', COALESCE(v_cfg.late_payment_policy = 'auto_refund', false)
      );
    END IF;
  END IF;

  v_next_order_status := COALESCE(v_cfg.post_payment_order_status, 'confirmed'::order_status_enum);
  PERFORM set_config('vespera.internal_rpc', 'on', true);

  IF v_pay.id IS NULL THEN
    INSERT INTO public.payments (
      order_id, customer_id, method, status, amount_paise, currency,
      razorpay_payment_id, gateway_method_detail, gateway_fee_paise, gateway_tax_paise, paid_at
    ) VALUES (
      p_order_id, v_ord.customer_id, 'razorpay', 'paid', p_amount_paise, 'INR',
      p_razorpay_payment_id, COALESCE(p_gateway_method, '{}'::jsonb), GREATEST(0, COALESCE(p_fee_paise, 0)), GREATEST(0, COALESCE(p_tax_paise, 0)), timezone('utc', now())
    )
    RETURNING * INTO v_pay;
  ELSE
    UPDATE public.payments
    SET status = 'paid',
        razorpay_payment_id = p_razorpay_payment_id,
        gateway_method_detail = COALESCE(p_gateway_method, '{}'::jsonb),
        gateway_fee_paise = GREATEST(0, COALESCE(p_fee_paise, 0)),
        gateway_tax_paise = GREATEST(0, COALESCE(p_tax_paise, 0)),
        paid_at = COALESCE(paid_at, timezone('utc', now())),
        failure_code = NULL,
        failure_reason = NULL
    WHERE id = v_pay.id;
  END IF;

  UPDATE public.razorpay_orders SET status = 'paid' WHERE id = v_rzp.id;

  IF v_ord.payment_status <> 'paid' THEN
    FOR v_line IN
      SELECT variant_id, quantity
      FROM public.order_items
      WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      UPDATE public.inventory
      SET reserved_stock = CASE
            WHEN v_ord.order_status = 'cancelled' THEN reserved_stock
            ELSE GREATEST(0, reserved_stock - v_line.quantity)
          END,
          current_stock = GREATEST(0, current_stock - v_line.quantity)
      WHERE variant_id = v_line.variant_id;

      INSERT INTO public.inventory_movements (
        variant_id, movement_type, quantity_change, previous_quantity, resulting_quantity,
        reason, reference_type, reference_id
      )
      SELECT
        inv.variant_id,
        'sale_deduction',
        -v_line.quantity,
        inv.current_stock + v_line.quantity,
        inv.current_stock,
        'Online payment confirmed: ' || v_ord.order_number,
        'order',
        p_order_id::TEXT
      FROM public.inventory inv
      WHERE inv.variant_id = v_line.variant_id;
    END LOOP;

    IF v_ord.coupon_code_snapshot IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.coupon_redemptions WHERE order_id = p_order_id
    ) THEN
      SELECT * INTO v_coupon FROM public.coupons WHERE lower(code) = lower(v_ord.coupon_code_snapshot) FOR UPDATE;
      IF v_coupon.id IS NOT NULL AND v_ord.discount_amount > 0 THEN
        INSERT INTO public.coupon_redemptions (coupon_id, order_id, customer_id, discount_applied)
        VALUES (v_coupon.id, p_order_id, v_ord.customer_id, v_ord.discount_amount);
        UPDATE public.coupons SET times_used = times_used + 1 WHERE id = v_coupon.id;
      END IF;
    END IF;
  END IF;

  UPDATE public.orders
  SET payment_status = 'paid',
      order_status = v_next_order_status,
      reservation_expires_at = NULL,
      needs_payment_review = false,
      review_reason = NULL
  WHERE id = p_order_id;

  INSERT INTO public.order_payments (
    order_id, payment_method, provider, provider_payment_id, provider_order_id, amount, currency, status, paid_at
  ) VALUES (
    p_order_id, 'razorpay', 'razorpay', p_razorpay_payment_id, p_razorpay_order_id,
    v_ord.total_amount, 'INR', 'paid', timezone('utc', now())
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.email_outbox (
    idempotency_key, email_type, recipient_email, subject, related_order_id, template_data
  ) VALUES (
    'order-confirmed-' || p_order_id::TEXT,
    'order_confirmed',
    COALESCE(v_ord.customer_email_snapshot, ''),
    'Vespera Order Confirmed — ' || v_ord.order_number,
    p_order_id,
    jsonb_build_object(
      'order_id', p_order_id,
      'order_number', v_ord.order_number,
      'customer_name', v_ord.customer_name_snapshot,
      'total_amount', v_ord.total_amount,
      'razorpay_payment_id', p_razorpay_payment_id
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'status', 'confirmed',
    'order_id', p_order_id,
    'order_number', v_ord.order_number,
    'payment_id', v_pay.id
  );
END;
$$;

-- Monotonic payment failure / attempt recording (never downgrades paid payments)
CREATE OR REPLACE FUNCTION public.fail_or_cancel_online_payment_atomic(
  p_order_id UUID,
  p_razorpay_order_id TEXT DEFAULT NULL,
  p_razorpay_payment_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'failed',
  p_error_code TEXT DEFAULT NULL,
  p_error_description TEXT DEFAULT NULL,
  p_release_reservation BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
  v_pay RECORD;
  v_line RECORD;
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE order_id = p_order_id AND method = 'razorpay'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  -- Monotonicity guard (§4.2): never downgrade paid or refunded state
  IF v_pay.id IS NOT NULL AND v_pay.status IN ('paid', 'refund_pending', 'partially_refunded', 'refunded') THEN
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', p_order_id);
  END IF;
  IF v_ord.payment_status IN ('paid', 'partially_refunded', 'refunded') THEN
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', p_order_id);
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  IF v_pay.id IS NOT NULL THEN
    UPDATE public.payments
    SET status = CASE WHEN p_status = 'cancelled' THEN 'cancelled' ELSE 'failed' END,
        razorpay_payment_id = COALESCE(razorpay_payment_id, p_razorpay_payment_id),
        failure_code = COALESCE(p_error_code, failure_code),
        failure_reason = COALESCE(p_error_description, failure_reason)
    WHERE id = v_pay.id;
  END IF;

  IF p_razorpay_order_id IS NOT NULL THEN
    UPDATE public.payment_attempts
    SET status = CASE WHEN p_status = 'cancelled' THEN 'cancelled' ELSE 'failed' END,
        razorpay_payment_id = COALESCE(razorpay_payment_id, p_razorpay_payment_id),
        error_code = COALESCE(p_error_code, error_code),
        error_description = COALESCE(p_error_description, error_description)
    WHERE order_id = p_order_id
      AND razorpay_order_id = p_razorpay_order_id
      AND status NOT IN ('paid', 'authorized');
  END IF;

  IF p_release_reservation AND v_ord.order_status IN ('pending_payment', 'payment_failed') THEN
    FOR v_line IN
      SELECT variant_id, quantity FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      UPDATE public.inventory
      SET reserved_stock = GREATEST(0, reserved_stock - v_line.quantity)
      WHERE variant_id = v_line.variant_id;
    END LOOP;

    UPDATE public.orders
    SET order_status = 'cancelled',
        payment_status = CASE WHEN p_status = 'cancelled' THEN 'cancelled'::payment_status_enum ELSE 'failed'::payment_status_enum END,
        reservation_expires_at = NULL
    WHERE id = p_order_id;
  ELSIF v_ord.order_status IN ('pending_payment', 'payment_failed') THEN
    UPDATE public.orders
    SET order_status = CASE WHEN p_status = 'cancelled' THEN v_ord.order_status ELSE 'payment_failed'::order_status_enum END,
        payment_status = CASE WHEN p_status = 'cancelled' THEN 'cancelled'::payment_status_enum ELSE 'failed'::payment_status_enum END
    WHERE id = p_order_id;
  END IF;

  RETURN jsonb_build_object(
    'status', CASE WHEN p_status = 'cancelled' THEN 'cancelled' ELSE 'failed' END,
    'order_id', p_order_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_online_order(TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_online_order(TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.check_payment_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_payment_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.confirm_online_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, JSONB, BIGINT, BIGINT, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_online_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, JSONB, BIGINT, BIGINT, UUID, TEXT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.fail_or_cancel_online_payment_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_or_cancel_online_payment_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;
