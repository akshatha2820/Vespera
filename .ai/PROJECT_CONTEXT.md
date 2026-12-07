# PROJECT_CONTEXT.md

## 1. Current Scope
**Vespera** is a single-brand Indian D2C luxury fragrance brand built with React 19 + Vite + pure JavaScript (`.js`/`.jsx`) + Tailwind CSS + Supabase.
- **Completed:** Phase 1 (Admin Studio + 45-table consolidated schema), Phase 2 (Customer Storefront + India COD checkout + server quote/tracking RPCs), and Phase 3 (Staff Portal `/staff/*`, `manage-staff` Edge Function, 60 tables across `database/database_setup.sql` Sections `1–52`, RBAC, shipments, tasks, tickets, plus auth recovery/mega-menu/`Staff Panel` enhancements).
- **Active:** **Phase 5 (`P0–P9`)** — Razorpay payments & webhooks, full GST engine & effective-dated rates, immutable gap-free PDF invoices & credit notes, transactional email outbox, shipping/pincode availability, and production domain/CSP configuration. Razorpay remains behind feature adapter until P4–P9 & owner test-mode sign-off.

## 2. Technology Stack
- **Frontend:** React 19 + Vite + JavaScript (`.js`/`.jsx`) + Tailwind CSS
- **Design Identity (Admin Panel):** Warm Ivory (`#FBF7F1` / `#F4EADF`), Champagne (`#E8D6C1`), Sand (`#D8BEA2`), Taupe (`#A58B73`), Muted Gold (`#B58A4A`), Espresso (`#493326` / `#241710`), Ink (`#211812`); Cormorant Garamond headings + Manrope UI text.
- **Backend:** Supabase (PostgreSQL, Auth, Storage, RLS, `SECURITY DEFINER` RPCs).

## 3. Admin Modules Implemented
- Authentication & Protected Routes (Password + Email OTP; zero public admin registration)
- Dashboard (real counts, date filter, Master-Admin-only financial breakdown)
- Products, Variants & Multi-Image Supabase Storage Manager
- Categories (hierarchy with cycle guard) & Fragrance Families (kept separate)
- Brand Profile Management (single-brand Vespera)
- Suppliers & Stock Receipts (supplier + cost snapshots)
- Inventory & Stock Movement Ledger (atomic `adjust_inventory_stock` RPC)
- Pricing & MRP Management (INR)
- GST & Tax Configuration (blank until accountant-confirmed)
- Promotional Coupons (kept separate from Discovery Set credits)
- Orders & Historical Snapshots + Immutable Invoice Foundation
- Customers (least-privilege; Master-Admin-only lifetime value)
- Staff & Permission Governance (`master_admin`, `store_manager`, `fulfilment_staff`, `inventory_staff`)
- Homepage Banners & Content Sections
- Shipping Settings, Store Settings, Notifications & Activity Logs
