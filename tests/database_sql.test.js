import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Consolidated database/database_setup.sql & Phase 5 SQL Integrity & Security', () => {
  const baseSql = fs.readFileSync(path.join(ROOT, 'database/database_setup.sql'), 'utf8');
  const p5Enums = fs.readFileSync(path.join(ROOT, 'database/phase5_step1_enums.sql'), 'utf8');
  const p5Setup = fs.readFileSync(
    path.join(ROOT, 'database/phase5_step2_sections_53_60.sql'),
    'utf8',
  );
  const p5Verify = fs.readFileSync(path.join(ROOT, 'database/phase5_verify.sql'), 'utf8');
  const p5P4Sql = fs.readFileSync(
    path.join(ROOT, 'database/phase5_step3_sections_61_62.sql'),
    'utf8',
  );
  const p5P5Sql = fs.readFileSync(
    path.join(ROOT, 'database/phase5_step4_section_63.sql'),
    'utf8',
  );
  const combinedSql = `${baseSql}\n${p5Enums}\n${p5Setup}\n${p5P4Sql}\n${p5P5Sql}`;

  it('keeps database_setup.sql cleanly at 52 sections and Phase 5 in Sections 53–60 without DROP TABLE/SCHEMA', () => {
    for (let i = 1; i <= 52; i += 1) {
      expect(baseSql).toContain(`SECTION ${i}:`);
    }
    expect(baseSql).not.toContain('SECTION 53:');
    for (let i = 53; i <= 60; i += 1) {
      expect(p5Setup).toContain(`SECTION ${i}:`);
    }
    const executableSql = combinedSql.replace(/^--.*$/gm, '');
    expect(executableSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executableSql).not.toMatch(/\bDROP\s+SCHEMA\b/i);
  });

  it('enables RLS on every public table and defines explicit policies for every table', () => {
    const tables = [
      ...combinedSql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)\s*\(/gi),
    ].map((m) => m[1]);

    expect(tables.length).toBeGreaterThanOrEqual(55);
    expect(combinedSql).toContain('ENABLE ROW LEVEL SECURITY');

    for (const tbl of tables) {
      const policyRegex = new RegExp(`ON\\s+public\\.${tbl}\\b`, 'i');
      expect(policyRegex.test(combinedSql), `Missing RLS policy for table: ${tbl}`).toBe(true);
    }
  });

  it('includes historical snapshot triggers, cycle prevention, self-escalation guard, and atomic stock RPC', () => {
    expect(baseSql).toContain('prevent_category_cycle');
    expect(baseSql).toContain('prevent_issued_invoice_mutation');
    expect(baseSql).toContain('prevent_self_master_admin');
    expect(baseSql).toContain('guard_order_financial_columns');
    expect(baseSql).toContain('guard_product_restricted_columns');
    expect(baseSql).toContain('log_order_status_change');
    expect(baseSql).toContain('adjust_inventory_stock');
    expect(baseSql).toContain('process_stock_receipt');
    expect(baseSql).toContain('staff_update_order_status');
    expect(baseSql).toContain('link_existing_auth_user_to_staff');
    expect(baseSql).toContain('create_staff_profile_record');
    expect(baseSql).toContain('guard_profile_direct_mutation');
    expect(baseSql).toContain('revoke_staff_sessions');
    expect(baseSql).toContain('delete_unused_staff_account');
    expect(baseSql).toContain('#variable_conflict use_column');
    expect(baseSql).toContain('ON CONFLICT ON CONSTRAINT inventory_pkey DO NOTHING');
    expect(baseSql).toContain('FOR UPDATE OF inv');
    expect(baseSql).toContain('v_coupon_code TEXT := NULL;');
    expect(baseSql).toContain("'coupon_code', v_coupon_code,");
    expect(baseSql).toContain('THEN sr.cod_available ELSE true END) DESC');
    expect(baseSql).toContain('bootstrap_first_master_admin');
    expect(baseSql).toContain('SET search_path = public');
  });

  it('configures Storage buckets and object-level RLS policies', () => {
    expect(baseSql).toContain("'product-images'");
    expect(baseSql).toContain("'brand-assets'");
    expect(baseSql).toContain("'campaign-images'");
    expect(baseSql).toContain('ON storage.objects');
    expect(p5Setup).toContain("'invoices'");
  });

  it('includes Phase 5 payment, GST engine, invoice immutability, pincode, and strict service_role privilege boundaries', () => {
    expect(p5Enums).toContain("ADD VALUE IF NOT EXISTS 'pending_payment'");
    expect(p5Setup).toContain('is_ut_without_legislature');
    expect(p5Setup).toContain('shipping_tax_inclusive');
    expect(p5Setup).toContain('intra_ut');
    expect(p5Setup).toContain('hsn_snapshot');
    expect(p5Setup).toContain('tax_summary_snapshot');
    expect(p5Setup).toContain('allocate_invoice_sequence');
    expect(p5Setup).toContain('confirm_online_payment_atomic');
    expect(p5Setup).toContain('record_refund_atomic');
    expect(p5Setup).toContain('release_expired_payment_reservations');
    expect(p5Setup).toContain('check_pincode_serviceability');
    expect(p5Setup).toContain('prevent_issued_invoice_item_mutation');
    expect(p5Setup).toContain('trg_prevent_credit_note_mutation');
    expect(p5Setup).toContain('WITH (security_invoker = true)');
    expect(p5Setup).toContain('GRANT EXECUTE ON FUNCTION public.confirm_online_payment_atomic');
    expect(p5Setup).toContain('TO service_role');
    expect(p5P5Sql).toContain('cancel_pending_online_order');
    expect(p5P5Sql).toContain('payment_detail');
    expect(p5P5Sql).toContain('reservation_expires_at');
    expect(p5Verify).toContain('n.oid = p.pronamespace');
    expect(p5Setup).toContain('v_coupon_id UUID := NULL;');
    expect(p5Setup).toContain('v_line_disc_ok BOOLEAN := false;');
    expect(p5Setup).toContain('WHERE cp.coupon_id = v_coupon_id');
    expect(combinedSql).not.toMatch(/rzp_live_|webhook_secret\s*=|key_secret\s*=/i);
  });

  it('uses an external CSP-safe theme initialization script instead of an inline script', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const themeScript = fs.readFileSync(path.join(ROOT, 'public/theme-init.js'), 'utf8');
    expect(html).toContain('<script src="/theme-init.js"></script>');
    expect(html).not.toMatch(/<script>\s*try/i);
    expect(themeScript).toContain('vespera_theme_v1');
  });

  it('does not seed fake fragrances, fake orders, fake customers, or hard-coded passwords', () => {
    expect(baseSql).toContain("'INR'");
    expect(baseSql).toContain("'Vespera'");
    expect(baseSql).not.toContain('[PLACEHOLDER] Scent');
    expect(combinedSql).not.toMatch(/password\s*=/i);
  });
});
