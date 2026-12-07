import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LogOut, MapPin, Package, ShieldCheck, Star, User } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { canShowAdminSwitchButton, canShowStaffSwitchButton } from '@/lib/rbac';
import { CustomerProfileSchema } from '@/lib/schemas';
import { updateOwnCustomerProfile } from '@/services/storefrontService';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

const ACCOUNT_LINKS = [
  { to: '/account', label: 'Profile', icon: User, end: true },
  { to: '/account/addresses', label: 'Addresses', icon: MapPin },
  { to: '/account/orders', label: 'Orders', icon: Package },
  { to: '/account/reviews', label: 'My Reviews', icon: Star },
];

export function AccountLayout() {
  const { user, isStaff = false, isMasterAdmin = false, signOut } = useAuth();
  const showAdminSwitch = canShowAdminSwitchButton(user, isMasterAdmin);
  const showStaffSwitch = canShowStaffSwitchButton(user, isStaff, isMasterAdmin);

  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-12">
      <RouteMeta title="My Account" noindex />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-md border border-cream-300 bg-cream-50 p-5 space-y-4 shadow-sf-card">
            <div className="border-b border-cream-300 pb-3">
              <p className="text-xs uppercase tracking-[0.2em] text-sf-gold-700">Customer Account</p>
              <p className="mt-1 truncate text-sm font-medium text-sf-ink-900">{user?.email}</p>
            </div>
            <nav aria-label="Account navigation" className="space-y-1">
              {ACCOUNT_LINKS.map((item) => {
                const NavIcon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-forest-800 text-cream-50'
                          : 'text-sf-ink-600 hover:bg-cream-200/70 hover:text-sf-ink-900'
                      }`
                    }
                  >
                    <NavIcon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            {showAdminSwitch && (
              <NavLink
                to="/admin"
                className="flex w-full items-center justify-center gap-2 rounded-pill border border-sf-gold-500 bg-forest-800 px-3 py-2.5 text-xs font-medium text-cream-50 hover:bg-forest-600 transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-sf-gold-400" aria-hidden="true" />
                <span>Switch to Admin Panel</span>
              </NavLink>
            )}
            {showStaffSwitch && (
              <NavLink
                to="/staff"
                className="flex w-full items-center justify-center gap-2 rounded-pill border border-sf-gold-500 bg-forest-800 px-3 py-2.5 text-xs font-medium text-cream-50 hover:bg-forest-600 transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-sf-gold-400" aria-hidden="true" />
                <span>Switch to Staff Panel</span>
              </NavLink>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex w-full items-center gap-2 rounded-sm border border-cream-300 px-3 py-2 text-xs font-medium text-sf-ink-600 hover:bg-cream-200/70"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>
        <div className="lg:col-span-9">
          <Outlet />
        </div>
      </div>
    </section>
  );
}

export function AccountProfilePage() {
  const { user, customerProfile, setCustomerProfile, refreshCustomerProfile } = useAuth();
  const { pushToast } = useToast();
  const [fullName, setFullName] = useState(customerProfile?.full_name ?? '');
  const [phone, setPhone] = useState(customerProfile?.phone ?? '');
  const [gstin, setGstin] = useState(customerProfile?.gstin ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(customerProfile?.full_name ?? '');
    setPhone(customerProfile?.phone ?? '');
    setGstin(customerProfile?.gstin ?? '');
  }, [customerProfile]);

  async function handleSave(e) {
    e.preventDefault();
    const parsed = CustomerProfileSchema.safeParse({ full_name: fullName, phone, gstin });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check your profile fields.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateOwnCustomerProfile(parsed.data);
      setCustomerProfile(updated);
      pushToast('Profile updated.', 'success');
    } catch (err) {
      pushToast(err.message || 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Your Profile</h1>
        <p className="text-sm text-sf-ink-600">
          Signed in as <strong>{user?.email}</strong>
        </p>
      </div>

      {!customerProfile ? (
        <div className="rounded-sm border border-cream-300 bg-cream-100 p-4 text-sm text-sf-ink-600 space-y-3">
          <p>
            Customer profile linking activates automatically once Phase 2 SQL Sections 31–41 are
            executed in Supabase.
          </p>
          <StoreButton variant="outline" size="sm" onClick={() => void refreshCustomerProfile()}>
            Retry Profile Sync
          </StoreButton>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4 max-w-lg" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="profile-email" className="block text-sm font-medium text-sf-ink-900">
              Email (Verified)
            </label>
            <input
              id="profile-email"
              type="email"
              disabled
              value={customerProfile.email || user?.email || ''}
              className="h-[52px] w-full rounded-sm border border-cream-300 bg-cream-200/50 px-4 text-base text-sf-ink-600"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-sm font-medium text-sf-ink-900">
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-[52px] w-full rounded-sm border border-cream-300 bg-white px-4 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="profile-phone" className="block text-sm font-medium text-sf-ink-900">
              Mobile Number (India)
            </label>
            <input
              id="profile-phone"
              type="tel"
              inputMode="tel"
              placeholder="+91 9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-[52px] w-full rounded-sm border border-cream-300 bg-white px-4 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="profile-gstin" className="block text-sm font-medium text-sf-ink-900">
              Business GSTIN (optional)
            </label>
            <input
              id="profile-gstin"
              type="text"
              placeholder="29ABCDE1234F1Z5"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              className="h-[52px] w-full rounded-sm border border-cream-300 bg-white px-4 text-base text-sf-ink-900 focus:border-forest-800 focus:outline-none"
            />
          </div>
          <StoreButton type="submit" variant="primary" loading={saving}>
            Save Profile
          </StoreButton>
        </form>
      )}
    </div>
  );
}

export function AccountSectionPlaceholder({ title, description }) {
  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-2">
      <h1 className="font-serif text-3xl font-medium text-sf-ink-900">{title}</h1>
      <p className="text-sm text-sf-ink-600">{description}</p>
    </div>
  );
}
