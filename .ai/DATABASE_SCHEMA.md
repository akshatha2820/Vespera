# DATABASE_SCHEMA.md

> Consolidated authoritative schema: [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) (Sections 1–30 Phase 1; Sections 31–41 Phase 2; Sections 42–50 Phase 3 M1; **Sections 51–52 Staff Creation S1/S2 authored**).
> **Execution Status:** Sections `1–52` executed by owner (`2026-12-05`). Edge Function `manage-staff` CLI deployment pending owner command.

## Domains & Tables (60 Tables Total after Sections 42–52)
1. **Identity & Permissions (7):** `profiles` (+ `requires_password_reset`, `last_seen_at`, `created_by`, `avatar_storage_path`, `notification_preferences`, `credential_marker`), `admin_roles` (+ `support_agent`), `user_roles`, `permissions` (+ granular Phase 3 resources), `role_permissions`, `user_permission_overrides` (+ `expires_at`, `reason`), `staff_edge_rate_limits` (S2)
2. **Brand & Settings (3):** `brand_profiles`, `store_settings` (+ `announcement_text`, `dispatch_time_text`, `large_stock_adjustment_threshold`, `cod_max_order_amount`), `invoice_settings`
3. **Catalogue & Tiers (9):** `product_categories`, `scent_families`, `scent_notes`, `products`, `product_variants`, `variant_price_tiers` (P2), `discovery_kit_items`, `product_scent_notes`, `product_images`
4. **Suppliers & Inventory (6):** `suppliers`, `supplier_products`, `stock_receipts`, `stock_receipt_items`, `inventory`, `inventory_movements`
5. **Tax & Promotions (8):** `tax_categories`, `tax_rates`, `product_tax_assignments`, `coupons` (+ `is_public`, `max_discount_amount`), `coupon_products`, `coupon_categories`, `coupon_redemptions`, `discovery_credits`
6. **Customers, Orders, Payments & Invoices (13):** `customers` (+ `gstin`), `customer_addresses` (+ `landmark`, `is_archived`), `customer_internal_notes` (P3), `orders` (+ `assigned_to`, `cod_collected_*`, `return_review_*`, `refund_status`, plus P2 tracking/cancel/return columns), `order_addresses`, `order_items`, `order_status_history`, `order_status_transitions` (P3), `shipments` (P3), `shipment_status_history` (P3), `order_payments` (P2), `invoices`, `invoice_items`
7. **Storefront, Shipping, Support, Tasks & Operations (14):** `indian_states` (P2), `wishlist_items` (P2), `product_reviews` (P2), `newsletter_subscribers` (P2), `shipping_zones`, `shipping_rules`, `homepage_banners`, `content_sections`, `support_tickets` (P3), `support_ticket_messages` (P3), `staff_tasks` (P3), `admin_notifications` (+ `recipient_user_id`, `recipient_role_slug`), `staff_notification_reads` (P3), `activity_logs`

## Key Phase 3 & Staff Creation S1/S2 Functions (`Sections 44–52`, `SECURITY DEFINER`, `SET search_path = public`)
- Guards: `prevent_self_master_admin()`, `prevent_delete_last_master_admin()`, `guard_profile_direct_mutation()`, `guard_order_financial_columns()`, `guard_product_restricted_columns()`, `emit_phase3_notifications()`
- Staff / RBAC: `compute_auth_credential_marker()` (internal-only), `get_my_staff_context()`, `update_own_staff_profile()`, `clear_requires_password_reset()` (marker-verified), `touch_staff_last_seen()`, `set_user_permission_override()`, `save_custom_admin_role()`, `create_staff_profile_record()`, `link_existing_auth_user_to_staff()`, `update_staff_profile_admin()`, `change_staff_role()`, `set_staff_active_status()`, `mark_staff_password_reset_required()`, `list_staff_detail()`, `verify_staff_creation_preflight()`, `check_and_increment_staff_rate_limit()`, `revoke_staff_sessions()`, `update_staff_email_admin()`, `delete_unused_staff_account()`
- Operations: `staff_update_order_status()`, `staff_assign_order()`, `staff_mark_cod_collected()`, `staff_upsert_shipment()`, `staff_review_order_request()`, `process_stock_receipt()`, `update_inventory_threshold()`, `get_staff_orders_queue()`, `get_staff_inventory_list()`, `get_staff_customer_directory()`, `reveal_customer_contact()`, `get_staff_dashboard_summary()`, `get_staff_operational_report()`, `mark_staff_notification_read()`, `mark_all_staff_notifications_read()`

## Key Phase 2 Functions (`SECURITY DEFINER`, `SET search_path = public`)
- `adjust_inventory_stock()` (fixed with `#variable_conflict use_column` & `ON CONFLICT ON CONSTRAINT inventory_pkey`)
- `current_customer_id()`, `ensure_customer_profile()`, `archive_or_delete_customer_address()`
- `get_public_store_config()`, `get_public_catalogue()`, `get_public_product_detail()`, `get_public_offers()`
- `calculate_storefront_quote()`, `place_cod_order()`, `track_order_public()`, `request_order_cancellation()`, `request_order_return()`
- `merge_wishlist_items()`, `subscribe_newsletter()`, `submit_product_review()`
