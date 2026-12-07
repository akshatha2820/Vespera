import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@/lib/supabase', () => ({
  requireSupabase: vi.fn(),
}));

import { getAvailablePaymentMethods, isOnlinePaymentEnabled, toPaise } from '@/lib/paymentAdapter';

const ROOT = process.cwd();

async function hmacSha256HexNode(secret, payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a, b) {
  const normA = String(a || '').trim().toLowerCase();
  const normB = String(b || '').trim().toLowerCase();
  if (!normA || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

describe('Phase 5 Milestone P4 — Razorpay Crypto & Adapter Boundary', () => {
  it('verifies Razorpay Checkout signature (order_id|payment_id) with constant-time compare', async () => {
    const secret = 'rzp_test_secret_12345';
    const orderId = 'order_Q123abc';
    const paymentId = 'pay_Q456xyz';
    const validSig = await hmacSha256HexNode(secret, `${orderId}|${paymentId}`);

    expect(
      timingSafeEqualHex(
        validSig,
        await hmacSha256HexNode(secret, `${orderId}|${paymentId}`),
      ),
    ).toBe(true);
    expect(
      timingSafeEqualHex(
        validSig,
        await hmacSha256HexNode(secret, `${orderId}|pay_tampered`),
      ),
    ).toBe(false);
    expect(timingSafeEqualHex(validSig, 'short')).toBe(false);
  });

  it('requires exact raw-body match for webhook signatures (re-serialization changes hash)', async () => {
    const webhookSecret = 'whsec_test_999';
    const rawBody = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1"}}}}';
    const sig = await hmacSha256HexNode(webhookSecret, rawBody);

    expect(timingSafeEqualHex(sig, await hmacSha256HexNode(webhookSecret, rawBody))).toBe(true);

    // Simulated JSON.stringify(JSON.parse(rawBody), null, 2) alters bytes & invalidates HMAC
    const reserialized = JSON.stringify(JSON.parse(rawBody), null, 2);
    expect(timingSafeEqualHex(sig, await hmacSha256HexNode(webhookSecret, reserialized))).toBe(
      false,
    );
  });

  it('gates online payments on server payment_options and keeps integer paise conversion exact', () => {
    expect(toPaise(6750)).toBe(675000);
    expect(toPaise(1999.99)).toBe(199999);
    expect(isOnlinePaymentEnabled(null)).toBe(false);
    expect(isOnlinePaymentEnabled({ payment_options: { online_payments_enabled: false } })).toBe(
      false,
    );
    expect(isOnlinePaymentEnabled({ payment_options: { online_payments_enabled: true } })).toBe(
      true,
    );

    const disabledMethods = getAvailablePaymentMethods({
      payment_options: { online_payments_enabled: false },
    });
    expect(disabledMethods.find((m) => m.id === 'razorpay')?.isConfigured).toBe(false);

    const enabledMethods = getAvailablePaymentMethods({
      payment_options: { online_payments_enabled: true },
    });
    expect(enabledMethods.find((m) => m.id === 'razorpay')?.isConfigured).toBe(true);
  });
});

describe('Phase 5 Milestone P4 — SQL & Edge Function Security Invariants', () => {
  const p4Sql = fs.readFileSync(
    path.join(ROOT, 'database/phase5_step3_sections_61_62.sql'),
    'utf8',
  );
  const edgeUtils = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/_shared/edgeUtils.ts'),
    'utf8',
  );
  const createFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/create-payment/index.ts'),
    'utf8',
  );
  const verifyFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/verify-payment/index.ts'),
    'utf8',
  );
  const webhookFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/razorpay-webhook/index.ts'),
    'utf8',
  );
  const reconcileFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/reconcile-payments/index.ts'),
    'utf8',
  );
  const refundFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/refund-payment/index.ts'),
    'utf8',
  );

  it('includes Section 61-62 stock reservations, expired re-check, and monotonicity locks', () => {
    expect(p4Sql).toContain('SECTION 61:');
    expect(p4Sql).toContain('SECTION 62:');
    expect(p4Sql).toContain('CREATE OR REPLACE FUNCTION public.place_online_order(');
    expect(p4Sql).toContain("'order_reservation'");
    expect(p4Sql).toContain('release_expired_payment_reservations(50)');
    expect(p4Sql).toContain('CREATE TABLE IF NOT EXISTS public.payment_edge_rate_limits');
    expect(p4Sql).toContain('CREATE POLICY "Master admin views payment_edge_rate_limits"');
    expect(p4Sql).toContain('expired_reservation_capture');
    expect(p4Sql).toContain('fail_or_cancel_online_payment_atomic');
    expect(p4Sql).toContain('GRANT EXECUTE ON FUNCTION public.place_online_order');
    expect(p4Sql).toContain('TO service_role');
  });

  it('enforces raw-body webhook signature BEFORE JSON parsing and uses idempotency', () => {
    const rawReadIdx = webhookFn.indexOf('await req.text()');
    const jsonParseIdx = webhookFn.indexOf('JSON.parse(rawBody)');
    expect(rawReadIdx).toBeGreaterThan(-1);
    expect(jsonParseIdx).toBeGreaterThan(rawReadIdx);
    expect(webhookFn).toContain('x-razorpay-signature');
    expect(webhookFn).toContain('verifyRazorpayWebhookSignature');
    expect(webhookFn).toContain("insertErr.code === '23505'");
    expect(webhookFn).toContain("'X-Razorpay-Idempotency'");
  });

  it('enforces ownership, gateway verification, permissions, and zero VITE_ secrets in Edge Functions', () => {
    expect(createFn).toContain('verifyCustomerOrGuestOrderOwnership');
    expect(createFn).toContain('superseded: true');
    expect(verifyFn).toContain('verifyRazorpayPaymentSignature');
    expect(verifyFn).toContain('confirm_online_payment_atomic');
    expect(reconcileFn).toContain("target_resource: 'payments'");
    expect(reconcileFn).toContain("target_action: 'edit'");
    expect(refundFn).toContain("target_resource: 'payments'");
    expect(refundFn).toContain("target_action: 'approve'");
    expect(refundFn).toContain("'X-Razorpay-Idempotency'");

    for (const src of [edgeUtils, createFn, verifyFn, webhookFn, reconcileFn, refundFn]) {
      expect(src).not.toContain('VITE_');
      expect(src).not.toMatch(/rzp_live_/);
    }
  });
});
