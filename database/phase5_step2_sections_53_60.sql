-- Vespera Phase 5 (Step 2 of 3): Sections 53B-60 (Payments, GST Engine, Invoices, Email Outbox & Pincodes)
-- Run AFTER phase5_step1_enums.sql succeeds.
-- ============================================================================
-- SECTION 53: PHASE 5 UT FLAGS, BUSINESS/PAYMENT/EMAIL SETTINGS
-- ============================================================================
-- Distinguish UTs without legislature (CGST + UTGST) vs UTs with legislature (DL, PY, JK = CGST + SGST)
ALTER TABLE public.indian_states
  ADD COLUMN IF NOT EXISTS is_ut_without_legislature BOOLEAN NOT NULL DEFAULT false;

UPDATE public.indian_states
SET is_ut_without_legislature = true
WHERE code IN ('CH', 'DH', 'LD', 'AN', 'LA');

ALTER TABLE public.invoice_settings
  ADD COLUMN IF NOT EXISTS trade_name TEXT,
  ADD COLUMN IF NOT EXISTS pan TEXT,
  ADD COLUMN IF NOT EXISTS gst_registration_mode TEXT NOT NULL DEFAULT 'unregistered'
    CHECK (gst_registration_mode IN ('unregistered', 'regular', 'composition')),
  ADD COLUMN IF NOT EXISTS shipping_tax_mode TEXT NOT NULL DEFAULT 'apportion_goods_rate'
    CHECK (shipping_tax_mode IN ('apportion_goods_rate', 'fixed_rate', 'exempt')),
  ADD COLUMN IF NOT EXISTS shipping_fixed_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (shipping_fixed_tax_rate >= 0 AND shipping_fixed_tax_rate <= 100),
  ADD COLUMN IF NOT EXISTS enable_round_off BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invoice_issue_trigger TEXT NOT NULL DEFAULT 'online_paid_cod_shipped'
    CHECK (invoice_issue_trigger IN ('online_paid_cod_shipped', 'all_confirmed', 'manual_only')),
  ADD COLUMN IF NOT EXISTS print_bank_details BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bank_details JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tax_rates
  ADD COLUMN IF NOT EXISTS rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (rate_bps >= 0 AND rate_bps <= 10000),
  ADD COLUMN IF NOT EXISTS label TEXT,
  ADD COLUMN IF NOT EXISTS utgst_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (utgst_rate >= 0 AND utgst_rate <= 100);

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS weight_grams INTEGER CHECK (weight_grams IS NULL OR weight_grams >= 0),
  ADD COLUMN IF NOT EXISTS tax_category_id UUID REFERENCES public.tax_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hsn_code_override TEXT;

-- Non-secret Razorpay gateway configuration (NEVER stores key_secret or webhook_secret)
CREATE TABLE IF NOT EXISTS public.payment_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_mode TEXT NOT NULL DEFAULT 'test' CHECK (gateway_mode IN ('test', 'live')),
  razorpay_key_id TEXT,
  online_payments_enabled BOOLEAN NOT NULL DEFAULT false,
  enabled_methods JSONB NOT NULL DEFAULT '{"upi": true, "card": true, "netbanking": true, "wallet": true}'::jsonb,
  capture_mode TEXT NOT NULL DEFAULT 'automatic' CHECK (capture_mode IN ('automatic', 'manual')),
  reservation_window_minutes INTEGER NOT NULL DEFAULT 30 CHECK (reservation_window_minutes BETWEEN 5 AND 120),
  late_payment_policy TEXT NOT NULL DEFAULT 'manual_review' CHECK (late_payment_policy IN ('manual_review', 'auto_refund')),
  post_payment_order_status order_status_enum NOT NULL DEFAULT 'confirmed',
  last_webhook_verified_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.payment_settings (gateway_mode, online_payments_enabled)
SELECT 'test', false
WHERE NOT EXISTS (SELECT 1 FROM public.payment_settings);

-- Non-secret transactional email configuration (provider API keys / SMTP passwords stay in Edge secrets)
CREATE TABLE IF NOT EXISTS public.email_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'mock' CHECK (provider IN ('mock', 'resend', 'smtp')),
  from_name TEXT NOT NULL DEFAULT 'Vespera',
  from_address TEXT,
  reply_to_address TEXT,
  enabled_events JSONB NOT NULL DEFAULT '{"order_confirmed": true, "payment_failed": true, "payment_pending": true, "shipped": true, "delivered": true, "refunded": true, "invoice_ready": true}'::jsonb,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.email_settings (provider, from_name)
SELECT 'mock', 'Vespera'
WHERE NOT EXISTS (SELECT 1 FROM public.email_settings);

-- ============================================================================
-- SECTION 54: PAYMENTS, ATTEMPTS, RAZORPAY ORDERS, WEBHOOKS & REFUNDS
-- ============================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS needs_payment_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS round_off_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  ADD COLUMN IF NOT EXISTS tax_summary_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS hsn_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS utgst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (utgst_rate_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS cgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS sgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS utgst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS igst_amount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS is_complimentary BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('razorpay', 'cod', 'manual')),
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'attempted', 'authorized', 'paid', 'failed', 'cancelled', 'pending', 'refund_pending', 'partially_refunded', 'refunded', 'disputed')
  ),
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  razorpay_payment_id TEXT UNIQUE,
  gateway_method_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  gateway_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (gateway_fee_paise >= 0),
  gateway_tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (gateway_tax_paise >= 0),
  failure_code TEXT,
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.razorpay_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  receipt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'attempted', 'paid', 'superseded', 'expired')),
  superseded BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  razorpay_order_id TEXT REFERENCES public.razorpay_orders(razorpay_order_id),
  razorpay_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'attempted', 'authorized', 'paid', 'failed', 'cancelled')),
  method_type TEXT,
  error_code TEXT,
  error_description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (order_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay')),
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT false,
  raw_payload JSONB NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'received' CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  processing_error TEXT,
  related_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  related_payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  razorpay_refund_id TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  method TEXT NOT NULL DEFAULT 'razorpay' CHECK (method IN ('razorpay', 'cod_manual', 'manual')),
  manual_reference TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  initiated_by UUID REFERENCES public.profiles(id),
  failure_reason TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (
    case_type IN (
      'amount_mismatch',
      'currency_mismatch',
      'order_mismatch',
      'duplicate_capture',
      'expired_reservation_capture',
      'stale_pending',
      'refund_failure',
      'ownership_mismatch'
    )
  ),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  resolution_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 55: INVOICE SEQUENCES, CREDIT NOTES & IMMUTABILITY TRIGGERS
-- ============================================================================
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS series_code TEXT,
  ADD COLUMN IF NOT EXISTS financial_year TEXT,
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS round_off_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pdf_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS amount_in_words TEXT,
  ADD COLUMN IF NOT EXISTS payment_method_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS payment_status_snapshot TEXT;

ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0),
  ADD COLUMN IF NOT EXISTS is_shipping_line BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_complimentary BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  series_code TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (series_code, financial_year)
);

CREATE TABLE IF NOT EXISTS public.credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number TEXT NOT NULL UNIQUE,
  series_code TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  original_invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  refund_id UUID REFERENCES public.refunds(id) ON DELETE RESTRICT,
  seller_snapshot JSONB NOT NULL,
  buyer_snapshot JSONB NOT NULL,
  place_of_supply TEXT,
  taxable_value NUMERIC(12,2) NOT NULL CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  amount_in_words TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued')),
  pdf_storage_path TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  issued_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.credit_note_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_id UUID NOT NULL REFERENCES public.credit_notes(id) ON DELETE RESTRICT,
  invoice_item_id UUID REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  description_snapshot TEXT NOT NULL,
  hsn_snapshot TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  taxable_value NUMERIC(12,2) NOT NULL CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  utgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0)
);

-- Strictly enforce immutable invoices and credit notes across all application roles
CREATE OR REPLACE FUNCTION public.prevent_issued_invoice_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Invoices and credit notes are immutable and cannot be deleted';
  END IF;
  IF TG_TABLE_NAME = 'credit_notes' OR OLD.status = 'issued' THEN
    RAISE EXCEPTION 'Issued invoices and credit notes are immutable; issue a credit note instead';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_issued_invoice_item_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Invoice and credit-note line snapshots are immutable and cannot be deleted';
  END IF;
  RAISE EXCEPTION 'Invoice and credit-note line snapshots are immutable and cannot be modified';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_issued_invoice_mutation ON public.invoices;
CREATE TRIGGER trg_prevent_issued_invoice_mutation
  BEFORE UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_mutation();

DROP TRIGGER IF EXISTS trg_prevent_credit_note_mutation ON public.credit_notes;
CREATE TRIGGER trg_prevent_credit_note_mutation
  BEFORE UPDATE OR DELETE ON public.credit_notes
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_mutation();

DROP TRIGGER IF EXISTS trg_prevent_invoice_items_mutation ON public.invoice_items;
CREATE TRIGGER trg_prevent_invoice_items_mutation
  BEFORE UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_item_mutation();

DROP TRIGGER IF EXISTS trg_prevent_credit_note_items_mutation ON public.credit_note_items;
CREATE TRIGGER trg_prevent_credit_note_items_mutation
  BEFORE UPDATE OR DELETE ON public.credit_note_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_item_mutation();

-- ============================================================================
-- SECTION 56: EMAIL OUTBOX, SERVICEABLE PINCODES, INDEXES & TRIGGERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT UNIQUE,
  email_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  template_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  last_error TEXT,
  provider_message_id TEXT,
  related_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.serviceable_pincodes (
  pincode TEXT PRIMARY KEY CHECK (pincode ~ '^[0-9]{6}$'),
  city TEXT,
  state TEXT,
  is_serviceable BOOLEAN NOT NULL DEFAULT true,
  cod_allowed BOOLEAN NOT NULL DEFAULT true,
  extra_charge NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (extra_charge >= 0),
  estimated_days TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.shipping_rules
  ADD COLUMN IF NOT EXISTS threshold_basis TEXT NOT NULL DEFAULT 'post_discount'
    CHECK (threshold_basis IN ('pre_discount', 'post_discount')),
  ADD COLUMN IF NOT EXISTS estimated_delivery_text TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_reservation_expires
  ON public.orders (reservation_expires_at)
  WHERE reservation_expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_razorpay_orders_order ON public.razorpay_orders (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_order ON public.payment_attempts (order_id, attempt_number DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON public.webhook_events (processing_status, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_refunds_payment ON public.refunds (payment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON public.refunds (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recon_cases_status ON public.payment_reconciliation_cases (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_order ON public.invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice ON public.credit_notes (original_invoice_id);
CREATE INDEX IF NOT EXISTS idx_email_outbox_pending
  ON public.email_outbox (status, next_attempt_at)
  WHERE status IN ('queued', 'failed');

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'payment_settings',
      'email_settings',
      'payments',
      'payment_attempts',
      'refunds',
      'payment_reconciliation_cases',
      'email_outbox',
      'serviceable_pincodes'
    ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- SECTION 57: ATOMIC PAYMENT, SEQUENCE, REFUND & PINCODE FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_financial_year_code(p_ts TIMESTAMPTZ DEFAULT timezone('utc', now()))
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN EXTRACT(MONTH FROM (p_ts AT TIME ZONE 'Asia/Kolkata')) >= 4 THEN
      lpad((EXTRACT(YEAR FROM (p_ts AT TIME ZONE 'Asia/Kolkata'))::INTEGER % 100)::TEXT, 2, '0')
      || '-'
      || lpad(((EXTRACT(YEAR FROM (p_ts AT TIME ZONE 'Asia/Kolkata'))::INTEGER + 1) % 100)::TEXT, 2, '0')
    ELSE
      lpad(((EXTRACT(YEAR FROM (p_ts AT TIME ZONE 'Asia/Kolkata'))::INTEGER - 1) % 100)::TEXT, 2, '0')
      || '-'
      || lpad((EXTRACT(YEAR FROM (p_ts AT TIME ZONE 'Asia/Kolkata'))::INTEGER % 100)::TEXT, 2, '0')
  END;
$$;

-- Gap-free row-locked sequence allocator (service_role / internal issuing transaction only)
CREATE OR REPLACE FUNCTION public.allocate_invoice_sequence(
  p_series_code TEXT,
  p_financial_year TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_series TEXT := upper(trim(COALESCE(p_series_code, 'VSP')));
  v_fy TEXT := trim(COALESCE(p_financial_year, public.get_financial_year_code()));
  v_next INTEGER;
BEGIN
  INSERT INTO public.invoice_sequences (series_code, financial_year, last_number)
  VALUES (v_series, v_fy, 0)
  ON CONFLICT (series_code, financial_year) DO NOTHING;

  SELECT last_number + 1 INTO v_next
  FROM public.invoice_sequences
  WHERE series_code = v_series
    AND financial_year = v_fy
  FOR UPDATE;

  UPDATE public.invoice_sequences
  SET last_number = v_next,
      updated_at = timezone('utc', now())
  WHERE series_code = v_series
    AND financial_year = v_fy;

  RETURN v_next;
END;
$$;

-- Server-side pincode serviceability lookup (reports unconfigured when table is empty)
CREATE OR REPLACE FUNCTION public.check_pincode_serviceability(p_pincode TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := trim(COALESCE(p_pincode, ''));
  v_has_rows BOOLEAN;
  v_pin RECORD;
BEGIN
  IF v_clean !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'configured', true,
      'valid_format', false,
      'serviceable', false,
      'cod_allowed', false,
      'extra_charge', 0,
      'message', 'Enter a valid 6-digit Indian PIN code.'
    );
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.serviceable_pincodes LIMIT 1) INTO v_has_rows;
  IF NOT v_has_rows THEN
    RETURN jsonb_build_object(
      'configured', false,
      'valid_format', true,
      'serviceable', true,
      'cod_allowed', true,
      'extra_charge', 0,
      'estimated_days', NULL,
      'message', 'Pincode list not configured; standard pan-India rules apply.'
    );
  END IF;

  SELECT * INTO v_pin FROM public.serviceable_pincodes WHERE pincode = v_clean;
  IF v_pin.pincode IS NULL OR NOT v_pin.is_serviceable THEN
    RETURN jsonb_build_object(
      'configured', true,
      'valid_format', true,
      'serviceable', false,
      'cod_allowed', false,
      'extra_charge', 0,
      'message', 'Sorry, delivery is currently unavailable for PIN code ' || v_clean || '.'
    );
  END IF;

  RETURN jsonb_build_object(
    'configured', true,
    'valid_format', true,
    'serviceable', true,
    'cod_allowed', v_pin.cod_allowed,
    'extra_charge', COALESCE(v_pin.extra_charge, 0),
    'estimated_days', v_pin.estimated_days,
    'city', v_pin.city,
    'state', v_pin.state
  );
END;
$$;

-- Row-locked lazy release of expired pending_payment stock reservations
CREATE OR REPLACE FUNCTION public.release_expired_payment_reservations(p_limit INTEGER DEFAULT 50)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
  v_line RECORD;
  v_count INTEGER := 0;
BEGIN
  PERFORM set_config('vespera.internal_rpc', 'on', true);

  FOR v_ord IN
    SELECT id, order_number
    FROM public.orders
    WHERE order_status::TEXT = 'pending_payment'
      AND reservation_expires_at IS NOT NULL
      AND reservation_expires_at < timezone('utc', now())
    ORDER BY reservation_expires_at ASC
    LIMIT GREATEST(1, LEAST(200, COALESCE(p_limit, 50)))
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_line IN
      SELECT variant_id, quantity
      FROM public.order_items
      WHERE order_id = v_ord.id AND variant_id IS NOT NULL
    LOOP
      UPDATE public.inventory
      SET reserved_stock = GREATEST(0, reserved_stock - v_line.quantity)
      WHERE variant_id = v_line.variant_id;
    END LOOP;

    UPDATE public.orders
    SET order_status = 'cancelled',
        payment_status = CASE WHEN payment_status::TEXT IN ('pending', 'unpaid') THEN 'cancelled'::payment_status_enum ELSE payment_status END,
        reservation_expires_at = NULL
    WHERE id = v_ord.id;

    UPDATE public.razorpay_orders
    SET status = 'expired'
    WHERE order_id = v_ord.id AND status IN ('created', 'attempted');

    UPDATE public.payments
    SET status = 'cancelled',
        failure_reason = COALESCE(failure_reason, 'Reservation window expired before payment confirmation.')
    WHERE order_id = v_ord.id AND status IN ('created', 'attempted', 'pending');

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Shared atomic confirmation routine invoked ONLY by service_role Edge Functions (verify-payment / webhook / reconcile)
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

  -- Idempotency check if already paid
  IF v_pay.id IS NOT NULL AND v_pay.status = 'paid' THEN
    IF v_pay.razorpay_payment_id IS NOT NULL AND v_pay.razorpay_payment_id <> p_razorpay_payment_id THEN
      INSERT INTO public.payment_reconciliation_cases (
        case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
      ) VALUES (
        'duplicate_capture', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
        jsonb_build_object('existing_payment_id', v_pay.razorpay_payment_id)
      );
      RETURN jsonb_build_object('status', 'flagged', 'reason', 'duplicate_capture', 'order_id', p_order_id);
    END IF;
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', p_order_id, 'payment_id', v_pay.id);
  END IF;

  -- Verify stored razorpay_order matches internal order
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

  -- Verify exact paise amount & INR currency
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

  -- Flag if order already cancelled or reservation expired prior to capture
  IF v_ord.order_status = 'cancelled' OR (v_ord.reservation_expires_at IS NOT NULL AND v_ord.reservation_expires_at < timezone('utc', now())) THEN
    INSERT INTO public.payment_reconciliation_cases (
      case_type, order_id, payment_id, razorpay_order_id, razorpay_payment_id, details
    ) VALUES (
      'expired_reservation_capture', p_order_id, v_pay.id, p_razorpay_order_id, p_razorpay_payment_id,
      jsonb_build_object('order_status', v_ord.order_status, 'expired_at', v_ord.reservation_expires_at)
    );
    PERFORM set_config('vespera.internal_rpc', 'on', true);
    UPDATE public.orders SET needs_payment_review = true, review_reason = 'Late payment captured on expired or cancelled order' WHERE id = p_order_id;
    RETURN jsonb_build_object('status', 'flagged', 'reason', 'expired_reservation_capture');
  END IF;

  SELECT * INTO v_cfg FROM public.payment_settings LIMIT 1;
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

  -- Finalize reserved inventory deduction once
  IF v_ord.payment_status <> 'paid' THEN
    FOR v_line IN
      SELECT variant_id, quantity
      FROM public.order_items
      WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      UPDATE public.inventory
      SET reserved_stock = GREATEST(0, reserved_stock - v_line.quantity),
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

-- Row-locked refund bookkeeping (guarantees total refunded <= captured paise)
CREATE OR REPLACE FUNCTION public.record_refund_atomic(
  p_payment_id UUID,
  p_amount_paise BIGINT,
  p_reason TEXT,
  p_method TEXT DEFAULT 'razorpay',
  p_idempotency_key TEXT DEFAULT NULL,
  p_razorpay_refund_id TEXT DEFAULT NULL,
  p_manual_reference TEXT DEFAULT NULL,
  p_initiated_by UUID DEFAULT NULL,
  p_initial_status TEXT DEFAULT 'pending'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pay RECORD;
  v_ord RECORD;
  v_existing RECORD;
  v_committed_paise BIGINT := 0;
  v_refund_id UUID;
  v_key TEXT := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::TEXT);
BEGIN
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be positive';
  END IF;

  SELECT * INTO v_existing FROM public.refunds WHERE idempotency_key = v_key;
  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'idempotent_hit', 'refund_id', v_existing.id, 'refund_status', v_existing.status);
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF v_pay.id IS NULL THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;
  SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id FOR UPDATE;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_committed_paise
  FROM public.refunds
  WHERE payment_id = p_payment_id AND status IN ('pending', 'processed');

  IF (v_committed_paise + p_amount_paise) > v_pay.amount_paise THEN
    RAISE EXCEPTION 'Refund amount (% paise) exceeds remaining refundable balance (% paise)',
      p_amount_paise, GREATEST(0, v_pay.amount_paise - v_committed_paise);
  END IF;

  INSERT INTO public.refunds (
    payment_id, order_id, razorpay_refund_id, idempotency_key, amount_paise,
    currency, method, manual_reference, reason, status, initiated_by,
    processed_at
  ) VALUES (
    p_payment_id, v_pay.order_id, p_razorpay_refund_id, v_key, p_amount_paise,
    'INR', p_method, NULLIF(trim(COALESCE(p_manual_reference, '')), ''), trim(COALESCE(p_reason, 'Customer refund')),
    p_initial_status, p_initiated_by,
    CASE WHEN p_initial_status = 'processed' THEN timezone('utc', now()) ELSE NULL END
  )
  RETURNING id INTO v_refund_id;

  IF p_initial_status = 'processed' THEN
    PERFORM set_config('vespera.internal_rpc', 'on', true);
    UPDATE public.payments
    SET status = CASE
      WHEN (v_committed_paise + p_amount_paise) >= amount_paise THEN 'refunded'
      ELSE 'partially_refunded'
    END
    WHERE id = p_payment_id;

    UPDATE public.orders
    SET refunded_amount = ROUND(((v_committed_paise + p_amount_paise)::NUMERIC / 100.0), 2),
        payment_status = CASE
          WHEN (v_committed_paise + p_amount_paise) >= v_pay.amount_paise THEN 'refunded'::payment_status_enum
          ELSE 'partially_refunded'::payment_status_enum
        END,
        refund_status = 'completed'
    WHERE id = v_pay.order_id;
  END IF;

  RETURN jsonb_build_object(
    'status', 'created',
    'refund_id', v_refund_id,
    'order_id', v_pay.order_id,
    'remaining_refundable_paise', GREATEST(0, v_pay.amount_paise - v_committed_paise - p_amount_paise)
  );
END;
$$;

-- ============================================================================
-- SECTION 58: PRIVATE INVOICES STORAGE, STRICT RLS & CUSTOMER SAFE VIEWS
-- ============================================================================
-- Private Storage bucket for generated PDF invoices/credit notes (no client policies; served strictly via Edge signed URLs)
INSERT INTO storage.buckets (id, name, public)
VALUES ('invoices', 'invoices', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Narrow non-sensitive customer view of payment & refund status (security_invoker preserves caller RLS)
CREATE OR REPLACE VIEW public.customer_payment_status_v
WITH (security_invoker = true) AS
SELECT
  p.id,
  p.order_id,
  p.method,
  p.status,
  p.amount_paise,
  p.currency,
  p.paid_at,
  p.failure_reason,
  p.created_at
FROM public.payments p
JOIN public.orders o ON o.id = p.order_id
WHERE o.customer_id = public.current_customer_id();

REVOKE ALL ON public.customer_payment_status_v FROM PUBLIC, anon;
GRANT SELECT ON public.customer_payment_status_v TO authenticated;

ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.razorpay_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.serviceable_pincodes ENABLE ROW LEVEL SECURITY;

-- Tighten client write policies on invoices and invoice_items (issuing via server functions only)
DROP POLICY IF EXISTS "Master admin manages invoices" ON public.invoices;
DROP POLICY IF EXISTS "Master admin manages invoice_items" ON public.invoice_items;

DROP POLICY IF EXISTS "Authorized view invoices" ON public.invoices;
CREATE POLICY "Authorized view invoices" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.has_permission('invoices', 'view'));

DROP POLICY IF EXISTS "Authorized view invoice_items" ON public.invoice_items;
CREATE POLICY "Authorized view invoice_items" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (public.has_permission('invoices', 'view'));

DROP POLICY IF EXISTS "Customers view own invoice_items" ON public.invoice_items;
CREATE POLICY "Customers view own invoice_items" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.invoices inv
      JOIN public.orders o ON o.id = inv.order_id
      WHERE inv.id = invoice_items.invoice_id
        AND o.customer_id = public.current_customer_id()
    )
  );

-- Settings policies (zero customer direct table read; only staff with settings permissions)
DROP POLICY IF EXISTS "Authorized view payment_settings" ON public.payment_settings;
CREATE POLICY "Authorized view payment_settings" ON public.payment_settings
  FOR SELECT TO authenticated
  USING (public.has_permission('settings_payments', 'manage_settings') OR public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Authorized manage payment_settings" ON public.payment_settings;
CREATE POLICY "Authorized manage payment_settings" ON public.payment_settings
  FOR ALL TO authenticated
  USING (public.has_permission('settings_payments', 'manage_settings'))
  WITH CHECK (public.has_permission('settings_payments', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized manage email_settings" ON public.email_settings;
CREATE POLICY "Authorized manage email_settings" ON public.email_settings
  FOR ALL TO authenticated
  USING (public.has_permission('settings_email', 'manage_settings'))
  WITH CHECK (public.has_permission('settings_email', 'manage_settings'));

-- Payments, Razorpay orders, attempts, webhooks, refunds & reconciliation (zero client INSERT/UPDATE/DELETE)
DROP POLICY IF EXISTS "Authorized view payments" ON public.payments;
CREATE POLICY "Authorized view payments" ON public.payments
  FOR SELECT TO authenticated
  USING (public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Customers view own payments" ON public.payments;
CREATE POLICY "Customers view own payments" ON public.payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = payments.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Authorized view razorpay_orders" ON public.razorpay_orders;
CREATE POLICY "Authorized view razorpay_orders" ON public.razorpay_orders
  FOR SELECT TO authenticated
  USING (public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Authorized view payment_attempts" ON public.payment_attempts;
CREATE POLICY "Authorized view payment_attempts" ON public.payment_attempts
  FOR SELECT TO authenticated
  USING (public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Authorized view webhook_events" ON public.webhook_events;
CREATE POLICY "Authorized view webhook_events" ON public.webhook_events
  FOR SELECT TO authenticated
  USING (public.has_permission('webhooks', 'view'));

DROP POLICY IF EXISTS "Authorized view refunds" ON public.refunds;
CREATE POLICY "Authorized view refunds" ON public.refunds
  FOR SELECT TO authenticated
  USING (public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Customers view own refunds" ON public.refunds;
CREATE POLICY "Customers view own refunds" ON public.refunds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = refunds.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Authorized view payment_reconciliation_cases" ON public.payment_reconciliation_cases;
CREATE POLICY "Authorized view payment_reconciliation_cases" ON public.payment_reconciliation_cases
  FOR SELECT TO authenticated
  USING (public.has_permission('payments', 'view'));

DROP POLICY IF EXISTS "Authorized resolve payment_reconciliation_cases" ON public.payment_reconciliation_cases;
CREATE POLICY "Authorized resolve payment_reconciliation_cases" ON public.payment_reconciliation_cases
  FOR UPDATE TO authenticated
  USING (public.has_permission('payments', 'edit'))
  WITH CHECK (public.has_permission('payments', 'edit'));

-- Invoice sequences & Credit notes (immutable; zero client write policies)
DROP POLICY IF EXISTS "Authorized view invoice_sequences" ON public.invoice_sequences;
CREATE POLICY "Authorized view invoice_sequences" ON public.invoice_sequences
  FOR SELECT TO authenticated
  USING (public.has_permission('invoices', 'view'));

DROP POLICY IF EXISTS "Authorized view credit_notes" ON public.credit_notes;
CREATE POLICY "Authorized view credit_notes" ON public.credit_notes
  FOR SELECT TO authenticated
  USING (public.has_permission('invoices', 'view'));

DROP POLICY IF EXISTS "Customers view own credit_notes" ON public.credit_notes;
CREATE POLICY "Customers view own credit_notes" ON public.credit_notes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = credit_notes.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Authorized view credit_note_items" ON public.credit_note_items;
CREATE POLICY "Authorized view credit_note_items" ON public.credit_note_items
  FOR SELECT TO authenticated
  USING (public.has_permission('invoices', 'view'));

DROP POLICY IF EXISTS "Customers view own credit_note_items" ON public.credit_note_items;
CREATE POLICY "Customers view own credit_note_items" ON public.credit_note_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.credit_notes cn
      JOIN public.orders o ON o.id = cn.order_id
      WHERE cn.id = credit_note_items.credit_note_id
        AND o.customer_id = public.current_customer_id()
    )
  );

-- Email outbox & serviceable pincodes
DROP POLICY IF EXISTS "Authorized view email_outbox" ON public.email_outbox;
CREATE POLICY "Authorized view email_outbox" ON public.email_outbox
  FOR SELECT TO authenticated
  USING (public.has_permission('settings_email', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view serviceable_pincodes" ON public.serviceable_pincodes;
CREATE POLICY "Authorized view serviceable_pincodes" ON public.serviceable_pincodes
  FOR SELECT TO authenticated
  USING (public.has_permission('shipping_settings', 'view'));

DROP POLICY IF EXISTS "Authorized manage serviceable_pincodes" ON public.serviceable_pincodes;
CREATE POLICY "Authorized manage serviceable_pincodes" ON public.serviceable_pincodes
  FOR ALL TO authenticated
  USING (public.has_permission('settings_shipping', 'manage_settings') OR public.has_permission('shipping_settings', 'manage_settings'))
  WITH CHECK (public.has_permission('settings_shipping', 'manage_settings') OR public.has_permission('shipping_settings', 'manage_settings'));

-- ============================================================================
-- SECTION 59: TRANSITIONS, PHASE 5 PERMISSIONS & FUNCTION PRIVILEGE HARDENING
-- ============================================================================
INSERT INTO public.order_status_transitions (from_status, to_status, required_resource, required_action)
VALUES
  ('pending_payment', 'confirmed', 'orders', 'edit'),
  ('pending_payment', 'payment_failed', 'orders', 'edit'),
  ('pending_payment', 'cancelled', 'orders_cancel', 'approve'),
  ('payment_failed', 'pending_payment', 'orders', 'edit'),
  ('payment_failed', 'confirmed', 'orders', 'edit'),
  ('payment_failed', 'cancelled', 'orders_cancel', 'approve'),
  ('confirmed', 'refunded', 'payments', 'approve'),
  ('cancelled', 'refunded', 'payments', 'approve'),
  ('delivered', 'refunded', 'payments', 'approve'),
  ('returned', 'refunded', 'payments', 'approve')
ON CONFLICT (from_status, to_status) DO NOTHING;

INSERT INTO public.permissions (resource, action, description)
VALUES
  ('payments', 'view', 'View online and COD payment records, attempts, and reconciliation status'),
  ('payments', 'approve', 'Issue Razorpay or manual refunds'),
  ('payments', 'edit', 'Re-sync Razorpay payments and resolve flagged reconciliation cases'),
  ('webhooks', 'view', 'Inspect payment gateway webhook logs'),
  ('webhooks', 'edit', 'Retry failed webhook event processing'),
  ('invoices', 'view', 'View and download generated tax invoices and credit notes'),
  ('invoices', 'create', 'Issue invoices and regenerate failed PDF documents'),
  ('settings_payments', 'manage_settings', 'Configure non-secret Razorpay gateway mode and rules'),
  ('settings_tax', 'manage_settings', 'Configure GST slabs, HSN codes, and shipping tax rules'),
  ('settings_invoice', 'manage_settings', 'Configure invoice series, triggers, and terms'),
  ('settings_business', 'manage_settings', 'Configure legal business name, GSTIN, PAN, and registered address'),
  ('settings_email', 'manage_settings', 'Configure transactional email sender settings and retry outbox'),
  ('settings_shipping', 'manage_settings', 'Manage shipping rules and serviceable pincodes')
ON CONFLICT (resource, action) DO NOTHING;

-- Master Admin gets all new permissions automatically
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
CROSS JOIN public.permissions pm
WHERE ar.slug = 'master_admin'
ON CONFLICT DO NOTHING;

-- Store Manager receives read-only payments & invoices only (no refund, webhook payload, or financial config access)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'payments' AND pm.action = 'view')
  OR (pm.resource = 'invoices' AND pm.action = 'view')
)
WHERE ar.slug = 'store_manager'
ON CONFLICT DO NOTHING;

-- Strict privilege boundaries on Phase 5 functions
REVOKE ALL ON FUNCTION public.get_financial_year_code(TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_pincode_serviceability(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.allocate_invoice_sequence(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_expired_payment_reservations(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_online_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, JSONB, BIGINT, BIGINT, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_refund_atomic(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_financial_year_code(TIMESTAMPTZ) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_pincode_serviceability(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.allocate_invoice_sequence(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_expired_payment_reservations(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirm_online_payment_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, JSONB, BIGINT, BIGINT, UUID, TEXT, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_refund_atomic(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;


-- ============================================================================
-- SECTION 60: PHASE 5 SERVER GST ENGINE, PLACE-OF-SUPPLY & COD SNAPSHOTS
-- ============================================================================
ALTER TABLE public.invoice_settings
  ADD COLUMN IF NOT EXISTS shipping_tax_inclusive BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.get_public_store_config()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_brand JSONB;
  v_store JSONB;
  v_tax_configured BOOLEAN;
  v_gst_mode TEXT := 'unregistered';
  v_shipping JSONB;
  v_banners JSONB;
  v_sections JSONB;
  v_categories JSONB;
  v_families JSONB;
  v_states JSONB;
  v_pay_options JSONB;
BEGIN
  SELECT jsonb_build_object(
    'brand_name', bp.brand_name,
    'tagline', bp.tagline,
    'description', bp.description,
    'brand_story', bp.brand_story,
    'logo_storage_path', bp.logo_storage_path,
    'hero_image_storage_path', bp.hero_image_storage_path,
    'contact_email', bp.contact_email,
    'contact_phone', bp.contact_phone,
    'website_url', bp.website_url,
    'social_links', bp.social_links
  ) INTO v_brand
  FROM public.brand_profiles bp
  LIMIT 1;

  SELECT jsonb_build_object(
    'store_name', ss.store_name,
    'store_email', ss.store_email,
    'store_phone', ss.store_phone,
    'store_city', ss.store_city,
    'store_state', ss.store_state,
    'store_country', ss.store_country,
    'currency', ss.currency,
    'announcement_text', ss.announcement_text,
    'dispatch_time_text', ss.dispatch_time_text,
    'maintenance_mode', COALESCE((ss.operating_settings->>'maintenance_mode')::BOOLEAN, false)
  ) INTO v_store
  FROM public.store_settings ss
  LIMIT 1;

  SELECT
    COALESCE(is_gst_confirmed, false),
    COALESCE(gst_registration_mode, 'unregistered')
  INTO v_tax_configured, v_gst_mode
  FROM public.invoice_settings
  LIMIT 1;

  -- Public non-secret payment availability summary (keys/secrets NEVER exposed)
  SELECT jsonb_build_object(
    'online_payments_enabled', COALESCE(ps.online_payments_enabled, false),
    'gateway_mode', COALESCE(ps.gateway_mode, 'test'),
    'enabled_methods', COALESCE(ps.enabled_methods, '{"upi": true, "card": true, "netbanking": true, "wallet": true}'::jsonb)
  ) INTO v_pay_options
  FROM public.payment_settings ps
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', sr.id,
    'rule_name', sr.rule_name,
    'shipping_method', sr.shipping_method,
    'flat_rate', sr.flat_rate,
    'free_shipping_threshold', sr.free_shipping_threshold,
    'threshold_basis', COALESCE(sr.threshold_basis, 'post_discount'),
    'estimated_delivery_text', sr.estimated_delivery_text,
    'cod_available', sr.cod_available,
    'cod_fee', sr.cod_fee,
    'return_shipping_policy', sr.return_shipping_policy,
    'zone_name', sz.zone_name
  ) ORDER BY sr.rule_name), '[]'::jsonb)
  INTO v_shipping
  FROM public.shipping_rules sr
  LEFT JOIN public.shipping_zones sz ON sz.id = sr.zone_id
  WHERE sr.is_active = true
    AND (sz.id IS NULL OR sz.is_active = true);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', hb.id,
    'title', hb.title,
    'banner_type', hb.banner_type,
    'subtitle', hb.subtitle,
    'cta_label', hb.cta_label,
    'cta_url', hb.cta_url,
    'desktop_image_path', hb.desktop_image_path,
    'mobile_image_path', hb.mobile_image_path,
    'display_order', hb.display_order
  ) ORDER BY hb.display_order), '[]'::jsonb)
  INTO v_banners
  FROM public.homepage_banners hb
  WHERE hb.is_published = true
    AND (hb.starts_at IS NULL OR hb.starts_at <= timezone('utc', now()))
    AND (hb.ends_at IS NULL OR hb.ends_at >= timezone('utc', now()));

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', cs.id,
    'section_key', cs.section_key,
    'section_type', cs.section_type,
    'title', cs.title,
    'body', cs.body,
    'metadata', cs.metadata,
    'display_order', cs.display_order
  ) ORDER BY cs.display_order), '[]'::jsonb)
  INTO v_sections
  FROM public.content_sections cs
  WHERE cs.is_published = true;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', pc.id,
    'parent_id', pc.parent_id,
    'name', pc.name,
    'slug', pc.slug,
    'description', pc.description,
    'display_order', pc.display_order
  ) ORDER BY pc.display_order, pc.name), '[]'::jsonb)
  INTO v_categories
  FROM public.product_categories pc
  WHERE pc.is_archived = false;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', sf.id,
    'name', sf.name,
    'slug', sf.slug,
    'description', sf.description,
    'display_order', sf.display_order
  ) ORDER BY sf.display_order, sf.name), '[]'::jsonb)
  INTO v_families
  FROM public.scent_families sf
  WHERE sf.is_archived = false;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'code', ist.code,
    'name', ist.name,
    'gst_state_code', ist.gst_state_code,
    'is_union_territory', ist.is_union_territory,
    'is_ut_without_legislature', COALESCE(ist.is_ut_without_legislature, false)
  ) ORDER BY ist.name), '[]'::jsonb)
  INTO v_states
  FROM public.indian_states ist;

  RETURN jsonb_build_object(
    'brand', COALESCE(v_brand, '{}'::jsonb),
    'store', COALESCE(v_store, '{}'::jsonb),
    'tax_configured', COALESCE(v_tax_configured, false),
    'gst_registration_mode', COALESCE(v_gst_mode, 'unregistered'),
    'payment_options', COALESCE(v_pay_options, '{"online_payments_enabled": false, "gateway_mode": "test"}'::jsonb),
    'shipping_rules', v_shipping,
    'banners', v_banners,
    'content_sections', v_sections,
    'categories', v_categories,
    'scent_families', v_families,
    'indian_states', v_states
  );
END;
$$;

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

-- Upgrade place_cod_order to store full GST component splits, HSN & payment row snapshots
CREATE OR REPLACE FUNCTION public.place_cod_order(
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
  v_line JSONB;
  v_variant_id UUID;
  v_qty INTEGER;
  v_prev_stock INTEGER;
  v_reserved INTEGER;
  v_next_stock INTEGER;
  v_threshold INTEGER;
  v_sku TEXT;
  v_coupon_id UUID;
  v_billing JSONB;
  v_pay_id UUID;
BEGIN
  IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'Idempotency key is required';
  END IF;

  SELECT id, order_number, total_amount INTO v_existing
  FROM public.orders
  WHERE idempotency_key = trim(p_idempotency_key)
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'total_amount', v_existing.total_amount,
      'idempotent_replay', true
    );
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  v_quote := public.calculate_storefront_quote(
    p_items,
    p_coupon_code,
    p_shipping_address->>'state',
    p_shipping_address->>'pincode',
    'cod'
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

  IF NOT COALESCE((v_quote->>'cod_available')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'Cash on Delivery is currently disabled for your shipping configuration or PIN code.';
  END IF;

  IF COALESCE((v_quote->>'has_stock_issue')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'One or more items in your bag are out of stock or exceed available stock.';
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

    IF v_prev_stock IS NULL OR (v_prev_stock - v_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for SKU %', COALESCE(v_sku, v_variant_id::TEXT);
    END IF;

    v_next_stock := v_prev_stock - v_qty;
    UPDATE public.inventory
      SET current_stock = v_next_stock
      WHERE inventory.variant_id = v_variant_id;

    INSERT INTO public.inventory_movements (
      variant_id, movement_type, quantity_change, previous_quantity, resulting_quantity,
      reason, reference_type
    ) VALUES (
      v_variant_id, 'sale_deduction', -v_qty, v_prev_stock, v_next_stock,
      'Storefront COD order placement', 'order'
    );

    IF v_next_stock <= v_threshold THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id
      ) VALUES (
        'low_stock',
        'Low stock alert: ' || v_sku,
        format('Variant %s stock is now %s (threshold %s).', v_sku, v_next_stock, v_threshold),
        'product_variant',
        v_variant_id::TEXT
      );
    END IF;
  END LOOP;

  v_order_number := 'VSP-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));
  v_guest_token := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  v_guest_token_hash := encode(sha256(convert_to(v_guest_token, 'UTF8')), 'hex');

  INSERT INTO public.orders (
    order_number, customer_id, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot,
    order_status, payment_status, fulfilment_status, currency,
    subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount,
    cgst_amount, sgst_amount, utgst_amount, igst_amount, round_off_amount, tax_summary_snapshot,
    place_of_supply_state, internal_notes, idempotency_key, guest_token_hash, payment_method,
    coupon_code_snapshot
  ) VALUES (
    v_order_number,
    v_customer_id,
    v_full_name,
    NULLIF(v_email, ''),
    NULLIF(v_phone, ''),
    'pending',
    'unpaid',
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
    'cod',
    v_quote->>'coupon_code'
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
  VALUES (v_order_id, 'cod', 'unpaid', (v_quote->>'grand_total')::NUMERIC, 'INR');

  INSERT INTO public.payments (
    order_id, customer_id, method, status, amount_paise, currency
  ) VALUES (
    v_order_id, v_customer_id, 'cod', 'created',
    ROUND(((v_quote->>'grand_total')::NUMERIC) * 100)::BIGINT, 'INR'
  )
  RETURNING id INTO v_pay_id;

  IF COALESCE((v_quote->>'coupon_valid')::BOOLEAN, false) THEN
    SELECT id INTO v_coupon_id FROM public.coupons WHERE code = v_quote->>'coupon_code' LIMIT 1;
    IF v_coupon_id IS NOT NULL THEN
      UPDATE public.coupons SET times_used = times_used + 1 WHERE id = v_coupon_id;
      INSERT INTO public.coupon_redemptions (coupon_id, order_id, customer_id, discount_applied)
      VALUES (v_coupon_id, v_order_id, v_customer_id, (v_quote->>'discount_amount')::NUMERIC);
    END IF;
  END IF;

  INSERT INTO public.admin_notifications (
    notification_type, title, message, related_resource_type, related_resource_id
  ) VALUES (
    'new_order',
    'New COD order: ' || v_order_number,
    format('Order %s placed for ₹%s by %s.', v_order_number, v_quote->>'grand_total', v_full_name),
    'order',
    v_order_id::TEXT
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', (v_quote->>'grand_total')::NUMERIC,
    'guest_access_token', v_guest_token,
    'payment_id', v_pay_id,
    'idempotent_replay', false
  );
END;
$$;

