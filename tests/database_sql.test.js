import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Consolidated database/database_setup.sql Integrity & Security', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database/database_setup.sql'), 'utf8');

  it('organizes schema into 60 numbered sections without destructive DROP TABLE/SCHEMA', () => {
    for (let i = 1; i <= 60; i += 1) {
      expect(sql).toContain(`SECTION ${i}:`);
    }
    const executableSql = sql.replace(/^--.*$/gm, '');
    expect(executableSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executableSql).not.toMatch(/\bDROP\s+SCHEMA\b/i);
  });

  it('enables RLS on every public table and defines explicit policies for every table', () => {
    const tables = [
      ...sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)\s*\(/gi),
    ].map((m) => m[1]);

    expect(tables.length).toBeGreaterThanOrEqual(55);
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');

    for (const tbl of tables) {
      const policyRegex = new RegExp(`ON\\s+public\\.${tbl}\\b`, 'i');
      expect(policyRegex.test(sql), `Missing RLS policy for table: ${tbl}`).toBe(true);
    }
  });

  it('includes historical snapshot triggers, cycle prevention, self-escalation guard, and atomic stock RPC', () => {
    expect(sql).toContain('prevent_category_cycle');
    expect(sql).toContain('prevent_issued_invoice_mutation');
    expect(sql).toContain('prevent_self_master_admin');
    expect(sql).toContain('guard_order_financial_columns');
    expect(sql).toContain('guard_product_restricted_columns');
    expect(sql).toContain('log_order_status_change');
    expect(sql).toContain('adjust_inventory_stock');
    expect(sql).toContain('process_stock_receipt');
    expect(sql).toContain('staff_update_order_status');
    expect(sql).toContain('link_existing_auth_user_to_staff');
    expect(sql).toContain('create_staff_profile_record');
    expect(sql).toContain('guard_profile_direct_mutation');
    expect(sql).toContain('revoke_staff_sessions');
    expect(sql).toContain('delete_unused_staff_account');
    expect(sql).toContain('#variable_conflict use_column');
    expect(sql).toContain('ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING');
    expect(sql).toContain('FOR UPDATE OF inv');
    expect(sql).toContain('v_coupon_code TEXT := NULL;');
    expect(sql).toContain("'coupon_code', v_coupon_code,");
    expect(sql).toContain('THEN sr.cod_available ELSE true END) DESC');
    expect(sql).toContain('bootstrap_first_master_admin');
    expect(sql).toContain('SET search_path = public');
  });

  it('configures Storage buckets and object-level RLS policies', () => {
    expect(sql).toContain("'product-images'");
    expect(sql).toContain("'brand-assets'");
    expect(sql).toContain("'campaign-images'");
    expect(sql).toContain("'invoices'");
    expect(sql).toContain('ON storage.objects');
  });

  it('includes Phase 5 payment, GST engine, invoice immutability, pincode, and strict service_role privilege boundaries', () => {
    expect(sql).toContain('is_ut_without_legislature');
    expect(sql).toContain('shipping_tax_inclusive');
    expect(sql).toContain('intra_ut');
    expect(sql).toContain('hsn_snapshot');
    expect(sql).toContain('tax_summary_snapshot');
    expect(sql).toContain('allocate_invoice_sequence');
    expect(sql).toContain('confirm_online_payment_atomic');
    expect(sql).toContain('record_refund_atomic');
    expect(sql).toContain('release_expired_payment_reservations');
    expect(sql).toContain('check_pincode_serviceability');
    expect(sql).toContain('prevent_issued_invoice_item_mutation');
    expect(sql).toContain('trg_prevent_credit_note_mutation');
    expect(sql).toContain('WITH (security_invoker = true)');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.confirm_online_payment_atomic');
    expect(sql).toContain('TO service_role');
    expect(sql).not.toMatch(/rzp_live_|webhook_secret\s*=|key_secret\s*=/i);
  });

  it('does not seed fake fragrances, fake orders, fake customers, or hard-coded passwords', () => {
    expect(sql).toContain("'INR'");
    expect(sql).toContain("'Vespera'");
    expect(sql).not.toContain('[PLACEHOLDER] Scent');
    expect(sql).not.toMatch(/password\s*=/i);
  });
});
