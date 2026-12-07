import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useCart } from '@/hooks/useCart';
import { useWishlist } from '@/hooks/useWishlist';
import { getStoragePublicUrl } from '@/lib/supabase';
import { canShowAdminSwitchButton, canShowStaffSwitchButton } from '@/lib/rbac';
import { formatPrice, getPriceRangeSummary } from '@/utils/price';
import { NewsletterSchema } from '@/lib/schemas';
import { fetchPublicCatalogue, subscribeNewsletter } from '@/services/storefrontService';
import { ArchFrame } from './ArchFrame';
import { MiniCartDrawer } from './MiniCartDrawer';
import { SearchOverlay } from './SearchOverlay';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export function StoreLayout() {
  const { user, isStaff = false, isMasterAdmin = false } = useAuth();
  const showAdminSwitch = canShowAdminSwitchButton(user, isMasterAdmin);
  const showStaffSwitch = canShowStaffSwitchButton(user, isStaff, isMasterAdmin);
  const { brand, store, shippingRules, categories, scentFamilies } = useStoreConfig();
  const { totalCount, announcement, setDrawerOpen } = useCart();
  const { count: wishlistCount } = useWishlist();

  const [scrolled, setScrolled] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopExpanded, setMobileShopExpanded] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const megaMenuCloseTimerRef = useRef(null);
  const headerRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const openMegaMenu = () => {
    if (megaMenuCloseTimerRef.current) {
      clearTimeout(megaMenuCloseTimerRef.current);
      megaMenuCloseTimerRef.current = null;
    }
    setMegaMenuOpen(true);
  };

  const scheduleCloseMegaMenu = () => {
    if (megaMenuCloseTimerRef.current) {
      clearTimeout(megaMenuCloseTimerRef.current);
    }
    megaMenuCloseTimerRef.current = setTimeout(() => {
      setMegaMenuOpen(false);
      megaMenuCloseTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (megaMenuCloseTimerRef.current) {
        clearTimeout(megaMenuCloseTimerRef.current);
      }
    };
  }, []);
  const [featuredItem, setFeaturedItem] = useState(null);

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterConsent, setNewsletterConsent] = useState(true);
  const [newsletterStatus, setNewsletterStatus] = useState(null);
  const [submittingNewsletter, setSubmittingNewsletter] = useState(false);

  useEffect(() => {
    void fetchPublicCatalogue()
      .then((list) => {
        const feat = list.find((p) => p.is_featured) ?? list[0] ?? null;
        setFeaturedItem(feat);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen && !megaMenuOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setMegaMenuOpen(false);
      }
    };
    const onPointerDown = (e) => {
      if (megaMenuOpen && headerRef.current && !headerRef.current.contains(e.target)) {
        setMegaMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [mobileMenuOpen, megaMenuOpen]);

  const activeThreshold = shippingRules.find((r) => r.free_shipping_threshold != null)
    ?.free_shipping_threshold;

  const announcementMessage =
    store.announcement_text ||
    (activeThreshold != null
      ? `Complimentary Pan-India shipping on orders above ${formatPrice(activeThreshold)}`
      : null);

  async function handleNewsletterSubmit(e) {
    e.preventDefault();
    setNewsletterStatus(null);
    const parsed = NewsletterSchema.safeParse({
      email: newsletterEmail,
      consent: newsletterConsent,
    });
    if (!parsed.success) {
      setNewsletterStatus({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Enter a valid email address.',
      });
      return;
    }
    setSubmittingNewsletter(true);
    try {
      const res = await subscribeNewsletter(parsed.data.email, parsed.data.consent);
      setNewsletterStatus({ ok: Boolean(res?.ok), message: res?.message });
      if (res?.ok) setNewsletterEmail('');
    } catch (err) {
      setNewsletterStatus({
        ok: false,
        message: err.message || 'Unable to subscribe right now.',
      });
    } finally {
      setSubmittingNewsletter(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-cream-100 text-sf-ink-900">
      <a
        href="#store-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-forest-800 focus:px-5 focus:py-2.5 focus:text-sm focus:text-cream-50"
      >
        Skip to main content
      </a>

      {/* Announcement Bar (only rendered when real settings data exists) */}
      {!bannerDismissed && announcementMessage && (
        <div className="relative bg-forest-800 text-cream-100 text-xs sm:text-[13px] py-2 px-10 text-center">
          <p className="truncate font-normal tracking-wide">{announcementMessage}</p>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={() => setBannerDismissed(true)}
            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-cream-100/80 hover:text-cream-50"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Header */}
      <header
        ref={headerRef}
        className={[
          'sticky top-0 z-40 transition-all duration-300',
          scrolled
            ? 'h-16 md:h-[68px] bg-cream-100/90 backdrop-blur-md border-b border-cream-300 shadow-sm'
            : 'h-16 md:h-[84px] bg-cream-100/70 backdrop-blur-sm',
        ].join(' ')}
      >
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-5 md:px-8 xl:px-16">
          {/* Mobile menu toggle */}
          <div className="flex items-center md:hidden">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-sf-ink-900 hover:bg-cream-200/70"
            >
              <Menu className="h-5 w-5" strokeWidth={1.5} />
            </button>
          </div>

          {/* Brand Wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-sf-gold-700"
            aria-label={`${brand.brand_name || 'Vespera'} Home`}
          >
            <img
              src="/assets/vespera-logo.png"
              alt=""
              aria-hidden="true"
              className="h-8 w-8 rounded-full object-contain"
            />
            <span className="font-serif text-2xl font-semibold tracking-[0.06em] text-sf-ink-900">
              {brand.brand_name || 'Vespera'}
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Primary" className="hidden md:flex h-full items-center gap-8">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `text-[15px] font-medium transition-colors py-2 border-b ${
                  isActive
                    ? 'border-sf-gold-700 text-sf-ink-900'
                    : 'border-transparent text-sf-ink-600 hover:text-sf-ink-900'
                }`
              }
            >
              Home
            </NavLink>
            <div
              className="relative flex h-full items-center"
              onMouseEnter={openMegaMenu}
              onMouseLeave={scheduleCloseMegaMenu}
            >
              <NavLink
                to="/shop"
                onFocus={openMegaMenu}
                onClick={openMegaMenu}
                aria-expanded={megaMenuOpen}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1 text-[15px] font-medium transition-colors py-2 border-b ${
                    isActive
                      ? 'border-sf-gold-700 text-sf-ink-900'
                      : 'border-transparent text-sf-ink-600 hover:text-sf-ink-900'
                  }`
                }
              >
                <span>Shop</span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </NavLink>
            </div>
            <NavLink
              to="/collections/discovery-sets"
              className={({ isActive }) =>
                `text-[15px] font-medium transition-colors py-2 border-b ${
                  isActive
                    ? 'border-sf-gold-700 text-sf-ink-900'
                    : 'border-transparent text-sf-ink-600 hover:text-sf-ink-900'
                }`
              }
            >
              Discovery Sets
            </NavLink>
            <NavLink
              to="/pages/about-vespera"
              className={({ isActive }) =>
                `text-[15px] font-medium transition-colors py-2 border-b ${
                  isActive
                    ? 'border-sf-gold-700 text-sf-ink-900'
                    : 'border-transparent text-sf-ink-600 hover:text-sf-ink-900'
                }`
              }
            >
              Our Story
            </NavLink>
            <NavLink
              to="/track-order"
              className={({ isActive }) =>
                `text-[15px] font-medium transition-colors py-2 border-b ${
                  isActive
                    ? 'border-sf-gold-700 text-sf-ink-900'
                    : 'border-transparent text-sf-ink-600 hover:text-sf-ink-900'
                }`
              }
            >
              Track Order
            </NavLink>
          </nav>

          {/* Utility Icons (44x44 touch targets) */}
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle variant="storefront" className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search fragrances"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-sf-ink-900 hover:bg-cream-200/70 transition-colors"
            >
              <Search className="h-5 w-5" strokeWidth={1.5} />
            </button>
            {user ? (
              <div className="hidden sm:flex items-center gap-1.5">
                {showAdminSwitch && (
                  <Link
                    to="/admin"
                    aria-label="Switch to Admin Panel"
                    className="inline-flex h-10 items-center gap-1.5 rounded-pill border border-sf-gold-500 bg-forest-800 px-3.5 text-xs font-medium text-cream-50 hover:bg-forest-600 transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-sf-gold-400" strokeWidth={1.75} />
                    <span className="hidden lg:inline">Admin Panel</span>
                  </Link>
                )}
                {showStaffSwitch && (
                  <Link
                    to="/staff"
                    aria-label="Switch to Staff Panel"
                    className="inline-flex h-10 items-center gap-1.5 rounded-pill border border-sf-gold-500 bg-forest-800 px-3.5 text-xs font-medium text-cream-50 hover:bg-forest-600 transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-sf-gold-400" strokeWidth={1.75} />
                    <span className="hidden lg:inline">Staff Panel</span>
                  </Link>
                )}
                <Link
                  to="/account"
                  aria-label="My account"
                  className="inline-flex h-10 items-center gap-1.5 rounded-pill border border-cream-300 bg-cream-50 px-3.5 text-xs font-medium text-sf-ink-900 hover:border-forest-800 transition-colors"
                >
                  <User className="h-4 w-4" strokeWidth={1.6} />
                  <span className="hidden lg:inline">Account</span>
                </Link>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5">
                <Link
                  to="/sign-in"
                  className="inline-flex h-10 items-center rounded-pill px-3 text-xs font-medium text-sf-ink-900 hover:bg-cream-200/70 transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  to="/sign-up"
                  className="inline-flex h-10 items-center rounded-pill border border-forest-800 px-3.5 text-xs font-medium text-forest-800 hover:bg-forest-800 hover:text-cream-50 transition-colors whitespace-nowrap"
                >
                  Sign Up
                </Link>
              </div>
            )}
            <Link
              to="/wishlist"
              aria-label={`Wishlist (${wishlistCount} saved)`}
              className="relative hidden sm:inline-flex h-11 w-11 items-center justify-center rounded-full text-sf-ink-900 hover:bg-cream-200/70 transition-colors"
            >
              <Heart className="h-5 w-5" strokeWidth={1.5} />
              {wishlistCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sf-gold-500 px-1 text-[10px] font-semibold text-forest-900">
                  {wishlistCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              aria-label={`Open shopping bag (${totalCount} items)`}
              onClick={() => setDrawerOpen(true)}
              className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-sf-ink-900 hover:bg-cream-200/70 transition-colors"
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-forest-800 px-1 text-[10px] font-semibold text-cream-50 tabular-nums"
              >
                {totalCount}
              </span>
            </button>
          </div>
        </div>

        {/* Desktop Shop Mega-Menu (DESIGN.md §6.3) */}
        {megaMenuOpen && (
          <div
            onMouseEnter={openMegaMenu}
            onMouseLeave={scheduleCloseMegaMenu}
            className="hidden md:block absolute inset-x-0 top-full z-50 border-t border-b border-cream-300 bg-cream-50 shadow-lg"
          >
            <div className="mx-auto max-w-[1280px] px-8 xl:px-16 py-8 grid grid-cols-12 gap-8">
              <div className="col-span-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
                  By Scent Family
                </p>
                <ul className="space-y-2 text-sm">
                  {scentFamilies.map((fam) => (
                    <li key={fam.id}>
                      <Link
                        to={`/scents/${fam.slug}`}
                        onClick={() => setMegaMenuOpen(false)}
                        className="block py-1 text-sf-ink-900 hover:text-forest-600 transition-colors"
                      >
                        {fam.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="col-span-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
                  By Collection &amp; Format
                </p>
                <ul className="space-y-2 text-sm">
                  <li>
                    <Link
                      to="/shop"
                      onClick={() => setMegaMenuOpen(false)}
                      className="block py-1 font-medium text-forest-800 hover:text-forest-600"
                    >
                      All Fragrances →
                    </Link>
                  </li>
                  {categories.map((cat) => (
                    <li key={cat.id}>
                      <Link
                        to={`/collections/${cat.slug}`}
                        onClick={() => setMegaMenuOpen(false)}
                        className="block py-1 text-sf-ink-900 hover:text-forest-600 transition-colors"
                      >
                        {cat.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="col-span-4">
                {featuredItem && (
                  <Link
                    to={`/products/${featuredItem.slug}`}
                    onClick={() => setMegaMenuOpen(false)}
                    className="group flex items-center gap-4 rounded-md border border-cream-300 bg-cream-100 p-4 hover:border-forest-800 transition-colors"
                  >
                    <div className="w-24 shrink-0">
                      <ArchFrame aspect="aspect-[4/5]">
                        {featuredItem.images?.[0] && (
                          <img
                            src={getStoragePublicUrl(
                              'product-images',
                              featuredItem.images[0].storage_path,
                            )}
                            alt={featuredItem.name}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </ArchFrame>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-sf-gold-700">
                        Featured Creation
                      </p>
                      <p className="font-serif text-xl font-medium text-sf-ink-900">
                        {featuredItem.name}
                      </p>
                      <p className="text-xs text-sf-ink-600">
                        {getPriceRangeSummary(featuredItem.variants).label}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-forest-800 pt-1">
                        Explore <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
      <MiniCartDrawer />

      {/* Polite live region for cart updates */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Mobile menu">
          <div
            className="fixed inset-0 bg-forest-900/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-cream-50 p-6 shadow-lg overflow-y-auto">
            <div className="flex items-center justify-between border-b border-cream-300 pb-4">
              <span className="font-serif text-2xl font-semibold text-sf-ink-900">
                {brand.brand_name || 'Vespera'}
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-sf-ink-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-6 flex-1 space-y-4">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="block font-serif text-2xl text-sf-ink-900 py-1"
              >
                Home
              </Link>
              <div>
                <button
                  type="button"
                  aria-expanded={mobileShopExpanded}
                  onClick={() => setMobileShopExpanded((v) => !v)}
                  className="flex w-full items-center justify-between font-serif text-2xl text-sf-ink-900 py-1"
                >
                  <span>Shop</span>
                  <ChevronDown
                    className={`h-5 w-5 transition-transform ${mobileShopExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
                {mobileShopExpanded && (
                  <div className="mt-2 space-y-2 pl-4 border-l border-cream-300">
                    <Link
                      to="/shop"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block text-sm text-sf-ink-600 py-1"
                    >
                      All Fragrances
                    </Link>
                    {scentFamilies.map((fam) => (
                      <Link
                        key={fam.id}
                        to={`/scents/${fam.slug}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block text-sm text-sf-ink-600 py-1"
                      >
                        {fam.name}
                      </Link>
                    ))}
                    {categories.map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/collections/${cat.slug}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block text-sm text-sf-ink-600 py-1"
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <Link
                to="/pages/about-vespera"
                onClick={() => setMobileMenuOpen(false)}
                className="block font-serif text-2xl text-sf-ink-900 py-1"
              >
                Our Story
              </Link>
              <Link
                to="/track-order"
                onClick={() => setMobileMenuOpen(false)}
                className="block font-serif text-2xl text-sf-ink-900 py-1"
              >
                Track Order
              </Link>
              <Link
                to="/wishlist"
                onClick={() => setMobileMenuOpen(false)}
                className="block font-serif text-2xl text-sf-ink-900 py-1"
              >
                Wishlist ({wishlistCount})
              </Link>
              <Link
                to={user ? '/account' : '/sign-in'}
                onClick={() => setMobileMenuOpen(false)}
                className="block font-serif text-2xl text-sf-ink-900 py-1"
              >
                {user ? 'My Account' : 'Sign In'}
              </Link>
              {showAdminSwitch && (
                <Link
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block font-serif text-2xl text-forest-800 py-1"
                >
                  Switch to Admin Panel →
                </Link>
              )}
              <div className="pt-2 border-t border-cream-300">
                <ThemeToggle variant="storefront" showLabel className="w-full justify-center" />
              </div>
              {showStaffSwitch && (
                <Link
                  to="/staff"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block font-serif text-2xl text-forest-800 py-1"
                >
                  Switch to Staff Panel →
                </Link>
              )}
              {!user && (
                <Link
                  to="/sign-up"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block font-serif text-2xl text-forest-800 py-1"
                >
                  Create Account (Sign Up)
                </Link>
              )}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="store-main" className="flex-1">
        <Outlet />
      </main>

      {/* Deep Forest Footer with Botanical Line-Art Accents (DESIGN.md §5.5) */}
      <footer className="relative overflow-hidden sf-gradient-footer text-cream-100 pt-16 pb-10">
        {/* Decorative Gold Botanical Corner Line Art */}
        <svg
          aria-hidden="true"
          viewBox="0 0 180 180"
          className="pointer-events-none absolute bottom-0 left-0 h-36 w-36 text-sf-gold-500/35"
          fill="none"
        >
          <path
            d="M10 175 C40 120 70 85 130 45 M55 135 C85 125 105 105 115 80 M40 110 C30 85 45 60 65 45"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 180 180"
          className="pointer-events-none absolute bottom-0 right-0 h-36 w-36 text-sf-gold-500/35 scale-x-[-1]"
          fill="none"
        >
          <path
            d="M10 175 C40 120 70 85 130 45 M55 135 C85 125 105 105 115 80 M40 110 C30 85 45 60 65 45"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        </svg>

        <div className="relative z-10 mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 space-y-12">
          {/* Newsletter Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center border-b border-cream-100/15 pb-12">
            <div className="lg:col-span-4 space-y-2">
              <p className="font-serif text-3xl font-medium text-cream-50">
                {brand.brand_name || 'Vespera'}
              </p>
              <p className="text-sm text-cream-200/80 max-w-xs">
                {brand.tagline || 'Quiet luxury fragrances crafted in India.'}
              </p>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <h2 className="font-serif text-2xl font-medium text-cream-50">Stay in the Scent</h2>
              <p className="text-sm text-cream-200/80">
                Receive notes on new Extrait releases, discovery sets, and atelier previews.
              </p>
              <form onSubmit={handleNewsletterSubmit} className="space-y-2.5" noValidate>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <label htmlFor="footer-newsletter-email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="footer-newsletter-email"
                    type="email"
                    required
                    placeholder="Enter your email address"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    className="h-[52px] flex-1 rounded-pill border border-sf-gold-500/70 bg-transparent px-5 text-sm text-cream-50 placeholder:text-cream-200/60 focus:border-sf-gold-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingNewsletter}
                    className="h-[52px] rounded-pill sf-gradient-gold px-7 text-sm font-semibold text-forest-900 hover:brightness-105 transition-all disabled:opacity-50"
                  >
                    {submittingNewsletter ? 'Joining…' : 'Subscribe'}
                  </button>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-cream-200/80">
                  <input
                    type="checkbox"
                    checked={newsletterConsent}
                    onChange={(e) => setNewsletterConsent(e.target.checked)}
                    className="accent-sf-gold-500"
                  />
                  <span>I consent to receive Vespera product and launch updates.</span>
                </label>
                {newsletterStatus && (
                  <p
                    role="status"
                    className={`text-xs ${newsletterStatus.ok ? 'text-sf-gold-400' : 'text-blush-300'}`}
                  >
                    {newsletterStatus.message}
                  </p>
                )}
              </form>
            </div>

            <div className="lg:col-span-3 lg:text-right space-y-2 text-xs text-cream-200/80">
              {store.store_email && <p>{store.store_email}</p>}
              {store.store_phone && <p>{store.store_phone}</p>}
              {store.store_city && <p>{store.store_city}, India</p>}
            </div>
          </div>

          {/* Footer Columns */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 text-sm">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-400">
                Shop
              </p>
              <ul className="space-y-2 text-cream-200/85">
                <li>
                  <Link to="/shop" className="hover:text-cream-50">
                    All Fragrances
                  </Link>
                </li>
                <li>
                  <Link to="/collections/extrait-de-parfum" className="hover:text-cream-50">
                    Extrait de Parfum
                  </Link>
                </li>
                <li>
                  <Link to="/collections/eau-de-parfum" className="hover:text-cream-50">
                    Eau de Parfum
                  </Link>
                </li>
                <li>
                  <Link to="/collections/discovery-sets" className="hover:text-cream-50">
                    Discovery Sets
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-400">
                Scent Families
              </p>
              <ul className="space-y-2 text-cream-200/85">
                <li>
                  <Link to="/scents/woody-oud" className="hover:text-cream-50">
                    Woody &amp; Oud
                  </Link>
                </li>
                <li>
                  <Link to="/scents/fresh-citrus" className="hover:text-cream-50">
                    Fresh &amp; Citrus
                  </Link>
                </li>
                <li>
                  <Link to="/scents/amber-spicy" className="hover:text-cream-50">
                    Amber &amp; Spicy
                  </Link>
                </li>
                <li>
                  <Link to="/scents/floral-musky" className="hover:text-cream-50">
                    Floral &amp; Musky
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-400">
                Help
              </p>
              <ul className="space-y-2 text-cream-200/85">
                <li>
                  <Link to="/track-order" className="hover:text-cream-50">
                    Track Order
                  </Link>
                </li>
                <li>
                  <Link to="/pages/shipping-policy" className="hover:text-cream-50">
                    Shipping Policy
                  </Link>
                </li>
                <li>
                  <Link to="/pages/returns-policy" className="hover:text-cream-50">
                    Returns &amp; Refunds
                  </Link>
                </li>
                <li>
                  <Link to="/pages/faq" className="hover:text-cream-50">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sf-gold-400">
                House &amp; Legal
              </p>
              <ul className="space-y-2 text-cream-200/85">
                <li>
                  <Link to="/pages/about-vespera" className="hover:text-cream-50">
                    About Vespera
                  </Link>
                </li>
                <li>
                  <Link to="/pages/contact-vespera" className="hover:text-cream-50">
                    Contact Concierge
                  </Link>
                </li>
                <li>
                  <Link to="/pages/privacy-policy" className="hover:text-cream-50">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/pages/terms-of-service" className="hover:text-cream-50">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-cream-100/15 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-cream-200/75">
            <p>
              © {new Date().getFullYear()} {brand.brand_name || 'Vespera'}. All rights reserved.
            </p>
            <p>Prices in INR · Crafted for India</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
