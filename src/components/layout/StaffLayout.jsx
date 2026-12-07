import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  CheckSquare,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBag,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { fetchStaffNotifications, touchStaffLastSeen } from '@/services/staffService';
import { Badge, ThemeToggle } from '@/components/ui';

const STAFF_NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/staff', label: 'Dashboard', icon: LayoutDashboard, end: true, always: true },
      { to: '/staff/tasks', label: 'Tasks', icon: CheckSquare, resource: 'tasks' },
      { to: '/staff/notifications', label: 'Notifications', icon: Bell, resource: 'notifications' },
      { to: '/staff/profile', label: 'My Profile', icon: User, always: true },
    ],
  },
  {
    label: 'Daily Operations',
    items: [
      { to: '/staff/orders', label: 'Orders & Shipments', icon: ShoppingBag, resource: 'orders' },
      { to: '/staff/inventory', label: 'Inventory & Stock', icon: Boxes, resource: 'inventory' },
      { to: '/staff/products', label: 'Products (Content)', icon: Package, resource: 'products' },
      { to: '/staff/customers', label: 'Customers', icon: Users, resource: 'customers' },
      { to: '/staff/support', label: 'Support Tickets', icon: LifeBuoy, resource: 'support' },
    ],
  },
  {
    label: 'Tracking & Summary',
    items: [
      {
        to: '/staff/activity',
        label: 'Activity History',
        icon: Activity,
        anyResource: ['activity_logs_own', 'activity_logs_team', 'activity_logs'],
      },
      { to: '/staff/reports', label: 'Operational Reports', icon: BarChart3, resource: 'reports' },
    ],
  },
];

export function StaffLayout() {
  const { user, staffContext, staffRoleName, isMasterAdmin, can, signOut } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadUnread = useCallback(async () => {
    if (!user?.id || !can('notifications', 'view')) {
      setUnreadCount(0);
      return;
    }
    try {
      const list = await fetchStaffNotifications(user.id);
      setUnreadCount(list.filter((n) => !n.is_read_by_me).length);
    } catch {
      // Ignore silent badge failures
    }
  }, [user?.id, can]);

  useEffect(() => {
    void touchStaffLastSeen('heartbeat').catch(() => null);
    void loadUnread();
  }, [loadUnread]);

  const visibleGroups = STAFF_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.always) return true;
      if (item.anyResource) return item.anyResource.some((r) => can(r, 'view'));
      return can(item.resource, 'view');
    }),
  })).filter((g) => g.items.length > 0);

  async function handleSignOut() {
    await touchStaffLastSeen('staff_sign_out').catch(() => null);
    await signOut();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-espresso-deep text-ivory">
      <div className="flex items-center justify-between border-b border-ivory/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-gold/20 text-gold font-serif text-xl font-bold">
            V
          </div>
          <div>
            <p className="font-serif text-xl font-semibold leading-none text-ivory">Vespera</p>
            <p className="text-[11px] uppercase tracking-widest text-sand mt-1">Staff Operations</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close staff navigation"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden rounded p-1.5 text-sand hover:bg-espresso"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Staff sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {visibleGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-widest text-taupe">
              {group.label}
            </p>
            {group.items.map((item) => {
              const NavIcon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    [
                      'flex items-center justify-between gap-2 rounded-sm px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-espresso text-gold border-l-2 border-gold'
                        : 'text-champagne/85 hover:bg-espresso/60 hover:text-ivory',
                    ].join(' ')
                  }
                >
                  <span className="flex items-center gap-3">
                    <NavIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.resource === 'notifications' && unreadCount > 0 && (
                    <span className="rounded-pill bg-gold px-2 py-0.5 text-[11px] font-semibold text-espresso-deep">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-ivory/10 p-4 space-y-3">
        <div className="space-y-1">
          <p className="truncate text-sm font-medium text-ivory">
            {staffContext?.full_name || user?.email}
          </p>
          <Badge tone="gold">{staffRoleName || 'Staff'}</Badge>
        </div>

        {(isMasterAdmin || can('panel_admin', 'view')) && (
          <Link
            to="/admin"
            className="flex w-full items-center justify-center gap-2 rounded-sm border border-gold/40 px-3 py-2 text-xs font-medium text-gold hover:bg-espresso transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Admin Studio</span>
          </Link>
        )}

        <p className="text-[11px] leading-snug text-sand/80">
          Work actions are logged for operational accountability.
        </p>

        <div className="flex items-center gap-2">
          <ThemeToggle variant="console" showLabel className="flex-1 justify-center" />
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="flex w-full items-center gap-2 rounded-sm border border-ivory/20 px-3 py-2 text-xs font-medium text-champagne hover:bg-espresso transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ivory flex">
      <a
        href="#staff-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-sm focus:bg-espresso focus:px-4 focus:py-2 focus:text-ivory"
      >
        Skip to main content
      </a>

      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-espresso-deep/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-champagne bg-white px-4 py-3">
          <button
            type="button"
            aria-label="Open staff menu"
            onClick={() => setMobileNavOpen(true)}
            className="rounded-sm p-1.5 text-espresso hover:bg-ivory-secondary"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-serif text-lg font-semibold text-ink">Vespera Staff</span>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="console" />
            <Badge tone="gold">{staffRoleName || 'Staff'}</Badge>
          </div>
        </header>

        <main id="staff-main" className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          <Outlet context={{ refreshNotificationsCount: loadUnread }} />
        </main>
      </div>
    </div>
  );
}
