import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { StoreConfigProvider } from '@/context/StoreConfigContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { ErrorBoundary } from '@/components/storefront/ErrorBoundary';
import { ScrollToTop } from '@/components/storefront/ScrollToTop';
import { StoreLayout } from '@/components/storefront/StoreLayout';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { CustomerProtectedRoute } from '@/components/auth/CustomerProtectedRoute';
import { HomePage } from '@/pages/storefront/HomePage';
import { CollectionPage } from '@/pages/storefront/CollectionPage';
import { ProductDetailPage } from '@/pages/storefront/ProductDetailPage';
import { StaticContentPage } from '@/pages/storefront/StorePlaceholderPages';
import { NotFoundPage } from '@/pages/NotFoundPage';

// Lazy-loaded transactional & account routes to keep public landing bundle lean
const CartPage = lazy(() =>
  import('@/pages/storefront/CartPage').then((m) => ({ default: m.CartPage })),
);
const WishlistPage = lazy(() =>
  import('@/pages/storefront/WishlistPage').then((m) => ({ default: m.WishlistPage })),
);
const CheckoutPage = lazy(() =>
  import('@/pages/storefront/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
);
const OrderConfirmationPage = lazy(() =>
  import('@/pages/storefront/OrderConfirmationPage').then((m) => ({
    default: m.OrderConfirmationPage,
  })),
);
const TrackOrderPage = lazy(() =>
  import('@/pages/storefront/TrackOrderPage').then((m) => ({ default: m.TrackOrderPage })),
);
const CustomerSignInPage = lazy(() =>
  import('@/pages/storefront/CustomerSignInPage').then((m) => ({
    default: m.CustomerSignInPage,
  })),
);
const AccountLayout = lazy(() =>
  import('@/pages/storefront/AccountPages').then((m) => ({ default: m.AccountLayout })),
);
const AccountProfilePage = lazy(() =>
  import('@/pages/storefront/AccountPages').then((m) => ({ default: m.AccountProfilePage })),
);
const AccountAddressesPage = lazy(() =>
  import('@/pages/storefront/AccountAddressesPage').then((m) => ({
    default: m.AccountAddressesPage,
  })),
);
const AccountOrdersPage = lazy(() =>
  import('@/pages/storefront/AccountOrdersPage').then((m) => ({ default: m.AccountOrdersPage })),
);
const AccountOrderDetailPage = lazy(() =>
  import('@/pages/storefront/AccountOrderDetailPage').then((m) => ({
    default: m.AccountOrderDetailPage,
  })),
);
const AccountReviewsPage = lazy(() =>
  import('@/pages/storefront/AccountReviewsPage').then((m) => ({
    default: m.AccountReviewsPage,
  })),
);

// Lazy-loaded admin & staff portals so shoppers never download staff/admin bundles
const LazyLoginPage = lazy(() =>
  import('@/pages/LoginPage').then((mod) => ({ default: mod.LoginPage })),
);
const LazyAuthCallbackPage = lazy(() =>
  import('@/pages/AuthCallbackPage').then((mod) => ({ default: mod.AuthCallbackPage })),
);
const LazyAdminRoutes = lazy(() => import('@/AdminRoutes'));
const LazyStaffRoutes = lazy(() => import('@/pages/staff/StaffPortalPages'));

function RouteLoader() {
  return (
    <div className="min-h-screen bg-cream-100 flex items-center justify-center p-8" aria-busy="true">
      <p className="font-serif text-2xl text-forest-800">Loading…</p>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BrowserRouter>
          <ScrollToTop />
        <ToastProvider>
          <AuthProvider>
            <StoreConfigProvider>
              <CartProvider>
                <WishlistProvider>
                  <Suspense fallback={<RouteLoader />}>
                    <Routes>
                      {/* Customer Storefront Routes */}
                      <Route element={<StoreLayout />}>
                        <Route path="/" element={<HomePage />} />
                        <Route path="/shop" element={<CollectionPage mode="all" />} />
                        <Route
                          path="/collections/:slug"
                          element={<CollectionPage mode="collection" />}
                        />
                        <Route path="/scents/:slug" element={<CollectionPage mode="scent" />} />
                        <Route path="/search" element={<CollectionPage mode="search" />} />
                        <Route path="/products/:slug" element={<ProductDetailPage />} />
                        <Route path="/cart" element={<CartPage />} />
                        <Route path="/wishlist" element={<WishlistPage />} />
                        <Route path="/checkout" element={<CheckoutPage />} />
                        <Route
                          path="/order-confirmed/:orderNumber"
                          element={<OrderConfirmationPage />}
                        />
                        <Route path="/track-order" element={<TrackOrderPage />} />
                        <Route path="/pages/:slug" element={<StaticContentPage />} />
                        <Route path="/sign-in" element={<CustomerSignInPage initialMode="signin" />} />
                        <Route path="/sign-up" element={<CustomerSignInPage initialMode="signup" />} />

                        {/* Customer Account Routes */}
                        <Route
                          path="/account"
                          element={
                            <CustomerProtectedRoute>
                              <AccountLayout />
                            </CustomerProtectedRoute>
                          }
                        >
                          <Route index element={<AccountProfilePage />} />
                          <Route path="addresses" element={<AccountAddressesPage />} />
                          <Route path="orders" element={<AccountOrdersPage />} />
                          <Route path="orders/:orderNumber" element={<AccountOrderDetailPage />} />
                          <Route path="reviews" element={<AccountReviewsPage />} />
                        </Route>

                        <Route path="*" element={<NotFoundPage />} />
                      </Route>

                      {/* Lazy-loaded Auth Callback, Admin & Staff Portals */}
                      <Route path="/auth/callback" element={<LazyAuthCallbackPage />} />
                      <Route
                        path="/login"
                        element={
                          <>
                            <RouteMeta title="Admin Sign In" noindex />
                            <LazyLoginPage />
                          </>
                        }
                      />
                      <Route path="/admin/*" element={<LazyAdminRoutes />} />
                      <Route path="/staff/*" element={<LazyStaffRoutes />} />
                    </Routes>
                  </Suspense>
                </WishlistProvider>
              </CartProvider>
            </StoreConfigProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
