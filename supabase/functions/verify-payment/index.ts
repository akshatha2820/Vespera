import {
  createServiceSupabaseClient,
  getAllowedOrigins,
  getRazorpayCredentials,
  jsonResponse,
  razorpayFetch,
  verifyCustomerOrGuestOrderOwnership,
  verifyRazorpayPaymentSignature,
} from '../_shared/edgeUtils.ts';

interface RazorpayPaymentEntity {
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
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const razorpayOrderId =
      typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId.trim() : '';
    const razorpayPaymentId =
      typeof body.razorpayPaymentId === 'string' ? body.razorpayPaymentId.trim() : '';
    const razorpaySignature =
      typeof body.razorpaySignature === 'string' ? body.razorpaySignature.trim() : '';
    const guestToken = typeof body.guestToken === 'string' ? body.guestToken.trim() : null;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonResponse(
        400,
        { error: 'INVALID_INPUT: orderId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.' },
        corsOrigin,
      );
    }

    const serviceClient = createServiceSupabaseClient();

    const { data: withinLimit } = await serviceClient.rpc('check_payment_rate_limit', {
      p_bucket: `verify-payment:${orderId}`,
      p_max_calls: 25,
      p_window_seconds: 60,
    });
    if (withinLimit === false) {
      return jsonResponse(429, { error: 'RATE_LIMITED: Too many verification requests.' }, corsOrigin);
    }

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
    const expectedPaise = Math.round(Number(order.total_amount || 0) * 100);

    const { keyId, keySecret } = getRazorpayCredentials();

    // 1. Verify Razorpay Checkout HMAC signature
    const sigValid = await verifyRazorpayPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      signature: razorpaySignature,
      secret: keySecret,
    });

    if (!sigValid) {
      await serviceClient.rpc('fail_or_cancel_online_payment_atomic', {
        p_order_id: orderId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_status: 'failed',
        p_error_code: 'SIGNATURE_MISMATCH',
        p_error_description: 'Razorpay payment signature verification failed.',
        p_release_reservation: false,
      });
      return jsonResponse(
        400,
        { error: 'SIGNATURE_MISMATCH: Payment signature verification failed.' },
        corsOrigin,
      );
    }

    // 2. Fetch authoritative payment state directly from Razorpay API
    let paymentEntity = await razorpayFetch<RazorpayPaymentEntity>(
      `/payments/${encodeURIComponent(razorpayPaymentId)}`,
      { keyId, keySecret },
    );

    if (paymentEntity.order_id !== razorpayOrderId) {
      await serviceClient.from('payment_reconciliation_cases').insert({
        case_type: 'order_mismatch',
        order_id: orderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        details: { gateway_order_id: paymentEntity.order_id },
      });
      return jsonResponse(
        400,
        { status: 'flagged', error: 'ORDER_MISMATCH: Razorpay payment does not belong to this order.' },
        corsOrigin,
      );
    }

    const { data: paySettings } = await serviceClient
      .from('payment_settings')
      .select('capture_mode')
      .limit(1)
      .maybeSingle();

    // Auto-capture only when amount & currency match stored order total
    if (
      paymentEntity.status === 'authorized' &&
      (paySettings?.capture_mode || 'automatic') === 'automatic' &&
      Number(paymentEntity.amount) === expectedPaise &&
      String(paymentEntity.currency || '').toUpperCase() === 'INR'
    ) {
      paymentEntity = await razorpayFetch<RazorpayPaymentEntity>(
        `/payments/${encodeURIComponent(razorpayPaymentId)}/capture`,
        {
          keyId,
          keySecret,
          method: 'POST',
          body: { amount: expectedPaise, currency: 'INR' },
        },
      );
    }

    const gatewayMethodDetail = {
      method: paymentEntity.method || null,
      bank: paymentEntity.bank || null,
      wallet: paymentEntity.wallet || null,
      vpa: paymentEntity.vpa || null,
    };

    if (paymentEntity.status === 'failed') {
      await serviceClient.rpc('fail_or_cancel_online_payment_atomic', {
        p_order_id: orderId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_status: 'failed',
        p_error_code: paymentEntity.error_code || 'GATEWAY_FAILED',
        p_error_description:
          paymentEntity.error_description || 'Payment failed at Razorpay gateway.',
        p_release_reservation: false,
      });
      return jsonResponse(
        200,
        {
          status: 'failed',
          orderId,
          orderNumber: order.order_number,
          reason: paymentEntity.error_description || 'Payment failed at bank/UPI.',
        },
        corsOrigin,
      );
    }

    if (paymentEntity.status !== 'captured') {
      // Authorized awaiting manual capture OR still processing at bank
      await serviceClient
        .from('payment_attempts')
        .update({
          status: paymentEntity.status === 'authorized' ? 'authorized' : 'attempted',
          razorpay_payment_id: razorpayPaymentId,
          method_type: paymentEntity.method || null,
        })
        .eq('order_id', orderId)
        .eq('razorpay_order_id', razorpayOrderId);

      return jsonResponse(
        200,
        {
          status: 'pending',
          orderId,
          orderNumber: order.order_number,
          gatewayStatus: paymentEntity.status,
        },
        corsOrigin,
      );
    }

    // 3. Run atomic server-side confirmation & deduction routine
    const { data: confirmResult, error: confirmErr } = await serviceClient.rpc(
      'confirm_online_payment_atomic',
      {
        p_order_id: orderId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_amount_paise: Number(paymentEntity.amount),
        p_currency: String(paymentEntity.currency || 'INR'),
        p_gateway_method: gatewayMethodDetail,
        p_fee_paise: Number(paymentEntity.fee || 0),
        p_tax_paise: Number(paymentEntity.tax || 0),
        p_caller_customer_id: ownership.callerCustomerId,
        p_caller_guest_token_hash: ownership.guestTokenHash,
        p_require_ownership_check: true,
      },
    );
    if (confirmErr) throw confirmErr;

    await serviceClient
      .from('payment_attempts')
      .update({
        status: 'paid',
        razorpay_payment_id: razorpayPaymentId,
        method_type: paymentEntity.method || null,
      })
      .eq('order_id', orderId)
      .eq('razorpay_order_id', razorpayOrderId);

    if (confirmResult?.status === 'confirmed') {
      await serviceClient.from('activity_logs').insert({
        action: 'online_payment_verified',
        resource_type: 'order',
        resource_id: orderId,
        metadata: {
          source: 'verify-payment',
          order_number: order.order_number,
          razorpay_payment_id: razorpayPaymentId,
          amount_paise: Number(paymentEntity.amount),
        },
      });
    }

    return jsonResponse(
      200,
      {
        status: confirmResult?.status || 'pending',
        orderId,
        orderNumber: order.order_number,
        paymentId: confirmResult?.payment_id || null,
        reason: confirmResult?.reason || null,
      },
      corsOrigin,
    );
  } catch (err) {
    console.error('[verify-payment] Error:', err instanceof Error ? err.message : err);
    return jsonResponse(
      500,
      {
        error: err instanceof Error ? err.message : 'Unable to verify Razorpay payment.',
      },
      corsOrigin,
    );
  }
});
