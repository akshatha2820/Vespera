import { requireSupabase } from '@/lib/supabase';
import { logAdminAction } from './catalogueService';

function isMissingPhase5TableError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

export function maskEmailForLog(email) {
  const str = String(email || '').trim();
  const idx = str.indexOf('@');
  if (idx <= 1) return str ? '***' : '';
  return `${str.slice(0, 2)}***${str.slice(idx)}`;
}

export function maskPhoneForLog(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return phone ? '****' : '';
  return `******${digits.slice(-4)}`;
}

/**
 * Redacts customer PII fields (email, contact, vpa, notes email/phone) before rendering
 * webhook payloads in Admin list/detail drawers (§10).
 */
export function maskWebhookCustomerPayload(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return {};
  const clone = JSON.parse(JSON.stringify(rawPayload));

  function scrub(obj) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach(scrub);
      return;
    }
    for (const key of Object.keys(obj)) {
      const lower = key.toLowerCase();
      if (lower === 'email' && typeof obj[key] === 'string') {
        obj[key] = maskEmailForLog(obj[key]);
      } else if ((lower === 'contact' || lower === 'phone') && typeof obj[key] === 'string') {
        obj[key] = maskPhoneForLog(obj[key]);
      } else if (lower === 'vpa' && typeof obj[key] === 'string') {
        const at = obj[key].indexOf('@');
        obj[key] = at > 2 ? `${obj[key].slice(0, 2)}***${obj[key].slice(at)}` : '***';
      } else if (typeof obj[key] === 'object') {
        scrub(obj[key]);
      }
    }
  }

  scrub(clone);
  return clone;
}

export function getRemainingRefundablePaise(payment, allRefunds = []) {
  if (!payment || !['paid', 'partially_refunded', 'refund_pending'].includes(payment.status)) {
    return 0;
  }
  const captured = Number(payment.amount_paise || 0);
  const committed = allRefunds
    .filter((r) => r.payment_id === payment.id && ['processed', 'pending'].includes(r.status))
    .reduce((sum, r) => sum + Number(r.amount_paise || 0), 0);
  return Math.max(0, captured - committed);
}

export function computeFinancialSummaries(payments = [], refunds = []) {
  const capturedRows = payments.filter((p) =>
    ['paid', 'partially_refunded', 'refunded'].includes(p.status),
  );
  const capturedPaise = capturedRows.reduce((s, p) => s + Number(p.amount_paise || 0), 0);
  const refundedPaise = refunds
    .filter((r) => r.status === 'processed')
    .reduce((s, r) => s + Number(r.amount_paise || 0), 0);
  const pendingCount = payments.filter((p) =>
    ['created', 'attempted', 'authorized', 'pending'].includes(p.status),
  ).length;
  const failedCount = payments.filter((p) => p.status === 'failed').length;

  const byMethod = new Map();
  for (const p of capturedRows) {
    const gatewaySubtype = p.gateway_method_detail?.method;
    const key =
      p.method === 'razorpay'
        ? `razorpay (${gatewaySubtype || 'online'})`
        : String(p.method || 'other');
    const prev = byMethod.get(key) || { method: key, count: 0, paise: 0 };
    prev.count += 1;
    prev.paise += Number(p.amount_paise || 0);
    byMethod.set(key, prev);
  }

  return {
    capturedPaise,
    refundedPaise,
    netPaise: Math.max(0, capturedPaise - refundedPaise),
    capturedCount: capturedRows.length,
    pendingCount,
    failedCount,
    byMethod: [...byMethod.values()].sort((a, b) => b.paise - a.paise),
  };
}

export async function fetchAdminPaymentsSnapshot({ includeWebhooks = false } = {}) {
  const client = requireSupabase();

  const [
    paymentsRes,
    rzpOrdersRes,
    attemptsRes,
    refundsRes,
    casesRes,
    webhooksRes,
    returnOrdersRes,
  ] = await Promise.all([
    client
      .from('payments')
      .select(
        `
        *,
        order:orders(
          id, order_number, order_status, payment_status, fulfilment_status, payment_method,
          total_amount, refunded_amount, needs_payment_review, reservation_expires_at,
          customer_name_snapshot, customer_email_snapshot, placed_at, return_requested_at
        ),
        customer:customers(id, full_name, email)
      `,
      )
      .order('created_at', { ascending: false }),
    client.from('razorpay_orders').select('*').order('created_at', { ascending: false }),
    client.from('payment_attempts').select('*').order('attempt_number', { ascending: true }),
    client
      .from('refunds')
      .select(
        '*, order:orders(id, order_number, customer_name_snapshot), initiator:profiles(full_name, email)',
      )
      .order('created_at', { ascending: false }),
    client
      .from('payment_reconciliation_cases')
      .select('*, order:orders(id, order_number, total_amount), reviewer:profiles(full_name, email)')
      .order('created_at', { ascending: false }),
    includeWebhooks
      ? client
          .from('webhook_events')
          .select('*, order:orders(id, order_number)')
          .order('received_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [], error: null }),
    client
      .from('orders')
      .select(
        'id, order_number, customer_name_snapshot, order_status, payment_status, payment_method, total_amount, refunded_amount, return_requested_at, cancellation_requested_at, placed_at',
      )
      .in('payment_status', ['paid', 'partially_refunded'])
      .or('return_requested_at.not.is.null,order_status.in.(returned,cancelled)')
      .order('placed_at', { ascending: false }),
  ]);

  const phase5Res = [paymentsRes, rzpOrdersRes, attemptsRes, refundsRes, casesRes, webhooksRes];
  const schemaMissing = phase5Res.some((r) => r.error && isMissingPhase5TableError(r.error));

  for (const r of phase5Res) {
    if (r.error && !isMissingPhase5TableError(r.error)) throw r.error;
  }
  if (returnOrdersRes.error && !isMissingPhase5TableError(returnOrdersRes.error)) {
    throw returnOrdersRes.error;
  }

  return {
    schemaReady: !schemaMissing,
    payments: paymentsRes.data ?? [],
    razorpayOrders: rzpOrdersRes.data ?? [],
    attempts: attemptsRes.data ?? [],
    refunds: refundsRes.data ?? [],
    reconciliationCases: casesRes.data ?? [],
    webhookEvents: webhooksRes.data ?? [],
    returnRefundOrders: returnOrdersRes.data ?? [],
  };
}

export async function resyncRazorpayPayments({ orderId = null, thresholdMinutes = 10 } = {}) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('reconcile-payments', {
    body: {
      ...(orderId ? { orderId } : {}),
      thresholdMinutes,
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function retryWebhookEvent(webhookEventId) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('reconcile-payments', {
    body: { action: 'retry_webhook', webhookEventId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function issueAdminRefund({
  paymentId,
  amountPaise,
  reason,
  idempotencyKey,
  manualReference = '',
}) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('refund-payment', {
    body: {
      paymentId,
      amountPaise,
      reason,
      idempotencyKey,
      ...(manualReference ? { manualReference } : {}),
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function resolveReconciliationCase({ caseId, status, resolutionNote }) {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  const reviewerId = userRes?.user?.id || null;

  const { data, error } = await client
    .from('payment_reconciliation_cases')
    .update({
      status,
      resolution_note: String(resolutionNote || '').trim(),
      reviewed_by: reviewerId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw error;

  await logAdminAction('reconciliation_case_updated', 'payment_reconciliation_case', caseId, {
    status,
    resolution_note: String(resolutionNote || '').trim(),
  });
  return data;
}
