import {
  createServiceSupabaseClient,
  getRazorpayCredentials,
  jsonResponse,
  razorpayFetch,
  sha256Hex,
  verifyRazorpayWebhookSignature,
} from '../_shared/edgeUtils.ts';

/**
 * Razorpay server-to-server webhook handler.
 * Deliberate JWT exemption (--no-verify-jwt): Razorpay webhooks cannot carry a Supabase JWT
 * and are authenticated strictly via raw-body HMAC-SHA256 verification (X-Razorpay-Signature)
 * + X-Razorpay-Event-Id atomic deduplication.
 */
Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
  }

  const webhookSecret = (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '').trim();
  if (!webhookSecret) {
    console.error('[razorpay-webhook] RAZORPAY_WEBHOOK_SECRET is not configured.');
    return jsonResponse(500, { error: 'WEBHOOK_SECRET_MISSING' });
  }

  // CRITICAL: Read raw unparsed body BEFORE JSON.parse() for signature verification
  const rawBody = await req.text();
  const signature = (req.headers.get('x-razorpay-signature') ?? '').trim();
  const sigValid = await verifyRazorpayWebhookSignature({
    rawBody,
    signature,
    secret: webhookSecret,
  });

  if (!sigValid) {
    return jsonResponse(401, { error: 'INVALID_WEBHOOK_SIGNATURE' });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'INVALID_JSON' });
  }

  const headerEventId = (req.headers.get('x-razorpay-event-id') ?? '').trim();
  const eventId = headerEventId || (typeof payload.id === 'string' ? payload.id : '') || (await sha256Hex(rawBody));
  const eventType = typeof payload.event === 'string' ? payload.event : 'unknown';

  const serviceClient = createServiceSupabaseClient();

  // Persist raw event first; atomic deduplication via UNIQUE(event_id)
  const { data: insertedEvent, error: insertErr } = await serviceClient
    .from('webhook_events')
    .insert({
      provider: 'razorpay',
      event_id: eventId,
      event_type: eventType,
      signature_verified: true,
      raw_payload: payload,
      processing_status: 'received',
    })
    .select('id')
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      return jsonResponse(200, { ok: true, deduplicated: true, eventId });
    }
    console.error('[razorpay-webhook] Persist error:', insertErr.message);
    return jsonResponse(500, { error: 'WEBHOOK_PERSIST_FAILED' });
  }

  let relatedOrderId: string | null = null;
  let relatedPaymentId: string | null = null;

  try {
    const payloadWrap = (payload.payload ?? {}) as Record<string, { entity?: Record<string, unknown> }>;
    const payEntity = payloadWrap.payment?.entity;
    const ordEntity = payloadWrap.order?.entity;
    const refundEntity = payloadWrap.refund?.entity;

    if (eventType === 'payment.captured' || eventType === 'order.paid' || eventType === 'payment.authorized') {
      const rzpOrderId =
        String(payEntity?.order_id || ordEntity?.id || '').trim();
      const rzpPaymentId = String(payEntity?.id || '').trim();
      const notes = (payEntity?.notes || ordEntity?.notes || {}) as Record<string, unknown>;

      if (rzpOrderId) {
        const { data: rzpOrdRow } = await serviceClient
          .from('razorpay_orders')
          .select('order_id')
          .eq('razorpay_order_id', rzpOrderId)
          .maybeSingle();

        relatedOrderId =
          rzpOrdRow?.order_id ||
          (typeof notes.internal_order_id === 'string' ? notes.internal_order_id : null);
      }

      if (relatedOrderId && rzpPaymentId && payEntity) {
        const { data: paySettings } = await serviceClient
          .from('payment_settings')
          .select('capture_mode')
          .limit(1)
          .maybeSingle();

        let status = String(payEntity.status || '');
        if (
          eventType === 'payment.authorized' &&
          status === 'authorized' &&
          (paySettings?.capture_mode || 'automatic') === 'automatic'
        ) {
          const { data: ordRec } = await serviceClient
            .from('orders')
            .select('total_amount')
            .eq('id', relatedOrderId)
            .maybeSingle();
          const expectedPaise = Math.round(Number(ordRec?.total_amount || 0) * 100);
          if (
            expectedPaise > 0 &&
            Number(payEntity.amount) === expectedPaise &&
            String(payEntity.currency || '').toUpperCase() === 'INR'
          ) {
            const { keyId, keySecret } = getRazorpayCredentials();
            await razorpayFetch(`/payments/${encodeURIComponent(rzpPaymentId)}/capture`, {
              keyId,
              keySecret,
              method: 'POST',
              body: { amount: expectedPaise, currency: 'INR' },
            });
            status = 'captured';
          }
        }

        if (status === 'captured' || eventType === 'payment.captured' || eventType === 'order.paid') {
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
          relatedPaymentId = confirmRes?.payment_id || null;

          // Automatic refund per owner setting if duplicate/late expired capture couldn't be fulfilled
          if (
            confirmRes?.status === 'flagged' &&
            confirmRes?.auto_refund === true &&
            relatedPaymentId &&
            rzpPaymentId
          ) {
            const idemKey = `auto-refund-${eventId}`;
            const { keyId, keySecret } = getRazorpayCredentials();
            const refundAmt = Number(payEntity.amount || 0);
            if (refundAmt > 0) {
              const { data: recRef } = await serviceClient.rpc('record_refund_atomic', {
                p_payment_id: relatedPaymentId,
                p_amount_paise: refundAmt,
                p_reason: `Automatic refund: ${confirmRes.reason}`,
                p_method: 'razorpay',
                p_idempotency_key: idemKey,
                p_initial_status: 'pending',
              });
              if (recRef?.refund_id) {
                const rzpRef = await razorpayFetch<{ id: string }>(
                  `/payments/${encodeURIComponent(rzpPaymentId)}/refund`,
                  {
                    keyId,
                    keySecret,
                    method: 'POST',
                    body: { amount: refundAmt, notes: { reason: confirmRes.reason } },
                    extraHeaders: { 'X-Razorpay-Idempotency': idemKey },
                  },
                );
                await serviceClient
                  .from('refunds')
                  .update({ razorpay_refund_id: rzpRef.id })
                  .eq('id', recRef.refund_id);
              }
            }
          }
        } else {
          // Record non-downgrading authorized state when manual capture is active
          await serviceClient
            .from('payments')
            .update({ status: 'authorized', razorpay_payment_id: rzpPaymentId })
            .eq('order_id', relatedOrderId)
            .in('status', ['created', 'attempted', 'pending']);
        }
      }
    } else if (eventType === 'payment.failed' && payEntity) {
      const rzpOrderId = String(payEntity.order_id || '').trim();
      const rzpPaymentId = String(payEntity.id || '').trim();
      if (rzpOrderId) {
        const { data: rzpOrdRow } = await serviceClient
          .from('razorpay_orders')
          .select('order_id')
          .eq('razorpay_order_id', rzpOrderId)
          .maybeSingle();
        relatedOrderId = rzpOrdRow?.order_id || null;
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
      }
    } else if (
      (eventType === 'refund.created' || eventType === 'refund.processed' || eventType === 'refund.failed') &&
      refundEntity
    ) {
      const rzpRefundId = String(refundEntity.id || '').trim();
      const { data: existingRefund } = await serviceClient
        .from('refunds')
        .select('id, payment_id, order_id, status')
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
            failure_reason:
              nextStatus === 'failed'
                ? String(refundEntity.status || 'Razorpay refund failed')
                : null,
          })
          .eq('id', existingRefund.id);

        if (nextStatus === 'processed') {
          const { data: payRow } = await serviceClient
            .from('payments')
            .select('amount_paise')
            .eq('id', existingRefund.payment_id)
            .single();
          const { data: allProcessed } = await serviceClient
            .from('refunds')
            .select('amount_paise')
            .eq('payment_id', existingRefund.payment_id)
            .eq('status', 'processed');
          const sumRefundedPaise = (allProcessed ?? []).reduce(
            (s, r) => s + Number(r.amount_paise || 0),
            0,
          );
          const fullRefund = payRow && sumRefundedPaise >= Number(payRow.amount_paise);

          await serviceClient
            .from('payments')
            .update({ status: fullRefund ? 'refunded' : 'partially_refunded' })
            .eq('id', existingRefund.payment_id);

          await serviceClient
            .from('orders')
            .update({
              refunded_amount: Number((sumRefundedPaise / 100).toFixed(2)),
              payment_status: fullRefund ? 'refunded' : 'partially_refunded',
              refund_status: 'completed',
            })
            .eq('id', existingRefund.order_id);
        } else if (nextStatus === 'failed') {
          await serviceClient.from('payment_reconciliation_cases').insert({
            case_type: 'refund_failure',
            order_id: existingRefund.order_id,
            payment_id: existingRefund.payment_id,
            details: { razorpay_refund_id: rzpRefundId },
          });
        }
      }
    }

    await serviceClient
      .from('webhook_events')
      .update({
        processing_status: 'processed',
        related_order_id: relatedOrderId,
        related_payment_id: relatedPaymentId,
        processed_at: new Date().toISOString(),
      })
      .eq('id', insertedEvent.id);

    await serviceClient
      .from('payment_settings')
      .update({ last_webhook_verified_at: new Date().toISOString() })
      .not('id', 'is', null);

    return jsonResponse(200, { ok: true, eventId, status: 'processed' });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Webhook processing failed';
    console.error('[razorpay-webhook] Processing error:', errMsg);
    await serviceClient
      .from('webhook_events')
      .update({
        processing_status: 'failed',
        processing_error: errMsg,
        related_order_id: relatedOrderId,
        related_payment_id: relatedPaymentId,
      })
      .eq('id', insertedEvent.id);

    return jsonResponse(500, { error: 'WEBHOOK_PROCESSING_ERROR' });
  }
});
