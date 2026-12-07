import {
  createEphemeralAuthClient,
  getStoragePublicUrl,
  requireSupabase,
  uploadStorageObject,
} from '@/lib/supabase';
import { buildAppUrl } from '@/lib/appUrl';
import { validateImageFile } from '@/utils/validation';
import { logAdminAction } from './catalogueService';

// ============================================================================
// ORDERS & INVOICES
// ============================================================================
export async function listOrders() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('orders')
    .select(
      `
      *,
      items:order_items(*),
      addresses:order_addresses(*),
      history:order_status_history(*),
      invoices:invoices(*)
    `,
    )
    .order('placed_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Validated Order & Shipment Update (Phase 6 Hardening):
 * Uses staff_update_order_status() + staff_upsert_shipment() RPCs so order status
 * transitions, payment safety locks, stock release on cancellation, and activity
 * logs are enforced strictly server-side instead of raw orders table updates.
 */
export async function updateOrderStatus(orderId, patch) {
  const client = requireSupabase();

  const { data: statusRes, error: statusErr } = await client.rpc('staff_update_order_status', {
    p_order_id: orderId,
    p_next_status: patch.order_status,
    p_next_fulfilment: patch.fulfilment_status || null,
    p_note: patch.note || '',
  });
  if (statusErr) throw statusErr;

  const carrier = String(patch.carrier_name || '').trim();
  const trackingNum = String(patch.tracking_number || '').trim();
  const trackingUrl = String(patch.tracking_url || '').trim();
  if (carrier || trackingNum || trackingUrl) {
    const { error: shipErr } = await client.rpc('staff_upsert_shipment', {
      p_order_id: orderId,
      p_carrier_name: carrier || 'Courier',
      p_tracking_number: trackingNum || null,
      p_tracking_url: trackingUrl || null,
      p_shipment_status:
        patch.order_status === 'delivered'
          ? 'delivered'
          : patch.order_status === 'shipped'
            ? 'dispatched'
            : patch.fulfilment_status === 'in_transit'
              ? 'in_transit'
              : 'pending',
      p_note: patch.note || '',
    });
    if (shipErr) throw shipErr;
  }

  return statusRes;
}

// ============================================================================
// CUSTOMERS
// ============================================================================
export async function listCustomers() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('customers')
    .select('*, addresses:customer_addresses(*)')
    .order('registered_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchCustomerLifetimeValue(customerId) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_customer_lifetime_value', {
    p_customer_id: customerId,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

// ============================================================================
// BRAND PROFILE, STORE & INVOICE SETTINGS, SHIPPING
// ============================================================================
export async function getBrandProfile() {
  const client = requireSupabase();
  const { data, error } = await client.from('brand_profiles').select('*').limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveBrandProfile(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('brand_profiles').update(payload).eq('id', payload.id).select().single()
    : await client.from('brand_profiles').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('brand_profile_updated', 'brand_profile', data.id, {
    brand_name: data.brand_name,
  });
  return data;
}

export async function uploadBrandAsset(file, kind = 'logo') {
  const errMsg = validateImageFile(file);
  if (errMsg) throw new Error(errMsg);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${kind}/${Date.now()}-${safeName}`;
  await uploadStorageObject('brand-assets', path, file);
  return { path, publicUrl: getStoragePublicUrl('brand-assets', path) };
}

function isMissingPhase5TableError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache');
}

export async function getStoreAndInvoiceSettings() {
  const client = requireSupabase();
  const [storeRes, invoiceRes, paymentRes, emailRes] = await Promise.all([
    client.from('store_settings').select('*').limit(1).maybeSingle(),
    client.from('invoice_settings').select('*').limit(1).maybeSingle(),
    client.from('payment_settings').select('*').limit(1).maybeSingle(),
    client.from('email_settings').select('*').limit(1).maybeSingle(),
  ]);
  if (storeRes.error) throw storeRes.error;
  if (invoiceRes.error) throw invoiceRes.error;

  const missingPayment = paymentRes.error && isMissingPhase5TableError(paymentRes.error);
  const missingEmail = emailRes.error && isMissingPhase5TableError(emailRes.error);
  if (paymentRes.error && !missingPayment) throw paymentRes.error;
  if (emailRes.error && !missingEmail) throw emailRes.error;

  return {
    storeSettings: storeRes.data,
    invoiceSettings: invoiceRes.data,
    paymentSettings: missingPayment ? null : paymentRes.data,
    emailSettings: missingEmail ? null : emailRes.data,
    phase5SettingsReady: !missingPayment && !missingEmail,
  };
}

export async function saveStoreSettings(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('store_settings').update(payload).eq('id', payload.id).select().single()
    : await client.from('store_settings').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('store_settings_updated', 'store_settings', data.id);
  return data;
}

export async function saveInvoiceSettings(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('invoice_settings').update(payload).eq('id', payload.id).select().single()
    : await client.from('invoice_settings').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('invoice_settings_updated', 'invoice_settings', data.id, {
    is_gst_confirmed: data.is_gst_confirmed,
    gst_registration_mode: data.gst_registration_mode,
  });
  return data;
}

export async function savePaymentSettings(payload) {
  const client = requireSupabase();
  // Strip any accidental secret fields so client code can NEVER persist key secrets or webhook secrets
  const clean = {
    gateway_mode: payload.gateway_mode === 'live' ? 'live' : 'test',
    razorpay_key_id: payload.razorpay_key_id?.trim() || null,
    online_payments_enabled: Boolean(payload.online_payments_enabled),
    enabled_methods: payload.enabled_methods || { upi: true, card: true, netbanking: true, wallet: true },
    capture_mode: payload.capture_mode === 'manual' ? 'manual' : 'automatic',
    reservation_window_minutes: Math.min(120, Math.max(5, Number(payload.reservation_window_minutes || 30))),
    late_payment_policy: payload.late_payment_policy === 'auto_refund' ? 'auto_refund' : 'manual_review',
    post_payment_order_status: payload.post_payment_order_status || 'confirmed',
  };
  const { data, error } = payload.id
    ? await client.from('payment_settings').update(clean).eq('id', payload.id).select().single()
    : await client.from('payment_settings').insert(clean).select().single();
  if (error) throw error;
  await logAdminAction('payment_settings_updated', 'payment_settings', data.id, {
    gateway_mode: data.gateway_mode,
    online_payments_enabled: data.online_payments_enabled,
    capture_mode: data.capture_mode,
  });
  return data;
}

export async function saveEmailSettings(payload) {
  const client = requireSupabase();
  const clean = {
    provider: ['mock', 'resend', 'smtp'].includes(payload.provider) ? payload.provider : 'mock',
    from_name: payload.from_name?.trim() || 'Vespera',
    from_address: payload.from_address?.trim() || null,
    reply_to_address: payload.reply_to_address?.trim() || null,
    enabled_events: payload.enabled_events || {},
  };
  const { data, error } = payload.id
    ? await client.from('email_settings').update(clean).eq('id', payload.id).select().single()
    : await client.from('email_settings').insert(clean).select().single();
  if (error) throw error;
  await logAdminAction('email_settings_updated', 'email_settings', data.id, {
    provider: data.provider,
    from_address: data.from_address,
  });
  return data;
}

export async function listShippingConfig() {
  const client = requireSupabase();
  const [zonesRes, rulesRes] = await Promise.all([
    client.from('shipping_zones').select('*').order('zone_name'),
    client.from('shipping_rules').select('*, zone:shipping_zones(zone_name)').order('rule_name'),
  ]);
  if (zonesRes.error) throw zonesRes.error;
  if (rulesRes.error) throw rulesRes.error;
  return { zones: zonesRes.data ?? [], rules: rulesRes.data ?? [] };
}

export async function saveShippingRule(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('shipping_rules').update(payload).eq('id', payload.id).select().single()
    : await client.from('shipping_rules').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('shipping_rule_saved', 'shipping_rule', data.id, {
    rule_name: data.rule_name,
  });
  return data;
}

export async function saveShippingZone(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('shipping_zones').update(payload).eq('id', payload.id).select().single()
    : await client.from('shipping_zones').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('shipping_zone_saved', 'shipping_zone', data.id, {
    zone_name: data.zone_name,
  });
  return data;
}

// ============================================================================
// BANNERS & CONTENT SECTIONS
// ============================================================================
export async function listBannersAndContent() {
  const client = requireSupabase();
  const [bannersRes, sectionsRes] = await Promise.all([
    client.from('homepage_banners').select('*').order('display_order'),
    client.from('content_sections').select('*').order('display_order'),
  ]);
  if (bannersRes.error) throw bannersRes.error;
  if (sectionsRes.error) throw sectionsRes.error;
  return { banners: bannersRes.data ?? [], sections: sectionsRes.data ?? [] };
}

export async function saveBanner(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('homepage_banners').update(payload).eq('id', payload.id).select().single()
    : await client.from('homepage_banners').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('banner_saved', 'homepage_banner', data.id, { title: data.title });
  return data;
}

export async function saveContentSection(payload) {
  const client = requireSupabase();
  const { data, error } = payload.id
    ? await client.from('content_sections').update(payload).eq('id', payload.id).select().single()
    : await client.from('content_sections').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('content_section_saved', 'content_section', data.id, {
    section_key: data.section_key,
  });
  return data;
}

export async function uploadBannerImage(file, slot = 'desktop') {
  const errMsg = validateImageFile(file);
  if (errMsg) throw new Error(errMsg);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `banners/${slot}-${Date.now()}-${safeName}`;
  await uploadStorageObject('campaign-images', path, file);
  return { path, publicUrl: getStoragePublicUrl('campaign-images', path) };
}

// ============================================================================
// STAFF, ROLES, NOTIFICATIONS & ACTIVITY LOGS
// ============================================================================
export async function listAdminRoles() {
  const client = requireSupabase();
  const { data, error } = await client.from('admin_roles').select('*').order('slug');
  if (error) throw error;
  return data ?? [];
}

export async function listStaffAndRoles() {
  const client = requireSupabase();
  const [staffOut, rolesOut, permsOut, rpOut] = await Promise.allSettled([
    client
      .from('user_roles')
      .select('*, profile:profiles!user_roles_user_id_fkey(*), role:admin_roles(*)')
      .order('assigned_at', { ascending: false }),
    client.from('admin_roles').select('*').order('slug'),
    client.from('permissions').select('*').order('resource'),
    client.from('role_permissions').select('*'),
  ]);

  const pickResult = (outcome, label) => {
    if (outcome.status === 'rejected') {
      return { data: null, error: outcome.reason ?? new Error(`Failed to load ${label}.`) };
    }
    if (outcome.value?.error) {
      return { data: null, error: outcome.value.error };
    }
    return { data: outcome.value?.data ?? [], error: null };
  };

  const staffRes = pickResult(staffOut, 'staff assignments');
  const rolesRes = pickResult(rolesOut, 'staff roles');
  const permsRes = pickResult(permsOut, 'permissions');
  const rpRes = pickResult(rpOut, 'role permissions');

  if (staffRes.error && rolesRes.error) {
    throw rolesRes.error || staffRes.error;
  }

  return {
    staff: staffRes.data ?? [],
    roles: rolesRes.data ?? [],
    permissions: permsRes.data ?? [],
    rolePermissions: rpRes.data ?? [],
    partialError:
      staffRes.error?.message ||
      rolesRes.error?.message ||
      permsRes.error?.message ||
      rpRes.error?.message ||
      null,
  };
}

export async function updateStaffRoleAssignment(userId, roleId, isActive) {
  const client = requireSupabase();
  const { error } = await client
    .from('user_roles')
    .update({ role_id: roleId, is_active: isActive })
    .eq('user_id', userId);
  if (error) throw error;
  await logAdminAction('staff_role_updated', 'user_role', userId, { roleId, isActive });
}

export async function linkExistingStaffAccount({
  email,
  fullName,
  phone = null,
  roleId,
  forceReset = true,
  confirmCustomerConversion = false,
  notes = null,
  overrides = [],
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('link_existing_auth_user_to_staff', {
    p_email: email,
    p_full_name: fullName,
    p_phone: phone || null,
    p_role_id: roleId,
    p_force_reset: forceReset,
    p_confirm_customer_conversion: confirmCustomerConversion,
    p_notes: notes || null,
    p_overrides: overrides,
  });
  if (error) throw error;
  return data;
}

export async function getStaffDetail(userId) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_staff_detail', { p_user_id: userId });
  if (error) throw error;
  return data;
}

export async function updateStaffProfileAdmin(userId, { fullName, phone = null }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('update_staff_profile_admin', {
    p_user_id: userId,
    p_full_name: fullName,
    p_phone: phone || null,
  });
  if (error) throw error;
  return data;
}

export async function changeStaffRole(userId, roleId) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('change_staff_role', {
    p_user_id: userId,
    p_role_id: roleId,
  });
  if (error) throw error;
  return data;
}

export async function setStaffActiveStatus(userId, isActive, reason = null) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('set_staff_active_status', {
    p_user_id: userId,
    p_is_active: isActive,
    p_reason: reason || null,
  });
  if (error) throw error;
  return data;
}

export async function setUserPermissionOverride({
  userId,
  resource,
  action,
  granted,
  expiresAt = null,
  reason,
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('set_user_permission_override', {
    p_user_id: userId,
    p_resource: resource,
    p_action: action,
    p_granted: granted,
    p_expires_at: expiresAt || null,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

export async function saveCustomAdminRole({
  roleId = null,
  slug = null,
  name,
  description = null,
  permissionIds = [],
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('save_custom_admin_role', {
    p_role_id: roleId,
    p_slug: slug,
    p_name: name,
    p_description: description,
    p_permission_ids: permissionIds,
  });
  if (error) throw error;
  return data;
}

export async function probeManageStaffHealth() {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  if (!baseUrl || baseUrl.includes('your-project-ref')) {
    return { deployed: false, status: 0 };
  }
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/functions/v1/manage-staff`, {
        method: 'OPTIONS',
        signal: controller?.signal,
      });
      return { deployed: res.status !== 404, status: res.status };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { deployed: false, status: 0 };
  }
}

function isManageStaffUnavailableError(err) {
  const raw = `${err?.code || ''} ${err?.message || ''}`;
  return /FunctionsFetchError|Failed to send a request|Failed to fetch|not deployed|404/i.test(raw);
}

async function invokeManageStaff(payload) {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('manage-staff', { body: payload });
  if (error) {
    let parsedErr = null;
    if (error?.context && typeof error.context.json === 'function') {
      parsedErr = await error.context.json().catch(() => null);
    }
    const statusCode = error?.context?.status;
    const rawCode =
      parsedErr?.code ||
      (statusCode === 404 ? 'FunctionsFetchError' : error.name) ||
      '';
    const codePrefix = rawCode ? `${rawCode}: ` : '';
    const msg =
      parsedErr?.error ||
      (statusCode === 404 ? 'manage-staff Edge Function not deployed (404)' : error.message) ||
      'manage-staff Edge Function call failed';
    const wrapped = new Error(`${codePrefix}${msg}`);
    wrapped.code = rawCode;
    throw wrapped;
  }
  if (data?.error) {
    const wrapped = new Error(`${data.code ? `${data.code}: ` : ''}${data.error}`);
    wrapped.code = data.code;
    throw wrapped;
  }
  return data;
}

export async function inviteStaffMember({
  email,
  fullName,
  phone = null,
  roleId,
  confirmCustomerConversion = false,
  notes = null,
  overrides = [],
}) {
  return invokeManageStaff({
    action: 'create_invite',
    email,
    fullName,
    phone: phone || null,
    roleId,
    confirmCustomerConversion,
    notes: notes || null,
    overrides,
    redirectTo: buildAppUrl('/auth/callback?next=/staff'),
  });
}

export async function createStaffWithTempPassword({
  email,
  fullName,
  phone = null,
  roleId,
  temporaryPassword = null,
  confirmCustomerConversion = false,
  notes = null,
  overrides = [],
}) {
  const redirectTo = buildAppUrl('/staff');
  try {
    return await invokeManageStaff({
      action: 'create_with_password',
      email,
      fullName,
      phone: phone || null,
      roleId,
      ...(temporaryPassword ? { temporaryPassword } : {}),
      confirmCustomerConversion,
      notes: notes || null,
      overrides,
      redirectTo,
    });
  } catch (err) {
    const isEdgeMissing = isManageStaffUnavailableError(err);
    if (!isEdgeMissing || !temporaryPassword) {
      throw err;
    }

    // Fallback when manage-staff Edge Function is not yet deployed:
    // 1) Pre-flight RBAC, anti-escalation & conflict checks before Auth mutation
    const client = requireSupabase();
    const cleanEmail = email.trim().toLowerCase();
    const { error: preErr } = await client.rpc('verify_staff_creation_preflight', {
      p_email: cleanEmail,
      p_role_id: roleId,
      p_confirm_customer_conversion: confirmCustomerConversion,
      p_overrides: overrides,
    });
    if (preErr) throw preErr;

    // 2) Sign up user via isolated non-persisting client (never touches Admin session)
    const ephemeral = createEphemeralAuthClient();
    const { data: signUpData, error: signUpErr } = await ephemeral.auth.signUp({
      email: cleanEmail,
      password: temporaryPassword,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: buildAppUrl('/auth/callback?next=/staff/login'),
      },
    });
    if (signUpErr) throw signUpErr;

    // Anti-enumeration returns empty identities when auth user already exists
    if (!signUpData?.user?.id || (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0)) {
      throw new Error(
        'AUTH_USER_EXISTS: An authentication account already exists for this email. Switch to "Link Existing Account".',
      );
    }

    // 3) Link profile + role + requires_password_reset = true via Admin RPC
    const staff = await linkExistingStaffAccount({
      email: cleanEmail,
      fullName: fullName.trim(),
      phone: phone || null,
      roleId,
      forceReset: true,
      confirmCustomerConversion,
      notes: notes || null,
      overrides,
    });

    return {
      ok: true,
      staff,
      temporary_password: temporaryPassword,
      email_sent: false,
      needs_email_confirm: !signUpData.session,
      edgeFallback: true,
    };
  }
}

export async function resendStaffInvite(userId) {
  const redirectTo = buildAppUrl('/auth/callback?next=/staff/login');
  try {
    return await invokeManageStaff({
      action: 'resend_invite',
      userId,
      redirectTo: buildAppUrl('/staff'),
    });
  } catch (err) {
    if (!isManageStaffUnavailableError(err)) throw err;
    const client = requireSupabase();
    const detail = await getStaffDetail(userId);
    const staffEmail = String(detail?.profile?.email || '').trim().toLowerCase();
    if (!staffEmail) throw err;

    const { error: resendErr } = await client.auth.resend({
      type: 'signup',
      email: staffEmail,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (!resendErr) {
      return { ok: true, email: staffEmail, edgeFallback: true };
    }
    const { error: resetErr } = await client.auth.resetPasswordForEmail(
      staffEmail,
      redirectTo ? { redirectTo } : undefined,
    );
    if (resetErr) throw resetErr;
    return { ok: true, email: staffEmail, edgeFallback: true };
  }
}

export async function resetStaffTempPassword(userId, mode = 'temp_password') {
  try {
    return await invokeManageStaff({
      action: 'reset_password',
      userId,
      mode,
    });
  } catch (err) {
    if (!isManageStaffUnavailableError(err)) throw err;
    const client = requireSupabase();
    const detail = await getStaffDetail(userId);
    const staffEmail = String(detail?.profile?.email || '').trim().toLowerCase();
    if (!staffEmail) throw err;

    const { error: markErr } = await client.rpc('mark_staff_password_reset_required', {
      p_user_id: userId,
      p_required: true,
    });
    if (markErr) throw markErr;
    await client.rpc('revoke_staff_sessions', { p_user_id: userId }).catch(() => null);

    const redirectTo = buildAppUrl('/auth/callback?next=/staff/login');
    const { error: resetErr } = await client.auth.resetPasswordForEmail(
      staffEmail,
      redirectTo ? { redirectTo } : undefined,
    );
    if (resetErr) throw resetErr;
    return { ok: true, mode: 'recovery_email', email: staffEmail, edgeFallback: true };
  }
}

export async function setStaffActiveWithRevoke(userId, isActive, reason = null) {
  try {
    return await invokeManageStaff({
      action: 'set_active',
      userId,
      isActive,
      reason: reason || null,
    });
  } catch (err) {
    // Fallback cleanly to SQL RPC + session revocation if Edge Function is not yet deployed
    if (isManageStaffUnavailableError(err)) {
      const client = requireSupabase();
      await setStaffActiveStatus(userId, isActive, reason);
      if (!isActive) {
        await client.rpc('revoke_staff_sessions', { p_user_id: userId }).catch(() => null);
      }
      return { ok: true, edgeFallback: true };
    }
    throw err;
  }
}

export async function forceSignOutStaff(userId) {
  try {
    return await invokeManageStaff({ action: 'force_sign_out', userId });
  } catch (err) {
    if (isManageStaffUnavailableError(err)) {
      const client = requireSupabase();
      const { data, error } = await client.rpc('revoke_staff_sessions', { p_user_id: userId });
      if (error) throw error;
      return { ok: true, sessions_revoked: data ?? 0, edgeFallback: true };
    }
    throw err;
  }
}

export async function deleteUnusedStaffMember(userId) {
  try {
    return await invokeManageStaff({
      action: 'delete_unused',
      userId,
      confirmDelete: true,
    });
  } catch (err) {
    if (isManageStaffUnavailableError(err)) {
      throw new Error(
        'EDGE_DELETE_REQUIRES_DEPLOY: Permanent deletion requires the manage-staff Edge Function. You can deactivate the account instead.',
      );
    }
    throw err;
  }
}

export async function listNotifications() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('admin_notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function markNotificationRead(id) {
  const client = requireSupabase();
  const { error } = await client
    .from('admin_notifications')
    .update({ is_read: true })
    .eq('id', id);
  if (error) throw error;
}

export async function listActivityLogs() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}
