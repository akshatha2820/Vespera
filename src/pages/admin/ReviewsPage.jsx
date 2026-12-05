import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { supabase } from '@/lib/supabase';
import { logAdminAction } from '@/services/catalogueService';
import { formatDateTime } from '@/utils/format';
import { Badge, Button, DataTable, PageHeader, SectionCard, Select, statusTone } from '@/components/ui';

/**
 * Staff Moderation Page for Verified-Buyer Storefront Reviews (/admin/reviews).
 */
export function ReviewsPage() {
  const { user, can } = useAuth();
  const { pushToast } = useToast();
  const canModerate = can('products', 'approve');

  const [reviews, setReviews] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('product_reviews')
        .select(
          `
          id, product_id, customer_id, order_id, rating, longevity_rating, sillage_rating,
          note_accuracy_rating, title, body, status, is_verified_buyer, created_at,
          product:products(name, slug),
          customer:customers(full_name, email)
        `,
        )
        .order('created_at', { ascending: false });
      if (error) throw error;
      setReviews(data ?? []);
    } catch (err) {
      pushToast(err.message || 'Unable to load product reviews.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function moderate(reviewId, nextStatus) {
    if (!supabase) return;
    try {
      const { error } = await supabase
        .from('product_reviews')
        .update({
          status: nextStatus,
          moderated_by: user?.id ?? null,
          moderated_at: new Date().toISOString(),
        })
        .eq('id', reviewId);
      if (error) throw error;
      await logAdminAction(`review_${nextStatus}`, 'product_review', reviewId, { status: nextStatus });
      pushToast(`Review marked ${nextStatus}.`, 'success');
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update review status.', 'error');
    }
  }

  const filtered =
    statusFilter === 'all' ? reviews : reviews.filter((r) => r.status === statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Customer Reviews' }]}
        title="Verified Buyer Reviews Moderation"
        description="Approve, reject, or hide verified-buyer reviews submitted on the storefront."
      />

      <SectionCard
        title="Customer Impressions"
        actions={
          <div className="w-44">
            <Select
              aria-label="Filter by moderation status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="hidden">Hidden</option>
            </Select>
          </div>
        }
      >
        <DataTable
          loading={loading}
          rows={filtered}
          searchFields={['title', 'body']}
          emptyTitle="No customer reviews submitted"
          emptyDescription="Verified-buyer reviews appear here once delivered customers submit feedback."
          columns={[
            {
              key: 'product',
              header: 'Fragrance & Patron',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.product?.name || 'Product'}</p>
                  <p className="text-xs text-ink-muted">
                    {r.customer?.full_name || r.customer?.email || 'Verified Buyer'} ·{' '}
                    {formatDateTime(r.created_at)}
                  </p>
                </div>
              ),
            },
            {
              key: 'rating',
              header: 'Score',
              render: (r) => <span className="font-semibold tabular-nums">{r.rating} / 5</span>,
            },
            {
              key: 'body',
              header: 'Review',
              render: (r) => (
                <div className="max-w-md space-y-0.5">
                  {r.title && <p className="font-medium text-ink">{r.title}</p>}
                  <p className="text-xs text-ink-muted line-clamp-2">{r.body}</p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
            },
            {
              key: 'actions',
              header: 'Moderation',
              render: (r) =>
                canModerate && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.status !== 'approved' && (
                      <Button size="sm" onClick={() => void moderate(r.id, 'approved')}>
                        Approve
                      </Button>
                    )}
                    {r.status !== 'rejected' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void moderate(r.id, 'rejected')}
                      >
                        Reject
                      </Button>
                    )}
                    {r.status === 'approved' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void moderate(r.id, 'hidden')}
                      >
                        Hide
                      </Button>
                    )}
                  </div>
                ),
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
