import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { fetchDashboardOverview } from '@/services/operationsService';
import { formatDateTime, formatINR } from '@/utils/format';
import {
  Badge,
  Button,
  Input,
  PageHeader,
  SectionCard,
  StatCard,
  statusTone,
} from '@/components/ui';

export function DashboardPage() {
  const { isMasterAdmin } = useAuth();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardOverview({ fromDate, toDate, isMasterAdmin });
      setStats(data);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, isMasterAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin' }, { label: 'Dashboard' }]}
        title="Operations Dashboard"
        description="Live catalogue, stock, and order metrics directly from Supabase."
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-36">
              <Input
                label="From"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="w-36">
              <Input
                label="To"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            <Button variant="secondary" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-semantic-error/30 bg-white p-6 text-sm text-semantic-error space-y-3"
        >
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : loading && !stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-md bg-champagne/40" />
          ))}
        </div>
      ) : stats ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Catalogue Products"
              value={stats.productCounts.total}
              hint={`${stats.productCounts.active} active · ${stats.productCounts.draft} draft`}
              icon={Package}
            />
            <StatCard
              label="Stock Alerts"
              value={stats.stockCounts.lowStockCount + stats.stockCounts.outOfStockCount}
              hint={`${stats.stockCounts.outOfStockCount} out of stock · ${stats.stockCounts.lowStockCount} low stock`}
              icon={AlertTriangle}
            />
            <StatCard
              label="Orders (Non-Test)"
              value={stats.orderCounts.total}
              hint={`${stats.orderCounts.pending} pending · ${stats.orderCounts.completed} delivered`}
              icon={ShoppingBag}
            />
            <StatCard
              label="Customers"
              value={stats.customerCount}
              hint="Registered customer records"
              icon={Users}
            />
          </div>

          {isMasterAdmin && stats.financialSummary && (
            <SectionCard
              title="Master Admin Financial Summary"
              subtitle="Distinguishes gross order value, collected payments, and refunds (real orders only)."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  accent
                  label="Gross Order Value"
                  value={formatINR(stats.financialSummary.grossOrderValue)}
                  icon={IndianRupee}
                />
                <StatCard
                  accent
                  label="Collected Payments"
                  value={formatINR(stats.financialSummary.collectedPayments)}
                  icon={IndianRupee}
                />
                <StatCard
                  accent
                  label="Total Refunds"
                  value={formatINR(stats.financialSummary.totalRefunds)}
                  icon={IndianRupee}
                />
                <StatCard
                  accent
                  label="Average Order Value"
                  value={
                    stats.financialSummary.averageOrderValue !== null
                      ? formatINR(stats.financialSummary.averageOrderValue)
                      : 'No orders yet'
                  }
                  icon={Boxes}
                />
              </div>
            </SectionCard>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SectionCard title="Low & Out-of-Stock Variants">
              {stats.stockCounts.alerts.length === 0 ? (
                <p className="text-sm text-ink-muted py-4">
                  No active low-stock or out-of-stock variants.
                </p>
              ) : (
                <ul className="divide-y divide-champagne">
                  {stats.stockCounts.alerts.map((item) => (
                    <li
                      key={item.variant_id}
                      className="py-2.5 flex items-center justify-between text-sm"
                    >
                      <div>
                        <p className="font-medium text-ink">
                          {item.variant?.product?.name ?? 'Variant'} — {item.variant?.variant_name}
                        </p>
                        <p className="text-xs text-ink-muted">SKU: {item.variant?.sku}</p>
                      </div>
                      <Badge tone={item.available_stock <= 0 ? 'error' : 'warning'}>
                        {item.available_stock} left
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            <SectionCard title="Recent Orders">
              {stats.recentOrders.length === 0 ? (
                <p className="text-sm text-ink-muted py-4">No orders recorded yet.</p>
              ) : (
                <ul className="divide-y divide-champagne">
                  {stats.recentOrders.map((order) => (
                    <li
                      key={order.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <p className="font-medium text-ink">
                          {order.order_number}{' '}
                          {order.is_test_data && <Badge tone="info">Test Data</Badge>}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {order.customer_name_snapshot} · {formatDateTime(order.placed_at)}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-medium tabular-nums">
                          {formatINR(order.total_amount)}
                        </p>
                        <Badge tone={statusTone(order.order_status)}>{order.order_status}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>

          {isMasterAdmin && (
            <SectionCard title="Recent Administrative Activity">
              {stats.recentActivity.length === 0 ? (
                <p className="text-sm text-ink-muted py-4">No administrative actions logged yet.</p>
              ) : (
                <ul className="divide-y divide-champagne text-sm">
                  {stats.recentActivity.map((log) => (
                    <li key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <span className="font-medium text-ink">{log.action}</span>{' '}
                        <span className="text-ink-muted">on {log.resource_type}</span>
                        <p className="text-xs text-ink-muted">{log.actor_email ?? 'System'}</p>
                      </div>
                      <span className="text-xs text-ink-muted whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
        </>
      ) : null}
    </div>
  );
}
