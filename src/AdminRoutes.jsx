import { Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { DashboardPage } from '@/pages/admin/DashboardPage';
import { ProductsPage } from '@/pages/admin/ProductsPage';
import { CategoriesPage } from '@/pages/admin/CategoriesPage';
import { BrandProfilePage } from '@/pages/admin/BrandProfilePage';
import { SuppliersPage } from '@/pages/admin/SuppliersPage';
import { InventoryPage } from '@/pages/admin/InventoryPage';
import { PricingPage } from '@/pages/admin/PricingPage';
import { TaxesPage } from '@/pages/admin/TaxesPage';
import { CouponsPage } from '@/pages/admin/CouponsPage';
import { OrdersPage } from '@/pages/admin/OrdersPage';
import { PaymentsPage } from '@/pages/admin/PaymentsPage';
import { CustomersPage } from '@/pages/admin/CustomersPage';
import { StaffPage } from '@/pages/admin/StaffPage';
import { BannersPage } from '@/pages/admin/BannersPage';
import { ShippingSettingsPage } from '@/pages/admin/ShippingSettingsPage';
import { StoreSettingsPage } from '@/pages/admin/StoreSettingsPage';
import { NotificationsPage } from '@/pages/admin/NotificationsPage';
import { ActivityLogsPage } from '@/pages/admin/ActivityLogsPage';
import { ReviewsPage } from '@/pages/admin/ReviewsPage';
import { StaffSupportTicketsPage } from '@/pages/staff/StaffSupportTicketsPage';
import { StaffTasksPage } from '@/pages/staff/StaffTasksPage';

export default function AdminRoutes() {
  return (
    <>
      <RouteMeta title="Admin Console" noindex />
      <Routes>
        <Route
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route
            index
            element={
              <ProtectedRoute resource="dashboard">
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="products"
            element={
              <ProtectedRoute resource="products">
                <ProductsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="categories"
            element={
              <ProtectedRoute resource="categories">
                <CategoriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="brand"
            element={
              <ProtectedRoute resource="website_settings">
                <BrandProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="suppliers"
            element={
              <ProtectedRoute resource="suppliers">
                <SuppliersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="inventory"
            element={
              <ProtectedRoute resource="inventory">
                <InventoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="pricing"
            element={
              <ProtectedRoute resource="pricing">
                <PricingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="taxes"
            element={
              <ProtectedRoute resource="taxes">
                <TaxesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="coupons"
            element={
              <ProtectedRoute resource="coupons">
                <CouponsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="orders"
            element={
              <ProtectedRoute resource="orders">
                <OrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="payments"
            element={
              <ProtectedRoute resource="payments">
                <PaymentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="customers"
            element={
              <ProtectedRoute resource="customers">
                <CustomersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="reviews"
            element={
              <ProtectedRoute resource="products">
                <ReviewsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="support"
            element={
              <ProtectedRoute resource="support">
                <StaffSupportTicketsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="tasks"
            element={
              <ProtectedRoute resource="tasks">
                <StaffTasksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="staff"
            element={
              <ProtectedRoute resource="staff">
                <StaffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="banners"
            element={
              <ProtectedRoute resource="banners">
                <BannersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="shipping"
            element={
              <ProtectedRoute resource="shipping_settings">
                <ShippingSettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="settings"
            element={
              <ProtectedRoute resource="website_settings">
                <StoreSettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="notifications"
            element={
              <ProtectedRoute resource="notifications">
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="activity-logs"
            element={
              <ProtectedRoute resource="activity_logs">
                <ActivityLogsPage />
              </ProtectedRoute>
            }
          />
        </Route>
      </Routes>
    </>
  );
}
