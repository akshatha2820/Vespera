import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/hooks/useToast';
import { listActivityLogs } from '@/services/commerceService';
import { formatDateTime } from '@/utils/format';
import { DataTable, PageHeader, SectionCard } from '@/components/ui';

export function ActivityLogsPage() {
  const { pushToast } = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLogs(await listActivityLogs());
    } catch (err) {
      pushToast(err.message || 'Unable to load activity logs.', 'error');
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
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Activity Logs' }]}
        title="Administrative Activity Logs"
        description="Immutable audit log restricted to Master Admin. Passwords, OTPs, and payment secrets are never recorded."
      />

      <SectionCard>
        <DataTable
          loading={loading}
          rows={logs}
          searchFields={['actor_email', 'action', 'resource_type', 'resource_id']}
          emptyTitle="No activity logged yet"
          emptyDescription="Administrative mutations across catalogue, stock, roles, and settings appear here."
          columns={[
            { key: 'actor_email', header: 'Actor', render: (r) => r.actor_email || 'System' },
            { key: 'action', header: 'Action' },
            { key: 'resource_type', header: 'Resource' },
            {
              key: 'metadata',
              header: 'Metadata',
              render: (r) => (
                <code className="text-[11px] text-ink-muted">{JSON.stringify(r.metadata)}</code>
              ),
            },
            {
              key: 'created_at',
              header: 'Timestamp',
              render: (r) => formatDateTime(r.created_at),
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
