export function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (
    ['active', 'delivered', 'paid', 'approved', 'issued', 'published', 'processed', 'resolved'].includes(s)
  ) {
    return 'success';
  }
  if (
    [
      'pending',
      'pending_payment',
      'processing',
      'confirmed',
      'draft',
      'in_transit',
      'packed',
      'dispatched',
      'attempted',
      'authorized',
      'refund_pending',
      'partially_refunded',
      'received',
      'reviewed',
    ].includes(s)
  ) {
    return 'warning';
  }
  if (
    [
      'cancelled',
      'failed',
      'payment_failed',
      'rejected',
      'archived',
      'returned',
      'out_of_stock',
      'disputed',
      'open',
    ].includes(s)
  ) {
    return 'error';
  }
  return 'neutral';
}
