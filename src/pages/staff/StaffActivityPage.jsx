import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import { fetchStaffActivityLogs } from '@/services/staffService';
import { formatDateTime } from '@/utils/format';
import { Badge, DataTable, PageHeader, SectionCard } from '@/components/ui';

export function StaffActivityPage() {
  const { pushToast } = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchStaffActivityLogs();
      setLogs(rows);
    } catch (err) {
      const msg = mapStaffError(err);
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Activity History' }]}
        title="Staff Work & Audit History"
        description="Immutable work history scoped strictly by your PostgreSQL activity-log permissions."
      />

      <SectionCard title="Recorded Operations">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={logs}
          rowKey={(r) => r.id}
          searchFields={[(r) => r.action, (r) => r.resource_type, (r) => r.actor_email]}
          emptyTitle="No activity recorded yet"
          emptyDescription="Work actions such as order status changes, shipments, and stock updates appear here."
          columns={[
            {
              key: 'at',
              header: 'Timestamp',
              render: (r) => <span className="text-xs text-ink-muted">{formatDateTime(r.created_at)}</span>,
            },
            {
              key: 'actor',
              header: 'Actor',
              render: (r) => <span className="text-xs text-ink">{r.actor_email || 'System'}</span>,
            },
            {
              key: 'action',
              header: 'Action',
              render: (r) => <Badge tone="neutral">{String(r.action).replace(/_/g, ' ')}</Badge>,
            },
            {
              key: 'resource',
              header: 'Resource',
              render: (r) => <span className="text-xs text-ink-muted">{r.resource_type}</span>,
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
