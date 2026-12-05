import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckSquare,
  LifeBuoy,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { mapStaffError } from '@/lib/rbac';
import { fetchStaffDashboardSummary } from '@/services/staffService';
import { Badge, Button, PageHeader, SectionCard } from '@/components/ui';

export function StaffDashboardPage() {
  const { staffContext, staffRoleName, can } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStaffDashboardSummary();
      setSummary(data);
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const cards = [
    can('orders', 'view') && {
      label: 'Pending Orders',
      value: summary?.pending_orders ?? 0,
      to: '/staff/orders',
      icon: ShoppingBag,
      tone: 'espresso',
    },
    can('orders', 'view') && {
      label: 'Assigned to Me',
      value: summary?.my_assigned_orders ?? 0,
      to: '/staff/orders',
      icon: ShoppingBag,
      tone: 'gold',
    },
    can('orders', 'view') && {
      label: 'Pending Requests',
      value: summary?.pending_requests ?? 0,
      to: '/staff/orders',
      icon: AlertTriangle,
      tone: summary?.pending_requests > 0 ? 'warning' : 'neutral',
    },
    can('inventory', 'view') && {
      label: 'Low Stock Variants',
      value: summary?.low_stock_variants ?? 0,
      to: '/staff/inventory',
      icon: Boxes,
      tone: summary?.low_stock_variants > 0 ? 'warning' : 'success',
    },
    can('inventory', 'view') && {
      label: 'Out of Stock',
      value: summary?.out_of_stock_variants ?? 0,
      to: '/staff/inventory',
      icon: Boxes,
      tone: summary?.out_of_stock_variants > 0 ? 'error' : 'success',
    },
    can('support', 'view') && {
      label: 'Open Support Tickets',
      value: summary?.open_tickets ?? 0,
      to: '/staff/support',
      icon: LifeBuoy,
      tone: summary?.open_tickets > 0 ? 'info' : 'neutral',
    },
    can('tasks', 'view') && {
      label: 'My Open Tasks',
      value: summary?.my_open_tasks ?? 0,
      to: '/staff/tasks',
      icon: CheckSquare,
      tone: 'espresso',
    },
    can('notifications', 'view') && {
      label: 'Unread Notifications',
      value: summary?.unread_notifications ?? 0,
      to: '/staff/notifications',
      icon: Bell,
      tone: summary?.unread_notifications > 0 ? 'warning' : 'neutral',
    },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal' }, { label: 'Dashboard' }]}
        title={`Welcome, ${staffContext?.full_name || 'Team Member'}`}
        description={`Role: ${staffRoleName || 'Operations Staff'} — showing only operational queues authorized by your PostgreSQL permissions.`}
      />

      {error ? (
        <div className="rounded-sm border border-semantic-error/40 bg-semantic-error/10 p-4 flex items-center justify-between text-xs text-semantic-error">
          <span>{error}</span>
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-md border border-champagne bg-white animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                to={card.to}
                className="group rounded-md border border-champagne bg-white p-5 shadow-xs hover:border-espresso transition-colors space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-taupe">
                    {card.label}
                  </span>
                  <Icon className="h-4 w-4 text-espresso" aria-hidden="true" />
                </div>
                <div className="flex items-end justify-between">
                  <p className="font-serif text-3xl font-semibold text-ink">{card.value}</p>
                  <Badge tone={card.tone}>Open</Badge>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <SectionCard
        title="Quick Operational Actions"
        subtitle="Navigate directly to your assigned queues. Financial analytics and system settings remain restricted to Master Admin."
      >
        <div className="flex flex-wrap gap-3">
          {can('orders', 'view') && (
            <Link
              to="/staff/orders"
              className="inline-flex items-center gap-2 rounded-sm border border-espresso px-4 py-2 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory transition-colors"
            >
              <span>Process Orders &amp; Shipments</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {can('inventory', 'view') && (
            <Link
              to="/staff/inventory"
              className="inline-flex items-center gap-2 rounded-sm border border-espresso px-4 py-2 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory transition-colors"
            >
              <span>Manage Stock &amp; Receipts</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {can('support', 'view') && (
            <Link
              to="/staff/support"
              className="inline-flex items-center gap-2 rounded-sm border border-espresso px-4 py-2 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory transition-colors"
            >
              <span>Open Support Queue</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {can('tasks', 'view') && (
            <Link
              to="/staff/tasks"
              className="inline-flex items-center gap-2 rounded-sm border border-espresso px-4 py-2 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory transition-colors"
            >
              <span>View Assigned Tasks</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <Link
            to="/staff/profile"
            className="inline-flex items-center gap-2 rounded-sm border border-champagne bg-ivory-secondary px-4 py-2 text-xs font-medium text-ink hover:border-espresso transition-colors"
          >
            <span>My Profile &amp; Permissions</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </SectionCard>
    </div>
  );
}
