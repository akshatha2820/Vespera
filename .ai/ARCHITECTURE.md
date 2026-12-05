# ARCHITECTURE.md

## 1. System Overview
```
Browser (React 19 + Vite + JavaScript + Tailwind CSS)
  ├─ Public Storefront (/, /shop, /collections/:slug, /scents/:slug, /products/:slug,
  │                     /search, /cart, /wishlist, /checkout, /track-order, /pages/:slug, /sign-in)
  ├─ Customer Account   (/account/* — CustomerProtectedRoute + Email OTP + self-only RLS)
  └─ Lazy Admin & Staff  (/login, /admin/* — AdminRoutes; /staff/login, /staff/* — StaffPortalPages)
         │
         │  Supabase JS Client (VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY + User JWT)
         ▼
Supabase (PostgreSQL + Auth + Storage + Edge Functions)
  ├─ Phase 1 Tables      (45 tables: RBAC, catalogue, suppliers, inventory, orders, invoices, banners)
  ├─ Phase 2 Extensions  (Sections 31–41: indian_states, variant_price_tiers, wishlist_items,
  │                       order_payments, product_reviews, newsletter_subscribers + public/quote/COD RPCs)
  ├─ Phase 3 & S1/S2     (Sections 42–52: staff_tasks, support_tickets, shipments, credential_marker,
  │                       staff_edge_rate_limits, Path C link RPCs & session revocation)
  ├─ Edge Functions      (`manage-staff` — server-side invite, temp password, reset, ban/revoke, delete_unused)
  └─ Storage Buckets     (product-images, brand-assets, campaign-images — public read, staff write)
```

## 2. Folder Organization
- `database/database_setup.sql` — Single consolidated setup script (Sections 1–30 Phase 1, Sections 31–41 Phase 2)
- `docs/SUPABASE_MANUAL_SETUP.md`, `docs/PHASE2_AUDIT.md`, `docs/PHASE2_SETUP_GUIDE.md`
- `src/styles/` — Dual-scoped CSS tokens (`tokens.css` Admin `--color-*` + Storefront `--sf-*`) & `tokens.js`
- `src/components/storefront/` — `ArchFrame`, `WaveEdge`, `StoreButton`, `SectionHeader`, `RouteMeta`, `ScrollToTop`, `ErrorBoundary`, `StoreLayout`
- `src/components/ui/`, `src/components/layout/`, `src/components/auth/` — Shared/Admin UI, `AdminLayout`, `ProtectedRoute`, `CustomerProtectedRoute`
- `src/context/` & `src/hooks/` — `AuthContext`, `StoreConfigContext`, `CartContext`, `WishlistContext`, `ToastContext`
- `src/lib/` — `supabase.js`, `rbac.js`, `queryCache.js`, `schemas.js` (Zod)
- `src/services/` — `storefrontService.js`, `catalogueService.js`, `operationsService.js`, `commerceService.js`
- `src/utils/` — `format.js`, `price.js`, `validation.js`, `indianStates.js`
- `src/pages/storefront/` — `HomePage.jsx`, `CustomerSignInPage.jsx`, `AccountPages.jsx`, `StorePlaceholderPages.jsx`
- `src/pages/admin/` & `src/AdminRoutes.jsx` — Lazy-loaded Admin Portal (17 modules)
- `tests/` — Vitest suites (`database_sql`, `rbac`, `validation_and_format`, `admin_ui`, `storefront_foundation`)
