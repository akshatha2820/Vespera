import {
  createCallerSupabaseClient,
  createServiceSupabaseClient,
  getAllowedOrigins,
  getRazorpayCredentials,
  jsonResponse,
  razorpayFetch,
} from '../_shared/edgeUtils.ts';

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
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse(401, { error: 'UNAUTHORIZED: Missing bearer token.' }, corsOrigin);
    }

    const callerClient = createCallerSupabaseClient(authHeader);
    const { data: userData } = await callerClient.auth.getUser();
    const actorId = userData?.user?.id;
    if (!actorId) {
      return jsonResponse(401, { error: 'UNAUTHORIZED: Invalid session.' }, corsOrigin);
    }

    const { data: canRefund } = await callerClient.rpc('has_permission', {
      target_resource: 'payments',
      target_action: 'approve',
    });
    if (!canRefund) {
      return jsonResponse(
        403,
        { error: 'FORBIDDEN: payments:approve (refund) permission required.' },
        corsOrigin,
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
    const amountPaise = Math.round(Number(body.amountPaise || 0));
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim()
        : '';
    const manualReference =
      typeof body.manualReference === 'string' ? body.manualReference.trim() : '';

    if (!paymentId || amountPaise <= 0 || !reason || !idempotencyKey) {
      return jsonResponse(
        400,
        {
          error:
            'INVALID_INPUT: paymentId, positive amountPaise, reason, and idempotencyKey are required.',
        },
        corsOrigin,
      );
    }

    const serviceClient = createServiceSupabaseClient();

    const { data: withinLimit } = await serviceClient.rpc('check_payment_rate_limit', {
      p_bucket: `refund:${actorId}`,
      p_max_calls: 20,
      p_window_seconds: 60,
    });
    if (withinLimit === false) {
      return jsonResponse(429, { error: 'RATE_LIMITED: Too many refund attempts.' }, corsOrigin);
    }

    const { data: paymentRow, error: payErr } = await serviceClient
      .from('payments')
      .select('id, order_id, method, status, razorpay_payment_id, amount_paise')
      .eq('id', paymentId)
      .maybeSingle();

    if (payErr || !paymentRow) {
      return jsonResponse(404, { error: 'NOT_FOUND: Payment record not found.' }, corsOrigin);
    }

    if (paymentRow.method !== 'razorpay') {
      if (!manualReference) {
        return jsonResponse(
          400,
          { error: 'INVALID_INPUT: A payout/transfer reference is required for COD or manual refunds.' },
          corsOrigin,
        );
      }
      const { data: manualRes, error: manErr } = await serviceClient.rpc('record_refund_atomic', {
        p_payment_id: paymentId,
        p_amount_paise: amountPaise,
        p_reason: reason,
        p_method: paymentRow.method === 'cod' ? 'cod_manual' : 'manual',
        p_idempotency_key: idempotencyKey,
        p_manual_reference: manualReference,
        p_initiated_by: actorId,
        p_initial_status: 'processed',
      });
      if (manErr) throw manErr;

      await serviceClient.from('activity_logs').insert({
        actor_id: actorId,
        action: 'manual_refund_recorded',
        resource_type: 'refund',
        resource_id: String(manualRes?.refund_id || paymentId),
        metadata: {
          order_id: paymentRow.order_id,
          amount_paise: amountPaise,
          method: paymentRow.method,
          manual_reference: manualReference,
          reason,
        },
      });

      return jsonResponse(200, { ok: true, ...manualRes }, corsOrigin);
    }

    if (!paymentRow.razorpay_payment_id) {
      return jsonResponse(
        409,
        { error: 'PAYMENT_NOT_CAPTURED: Cannot issue a Razorpay refund without a captured payment ID.' },
        corsOrigin,
      );
    }

    // Reserve refund balance inside row-locked atomic RPC before hitting Razorpay API
    const { data: reservedRefund, error: resErr } = await serviceClient.rpc('record_refund_atomic', {
      p_payment_id: paymentId,
      p_amount_paise: amountPaise,
      p_reason: reason,
      p_method: 'razorpay',
      p_idempotency_key: idempotencyKey,
      p_initiated_by: actorId,
      p_initial_status: 'pending',
    });
    if (resErr) throw resErr;

    if (reservedRefund?.status === 'idempotent_hit') {
      return jsonResponse(200, { ok: true, ...reservedRefund }, corsOrigin);
    }

    const { keyId, keySecret } = getRazorpayCredentials();

    try {
      const rzpRefund = await razorpayFetch<{ id: string; status: string }>(
        `/payments/${encodeURIComponent(paymentRow.razorpay_payment_id)}/refund`,
        {
          keyId,
          keySecret,
          method: 'POST',
          body: {
            amount: amountPaise,
            notes: { reason, internal_refund_id: reservedRefund.refund_id },
          },
          extraHeaders: { 'X-Razorpay-Idempotency': idempotencyKey },
        },
      );

      const nextStatus = rzpRefund.status === 'processed' ? 'processed' : 'pending';
      await serviceClient
        .from('refunds')
        .update({
          razorpay_refund_id: rzpRefund.id,
          status: nextStatus,
          processed_at: nextStatus === 'processed' ? new Date().toISOString() : null,
        })
        .eq('id', reservedRefund.refund_id);

      await serviceClient.from('activity_logs').insert({
        actor_id: actorId,
        action: 'razorpay_refund_initiated',
        resource_type: 'refund',
        resource_id: String(reservedRefund.refund_id),
        metadata: {
          order_id: paymentRow.order_id,
          razorpay_refund_id: rzpRefund.id,
          amount_paise: amountPaise,
          reason,
        },
      });

      return jsonResponse(
        200,
        {
          ok: true,
          refund_id: reservedRefund.refund_id,
          razorpay_refund_id: rzpRefund.id,
          refund_status: nextStatus,
          remaining_refundable_paise: reservedRefund.remaining_refundable_paise,
        },
        corsOrigin,
      );
    } catch (gatewayErr) {
      const msg = gatewayErr instanceof Error ? gatewayErr.message : 'Razorpay refund API error';
      await serviceClient
        .from('refunds')
        .update({ status: 'failed', failure_reason: msg })
        .eq('id', reservedRefund.refund_id);

      await serviceClient.from('payment_reconciliation_cases').insert({
        case_type: 'refund_failure',
        order_id: paymentRow.order_id,
        payment_id: paymentId,
        razorpay_payment_id: paymentRow.razorpay_payment_id,
        details: { refund_id: reservedRefund.refund_id, error: msg },
      });

      return jsonResponse(502, { error: `RAZORPAY_REFUND_FAILED: ${msg}` }, corsOrigin);
    }
  } catch (err) {
    console.error('[refund-payment] Error:', err instanceof Error ? err.message : err);
    return jsonResponse(
      500,
      { error: err instanceof Error ? err.message : 'Unable to process refund request.' },
      corsOrigin,
    );
  }
});
