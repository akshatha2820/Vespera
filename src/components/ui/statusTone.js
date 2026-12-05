export function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (['active', 'delivered', 'paid', 'approved', 'issued', 'published'].includes(s)) {
    return 'success';
  }
  if (
    ['pending', 'processing', 'confirmed', 'draft', 'in_transit', 'packed', 'dispatched'].includes(
      s,
    )
  ) {
    return 'warning';
  }
  if (['cancelled', 'failed', 'rejected', 'archived', 'returned', 'out_of_stock'].includes(s)) {
    return 'error';
  }
  return 'neutral';
}
