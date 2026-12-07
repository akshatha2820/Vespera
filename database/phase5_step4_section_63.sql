-- Vespera Phase 5 (Step 4 / Milestone P5): Section 63
-- Run AFTER phase5_step1_enums.sql, phase5_step2_sections_53_60.sql, and phase5_step3_sections_61_62.sql succeed.

-- ============================================================================
-- SECTION 63: GUEST ORDER STATUS/PAYMENT POLLING & PENDING ORDER CANCELLATION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.track_order_public(
  p_order_number TEXT,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT;
  v_order RECORD;
  v_items JSONB;
  v_history JSONB;
  v_shipping JSONB;
  v_payment JSONB;
  v_refunds JSONB;
BEGIN
  IF p_order_number IS NULL OR trim(p_order_number) = '' OR p_token IS NULL OR trim(p_token) = '' THEN
    RETURN NULL;
  END IF;

  v_hash := encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  SELECT * INTO v_order
  FROM public.orders o
  WHERE upper(o.order_number) = upper(trim(p_order_number))
    AND o.guest_token_hash = v_hash
  LIMIT 1;

  IF v_order.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name', oi.product_name_snapshot,
    'variant_name', oi.variant_name_snapshot,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price_snapshot,
    'line_total', oi.line_total,
    'hsn_code', oi.hsn_snapshot
  )), '[]'::jsonb) INTO v_items
  FROM public.order_items oi WHERE oi.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'new_status', osh.new_status,
    'note', osh.note,
    'changed_at', osh.changed_at
  ) ORDER BY osh.changed_at ASC), '[]'::jsonb) INTO v_history
  FROM public.order_status_history osh WHERE osh.order_id = v_order.id;

  SELECT jsonb_build_object(
    'city', oa.city,
    'state', oa.state,
    'pincode', oa.pincode
  ) INTO v_shipping
  FROM public.order_addresses oa
  WHERE oa.order_id = v_order.id AND oa.address_type = 'shipping'
  LIMIT 1;

  SELECT jsonb_build_object(
    'id', p.id,
    'method', p.method,
    'status', p.status,
    'amount_paise', p.amount_paise,
    'currency', p.currency,
    'paid_at', p.paid_at,
    'failure_reason', p.failure_reason,
    'updated_at', p.updated_at
  ) INTO v_payment
  FROM public.payments p
  WHERE p.order_id = v_order.id
  ORDER BY p.created_at DESC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'amount_paise', r.amount_paise,
    'reason', r.reason,
    'status', r.status,
    'created_at', r.created_at,
    'processed_at', r.processed_at
  ) ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_refunds
  FROM public.refunds r
  WHERE r.order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'fulfilment_status', v_order.fulfilment_status,
    'payment_method', v_order.payment_method,
    'reservation_expires_at', v_order.reservation_expires_at,
    'needs_payment_review', COALESCE(v_order.needs_payment_review, false),
    'subtotal_amount', v_order.subtotal_amount,
    'discount_amount', v_order.discount_amount,
    'tax_amount', v_order.tax_amount,
    'cgst_amount', COALESCE(v_order.cgst_amount, 0),
    'sgst_amount', COALESCE(v_order.sgst_amount, 0),
    'utgst_amount', COALESCE(v_order.utgst_amount, 0),
    'igst_amount', COALESCE(v_order.igst_amount, 0),
    'round_off_amount', COALESCE(v_order.round_off_amount, 0),
    'tax_summary_snapshot', COALESCE(v_order.tax_summary_snapshot, '[]'::jsonb),
    'place_of_supply_state', v_order.place_of_supply_state,
    'shipping_amount', v_order.shipping_amount,
    'total_amount', v_order.total_amount,
    'carrier_name', v_order.carrier_name,
    'tracking_number', v_order.tracking_number,
    'tracking_url', v_order.tracking_url,
    'placed_at', v_order.placed_at,
    'shipped_at', v_order.shipped_at,
    'delivered_at', v_order.delivered_at,
    'cancellation_requested_at', v_order.cancellation_requested_at,
    'return_requested_at', v_order.return_requested_at,
    'items', v_items,
    'history', v_history,
    'shipping_summary', v_shipping,
    'payment_detail', v_payment,
    'refunds', v_refunds
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_pending_online_order(
  p_order_number TEXT,
  p_token TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT 'Customer cancelled pending online checkout'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
  v_order RECORD;
  v_res JSONB;
BEGIN
  SELECT * INTO v_order
  FROM public.orders o
  WHERE upper(o.order_number) = upper(trim(p_order_number))
    AND (
      (v_cust_id IS NOT NULL AND o.customer_id = v_cust_id)
      OR (p_token IS NOT NULL AND trim(p_token) <> '' AND o.guest_token_hash = encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex'))
    )
  LIMIT 1
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found or unauthorized';
  END IF;

  IF v_order.payment_status IN ('paid', 'partially_refunded', 'refunded') THEN
    RETURN jsonb_build_object(
      'status', 'already_paid',
      'order_id', v_order.id,
      'order_number', v_order.order_number
    );
  END IF;

  IF v_order.order_status NOT IN ('pending_payment', 'payment_failed') THEN
    RAISE EXCEPTION 'Order % cannot be released in status %', v_order.order_number, v_order.order_status;
  END IF;

  v_res := public.fail_or_cancel_online_payment_atomic(
    v_order.id,
    NULL,
    NULL,
    'cancelled',
    'CUSTOMER_CANCELLED',
    COALESCE(NULLIF(trim(p_reason), ''), 'Customer cancelled pending online order.'),
    true
  );

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, note)
  VALUES (
    v_order.id,
    v_order.order_status,
    'cancelled',
    COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled unpaid online checkout & released reserved stock.')
  );

  RETURN jsonb_build_object(
    'status', COALESCE(v_res->>'status', 'cancelled'),
    'order_id', v_order.id,
    'order_number', v_order.order_number
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_pending_online_order(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_pending_online_order(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
