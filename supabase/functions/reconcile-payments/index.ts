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

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action.trim() : 'reconcile';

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

      if (action === 'retry_webhook') {
        const { data: canRetryWebhook } = await callerClient.rpc('has_permission', {
          target_resource: 'webhooks',
          target_action: 'edit',
        });
        if (!canRetryWebhook) {
          return jsonResponse(403, { error: 'FORBIDDEN: webhooks:edit permission required.' }, corsOrigin);
        }
      } else {
        const { data: canResync } = await callerClient.rpc('has_permission', {
          target_resource: 'payments',
          target_action: 'edit',
        });
        if (!canResync) {
          return jsonResponse(403, { error: 'FORBIDDEN: payments:edit permission required.' }, corsOrigin);
        }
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

    if (action === 'retry_webhook' && !isCronCaller) {
      const webhookEventId =
        typeof body.webhookEventId === 'string' ? body.webhookEventId.trim() : '';
      if (!webhookEventId) {
        return jsonResponse(400, { error: 'INVALID_INPUT: webhookEventId is required.' }, corsOrigin);
      }

      const { data: evRow, error: evErr } = await serviceClient
        .from('webhook_events')
        .select('*')
        .eq('id', webhookEventId)
        .maybeSingle();
      if (evErr || !evRow) {
        return jsonResponse(404, { error: 'NOT_FOUND: Webhook event not found.' }, corsOrigin);
      }

      const payload = (evRow.raw_payload ?? {}) as Record<string, unknown>;
      const payloadWrap = (payload.payload ?? {}) as Record<string, { entity?: Record<string, unknown> }>;
      const payEntity = payloadWrap.payment?.entity;
      const ordEntity = payloadWrap.order?.entity;
      const refundEntity = payloadWrap.refund?.entity;
      const eventType = String(evRow.event_type || payload.event || '');

      let relatedOrderId: string | null = evRow.related_order_id || null;
      let relatedPaymentId: string | null = evRow.related_payment_id || null;

      try {
        if (
          eventType === 'payment.captured' ||
          eventType === 'order.paid' ||
          eventType === 'payment.authorized'
        ) {
          const rzpOrderId = String(payEntity?.order_id || ordEntity?.id || '').trim();
          const rzpPaymentId = String(payEntity?.id || '').trim();
          if (rzpOrderId && !relatedOrderId) {
            const { data: rzpOrdRow } = await serviceClient
              .from('razorpay_orders')
              .select('order_id')
              .eq('razorpay_order_id', rzpOrderId)
              .maybeSingle();
            relatedOrderId = rzpOrdRow?.order_id || null;
          }
          if (relatedOrderId && rzpPaymentId && payEntity) {
            const { data: confirmRes, error: confirmErr } = await serviceClient.rpc(
              'confirm_online_payment_atomic',
              {
                p_order_id: relatedOrderId,
                p_razorpay_order_id: rzpOrderId,
                p_razorpay_payment_id: rzpPaymentId,
                p_amount_paise: Number(payEntity.amount || 0),
                p_currency: String(payEntity.currency || 'INR'),
                p_gateway_method: {
                  method: payEntity.method || null,
                  bank: payEntity.bank || null,
                  wallet: payEntity.wallet || null,
                  vpa: payEntity.vpa || null,
                },
                p_fee_paise: Number(payEntity.fee || 0),
                p_tax_paise: Number(payEntity.tax || 0),
                p_require_ownership_check: false,
              },
            );
            if (confirmErr) throw confirmErr;
            relatedPaymentId = confirmRes?.payment_id || relatedPaymentId;
          }
        } else if (eventType === 'payment.failed' && payEntity) {
          const rzpOrderId = String(payEntity.order_id || '').trim();
          const rzpPaymentId = String(payEntity.id || '').trim();
          if (rzpOrderId && !relatedOrderId) {
            const { data: rzpOrdRow } = await serviceClient
              .from('razorpay_orders')
              .select('order_id')
              .eq('razorpay_order_id', rzpOrderId)
              .maybeSingle();
            relatedOrderId = rzpOrdRow?.order_id || null;
          }
          if (relatedOrderId) {
            await serviceClient.rpc('fail_or_cancel_online_payment_atomic', {
              p_order_id: relatedOrderId,
              p_razorpay_order_id: rzpOrderId,
              p_razorpay_payment_id: rzpPaymentId,
              p_status: 'failed',
              p_error_code: String(payEntity.error_code || 'GATEWAY_FAILED'),
              p_error_description: String(payEntity.error_description || 'Payment failed'),
              p_release_reservation: false,
            });
          }
        } else if (
          (eventType === 'refund.created' ||
            eventType === 'refund.processed' ||
            eventType === 'refund.failed') &&
          refundEntity
        ) {
          const rzpRefundId = String(refundEntity.id || '').trim();
          const { data: existingRefund } = await serviceClient
            .from('refunds')
            .select('id, payment_id, order_id')
            .eq('razorpay_refund_id', rzpRefundId)
            .maybeSingle();
          if (existingRefund) {
            relatedOrderId = existingRefund.order_id;
            relatedPaymentId = existingRefund.payment_id;
            const nextStatus =
              eventType === 'refund.processed'
                ? 'processed'
                : eventType === 'refund.failed'
                  ? 'failed'
                  : 'pending';
            await serviceClient
              .from('refunds')
              .update({
                status: nextStatus,
                processed_at: nextStatus === 'processed' ? new Date().toISOString() : null,
              })
              .eq('id', existingRefund.id);
          }
        }

        await serviceClient
          .from('webhook_events')
          .update({
            processing_status: 'processed',
            processing_error: null,
            related_order_id: relatedOrderId,
            related_payment_id: relatedPaymentId,
            processed_at: new Date().toISOString(),
          })
          .eq('id', webhookEventId);

        if (actorId) {
          await serviceClient.from('activity_logs').insert({
            actor_id: actorId,
            action: 'webhook_event_retried',
            resource_type: 'webhook_event',
            resource_id: webhookEventId,
            metadata: { event_type: eventType, related_order_id: relatedOrderId },
          });
        }

        return jsonResponse(
          200,
          { ok: true, webhookEventId, status: 'processed', relatedOrderId },
          corsOrigin,
        );
      } catch (retryErr) {
        const msg = retryErr instanceof Error ? retryErr.message : 'Retry failed';
        await serviceClient
          .from('webhook_events')
          .update({ processing_status: 'failed', processing_error: msg })
          .eq('id', webhookEventId);
        return jsonResponse(500, { error: msg }, corsOrigin);
      }
    }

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
