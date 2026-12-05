import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { listNotifications, markNotificationRead } from '@/services/commerceService';
import { formatDateTime } from '@/utils/format';
import { Badge, Button, DataTable, PageHeader, SectionCard } from '@/components/ui';

export function NotificationsPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listNotifications());
    } catch (err) {
      pushToast(err.message || 'Unable to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleMarkRead(id) {
    try {
      await markNotificationRead(id);
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update notification.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Notifications' }]}
        title="Operational Notifications"
        description="Low-stock alerts, order updates, and stock receipt notices."
      />

      <SectionCard>
        <DataTable
          loading={loading}
          rows={items}
          searchFields={['title', 'message', 'notification_type']}
          emptyTitle="All caught up"
          emptyDescription="No operational alerts have been generated yet."
          columns={[
            {
              key: 'notification_type',
              header: 'Type',
              render: (r) => <Badge tone="info">{r.notification_type.replace(/_/g, ' ')}</Badge>,
            },
            {
              key: 'title',
              header: 'Alert',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.title}</p>
                  <p className="text-xs text-ink-muted">{r.message}</p>
                </div>
              ),
            },
            {
              key: 'is_read',
              header: 'State',
              render: (r) => (
                <Badge tone={r.is_read ? 'neutral' : 'warning'}>
                  {r.is_read ? 'Read' : 'Unread'}
                </Badge>
              ),
            },
            {
              key: 'created_at',
              header: 'Created',
              render: (r) => formatDateTime(r.created_at),
            },
            {
              key: 'actions',
              header: 'Action',
              render: (r) =>
                !r.is_read && (
                  <Button variant="ghost" size="sm" onClick={() => void handleMarkRead(r.id)}>
                    <Check className="h-4 w-4" />
                    Mark Read
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
