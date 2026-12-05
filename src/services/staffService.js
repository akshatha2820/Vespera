import { requireSupabase } from '@/lib/supabase';
import { logAdminAction } from '@/services/catalogueService';

// ============================================================================
// M3: DASHBOARD, PROFILE & TARGETED NOTIFICATIONS
// ============================================================================
export async function fetchStaffDashboardSummary() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_staff_dashboard_summary');
  if (error) throw error;
  return data ?? {};
}

export async function updateOwnStaffProfile({ fullName, phone = null, notificationPreferences = null }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('update_own_staff_profile', {
    p_full_name: fullName,
    p_phone: phone || null,
    p_notification_preferences: notificationPreferences,
  });
  if (error) throw error;
  return data;
}

export async function touchStaffLastSeen(eventType = 'heartbeat') {
  const client = requireSupabase();
  const { data, error } = await client.rpc('touch_staff_last_seen', {
    p_event_type: eventType,
  });
  if (error) throw error;
  return data;
}

export async function fetchStaffNotifications(userId) {
  const client = requireSupabase();
  const [notifRes, readsRes] = await Promise.all([
    client
      .from('admin_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    userId
      ? client
          .from('staff_notification_reads')
          .select('notification_id, read_at')
          .eq('user_id', userId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (notifRes.error) throw notifRes.error;
  if (readsRes.error) throw readsRes.error;

  const readMap = new Map((readsRes.data ?? []).map((r) => [r.notification_id, r.read_at]));
  return (notifRes.data ?? []).map((n) => ({
    ...n,
    is_read_by_me: Boolean(n.is_read || readMap.has(n.id)),
    read_at_by_me: readMap.get(n.id) ?? null,
  }));
}

export async function markStaffNotificationRead(notificationId) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('mark_staff_notification_read', {
    p_notification_id: notificationId,
  });
  if (error) throw error;
  return data;
}

export async function markAllStaffNotificationsRead() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('mark_all_staff_notifications_read');
  if (error) throw error;
  return data;
}

// ============================================================================
// M4: STAFF ORDERS QUEUE, VALIDATED TRANSITIONS, SHIPMENTS, COD & RETURNS
// ============================================================================
export async function fetchStaffOrdersQueue({
  status = 'all',
  search = '',
  limit = 40,
  offset = 0,
} = {}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_staff_orders_queue', {
    p_status: status === 'all' ? null : status,
    p_search: search?.trim() || null,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function fetchStaffOrderDetail(orderId) {
  const client = requireSupabase();
  const [ordRes, itemsRes, addrRes, histRes, shipRes, transRes] = await Promise.all([
    client.from('orders').select('*').eq('id', orderId).single(),
    client.from('order_items').select('*').eq('order_id', orderId),
    client.from('order_addresses').select('*').eq('order_id', orderId),
    client
      .from('order_status_history')
      .select('*')
      .eq('order_id', orderId)
      .order('changed_at', { ascending: false }),
    client
      .from('shipments')
      .select('*, history:shipment_status_history(*)')
      .eq('order_id', orderId)
      .maybeSingle(),
    client.from('order_status_transitions').select('*').eq('is_active', true),
  ]);

  if (ordRes.error) throw ordRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (addrRes.error) throw addrRes.error;
  if (histRes.error) throw histRes.error;
  if (shipRes.error) throw shipRes.error;

  return {
    order: ordRes.data,
    items: itemsRes.data ?? [],
    addresses: addrRes.data ?? [],
    history: histRes.data ?? [],
    shipment: shipRes.data ?? null,
    transitions: transRes.data ?? [],
  };
}

export async function fetchAssignableStaffList() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('user_roles')
    .select('user_id, is_active, profile:profiles!user_roles_user_id_fkey(id, full_name, email, is_active), role:admin_roles(slug, name)')
    .eq('is_active', true);
  if (error) throw error;
  return (data ?? []).filter((r) => r.profile?.is_active !== false);
}

export async function updateStaffOrderStatus({
  orderId,
  nextStatus,
  nextFulfilment = null,
  note = '',
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_update_order_status', {
    p_order_id: orderId,
    p_next_status: nextStatus,
    p_next_fulfilment: nextFulfilment || null,
    p_note: note || '',
  });
  if (error) throw error;
  return data;
}

export async function assignStaffOrder({ orderId, assigneeId = null }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_assign_order', {
    p_order_id: orderId,
    p_assignee_id: assigneeId || null,
  });
  if (error) throw error;
  return data;
}

export async function markOrderCodCollected({ orderId, amount, note = '' }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_mark_cod_collected', {
    p_order_id: orderId,
    p_amount: Number(amount),
    p_note: note || '',
  });
  if (error) throw error;
  return data;
}

export async function upsertOrderShipment({
  orderId,
  carrierName,
  trackingNumber = '',
  trackingUrl = '',
  shipmentStatus = 'pending',
  note = '',
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_upsert_shipment', {
    p_order_id: orderId,
    p_carrier_name: carrierName,
    p_tracking_number: trackingNumber || null,
    p_tracking_url: trackingUrl || null,
    p_shipment_status: shipmentStatus,
    p_note: note || '',
  });
  if (error) throw error;
  return data;
}

export async function reviewOrderRequest({
  orderId,
  actionKind,
  reviewStatus,
  refundStatus = 'not_applicable',
  note = '',
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_review_order_request', {
    p_order_id: orderId,
    p_action_kind: actionKind,
    p_review_status: reviewStatus,
    p_refund_status: refundStatus,
    p_note: note || '',
  });
  if (error) throw error;
  return data;
}

// ============================================================================
// M5: STAFF INVENTORY, ATOMIC STOCK RECEIPTS & GUARDED PRODUCT CONTENT
// ============================================================================
export async function fetchStaffInventory() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_staff_inventory_list');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function fetchStaffStockReceipts() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('stock_receipts')
    .select('*')
    .order('received_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

export async function processStaffStockReceipt({
  receiptNumber,
  supplierId = null,
  items = [],
  notes = null,
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('process_stock_receipt', {
    p_receipt_number: receiptNumber,
    p_supplier_id: supplierId || null,
    p_items: items,
    p_notes: notes || null,
  });
  if (error) throw error;
  return data;
}

export async function updateStaffInventoryThreshold(variantId, threshold) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('update_inventory_threshold', {
    p_variant_id: variantId,
    p_threshold: Number(threshold),
  });
  if (error) throw error;
  return data;
}

export async function updateStaffProductContent(productId, contentFields) {
  const client = requireSupabase();
  // Explicitly update ONLY non-pricing, non-publish content fields (server trigger also enforces this)
  const payload = {
    name: contentFields.name,
    subtitle: contentFields.subtitle || null,
    description: contentFields.description || null,
    ingredients_info: contentFields.ingredients_info || null,
    usage_info: contentFields.usage_info || null,
    seo_title: contentFields.seo_title || null,
    seo_description: contentFields.seo_description || null,
  };
  const { data, error } = await client
    .from('products')
    .update(payload)
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('staff_product_content_updated', 'product', productId, { name: data.name });
  return data;
}

// ============================================================================
// M6: TIERED CUSTOMERS, LOGGED PII REVEAL, INTERNAL NOTES & SUPPORT TICKETS
// ============================================================================
export async function fetchStaffCustomerDirectory({ search = '', limit = 40, offset = 0 } = {}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_staff_customer_directory', {
    p_search: search?.trim() || null,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function revealStaffCustomerContact({ customerId, reason }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('reveal_customer_contact', {
    p_customer_id: customerId,
    p_reason: reason?.trim() || 'Customer support verification',
  });
  if (error) throw error;
  return data;
}

export async function fetchCustomerInternalNotes(customerId) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('customer_internal_notes')
    .select('*, author:profiles!customer_internal_notes_author_user_id_fkey(full_name, email)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function addCustomerInternalNote(customerId, authorUserId, note) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('customer_internal_notes')
    .insert({ customer_id: customerId, author_user_id: authorUserId, note: note.trim() })
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('customer_note_added', 'customer', customerId, {});
  return data;
}

export async function fetchSupportTickets() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('support_tickets')
    .select(
      '*, customer:customers(id, full_name), order:orders(id, order_number), assignee:profiles!support_tickets_assigned_to_fkey(id, full_name, email)',
    )
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function createSupportTicket({
  createdBy,
  customerId = null,
  orderId = null,
  channel = 'phone',
  category = 'order_inquiry',
  priority = 'medium',
  subject,
  description,
  assignedTo = null,
}) {
  const client = requireSupabase();
  const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
  const { data, error } = await client
    .from('support_tickets')
    .insert({
      ticket_number: ticketNumber,
      customer_id: customerId || null,
      order_id: orderId || null,
      channel,
      category,
      priority,
      subject: subject.trim(),
      description: description.trim(),
      assigned_to: assignedTo || null,
      created_by: createdBy,
    })
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('support_ticket_created', 'support_ticket', data.id, {
    ticket_number: data.ticket_number,
    priority,
  });
  return data;
}

export async function updateSupportTicket(ticketId, updates) {
  const client = requireSupabase();
  const patch = { ...updates };
  if ((patch.status === 'resolved' || patch.status === 'closed') && !patch.resolved_at) {
    patch.resolved_at = new Date().toISOString();
  }
  const { data, error } = await client
    .from('support_tickets')
    .update(patch)
    .eq('id', ticketId)
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('support_ticket_updated', 'support_ticket', ticketId, {
    status: data.status,
    assigned_to: data.assigned_to,
  });
  return data;
}

export async function fetchSupportTicketMessages(ticketId) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('support_ticket_messages')
    .select('*, author:profiles!support_ticket_messages_author_user_id_fkey(full_name, email)')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function addSupportTicketMessage({
  ticketId,
  authorUserId,
  body,
  isInternalNote = true,
}) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('support_ticket_messages')
    .insert({
      ticket_id: ticketId,
      author_user_id: authorUserId,
      body: body.trim(),
      is_internal_note: Boolean(isInternalNote),
    })
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('support_ticket_replied', 'support_ticket', ticketId, {
    is_internal_note: Boolean(isInternalNote),
  });
  return data;
}

// ============================================================================
// M7: TASKS, STAFF ACTIVITY HISTORY & OPERATIONAL REPORTS
// ============================================================================
export async function fetchStaffTasks() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('staff_tasks')
    .select('*, assignee:profiles!staff_tasks_assigned_to_fkey(id, full_name, email), creator:profiles!staff_tasks_created_by_fkey(id, full_name, email)')
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function createStaffTask({
  createdBy,
  title,
  description = '',
  taskType = 'general',
  priority = 'medium',
  assignedTo = null,
  dueAt = null,
}) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('staff_tasks')
    .insert({
      title: title.trim(),
      description: description?.trim() || null,
      task_type: taskType,
      priority,
      assigned_to: assignedTo || null,
      created_by: createdBy,
      due_at: dueAt || null,
    })
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('staff_task_created', 'staff_task', data.id, {
    task_type: taskType,
    priority,
    assigned_to: assignedTo,
  });
  return data;
}

export async function updateStaffTask(taskId, updates) {
  const client = requireSupabase();
  const patch = { ...updates };
  if (patch.status === 'done' && !patch.completed_at) {
    patch.completed_at = new Date().toISOString();
  }
  const { data, error } = await client
    .from('staff_tasks')
    .update(patch)
    .eq('id', taskId)
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('staff_task_updated', 'staff_task', taskId, {
    status: data.status,
  });
  return data;
}

export async function fetchStaffActivityLogs() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(150);
  if (error) throw error;
  return data ?? [];
}

export async function fetchStaffOperationalReport({
  fromDate = null,
  toDate = null,
  targetUserId = null,
} = {}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_staff_operational_report', {
    p_from: fromDate || undefined,
    p_to: toDate || undefined,
    p_target_user_id: targetUserId || null,
  });
  if (error) throw error;
  return data ?? {};
}
