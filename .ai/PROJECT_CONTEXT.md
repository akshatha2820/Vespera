# PROJECT_CONTEXT.md

## 1. Phase 1 Scope
**Vespera** is a single-brand Indian D2C luxury fragrance brand. Phase 1 implements the **Complete Admin Panel** and **Consolidated Supabase Database** (`database/database_setup.sql`), excluding the customer-facing storefront, separate Staff Panel, Razorpay gateway integration, and courier APIs.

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
