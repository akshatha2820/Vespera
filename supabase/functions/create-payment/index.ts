import {
  createServiceSupabaseClient,
  getAllowedOrigins,
  getAppOriginFromEnv,
  getRazorpayCredentials,
  jsonResponse,
  razorpayFetch,
  verifyCustomerOrGuestOrderOwnership,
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
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const guestToken = typeof body.guestToken === 'string' ? body.guestToken.trim() : null;
    const action = typeof body.action === 'string' ? body.action.trim() : 'create';
    const razorpayOrderIdHint =
      typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId.trim() : null;

    if (!orderId) {
      return jsonResponse(400, { error: 'INVALID_INPUT: orderId is required.' }, corsOrigin);
    }

    const serviceClient = createServiceSupabaseClient();

    const { data: withinLimit } = await serviceClient.rpc('check_payment_rate_limit', {
      p_bucket: `create-payment:${orderId}`,
      p_max_calls: 20,
      p_window_seconds: 60,
    });
    if (withinLimit === false) {
      return jsonResponse(
        429,
        { error: 'RATE_LIMITED: Too many payment attempts for this order. Please wait a moment.' },
        corsOrigin,
      );
    }

    // Lazily release expired payment reservations
    await serviceClient.rpc('release_expired_payment_reservations', { p_limit: 50 });

    const ownership = await verifyCustomerOrGuestOrderOwnership(serviceClient, {
      req,
      orderId,
      guestToken,
    });
    if (!ownership.ok || !ownership.order) {
      return jsonResponse(
        ownership.errorStatus ?? 403,
        { error: `${ownership.errorCode}: ${ownership.errorMessage}` },
        corsOrigin,
      );
    }

    const order = ownership.order;

    if (action === 'mark_cancelled') {
      await serviceClient.rpc('fail_or_cancel_online_payment_atomic', {
        p_order_id: orderId,
        p_razorpay_order_id: razorpayOrderIdHint,
        p_razorpay_payment_id: null,
        p_status: 'cancelled',
        p_error_code: 'CHECKOUT_DISMISSED',
        p_error_description: 'Customer closed Razorpay checkout before completing payment.',
        p_release_reservation: false,
      });
      return jsonResponse(200, { ok: true, status: 'cancelled' }, corsOrigin);
    }

    if (order.payment_method !== 'razorpay') {
      return jsonResponse(
        400,
        { error: 'INVALID_PAYMENT_METHOD: This order is configured for Cash on Delivery.' },
        corsOrigin,
      );
    }

    if (!['pending_payment', 'payment_failed'].includes(String(order.order_status))) {
      return jsonResponse(
        409,
        {
          error: `ORDER_NOT_PAYABLE: Order ${order.order_number} is currently ${order.order_status}.`,
        },
        corsOrigin,
      );
    }

    if (
      order.reservation_expires_at &&
      new Date(String(order.reservation_expires_at)).getTime() <= Date.now()
    ) {
      return jsonResponse(
        410,
        { error: 'RESERVATION_EXPIRED: Your payment reservation window has expired. Please place a new order.' },
        corsOrigin,
      );
    }

    const { data: paySettings } = await serviceClient
      .from('payment_settings')
      .select('online_payments_enabled, gateway_mode, razorpay_key_id')
      .limit(1)
      .maybeSingle();

    if (!paySettings?.online_payments_enabled) {
      return jsonResponse(
        503,
        { error: 'ONLINE_PAYMENTS_DISABLED: Online payment is currently unavailable.' },
        corsOrigin,
      );
    }

    const amountPaise = Math.round(Number(order.total_amount || 0) * 100);
    if (amountPaise <= 0) {
      return jsonResponse(
        400,
        { error: 'INVALID_AMOUNT: Order total must be positive for Razorpay checkout.' },
        corsOrigin,
      );
    }

    const { keyId, keySecret } = getRazorpayCredentials();

    // Ensure a payments parent row exists
    let { data: paymentRow } = await serviceClient
      .from('payments')
      .select('id, status')
      .eq('order_id', orderId)
      .eq('method', 'razorpay')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!paymentRow) {
      const { data: createdPay, error: payErr } = await serviceClient
        .from('payments')
        .insert({
          order_id: orderId,
          customer_id: order.customer_id || null,
          method: 'razorpay',
          status: 'created',
          amount_paise: amountPaise,
          currency: 'INR',
        })
        .select('id, status')
        .single();
      if (payErr) throw payErr;
      paymentRow = createdPay;
    }

    // Idempotent reuse of an existing open Razorpay order when amount is unchanged
    const { data: openRzpOrders } = await serviceClient
      .from('razorpay_orders')
      .select('id, razorpay_order_id, amount_paise, status')
      .eq('order_id', orderId)
      .eq('superseded', false)
      .in('status', ['created', 'attempted'])
      .order('created_at', { ascending: false });

    let razorpayOrderId: string | null = null;
    for (const existing of openRzpOrders ?? []) {
      if (Number(existing.amount_paise) === amountPaise && !razorpayOrderId) {
        razorpayOrderId = existing.razorpay_order_id;
      } else {
        await serviceClient
          .from('razorpay_orders')
          .update({ superseded: true, status: 'superseded' })
          .eq('id', existing.id);
      }
    }

    if (!razorpayOrderId) {
      const rzpOrder = await razorpayFetch<{ id: string }>('/orders', {
        keyId,
        keySecret,
        method: 'POST',
        body: {
          amount: amountPaise,
          currency: 'INR',
          receipt: String(order.order_number),
          notes: {
            internal_order_id: orderId,
            order_number: String(order.order_number),
          },
        },
      });

      razorpayOrderId = rzpOrder.id;

      const { error: rzpInsertErr } = await serviceClient.from('razorpay_orders').insert({
        order_id: orderId,
        razorpay_order_id: razorpayOrderId,
        amount_paise: amountPaise,
        currency: 'INR',
        receipt: String(order.order_number),
        status: 'created',
        superseded: false,
        expires_at: order.reservation_expires_at || null,
      });
      if (rzpInsertErr) throw rzpInsertErr;
    }

    // Record next attempt number
    const { data: maxAttemptRow } = await serviceClient
      .from('payment_attempts')
      .select('attempt_number')
      .eq('order_id', orderId)
      .order('attempt_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextAttempt = Number(maxAttemptRow?.attempt_number || 0) + 1;

    await serviceClient.from('payment_attempts').insert({
      payment_id: paymentRow.id,
      order_id: orderId,
      attempt_number: nextAttempt,
      razorpay_order_id: razorpayOrderId,
      status: 'attempted',
    });

    if (paymentRow.status === 'created' || paymentRow.status === 'failed') {
      await serviceClient
        .from('payments')
        .update({ status: 'attempted' })
        .eq('id', paymentRow.id)
        .in('status', ['created', 'failed', 'cancelled']);
    }

    const appOrigin = getAppOriginFromEnv();
    const callbackUrl = appOrigin
      ? `${appOrigin}/checkout?verify_order=${encodeURIComponent(orderId)}`
      : null;

    return jsonResponse(
      200,
      {
        orderId,
        orderNumber: order.order_number,
        razorpayOrderId,
        amountPaise,
        currency: 'INR',
        keyId: paySettings.razorpay_key_id || keyId,
        gatewayMode: paySettings.gateway_mode || 'test',
        reservationExpiresAt: order.reservation_expires_at,
        callbackUrl,
        prefill: {
          name: order.customer_name_snapshot || '',
          email: order.customer_email_snapshot || '',
          contact: order.customer_phone_snapshot || '',
        },
      },
      corsOrigin,
    );
  } catch (err) {
    console.error('[create-payment] Error:', err instanceof Error ? err.message : err);
    return jsonResponse(
      500,
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to initialize Razorpay payment session.',
      },
      corsOrigin,
    );
  }
});
