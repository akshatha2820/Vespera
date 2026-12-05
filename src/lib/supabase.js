import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseKey.includes('your-public'),
);

const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const STORAGE_UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Bound every Supabase network request so half-open sockets after tab sleep
 * or network drops fail fast instead of leaving UI spinners stuck forever.
 */
async function fetchWithTimeout(input, init = {}) {
  if (typeof fetch !== 'function' || typeof AbortController === 'undefined') {
    return fetch(input, init);
  }

  const url = typeof input === 'string' ? input : input?.url || '';
  const timeoutMs = url.includes('/storage/v1/object')
    ? STORAGE_UPLOAD_TIMEOUT_MS
    : DEFAULT_FETCH_TIMEOUT_MS;

  const controller = new AbortController();
  const upstreamSignal = init?.signal;
  let onUpstreamAbort;
  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      controller.abort(upstreamSignal.reason);
    } else {
      onUpstreamAbort = () => controller.abort(upstreamSignal.reason);
      upstreamSignal.addEventListener('abort', onUpstreamAbort, { once: true });
    }
  }

  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Request timed out. Please retry.', 'TimeoutError'));
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new Error('Request timed out. Check your connection and retry.');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (upstreamSignal && onUpstreamAbort) {
      upstreamSignal.removeEventListener('abort', onUpstreamAbort);
    }
  }
}

/**
 * Browser Supabase client using ONLY the public publishable/anon key and user JWT.
 * Never place service-role keys or database passwords in frontend code.
 */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: fetchWithTimeout,
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env after running database_setup.sql.',
    );
  }
  return supabase;
}

/**
 * Isolated non-persisting client used when creating an auth user from Admin
 * without overwriting the active Admin session in localStorage.
 */
export function createEphemeralAuthClient() {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }
  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'vespera-ephemeral-staff-signup',
    },
    global: {
      fetch: fetchWithTimeout,
    },
  });
}

export function getStoragePublicUrl(bucket, path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (!supabase) return '';
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl ?? '';
}

export async function uploadStorageObject(bucket, path, file) {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: true,
  });
  if (error) throw error;
  return data.path;
}

export async function removeStorageObject(bucket, path) {
  if (!path) return;
  const client = requireSupabase();
  const { error } = await client.storage.from(bucket).remove([path]);
  if (error) throw error;
}
