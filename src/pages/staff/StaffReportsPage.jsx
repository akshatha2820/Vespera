import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  fetchAssignableStaffList,
  fetchStaffOperationalReport,
} from '@/services/staffService';
import { Button, Input, PageHeader, SectionCard, Select } from '@/components/ui';

export function StaffReportsPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetUserId, setTargetUserId] = useState('');
  const [staffList, setStaffList] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const canSelectTeam =
    isMasterAdmin || can('reports', 'export') || can('activity_logs_team', 'view');
  const canExport = isMasterAdmin || can('reports', 'export');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rep, staff] = await Promise.all([
        fetchStaffOperationalReport({
          fromDate: fromDate ? new Date(`${fromDate}T00:00:00Z`).toISOString() : null,
          toDate: toDate ? new Date(`${toDate}T23:59:59Z`).toISOString() : null,
          targetUserId: targetUserId || null,
        }),
        canSelectTeam ? fetchAssignableStaffList().catch(() => []) : Promise.resolve([]),
      ]);
      setReport(rep);
      setStaffList(staff);
    } catch (err) {
      const msg = mapStaffError(err);
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, targetUserId, canSelectTeam, pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleExportCsv() {
    if (!report) return;
    const rows = [
      ['Metric', 'Count', 'Period Start', 'Period End'],
      ['Order Transitions Handled', report.order_transitions_handled ?? 0, fromDate, toDate],
      ['Shipments Dispatched', report.shipments_dispatched ?? 0, fromDate, toDate],
      ['Inventory Movements Recorded', report.inventory_movements_recorded ?? 0, fromDate, toDate],
      ['Support Tickets Resolved', report.tickets_resolved ?? 0, fromDate, toDate],
      ['Tasks Completed', report.tasks_completed ?? 0, fromDate, toDate],
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vespera-ops-report-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const metrics = [
    { label: 'Order Transitions Handled', value: report?.order_transitions_handled ?? 0 },
    { label: 'Shipments Dispatched', value: report?.shipments_dispatched ?? 0 },
    { label: 'Inventory Movements', value: report?.inventory_movements_recorded ?? 0 },
    { label: 'Support Tickets Resolved', value: report?.tickets_resolved ?? 0 },
    { label: 'Tasks Completed', value: report?.tasks_completed ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Operational Reports' }]}
        title="Operational Performance Summary"
        description="Reconciles live order transitions, dispatches, stock movements, tickets, and completed tasks. Financial totals remain Master Admin only."
        actions={
          canExport && report && (
            <Button variant="secondary" onClick={handleExportCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
          )
        }
      />

      <SectionCard title="Filter Range">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          {canSelectTeam && (
            <Select
              label="Staff Member"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
            >
              <option value="">My Activity ({user?.email})</option>
              {staffList.map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.profile?.full_name || s.profile?.email} ({s.role?.name})
                </option>
              ))}
            </Select>
          )}
        </div>
      </SectionCard>

      {error ? (
        <div className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-4 text-xs text-semantic-error">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4" aria-busy="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 rounded-md border border-champagne bg-white animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-md border border-champagne bg-white p-5 shadow-xs space-y-2"
            >
              <p className="text-xs font-medium uppercase text-taupe">{m.label}</p>
              <p className="font-serif text-3xl font-semibold text-ink">{m.value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
