import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  fetchStaffNotifications,
  markAllStaffNotificationsRead,
  markStaffNotificationRead,
} from '@/services/staffService';
import { formatDateTime } from '@/utils/format';
import { Badge, Button, PageHeader, SectionCard } from '@/components/ui';

function resolveResourceLink(type) {
  if (type === 'order') return '/staff/orders';
  if (type === 'staff_task') return '/staff/tasks';
  if (type === 'support_ticket') return '/staff/support';
  if (type === 'inventory' || type === 'stock_receipt') return '/staff/inventory';
  return null;
}

export function StaffNotificationsPage() {
  const { user, can } = useAuth();
  const { pushToast } = useToast();
  const outletCtx = useOutletContext();
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchStaffNotifications(user?.id);
      setItems(list);
      outletCtx?.refreshNotificationsCount?.();
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [user?.id, outletCtx]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleMarkRead(id) {
    try {
      await markStaffNotificationRead(id);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await markAllStaffNotificationsRead();
      pushToast('All notifications marked as read.', 'success');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setMarkingAll(false);
    }
  }

  const visible = items.filter((n) => (filter === 'unread' ? !n.is_read_by_me : true));
  const unreadCount = items.filter((n) => !n.is_read_by_me).length;

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Notifications' }]}
        title="Operational Notifications"
        description="Targeted alerts for your role and assigned items, tracked per staff member."
        actions={
          can('notifications', 'edit') && unreadCount > 0 && (
            <Button variant="secondary" loading={markingAll} onClick={() => void handleMarkAllRead()}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark All Read ({unreadCount})
            </Button>
          )
        }
      />

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={filter === 'all' ? 'primary' : 'secondary'}
          onClick={() => setFilter('all')}
        >
          All ({items.length})
        </Button>
        <Button
          size="sm"
          variant={filter === 'unread' ? 'primary' : 'secondary'}
          onClick={() => setFilter('unread')}
        >
          Unread ({unreadCount})
        </Button>
      </div>

      <SectionCard title="Alerts Feed">
        {loading ? (
          <div className="py-10 text-center text-sm text-ink-muted" aria-busy="true">
            Loading notifications…
          </div>
        ) : error ? (
          <div className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-4 text-xs text-semantic-error">
            {error}
          </div>
        ) : visible.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-sm text-ink-muted">
            <Bell className="mx-auto h-6 w-6 text-taupe" aria-hidden="true" />
            <p>{filter === 'unread' ? 'You are all caught up.' : 'No notifications yet.'}</p>
          </div>
        ) : (
          <div className="divide-y divide-champagne">
            {visible.map((n) => {
              const resourceLink = resolveResourceLink(n.related_resource_type);
              return (
                <div
                  key={n.id}
                  className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    n.is_read_by_me ? 'opacity-75' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.is_read_by_me && <Badge tone="warning">Unread</Badge>}
                      <Badge tone="neutral">{String(n.notification_type || '').replace(/_/g, ' ')}</Badge>
                      <span className="text-xs text-ink-muted">{formatDateTime(n.created_at)}</span>
                    </div>
                    <p className="font-medium text-sm text-ink">{n.title}</p>
                    <p className="text-xs text-ink-muted">{n.message}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {resourceLink && (
                      <Link
                        to={resourceLink}
                        className="rounded-sm border border-champagne px-3 py-1.5 text-xs font-medium text-espresso hover:border-espresso"
                      >
                        Open Item
                      </Link>
                    )}
                    {!n.is_read_by_me && can('notifications', 'edit') && (
                      <Button size="sm" variant="ghost" onClick={() => void handleMarkRead(n.id)}>
                        Mark Read
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
