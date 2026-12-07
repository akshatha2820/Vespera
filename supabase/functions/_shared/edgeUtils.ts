import { createClient } from 'npm:@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:4173',
];

function readEnv(name: string): string {
  try {
    if (typeof Deno !== 'undefined' && Deno.env) {
      return (Deno.env.get(name) ?? '').trim();
    }
  } catch {
    return '';
  }
  return '';
}

export function getAppOriginFromEnv(): string | null {
  const raw = readEnv('APP_URL');
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): Set<string> {
  const isProd = readEnv('APP_ENV').toLowerCase() === 'production';
  const allowLocal = !isProd || readEnv('ALLOW_LOCALHOST_ORIGINS') === 'true';
  const configured = readEnv('ALLOWED_ORIGINS')
    .split(',')
    .map((o) => {
      const trimmed = o.trim();
      if (!trimmed) return '';
      try {
        return new URL(trimmed).origin;
      } catch {
        return trimmed;
      }
    })
    .filter(Boolean);
  const canonicalAppOrigin = getAppOriginFromEnv();
  return new Set([
    ...(allowLocal ? DEFAULT_ALLOWED_ORIGINS : []),
    ...(canonicalAppOrigin ? [canonicalAppOrigin] : []),
    ...configured,
  ]);
}

export function buildCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin: string | null = null,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildCorsHeaders(origin),
  });
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = String(a || '').trim().toLowerCase();
  const normB = String(b || '').trim().toLowerCase();
  if (!normA || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  signature,
  secret,
}: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
  secret: string;
}): Promise<boolean> {
  if (!razorpayOrderId || !razorpayPaymentId || !signature || !secret) return false;
  const expected = await hmacSha256Hex(secret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return timingSafeEqualHex(expected, signature);
}

export async function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  secret,
}: {
  rawBody: string;
  signature: string;
  secret: string;
}): Promise<boolean> {
  if (!rawBody || !signature || !secret) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return timingSafeEqualHex(expected, signature);
}

export function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId = readEnv('RAZORPAY_KEY_ID');
  const keySecret = readEnv('RAZORPAY_KEY_SECRET');
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_NOT_CONFIGURED: Razorpay API credentials are not configured in Edge secrets.');
  }
  return { keyId, keySecret };
}

export async function razorpayFetch<T = Record<string, unknown>>(
  apiPath: string,
  {
    keyId,
    keySecret,
    method = 'GET',
    body = null,
    extraHeaders = {},
  }: {
    keyId: string;
    keySecret: string;
    method?: string;
    body?: Record<string, unknown> | null;
    extraHeaders?: Record<string, string>;
  },
): Promise<T> {
  const authHeader = `Basic ${btoa(`${keyId}:${keySecret}`)}`;
  const res = await fetch(`https://api.razorpay.com/v1${apiPath}`, {
    method,
    headers: {
      'Authorization': authHeader,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const desc =
      (data as { error?: { description?: string; code?: string } })?.error?.description ||
      (data as { message?: string })?.message ||
      `Razorpay API error (${res.status})`;
    const err = new Error(desc);
    (err as Error & { status?: number; rzpCode?: string }).status = res.status;
    (err as Error & { rzpCode?: string }).rzpCode = (
      data as { error?: { code?: string } }
    )?.error?.code;
    throw err;
  }
  return data as T;
}

export function createServiceSupabaseClient() {
  const supabaseUrl = readEnv('SUPABASE_URL');
  const serviceKey = readEnv('SUPABASE_SERVICE_ROLE_KEY') || readEnv('SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    throw new Error('SERVER_MISCONFIGURED: Missing Supabase runtime service credentials.');
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createCallerSupabaseClient(authHeader: string) {
  const supabaseUrl = readEnv('SUPABASE_URL');
  const anonKey =
    readEnv('SUPABASE_ANON_KEY') || readEnv('SUPABASE_PUBLISHABLE_KEY') || readEnv('ANON_KEY');
  if (!supabaseUrl || !anonKey) {
    throw new Error('SERVER_MISCONFIGURED: Missing Supabase client credentials.');
  }
  return createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyCustomerOrGuestOrderOwnership(
  serviceClient: ReturnType<typeof createServiceSupabaseClient>,
  {
    req,
    orderId,
    guestToken,
  }: {
    req: Request;
    orderId: string;
    guestToken?: string | null;
  },
): Promise<{
  ok: boolean;
  callerCustomerId: string | null;
  guestTokenHash: string | null;
  order: Record<string, unknown> | null;
  errorStatus?: number;
  errorCode?: string;
  errorMessage?: string;
}> {
  const { data: order, error: ordErr } = await serviceClient
    .from('orders')
    .select(
      'id, order_number, customer_id, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot, total_amount, order_status, payment_status, payment_method, reservation_expires_at, guest_token_hash',
    )
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !order) {
    return {
      ok: false,
      callerCustomerId: null,
      guestTokenHash: null,
      order: null,
      errorStatus: 404,
      errorCode: 'ORDER_NOT_FOUND',
      errorMessage: 'Order not found.',
    };
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const anonKey = readEnv('SUPABASE_ANON_KEY') || readEnv('ANON_KEY');
    if (token && token !== anonKey) {
      const { data: userRes } = await serviceClient.auth.getUser(token);
      const userId = userRes?.user?.id;
      if (userId) {
        const { data: customer } = await serviceClient
          .from('customers')
          .select('id')
          .eq('auth_user_id', userId)
          .maybeSingle();

        if (customer?.id && customer.id === order.customer_id) {
          return {
            ok: true,
            callerCustomerId: customer.id,
            guestTokenHash: null,
            order,
          };
        }
      }
    }
  }

  if (guestToken && typeof guestToken === 'string' && order.guest_token_hash) {
    const hashed = await sha256Hex(guestToken.trim());
    if (timingSafeEqualHex(hashed, String(order.guest_token_hash))) {
      return {
        ok: true,
        callerCustomerId: null,
        guestTokenHash: hashed,
        order,
      };
    }
  }

  return {
    ok: false,
    callerCustomerId: null,
    guestTokenHash: null,
    order: null,
    errorStatus: 403,
    errorCode: 'FORBIDDEN_OWNERSHIP',
    errorMessage: 'You do not have access to manage payment for this order.',
  };
}
