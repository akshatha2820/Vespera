-- ============================================================================
-- VESPERA — CONSOLIDATED SUPABASE DATABASE SETUP SCRIPT
-- File: database/database_setup.sql
--
-- EXECUTION NOTES:
-- 1. Execute this script manually in the Supabase SQL Editor on a clean project
--    (or after backing up any existing tables and checking for name conflicts).
-- 2. Non-destructive by design: contains NO DROP TABLE or DROP SCHEMA commands.
-- 3. Monetary columns use NUMERIC(12,2) (INR) with non-negative CHECK constraints.
-- 4. Stock quantities use INTEGER; timestamps use UTC TIMESTAMPTZ.
-- 5. Seeds ONLY system roles, permissions, default currency INR, and Vespera
--    brand name. Zero fake fragrances, prices, orders, customers, or GST rates.
-- ============================================================================

-- ============================================================================
-- SECTION 1: EXECUTION SAFETY PRE-CHECK
-- ============================================================================
-- Before running on an existing project, inspect current tables with:
-- SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;

-- ============================================================================
-- SECTION 2: REQUIRED EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 3: CUSTOM ENUMS AND LOOKUP STRUCTURES
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE product_type_enum AS ENUM (
    'extrait_de_parfum',
    'eau_de_parfum',
    'travel_atomizer',
    'discovery_sample_set',
    'curated_duo_set',
    'gift_packaging'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE product_status_enum AS ENUM ('draft', 'active', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE image_type_enum AS ENUM ('main', 'gallery', 'bottle', 'packaging', 'lifestyle');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE note_tier_enum AS ENUM ('top', 'heart', 'base');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE supplier_status_enum AS ENUM ('active', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE movement_type_enum AS ENUM (
    'opening_stock',
    'purchase_receipt',
    'manual_adjustment',
    'order_reservation',
    'order_release',
    'sale_deduction',
    'return_receipt',
    'damage_or_loss',
    'correction'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE discount_type_enum AS ENUM ('percentage', 'fixed_amount');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status_enum AS ENUM (
    'pending',
    'confirmed',
    'processing',
    'shipped',
    'delivered',
    'cancelled',
    'returned'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_status_enum AS ENUM (
    'unpaid',
    'authorized',
    'paid',
    'failed',
    'partially_refunded',
    'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE fulfilment_status_enum AS ENUM (
    'unfulfilled',
    'packed',
    'dispatched',
    'in_transit',
    'delivered',
    'returned'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_type_enum AS ENUM ('tax_invoice', 'credit_note');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_status_enum AS ENUM ('draft', 'issued', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_type_enum AS ENUM (
    'low_stock',
    'new_order',
    'order_status',
    'product_published',
    'stock_receipt',
    'system_alert'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE permission_action_enum AS ENUM (
    'view',
    'create',
    'edit',
    'delete',
    'approve',
    'export',
    'manage_settings'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- SECTION 4: SHARED TIMESTAMP FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- SECTION 5: PROFILES AND ADMINISTRATIVE ROLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.admin_roles(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  assigned_by UUID REFERENCES public.profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 6: PERMISSIONS AND ROLE-PERMISSION MAPPINGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource TEXT NOT NULL,
  action permission_action_enum NOT NULL,
  description TEXT,
  UNIQUE (resource, action)
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_permission_overrides (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  granted BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, permission_id)
);

-- ============================================================================
-- SECTION 7: BRAND AND STORE SETTINGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.brand_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_name TEXT NOT NULL,
  tagline TEXT,
  description TEXT,
  brand_story TEXT,
  logo_storage_path TEXT,
  hero_image_storage_path TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  website_url TEXT,
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name TEXT NOT NULL DEFAULT 'Vespera',
  store_email TEXT,
  store_phone TEXT,
  store_address_line1 TEXT,
  store_address_line2 TEXT,
  store_city TEXT,
  store_state TEXT,
  store_pincode TEXT,
  store_country TEXT NOT NULL DEFAULT 'India',
  currency TEXT NOT NULL DEFAULT 'INR',
  time_zone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  notification_preferences JSONB NOT NULL DEFAULT '{"low_stock": true, "new_order": true}'::jsonb,
  operating_settings JSONB NOT NULL DEFAULT '{"maintenance_mode": false}'::jsonb,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.invoice_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_business_name TEXT,
  gstin TEXT,
  registered_address TEXT,
  state_code TEXT,
  invoice_prefix TEXT,
  next_sequence_number INTEGER NOT NULL DEFAULT 1 CHECK (next_sequence_number >= 1),
  credit_note_prefix TEXT,
  terms_and_notes TEXT,
  is_gst_confirmed BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 8: PRODUCT CATEGORIES AND SCENT CLASSIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.product_categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE TABLE IF NOT EXISTS public.scent_families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.scent_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  note_group TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 9: PRODUCTS AND VARIANTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  reference_sku TEXT UNIQUE,
  product_type product_type_enum NOT NULL,
  category_id UUID REFERENCES public.product_categories(id) ON DELETE SET NULL,
  scent_family_id UUID REFERENCES public.scent_families(id) ON DELETE SET NULL,
  concentration TEXT,
  scent_profile TEXT,
  short_description TEXT,
  description TEXT,
  ingredients_info TEXT,
  usage_info TEXT,
  status product_status_enum NOT NULL DEFAULT 'draft',
  is_featured BOOLEAN NOT NULL DEFAULT false,
  seo_title TEXT,
  seo_description TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  variant_name TEXT NOT NULL,
  concentration TEXT,
  volume_ml INTEGER CHECK (volume_ml IS NULL OR volume_ml > 0),
  packaging_type TEXT,
  colour TEXT,
  mrp NUMERIC(12,2) NOT NULL CHECK (mrp >= 0),
  selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0 AND selling_price <= mrp),
  discount_amount NUMERIC(12,2) GENERATED ALWAYS AS (mrp - selling_price) STORED,
  currency TEXT NOT NULL DEFAULT 'INR',
  price_effective_from TIMESTAMPTZ,
  price_effective_to TIMESTAMPTZ,
  weight_grams NUMERIC(8,2) CHECK (weight_grams IS NULL OR weight_grams >= 0),
  dimensions_cm TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.discovery_kit_items (
  kit_variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  included_variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  PRIMARY KEY (kit_variant_id, included_variant_id),
  CHECK (kit_variant_id <> included_variant_id)
);

CREATE TABLE IF NOT EXISTS public.product_scent_notes (
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  scent_note_id UUID NOT NULL REFERENCES public.scent_notes(id) ON DELETE CASCADE,
  tier note_tier_enum NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, scent_note_id, tier)
);

-- ============================================================================
-- SECTION 10: PRODUCT IMAGES (Supabase Storage paths only, no binary blobs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_main BOOLEAN NOT NULL DEFAULT false,
  image_type image_type_enum NOT NULL DEFAULT 'gallery',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 11: SUPPLIERS AND SUPPLIER ASSOCIATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_name TEXT NOT NULL,
  supplier_category TEXT,
  contact_person TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  gstin TEXT,
  notes TEXT,
  status supplier_status_enum NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.supplier_products (
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  supplier_sku TEXT,
  notes TEXT,
  PRIMARY KEY (supplier_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.stock_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name_snapshot TEXT NOT NULL,
  supplier_gstin_snapshot TEXT,
  received_by UUID REFERENCES public.profiles(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.stock_receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES public.stock_receipts(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
  unit_cost NUMERIC(12,2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  batch_number TEXT,
  notes TEXT
);

-- ============================================================================
-- SECTION 12: INVENTORY AND STOCK MOVEMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.inventory (
  variant_id UUID PRIMARY KEY REFERENCES public.product_variants(id) ON DELETE CASCADE,
  current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0 AND reserved_stock <= current_stock),
  available_stock INTEGER GENERATED ALWAYS AS (current_stock - reserved_stock) STORED,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  movement_type movement_type_enum NOT NULL,
  quantity_change INTEGER NOT NULL,
  previous_quantity INTEGER NOT NULL CHECK (previous_quantity >= 0),
  resulting_quantity INTEGER NOT NULL CHECK (resulting_quantity >= 0),
  reason TEXT NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 13: TAX CATEGORIES AND TAX CONFIGURATION (GST)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tax_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  hsn_code TEXT,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.tax_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_category_id UUID NOT NULL REFERENCES public.tax_categories(id) ON DELETE CASCADE,
  cgst_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (cgst_rate >= 0 AND cgst_rate <= 100),
  sgst_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (sgst_rate >= 0 AND sgst_rate <= 100),
  igst_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (igst_rate >= 0 AND igst_rate <= 100),
  is_tax_inclusive BOOLEAN NOT NULL DEFAULT true,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  effective_to TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_tax_assignments (
  product_id UUID PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  tax_category_id UUID NOT NULL REFERENCES public.tax_categories(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 14: COUPONS AND PROMOTIONS (Separate from Discovery Credits)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  discount_type discount_type_enum NOT NULL,
  discount_value NUMERIC(12,2) NOT NULL CHECK (discount_value >= 0),
  minimum_order_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (minimum_order_amount >= 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_customer_limit INTEGER CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
  times_used INTEGER NOT NULL DEFAULT 0 CHECK (times_used >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.coupon_products (
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  PRIMARY KEY (coupon_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.coupon_categories (
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.product_categories(id) ON DELETE CASCADE,
  PRIMARY KEY (coupon_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  order_id UUID,
  customer_id UUID,
  discount_applied NUMERIC(12,2) NOT NULL CHECK (discount_applied >= 0),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Kept strictly separate from promotional coupons; rules remain blocked pending owner confirmation.
CREATE TABLE IF NOT EXISTS public.discovery_credits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_email TEXT,
  credit_code TEXT NOT NULL UNIQUE,
  credit_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  remaining_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending_rules',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 15: CUSTOMERS AND ADDRESSES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT UNIQUE,
  phone TEXT,
  notes TEXT,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label TEXT,
  recipient_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL CHECK (pincode ~ '^[0-9]{6}$'),
  country TEXT NOT NULL DEFAULT 'India',
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 16: ORDERS AND ORDER-ITEM SNAPSHOTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name_snapshot TEXT NOT NULL,
  customer_email_snapshot TEXT,
  customer_phone_snapshot TEXT,
  order_status order_status_enum NOT NULL DEFAULT 'pending',
  payment_status payment_status_enum NOT NULL DEFAULT 'unpaid',
  fulfilment_status fulfilment_status_enum NOT NULL DEFAULT 'unfulfilled',
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  shipping_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  refunded_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  place_of_supply_state TEXT,
  is_test_data BOOLEAN NOT NULL DEFAULT false,
  internal_notes TEXT,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.order_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  address_type TEXT NOT NULL CHECK (address_type IN ('shipping', 'billing')),
  recipient_name TEXT NOT NULL,
  phone TEXT,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India',
  UNIQUE (order_id, address_type)
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  variant_name_snapshot TEXT NOT NULL,
  sku_snapshot TEXT NOT NULL,
  selected_size_snapshot TEXT,
  concentration_snapshot TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  mrp_snapshot NUMERIC(12,2) CHECK (mrp_snapshot IS NULL OR mrp_snapshot >= 0),
  unit_price_snapshot NUMERIC(12,2) NOT NULL CHECK (unit_price_snapshot >= 0),
  discount_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_snapshot >= 0),
  tax_classification_snapshot TEXT,
  cgst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 0,
  sgst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 0,
  igst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 0,
  taxable_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (taxable_value >= 0),
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status order_status_enum,
  new_status order_status_enum NOT NULL,
  changed_by UUID REFERENCES public.profiles(id),
  note TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 17: INVOICE RECORDS AND INVOICE SNAPSHOTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  invoice_type invoice_type_enum NOT NULL DEFAULT 'tax_invoice',
  status invoice_status_enum NOT NULL DEFAULT 'draft',
  reference_invoice_id UUID REFERENCES public.invoices(id),
  seller_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  buyer_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  place_of_supply TEXT,
  taxable_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  shipping_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  issued_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description_snapshot TEXT NOT NULL,
  sku_snapshot TEXT NOT NULL,
  hsn_snapshot TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  taxable_value NUMERIC(12,2) NOT NULL CHECK (taxable_value >= 0),
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0)
);

-- ============================================================================
-- SECTION 18: SHIPPING SETTINGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.shipping_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_name TEXT NOT NULL UNIQUE,
  states_or_pincodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.shipping_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID REFERENCES public.shipping_zones(id) ON DELETE CASCADE,
  rule_name TEXT NOT NULL,
  shipping_method TEXT NOT NULL DEFAULT 'standard',
  flat_rate NUMERIC(12,2) CHECK (flat_rate IS NULL OR flat_rate >= 0),
  free_shipping_threshold NUMERIC(12,2) CHECK (free_shipping_threshold IS NULL OR free_shipping_threshold >= 0),
  weight_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  cod_available BOOLEAN NOT NULL DEFAULT false,
  cod_fee NUMERIC(12,2) CHECK (cod_fee IS NULL OR cod_fee >= 0),
  return_shipping_policy TEXT,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 19: HOMEPAGE BANNERS AND CONTENT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.homepage_banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  banner_type TEXT NOT NULL DEFAULT 'campaign',
  subtitle TEXT,
  cta_label TEXT,
  cta_url TEXT,
  desktop_image_path TEXT,
  mobile_image_path TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT false,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.content_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_key TEXT NOT NULL UNIQUE,
  section_type TEXT NOT NULL DEFAULT 'editorial',
  title TEXT NOT NULL,
  body TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 20: NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_type notification_type_enum NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_resource_type TEXT,
  related_resource_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 21: ACTIVITY LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id),
  actor_email TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 22: DATABASE FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_active_staff(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    WHERE p.id = check_user_id
      AND p.is_active = true
      AND ur.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_role(target_slug TEXT, check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    WHERE p.id = check_user_id
      AND p.is_active = true
      AND ur.is_active = true
      AND ar.slug = target_slug
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(
  target_resource TEXT,
  target_action permission_action_enum,
  check_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    WHERE p.id = check_user_id
      AND p.is_active = true
      AND ur.is_active = true
      AND (
        ar.slug = 'master_admin'
        OR (
          EXISTS (
            SELECT 1
            FROM public.role_permissions rp
            JOIN public.permissions pm ON pm.id = rp.permission_id
            WHERE rp.role_id = ar.id
              AND pm.resource = target_resource
              AND pm.action = target_action
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.user_permission_overrides upo
            JOIN public.permissions pm ON pm.id = upo.permission_id
            WHERE upo.user_id = p.id
              AND pm.resource = target_resource
              AND pm.action = target_action
              AND upo.granted = false
          )
        )
        OR EXISTS (
          SELECT 1
          FROM public.user_permission_overrides upo
          JOIN public.permissions pm ON pm.id = upo.permission_id
          WHERE upo.user_id = p.id
            AND pm.resource = target_resource
            AND pm.action = target_action
            AND upo.granted = true
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS TABLE (
  role_slug TEXT,
  role_name TEXT,
  resource TEXT,
  action permission_action_enum
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ar.slug, ar.name, pm.resource, pm.action
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  JOIN public.permissions pm ON (
    ar.slug = 'master_admin'
    OR EXISTS (
      SELECT 1 FROM public.role_permissions rp
      WHERE rp.role_id = ar.id AND rp.permission_id = pm.id
    )
    OR EXISTS (
      SELECT 1 FROM public.user_permission_overrides upo
      WHERE upo.user_id = p.id AND upo.permission_id = pm.id AND upo.granted = true
    )
  )
  WHERE p.id = auth.uid()
    AND p.is_active = true
    AND ur.is_active = true
    AND NOT EXISTS (
      SELECT 1 FROM public.user_permission_overrides upo
      WHERE upo.user_id = p.id AND upo.permission_id = pm.id AND upo.granted = false
    );
$$;

CREATE OR REPLACE FUNCTION public.record_activity_log(
  p_action TEXT,
  p_resource_type TEXT,
  p_resource_id TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_email TEXT;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Forbidden: active staff session required';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.activity_logs (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (auth.uid(), v_email, p_action, p_resource_type, p_resource_id, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Concurrency-safe inventory adjustment
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_variant_id UUID,
  p_movement_type movement_type_enum,
  p_quantity_delta INTEGER,
  p_reason TEXT,
  p_reference_type TEXT DEFAULT 'manual',
  p_reference_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  variant_id UUID,
  previous_stock INTEGER,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_prev INTEGER;
  v_reserved INTEGER;
  v_next INTEGER;
  v_threshold INTEGER;
  v_sku TEXT;
BEGIN
  IF NOT public.has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: inventory edit permission required';
  END IF;

  IF p_quantity_delta = 0 THEN
    RAISE EXCEPTION 'Quantity change cannot be zero';
  END IF;

  INSERT INTO public.inventory (variant_id, current_stock, reserved_stock)
  VALUES (p_variant_id, 0, 0)
  ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING;

  SELECT inv.current_stock, inv.reserved_stock, inv.low_stock_threshold, pv.sku
    INTO v_prev, v_reserved, v_threshold, v_sku
    FROM public.inventory inv
    JOIN public.product_variants pv ON pv.id = inv.variant_id
    WHERE inv.variant_id = p_variant_id
    FOR UPDATE OF inv;

  v_next := v_prev + p_quantity_delta;
  IF v_next < v_reserved THEN
    RAISE EXCEPTION 'Resulting stock (%) cannot be less than reserved stock (%)', v_next, v_reserved;
  END IF;

  UPDATE public.inventory
    SET current_stock = v_next
    WHERE inventory.variant_id = p_variant_id;

  INSERT INTO public.inventory_movements (
    variant_id, movement_type, quantity_change, previous_quantity, resulting_quantity,
    reason, reference_type, reference_id, created_by
  ) VALUES (
    p_variant_id, p_movement_type, p_quantity_delta, v_prev, v_next,
    p_reason, p_reference_type, p_reference_id, auth.uid()
  );

  IF v_next <= v_threshold THEN
    INSERT INTO public.admin_notifications (
      notification_type, title, message, related_resource_type, related_resource_id
    ) VALUES (
      'low_stock',
      'Low stock alert: ' || v_sku,
      format('Variant %s stock is now %s (threshold %s).', v_sku, v_next, v_threshold),
      'product_variant',
      p_variant_id::TEXT
    );
  END IF;

  PERFORM public.record_activity_log(
    'inventory_adjusted',
    'inventory',
    p_variant_id::TEXT,
    jsonb_build_object('delta', p_quantity_delta, 'previous', v_prev, 'resulting', v_next, 'reason', p_reason)
  );

  RETURN QUERY SELECT p_variant_id, v_prev, v_next;
END;
$$;

-- Prevent circular category hierarchy
CREATE OR REPLACE FUNCTION public.prevent_category_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_curr UUID;
BEGIN
  v_curr := NEW.parent_id;
  WHILE v_curr IS NOT NULL LOOP
    IF v_curr = NEW.id THEN
      RAISE EXCEPTION 'Circular product category relationship is not allowed';
    END IF;
    SELECT parent_id INTO v_curr FROM public.product_categories WHERE id = v_curr;
  END LOOP;
  RETURN NEW;
END;
$$;

-- Prevent silent modification of issued invoices
CREATE OR REPLACE FUNCTION public.prevent_issued_invoice_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'issued' THEN
    RAISE EXCEPTION 'Issued invoices are immutable; issue a credit note instead';
  END IF;
  RETURN NEW;
END;
$$;

-- Prevent non-Master-Admin self-escalation
CREATE OR REPLACE FUNCTION public.prevent_self_master_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
BEGIN
  SELECT slug INTO v_target_slug FROM public.admin_roles WHERE id = NEW.role_id;
  IF auth.uid() IS NOT NULL AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'Only an active Master Admin can assign or modify staff roles';
  END IF;
  IF auth.uid() = NEW.user_id AND TG_OP = 'UPDATE' AND v_target_slug <> 'master_admin' THEN
    RAISE EXCEPTION 'Master Admin cannot demote their own active role via client';
  END IF;
  RETURN NEW;
END;
$$;

-- Record order status changes automatically
CREATE OR REPLACE FUNCTION public.log_order_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.order_status IS DISTINCT FROM NEW.order_status THEN
    INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by)
    VALUES (
      NEW.id,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.order_status ELSE NULL END,
      NEW.order_status,
      auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;

-- One-time manual Master Admin bootstrap (executed by owner via Supabase SQL Editor)
CREATE OR REPLACE FUNCTION public.bootstrap_first_master_admin(target_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_role_id UUID;
  v_existing INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_existing
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ar.slug = 'master_admin' AND ur.is_active = true;

  IF v_existing > 0 THEN
    RAISE EXCEPTION 'Bootstrap locked: an active Master Admin already exists';
  END IF;

  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower(trim(target_email))
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for % — create user in Supabase Auth first.', target_email;
  END IF;

  SELECT id INTO v_role_id FROM public.admin_roles WHERE slug = 'master_admin';

  INSERT INTO public.profiles (id, email, full_name, is_active)
  VALUES (v_user_id, lower(trim(target_email)), 'Master Admin', true)
  ON CONFLICT (id) DO UPDATE SET is_active = true, email = EXCLUDED.email;

  INSERT INTO public.user_roles (user_id, role_id, is_active)
  VALUES (v_user_id, v_role_id, true)
  ON CONFLICT (user_id) DO UPDATE SET role_id = v_role_id, is_active = true;

  RETURN v_user_id;
END;
$$;

-- Master-Admin-only customer lifetime value
CREATE OR REPLACE FUNCTION public.get_customer_lifetime_value(p_customer_id UUID)
RETURNS NUMERIC(12,2)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total NUMERIC(12,2);
BEGIN
  IF NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'Forbidden: financial lifetime value restricted to Master Admin';
  END IF;

  SELECT COALESCE(SUM(total_amount - refunded_amount), 0.00)
    INTO v_total
    FROM public.orders
    WHERE customer_id = p_customer_id
      AND order_status NOT IN ('cancelled')
      AND is_test_data = false;

  RETURN v_total;
END;
$$;

-- ============================================================================
-- SECTION 23: DATABASE TRIGGERS
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'profiles', 'admin_roles', 'user_roles', 'brand_profiles', 'store_settings',
      'invoice_settings', 'product_categories', 'scent_families', 'products',
      'product_variants', 'product_images', 'suppliers', 'inventory', 'tax_categories',
      'tax_rates', 'product_tax_assignments', 'coupons', 'customers', 'customer_addresses',
      'orders', 'shipping_zones', 'shipping_rules', 'homepage_banners', 'content_sections'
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

DROP TRIGGER IF EXISTS trg_prevent_category_cycle ON public.product_categories;
CREATE TRIGGER trg_prevent_category_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_category_cycle();

DROP TRIGGER IF EXISTS trg_prevent_issued_invoice_mutation ON public.invoices;
CREATE TRIGGER trg_prevent_issued_invoice_mutation
  BEFORE UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_issued_invoice_mutation();

DROP TRIGGER IF EXISTS trg_prevent_self_master_admin ON public.user_roles;
CREATE TRIGGER trg_prevent_self_master_admin
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_master_admin();

DROP TRIGGER IF EXISTS trg_log_order_status_change ON public.orders;
CREATE TRIGGER trg_log_order_status_change
  AFTER INSERT OR UPDATE OF order_status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_status_change();

-- ============================================================================
-- SECTION 24: INDEXES AND CONSTRAINTS
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_products_status ON public.products(status);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_family ON public.products(scent_family_id);
CREATE INDEX IF NOT EXISTS idx_variants_product ON public.product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_images_product ON public.product_images(product_id, display_order);
CREATE INDEX IF NOT EXISTS idx_movements_variant ON public.inventory_movements(variant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(order_status, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.admin_notifications(is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);

-- ============================================================================
-- SECTION 25: ROW LEVEL SECURITY ENABLEMENT
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END;
$$;

-- ============================================================================
-- SECTION 26: RLS POLICIES
-- ============================================================================
-- Profiles & RBAC
DROP POLICY IF EXISTS "Staff view own or staff list" ON public.profiles;
CREATE POLICY "Staff view own or staff list" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_permission('staff', 'view'));

DROP POLICY IF EXISTS "Master admin manages profiles" ON public.profiles;
CREATE POLICY "Master admin manages profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Active staff read roles and permissions" ON public.admin_roles;
CREATE POLICY "Active staff read roles and permissions" ON public.admin_roles
  FOR SELECT TO authenticated USING (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff read permissions" ON public.permissions;
CREATE POLICY "Active staff read permissions" ON public.permissions
  FOR SELECT TO authenticated USING (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff read role_permissions" ON public.role_permissions;
CREATE POLICY "Active staff read role_permissions" ON public.role_permissions
  FOR SELECT TO authenticated USING (public.is_active_staff());

DROP POLICY IF EXISTS "Master admin manages role_permissions" ON public.role_permissions;
CREATE POLICY "Master admin manages role_permissions" ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Staff view own role; Master admin manages user_roles" ON public.user_roles;
CREATE POLICY "Staff view own role; Master admin manages user_roles" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission('staff', 'view'));

DROP POLICY IF EXISTS "Master admin manages user_roles" ON public.user_roles;
CREATE POLICY "Master admin manages user_roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Master admin manages user_permission_overrides" ON public.user_permission_overrides;
CREATE POLICY "Master admin manages user_permission_overrides" ON public.user_permission_overrides
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

-- Brand & Settings
DROP POLICY IF EXISTS "Staff view brand_profiles" ON public.brand_profiles;
CREATE POLICY "Staff view brand_profiles" ON public.brand_profiles
  FOR SELECT TO authenticated USING (public.is_active_staff());
DROP POLICY IF EXISTS "Authorized staff edit brand_profiles" ON public.brand_profiles;
CREATE POLICY "Authorized staff edit brand_profiles" ON public.brand_profiles
  FOR ALL TO authenticated
  USING (public.has_permission('website_settings', 'manage_settings'))
  WITH CHECK (public.has_permission('website_settings', 'manage_settings'));

DROP POLICY IF EXISTS "Staff view store_settings" ON public.store_settings;
CREATE POLICY "Staff view store_settings" ON public.store_settings
  FOR SELECT TO authenticated USING (public.has_permission('website_settings', 'view'));
DROP POLICY IF EXISTS "Master admin manages store_settings" ON public.store_settings;
CREATE POLICY "Master admin manages store_settings" ON public.store_settings
  FOR ALL TO authenticated
  USING (public.has_permission('website_settings', 'manage_settings'))
  WITH CHECK (public.has_permission('website_settings', 'manage_settings'));

DROP POLICY IF EXISTS "Master admin manages invoice_settings" ON public.invoice_settings;
CREATE POLICY "Master admin manages invoice_settings" ON public.invoice_settings
  FOR ALL TO authenticated
  USING (public.has_permission('taxes', 'manage_settings'))
  WITH CHECK (public.has_permission('taxes', 'manage_settings'));

-- Catalogue
DROP POLICY IF EXISTS "Staff view categories" ON public.product_categories;
CREATE POLICY "Staff view categories" ON public.product_categories
  FOR SELECT TO authenticated USING (public.has_permission('categories', 'view'));
DROP POLICY IF EXISTS "Authorized manage categories" ON public.product_categories;
CREATE POLICY "Authorized manage categories" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.has_permission('categories', 'edit'))
  WITH CHECK (public.has_permission('categories', 'create'));

DROP POLICY IF EXISTS "Staff view scent_families" ON public.scent_families;
CREATE POLICY "Staff view scent_families" ON public.scent_families
  FOR SELECT TO authenticated USING (public.has_permission('categories', 'view'));
DROP POLICY IF EXISTS "Authorized manage scent_families" ON public.scent_families;
CREATE POLICY "Authorized manage scent_families" ON public.scent_families
  FOR ALL TO authenticated
  USING (public.has_permission('categories', 'edit'))
  WITH CHECK (public.has_permission('categories', 'create'));

DROP POLICY IF EXISTS "Staff view scent_notes" ON public.scent_notes;
CREATE POLICY "Staff view scent_notes" ON public.scent_notes
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Authorized manage scent_notes" ON public.scent_notes;
CREATE POLICY "Authorized manage scent_notes" ON public.scent_notes
  FOR ALL TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'create'));

DROP POLICY IF EXISTS "Staff view products" ON public.products;
CREATE POLICY "Staff view products" ON public.products
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Staff create products" ON public.products;
CREATE POLICY "Staff create products" ON public.products
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('products', 'create'));
DROP POLICY IF EXISTS "Staff edit products" ON public.products;
CREATE POLICY "Staff edit products" ON public.products
  FOR UPDATE TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'edit'));
DROP POLICY IF EXISTS "Staff delete products" ON public.products;
CREATE POLICY "Staff delete products" ON public.products
  FOR DELETE TO authenticated USING (public.has_permission('products', 'delete'));

DROP POLICY IF EXISTS "Staff view variants" ON public.product_variants;
CREATE POLICY "Staff view variants" ON public.product_variants
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Staff create variants" ON public.product_variants;
CREATE POLICY "Staff create variants" ON public.product_variants
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('products', 'create'));
DROP POLICY IF EXISTS "Staff edit variants" ON public.product_variants;
CREATE POLICY "Staff edit variants" ON public.product_variants
  FOR UPDATE TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'edit'));
DROP POLICY IF EXISTS "Staff delete variants" ON public.product_variants;
CREATE POLICY "Staff delete variants" ON public.product_variants
  FOR DELETE TO authenticated USING (public.has_permission('products', 'delete'));

DROP POLICY IF EXISTS "Staff view discovery_kit_items" ON public.discovery_kit_items;
CREATE POLICY "Staff view discovery_kit_items" ON public.discovery_kit_items
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Staff manage discovery_kit_items" ON public.discovery_kit_items;
CREATE POLICY "Staff manage discovery_kit_items" ON public.discovery_kit_items
  FOR ALL TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'edit'));

DROP POLICY IF EXISTS "Staff view product_scent_notes" ON public.product_scent_notes;
CREATE POLICY "Staff view product_scent_notes" ON public.product_scent_notes
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Staff manage product_scent_notes" ON public.product_scent_notes;
CREATE POLICY "Staff manage product_scent_notes" ON public.product_scent_notes
  FOR ALL TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'edit'));

DROP POLICY IF EXISTS "Staff view product_images" ON public.product_images;
CREATE POLICY "Staff view product_images" ON public.product_images
  FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
DROP POLICY IF EXISTS "Staff manage product_images" ON public.product_images;
CREATE POLICY "Staff manage product_images" ON public.product_images
  FOR ALL TO authenticated
  USING (public.has_permission('products', 'edit'))
  WITH CHECK (public.has_permission('products', 'edit'));

-- Suppliers & Inventory
DROP POLICY IF EXISTS "Authorized view suppliers" ON public.suppliers;
CREATE POLICY "Authorized view suppliers" ON public.suppliers
  FOR SELECT TO authenticated USING (public.has_permission('suppliers', 'view'));
DROP POLICY IF EXISTS "Authorized manage suppliers" ON public.suppliers;
CREATE POLICY "Authorized manage suppliers" ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_permission('suppliers', 'edit'))
  WITH CHECK (public.has_permission('suppliers', 'create'));

DROP POLICY IF EXISTS "Authorized view supplier_products" ON public.supplier_products;
CREATE POLICY "Authorized view supplier_products" ON public.supplier_products
  FOR SELECT TO authenticated USING (public.has_permission('suppliers', 'view'));
DROP POLICY IF EXISTS "Authorized manage supplier_products" ON public.supplier_products;
CREATE POLICY "Authorized manage supplier_products" ON public.supplier_products
  FOR ALL TO authenticated
  USING (public.has_permission('suppliers', 'edit'))
  WITH CHECK (public.has_permission('suppliers', 'edit'));

DROP POLICY IF EXISTS "Authorized view stock_receipts" ON public.stock_receipts;
CREATE POLICY "Authorized view stock_receipts" ON public.stock_receipts
  FOR SELECT TO authenticated USING (public.has_permission('suppliers', 'view'));
DROP POLICY IF EXISTS "Authorized create stock_receipts" ON public.stock_receipts;
CREATE POLICY "Authorized create stock_receipts" ON public.stock_receipts
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('suppliers', 'create'));

DROP POLICY IF EXISTS "Master admin views stock_receipt_items costs" ON public.stock_receipt_items;
CREATE POLICY "Master admin views stock_receipt_items costs" ON public.stock_receipt_items
  FOR SELECT TO authenticated USING (public.has_role('master_admin'));
DROP POLICY IF EXISTS "Authorized create stock_receipt_items" ON public.stock_receipt_items;
CREATE POLICY "Authorized create stock_receipt_items" ON public.stock_receipt_items
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('suppliers', 'create'));

DROP POLICY IF EXISTS "Authorized view inventory" ON public.inventory;
CREATE POLICY "Authorized view inventory" ON public.inventory
  FOR SELECT TO authenticated USING (public.has_permission('inventory', 'view'));
DROP POLICY IF EXISTS "Authorized manage inventory" ON public.inventory;
CREATE POLICY "Authorized manage inventory" ON public.inventory
  FOR ALL TO authenticated
  USING (public.has_permission('inventory', 'edit'))
  WITH CHECK (public.has_permission('inventory', 'edit'));

DROP POLICY IF EXISTS "Authorized view inventory_movements" ON public.inventory_movements;
CREATE POLICY "Authorized view inventory_movements" ON public.inventory_movements
  FOR SELECT TO authenticated USING (public.has_permission('inventory', 'view'));

-- Taxes & Coupons
DROP POLICY IF EXISTS "Authorized view tax_categories" ON public.tax_categories;
CREATE POLICY "Authorized view tax_categories" ON public.tax_categories
  FOR SELECT TO authenticated USING (public.has_permission('taxes', 'view'));
DROP POLICY IF EXISTS "Master admin manages tax_categories" ON public.tax_categories;
CREATE POLICY "Master admin manages tax_categories" ON public.tax_categories
  FOR ALL TO authenticated
  USING (public.has_permission('taxes', 'manage_settings'))
  WITH CHECK (public.has_permission('taxes', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view tax_rates" ON public.tax_rates;
CREATE POLICY "Authorized view tax_rates" ON public.tax_rates
  FOR SELECT TO authenticated USING (public.has_permission('taxes', 'view'));
DROP POLICY IF EXISTS "Master admin manages tax_rates" ON public.tax_rates;
CREATE POLICY "Master admin manages tax_rates" ON public.tax_rates
  FOR ALL TO authenticated
  USING (public.has_permission('taxes', 'manage_settings'))
  WITH CHECK (public.has_permission('taxes', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view product_tax_assignments" ON public.product_tax_assignments;
CREATE POLICY "Authorized view product_tax_assignments" ON public.product_tax_assignments
  FOR SELECT TO authenticated USING (public.has_permission('taxes', 'view'));
DROP POLICY IF EXISTS "Master admin manages product_tax_assignments" ON public.product_tax_assignments;
CREATE POLICY "Master admin manages product_tax_assignments" ON public.product_tax_assignments
  FOR ALL TO authenticated
  USING (public.has_permission('taxes', 'manage_settings'))
  WITH CHECK (public.has_permission('taxes', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view coupons" ON public.coupons;
CREATE POLICY "Authorized view coupons" ON public.coupons
  FOR SELECT TO authenticated USING (public.has_permission('coupons', 'view'));
DROP POLICY IF EXISTS "Authorized manage coupons" ON public.coupons;
CREATE POLICY "Authorized manage coupons" ON public.coupons
  FOR ALL TO authenticated
  USING (public.has_permission('coupons', 'edit'))
  WITH CHECK (public.has_permission('coupons', 'create'));

DROP POLICY IF EXISTS "Authorized view coupon_products" ON public.coupon_products;
CREATE POLICY "Authorized view coupon_products" ON public.coupon_products
  FOR SELECT TO authenticated USING (public.has_permission('coupons', 'view'));
DROP POLICY IF EXISTS "Authorized manage coupon_products" ON public.coupon_products;
CREATE POLICY "Authorized manage coupon_products" ON public.coupon_products
  FOR ALL TO authenticated
  USING (public.has_permission('coupons', 'edit'))
  WITH CHECK (public.has_permission('coupons', 'edit'));

DROP POLICY IF EXISTS "Authorized view coupon_categories" ON public.coupon_categories;
CREATE POLICY "Authorized view coupon_categories" ON public.coupon_categories
  FOR SELECT TO authenticated USING (public.has_permission('coupons', 'view'));
DROP POLICY IF EXISTS "Authorized manage coupon_categories" ON public.coupon_categories;
CREATE POLICY "Authorized manage coupon_categories" ON public.coupon_categories
  FOR ALL TO authenticated
  USING (public.has_permission('coupons', 'edit'))
  WITH CHECK (public.has_permission('coupons', 'edit'));

DROP POLICY IF EXISTS "Authorized view coupon_redemptions" ON public.coupon_redemptions;
CREATE POLICY "Authorized view coupon_redemptions" ON public.coupon_redemptions
  FOR SELECT TO authenticated USING (public.has_permission('coupons', 'view'));

DROP POLICY IF EXISTS "Master admin views discovery_credits" ON public.discovery_credits;
CREATE POLICY "Master admin views discovery_credits" ON public.discovery_credits
  FOR SELECT TO authenticated USING (public.has_role('master_admin'));

-- Customers, Orders & Invoices
DROP POLICY IF EXISTS "Authorized view customers" ON public.customers;
CREATE POLICY "Authorized view customers" ON public.customers
  FOR SELECT TO authenticated USING (public.has_permission('customers', 'view'));
DROP POLICY IF EXISTS "Authorized manage customers" ON public.customers;
CREATE POLICY "Authorized manage customers" ON public.customers
  FOR ALL TO authenticated
  USING (public.has_permission('customers', 'edit'))
  WITH CHECK (public.has_permission('customers', 'edit'));

DROP POLICY IF EXISTS "Authorized view customer_addresses" ON public.customer_addresses;
CREATE POLICY "Authorized view customer_addresses" ON public.customer_addresses
  FOR SELECT TO authenticated USING (public.has_permission('customers', 'view'));
DROP POLICY IF EXISTS "Authorized manage customer_addresses" ON public.customer_addresses;
CREATE POLICY "Authorized manage customer_addresses" ON public.customer_addresses
  FOR ALL TO authenticated
  USING (public.has_permission('customers', 'edit'))
  WITH CHECK (public.has_permission('customers', 'edit'));

DROP POLICY IF EXISTS "Authorized view orders" ON public.orders;
CREATE POLICY "Authorized view orders" ON public.orders
  FOR SELECT TO authenticated USING (public.has_permission('orders', 'view'));
DROP POLICY IF EXISTS "Authorized create orders" ON public.orders;
CREATE POLICY "Authorized create orders" ON public.orders
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('orders', 'create'));
DROP POLICY IF EXISTS "Authorized edit orders" ON public.orders;
CREATE POLICY "Authorized edit orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (public.has_permission('orders', 'edit'))
  WITH CHECK (public.has_permission('orders', 'edit'));

DROP POLICY IF EXISTS "Authorized view order_addresses" ON public.order_addresses;
CREATE POLICY "Authorized view order_addresses" ON public.order_addresses
  FOR SELECT TO authenticated USING (public.has_permission('orders', 'view'));
DROP POLICY IF EXISTS "Authorized manage order_addresses" ON public.order_addresses;
CREATE POLICY "Authorized manage order_addresses" ON public.order_addresses
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('orders', 'create'));

DROP POLICY IF EXISTS "Authorized view order_items" ON public.order_items;
CREATE POLICY "Authorized view order_items" ON public.order_items
  FOR SELECT TO authenticated USING (public.has_permission('orders', 'view'));
DROP POLICY IF EXISTS "Authorized insert order_items" ON public.order_items;
CREATE POLICY "Authorized insert order_items" ON public.order_items
  FOR INSERT TO authenticated WITH CHECK (public.has_permission('orders', 'create'));

DROP POLICY IF EXISTS "Authorized view order_status_history" ON public.order_status_history;
CREATE POLICY "Authorized view order_status_history" ON public.order_status_history
  FOR SELECT TO authenticated USING (public.has_permission('orders', 'view'));

DROP POLICY IF EXISTS "Master admin manages invoices" ON public.invoices;
CREATE POLICY "Master admin manages invoices" ON public.invoices
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Master admin manages invoice_items" ON public.invoice_items;
CREATE POLICY "Master admin manages invoice_items" ON public.invoice_items
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

-- Shipping, Content, Notifications & Activity Logs
DROP POLICY IF EXISTS "Authorized view shipping_zones" ON public.shipping_zones;
CREATE POLICY "Authorized view shipping_zones" ON public.shipping_zones
  FOR SELECT TO authenticated USING (public.has_permission('shipping_settings', 'view'));
DROP POLICY IF EXISTS "Master admin manages shipping_zones" ON public.shipping_zones;
CREATE POLICY "Master admin manages shipping_zones" ON public.shipping_zones
  FOR ALL TO authenticated
  USING (public.has_permission('shipping_settings', 'manage_settings'))
  WITH CHECK (public.has_permission('shipping_settings', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view shipping_rules" ON public.shipping_rules;
CREATE POLICY "Authorized view shipping_rules" ON public.shipping_rules
  FOR SELECT TO authenticated USING (public.has_permission('shipping_settings', 'view'));
DROP POLICY IF EXISTS "Master admin manages shipping_rules" ON public.shipping_rules;
CREATE POLICY "Master admin manages shipping_rules" ON public.shipping_rules
  FOR ALL TO authenticated
  USING (public.has_permission('shipping_settings', 'manage_settings'))
  WITH CHECK (public.has_permission('shipping_settings', 'manage_settings'));

DROP POLICY IF EXISTS "Authorized view homepage_banners" ON public.homepage_banners;
CREATE POLICY "Authorized view homepage_banners" ON public.homepage_banners
  FOR SELECT TO authenticated USING (public.has_permission('banners', 'view'));
DROP POLICY IF EXISTS "Authorized manage homepage_banners" ON public.homepage_banners;
CREATE POLICY "Authorized manage homepage_banners" ON public.homepage_banners
  FOR ALL TO authenticated
  USING (public.has_permission('banners', 'edit'))
  WITH CHECK (public.has_permission('banners', 'create'));

DROP POLICY IF EXISTS "Authorized view content_sections" ON public.content_sections;
CREATE POLICY "Authorized view content_sections" ON public.content_sections
  FOR SELECT TO authenticated USING (public.has_permission('banners', 'view'));
DROP POLICY IF EXISTS "Authorized manage content_sections" ON public.content_sections;
CREATE POLICY "Authorized manage content_sections" ON public.content_sections
  FOR ALL TO authenticated
  USING (public.has_permission('banners', 'edit'))
  WITH CHECK (public.has_permission('banners', 'create'));

DROP POLICY IF EXISTS "Authorized view notifications" ON public.admin_notifications;
CREATE POLICY "Authorized view notifications" ON public.admin_notifications
  FOR SELECT TO authenticated USING (public.has_permission('notifications', 'view'));
DROP POLICY IF EXISTS "Authorized mark notifications read" ON public.admin_notifications;
CREATE POLICY "Authorized mark notifications read" ON public.admin_notifications
  FOR UPDATE TO authenticated
  USING (public.has_permission('notifications', 'edit'))
  WITH CHECK (public.has_permission('notifications', 'edit'));

DROP POLICY IF EXISTS "Master admin views activity_logs only (immutable)" ON public.activity_logs;
CREATE POLICY "Master admin views activity_logs only (immutable)" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.has_permission('activity_logs', 'view'));

-- ============================================================================
-- SECTION 27: STORAGE BUCKETS
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('product-images', 'product-images', true),
  ('brand-assets', 'brand-assets', true),
  ('campaign-images', 'campaign-images', true)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- SECTION 28: STORAGE OBJECT POLICIES
-- ============================================================================
DROP POLICY IF EXISTS "Public read product-images" ON storage.objects;
CREATE POLICY "Public read product-images" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'product-images');
DROP POLICY IF EXISTS "Staff upload/update product-images" ON storage.objects;
CREATE POLICY "Staff upload/update product-images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.has_permission('products', 'edit'));
DROP POLICY IF EXISTS "Staff update product-images" ON storage.objects;
CREATE POLICY "Staff update product-images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_permission('products', 'edit'));
DROP POLICY IF EXISTS "Staff delete product-images" ON storage.objects;
CREATE POLICY "Staff delete product-images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.has_permission('products', 'edit'));

DROP POLICY IF EXISTS "Public read brand-assets" ON storage.objects;
CREATE POLICY "Public read brand-assets" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'brand-assets');
DROP POLICY IF EXISTS "Admin upload/manage brand-assets" ON storage.objects;
CREATE POLICY "Admin upload/manage brand-assets" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'brand-assets' AND public.has_permission('website_settings', 'manage_settings'))
  WITH CHECK (bucket_id = 'brand-assets' AND public.has_permission('website_settings', 'manage_settings'));

DROP POLICY IF EXISTS "Public read campaign-images" ON storage.objects;
CREATE POLICY "Public read campaign-images" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'campaign-images');
DROP POLICY IF EXISTS "Staff manage campaign-images" ON storage.objects;
CREATE POLICY "Staff manage campaign-images" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'campaign-images' AND public.has_permission('banners', 'edit'))
  WITH CHECK (bucket_id = 'campaign-images' AND public.has_permission('banners', 'edit'));

-- ============================================================================
-- SECTION 29: ESSENTIAL INITIAL CONFIGURATION AND ROLE/PERMISSION SEEDS
-- (Zero fake fragrances, prices, orders, customers, suppliers, or GST rates)
-- ============================================================================
INSERT INTO public.admin_roles (slug, name, description, is_system) VALUES
  ('master_admin', 'Master Admin', 'Full administrative control including financial margins, taxes, staff, settings, and activity logs.', true),
  ('store_manager', 'Store Manager', 'Operational oversight of products, inventory, orders, coupons, and banners; no financial margins or staff control.', true),
  ('fulfilment_staff', 'Fulfilment Staff', 'Live order processing, fulfilment status updates, and required shipping details.', true),
  ('inventory_staff', 'Inventory Staff', 'Variant stock adjustments and incoming stock receipts; no pricing, deletion, or financial access.', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (resource, action)
SELECT r.res, a.act::permission_action_enum
FROM (VALUES
  ('dashboard'),
  ('products'),
  ('categories'),
  ('suppliers'),
  ('inventory'),
  ('pricing'),
  ('taxes'),
  ('coupons'),
  ('orders'),
  ('customers'),
  ('staff'),
  ('banners'),
  ('shipping_settings'),
  ('website_settings'),
  ('notifications'),
  ('activity_logs')
) AS r(res)
CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('delete'), ('approve'), ('export'), ('manage_settings')) AS a(act)
ON CONFLICT (resource, action) DO NOTHING;

-- Master Admin gets all permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
CROSS JOIN public.permissions pm
WHERE ar.slug = 'master_admin'
ON CONFLICT DO NOTHING;

-- Store Manager permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'dashboard' AND pm.action IN ('view'))
  OR (pm.resource = 'products' AND pm.action IN ('view', 'create', 'edit', 'delete'))
  OR (pm.resource = 'categories' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'suppliers' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'inventory' AND pm.action IN ('view', 'create', 'edit', 'approve'))
  OR (pm.resource = 'pricing' AND pm.action IN ('view'))
  OR (pm.resource = 'coupons' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'orders' AND pm.action IN ('view', 'edit', 'approve', 'export'))
  OR (pm.resource = 'customers' AND pm.action IN ('view', 'edit'))
  OR (pm.resource = 'banners' AND pm.action IN ('view', 'create', 'edit', 'approve'))
  OR (pm.resource = 'shipping_settings' AND pm.action IN ('view'))
  OR (pm.resource = 'website_settings' AND pm.action IN ('view'))
  OR (pm.resource = 'notifications' AND pm.action IN ('view', 'edit'))
)
WHERE ar.slug = 'store_manager'
ON CONFLICT DO NOTHING;

-- Fulfilment Staff permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'dashboard' AND pm.action IN ('view'))
  OR (pm.resource = 'products' AND pm.action IN ('view'))
  OR (pm.resource = 'categories' AND pm.action IN ('view'))
  OR (pm.resource = 'inventory' AND pm.action IN ('view'))
  OR (pm.resource = 'orders' AND pm.action IN ('view', 'edit'))
  OR (pm.resource = 'customers' AND pm.action IN ('view'))
  OR (pm.resource = 'notifications' AND pm.action IN ('view', 'edit'))
)
WHERE ar.slug = 'fulfilment_staff'
ON CONFLICT DO NOTHING;

-- Inventory Staff permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'dashboard' AND pm.action IN ('view'))
  OR (pm.resource = 'products' AND pm.action IN ('view'))
  OR (pm.resource = 'categories' AND pm.action IN ('view'))
  OR (pm.resource = 'suppliers' AND pm.action IN ('view', 'create'))
  OR (pm.resource = 'inventory' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'notifications' AND pm.action IN ('view', 'edit'))
)
WHERE ar.slug = 'inventory_staff'
ON CONFLICT DO NOTHING;

-- Default single-brand Vespera identity & INR store settings (only if empty)
INSERT INTO public.brand_profiles (brand_name)
SELECT 'Vespera'
WHERE NOT EXISTS (SELECT 1 FROM public.brand_profiles);

INSERT INTO public.store_settings (store_name, currency, time_zone)
SELECT 'Vespera', 'INR', 'Asia/Kolkata'
WHERE NOT EXISTS (SELECT 1 FROM public.store_settings);

INSERT INTO public.invoice_settings (is_gst_confirmed)
SELECT false
WHERE NOT EXISTS (SELECT 1 FROM public.invoice_settings);

-- ============================================================================
-- SECTION 30: VERIFICATION QUERIES AND FINAL SETUP NOTES
-- Run these queries after executing the script to confirm database integrity:
-- ============================================================================
-- 1. Check all created tables:
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
--
-- 2. Check RLS policies count:
-- SELECT tablename, COUNT(*) AS policy_count FROM pg_policies WHERE schemaname = 'public' GROUP BY tablename ORDER BY tablename;
--
-- 3. Check seeded roles and permission counts:
-- SELECT ar.slug, ar.name, COUNT(rp.permission_id) AS permissions_count
-- FROM public.admin_roles ar
-- LEFT JOIN public.role_permissions rp ON rp.role_id = ar.id
-- GROUP BY ar.id, ar.slug, ar.name ORDER BY ar.slug;
--
-- 4. Check storage buckets:
-- SELECT id, name, public FROM storage.buckets WHERE id IN ('product-images', 'brand-assets', 'campaign-images');
--
-- 5. Bootstrap first Master Admin (after creating user in Supabase Auth):
-- SELECT public.bootstrap_first_master_admin('your-owner-email@example.com');


-- ============================================================================
-- PHASE 2 ADDITIVE EXTENSIONS (SECTIONS 31-41)
-- Safe to run on top of an existing Phase 1 database (non-destructive, idempotent).
-- ============================================================================

-- ============================================================================
-- SECTION 31: FIX adjust_inventory_stock VARIABLE/COLUMN AMBIGUITY (ISSUE-03)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_variant_id UUID,
  p_movement_type movement_type_enum,
  p_quantity_delta INTEGER,
  p_reason TEXT,
  p_reference_type TEXT DEFAULT 'manual',
  p_reference_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  variant_id UUID,
  previous_stock INTEGER,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_prev INTEGER;
  v_reserved INTEGER;
  v_next INTEGER;
  v_threshold INTEGER;
  v_sku TEXT;
BEGIN
  IF NOT public.has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: inventory edit permission required';
  END IF;

  IF p_quantity_delta = 0 THEN
    RAISE EXCEPTION 'Quantity change cannot be zero';
  END IF;

  INSERT INTO public.inventory (variant_id, current_stock, reserved_stock)
  VALUES (p_variant_id, 0, 0)
  ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING;

  SELECT inv.current_stock, inv.reserved_stock, inv.low_stock_threshold, pv.sku
    INTO v_prev, v_reserved, v_threshold, v_sku
    FROM public.inventory inv
    JOIN public.product_variants pv ON pv.id = inv.variant_id
    WHERE inv.variant_id = p_variant_id
    FOR UPDATE OF inv;

  v_next := v_prev + p_quantity_delta;
  IF v_next < v_reserved THEN
    RAISE EXCEPTION 'Resulting stock (%) cannot be less than reserved stock (%)', v_next, v_reserved;
  END IF;

  UPDATE public.inventory
    SET current_stock = v_next
    WHERE inventory.variant_id = p_variant_id;

  INSERT INTO public.inventory_movements (
    variant_id, movement_type, quantity_change, previous_quantity, resulting_quantity,
    reason, reference_type, reference_id, created_by
  ) VALUES (
    p_variant_id, p_movement_type, p_quantity_delta, v_prev, v_next,
    p_reason, p_reference_type, p_reference_id, auth.uid()
  );

  IF v_next <= v_threshold THEN
    INSERT INTO public.admin_notifications (
      notification_type, title, message, related_resource_type, related_resource_id
    ) VALUES (
      'low_stock',
      'Low stock alert: ' || v_sku,
      format('Variant %s stock is now %s (threshold %s).', v_sku, v_next, v_threshold),
      'product_variant',
      p_variant_id::TEXT
    );
  END IF;

  PERFORM public.record_activity_log(
    'inventory_adjusted',
    'inventory',
    p_variant_id::TEXT,
    jsonb_build_object('delta', p_quantity_delta, 'previous', v_prev, 'resulting', v_next, 'reason', p_reason)
  );

  RETURN QUERY SELECT p_variant_id, v_prev, v_next;
END;
$$;

-- ============================================================================
-- SECTION 32: INDIAN STATES & OFFICIAL GST STATE CODES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.indian_states (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  gst_state_code TEXT NOT NULL UNIQUE,
  is_union_territory BOOLEAN NOT NULL DEFAULT false
);

ALTER TABLE public.indian_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read indian_states" ON public.indian_states;
CREATE POLICY "Public read indian_states" ON public.indian_states
  FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.indian_states (code, name, gst_state_code, is_union_territory) VALUES
  ('JK', 'Jammu and Kashmir', '01', true),
  ('HP', 'Himachal Pradesh', '02', false),
  ('PB', 'Punjab', '03', false),
  ('CH', 'Chandigarh', '04', true),
  ('UK', 'Uttarakhand', '05', false),
  ('HR', 'Haryana', '06', false),
  ('DL', 'Delhi', '07', true),
  ('RJ', 'Rajasthan', '08', false),
  ('UP', 'Uttar Pradesh', '09', false),
  ('BR', 'Bihar', '10', false),
  ('SK', 'Sikkim', '11', false),
  ('AR', 'Arunachal Pradesh', '12', false),
  ('NL', 'Nagaland', '13', false),
  ('MN', 'Manipur', '14', false),
  ('MZ', 'Mizoram', '15', false),
  ('TR', 'Tripura', '16', false),
  ('ML', 'Meghalaya', '17', false),
  ('AS', 'Assam', '18', false),
  ('WB', 'West Bengal', '19', false),
  ('JH', 'Jharkhand', '20', false),
  ('OD', 'Odisha', '21', false),
  ('CG', 'Chhattisgarh', '22', false),
  ('MP', 'Madhya Pradesh', '23', false),
  ('GJ', 'Gujarat', '24', false),
  ('DH', 'Dadra and Nagar Haveli and Daman and Diu', '26', true),
  ('MH', 'Maharashtra', '27', false),
  ('KA', 'Karnataka', '29', false),
  ('GA', 'Goa', '30', false),
  ('LD', 'Lakshadweep', '31', true),
  ('KL', 'Kerala', '32', false),
  ('TN', 'Tamil Nadu', '33', false),
  ('PY', 'Puducherry', '34', true),
  ('AN', 'Andaman and Nicobar Islands', '35', true),
  ('TG', 'Telangana', '36', false),
  ('AP', 'Andhra Pradesh', '37', false),
  ('LA', 'Ladakh', '38', true)
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- SECTION 33: ADDITIVE PHASE 2 COLUMNS ON EXISTING TABLES
-- ============================================================================
ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_discount_amount NUMERIC(12,2) CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0);

ALTER TABLE public.customer_addresses
  ADD COLUMN IF NOT EXISTS landmark TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS gstin TEXT;

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS announcement_text TEXT,
  ADD COLUMN IF NOT EXISTS dispatch_time_text TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS guest_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cod',
  ADD COLUMN IF NOT EXISTS coupon_code_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS carrier_name TEXT,
  ADD COLUMN IF NOT EXISTS tracking_number TEXT,
  ADD COLUMN IF NOT EXISTS tracking_url TEXT,
  ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS return_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS return_reason TEXT;

-- ============================================================================
-- SECTION 34: OPTIONAL VOLUME-PRICING TIERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.variant_price_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  min_quantity INTEGER NOT NULL CHECK (min_quantity >= 2),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (variant_id, min_quantity)
);

ALTER TABLE public.variant_price_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage variant_price_tiers" ON public.variant_price_tiers;
CREATE POLICY "Staff manage variant_price_tiers" ON public.variant_price_tiers
  FOR ALL TO authenticated
  USING (public.has_permission('pricing', 'edit'))
  WITH CHECK (public.has_permission('pricing', 'edit'));

DROP POLICY IF EXISTS "Public read active variant_price_tiers" ON public.variant_price_tiers;
CREATE POLICY "Public read active variant_price_tiers" ON public.variant_price_tiers
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = variant_price_tiers.variant_id
        AND pv.is_active = true
        AND p.status = 'active'
    )
  );

DROP TRIGGER IF EXISTS trg_variant_price_tiers_updated_at ON public.variant_price_tiers;
CREATE TRIGGER trg_variant_price_tiers_updated_at
  BEFORE UPDATE ON public.variant_price_tiers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- SECTION 35: PHASE 2 CUSTOMER & STOREFRONT TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_unique_item
  ON public.wishlist_items (customer_id, product_id, COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE IF NOT EXISTS public.order_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('cod', 'razorpay')),
  status payment_status_enum NOT NULL DEFAULT 'unpaid',
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  provider_order_id TEXT,
  provider_payment_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id UUID NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  longevity_rating INTEGER CHECK (longevity_rating IS NULL OR longevity_rating BETWEEN 1 AND 5),
  sillage_rating INTEGER CHECK (sillage_rating IS NULL OR sillage_rating BETWEEN 1 AND 5),
  note_accuracy_rating INTEGER CHECK (note_accuracy_rating IS NULL OR note_accuracy_rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  is_verified_buyer BOOLEAN NOT NULL DEFAULT true,
  moderated_by UUID REFERENCES public.profiles(id),
  moderated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  consent_given BOOLEAN NOT NULL DEFAULT false CHECK (consent_given = true),
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_order_payments_updated_at ON public.order_payments;
CREATE TRIGGER trg_order_payments_updated_at
  BEFORE UPDATE ON public.order_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_product_reviews_updated_at ON public.product_reviews;
CREATE TRIGGER trg_product_reviews_updated_at
  BEFORE UPDATE ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON public.product_reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_wishlist_customer ON public.wishlist_items(customer_id);
CREATE INDEX IF NOT EXISTS idx_order_payments_order ON public.order_payments(order_id);

-- ============================================================================
-- SECTION 36: CUSTOMER-OWN & PUBLIC CONTENT RLS POLICIES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_customer_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.customers
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$;

-- Customers read & update their own row only
DROP POLICY IF EXISTS "Customers view own profile" ON public.customers;
CREATE POLICY "Customers view own profile" ON public.customers
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Customers update own profile" ON public.customers;
CREATE POLICY "Customers update own profile" ON public.customers
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

-- Customer addresses (own only)
DROP POLICY IF EXISTS "Customers manage own addresses" ON public.customer_addresses;
CREATE POLICY "Customers manage own addresses" ON public.customer_addresses
  FOR ALL TO authenticated
  USING (customer_id = public.current_customer_id())
  WITH CHECK (customer_id = public.current_customer_id());

-- Customer orders & snapshots (own read-only)
DROP POLICY IF EXISTS "Customers view own orders" ON public.orders;
CREATE POLICY "Customers view own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (customer_id = public.current_customer_id());

DROP POLICY IF EXISTS "Customers view own order_items" ON public.order_items;
CREATE POLICY "Customers view own order_items" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Customers view own order_addresses" ON public.order_addresses;
CREATE POLICY "Customers view own order_addresses" ON public.order_addresses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_addresses.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Customers view own order_status_history" ON public.order_status_history;
CREATE POLICY "Customers view own order_status_history" ON public.order_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_status_history.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Customers view own invoices" ON public.invoices;
CREATE POLICY "Customers view own invoices" ON public.invoices
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = invoices.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS "Staff view order_payments" ON public.order_payments;
CREATE POLICY "Staff view order_payments" ON public.order_payments
  FOR SELECT TO authenticated
  USING (public.has_permission('orders', 'view'));

DROP POLICY IF EXISTS "Customers view own order_payments" ON public.order_payments;
CREATE POLICY "Customers view own order_payments" ON public.order_payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_payments.order_id
        AND o.customer_id = public.current_customer_id()
    )
  );

-- Wishlist (own only)
DROP POLICY IF EXISTS "Customers manage own wishlist" ON public.wishlist_items;
CREATE POLICY "Customers manage own wishlist" ON public.wishlist_items
  FOR ALL TO authenticated
  USING (customer_id = public.current_customer_id())
  WITH CHECK (customer_id = public.current_customer_id());

-- Product reviews (public sees approved; customer manages own while pending; staff moderates)
DROP POLICY IF EXISTS "Public view approved product_reviews" ON public.product_reviews;
CREATE POLICY "Public view approved product_reviews" ON public.product_reviews
  FOR SELECT TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "Customers view own product_reviews" ON public.product_reviews;
CREATE POLICY "Customers view own product_reviews" ON public.product_reviews
  FOR SELECT TO authenticated
  USING (customer_id = public.current_customer_id());

DROP POLICY IF EXISTS "Customers edit own pending product_reviews" ON public.product_reviews;
CREATE POLICY "Customers edit own pending product_reviews" ON public.product_reviews
  FOR UPDATE TO authenticated
  USING (customer_id = public.current_customer_id() AND status = 'pending')
  WITH CHECK (customer_id = public.current_customer_id() AND status = 'pending');

DROP POLICY IF EXISTS "Customers delete own pending product_reviews" ON public.product_reviews;
CREATE POLICY "Customers delete own pending product_reviews" ON public.product_reviews
  FOR DELETE TO authenticated
  USING (customer_id = public.current_customer_id() AND status = 'pending');

DROP POLICY IF EXISTS "Staff view all product_reviews" ON public.product_reviews;
CREATE POLICY "Staff view all product_reviews" ON public.product_reviews
  FOR SELECT TO authenticated
  USING (public.has_permission('products', 'view'));

DROP POLICY IF EXISTS "Staff moderate product_reviews" ON public.product_reviews;
CREATE POLICY "Staff moderate product_reviews" ON public.product_reviews
  FOR UPDATE TO authenticated
  USING (public.has_permission('products', 'approve'))
  WITH CHECK (public.has_permission('products', 'approve'));

-- Newsletter subscribers (insert via public; read restricted to Master Admin)
DROP POLICY IF EXISTS "Public insert newsletter_subscribers" ON public.newsletter_subscribers;
CREATE POLICY "Public insert newsletter_subscribers" ON public.newsletter_subscribers
  FOR INSERT TO anon, authenticated
  WITH CHECK (consent_given = true);

DROP POLICY IF EXISTS "Master admin view newsletter_subscribers" ON public.newsletter_subscribers;
CREATE POLICY "Master admin view newsletter_subscribers" ON public.newsletter_subscribers
  FOR SELECT TO authenticated
  USING (public.has_role('master_admin'));

-- Published banners & editorial sections
DROP POLICY IF EXISTS "Public view published homepage_banners" ON public.homepage_banners;
CREATE POLICY "Public view published homepage_banners" ON public.homepage_banners
  FOR SELECT TO anon, authenticated
  USING (
    is_published = true
    AND (starts_at IS NULL OR starts_at <= timezone('utc', now()))
    AND (ends_at IS NULL OR ends_at >= timezone('utc', now()))
  );

DROP POLICY IF EXISTS "Public view published content_sections" ON public.content_sections;
CREATE POLICY "Public view published content_sections" ON public.content_sections
  FOR SELECT TO anon, authenticated
  USING (is_published = true);

-- ============================================================================
-- SECTION 37: SAFE PUBLIC STOREFRONT READ RPCS (ZERO COST/SUPPLIER/ADMIN DATA)
-- ============================================================================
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
  v_shipping JSONB;
  v_banners JSONB;
  v_sections JSONB;
  v_categories JSONB;
  v_families JSONB;
  v_states JSONB;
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

  SELECT COALESCE(is_gst_confirmed, false) INTO v_tax_configured
  FROM public.invoice_settings
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', sr.id,
    'rule_name', sr.rule_name,
    'shipping_method', sr.shipping_method,
    'flat_rate', sr.flat_rate,
    'free_shipping_threshold', sr.free_shipping_threshold,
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
    'is_union_territory', ist.is_union_territory
  ) ORDER BY ist.name), '[]'::jsonb)
  INTO v_states
  FROM public.indian_states ist;

  RETURN jsonb_build_object(
    'brand', COALESCE(v_brand, '{}'::jsonb),
    'store', COALESCE(v_store, '{}'::jsonb),
    'tax_configured', COALESCE(v_tax_configured, false),
    'shipping_rules', v_shipping,
    'banners', v_banners,
    'content_sections', v_sections,
    'categories', v_categories,
    'scent_families', v_families,
    'indian_states', v_states
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_catalogue()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(prod_obj ORDER BY prod_created DESC), '[]'::jsonb)
  FROM (
    SELECT
      p.created_at AS prod_created,
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'slug', p.slug,
        'product_type', p.product_type,
        'concentration', p.concentration,
        'scent_profile', p.scent_profile,
        'short_description', p.short_description,
        'description', p.description,
        'ingredients_info', p.ingredients_info,
        'usage_info', p.usage_info,
        'is_featured', p.is_featured,
        'seo_title', p.seo_title,
        'seo_description', p.seo_description,
        'created_at', p.created_at,
        'category', CASE WHEN pc.id IS NOT NULL THEN jsonb_build_object('id', pc.id, 'name', pc.name, 'slug', pc.slug, 'parent_id', pc.parent_id) ELSE NULL END,
        'scent_family', CASE WHEN sf.id IS NOT NULL THEN jsonb_build_object('id', sf.id, 'name', sf.name, 'slug', sf.slug) ELSE NULL END,
        'variants', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', pv.id,
            'sku', pv.sku,
            'variant_name', pv.variant_name,
            'concentration', pv.concentration,
            'volume_ml', pv.volume_ml,
            'packaging_type', pv.packaging_type,
            'mrp', pv.mrp,
            'selling_price', pv.selling_price,
            'discount_amount', pv.discount_amount,
            'available_stock', COALESCE(inv.available_stock, 0),
            'low_stock_threshold', COALESCE(inv.low_stock_threshold, 5),
            'in_stock', COALESCE(inv.available_stock, 0) > 0,
            'tiers', COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'min_quantity', vpt.min_quantity,
                'unit_price', vpt.unit_price
              ) ORDER BY vpt.min_quantity)
              FROM public.variant_price_tiers vpt
              WHERE vpt.variant_id = pv.id AND vpt.is_active = true
            ), '[]'::jsonb)
          ) ORDER BY pv.volume_ml NULLS LAST, pv.selling_price)
          FROM public.product_variants pv
          LEFT JOIN public.inventory inv ON inv.variant_id = pv.id
          WHERE pv.product_id = p.id AND pv.is_active = true
        ), '[]'::jsonb),
        'images', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', pi.id,
            'variant_id', pi.variant_id,
            'storage_path', pi.storage_path,
            'alt_text', pi.alt_text,
            'display_order', pi.display_order,
            'is_main', pi.is_main,
            'image_type', pi.image_type
          ) ORDER BY pi.is_main DESC, pi.display_order, pi.created_at)
          FROM public.product_images pi
          WHERE pi.product_id = p.id
        ), '[]'::jsonb),
        'scent_notes', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', sn.id,
            'name', sn.name,
            'slug', sn.slug,
            'note_group', sn.note_group,
            'tier', psn.tier,
            'sort_order', psn.sort_order
          ) ORDER BY psn.tier, psn.sort_order, sn.name)
          FROM public.product_scent_notes psn
          JOIN public.scent_notes sn ON sn.id = psn.scent_note_id
          WHERE psn.product_id = p.id
        ), '[]'::jsonb),
        'rating_summary', (
          SELECT jsonb_build_object(
            'average', ROUND(AVG(pr.rating)::numeric, 1),
            'count', COUNT(pr.id)
          )
          FROM public.product_reviews pr
          WHERE pr.product_id = p.id AND pr.status = 'approved'
        )
      ) AS prod_obj
    FROM public.products p
    LEFT JOIN public.product_categories pc ON pc.id = p.category_id AND pc.is_archived = false
    LEFT JOIN public.scent_families sf ON sf.id = p.scent_family_id AND sf.is_archived = false
    WHERE p.status = 'active'
  ) sub;
$$;

CREATE OR REPLACE FUNCTION public.get_public_product_detail(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product JSONB;
  v_product_id UUID;
  v_reviews JSONB;
  v_tax JSONB;
  v_tax_configured BOOLEAN;
BEGIN
  SELECT item
  INTO v_product
  FROM jsonb_array_elements(public.get_public_catalogue()) AS item
  WHERE item->>'slug' = trim(p_slug)
  LIMIT 1;

  IF v_product IS NULL THEN
    RETURN NULL;
  END IF;

  v_product_id := (v_product->>'id')::UUID;

  SELECT COALESCE(is_gst_confirmed, false) INTO v_tax_configured
  FROM public.invoice_settings
  LIMIT 1;

  IF v_tax_configured THEN
    SELECT jsonb_build_object(
      'tax_configured', true,
      'category_name', tc.name,
      'hsn_code', tc.hsn_code,
      'cgst_rate', tr.cgst_rate,
      'sgst_rate', tr.sgst_rate,
      'igst_rate', tr.igst_rate,
      'is_tax_inclusive', tr.is_tax_inclusive
    ) INTO v_tax
    FROM public.product_tax_assignments pta
    JOIN public.tax_categories tc ON tc.id = pta.tax_category_id AND tc.is_active = true
    JOIN LATERAL (
      SELECT * FROM public.tax_rates r
      WHERE r.tax_category_id = tc.id
        AND r.is_active = true
        AND r.effective_from <= timezone('utc', now())
        AND (r.effective_to IS NULL OR r.effective_to >= timezone('utc', now()))
      ORDER BY r.effective_from DESC
      LIMIT 1
    ) tr ON true
    WHERE pta.product_id = v_product_id;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', pr.id,
    'rating', pr.rating,
    'longevity_rating', pr.longevity_rating,
    'sillage_rating', pr.sillage_rating,
    'note_accuracy_rating', pr.note_accuracy_rating,
    'title', pr.title,
    'body', pr.body,
    'is_verified_buyer', pr.is_verified_buyer,
    'reviewer_name', COALESCE(NULLIF(trim(c.full_name), ''), 'Verified Customer'),
    'created_at', pr.created_at
  ) ORDER BY pr.created_at DESC), '[]'::jsonb)
  INTO v_reviews
  FROM public.product_reviews pr
  JOIN public.customers c ON c.id = pr.customer_id
  WHERE pr.product_id = v_product_id AND pr.status = 'approved';

  RETURN v_product
    || jsonb_build_object(
      'tax_info', COALESCE(v_tax, jsonb_build_object('tax_configured', false)),
      'reviews', v_reviews
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_offers()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'code', c.code,
    'description', c.description,
    'discount_type', c.discount_type,
    'discount_value', c.discount_value,
    'minimum_order_amount', c.minimum_order_amount,
    'max_discount_amount', c.max_discount_amount,
    'ends_at', c.ends_at
  ) ORDER BY c.minimum_order_amount, c.code), '[]'::jsonb)
  FROM public.coupons c
  WHERE c.is_active = true
    AND c.is_public = true
    AND (c.starts_at IS NULL OR c.starts_at <= timezone('utc', now()))
    AND (c.ends_at IS NULL OR c.ends_at >= timezone('utc', now()))
    AND (c.usage_limit IS NULL OR c.times_used < c.usage_limit);
$$;

-- ============================================================================
-- SECTION 38: CUSTOMER PROFILE SYNC, WISHLIST MERGE & NEWSLETTER RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.ensure_customer_profile(
  p_full_name TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL
)
RETURNS public.customers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_customer public.customers;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;

  SELECT * INTO v_customer FROM public.customers WHERE auth_user_id = v_uid LIMIT 1;

  IF v_customer.id IS NULL AND v_email IS NOT NULL THEN
    SELECT * INTO v_customer
    FROM public.customers
    WHERE lower(email) = v_email AND auth_user_id IS NULL
    LIMIT 1;

    IF v_customer.id IS NOT NULL THEN
      UPDATE public.customers
      SET auth_user_id = v_uid,
          full_name = COALESCE(NULLIF(trim(p_full_name), ''), full_name),
          phone = COALESCE(NULLIF(trim(p_phone), ''), phone)
      WHERE id = v_customer.id
      RETURNING * INTO v_customer;
    END IF;
  END IF;

  IF v_customer.id IS NULL THEN
    INSERT INTO public.customers (auth_user_id, full_name, email, phone)
    VALUES (
      v_uid,
      COALESCE(NULLIF(trim(p_full_name), ''), ''),
      v_email,
      NULLIF(trim(p_phone), '')
    )
    RETURNING * INTO v_customer;
  END IF;

  RETURN v_customer;
END;
$$;

CREATE OR REPLACE FUNCTION public.merge_wishlist_items(p_items JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer public.customers;
  v_item JSONB;
  v_count INTEGER := 0;
BEGIN
  v_customer := public.ensure_customer_profile();
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.wishlist_items (customer_id, product_id, variant_id)
    SELECT
      v_customer.id,
      (v_item->>'product_id')::UUID,
      NULLIF(v_item->>'variant_id', '')::UUID
    WHERE EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = (v_item->>'product_id')::UUID AND p.status = 'active'
    )
    ON CONFLICT DO NOTHING;
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.subscribe_newsletter(
  p_email TEXT,
  p_consent BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
BEGIN
  IF NOT COALESCE(p_consent, false) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Please confirm subscription consent.');
  END IF;

  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Enter a valid email address.');
  END IF;

  INSERT INTO public.newsletter_subscribers (email, consent_given)
  VALUES (v_email, true)
  ON CONFLICT (email) DO NOTHING;

  -- Neutral response prevents email enumeration
  RETURN jsonb_build_object('ok', true, 'message', 'Thank you for joining Vespera.');
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_or_delete_customer_address(p_address_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
BEGIN
  IF v_cust_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.customer_addresses
  SET is_archived = true, is_default = false
  WHERE id = p_address_id AND customer_id = v_cust_id;

  RETURN FOUND;
END;
$$;

-- ============================================================================
-- SECTION 39: TRUSTED SERVER QUOTE RPC (calculate_storefront_quote)
-- ============================================================================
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
  v_lines JSONB := '[]'::jsonb;
  v_subtotal NUMERIC(12,2) := 0;
  v_mrp_total NUMERIC(12,2) := 0;
  v_discount_total NUMERIC(12,2) := 0;
  v_coupon_discount NUMERIC(12,2) := 0;
  v_shipping_amount NUMERIC(12,2) := 0;
  v_cod_fee NUMERIC(12,2) := 0;
  v_tax_total NUMERIC(12,2) := 0;
  v_cgst_total NUMERIC(12,2) := 0;
  v_sgst_total NUMERIC(12,2) := 0;
  v_igst_total NUMERIC(12,2) := 0;
  v_grand_total NUMERIC(12,2) := 0;
  v_tax_configured BOOLEAN := false;
  v_store_state TEXT;
  v_same_state BOOLEAN := false;
  v_coupon RECORD;
  v_coupon_code TEXT := NULL;
  v_coupon_valid BOOLEAN := false;
  v_coupon_message TEXT := NULL;
  v_eligible_subtotal NUMERIC(12,2) := 0;
  v_shipping_rule RECORD;
  v_cod_allowed BOOLEAN := false;
  v_free_threshold NUMERIC(12,2) := NULL;
  v_has_stock_issue BOOLEAN := false;
  v_maintenance BOOLEAN := false;
  v_variant RECORD;
  v_tier_price NUMERIC(12,2);
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_avail INTEGER;
  v_tax_rec RECORD;
  v_line_taxable NUMERIC(12,2);
  v_line_tax NUMERIC(12,2);
  v_quote_payload TEXT;
  v_quote_hash TEXT;
BEGIN
  SELECT COALESCE((operating_settings->>'maintenance_mode')::BOOLEAN, false), store_state
  INTO v_maintenance, v_store_state
  FROM public.store_settings
  LIMIT 1;

  SELECT COALESCE(is_gst_confirmed, false) INTO v_tax_configured
  FROM public.invoice_settings
  LIMIT 1;

  IF p_shipping_state IS NOT NULL AND v_store_state IS NOT NULL THEN
    v_same_state := lower(trim(p_shipping_state)) = lower(trim(v_store_state));
  END IF;

  IF p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      v_variant_id := NULLIF(v_item->>'variant_id', '')::UUID;
      v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1));

      SELECT
        pv.id, pv.sku, pv.variant_name, pv.concentration, pv.volume_ml,
        pv.mrp, pv.selling_price, pv.is_active AS variant_active,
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
        v_lines := v_lines || jsonb_build_object(
          'variant_id', v_variant_id,
          'requested_quantity', v_qty,
          'available', false,
          'available_stock', 0,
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
      v_subtotal := v_subtotal + v_line_total;
      v_mrp_total := v_mrp_total + ROUND(v_variant.mrp * v_qty, 2);

      v_lines := v_lines || jsonb_build_object(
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
        'available', v_avail >= v_qty,
        'available_stock', v_avail,
        'issue', CASE WHEN v_avail = 0 THEN 'Out of stock' WHEN v_avail < v_qty THEN format('Only %s available', v_avail) ELSE NULL END
      );
    END LOOP;
  END IF;

  -- Coupon validation
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon
    FROM public.coupons c
    WHERE upper(c.code) = upper(trim(p_coupon_code))
    LIMIT 1;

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
      -- Check product/category scope if any restrictions exist
      IF EXISTS (SELECT 1 FROM public.coupon_products cp WHERE cp.coupon_id = v_coupon.id)
         OR EXISTS (SELECT 1 FROM public.coupon_categories cc WHERE cc.coupon_id = v_coupon.id) THEN
        SELECT COALESCE(SUM((el->>'line_total')::NUMERIC), 0) INTO v_eligible_subtotal
        FROM jsonb_array_elements(v_lines) el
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

  -- Shipping & COD calculation from active shipping rule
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
    v_cod_allowed := COALESCE(v_shipping_rule.cod_available, false);
    IF v_subtotal > 0 THEN
      IF v_free_threshold IS NOT NULL AND (v_subtotal - v_discount_total) >= v_free_threshold THEN
        v_shipping_amount := 0;
      ELSE
        v_shipping_amount := COALESCE(v_shipping_rule.flat_rate, 0);
      END IF;
      IF lower(COALESCE(p_payment_method, 'cod')) = 'cod' AND v_cod_allowed THEN
        v_cod_fee := COALESCE(v_shipping_rule.cod_fee, 0);
      END IF;
    END IF;
  END IF;

  -- Tax calculation (only if owner confirmed GST configuration)
  IF v_tax_configured THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_lines)
    LOOP
      IF COALESCE((v_item->>'available')::BOOLEAN, false) THEN
        SELECT tr.cgst_rate, tr.sgst_rate, tr.igst_rate, tr.is_tax_inclusive
        INTO v_tax_rec
        FROM public.product_tax_assignments pta
        JOIN public.tax_categories tc ON tc.id = pta.tax_category_id AND tc.is_active = true
        JOIN LATERAL (
          SELECT * FROM public.tax_rates r
          WHERE r.tax_category_id = tc.id
            AND r.is_active = true
            AND r.effective_from <= timezone('utc', now())
            AND (r.effective_to IS NULL OR r.effective_to >= timezone('utc', now()))
          ORDER BY r.effective_from DESC
          LIMIT 1
        ) tr ON true
        WHERE pta.product_id = (v_item->>'product_id')::UUID;

        IF v_tax_rec IS NOT NULL THEN
          DECLARE
            v_eff_rate NUMERIC(6,2) := CASE WHEN v_same_state THEN (v_tax_rec.cgst_rate + v_tax_rec.sgst_rate) ELSE v_tax_rec.igst_rate END;
            v_net_line NUMERIC(12,2) := (v_item->>'line_total')::NUMERIC;
          BEGIN
            IF v_subtotal > 0 AND v_discount_total > 0 THEN
              v_net_line := GREATEST(0, ROUND(v_net_line - (v_discount_total * (v_net_line / v_subtotal)), 2));
            END IF;
            IF v_tax_rec.is_tax_inclusive THEN
              v_line_taxable := ROUND(v_net_line / (1 + (v_eff_rate / 100.0)), 2);
              v_line_tax := ROUND(v_net_line - v_line_taxable, 2);
            ELSE
              v_line_taxable := v_net_line;
              v_line_tax := ROUND(v_line_taxable * (v_eff_rate / 100.0), 2);
              v_tax_total := v_tax_total + v_line_tax;
            END IF;
            IF v_same_state THEN
              v_cgst_total := v_cgst_total + ROUND(v_line_tax / 2.0, 2);
              v_sgst_total := v_sgst_total + (v_line_tax - ROUND(v_line_tax / 2.0, 2));
            ELSE
              v_igst_total := v_igst_total + v_line_tax;
            END IF;
          END;
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_grand_total := GREATEST(0, ROUND(v_subtotal - v_discount_total + v_shipping_amount + v_cod_fee + v_tax_total, 2));

  v_quote_payload := concat_ws('|',
    v_lines::TEXT,
    COALESCE(upper(trim(p_coupon_code)), ''),
    v_subtotal::TEXT,
    v_discount_total::TEXT,
    v_shipping_amount::TEXT,
    v_cod_fee::TEXT,
    v_tax_total::TEXT,
    v_grand_total::TEXT
  );
  v_quote_hash := encode(sha256(convert_to(v_quote_payload, 'UTF8')), 'hex');

  RETURN jsonb_build_object(
    'lines', v_lines,
    'subtotal', v_subtotal,
    'mrp_total', v_mrp_total,
    'savings_from_mrp', GREATEST(0, v_mrp_total - v_subtotal),
    'coupon_code', v_coupon_code,
    'coupon_valid', v_coupon_valid,
    'coupon_message', v_coupon_message,
    'discount_amount', v_discount_total,
    'shipping_amount', v_shipping_amount,
    'free_shipping_threshold', v_free_threshold,
    'free_shipping_remaining', CASE WHEN v_free_threshold IS NULL THEN NULL ELSE GREATEST(0, v_free_threshold - GREATEST(0, v_subtotal - v_discount_total)) END,
    'cod_available', v_cod_allowed,
    'cod_fee', v_cod_fee,
    'tax_configured', v_tax_configured,
    'cgst_amount', v_cgst_total,
    'sgst_amount', v_sgst_total,
    'igst_amount', v_igst_total,
    'tax_amount', v_cgst_total + v_sgst_total + v_igst_total,
    'grand_total', v_grand_total,
    'has_stock_issue', v_has_stock_issue,
    'maintenance_mode', v_maintenance,
    'quote_hash', v_quote_hash
  );
END;
$$;

-- ============================================================================
-- SECTION 40: ATOMIC COD ORDER PLACEMENT, TRACKING, CANCEL/RETURN & REVIEWS
-- ============================================================================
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

  IF NOT COALESCE((v_quote->>'cod_available')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'Cash on Delivery is currently disabled in shipping settings.';
  END IF;

  IF COALESCE((v_quote->>'has_stock_issue')::BOOLEAN, false) THEN
    RAISE EXCEPTION 'One or more items in your bag are out of stock or exceed available stock.';
  END IF;

  IF p_quote_hash IS NOT NULL AND trim(p_quote_hash) <> '' AND v_quote->>'quote_hash' <> trim(p_quote_hash) THEN
    RAISE EXCEPTION 'Prices, stock, or offers changed since your last quote. Please review your updated summary.';
  END IF;

  -- Customer resolution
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

  -- Lock & decrement inventory atomically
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
    p_shipping_address->>'state',
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    trim(p_idempotency_key),
    v_guest_token_hash,
    'cod',
    v_quote->>'coupon_code'
  )
  RETURNING id INTO v_order_id;

  -- Insert order items snapshots
  FOR v_line IN SELECT * FROM jsonb_array_elements(v_quote->'lines')
  LOOP
    INSERT INTO public.order_items (
      order_id, product_id, variant_id,
      product_name_snapshot, variant_name_snapshot, sku_snapshot,
      selected_size_snapshot, concentration_snapshot,
      quantity, mrp_snapshot, unit_price_snapshot,
      taxable_value, tax_amount, line_total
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
      (v_line->>'line_total')::NUMERIC,
      0,
      (v_line->>'line_total')::NUMERIC
    );
  END LOOP;

  -- Shipping & billing snapshots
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

  -- Record coupon redemption atomically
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
    'idempotent_replay', false
  );
END;
$$;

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
    'line_total', oi.line_total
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

  RETURN jsonb_build_object(
    'order_number', v_order.order_number,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'fulfilment_status', v_order.fulfilment_status,
    'payment_method', v_order.payment_method,
    'subtotal_amount', v_order.subtotal_amount,
    'discount_amount', v_order.discount_amount,
    'tax_amount', v_order.tax_amount,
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
    'shipping_summary', v_shipping
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_order_cancellation(
  p_order_number TEXT,
  p_reason TEXT,
  p_token TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
  v_order RECORD;
BEGIN
  SELECT * INTO v_order
  FROM public.orders o
  WHERE upper(o.order_number) = upper(trim(p_order_number))
    AND (
      (v_cust_id IS NOT NULL AND o.customer_id = v_cust_id)
      OR (p_token IS NOT NULL AND o.guest_token_hash = encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex'))
    )
  LIMIT 1;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found or unauthorized';
  END IF;

  IF v_order.order_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Order cannot be cancelled after processing begins';
  END IF;

  UPDATE public.orders
  SET cancellation_requested_at = timezone('utc', now()),
      cancel_reason = NULLIF(trim(p_reason), '')
  WHERE id = v_order.id;

  INSERT INTO public.admin_notifications (
    notification_type, title, message, related_resource_type, related_resource_id
  ) VALUES (
    'order_status',
    'Cancellation requested: ' || v_order.order_number,
    COALESCE(NULLIF(trim(p_reason), ''), 'Customer requested cancellation.'),
    'order',
    v_order.id::TEXT
  );

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_order_return(
  p_order_number TEXT,
  p_reason TEXT,
  p_token TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
  v_order RECORD;
BEGIN
  SELECT * INTO v_order
  FROM public.orders o
  WHERE upper(o.order_number) = upper(trim(p_order_number))
    AND (
      (v_cust_id IS NOT NULL AND o.customer_id = v_cust_id)
      OR (p_token IS NOT NULL AND o.guest_token_hash = encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex'))
    )
  LIMIT 1;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found or unauthorized';
  END IF;

  IF v_order.order_status <> 'delivered' THEN
    RAISE EXCEPTION 'Returns can only be requested for delivered orders';
  END IF;

  IF COALESCE(v_order.delivered_at, v_order.updated_at) < timezone('utc', now()) - INTERVAL '7 days' THEN
    RAISE EXCEPTION 'Return window (7 days from delivery) has closed';
  END IF;

  UPDATE public.orders
  SET return_requested_at = timezone('utc', now()),
      return_reason = NULLIF(trim(p_reason), '')
  WHERE id = v_order.id;

  INSERT INTO public.admin_notifications (
    notification_type, title, message, related_resource_type, related_resource_id
  ) VALUES (
    'order_status',
    'Return requested: ' || v_order.order_number,
    COALESCE(NULLIF(trim(p_reason), ''), 'Customer requested return.'),
    'order',
    v_order.id::TEXT
  );

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_product_review(
  p_product_id UUID,
  p_order_item_id UUID,
  p_rating INTEGER,
  p_longevity INTEGER DEFAULT NULL,
  p_sillage INTEGER DEFAULT NULL,
  p_note_accuracy INTEGER DEFAULT NULL,
  p_title TEXT DEFAULT '',
  p_body TEXT DEFAULT ''
)
RETURNS public.product_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID := public.current_customer_id();
  v_order_id UUID;
  v_review public.product_reviews;
BEGIN
  IF v_cust_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to submit a verified buyer review';
  END IF;

  SELECT o.id INTO v_order_id
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND oi.product_id = p_product_id
    AND o.customer_id = v_cust_id
    AND o.order_status = 'delivered'
  LIMIT 1;

  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'Only customers with a delivered order containing this fragrance can review it';
  END IF;

  INSERT INTO public.product_reviews (
    product_id, customer_id, order_id, order_item_id,
    rating, longevity_rating, sillage_rating, note_accuracy_rating,
    title, body, status, is_verified_buyer
  ) VALUES (
    p_product_id, v_cust_id, v_order_id, p_order_item_id,
    p_rating, p_longevity, p_sillage, p_note_accuracy,
    trim(COALESCE(p_title, '')), trim(p_body), 'pending', true
  )
  RETURNING * INTO v_review;

  RETURN v_review;
END;
$$;

-- Restrict direct PUBLIC execution and grant explicitly to anon / authenticated where intended
REVOKE ALL ON FUNCTION public.get_public_store_config() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_catalogue() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_product_detail(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_offers() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.subscribe_newsletter(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.calculate_storefront_quote(JSONB, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_cod_order(TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.track_order_public(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_order_cancellation(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_order_return(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_customer_profile(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.merge_wishlist_items(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_or_delete_customer_address(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_product_review(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_public_store_config() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_catalogue() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_product_detail(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_offers() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscribe_newsletter(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_storefront_quote(JSONB, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_cod_order(TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_order_public(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_order_cancellation(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_order_return(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_customer_profile(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_wishlist_items(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_or_delete_customer_address(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_product_review(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER, TEXT, TEXT) TO authenticated;

-- ============================================================================
-- SECTION 41: STATIC & LEGAL PAGE PLACEHOLDERS ([OWNER TO PROVIDE])
-- ============================================================================
INSERT INTO public.content_sections (section_key, section_type, title, body, metadata, display_order, is_published)
VALUES
  ('about-vespera', 'static_page', 'About Vespera', 'Vespera is an Indian luxury editorial fragrance house pairing rare botanicals, aged woods, and luminous citruses in sculptural glass flacons. [OWNER TO PROVIDE: Extended founder story & atelier address]', '{"has_placeholder": true}'::jsonb, 10, true),
  ('contact-vespera', 'static_page', 'Contact & Concierge', 'Reach the Vespera Concierge team for fragrance guidance and order assistance. [OWNER TO PROVIDE: Final support hours & registered office disclosures]', '{"has_placeholder": true}'::jsonb, 11, true),
  ('privacy-policy', 'legal_page', 'Privacy Policy', '[OWNER TO PROVIDE: Legal Privacy Policy covering personal data collection, OTP login, order records, cookies, and grievance officer details under Indian IT rules.]', '{"has_placeholder": true}'::jsonb, 12, true),
  ('terms-of-service', 'legal_page', 'Terms of Service', '[OWNER TO PROVIDE: Terms of Service governing orders, pricing in INR, intellectual property, and jurisdiction.]', '{"has_placeholder": true}'::jsonb, 13, true),
  ('shipping-policy', 'legal_page', 'Shipping & Dispatch Policy', '[OWNER TO PROVIDE: Confirmed Pan-India dispatch timeline, courier rules for fragrance liquids, and COD terms.]', '{"has_placeholder": true}'::jsonb, 14, true),
  ('returns-policy', 'legal_page', 'Returns, Exchanges & Refunds', '[OWNER TO PROVIDE: Confirmed unopened seal condition, return window, damaged-in-transit claim process, and refund timeline.]', '{"has_placeholder": true}'::jsonb, 15, true),
  ('faq', 'static_page', 'Frequently Asked Questions', '[OWNER TO PROVIDE: Final customer FAQs covering Extrait vs EDP longevity, Discovery Sets, storage, and shipping.]', '{"has_placeholder": true}'::jsonb, 16, true)
ON CONFLICT (section_key) DO NOTHING;


-- ============================================================================
-- SECTION 42: PHASE 3 STAFF & OPERATIONS SCHEMA EXTENSIONS
-- ============================================================================
ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'task_assigned';
ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'support_ticket';
ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'shipment_update';
ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'overdue_order';
ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'security_alert';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS requires_password_reset BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS avatar_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS notification_preferences JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.user_permission_overrides
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reason TEXT;

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS large_stock_adjustment_threshold INTEGER CHECK (large_stock_adjustment_threshold IS NULL OR large_stock_adjustment_threshold > 0),
  ADD COLUMN IF NOT EXISTS cod_max_order_amount NUMERIC(12,2) CHECK (cod_max_order_amount IS NULL OR cod_max_order_amount >= 0);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cod_collected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cod_collected_amount NUMERIC(12,2) CHECK (cod_collected_amount IS NULL OR cod_collected_amount >= 0),
  ADD COLUMN IF NOT EXISTS cod_collected_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS return_review_status TEXT CHECK (return_review_status IS NULL OR return_review_status IN ('pending', 'approved', 'rejected', 'pickup_arranged', 'received', 'closed')),
  ADD COLUMN IF NOT EXISTS return_review_note TEXT,
  ADD COLUMN IF NOT EXISTS return_reviewed_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS return_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refund_status TEXT CHECK (refund_status IS NULL OR refund_status IN ('not_applicable', 'requested', 'pending', 'completed'));

ALTER TABLE public.admin_notifications
  ADD COLUMN IF NOT EXISTS recipient_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS recipient_role_slug TEXT;

-- ============================================================================
-- SECTION 43: PHASE 3 FINE-GRAINED PERMISSION CATALOG & DEFAULT ROLE MATRIX
-- ============================================================================
INSERT INTO public.admin_roles (slug, name, description, is_system)
VALUES (
  'support_agent',
  'Support Agent',
  'Customer lookup, ticket handling, and return/cancellation triage without financial or pricing access.',
  false
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (resource, action, description)
VALUES
  ('panel_admin', 'view', 'Enter Master Admin console (/admin/*)'),
  ('panel_staff', 'view', 'Enter Operations Staff panel (/staff/*)'),
  ('analytics_financial', 'view', 'View revenue, margins, and financial reports'),
  ('analytics_financial', 'export', 'Export financial analytics'),
  ('orders_assign', 'edit', 'Assign or reassign orders to fulfilment staff'),
  ('orders_cancel', 'approve', 'Approve or reject order cancellations'),
  ('orders_cod_collect', 'approve', 'Record Cash on Delivery payment collection'),
  ('orders_packing_slip', 'view', 'View and print packing slips'),
  ('shipments', 'view', 'View manual shipment and carrier tracking'),
  ('shipments', 'create', 'Create shipment records'),
  ('shipments', 'edit', 'Update carrier tracking and delivery status'),
  ('returns', 'view', 'View customer return and cancellation requests'),
  ('returns', 'approve', 'Review returns and mark refund status as requested/pending'),
  ('inventory_costs', 'view', 'View supplier unit costs on stock receipts'),
  ('products_content', 'edit', 'Edit non-pricing fragrance copy, notes, and SEO'),
  ('products_media', 'edit', 'Upload and arrange product imagery'),
  ('products_price', 'edit', 'Modify variant MRP and selling prices'),
  ('products_publish', 'approve', 'Publish or archive products'),
  ('customers_contact', 'view', 'Reveal masked customer email and phone'),
  ('customers_notes', 'view', 'View internal staff customer notes'),
  ('customers_notes', 'create', 'Add internal staff customer notes'),
  ('customers_spend', 'view', 'View customer lifetime value and order spend'),
  ('customers_pii_export', 'export', 'Export customer records'),
  ('support', 'view', 'View support tickets and customer messages'),
  ('support', 'create', 'Create support tickets for customers'),
  ('support', 'edit', 'Reply, assign, and update ticket statuses'),
  ('support', 'approve', 'Resolve and close support tickets'),
  ('tasks', 'view', 'View assigned staff tasks'),
  ('tasks', 'create', 'Create operational tasks'),
  ('tasks', 'edit', 'Update own or assigned task progress'),
  ('tasks', 'approve', 'Complete or close tasks'),
  ('tasks', 'manage_settings', 'Manage and reassign all team tasks'),
  ('staff_overrides', 'edit', 'Grant or revoke individual staff permission overrides'),
  ('staff_roles', 'manage_settings', 'Create and edit custom roles and role permissions'),
  ('reports', 'view', 'View operational staff activity and fulfilment summaries'),
  ('reports', 'export', 'Export permitted operational reports'),
  ('activity_logs_team', 'view', 'View operational logs across staff team'),
  ('activity_logs_own', 'view', 'View own staff activity log')
ON CONFLICT (resource, action) DO NOTHING;

-- Master Admin receives all new permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
CROSS JOIN public.permissions pm
WHERE ar.slug = 'master_admin'
ON CONFLICT DO NOTHING;

-- Store Manager Phase 3 permissions (strictly excludes panel_admin, analytics_financial, prices, publish, costs, staff overrides)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'panel_staff' AND pm.action = 'view')
  OR (pm.resource = 'orders_assign' AND pm.action = 'edit')
  OR (pm.resource = 'orders_cancel' AND pm.action = 'approve')
  OR (pm.resource = 'orders_cod_collect' AND pm.action = 'approve')
  OR (pm.resource = 'orders_packing_slip' AND pm.action = 'view')
  OR (pm.resource = 'shipments' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'returns' AND pm.action IN ('view', 'approve'))
  OR (pm.resource = 'products_content' AND pm.action = 'edit')
  OR (pm.resource = 'products_media' AND pm.action = 'edit')
  OR (pm.resource = 'customers_contact' AND pm.action = 'view')
  OR (pm.resource = 'customers_notes' AND pm.action IN ('view', 'create'))
  OR (pm.resource = 'support' AND pm.action IN ('view', 'create', 'edit', 'approve'))
  OR (pm.resource = 'tasks' AND pm.action IN ('view', 'create', 'edit', 'approve', 'manage_settings'))
  OR (pm.resource = 'staff' AND pm.action = 'view')
  OR (pm.resource = 'reports' AND pm.action = 'view')
  OR (pm.resource IN ('activity_logs_team', 'activity_logs_own') AND pm.action = 'view')
)
WHERE ar.slug = 'store_manager'
ON CONFLICT DO NOTHING;

-- Fulfilment Staff Phase 3 permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'panel_staff' AND pm.action = 'view')
  OR (pm.resource = 'orders_cod_collect' AND pm.action = 'approve')
  OR (pm.resource = 'orders_packing_slip' AND pm.action = 'view')
  OR (pm.resource = 'shipments' AND pm.action IN ('view', 'create', 'edit'))
  OR (pm.resource = 'returns' AND pm.action = 'view')
  OR (pm.resource = 'tasks' AND pm.action IN ('view', 'edit', 'approve'))
  OR (pm.resource = 'reports' AND pm.action = 'view')
  OR (pm.resource = 'activity_logs_own' AND pm.action = 'view')
)
WHERE ar.slug = 'fulfilment_staff'
ON CONFLICT DO NOTHING;

-- Inventory Staff Phase 3 permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource = 'panel_staff' AND pm.action = 'view')
  OR (pm.resource = 'tasks' AND pm.action IN ('view', 'edit', 'approve'))
  OR (pm.resource = 'reports' AND pm.action = 'view')
  OR (pm.resource = 'activity_logs_own' AND pm.action = 'view')
)
WHERE ar.slug = 'inventory_staff'
ON CONFLICT DO NOTHING;

-- Support Agent default role permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT ar.id, pm.id
FROM public.admin_roles ar
JOIN public.permissions pm ON (
  (pm.resource IN ('dashboard', 'panel_staff', 'orders', 'returns', 'customers', 'customers_contact', 'notifications', 'activity_logs_own', 'reports') AND pm.action = 'view')
  OR (pm.resource = 'customers_notes' AND pm.action IN ('view', 'create'))
  OR (pm.resource = 'support' AND pm.action IN ('view', 'create', 'edit', 'approve'))
  OR (pm.resource = 'tasks' AND pm.action IN ('view', 'edit', 'approve'))
  OR (pm.resource = 'notifications' AND pm.action = 'edit')
)
WHERE ar.slug = 'support_agent'
ON CONFLICT DO NOTHING;

-- ============================================================================
-- SECTION 44: UPGRADED PERMISSION ENGINE & ANTI-ESCALATION GUARDS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.has_permission(
  target_resource TEXT,
  target_action permission_action_enum,
  check_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    WHERE p.id = check_user_id
      AND p.is_active = true
      AND ur.is_active = true
      AND p.requires_password_reset = false
      AND (
        ar.slug = 'master_admin'
        OR (
          NOT EXISTS (
            SELECT 1
            FROM public.user_permission_overrides upo
            JOIN public.permissions pm ON pm.id = upo.permission_id
            WHERE upo.user_id = p.id
              AND pm.resource = target_resource
              AND pm.action = target_action
              AND upo.granted = false
              AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
          )
          AND (
            EXISTS (
              SELECT 1
              FROM public.role_permissions rp
              JOIN public.permissions pm ON pm.id = rp.permission_id
              WHERE rp.role_id = ar.id
                AND pm.resource = target_resource
                AND pm.action = target_action
            )
            OR EXISTS (
              SELECT 1
              FROM public.user_permission_overrides upo
              JOIN public.permissions pm ON pm.id = upo.permission_id
              WHERE upo.user_id = p.id
                AND pm.resource = target_resource
                AND pm.action = target_action
                AND upo.granted = true
                AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS TABLE (
  role_slug TEXT,
  role_name TEXT,
  resource TEXT,
  action permission_action_enum
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ar.slug, ar.name, pm.resource, pm.action
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  JOIN public.permissions pm ON (
    p.requires_password_reset = false
    AND (
      ar.slug = 'master_admin'
      OR EXISTS (
        SELECT 1 FROM public.role_permissions rp
        WHERE rp.role_id = ar.id AND rp.permission_id = pm.id
      )
      OR EXISTS (
        SELECT 1 FROM public.user_permission_overrides upo
        WHERE upo.user_id = p.id
          AND upo.permission_id = pm.id
          AND upo.granted = true
          AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
      )
    )
  )
  WHERE p.id = auth.uid()
    AND p.is_active = true
    AND ur.is_active = true
    AND NOT EXISTS (
      SELECT 1 FROM public.user_permission_overrides upo
      WHERE upo.user_id = p.id
        AND upo.permission_id = pm.id
        AND upo.granted = false
        AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
    );
$$;

-- Harden self-escalation & last-Master-Admin guard
CREATE OR REPLACE FUNCTION public.prevent_self_master_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_old_slug TEXT;
  v_other_masters INTEGER;
BEGIN
  SELECT slug INTO v_target_slug FROM public.admin_roles WHERE id = NEW.role_id;
  IF TG_OP = 'UPDATE' THEN
    SELECT slug INTO v_old_slug FROM public.admin_roles WHERE id = OLD.role_id;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'Only an active Master Admin can assign or modify staff roles';
  END IF;

  IF auth.uid() = NEW.user_id AND TG_OP = 'UPDATE' THEN
    IF v_target_slug <> 'master_admin' OR NEW.is_active = false THEN
      RAISE EXCEPTION 'Master Admin cannot demote or deactivate their own active account';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND v_old_slug = 'master_admin' AND (v_target_slug <> 'master_admin' OR NEW.is_active = false) THEN
    SELECT COUNT(*) INTO v_other_masters
    FROM public.user_roles ur
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ar.slug = 'master_admin'
      AND ur.is_active = true
      AND p.is_active = true
      AND ur.user_id <> NEW.user_id;

    IF v_other_masters < 1 THEN
      RAISE EXCEPTION 'Cannot remove or deactivate the last active Master Admin';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_delete_last_master ON public.user_roles;
CREATE OR REPLACE FUNCTION public.prevent_delete_last_master_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_slug TEXT;
  v_other_masters INTEGER;
BEGIN
  SELECT slug INTO v_old_slug FROM public.admin_roles WHERE id = OLD.role_id;
  IF v_old_slug = 'master_admin' THEN
    SELECT COUNT(*) INTO v_other_masters
    FROM public.user_roles ur
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    WHERE ar.slug = 'master_admin' AND ur.is_active = true AND ur.user_id <> OLD.user_id;
    IF v_other_masters < 1 THEN
      RAISE EXCEPTION 'Cannot delete the last active Master Admin assignment';
    END IF;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_prevent_role_delete_last_master
  BEFORE DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_last_master_admin();

-- ============================================================================
-- SECTION 45: ORDER TRANSITIONS & MANUAL SHIPMENTS SCHEMA
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.order_status_transitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_status order_status_enum NOT NULL,
  to_status order_status_enum NOT NULL,
  required_resource TEXT NOT NULL DEFAULT 'orders',
  required_action permission_action_enum NOT NULL DEFAULT 'edit',
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (from_status, to_status)
);

INSERT INTO public.order_status_transitions (from_status, to_status, required_resource, required_action)
VALUES
  ('pending', 'confirmed', 'orders', 'edit'),
  ('pending', 'processing', 'orders', 'edit'),
  ('pending', 'cancelled', 'orders_cancel', 'approve'),
  ('confirmed', 'processing', 'orders', 'edit'),
  ('confirmed', 'shipped', 'orders', 'edit'),
  ('confirmed', 'cancelled', 'orders_cancel', 'approve'),
  ('processing', 'shipped', 'orders', 'edit'),
  ('processing', 'cancelled', 'orders_cancel', 'approve'),
  ('shipped', 'delivered', 'orders', 'edit'),
  ('shipped', 'returned', 'returns', 'approve'),
  ('delivered', 'returned', 'returns', 'approve')
ON CONFLICT (from_status, to_status) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  carrier_name TEXT NOT NULL,
  tracking_number TEXT,
  tracking_url TEXT,
  shipment_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    shipment_status IN (
      'pending', 'ready_for_dispatch', 'dispatched', 'in_transit',
      'out_for_delivery', 'delivered', 'failed_attempt', 'returned'
    )
  ),
  proof_note TEXT,
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id),
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (order_id)
);

CREATE TABLE IF NOT EXISTS public.shipment_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT,
  changed_by UUID REFERENCES public.profiles(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- SECTION 46: CUSTOMER NOTES, SUPPORT TICKETS, STAFF TASKS & NOTIFICATION READS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customer_internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.profiles(id),
  note TEXT NOT NULL CHECK (char_length(trim(note)) >= 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'phone' CHECK (channel IN ('phone', 'whatsapp', 'email', 'in_person', 'internal')),
  category TEXT NOT NULL DEFAULT 'order_inquiry',
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed')),
  subject TEXT NOT NULL CHECK (char_length(trim(subject)) >= 3),
  description TEXT NOT NULL,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  first_responded_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  resolution_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.profiles(id),
  is_internal_note BOOLEAN NOT NULL DEFAULT true,
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.staff_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT,
  task_type TEXT NOT NULL DEFAULT 'general' CHECK (task_type IN ('general', 'order', 'inventory', 'support', 'shipment')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  related_resource_type TEXT,
  related_resource_id TEXT,
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  completion_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.staff_notification_reads (
  notification_id UUID NOT NULL REFERENCES public.admin_notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_shipments_order ON public.shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets(status, assigned_to);
CREATE INDEX IF NOT EXISTS idx_staff_tasks_assignee ON public.staff_tasks(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_notifications_target ON public.admin_notifications(recipient_user_id, recipient_role_slug, created_at DESC);

DROP TRIGGER IF EXISTS trg_shipments_updated_at ON public.shipments;
CREATE TRIGGER trg_shipments_updated_at
  BEFORE UPDATE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_tasks_updated_at ON public.staff_tasks;
CREATE TRIGGER trg_staff_tasks_updated_at
  BEFORE UPDATE ON public.staff_tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- SECTION 47: COLUMN-LEVEL GUARD TRIGGERS & HARDENED RLS POLICIES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_order_financial_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR current_setting('vespera.internal_rpc', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF NOT public.has_role('master_admin') THEN
    IF NEW.subtotal_amount IS DISTINCT FROM OLD.subtotal_amount
       OR NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
       OR NEW.tax_amount IS DISTINCT FROM OLD.tax_amount
       OR NEW.shipping_amount IS DISTINCT FROM OLD.shipping_amount
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
       OR NEW.refunded_amount IS DISTINCT FROM OLD.refunded_amount
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_method IS DISTINCT FROM OLD.payment_method THEN
      RAISE EXCEPTION 'Forbidden: financial and payment fields on orders cannot be altered directly by staff';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_order_financial_columns ON public.orders;
CREATE TRIGGER trg_guard_order_financial_columns
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_financial_columns();

CREATE OR REPLACE FUNCTION public.guard_product_restricted_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR current_setting('vespera.internal_rpc', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'products' THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.has_permission('products_publish', 'approve') THEN
      RAISE EXCEPTION 'Forbidden: publishing or archiving products requires products_publish approval permission';
    END IF;
  ELSIF TG_TABLE_NAME = 'product_variants' THEN
    IF (NEW.mrp IS DISTINCT FROM OLD.mrp OR NEW.selling_price IS DISTINCT FROM OLD.selling_price)
       AND NOT (public.has_permission('products_price', 'edit') OR public.has_permission('pricing', 'edit')) THEN
      RAISE EXCEPTION 'Forbidden: modifying MRP or selling prices requires pricing permission';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_products_publish ON public.products;
CREATE TRIGGER trg_guard_products_publish
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_restricted_columns();

DROP TRIGGER IF EXISTS trg_guard_variants_price ON public.product_variants;
CREATE TRIGGER trg_guard_variants_price
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_restricted_columns();

-- Harden inventory direct table mutations (route stock mutations through RPCs)
DROP POLICY IF EXISTS "Authorized manage inventory" ON public.inventory;
DROP POLICY IF EXISTS "Master admin direct inventory manage" ON public.inventory;
CREATE POLICY "Master admin direct inventory manage" ON public.inventory
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

-- Allow Master Admin to manage custom roles & role_permissions safely
DROP POLICY IF EXISTS "Master admin manages admin_roles" ON public.admin_roles;
CREATE POLICY "Master admin manages admin_roles" ON public.admin_roles
  FOR ALL TO authenticated
  USING (public.has_permission('staff_roles', 'manage_settings'))
  WITH CHECK (public.has_permission('staff_roles', 'manage_settings'));

DROP POLICY IF EXISTS "Master admin manages role_permissions" ON public.role_permissions;
CREATE POLICY "Master admin manages role_permissions" ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.has_permission('staff_roles', 'manage_settings'))
  WITH CHECK (public.has_permission('staff_roles', 'manage_settings'));

-- Allow staff to read their own activity_logs (immutable: zero UPDATE/DELETE policies)
DROP POLICY IF EXISTS "Staff read own activity_logs" ON public.activity_logs;
CREATE POLICY "Staff read own activity_logs" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    AND (
      actor_id = (SELECT auth.uid())
      OR public.has_permission('activity_logs', 'view')
      OR (public.has_permission('activity_logs_team', 'view') AND COALESCE(metadata->>'actor_role', '') <> 'master_admin')
    )
  );

-- Notification targeting policy update (own or role-matched or global broadcast)
DROP POLICY IF EXISTS "Authorized view notifications" ON public.admin_notifications;
CREATE POLICY "Authorized view notifications" ON public.admin_notifications
  FOR SELECT TO authenticated
  USING (
    public.has_permission('notifications', 'view')
    AND (
      recipient_user_id = (SELECT auth.uid())
      OR (
        recipient_user_id IS NULL
        AND (
          recipient_role_slug IS NULL
          OR public.has_role(recipient_role_slug)
          OR public.has_role('master_admin')
        )
      )
    )
  );

-- Enable RLS on all new Phase 3 tables
ALTER TABLE public.order_status_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active staff view order transitions" ON public.order_status_transitions;
CREATE POLICY "Active staff view order transitions" ON public.order_status_transitions
  FOR SELECT TO authenticated USING (public.is_active_staff());

DROP POLICY IF EXISTS "Master admin manages order transitions" ON public.order_status_transitions;
CREATE POLICY "Master admin manages order transitions" ON public.order_status_transitions
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Authorized view shipments" ON public.shipments;
CREATE POLICY "Authorized view shipments" ON public.shipments
  FOR SELECT TO authenticated
  USING (public.has_permission('shipments', 'view') OR public.has_permission('orders', 'view'));

DROP POLICY IF EXISTS "Master admin manages shipments" ON public.shipments;
CREATE POLICY "Master admin manages shipments" ON public.shipments
  FOR ALL TO authenticated
  USING (public.has_role('master_admin'))
  WITH CHECK (public.has_role('master_admin'));

DROP POLICY IF EXISTS "Authorized view shipment history" ON public.shipment_status_history;
CREATE POLICY "Authorized view shipment history" ON public.shipment_status_history
  FOR SELECT TO authenticated
  USING (public.has_permission('shipments', 'view') OR public.has_permission('orders', 'view'));

DROP POLICY IF EXISTS "Authorized view customer internal notes" ON public.customer_internal_notes;
CREATE POLICY "Authorized view customer internal notes" ON public.customer_internal_notes
  FOR SELECT TO authenticated
  USING (public.has_permission('customers_notes', 'view'));

DROP POLICY IF EXISTS "Authorized create customer internal notes" ON public.customer_internal_notes;
CREATE POLICY "Authorized create customer internal notes" ON public.customer_internal_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('customers_notes', 'create') AND author_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized view support_tickets" ON public.support_tickets;
CREATE POLICY "Authorized view support_tickets" ON public.support_tickets
  FOR SELECT TO authenticated
  USING (public.has_permission('support', 'view') OR assigned_to = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized create support_tickets" ON public.support_tickets;
CREATE POLICY "Authorized create support_tickets" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('support', 'create') AND created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized update support_tickets" ON public.support_tickets;
CREATE POLICY "Authorized update support_tickets" ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.has_permission('support', 'edit') OR assigned_to = (SELECT auth.uid()))
  WITH CHECK (public.has_permission('support', 'edit') OR assigned_to = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized view support_ticket_messages" ON public.support_ticket_messages;
CREATE POLICY "Authorized view support_ticket_messages" ON public.support_ticket_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND (public.has_permission('support', 'view') OR t.assigned_to = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Authorized create support_ticket_messages" ON public.support_ticket_messages;
CREATE POLICY "Authorized create support_ticket_messages" ON public.support_ticket_messages
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('support', 'edit') AND author_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized view staff_tasks" ON public.staff_tasks;
CREATE POLICY "Authorized view staff_tasks" ON public.staff_tasks
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    AND (
      assigned_to = (SELECT auth.uid())
      OR created_by = (SELECT auth.uid())
      OR public.has_permission('tasks', 'manage_settings')
      OR public.has_role('master_admin')
    )
  );

DROP POLICY IF EXISTS "Authorized create staff_tasks" ON public.staff_tasks;
CREATE POLICY "Authorized create staff_tasks" ON public.staff_tasks
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('tasks', 'create') AND created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authorized update staff_tasks" ON public.staff_tasks;
CREATE POLICY "Authorized update staff_tasks" ON public.staff_tasks
  FOR UPDATE TO authenticated
  USING (
    public.is_active_staff()
    AND (
      (assigned_to = (SELECT auth.uid()) AND public.has_permission('tasks', 'edit'))
      OR public.has_permission('tasks', 'manage_settings')
      OR public.has_role('master_admin')
    )
  )
  WITH CHECK (
    public.is_active_staff()
    AND (
      (assigned_to = (SELECT auth.uid()) AND public.has_permission('tasks', 'edit'))
      OR public.has_permission('tasks', 'manage_settings')
      OR public.has_role('master_admin')
    )
  );

DROP POLICY IF EXISTS "Staff manage own notification reads" ON public.staff_notification_reads;
CREATE POLICY "Staff manage own notification reads" ON public.staff_notification_reads
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND public.is_active_staff())
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_active_staff());

-- ============================================================================
-- SECTION 48: TARGETED NOTIFICATION TRIGGERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.emit_phase3_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    IF TG_OP = 'INSERT' THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_role_slug
      ) VALUES (
        'new_order',
        'New Order: ' || NEW.order_number,
        'Order ' || NEW.order_number || ' placed via ' || upper(COALESCE(NEW.payment_method, 'cod')) || '.',
        'order',
        NEW.id::TEXT,
        'fulfilment_staff'
      );
    ELSIF TG_OP = 'UPDATE' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to AND NEW.assigned_to IS NOT NULL THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_user_id
      ) VALUES (
        'order_status',
        'Order Assigned: ' || NEW.order_number,
        'You have been assigned order ' || NEW.order_number || ' for fulfilment.',
        'order',
        NEW.id::TEXT,
        NEW.assigned_to
      );
    ELSIF TG_OP = 'UPDATE' AND (
      (NEW.cancellation_requested_at IS NOT NULL AND OLD.cancellation_requested_at IS NULL)
      OR (NEW.return_requested_at IS NOT NULL AND OLD.return_requested_at IS NULL)
    ) THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_role_slug
      ) VALUES (
        'order_status',
        'Customer Request: ' || NEW.order_number,
        'A customer submitted a cancellation or return request for ' || NEW.order_number || '.',
        'order',
        NEW.id::TEXT,
        'store_manager'
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'staff_tasks' THEN
    IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_user_id
      ) VALUES (
        'task_assigned',
        'Task Assigned: ' || NEW.title,
        'Priority: ' || NEW.priority || '.',
        'staff_task',
        NEW.id::TEXT,
        NEW.assigned_to
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'support_tickets' THEN
    IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
      INSERT INTO public.admin_notifications (
        notification_type, title, message, related_resource_type, related_resource_id, recipient_user_id
      ) VALUES (
        'support_ticket',
        'Ticket Assigned: ' || NEW.ticket_number,
        NEW.subject,
        'support_ticket',
        NEW.id::TEXT,
        NEW.assigned_to
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_phase3_order_notifications ON public.orders;
CREATE TRIGGER trg_phase3_order_notifications
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.emit_phase3_notifications();

DROP TRIGGER IF EXISTS trg_phase3_task_notifications ON public.staff_tasks;
CREATE TRIGGER trg_phase3_task_notifications
  AFTER INSERT OR UPDATE ON public.staff_tasks
  FOR EACH ROW EXECUTE FUNCTION public.emit_phase3_notifications();

DROP TRIGGER IF EXISTS trg_phase3_ticket_notifications ON public.support_tickets;
CREATE TRIGGER trg_phase3_ticket_notifications
  AFTER INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.emit_phase3_notifications();

-- ============================================================================
-- SECTION 49: STAFF WORKFLOW, PROFILE, ORDER, SHIPMENT, INVENTORY & REPORTING RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_staff_context()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT p.id, p.email, p.full_name, p.phone, p.is_active AS profile_active,
         p.requires_password_reset, p.last_seen_at, p.avatar_storage_path, p.notification_preferences,
         ur.is_active AS role_active, ar.slug AS role_slug, ar.name AS role_name
  INTO v_row
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'email', v_row.email,
    'full_name', v_row.full_name,
    'phone', v_row.phone,
    'is_active', (v_row.profile_active AND v_row.role_active),
    'requires_password_reset', v_row.requires_password_reset,
    'last_seen_at', v_row.last_seen_at,
    'avatar_storage_path', v_row.avatar_storage_path,
    'notification_preferences', v_row.notification_preferences,
    'role_slug', v_row.role_slug,
    'role_name', v_row.role_name
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_own_staff_profile(
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL,
  p_notification_preferences JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden: active staff session required';
  END IF;

  UPDATE public.profiles
  SET full_name = COALESCE(NULLIF(trim(p_full_name), ''), full_name),
      phone = NULLIF(trim(COALESCE(p_phone, '')), ''),
      notification_preferences = COALESCE(p_notification_preferences, notification_preferences)
  WHERE id = v_uid;

  PERFORM public.record_activity_log('staff_profile_updated', 'profile', v_uid::TEXT, jsonb_build_object('updated_self', true));
  RETURN public.get_my_staff_context();
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_requires_password_reset()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  UPDATE public.profiles SET requires_password_reset = false WHERE id = v_uid;
  PERFORM public.record_activity_log('staff_password_updated', 'profile', v_uid::TEXT, '{}'::jsonb);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.touch_staff_last_seen(p_event_type TEXT DEFAULT 'heartbeat')
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RETURN false;
  END IF;

  UPDATE public.profiles SET last_seen_at = timezone('utc', now()) WHERE id = v_uid;
  IF p_event_type IN ('staff_sign_in', 'staff_sign_out') THEN
    PERFORM public.record_activity_log(p_event_type, 'session', v_uid::TEXT, '{}'::jsonb);
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_user_permission_override(
  p_user_id UUID,
  p_resource TEXT,
  p_action permission_action_enum,
  p_granted BOOLEAN,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_reason TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perm_id UUID;
BEGIN
  IF NOT public.has_permission('staff_overrides', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: staff_overrides permission required';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Forbidden: cannot alter your own permission overrides';
  END IF;
  IF trim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'A reason is required for permission overrides';
  END IF;
  IF NOT public.has_role('master_admin') AND NOT public.has_permission(p_resource, p_action) THEN
    RAISE EXCEPTION 'Forbidden: cannot grant a permission you do not hold';
  END IF;

  SELECT id INTO v_perm_id FROM public.permissions WHERE resource = p_resource AND action = p_action LIMIT 1;
  IF v_perm_id IS NULL THEN
    RAISE EXCEPTION 'Unknown permission %.%', p_resource, p_action;
  END IF;

  IF p_granted IS NULL THEN
    DELETE FROM public.user_permission_overrides WHERE user_id = p_user_id AND permission_id = v_perm_id;
  ELSE
    INSERT INTO public.user_permission_overrides (user_id, permission_id, granted, expires_at, reason, updated_by, updated_at)
    VALUES (p_user_id, v_perm_id, p_granted, p_expires_at, trim(p_reason), auth.uid(), timezone('utc', now()))
    ON CONFLICT (user_id, permission_id) DO UPDATE
      SET granted = EXCLUDED.granted,
          expires_at = EXCLUDED.expires_at,
          reason = EXCLUDED.reason,
          updated_by = auth.uid(),
          updated_at = timezone('utc', now());
  END IF;

  PERFORM public.record_activity_log(
    'staff_override_updated',
    'user_permission_override',
    p_user_id::TEXT,
    jsonb_build_object('resource', p_resource, 'action', p_action, 'granted', p_granted, 'expires_at', p_expires_at, 'reason', trim(p_reason))
  );
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_custom_admin_role(
  p_role_id UUID DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_permission_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_existing RECORD;
BEGIN
  IF NOT public.has_permission('staff_roles', 'manage_settings') THEN
    RAISE EXCEPTION 'Forbidden: staff_roles manage_settings permission required';
  END IF;

  IF p_role_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.admin_roles WHERE id = p_role_id;
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION 'Role not found';
    END IF;
    IF v_existing.slug = 'master_admin' THEN
      RAISE EXCEPTION 'Master Admin role cannot be modified';
    END IF;

    UPDATE public.admin_roles
    SET name = COALESCE(NULLIF(trim(p_name), ''), name),
        description = COALESCE(p_description, description)
    WHERE id = p_role_id;
    v_id := p_role_id;
  ELSE
    IF trim(COALESCE(p_slug, '')) !~ '^[a-z][a-z0-9_]{2,40}$' THEN
      RAISE EXCEPTION 'Role slug must be lowercase letters/numbers/underscores';
    END IF;
    INSERT INTO public.admin_roles (slug, name, description, is_system)
    VALUES (trim(p_slug), trim(p_name), p_description, false)
    RETURNING id INTO v_id;
  END IF;

  DELETE FROM public.role_permissions WHERE role_id = v_id;
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_id, unnest(p_permission_ids)
  ON CONFLICT DO NOTHING;

  PERFORM public.record_activity_log('role_saved', 'admin_role', v_id::TEXT, jsonb_build_object('name', p_name, 'permission_count', COALESCE(array_length(p_permission_ids, 1), 0)));
  RETURN v_id;
END;
$$;

-- Validated Staff Order Status Transition RPC
CREATE OR REPLACE FUNCTION public.staff_update_order_status(
  p_order_id UUID,
  p_next_status order_status_enum,
  p_next_fulfilment fulfilment_status_enum DEFAULT NULL,
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
  v_rule RECORD;
  v_line RECORD;
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_ord.order_status <> p_next_status THEN
    SELECT * INTO v_rule
    FROM public.order_status_transitions
    WHERE from_status = v_ord.order_status
      AND to_status = p_next_status
      AND is_active = true
    LIMIT 1;

    IF v_rule.id IS NULL THEN
      RAISE EXCEPTION 'Order transition from % to % is not permitted', v_ord.order_status, p_next_status;
    END IF;

    IF NOT public.has_permission(v_rule.required_resource, v_rule.required_action) AND NOT public.has_permission('orders', 'edit') THEN
      RAISE EXCEPTION 'Forbidden: insufficient permission for % -> % transition', v_ord.order_status, p_next_status;
    END IF;
  ELSIF NOT public.has_permission('orders', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: orders edit permission required';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.orders
  SET order_status = p_next_status,
      fulfilment_status = COALESCE(p_next_fulfilment, fulfilment_status),
      shipped_at = CASE WHEN p_next_status = 'shipped' AND shipped_at IS NULL THEN timezone('utc', now()) ELSE shipped_at END,
      delivered_at = CASE WHEN p_next_status = 'delivered' AND delivered_at IS NULL THEN timezone('utc', now()) ELSE delivered_at END
  WHERE id = p_order_id;

  -- Add note onto latest auto-recorded status history row or insert explicitly when only fulfilment changed
  IF v_ord.order_status <> p_next_status THEN
    UPDATE public.order_status_history
    SET note = NULLIF(trim(COALESCE(p_note, '')), '')
    WHERE id = (
      SELECT id FROM public.order_status_history
      WHERE order_id = p_order_id AND new_status = p_next_status
      ORDER BY changed_at DESC LIMIT 1
    );
  ELSIF trim(COALESCE(p_note, '')) <> '' THEN
    INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, note)
    VALUES (p_order_id, v_ord.order_status, p_next_status, auth.uid(), trim(p_note));
  END IF;

  -- Release reserved stock automatically when cancelling an unshipped order
  IF v_ord.order_status <> 'cancelled' AND p_next_status = 'cancelled' THEN
    FOR v_line IN
      SELECT variant_id, quantity FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      UPDATE public.inventory
      SET reserved_stock = GREATEST(0, reserved_stock - v_line.quantity)
      WHERE variant_id = v_line.variant_id;
    END LOOP;
  END IF;

  PERFORM public.record_activity_log(
    'order_status_updated',
    'order',
    p_order_id::TEXT,
    jsonb_build_object('order_number', v_ord.order_number, 'from', v_ord.order_status, 'to', p_next_status, 'note', trim(COALESCE(p_note, '')))
  );

  RETURN jsonb_build_object('order_id', p_order_id, 'order_status', p_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_assign_order(p_order_id UUID, p_assignee_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission('orders_assign', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: orders_assign permission required';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);
  UPDATE public.orders SET assigned_to = p_assignee_id WHERE id = p_order_id;
  PERFORM public.record_activity_log('order_assigned', 'order', p_order_id::TEXT, jsonb_build_object('assigned_to', p_assignee_id));
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mark_cod_collected(
  p_order_id UUID,
  p_amount NUMERIC(12,2),
  p_note TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
BEGIN
  IF NOT public.has_permission('orders_cod_collect', 'approve') THEN
    RAISE EXCEPTION 'Forbidden: orders_cod_collect permission required';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_ord.payment_method <> 'cod' THEN
    RAISE EXCEPTION 'Only Cash on Delivery orders can be marked COD collected here';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);
  UPDATE public.orders
  SET payment_status = 'paid',
      cod_collected_at = timezone('utc', now()),
      cod_collected_amount = COALESCE(p_amount, v_ord.total_amount),
      cod_collected_by = auth.uid()
  WHERE id = p_order_id;

  PERFORM public.record_activity_log('cod_collected', 'order', p_order_id::TEXT, jsonb_build_object('order_number', v_ord.order_number, 'amount', p_amount, 'note', p_note));
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_upsert_shipment(
  p_order_id UUID,
  p_carrier_name TEXT,
  p_tracking_number TEXT DEFAULT NULL,
  p_tracking_url TEXT DEFAULT NULL,
  p_shipment_status TEXT DEFAULT 'pending',
  p_note TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
  v_ship RECORD;
  v_ship_id UUID;
BEGIN
  IF NOT public.has_permission('shipments', 'edit') AND NOT public.has_permission('shipments', 'create') THEN
    RAISE EXCEPTION 'Forbidden: shipments permission required';
  END IF;

  IF p_tracking_url IS NOT NULL AND trim(p_tracking_url) <> '' AND trim(p_tracking_url) !~* '^https?://' THEN
    RAISE EXCEPTION 'Tracking URL must start with http:// or https://';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  SELECT * INTO v_ship FROM public.shipments WHERE order_id = p_order_id FOR UPDATE;

  INSERT INTO public.shipments (
    order_id, carrier_name, tracking_number, tracking_url, shipment_status, proof_note,
    dispatched_at, delivered_at, created_by, updated_by
  ) VALUES (
    p_order_id, trim(p_carrier_name), NULLIF(trim(COALESCE(p_tracking_number, '')), ''),
    NULLIF(trim(COALESCE(p_tracking_url, '')), ''), p_shipment_status, NULLIF(trim(COALESCE(p_note, '')), ''),
    CASE WHEN p_shipment_status IN ('dispatched', 'in_transit', 'out_for_delivery', 'delivered') THEN timezone('utc', now()) ELSE NULL END,
    CASE WHEN p_shipment_status = 'delivered' THEN timezone('utc', now()) ELSE NULL END,
    auth.uid(), auth.uid()
  )
  ON CONFLICT (order_id) DO UPDATE SET
    carrier_name = EXCLUDED.carrier_name,
    tracking_number = EXCLUDED.tracking_number,
    tracking_url = EXCLUDED.tracking_url,
    shipment_status = EXCLUDED.shipment_status,
    proof_note = COALESCE(EXCLUDED.proof_note, shipments.proof_note),
    dispatched_at = COALESCE(shipments.dispatched_at, EXCLUDED.dispatched_at),
    delivered_at = COALESCE(shipments.delivered_at, EXCLUDED.delivered_at),
    updated_by = auth.uid()
  RETURNING id INTO v_ship_id;

  IF v_ship.id IS NULL OR v_ship.shipment_status IS DISTINCT FROM p_shipment_status OR trim(COALESCE(p_note, '')) <> '' THEN
    INSERT INTO public.shipment_status_history (shipment_id, previous_status, new_status, note, changed_by)
    VALUES (v_ship_id, v_ship.shipment_status, p_shipment_status, NULLIF(trim(COALESCE(p_note, '')), ''), auth.uid());
  END IF;

  -- Synchronize Phase 2 customer tracking fields on orders
  PERFORM set_config('vespera.internal_rpc', 'on', true);
  UPDATE public.orders
  SET carrier_name = trim(p_carrier_name),
      tracking_number = NULLIF(trim(COALESCE(p_tracking_number, '')), ''),
      tracking_url = NULLIF(trim(COALESCE(p_tracking_url, '')), '')
  WHERE id = p_order_id;

  PERFORM public.record_activity_log(
    'shipment_updated',
    'shipment',
    v_ship_id::TEXT,
    jsonb_build_object('order_number', v_ord.order_number, 'carrier', p_carrier_name, 'status', p_shipment_status)
  );
  RETURN v_ship_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_review_order_request(
  p_order_id UUID,
  p_action_kind TEXT,
  p_review_status TEXT,
  p_refund_status TEXT DEFAULT 'not_applicable',
  p_note TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord RECORD;
BEGIN
  IF NOT public.has_permission('returns', 'approve') AND NOT public.has_permission('orders_cancel', 'approve') THEN
    RAISE EXCEPTION 'Forbidden: returns or cancellation approval permission required';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_ord.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);
  UPDATE public.orders
  SET return_review_status = p_review_status,
      return_review_note = NULLIF(trim(COALESCE(p_note, '')), ''),
      return_reviewed_by = auth.uid(),
      return_reviewed_at = timezone('utc', now()),
      refund_status = COALESCE(p_refund_status, refund_status)
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, note)
  VALUES (
    p_order_id, v_ord.order_status, v_ord.order_status, auth.uid(),
    format('%s review marked %s%s', initcap(p_action_kind), p_review_status, CASE WHEN trim(COALESCE(p_note, '')) <> '' THEN ': ' || trim(p_note) ELSE '' END)
  );

  PERFORM public.record_activity_log(
    'order_request_reviewed',
    'order',
    p_order_id::TEXT,
    jsonb_build_object('order_number', v_ord.order_number, 'kind', p_action_kind, 'review_status', p_review_status, 'refund_status', p_refund_status)
  );
  RETURN true;
END;
$$;

-- Atomic Stock Receipt RPC
CREATE OR REPLACE FUNCTION public.process_stock_receipt(
  p_receipt_number TEXT,
  p_supplier_id UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_receipt_id UUID;
  v_sup RECORD;
  v_item JSONB;
  v_qty INTEGER;
  v_cost NUMERIC(12,2);
  v_can_cost BOOLEAN := public.has_permission('inventory_costs', 'view') OR public.has_role('master_admin');
BEGIN
  IF NOT public.has_permission('inventory', 'create') AND NOT public.has_permission('suppliers', 'create') THEN
    RAISE EXCEPTION 'Forbidden: stock receipt permission required';
  END IF;
  IF jsonb_array_length(COALESCE(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'At least one stock receipt item is required';
  END IF;

  IF p_supplier_id IS NOT NULL THEN
    SELECT * INTO v_sup FROM public.suppliers WHERE id = p_supplier_id LIMIT 1;
  END IF;

  INSERT INTO public.stock_receipts (
    receipt_number, supplier_id, supplier_name_snapshot, supplier_gstin_snapshot, received_by, notes
  ) VALUES (
    trim(p_receipt_number),
    p_supplier_id,
    COALESCE(v_sup.supplier_name, 'Direct / Unspecified'),
    v_sup.gstin,
    auth.uid(),
    p_notes
  )
  RETURNING id INTO v_receipt_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity_received')::INTEGER;
    v_cost := CASE WHEN v_can_cost AND NULLIF(v_item->>'unit_cost', '') IS NOT NULL THEN (v_item->>'unit_cost')::NUMERIC(12,2) ELSE NULL END;

    INSERT INTO public.stock_receipt_items (receipt_id, variant_id, quantity_received, unit_cost, batch_number, notes)
    VALUES (
      v_receipt_id,
      (v_item->>'variant_id')::UUID,
      v_qty,
      v_cost,
      NULLIF(v_item->>'batch_number', ''),
      NULLIF(v_item->>'notes', '')
    );

    PERFORM public.adjust_inventory_stock(
      (v_item->>'variant_id')::UUID,
      'purchase_receipt',
      v_qty,
      'Stock receipt ' || trim(p_receipt_number),
      'stock_receipt',
      v_receipt_id::TEXT
    );
  END LOOP;

  RETURN v_receipt_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_inventory_threshold(p_variant_id UUID, p_threshold INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Forbidden: inventory edit permission required';
  END IF;
  IF p_threshold < 0 THEN
    RAISE EXCEPTION 'Threshold cannot be negative';
  END IF;

  UPDATE public.inventory SET low_stock_threshold = p_threshold WHERE variant_id = p_variant_id;
  PERFORM public.record_activity_log('inventory_threshold_updated', 'inventory', p_variant_id::TEXT, jsonb_build_object('threshold', p_threshold));
  RETURN FOUND;
END;
$$;

-- Permission-minimized Staff Orders & Inventory Queries + Logged Customer PII Reveal
CREATE OR REPLACE FUNCTION public.get_staff_orders_queue(
  p_status TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 30,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_can_fin BOOLEAN := public.has_role('master_admin') OR public.has_permission('analytics_financial', 'view');
  v_can_email BOOLEAN := public.has_permission('customers_contact', 'view') OR public.has_role('master_admin');
  v_rows JSONB;
BEGIN
  IF NOT public.has_permission('orders', 'view') THEN
    RAISE EXCEPTION 'Forbidden: orders view permission required';
  END IF;

  SELECT COALESCE(jsonb_agg(obj), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'customer_name_snapshot', o.customer_name_snapshot,
      'customer_email_snapshot', CASE WHEN v_can_email THEN o.customer_email_snapshot ELSE NULL END,
      'order_status', o.order_status,
      'payment_status', CASE WHEN v_can_fin OR o.payment_method = 'cod' THEN o.payment_status ELSE NULL END,
      'fulfilment_status', o.fulfilment_status,
      'payment_method', o.payment_method,
      'total_amount', CASE WHEN v_can_fin OR o.payment_method = 'cod' THEN o.total_amount ELSE NULL END,
      'subtotal_amount', CASE WHEN v_can_fin THEN o.subtotal_amount ELSE NULL END,
      'discount_amount', CASE WHEN v_can_fin THEN o.discount_amount ELSE NULL END,
      'tax_amount', CASE WHEN v_can_fin THEN o.tax_amount ELSE NULL END,
      'assigned_to', o.assigned_to,
      'carrier_name', o.carrier_name,
      'tracking_number', o.tracking_number,
      'placed_at', o.placed_at,
      'shipped_at', o.shipped_at,
      'cancellation_requested_at', o.cancellation_requested_at,
      'return_requested_at', o.return_requested_at,
      'return_review_status', o.return_review_status,
      'cod_collected_at', o.cod_collected_at
    ) AS obj
    FROM public.orders o
    WHERE (p_status IS NULL OR p_status = 'all' OR o.order_status::TEXT = p_status)
      AND (
        p_search IS NULL OR trim(p_search) = ''
        OR o.order_number ILIKE '%' || trim(p_search) || '%'
        OR o.customer_name_snapshot ILIKE '%' || trim(p_search) || '%'
      )
    ORDER BY o.placed_at DESC
    LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 30)))
    OFFSET GREATEST(0, COALESCE(p_offset, 0))
  ) sub;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_inventory_list()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_can_price BOOLEAN := public.has_permission('products_price', 'edit') OR public.has_permission('pricing', 'view') OR public.has_role('master_admin');
  v_rows JSONB;
BEGIN
  IF NOT public.has_permission('inventory', 'view') THEN
    RAISE EXCEPTION 'Forbidden: inventory view permission required';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'variant_id', inv.variant_id,
    'current_stock', inv.current_stock,
    'reserved_stock', inv.reserved_stock,
    'available_stock', inv.available_stock,
    'low_stock_threshold', inv.low_stock_threshold,
    'updated_at', inv.updated_at,
    'sku', pv.sku,
    'variant_name', pv.variant_name,
    'product_id', p.id,
    'product_name', p.name,
    'product_status', p.status,
    'selling_price', CASE WHEN v_can_price THEN pv.selling_price ELSE NULL END,
    'mrp', CASE WHEN v_can_price THEN pv.mrp ELSE NULL END
  ) ORDER BY inv.available_stock ASC, p.name ASC), '[]'::jsonb)
  INTO v_rows
  FROM public.inventory inv
  JOIN public.product_variants pv ON pv.id = inv.variant_id
  JOIN public.products p ON p.id = pv.product_id;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_customer_directory(
  p_search TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 30,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_can_spend BOOLEAN := public.has_role('master_admin') OR public.has_permission('customers_spend', 'view');
  v_rows JSONB;
BEGIN
  IF NOT public.has_permission('customers', 'view') THEN
    RAISE EXCEPTION 'Forbidden: customers view permission required';
  END IF;

  SELECT COALESCE(jsonb_agg(obj), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'full_name', c.full_name,
      'email_masked', CASE
        WHEN c.email IS NULL THEN NULL
        ELSE regexp_replace(c.email, '(^.).+(@.*$)', '\1***\2')
      END,
      'phone_masked', CASE
        WHEN c.phone IS NULL THEN NULL
        ELSE '***' || right(c.phone, 4)
      END,
      'registered_at', c.registered_at,
      'lifetime_spend', CASE
        WHEN v_can_spend THEN (
          SELECT COALESCE(SUM(o.total_amount - o.refunded_amount), 0)
          FROM public.orders o WHERE o.customer_id = c.id AND o.order_status <> 'cancelled' AND o.is_test_data = false
        )
        ELSE NULL
      END
    ) AS obj
    FROM public.customers c
    WHERE p_search IS NULL OR trim(p_search) = ''
      OR c.full_name ILIKE '%' || trim(p_search) || '%'
      OR c.email ILIKE '%' || trim(p_search) || '%'
      OR c.phone ILIKE '%' || trim(p_search) || '%'
    ORDER BY c.registered_at DESC
    LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 30)))
    OFFSET GREATEST(0, COALESCE(p_offset, 0))
  ) sub;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.reveal_customer_contact(p_customer_id UUID, p_reason TEXT DEFAULT 'Support inquiry')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust RECORD;
BEGIN
  IF NOT public.has_permission('customers_contact', 'view') THEN
    RAISE EXCEPTION 'Forbidden: customers_contact permission required';
  END IF;

  SELECT id, full_name, email, phone, gstin INTO v_cust FROM public.customers WHERE id = p_customer_id;
  IF v_cust.id IS NULL THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  PERFORM public.record_activity_log(
    'customer_pii_revealed',
    'customer',
    p_customer_id::TEXT,
    jsonb_build_object('fields', ARRAY['email', 'phone'], 'reason', COALESCE(NULLIF(trim(p_reason), ''), 'Support inquiry'))
  );

  RETURN jsonb_build_object(
    'id', v_cust.id,
    'full_name', v_cust.full_name,
    'email', v_cust.email,
    'phone', v_cust.phone,
    'gstin', v_cust.gstin
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_dashboard_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_my_tasks INTEGER := 0;
  v_unread_notifications INTEGER := 0;
  v_pending_orders INTEGER := 0;
  v_my_orders INTEGER := 0;
  v_low_stock INTEGER := 0;
  v_out_of_stock INTEGER := 0;
  v_open_tickets INTEGER := 0;
  v_pending_requests INTEGER := 0;
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden: active staff required';
  END IF;

  SELECT COUNT(*) INTO v_my_tasks
  FROM public.staff_tasks
  WHERE assigned_to = v_uid AND status IN ('todo', 'in_progress', 'blocked');

  IF public.has_permission('notifications', 'view') THEN
    SELECT COUNT(*) INTO v_unread_notifications
    FROM public.admin_notifications n
    WHERE (
      n.recipient_user_id = v_uid
      OR (n.recipient_user_id IS NULL AND (n.recipient_role_slug IS NULL OR public.has_role(n.recipient_role_slug) OR public.has_role('master_admin')))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.staff_notification_reads r WHERE r.notification_id = n.id AND r.user_id = v_uid
    );
  END IF;

  IF public.has_permission('orders', 'view') THEN
    SELECT COUNT(*) INTO v_pending_orders FROM public.orders WHERE order_status IN ('pending', 'confirmed', 'processing');
    SELECT COUNT(*) INTO v_my_orders FROM public.orders WHERE assigned_to = v_uid AND order_status IN ('pending', 'confirmed', 'processing');
    SELECT COUNT(*) INTO v_pending_requests FROM public.orders WHERE (cancellation_requested_at IS NOT NULL OR return_requested_at IS NOT NULL) AND return_review_status IS NULL;
  END IF;

  IF public.has_permission('inventory', 'view') THEN
    SELECT COUNT(*) INTO v_low_stock FROM public.inventory WHERE available_stock > 0 AND available_stock <= low_stock_threshold;
    SELECT COUNT(*) INTO v_out_of_stock FROM public.inventory WHERE available_stock <= 0;
  END IF;

  IF public.has_permission('support', 'view') THEN
    SELECT COUNT(*) INTO v_open_tickets FROM public.support_tickets WHERE status IN ('open', 'in_progress', 'waiting_on_customer');
  END IF;

  RETURN jsonb_build_object(
    'my_open_tasks', v_my_tasks,
    'unread_notifications', v_unread_notifications,
    'pending_orders', CASE WHEN public.has_permission('orders', 'view') THEN v_pending_orders ELSE NULL END,
    'my_assigned_orders', CASE WHEN public.has_permission('orders', 'view') THEN v_my_orders ELSE NULL END,
    'pending_requests', CASE WHEN public.has_permission('orders', 'view') THEN v_pending_requests ELSE NULL END,
    'low_stock_variants', CASE WHEN public.has_permission('inventory', 'view') THEN v_low_stock ELSE NULL END,
    'out_of_stock_variants', CASE WHEN public.has_permission('inventory', 'view') THEN v_out_of_stock ELSE NULL END,
    'open_tickets', CASE WHEN public.has_permission('support', 'view') THEN v_open_tickets ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_operational_report(
  p_from TIMESTAMPTZ DEFAULT (timezone('utc', now()) - INTERVAL '30 days'),
  p_to TIMESTAMPTZ DEFAULT timezone('utc', now()),
  p_target_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user UUID := COALESCE(p_target_user_id, v_uid);
  v_orders_handled INTEGER := 0;
  v_shipped_count INTEGER := 0;
  v_stock_adjustments INTEGER := 0;
  v_tickets_resolved INTEGER := 0;
  v_tasks_completed INTEGER := 0;
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_target_user_id IS NOT NULL AND p_target_user_id <> v_uid AND NOT (public.has_role('master_admin') OR public.has_permission('reports', 'export') OR public.has_permission('activity_logs_team', 'view')) THEN
    RAISE EXCEPTION 'Forbidden: viewing another staff member report requires team/manager permission';
  END IF;

  SELECT COUNT(*) INTO v_orders_handled
  FROM public.order_status_history
  WHERE changed_by = v_user AND changed_at BETWEEN p_from AND p_to;

  SELECT COUNT(*) INTO v_shipped_count
  FROM public.shipments
  WHERE updated_by = v_user AND dispatched_at BETWEEN p_from AND p_to;

  SELECT COUNT(*) INTO v_stock_adjustments
  FROM public.inventory_movements
  WHERE created_by = v_user AND created_at BETWEEN p_from AND p_to;

  SELECT COUNT(*) INTO v_tickets_resolved
  FROM public.support_tickets
  WHERE assigned_to = v_user AND status IN ('resolved', 'closed') AND resolved_at BETWEEN p_from AND p_to;

  SELECT COUNT(*) INTO v_tasks_completed
  FROM public.staff_tasks
  WHERE assigned_to = v_user AND status = 'done' AND completed_at BETWEEN p_from AND p_to;

  RETURN jsonb_build_object(
    'user_id', v_user,
    'from', p_from,
    'to', p_to,
    'order_transitions_handled', v_orders_handled,
    'shipments_dispatched', v_shipped_count,
    'inventory_movements_recorded', v_stock_adjustments,
    'tickets_resolved', v_tickets_resolved,
    'tasks_completed', v_tasks_completed
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_staff_notification_read(p_notification_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  INSERT INTO public.staff_notification_reads (notification_id, user_id)
  VALUES (p_notification_id, v_uid)
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_all_staff_notifications_read()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cnt INTEGER;
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  INSERT INTO public.staff_notification_reads (notification_id, user_id)
  SELECT n.id, v_uid
  FROM public.admin_notifications n
  WHERE (
    n.recipient_user_id = v_uid
    OR (n.recipient_user_id IS NULL AND (n.recipient_role_slug IS NULL OR public.has_role(n.recipient_role_slug) OR public.has_role('master_admin')))
  )
  AND NOT EXISTS (SELECT 1 FROM public.staff_notification_reads r WHERE r.notification_id = n.id AND r.user_id = v_uid)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  RETURN v_cnt;
END;
$$;

-- ============================================================================
-- SECTION 50: SECTION 22 & PHASE 3 FUNCTION PRIVILEGE HARDENING
-- ============================================================================
REVOKE ALL ON FUNCTION public.is_active_staff(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_role(TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_permission(TEXT, permission_action_enum, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_permissions() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_activity_log(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_inventory_stock(UUID, movement_type_enum, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_customer_lifetime_value(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_master_admin(TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_active_staff(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, permission_action_enum, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_permissions() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_activity_log(TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(UUID, movement_type_enum, INTEGER, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_lifetime_value(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_staff_context() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_own_staff_profile(TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clear_requires_password_reset() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.touch_staff_last_seen(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_user_permission_override(UUID, TEXT, permission_action_enum, BOOLEAN, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_custom_admin_role(UUID, TEXT, TEXT, TEXT, UUID[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_update_order_status(UUID, order_status_enum, fulfilment_status_enum, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_assign_order(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_mark_cod_collected(UUID, NUMERIC, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_upsert_shipment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_review_order_request(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_stock_receipt(TEXT, UUID, JSONB, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_inventory_threshold(UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_orders_queue(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_inventory_list() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_customer_directory(TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reveal_customer_contact(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_dashboard_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_operational_report(TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_staff_notification_read(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_all_staff_notifications_read() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_my_staff_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_own_staff_profile(TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_requires_password_reset() TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_staff_last_seen(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_permission_override(UUID, TEXT, permission_action_enum, BOOLEAN, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_custom_admin_role(UUID, TEXT, TEXT, TEXT, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_update_order_status(UUID, order_status_enum, fulfilment_status_enum, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_assign_order(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_mark_cod_collected(UUID, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_upsert_shipment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_review_order_request(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_stock_receipt(TEXT, UUID, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_inventory_threshold(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_orders_queue(TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_inventory_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_customer_directory(TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reveal_customer_contact(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_dashboard_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_operational_report(TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_staff_notification_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_all_staff_notifications_read() TO authenticated;

-- ============================================================================
-- SECTION 51: STAFF ACCOUNT CREATION, CREDENTIAL MARKER & LIFECYCLE RPCs
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS credential_marker TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));
CREATE INDEX IF NOT EXISTS idx_profiles_active_staff ON public.profiles (is_active, requires_password_reset);

-- Internal-only credential hash helper (hashes auth encrypted digest so SQL never stores raw secrets)
CREATE OR REPLACE FUNCTION public.compute_auth_credential_marker(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT encode(
    sha256(convert_to(COALESCE(u.encrypted_password, u.id::TEXT || ':no-cred'), 'UTF8')),
    'hex'
  )
  FROM auth.users u
  WHERE u.id = p_user_id
  LIMIT 1;
$$;

-- Fix get_my_permissions() so staff awaiting first-login reset retain identity & self-reset scope only
CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS TABLE (
  role_slug TEXT,
  role_name TEXT,
  resource TEXT,
  action permission_action_enum
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ar.slug, ar.name, pm.resource, pm.action
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  JOIN public.permissions pm ON (
    p.requires_password_reset = false
    AND (
      ar.slug = 'master_admin'
      OR EXISTS (
        SELECT 1 FROM public.role_permissions rp
        WHERE rp.role_id = ar.id AND rp.permission_id = pm.id
      )
      OR EXISTS (
        SELECT 1 FROM public.user_permission_overrides upo
        WHERE upo.user_id = p.id
          AND upo.permission_id = pm.id
          AND upo.granted = true
          AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
      )
    )
  )
  WHERE p.id = auth.uid()
    AND p.is_active = true
    AND ur.is_active = true
    AND NOT EXISTS (
      SELECT 1 FROM public.user_permission_overrides upo
      WHERE upo.user_id = p.id
        AND upo.permission_id = pm.id
        AND upo.granted = false
        AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
    )
  UNION ALL
  SELECT ar.slug, ar.name, 'staff_self_reset'::TEXT, 'edit'::permission_action_enum
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE p.id = auth.uid()
    AND p.is_active = true
    AND ur.is_active = true
    AND p.requires_password_reset = true;
$$;

-- Verified password-reset completion: rejects unless auth.users credential actually changed
CREATE OR REPLACE FUNCTION public.clear_requires_password_reset()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_requires_reset BOOLEAN;
  v_stored_marker TEXT;
  v_current_marker TEXT;
BEGIN
  IF NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'Forbidden: active staff session required';
  END IF;

  SELECT p.requires_password_reset, p.credential_marker
  INTO v_requires_reset, v_stored_marker
  FROM public.profiles p
  WHERE p.id = v_uid;

  v_current_marker := public.compute_auth_credential_marker(v_uid);
  IF v_current_marker IS NULL THEN
    RAISE EXCEPTION 'Auth account not found for staff user';
  END IF;

  IF v_requires_reset AND v_stored_marker IS NOT NULL AND v_current_marker = v_stored_marker THEN
    RAISE EXCEPTION 'RESET_REQUIRED: Set a new password in Auth before clearing first-login lock.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.profiles
  SET requires_password_reset = false,
      credential_marker = v_current_marker,
      last_seen_at = timezone('utc', now())
  WHERE id = v_uid;

  PERFORM public.record_activity_log(
    'staff_password_updated',
    'profile',
    v_uid::TEXT,
    jsonb_build_object('verified_credential_change', true)
  );
  RETURN true;
END;
$$;

-- Upgrade anti-escalation trigger to allow validated internal RPCs while blocking direct client abuse
CREATE OR REPLACE FUNCTION public.prevent_self_master_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_old_slug TEXT;
  v_other_masters INTEGER;
  v_internal BOOLEAN := current_setting('vespera.internal_rpc', true) = 'on';
BEGIN
  SELECT slug INTO v_target_slug FROM public.admin_roles WHERE id = NEW.role_id;
  IF TG_OP = 'UPDATE' THEN
    SELECT slug INTO v_old_slug FROM public.admin_roles WHERE id = OLD.role_id;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT v_internal AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'Only an active Master Admin or validated staff RPC can assign or modify staff roles';
  END IF;

  IF auth.uid() = NEW.user_id AND TG_OP = 'UPDATE' THEN
    IF v_target_slug <> COALESCE(v_old_slug, v_target_slug) OR NEW.is_active = false THEN
      RAISE EXCEPTION 'Staff members cannot modify their own role or deactivate themselves';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND v_old_slug = 'master_admin' AND (v_target_slug <> 'master_admin' OR NEW.is_active = false) THEN
    SELECT COUNT(*) INTO v_other_masters
    FROM public.user_roles ur
    JOIN public.admin_roles ar ON ar.id = ur.role_id
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ar.slug = 'master_admin'
      AND ur.is_active = true
      AND p.is_active = true
      AND ur.user_id <> NEW.user_id;

    IF v_other_masters < 1 THEN
      RAISE EXCEPTION 'Cannot remove or deactivate the last active Master Admin';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Guard direct client mutations on profiles (only validated RPCs may mutate credential_marker or flags)
CREATE OR REPLACE FUNCTION public.guard_profile_direct_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR current_setting('vespera.internal_rpc', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF NEW.credential_marker IS DISTINCT FROM OLD.credential_marker THEN
    RAISE EXCEPTION 'Forbidden: credential marker is system-managed';
  END IF;

  IF NOT public.has_role('master_admin') THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.requires_password_reset IS DISTINCT FROM OLD.requires_password_reset
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN
      RAISE EXCEPTION 'Forbidden: profile status and security flags must use validated staff RPCs';
    END IF;
  END IF;

  IF auth.uid() = NEW.id AND NEW.is_active = false THEN
    RAISE EXCEPTION 'Cannot deactivate your own active staff profile';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_direct_mutation ON public.profiles;
CREATE TRIGGER trg_guard_profile_direct_mutation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_direct_mutation();

-- Shared validated staff profile + role creation function (used by both Path C and manage-staff Edge Function)
CREATE OR REPLACE FUNCTION public.create_staff_profile_record(
  p_target_user_id UUID,
  p_email TEXT,
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL,
  p_role_id UUID DEFAULT NULL,
  p_force_reset BOOLEAN DEFAULT true,
  p_confirm_customer_conversion BOOLEAN DEFAULT false,
  p_notes TEXT DEFAULT NULL,
  p_overrides JSONB DEFAULT '[]'::jsonb,
  p_mode TEXT DEFAULT 'link_existing'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_auth_email TEXT;
  v_role RECORD;
  v_clean_name TEXT := trim(COALESCE(p_full_name, ''));
  v_clean_phone TEXT := NULLIF(trim(COALESCE(p_phone, '')), '');
  v_is_customer BOOLEAN := false;
  v_marker TEXT;
  v_override JSONB;
  v_perm_id UUID;
BEGIN
  IF v_caller_uid IS NULL OR NOT public.is_active_staff(v_caller_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: Active staff authentication required.';
  END IF;

  IF NOT (public.has_permission('staff', 'create') AND public.has_permission('staff', 'edit')) THEN
    RAISE EXCEPTION 'FORBIDDEN: Staff creation and role assignment permissions are required.';
  END IF;

  IF p_target_user_id IS NULL OR p_role_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Target user ID and role are required.';
  END IF;

  IF char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Full name must be between 2 and 120 characters.';
  END IF;

  IF v_clean_phone IS NOT NULL AND v_clean_phone !~ '^\+?[0-9\s-]{8,16}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Enter a valid phone number.';
  END IF;

  SELECT lower(u.email) INTO v_auth_email
  FROM auth.users u
  WHERE u.id = p_target_user_id;

  IF v_auth_email IS NULL THEN
    RAISE EXCEPTION 'AUTH_USER_NOT_FOUND: Auth account % does not exist.', p_target_user_id;
  END IF;

  IF trim(COALESCE(p_email, '')) <> '' AND lower(trim(p_email)) <> v_auth_email THEN
    RAISE EXCEPTION 'INVALID_INPUT: Provided email does not match the Supabase Auth user.';
  END IF;

  SELECT * INTO v_role FROM public.admin_roles WHERE id = p_role_id;
  IF v_role.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ROLE: Selected staff role does not exist.';
  END IF;

  IF v_role.slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only a Master Admin can assign the Master Admin role.';
  END IF;

  IF NOT public.has_role('master_admin') AND EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.permissions pm ON pm.id = rp.permission_id
    WHERE rp.role_id = p_role_id
      AND NOT public.has_permission(pm.resource, pm.action)
  ) THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: You cannot assign a role with permissions you do not hold.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_target_user_id) THEN
    RAISE EXCEPTION 'STAFF_ALREADY_EXISTS: This account is already registered as Vespera staff.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.customers c
    WHERE c.auth_user_id = p_target_user_id
       OR lower(COALESCE(c.email, '')) = v_auth_email
  ) INTO v_is_customer;

  IF v_is_customer AND NOT COALESCE(p_confirm_customer_conversion, false) THEN
    RAISE EXCEPTION 'CUSTOMER_ACCOUNT_CONFLICT: This email already belongs to a customer account. Confirm conversion to proceed.';
  END IF;

  v_marker := public.compute_auth_credential_marker(p_target_user_id);

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  INSERT INTO public.profiles (
    id, email, full_name, phone, is_active, requires_password_reset, created_by, credential_marker
  ) VALUES (
    p_target_user_id, v_auth_email, v_clean_name, v_clean_phone, true,
    COALESCE(p_force_reset, true), v_caller_uid, v_marker
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        is_active = true,
        requires_password_reset = EXCLUDED.requires_password_reset,
        created_by = COALESCE(public.profiles.created_by, EXCLUDED.created_by),
        credential_marker = EXCLUDED.credential_marker;

  INSERT INTO public.user_roles (user_id, role_id, is_active, assigned_by)
  VALUES (p_target_user_id, p_role_id, true, v_caller_uid);

  IF p_overrides IS NOT NULL AND jsonb_typeof(p_overrides) = 'array' AND jsonb_array_length(p_overrides) > 0 THEN
    IF NOT (public.has_role('master_admin') OR public.has_permission('staff_overrides', 'edit')) THEN
      RAISE EXCEPTION 'ESCALATION_DENIED: Individual permission overrides require staff_overrides permission.';
    END IF;

    FOR v_override IN SELECT * FROM jsonb_array_elements(p_overrides)
    LOOP
      SELECT id INTO v_perm_id
      FROM public.permissions
      WHERE resource = v_override->>'resource'
        AND action = (v_override->>'action')::permission_action_enum
      LIMIT 1;

      IF v_perm_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: Unknown permission %.%', v_override->>'resource', v_override->>'action';
      END IF;

      IF NOT public.has_role('master_admin')
         AND NOT public.has_permission(v_override->>'resource', (v_override->>'action')::permission_action_enum) THEN
        RAISE EXCEPTION 'ESCALATION_DENIED: Cannot grant permission override %.% you do not hold.',
          v_override->>'resource', v_override->>'action';
      END IF;

      INSERT INTO public.user_permission_overrides (
        user_id, permission_id, granted, expires_at, reason, updated_by, updated_at
      ) VALUES (
        p_target_user_id,
        v_perm_id,
        COALESCE((v_override->>'granted')::BOOLEAN, true),
        NULLIF(v_override->>'expires_at', '')::TIMESTAMPTZ,
        COALESCE(NULLIF(trim(COALESCE(v_override->>'reason', '')), ''), 'Initial onboarding grant'),
        v_caller_uid,
        timezone('utc', now())
      )
      ON CONFLICT (user_id, permission_id) DO UPDATE
        SET granted = EXCLUDED.granted,
            expires_at = EXCLUDED.expires_at,
            reason = EXCLUDED.reason,
            updated_by = v_caller_uid,
            updated_at = timezone('utc', now());
    END LOOP;
  END IF;

  PERFORM public.record_activity_log(
    'staff_account_created',
    'staff',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'mode', COALESCE(NULLIF(trim(COALESCE(p_mode, '')), ''), 'link_existing'),
      'role_slug', v_role.slug,
      'customer_converted', v_is_customer,
      'force_reset', COALESCE(p_force_reset, true),
      'notes', NULLIF(trim(COALESCE(p_notes, '')), '')
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'email', v_auth_email,
    'full_name', v_clean_name,
    'phone', v_clean_phone,
    'role_id', v_role.id,
    'role_slug', v_role.slug,
    'role_name', v_role.name,
    'requires_password_reset', COALESCE(p_force_reset, true),
    'customer_converted', v_is_customer
  );
END;
$$;

-- Path C: Link an existing Supabase Auth user by email (no Edge Function required)
CREATE OR REPLACE FUNCTION public.link_existing_auth_user_to_staff(
  p_email TEXT,
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL,
  p_role_id UUID DEFAULT NULL,
  p_force_reset BOOLEAN DEFAULT true,
  p_confirm_customer_conversion BOOLEAN DEFAULT false,
  p_notes TEXT DEFAULT NULL,
  p_overrides JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_uid UUID;
BEGIN
  IF NOT (public.has_permission('staff', 'create') AND public.has_permission('staff', 'edit')) THEN
    RAISE EXCEPTION 'FORBIDDEN: Staff creation and role assignment permissions are required.';
  END IF;

  IF v_clean_email = '' OR v_clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Enter a valid email address.';
  END IF;

  SELECT u.id INTO v_uid
  FROM auth.users u
  WHERE lower(u.email) = v_clean_email
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_USER_NOT_FOUND: No Supabase Auth account found for %. Add the user in Supabase Auth (with auto-confirm) first.', v_clean_email;
  END IF;

  RETURN public.create_staff_profile_record(
    v_uid,
    v_clean_email,
    p_full_name,
    p_phone,
    p_role_id,
    p_force_reset,
    p_confirm_customer_conversion,
    p_notes,
    p_overrides,
    'link_existing'
  );
END;
$$;

-- Validated admin update of a staff member profile
CREATE OR REPLACE FUNCTION public.update_staff_profile_admin(
  p_user_id UUID,
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_clean_name TEXT := trim(COALESCE(p_full_name, ''));
  v_clean_phone TEXT := NULLIF(trim(COALESCE(p_phone, '')), '');
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;

  IF char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Full name must be between 2 and 120 characters.';
  END IF;

  IF v_clean_phone IS NOT NULL AND v_clean_phone !~ '^\+?[0-9\s-]{8,16}$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Enter a valid phone number.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff assignment not found.';
  END IF;

  IF v_target_slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only a Master Admin can modify a Master Admin profile.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.profiles
  SET full_name = v_clean_name,
      phone = v_clean_phone
  WHERE id = p_user_id;

  PERFORM public.record_activity_log(
    'staff_profile_updated',
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('updated_by_admin', true)
  );

  RETURN jsonb_build_object('user_id', p_user_id, 'full_name', v_clean_name, 'phone', v_clean_phone);
END;
$$;

-- Validated role change with anti-escalation and self-modification protection
CREATE OR REPLACE FUNCTION public.change_staff_role(
  p_user_id UUID,
  p_role_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_slug TEXT;
  v_new_role RECORD;
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: You cannot change your own role.';
  END IF;

  SELECT ar.slug INTO v_old_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_old_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff assignment not found.';
  END IF;

  SELECT * INTO v_new_role FROM public.admin_roles WHERE id = p_role_id;
  IF v_new_role.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ROLE: Selected role does not exist.';
  END IF;

  IF (v_old_slug = 'master_admin' OR v_new_role.slug = 'master_admin') AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can modify or assign Master Admin roles.';
  END IF;

  IF NOT public.has_role('master_admin') AND EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.permissions pm ON pm.id = rp.permission_id
    WHERE rp.role_id = p_role_id
      AND NOT public.has_permission(pm.resource, pm.action)
  ) THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Cannot assign a role with permissions you do not hold.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.user_roles
  SET role_id = p_role_id,
      assigned_by = auth.uid(),
      assigned_at = timezone('utc', now())
  WHERE user_id = p_user_id;

  PERFORM public.record_activity_log(
    'staff_role_updated',
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('previous_role_slug', v_old_slug, 'new_role_slug', v_new_role.slug)
  );

  RETURN jsonb_build_object('user_id', p_user_id, 'role_id', v_new_role.id, 'role_slug', v_new_role.slug, 'role_name', v_new_role.name);
END;
$$;

-- Validated activation / deactivation (updates both user_roles and profiles atomically)
CREATE OR REPLACE FUNCTION public.set_staff_active_status(
  p_user_id UUID,
  p_is_active BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: You cannot deactivate or reactivate your own account.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff assignment not found.';
  END IF;

  IF v_target_slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can change another Master Admin status.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.user_roles SET is_active = p_is_active WHERE user_id = p_user_id;
  UPDATE public.profiles SET is_active = p_is_active WHERE id = p_user_id;

  PERFORM public.record_activity_log(
    CASE WHEN p_is_active THEN 'staff_reactivated' ELSE 'staff_deactivated' END,
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('is_active', p_is_active, 'reason', NULLIF(trim(COALESCE(p_reason, '')), ''))
  );

  RETURN true;
END;
$$;

-- Mark a staff account as requiring first-login reset with fresh credential marker (used after S2 temp password resets)
CREATE OR REPLACE FUNCTION public.mark_staff_password_reset_required(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_marker TEXT;
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff account not found.';
  END IF;

  IF v_target_slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can reset a Master Admin account.';
  END IF;

  v_marker := public.compute_auth_credential_marker(p_user_id);

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.profiles
  SET requires_password_reset = true,
      credential_marker = v_marker
  WHERE id = p_user_id;

  RETURN true;
END;
$$;

-- Staff detail payload for Admin drawer (profile, role, overrides, effective grants, recent activity)
CREATE OR REPLACE FUNCTION public.list_staff_detail(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_overrides JSONB;
  v_effective JSONB;
  v_activity JSONB;
BEGIN
  IF NOT public.has_permission('staff', 'view') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:view permission required.';
  END IF;

  SELECT p.id, p.email, p.full_name, p.phone, p.is_active AS profile_active,
         p.requires_password_reset, p.last_seen_at, p.created_at, p.created_by,
         ur.role_id, ur.is_active AS role_active, ur.assigned_at,
         ar.slug AS role_slug, ar.name AS role_name
  INTO v_row
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE p.id = p_user_id
  LIMIT 1;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff record not found.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'resource', pm.resource,
    'action', pm.action,
    'description', pm.description,
    'granted', upo.granted,
    'expires_at', upo.expires_at,
    'reason', upo.reason,
    'updated_at', upo.updated_at
  ) ORDER BY pm.resource, pm.action), '[]'::jsonb)
  INTO v_overrides
  FROM public.user_permission_overrides upo
  JOIN public.permissions pm ON pm.id = upo.permission_id
  WHERE upo.user_id = p_user_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'resource', pm.resource,
    'action', pm.action
  ) ORDER BY pm.resource, pm.action), '[]'::jsonb)
  INTO v_effective
  FROM public.permissions pm
  WHERE v_row.role_slug = 'master_admin'
     OR (
       NOT EXISTS (
         SELECT 1 FROM public.user_permission_overrides upo
         WHERE upo.user_id = p_user_id AND upo.permission_id = pm.id
           AND upo.granted = false
           AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
       )
       AND (
         EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = v_row.role_id AND rp.permission_id = pm.id)
         OR EXISTS (
           SELECT 1 FROM public.user_permission_overrides upo
           WHERE upo.user_id = p_user_id AND upo.permission_id = pm.id
             AND upo.granted = true
             AND (upo.expires_at IS NULL OR upo.expires_at > timezone('utc', now()))
         )
       )
     );

  SELECT COALESCE(jsonb_agg(sub.row_data), '[]'::jsonb)
  INTO v_activity
  FROM (
    SELECT jsonb_build_object(
      'id', al.id,
      'action', al.action,
      'resource_type', al.resource_type,
      'resource_id', al.resource_id,
      'actor_email', al.actor_email,
      'created_at', al.created_at
    ) AS row_data
    FROM public.activity_logs al
    WHERE (al.actor_id = p_user_id OR al.resource_id = p_user_id::TEXT)
      AND (public.has_permission('activity_logs', 'view') OR v_row.role_slug <> 'master_admin')
    ORDER BY al.created_at DESC
    LIMIT 25
  ) sub;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_row.id,
      'email', v_row.email,
      'full_name', v_row.full_name,
      'phone', v_row.phone,
      'is_active', (v_row.profile_active AND v_row.role_active),
      'requires_password_reset', v_row.requires_password_reset,
      'last_seen_at', v_row.last_seen_at,
      'created_at', v_row.created_at,
      'created_by', v_row.created_by
    ),
    'role', jsonb_build_object(
      'id', v_row.role_id,
      'slug', v_row.role_slug,
      'name', v_row.role_name,
      'assigned_at', v_row.assigned_at
    ),
    'overrides', v_overrides,
    'effective_permissions', v_effective,
    'recent_activity', v_activity
  );
END;
$$;

REVOKE ALL ON FUNCTION public.compute_auth_credential_marker(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_staff_profile_record(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, TEXT, JSONB, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_existing_auth_user_to_staff(TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_staff_profile_admin(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.change_staff_role(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_staff_active_status(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_staff_password_reset_required(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_staff_detail(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_staff_profile_record(UUID, TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_existing_auth_user_to_staff(TEXT, TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_staff_profile_admin(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_staff_role(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_active_status(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_staff_password_reset_required(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_staff_detail(UUID) TO authenticated;

-- ============================================================================
-- SECTION 52: EDGE FUNCTION RATE LIMITING, SESSION REVOCATION & UNUSED ACCOUNT CLEANUP (MILESTONE S2)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_edge_rate_limits (
  caller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action_bucket TEXT NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  PRIMARY KEY (caller_id, action_bucket)
);

ALTER TABLE public.staff_edge_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Master admin views staff rate limits" ON public.staff_edge_rate_limits;
CREATE POLICY "Master admin views staff rate limits" ON public.staff_edge_rate_limits
  FOR SELECT TO authenticated
  USING (public.has_role('master_admin'));

-- Pre-flight validation before manage-staff creates an auth.users record (prevents unnecessary auth calls / emails)
CREATE OR REPLACE FUNCTION public.verify_staff_creation_preflight(
  p_email TEXT,
  p_role_id UUID,
  p_confirm_customer_conversion BOOLEAN DEFAULT false,
  p_overrides JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_role RECORD;
  v_existing_uid UUID;
  v_is_customer BOOLEAN := false;
  v_override JSONB;
  v_perm_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_staff(auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Active staff authentication required.';
  END IF;

  IF NOT (public.has_permission('staff', 'create') AND public.has_permission('staff', 'edit')) THEN
    RAISE EXCEPTION 'FORBIDDEN: Staff creation and role assignment permissions are required.';
  END IF;

  IF v_clean_email = '' OR v_clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Enter a valid email address.';
  END IF;

  SELECT * INTO v_role FROM public.admin_roles WHERE id = p_role_id;
  IF v_role.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ROLE: Selected staff role does not exist.';
  END IF;

  IF v_role.slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can assign the Master Admin role.';
  END IF;

  IF NOT public.has_role('master_admin') AND EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.permissions pm ON pm.id = rp.permission_id
    WHERE rp.role_id = p_role_id
      AND NOT public.has_permission(pm.resource, pm.action)
  ) THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Cannot assign a role with permissions you do not hold.';
  END IF;

  SELECT u.id INTO v_existing_uid FROM auth.users u WHERE lower(u.email) = v_clean_email LIMIT 1;
  IF v_existing_uid IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = v_existing_uid) THEN
      RAISE EXCEPTION 'STAFF_ALREADY_EXISTS: This email already belongs to a Vespera staff account.';
    END IF;
    RAISE EXCEPTION 'AUTH_USER_EXISTS: An authentication account already exists for this email. Use Link Existing Account (Path C).';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.customers c WHERE lower(COALESCE(c.email, '')) = v_clean_email
  ) INTO v_is_customer;

  IF v_is_customer AND NOT COALESCE(p_confirm_customer_conversion, false) THEN
    RAISE EXCEPTION 'CUSTOMER_ACCOUNT_CONFLICT: This email already belongs to a customer account. Confirm conversion to proceed.';
  END IF;

  IF p_overrides IS NOT NULL AND jsonb_typeof(p_overrides) = 'array' AND jsonb_array_length(p_overrides) > 0 THEN
    IF NOT (public.has_role('master_admin') OR public.has_permission('staff_overrides', 'edit')) THEN
      RAISE EXCEPTION 'ESCALATION_DENIED: Individual permission overrides require staff_overrides permission.';
    END IF;

    FOR v_override IN SELECT * FROM jsonb_array_elements(p_overrides)
    LOOP
      SELECT id INTO v_perm_id
      FROM public.permissions
      WHERE resource = v_override->>'resource'
        AND action = (v_override->>'action')::permission_action_enum
      LIMIT 1;
      IF v_perm_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: Unknown permission %.%', v_override->>'resource', v_override->>'action';
      END IF;
      IF NOT public.has_role('master_admin')
         AND NOT public.has_permission(v_override->>'resource', (v_override->>'action')::permission_action_enum) THEN
        RAISE EXCEPTION 'ESCALATION_DENIED: Cannot grant override permission %.% you do not hold.',
          v_override->>'resource', v_override->>'action';
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'role_slug', v_role.slug,
    'role_name', v_role.name,
    'customer_converted', v_is_customer
  );
END;
$$;

-- Server-backed per-caller rate limit (default 20 requests per 15-minute sliding window)
CREATE OR REPLACE FUNCTION public.check_and_increment_staff_rate_limit(p_action TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_bucket TEXT := COALESCE(NULLIF(trim(p_action), ''), 'staff_manage');
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_row RECORD;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_staff(v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: Active staff session required.';
  END IF;

  INSERT INTO public.staff_edge_rate_limits (caller_id, action_bucket, window_started_at, attempt_count)
  VALUES (v_uid, v_bucket, v_now, 1)
  ON CONFLICT (caller_id, action_bucket) DO UPDATE
    SET attempt_count = CASE
          WHEN public.staff_edge_rate_limits.window_started_at < v_now - INTERVAL '15 minutes' THEN 1
          ELSE public.staff_edge_rate_limits.attempt_count + 1
        END,
        window_started_at = CASE
          WHEN public.staff_edge_rate_limits.window_started_at < v_now - INTERVAL '15 minutes' THEN v_now
          ELSE public.staff_edge_rate_limits.window_started_at
        END
  RETURNING attempt_count INTO v_row;

  IF v_row.attempt_count > 20 THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many staff management attempts. Wait a few minutes and try again.';
  END IF;

  RETURN true;
END;
$$;

-- Global session revocation across auth.sessions
CREATE OR REPLACE FUNCTION public.revoke_staff_sessions(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_deleted INTEGER := 0;
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff user not found.';
  END IF;

  IF v_target_slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can revoke another Master Admin session.';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  PERFORM public.record_activity_log(
    'staff_sessions_revoked',
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('sessions_revoked', v_deleted)
  );

  RETURN v_deleted;
END;
$$;

-- Admin email update sync after Supabase Auth admin email update
CREATE OR REPLACE FUNCTION public.update_staff_email_admin(
  p_user_id UUID,
  p_new_email TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := lower(trim(COALESCE(p_new_email, '')));
  v_target_slug TEXT;
BEGIN
  IF NOT public.has_permission('staff', 'edit') THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:edit permission required.';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: Self email change is not permitted here.';
  END IF;
  IF v_clean = '' OR v_clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Enter a valid email address.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff user not found.';
  END IF;
  IF v_target_slug = 'master_admin' AND NOT public.has_role('master_admin') THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Only Master Admin can alter a Master Admin account.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);
  UPDATE public.profiles SET email = v_clean WHERE id = p_user_id;

  PERFORM public.record_activity_log(
    'staff_email_updated',
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('new_email', v_clean)
  );
  RETURN true;
END;
$$;

-- Safe delete ONLY for mistaken accounts with ZERO operational activity history
CREATE OR REPLACE FUNCTION public.delete_unused_staff_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_slug TEXT;
  v_has_history BOOLEAN := false;
BEGIN
  IF NOT (public.has_role('master_admin') OR public.has_permission('staff', 'delete')) THEN
    RAISE EXCEPTION 'FORBIDDEN: staff:delete permission required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: You cannot delete your own account.';
  END IF;

  SELECT ar.slug INTO v_target_slug
  FROM public.user_roles ur
  JOIN public.admin_roles ar ON ar.id = ur.role_id
  WHERE ur.user_id = p_user_id;

  IF v_target_slug IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff record not found.';
  END IF;

  IF v_target_slug = 'master_admin' THEN
    RAISE EXCEPTION 'ESCALATION_DENIED: Master Admin accounts cannot be deleted; deactivate instead.';
  END IF;

  SELECT (
    EXISTS (SELECT 1 FROM public.products WHERE created_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.stock_receipts WHERE received_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.inventory_movements WHERE created_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.order_status_history WHERE changed_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.invoices WHERE created_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.orders WHERE assigned_to = p_user_id OR cod_collected_by = p_user_id OR return_reviewed_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.shipments WHERE created_by = p_user_id OR updated_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.shipment_status_history WHERE changed_by = p_user_id)
    OR EXISTS (SELECT 1 FROM public.customer_internal_notes WHERE author_user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.support_tickets WHERE created_by = p_user_id OR assigned_to = p_user_id)
    OR EXISTS (SELECT 1 FROM public.support_ticket_messages WHERE author_user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.staff_tasks WHERE created_by = p_user_id OR assigned_to = p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.activity_logs
      WHERE actor_id = p_user_id
    )
  ) INTO v_has_history;

  IF v_has_history THEN
    RAISE EXCEPTION 'STAFF_HAS_HISTORY: This account already has operational history. Deactivate it instead of deleting.';
  END IF;

  PERFORM set_config('vespera.internal_rpc', 'on', true);

  UPDATE public.activity_logs SET actor_id = NULL WHERE actor_id = p_user_id;
  UPDATE public.user_roles SET assigned_by = NULL WHERE assigned_by = p_user_id;
  UPDATE public.user_permission_overrides SET updated_by = NULL WHERE updated_by = p_user_id;
  UPDATE public.profiles SET created_by = NULL WHERE created_by = p_user_id;

  DELETE FROM public.user_permission_overrides WHERE user_id = p_user_id;
  DELETE FROM public.user_roles WHERE user_id = p_user_id;
  DELETE FROM public.profiles WHERE id = p_user_id;

  PERFORM public.record_activity_log(
    'staff_account_deleted_unused',
    'staff',
    p_user_id::TEXT,
    jsonb_build_object('role_slug', v_target_slug)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_staff_creation_preflight(TEXT, UUID, BOOLEAN, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_and_increment_staff_rate_limit(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_staff_sessions(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_staff_email_admin(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_unused_staff_account(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.verify_staff_creation_preflight(TEXT, UUID, BOOLEAN, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_staff_rate_limit(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_staff_sessions(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_staff_email_admin(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_unused_staff_account(UUID) TO authenticated;


-- ============================================================================
-- SECTION 53: PHASE 5 ENUMS, UT FLAGS, BUSINESS/PAYMENT/EMAIL SETTINGS
-- ============================================================================
-- [P2 STEP 1 OF 2] Execute these ALTER TYPE statements first & let them commit before running Section 59 inserts:
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'pending_payment';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'payment_failed';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'refunded';

ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'refund_pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'disputed';

ALTER TYPE invoice_type_enum ADD VALUE IF NOT EXISTS 'bill_of_supply';
-- [P2 STEP 2 OF 2] Execute from here through Section 59 after Step 1 succeeds:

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
  v_coupon_code TEXT := NULL;
  v_coupon_valid BOOLEAN := false;
  v_coupon_message TEXT := NULL;
  v_has_coupon_scope BOOLEAN := false;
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
      IF NOT v_has_coupon_scope OR (
        EXISTS (SELECT 1 FROM public.coupon_products cp WHERE cp.coupon_id = v_coupon.id AND cp.product_id = (v_item->>'product_id')::UUID)
        OR EXISTS (SELECT 1 FROM public.coupon_categories cc WHERE cc.coupon_id = v_coupon.id AND cc.category_id = NULLIF(v_item->>'category_id', '')::UUID)
      ) THEN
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
