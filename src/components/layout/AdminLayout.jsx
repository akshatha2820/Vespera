import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  Boxes,
  CheckSquare,
  CreditCard,
  FolderTree,
  Image,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  Percent,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Badge, ThemeToggle } from '@/components/ui';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, resource: 'dashboard', end: true },
      { to: '/admin/notifications', label: 'Notifications', icon: Bell, resource: 'notifications' },
    ],
  },
  {
    label: 'Catalogue & Supply',
    items: [
      { to: '/admin/products', label: 'Products & Variants', icon: Package, resource: 'products' },
      { to: '/admin/categories', label: 'Categories & Scents', icon: FolderTree, resource: 'categories' },
      { to: '/admin/brand', label: 'Brand Profile', icon: Award, resource: 'website_settings' },
      { to: '/admin/suppliers', label: 'Suppliers & Receipts', icon: Warehouse, resource: 'suppliers' },
      { to: '/admin/inventory', label: 'Inventory & Stock', icon: Boxes, resource: 'inventory' },
    ],
  },
  {
    label: 'Commercial & Orders',
    items: [
      { to: '/admin/pricing', label: 'Pricing & MRP', icon: Tag, resource: 'pricing' },
      { to: '/admin/taxes', label: 'GST & Taxes', icon: ReceiptIndianRupee, resource: 'taxes' },
      { to: '/admin/coupons', label: 'Coupons & Credits', icon: Percent, resource: 'coupons' },
      { to: '/admin/orders', label: 'Orders & Invoices', icon: ShoppingBag, resource: 'orders' },
      { to: '/admin/payments', label: 'Payments & Refunds', icon: CreditCard, resource: 'payments' },
      { to: '/admin/customers', label: 'Customers', icon: Users, resource: 'customers' },
      { to: '/admin/support', label: 'Support Tickets', icon: LifeBuoy, resource: 'support' },
      { to: '/admin/reviews', label: 'Reviews', icon: Star, resource: 'products' },
    ],
  },
  {
    label: 'Content & Administration',
    items: [
      { to: '/admin/banners', label: 'Banners & Content', icon: Image, resource: 'banners' },
      { to: '/admin/shipping', label: 'Shipping Settings', icon: Truck, resource: 'shipping_settings' },
      { to: '/admin/settings', label: 'Store Settings', icon: Settings, resource: 'website_settings' },
      { to: '/admin/staff', label: 'Staff & Roles', icon: ShieldCheck, resource: 'staff' },
      { to: '/admin/tasks', label: 'Staff Tasks', icon: CheckSquare, resource: 'tasks' },
      { to: '/admin/activity-logs', label: 'Activity Logs', icon: Activity, resource: 'activity_logs' },
    ],
  },
];

export function AdminLayout() {
  const { user, staffRoleName, staffRole, can, signOut } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => can(item.resource, 'view')),
  })).filter((group) => group.items.length > 0);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-espresso-deep text-ivory">
      <div className="flex items-center justify-between border-b border-ivory/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-gold/20 text-gold font-serif text-xl font-bold">
            V
          </div>
          <div>
            <p className="font-serif text-xl font-semibold leading-none text-ivory">Vespera</p>
            <p className="text-[11px] uppercase tracking-widest text-sand mt-1">Admin Studio</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden rounded p-1.5 text-sand hover:bg-espresso"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Admin sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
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
                      'flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-espresso text-gold border-l-2 border-gold'
                        : 'text-champagne/85 hover:bg-espresso/60 hover:text-ivory',
                    ].join(' ')
                  }
                >
                  <NavIcon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-ivory/10 p-4 text-xs text-sand space-y-2">
        <div className="truncate font-medium text-ivory">{user?.email}</div>
        <Badge tone="gold">{staffRoleName ?? staffRole ?? 'Staff'}</Badge>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ivory flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-champagne">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-espresso-deep/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-lg">{sidebarContent}</aside>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-champagne bg-ivory-secondary/90 backdrop-blur px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-sm border border-sand bg-white text-espresso"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-semibold uppercase tracking-widest text-taupe hidden sm:inline">
              Vespera India · Operations Console
            </span>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle variant="console" />
            <Badge tone="neutral">{staffRoleName ?? staffRole ?? 'Staff'}</Badge>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-sand bg-white px-3 py-1.5 text-xs font-medium text-espresso hover:bg-champagne/40 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
