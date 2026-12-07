-- Vespera Phase 5 (Step 1 of 3): Enum Extensions
-- Run this file FIRST in Supabase SQL Editor and wait for Success before Step 2.

ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'pending_payment';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'payment_failed';
ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS 'refunded';

ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'refund_pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'disputed';

ALTER TYPE invoice_type_enum ADD VALUE IF NOT EXISTS 'bill_of_supply';
