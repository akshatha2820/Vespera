import {
  createCallerSupabaseClient,
  createServiceSupabaseClient,
  getAllowedOrigins,
  getRazorpayCredentials,
  jsonResponse,
  razorpayFetch,
} from '../_shared/edgeUtils.ts';

interface RazorpayOrderPaymentsRes {
  items?: Array<{
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
    method?: string;
    bank?: string | null;
    wallet?: string | null;
    vpa?: string | null;
    fee?: number;
    tax?: number;
    error_code?: string | null;
    error_description?: string | null;
  }>;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const allowed = getAllowedOrigins();
  const corsOrigin = origin && allowed.has(origin) ? origin : null;

  if (req.method === 'OPTIONS') {
    return jsonResponse(corsOrigin || !origin ? 200 : 403, { ok: true }, corsOrigin);
  }
  if (origin && !corsOrigin) {
    return jsonResponse(403, { error: 'FORBIDDEN_ORIGIN: Origin is not allowed.' }, null);
  }
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' }, corsOrigin);
  }

  try {
    const serviceClient = createServiceSupabaseClient();
    const cronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim();
    const reqCronSecret = (req.headers.get('x-cron-secret') ?? '').trim();
    let actorId: string | null = null;
    const isCronCaller = Boolean(cronSecret && reqCronSecret && reqCronSecret === cronSecret);

    if (!isCronCaller) {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (!authHeader.startsWith('Bearer ')) {
        return jsonResponse(401, { error: 'UNAUTHORIZED: Missing bearer token.' }, corsOrigin);
      }
      const callerClient = createCallerSupabaseClient(authHeader);
      const { data: userData } = await callerClient.auth.getUser();
      actorId = userData?.user?.id ?? null;
      if (!actorId) {
        return jsonResponse(401, { error: 'UNAUTHORIZED: Invalid session.' }, corsOrigin);
      }

      const { data: canResync } = await callerClient.rpc('has_permission', {
        target_resource: 'payments',
        target_action: 'edit',
      });
      if (!canResync) {
        return jsonResponse(403, { error: 'FORBIDDEN: payments:edit permission required.' }, corsOrigin);
      }

      const { data: withinLimit } = await serviceClient.rpc('check_payment_rate_limit', {
        p_bucket: `reconcile:${actorId}`,
        p_max_calls: 15,
        p_window_seconds: 60,
      });
      if (withinLimit === false) {
        return jsonResponse(429, { error: 'RATE_LIMITED: Too many re-sync requests.' }, corsOrigin);
      }
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const singleOrderId = typeof body.orderId === 'string' ? body.orderId.trim() : null;
    const thresholdMinutes = Math.max(1, Math.min(1440, Number(body.thresholdMinutes || 10)));

    const { data: releasedCount } = await serviceClient.rpc(
      'release_expired_payment_reservations',
      { p_limit: 100 },
    );

    const { keyId, keySecret } = getRazorpayCredentials();

    let query = serviceClient
      .from('razorpay_orders')
      .select('order_id, razorpay_order_id, amount_paise, status, created_at, orders!inner(order_number, payment_status, order_status)')
      .order('created_at', { ascending: false })
      .limit(singleOrderId ? 10 : 30);

    if (singleOrderId) {
      query = query.eq('order_id', singleOrderId);
    } else {
      const cutoff = new Date(Date.now() - thresholdMinutes * 60_000).toISOString();
      query = query.in('status', ['created', 'attempted']).lte('created_at', cutoff);
    }

    const { data: rzpOrders, error: qErr } = await query;
    if (qErr) throw qErr;

    const results: Array<Record<string, unknown>> = [];

    for (const rzpOrd of rzpOrders ?? []) {
      const rzpRes = await razorpayFetch<RazorpayOrderPaymentsRes>(
        `/orders/${encodeURIComponent(rzpOrd.razorpay_order_id)}/payments`,
        { keyId, keySecret },
      );

      const items = rzpRes.items ?? [];
      const captured = items.find((p) => p.status === 'captured');
      const authorized = items.find((p) => p.status === 'authorized');

      if (captured) {
        const { data: confirmRes } = await serviceClient.rpc('confirm_online_payment_atomic', {
          p_order_id: rzpOrd.order_id,
          p_razorpay_order_id: rzpOrd.razorpay_order_id,
          p_razorpay_payment_id: captured.id,
          p_amount_paise: Number(captured.amount),
          p_currency: String(captured.currency || 'INR'),
          p_gateway_method: {
            method: captured.method || null,
            bank: captured.bank || null,
            wallet: captured.wallet || null,
            vpa: captured.vpa || null,
          },
          p_fee_paise: Number(captured.fee || 0),
          p_tax_paise: Number(captured.tax || 0),
          p_require_ownership_check: false,
        });
        results.push({
          orderId: rzpOrd.order_id,
          razorpayOrderId: rzpOrd.razorpay_order_id,
          outcome: confirmRes?.status || 'confirmed',
        });
      } else if (authorized) {
        await serviceClient
          .from('payments')
          .update({ status: 'authorized', razorpay_payment_id: authorized.id })
          .eq('order_id', rzpOrd.order_id)
          .in('status', ['created', 'attempted', 'pending']);
        results.push({
          orderId: rzpOrd.order_id,
          razorpayOrderId: rzpOrd.razorpay_order_id,
          outcome: 'authorized_pending_capture',
        });
      } else if (items.length > 0 && items.every((p) => p.status === 'failed')) {
        const lastFail = items[items.length - 1];
        await serviceClient.rpc('fail_or_cancel_online_payment_atomic', {
          p_order_id: rzpOrd.order_id,
          p_razorpay_order_id: rzpOrd.razorpay_order_id,
          p_razorpay_payment_id: lastFail.id,
          p_status: 'failed',
          p_error_code: lastFail.error_code || 'GATEWAY_FAILED',
          p_error_description: lastFail.error_description || 'Payment failed at gateway.',
          p_release_reservation: false,
        });
        results.push({
          orderId: rzpOrd.order_id,
          razorpayOrderId: rzpOrd.razorpay_order_id,
          outcome: 'marked_failed',
        });
      } else {
        results.push({
          orderId: rzpOrd.order_id,
          razorpayOrderId: rzpOrd.razorpay_order_id,
          outcome: 'unchanged_no_capture',
        });
      }
    }

    if (actorId) {
      await serviceClient.from('activity_logs').insert({
        actor_id: actorId,
        action: 'payments_reconciled',
        resource_type: 'payment',
        resource_id: singleOrderId || 'batch',
        metadata: {
          released_expired_reservations: releasedCount ?? 0,
          inspected_count: results.length,
        },
      });
    }

    return jsonResponse(
      200,
      {
        ok: true,
        releasedExpiredReservations: releasedCount ?? 0,
        inspected: results.length,
        results,
      },
      corsOrigin,
    );
  } catch (err) {
    console.error('[reconcile-payments] Error:', err instanceof Error ? err.message : err);
    return jsonResponse(
      500,
      { error: err instanceof Error ? err.message : 'Unable to reconcile payments.' },
      corsOrigin,
    );
  }
});
