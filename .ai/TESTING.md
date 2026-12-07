# TESTING.md

## Verification Commands
- `npm run lint` — ESLint (JS + React Hooks + zero hardcoded hex literals in UI/pages)
- `npm test` — Vitest + React Testing Library (`jsdom`)
- `npm run build` — Production Vite build

## Latest Test Results (2026-12-07 — Auth Recovery & Cart/Checkout Fixes)
- `npm run lint`: **Passed** (`0` errors, `0` warnings)
- `npm test`: **Passed** (`17` test files, `70` tests passed)
  - [staff_edge_fallback.test.js](file:///c:/Vespera/tests/staff_edge_fallback.test.js) (`3/3`): `resetStaffTempPassword` (`mark_staff_password_reset_required` + `revoke_staff_sessions` + `resetPasswordForEmail`), `resendStaffInvite`, and `deleteUnusedStaffMember` (`EDGE_DELETE_REQUIRES_DEPLOY`) fallbacks when `manage-staff` returns `FunctionsFetchError` (`404`).
  - [auth_recovery_and_checkout_fixes.test.jsx](file:///c:/Vespera/tests/auth_recovery_and_checkout_fixes.test.jsx) (`6/6`): Customer/Admin/Staff Forgot Password (`requestPasswordReset`), Forgot Email help, `PASSWORD_RECOVERY` Set New Password completion (`completePasswordRecovery`), `CartPage` SQL `available=true` stock fix + collapsed promo toggle + `quote?.coupon_message` error when `coupon_code` is `null`, `CheckoutPage` optional promo toggle + inline disabled-COD warning (`cod_available: false`), `StoreLayout` Shop mega-menu hover-grace + opaque backdrop + Escape handling, and staff auto-redirect from `/sign-in` to `/staff` + header **Staff Portal** switch button.
  - [auth_resilience.test.jsx](file:///c:/Vespera/tests/auth_resilience.test.jsx) (`3/3`): non-blocking `TOKEN_REFRESHED`/same-user refreshes (`loading` stays `false`), `getSession` boot timeout recovery (`8_000ms`), background permission timeout preservation & `TOKEN_REFRESH_FAILED` cleanup.
  - [database_sql.test.js](file:///c:/Vespera/tests/database_sql.test.js) (`5/5`): 52 numbered sections, zero `DROP TABLE`/`DROP SCHEMA`, RLS enabled & policies defined for every table, Phase 3 & Section 51–52 functions/guards (`link_existing_auth_user_to_staff`, `create_staff_profile_record`, `guard_profile_direct_mutation`, `revoke_staff_sessions`, `delete_unused_staff_account`), Storage buckets/policies.
  - [rbac.test.js](file:///c:/Vespera/tests/rbac.test.js) (`6/6`): RBAC permission matrix parity, designated Admin switch helper (`canShowAdminSwitchButton`), staff-only switch helper (`canShowStaffSwitchButton`), and Edge error mapping.
  - [staff_creation_s1.test.jsx](file:///c:/Vespera/tests/staff_creation_s1.test.jsx) (`6/6`): `requiresPasswordReset` RBAC lockout, password strength, error mapping, Path C `AddStaffModal` + customer conversion confirmation, `listAdminRoles()` fallback role loading, `/staff` forced password reset flow & deactivated user block.
  - [staff_creation_s2.test.jsx](file:///c:/Vespera/tests/staff_creation_s2.test.jsx) (`4/4`): Path B temporary password & `OneTimeCredentialsModal` memory wipe, Path A invite & SMTP error mapping, `StaffDetailModal` Resend Invite / Force Sign-Out / Reset Password, `manage-staff` static security invariants.
  - [staff_creation_s3.test.jsx](file:///c:/Vespera/tests/staff_creation_s3.test.jsx) (`5/5`): `/admin/*` -> `/staff` redirect while reset pending, real `StaffLayout` + `StaffDashboardPage` scoped permissions UI, anti-escalation role filter hiding Master Admin & higher roles from delegated creators, confirmed deactivation revocation call, weak-password & zero-secret audit checks.
  - [staff_panel_phase3.test.jsx](file:///c:/Vespera/tests/staff_panel_phase3.test.jsx) (`4/4`): `D-031` `/admin/*` redirect boundary for operational staff vs Master Admin, `StaffOrdersPage` transition + shipment + COD actions, `StaffInventoryPage` & `StaffProductsPage` `inventory_costs` hiding and non-pricing edit flow, `StaffCustomersPage` masked contacts + audited PII reveal + `StaffSupportTicketsPage`/`StaffTasksPage`/`StaffReportsPage` flows.
  - [validation_and_format.test.js](file:///c:/Vespera/tests/validation_and_format.test.js) (`4/4`): INR formatting, validation rules, zero secrets/hardcoded hex in `src/`.
  - [admin_ui.test.jsx](file:///c:/Vespera/tests/admin_ui.test.jsx) (`5/5`): Admin login guard, `DataTable`, `Input`, `ConfirmDialog`, and `Modal` focus retention.
  - [storefront_foundation.test.jsx](file:///c:/Vespera/tests/storefront_foundation.test.jsx) (`4/4`): Price/discount/tier math, Zod Indian address/email/newsletter schemas, `ArchFrame`/`StoreButton` primitives, `CustomerSignInPage` Email OTP & disabled Phone OTP notice.
  - [storefront_catalogue.test.jsx](file:///c:/Vespera/tests/storefront_catalogue.test.jsx) (`4/4`): `ProductCard` INR/discount/zero fake rating, `matchesProductQuery` SKU exclusion, `ProductDetailPage` variants, price tiers & Note Pyramid.
  - [storefront_cart_wishlist.test.jsx](file:///c:/Vespera/tests/storefront_cart_wishlist.test.jsx) (`3/3`): `CartPage` empty & server-quoted states, `get_public_offers` coupon application, `WishlistPage` Move to Bag -> `MiniCartDrawer`.
  - [storefront_account.test.jsx](file:///c:/Vespera/tests/storefront_account.test.jsx) (`3/3`): `AccountAddressesPage` CRUD & validation, `AccountOrdersPage` + Reorder, `AccountOrderDetailPage` tracking & timeline.
  - [storefront_checkout_tracking.test.jsx](file:///c:/Vespera/tests/storefront_checkout_tracking.test.jsx) (`3/3`): `paymentAdapter` Razorpay stub boundary & `toPaise`, idempotent guest COD `CheckoutPage` -> `OrderConfirmationPage` one-time token, `TrackOrderPage` lookup & cancellation submission.
  - [storefront_reviews_content.test.jsx](file:///c:/Vespera/tests/storefront_reviews_content.test.jsx) (`2/2`): Verified buyer review submission on `ProductDetailPage`, `[OWNER TO PROVIDE]` legal page banner.
- `npm run build`: **Passed** (`6.79s`; `dist/assets/index-Ce2Ou17X.js` `434.68 kB`, `AdminRoutes-RIlSAeDP.js` `161.97 kB`, `StaffPortalPages-DJZ4gJ6D.js` `72.83 kB`, zero `service_role` strings in `dist/assets/*.js`).
- **Live Browser QA (`http://127.0.0.1:4173/` production preview):** Desktop (`1440×900`) opaque Search overlay, unobstructed top-right toast + opaque `MiniCartDrawer`, and Mobile (`375×812`) zero horizontal overflow + crisp 2-col cards + opaque `Filter Collection` drawer verified cleanly.

## Feature-to-Database Traceability Matrix (Phase 2)
| Storefront Feature | DB Tables / RPCs / Policies | Test Coverage |
|---|---|---|
| Storefront config & nav | `get_public_store_config()` (`brand_profiles`, `store_settings`, `shipping_rules`, `homepage_banners`, `content_sections`, `product_categories`, `scent_families`, `indian_states`) | `database_sql.test.js`, `storefront_foundation.test.jsx` |
| Catalogue & PDP | `get_public_catalogue()`, `get_public_product_detail()`, `variant_price_tiers` | `storefront_catalogue.test.jsx`, live browser QA |
| Bag Quote & Offers | `calculate_storefront_quote()`, `get_public_offers()`, `coupons`, `shipping_rules`, `tax_rules` | `storefront_cart_wishlist.test.jsx` (live RPC awaits owner Section 39–40 SQL re-run) |
| Customer Email OTP & Profile | `auth.users`, `ensure_customer_profile()`, `customers`, `customer_addresses`, `archive_or_delete_customer_address()` | `storefront_foundation.test.jsx`, `storefront_account.test.jsx` |
| Wishlist & Newsletter | `wishlist_items` + `merge_wishlist_items()`, `subscribe_newsletter()`, `newsletter_subscribers` | `storefront_cart_wishlist.test.jsx`, `database_sql.test.js` |
| COD Checkout & Tracking | `place_cod_order()`, `track_order_public()`, `request_order_cancellation()`, `request_order_return()` | `storefront_checkout_tracking.test.jsx` (live order E2E awaits Section 39–40 SQL + COD enabled) |
| Verified Buyer Reviews | `submit_product_review()`, `product_reviews` RLS (`products.approve` moderation) | `storefront_reviews_content.test.jsx` |
