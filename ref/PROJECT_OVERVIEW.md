# PROJECT_OVERVIEW.md --- Vespera

> **Project:** Vespera --- Premium Fragrance E-commerce Store\
> **Status:** Initial requirements baseline\
> **Business model:** Single-brand, direct-to-customer (D2C)\
> **Primary market:** India\
> **Design direction:** Luxury editorial, defined by the project's `DESIGN.md` (cream, forest green, champagne gold, arch motif), inspired by the supplied reference screenshot\
> **Stack:** React + Vite + Tailwind CSS (TypeScript), Supabase, Razorpay; production hosting on a plan that permits commercial use (see §0)\
> **Version:** v2, corrected after analysis

## 0. Decisions resolved in v2

The first version of this overview left several technical and design points open or in conflict. These are now **resolved** so development can proceed. Items that only the business owner can supply are listed at the end of this section and remain open.

### 0.1 Resolved

| ID | Topic | Decision | Reason |
|---|---|---|---|
| R-01 | **Visual design** | `DESIGN.md` is binding: cream + forest green + champagne gold, arch motif. The espresso-brown palette mentioned in v1 is dropped. | Owner instruction: the project must use the owner's design. |
| R-02 | **Homepage tiles** | "Shop by Scent": Woody & Oud, Fresh & Citrus, Amber & Spicy, Floral & Musky, plus a Discovery Sets tile. | Fits the five-arch layout and promotes the key differentiator. Owner may swap the fifth tile. |
| R-03 | **Language** | TypeScript. | Safer for price, order, tax, and permission logic. |
| R-04 | **App structure** | One repository, one Vite app; admin and staff at `/admin/*`, lazy-loaded. | Simplest to host and maintain; shoppers don't download admin code. |
| R-05 | **"Staff Panel"** | The role-restricted experience inside the admin app. | Same data and auth; permissions differ by role. |
| R-06 | **Trusted server logic** | Supabase Edge Functions and database functions handle prices, stock, vouchers, payments, refunds, invoices, courier calls. The browser never decides money. | A Vite app has no server of its own. |
| R-07 | **Financial analytics** | Master Admin only. Store Manager does not see sales totals or customer lifetime spend unless the owner later changes this. | Matches the v1 restriction. |
| R-08 | **Sign-in at launch** | Email OTP at launch. Phone OTP is added when an SMS provider is chosen. | Phone OTP needs a third-party SMS provider (Supabase supports MessageBird, Twilio, Vonage, and TextLocal) and Indian SMS rules add lead time. |
| R-09 | **Email delivery** | A custom SMTP provider is required for production. | Supabase's built-in email is for testing only (about 2 emails per hour). |
| R-10 | **Hosting plans** | Development and staging may use free tiers. **Production uses paid plans:** Supabase Pro, and a frontend host whose plan permits commercial use. | Vercel's free Hobby plan is restricted to non-commercial use. Supabase Free pauses projects with low activity after a week and has no automatic backups. Checked December 2026; re-verify before launch. |
| R-11 | **SEO** | Per-route metadata, structured data, sitemap, and build-time prerendering of key public pages. | A single-page app is weak for search engines and link previews by default. |
| R-12 | **COD** | A separate order path with OTP confirmation, configurable fee and PIN rules. | COD is not a normal online gateway payment. |
| R-13 | **Scent Finder** | A data-driven quiz engine with four stages; the number of questions is editable content. | Resolves the "4-step vs 30-step" conflict without blocking development. |
| R-14 | **Reward points** | Not built at launch. | Rules undefined; keeps launch scope controlled. |
| R-15 | **Guest wishlist** | Stored on the device and merged into the account at login. | Simple and predictable. |
| R-16 | **Reviews** | Only after the item is delivered; admin approval before publishing. | Keeps "verified buyer" truthful. |
| R-17 | **Support tickets** | Statuses: Open, In Progress, Waiting on Customer, Resolved, Closed. | Reasonable default; editable later. |
| R-18 | **Extra order statuses** | Add Payment Failed, Refunded, Return Requested, Returned. | Required for payment and returns workflows. |
| R-19 | **Stock rule** | Atomic stock deduction: online orders on payment capture (with a timed reservation while payment is pending), COD orders on confirmation. | Prevents overselling. |
| R-20 | **Money** | Stored as integer paise; server calculation is the authority. | Avoids rounding errors and price tampering. |

### 0.2 Still required from the business owner (cannot be decided by the development team)

The system is built **configurable** for each of these, with labelled placeholders, and each must be supplied before launch:

1. The six signature scents: names, notes, families, descriptions, prices, SKUs, stock, and which sizes each comes in.
2. Volume-pricing tiers, free-shipping threshold, free-sample rules.
3. Discovery Set credit rules (item price vs shipping/tax, single-use vs wallet, eligibility, minimum, expiry, stacking, refunds, guest redemption). **This feature is not built until the rules are supplied.**
4. GST: registration status, GSTIN, legal name, registered address, invoice numbering, product tax category and rate, tax-inclusive pricing. Confirm with your accountant.
5. Razorpay merchant account status and enabled payment methods.
6. Courier provider, shipping charges, dispatch time, COD fee and serviceability.
7. Return, exchange, and refund policy.
8. Domain ownership (`vesperascent.com`), legal pages (privacy, terms, shipping, returns), and budget approval for the paid plans in R-10.
9. Email provider and, later, SMS provider.

## 1. Project introduction

Vespera is planned as a premium, single-brand e-commerce website focused
on signature fragrances and complementary fragrance products. The
planned catalogue includes Extrait de Parfum and Eau de Parfum in
premium glass bottles, portable travel atomizers, discovery sample sets,
curated duo sets, and luxury gift packaging.

The website aims to make online fragrance shopping more informed and
less uncertain. Its experience will combine editorial brand
storytelling, product discovery, scent-family browsing, a guided Scent
Finder, discovery sample-set credits, and a straightforward purchase
journey.

Visitors should be able to explore products and brand content without
creating an account. Customers may use guest checkout, while account
holders can access order history, saved addresses, wishlist
synchronization, voucher credits, and post-purchase services.

### Objectives

1.  Establish a distinctive premium digital identity for Vespera.
2.  Present fragrance products and scent information clearly.
3.  Help customers discover fragrances through filters and a guided
    quiz.
4.  Reduce blind-buy hesitation through discovery sample sets.
5.  Provide a convenient purchase experience.
6.  Support fulfilment, inventory, customer service, and promotions
    through administration tools.
7.  Protect sensitive business information through role-based
    permissions.
8.  Provide a responsive experience across desktop, tablet, and mobile.

## 2. Brand identity and positioning

  -----------------------------------------------------------------------
  Attribute                           Requirement
  ----------------------------------- -----------------------------------
  Brand name                          Vespera

  Intended domain reference           `vesperascent.com`
                                      (ownership/availability not
                                      verified)

  Store type                          Single-brand store

  Business model                      Direct-to-customer (D2C)

  Market                              India

  Target segments                     Young adults and working
                                      professionals; premium and luxury
                                      shoppers

  Brand experience                    Premium, elegant, editorial,
                                      sensory

  Design inspiration                  Luxury editorial direction defined
                                      by DESIGN.md, inspired by the
                                      supplied reference screenshot
  -----------------------------------------------------------------------

### Target customers

**Young adults and working professionals** - Interested in fragrances
for everyday wear, office use, occasions, and personal expression. - May
value easy discovery, travel-size formats, and guidance when choosing a
scent.

**Premium and luxury shoppers** - Interested in sophisticated fragrance
profiles, premium presentation, curated collections, and gifting. - May
value detailed scent information, premium packaging, and a polished
shopping experience.

These are two intended customer segments that may overlap. More detailed
personas, price sensitivity, and geographic segmentation remain to be
researched.

## 3. Products and catalogue structure

### 3.1 Core products

1.  **Signature Extrait de Parfum**
    -   Premium 50 ml and 100 ml heavy glass bottles.
    -   Minimalist labels.
    -   Wooden or magnetic caps.
    -   Stated target fragrance oil blend: 25%--30%.
2.  **Signature Eau de Parfum**
    -   Premium 50 ml and 100 ml heavy glass bottles.
    -   Minimalist labels.
    -   Wooden or magnetic caps.
    -   Stated target fragrance oil blend: 18%--22%.
3.  **Travel Atomizers**
    -   10 ml pocket-sized sprayers for everyday carry and on-the-go
        use.
4.  **Discovery Sample Sets**
    -   Curated box containing 5 × 2 ml glass vials.
    -   Intended to let customers test fragrances before buying a
        full-size bottle.
    -   Purchase-price credit toward a qualifying full-size bottle is a
        proposed core offer; exact rules remain to be confirmed.
5.  **Curated Duo Sets**
    -   Day-and-night fragrance or layering pairings.
6.  **Gift Packaging**
    -   Signature luxury gift boxes.
    -   Custom messaging cards.

### 3.2 Catalogue taxonomy

The supplied plan contains three ways of organizing products: product
type/concentration, scent family, and discovery/gifting. These should
work as browse dimensions and collections rather than forcing each
product into only one category.

#### A. Fragrances --- The Core Collection

**By concentration** - Extrait de Parfum --- stated 25%--30% oil
blend. - Eau de Parfum --- stated 18%--22% oil blend.

**By size/format** - Full bottles: 50 ml and 100 ml. - Travel atomizers:
10 ml.

#### B. Scent Families --- The Discovery Bar

-   **Woody & Oud:** deep, grounding, and sophisticated.
-   **Fresh & Citrus:** crisp, uplifting, and energetic.
-   **Amber & Spicy:** warm, sensual, and rich.
-   **Floral & Musky:** soft, nocturnal, and elegant.

#### C. Discovery & Gifting

-   Discovery Sets: 5 × 2 ml sample boxes with redeemable bottle
    vouchers.
-   Curated Duo Sets: day-and-night layering pairings.
-   Gift Packaging: luxury gift boxes with custom messaging cards.

### 3.3 Initial fragrance range

The customer feature requirements refer to **six signature scents**.
Individual fragrance names, descriptions, note pyramids, family
assignments, concentrations, sizes, SKUs, prices, and stock quantities
have not yet been supplied.

### 3.4 Product information requirements

Each fragrance product should be able to store, where applicable: -
Product name and unique SKU. - Product type and concentration. -
Available sizes or volume variants. - Price and volume-based pricing. -
Scent family. - Top, heart, and base notes. - Product description and
intended occasion. - Product photographs and gallery assets. - Stock
quantity and availability. - Product status (draft, active, archived). -
Related products, duo pairings, or discovery-set relationships.

The stated concentration ranges are supplied business requirements.
Product claims and label information should be checked against the
actual formulation and applicable requirements before publication.

## 4. Business model and selling approach

Vespera is planned as a single-brand D2C store. No third-party seller
marketplace is currently planned.

The proposed sales approach includes: - Full-size fragrance purchases. -
10 ml travel atomizers. - Discovery sample sets. - Curated day/night duo
sets. - Gift packaging and custom message cards. - Promotional launch
discount codes. - Discovery Set purchase-price credit toward a
qualifying full-size bottle.

### Discovery Set credit rules to confirm

The stated concept is that the purchase price of a Discovery Sample Set
is fully credited toward a full-sized bottle purchase. Before
implementation, decide: - Whether credit covers item price only or also
shipping/tax. - Whether it is a unique single-use coupon or account
wallet credit. - Whether it applies to any full-size bottle or selected
products. - Whether a minimum order value applies. - Whether it has an
expiry date. - Whether it can combine with other coupons. - How returns,
cancellations, and refunds affect the credit. - How guest buyers receive
and redeem the voucher.

Until confirmed, this remains a required business concept with
redemption rules pending.

## 5. Design direction and user experience

### Visual direction: Luxury Editorial Fragrance Boutique

The visual direction is defined by the project's `DESIGN.md`, which was
based on the supplied reference screenshot and adapted as an original
Vespera identity rather than copied. **`DESIGN.md` is the binding design
authority for all visual decisions.**

Core characteristics: - Warm cream and ivory backgrounds. - Deep forest
green for buttons, badges, and the footer. - Champagne-gold accents
(used sparingly). - The arch motif on hero, tiles, and product cards. -
Elegant serif display typography paired with clean sans-serif interface
text. - Large editorial fragrance photography. - Generous whitespace and
restrained decorative details. - Smooth, subtle micro-interactions. -
Clear product presentation and accessible shopping controls.

### Design principles

1.  Premium visual quality without sacrificing readability.
2.  Product and scent information should remain easy to find.
3.  Editorial imagery should support, not obstruct, shopping tasks.
4.  Motion should be subtle and purposeful.
5.  Mobile shopping should be a first-class experience.
6.  Use original Vespera assets, copy, and brand details.

The separate `DESIGN.md` is intended to contain detailed visual tokens,
typography, layout, components, motion, responsive rules, and a design
quality checklist.

## 6. Customer-facing features

### 6.1 Public browsing and discovery

-   No login required to browse.
-   Visitors can browse the six planned signature scents.
-   Visitors can read brand stories.
-   Visitors can view olfactory ingredient/note pyramids.
-   Visitors can browse categories and scent families.

### 6.2 Search and filters

-   Instant product search.
-   Filter by scent family: Woody & Oud, Fresh & Citrus, Amber & Spicy,
    Floral & Musky.
-   Filter by concentration: Extrait de Parfum and Eau de Parfum.

### 6.3 Scent Finder

An interactive Scent Finder is a key differentiating feature: - Guided
visual quiz on the homepage. - Personalized matches based on mood,
occasion, and projection preference. - Recommendations for suitable
fragrances. - Matching layering/duo recommendations.

**Scope clarification required:** The requirements mention both a
"4-step guided quiz" and a "30-step Scent Finder Quiz." These conflict
and are not treated as a finalized specification. Initial
recommendation: a short four-stage customer journey, with the number of
questions within those stages decided after the quiz logic is mapped.
Confirm whether "30-step" means 30 questions, 30 screens, or another
concept.

### 6.4 Wishlist

-   Heart control on product cards.
-   Visitors can save favourites.
-   Wishlist should synchronize with the customer's account after login.
-   Guest wishlist persistence and merge rules after login remain to be
    decided.

### 6.5 Slide-out mini cart

-   Show cart contents and quantities.
-   Update cart totals.
-   Show a free-shipping progress indicator.
-   Reflect eligible volume-pricing changes.
-   Offer an optional complimentary 2 ml sample vial.
-   Provide a clear route to checkout.

Rules to confirm: free-shipping threshold, sample eligibility and
selection, volume-pricing tiers, and whether the drawer opens after
every add-to-cart action.

### 6.6 Authentication and checkout

**Account access** - Account icon in the top-right header. - Minimal
login drawer or panel. - Email OTP and phone OTP sign-in requested for
returning customers. - No account required for public browsing.

**Guest checkout** - First-time customers can purchase without forced
upfront registration. - Collect required shipping and payment details. -
Offer account creation or linking after purchase where appropriate.

**Authentication decisions pending** - Authentication provider and
supported OTP channels. - Whether email OTP, phone OTP, or both launch
initially. - OTP expiry, resend rules, rate limits, abuse prevention,
and recovery. - How guest orders are associated with a later-created
account.

### 6.7 Payments and promotions

Preferred provider: **Razorpay**.

Requested payment methods: - UPI, including Google Pay, PhonePe, and
Paytm where supported by the provider. - Debit and credit cards. - Net
banking. - Wallets where supported. - Cash on Delivery (COD).

Additional requirements: - Secure payment handling. - Promotional launch
discount codes. - Clear payment status and order confirmation. - Refund
status visibility where applicable.

Provider availability, fees, merchant eligibility, supported methods,
and COD arrangements must be confirmed.

### 6.8 Orders and post-purchase

-   Order confirmation.
-   Order history.
-   Order status visibility.
-   Real-time courier shipment tracking for Pan-India deliveries,
    subject to courier integration and available tracking data.
-   Self-service cancellation requests.
-   Self-service return requests.
-   Customer support access.

### 6.9 Customer profile dashboard

For signed-in customers: - Saved delivery addresses. - Order history. -
Wishlist. - Reward points, if the reward program is finalized. -
Discovery Set voucher credits. - Return and cancellation requests. -
Relevant profile information.

Reward-point earning, redemption, expiry, and accounting rules are not
yet defined.

### 6.10 Reviews and ratings

-   Customer ratings and written reviews.
-   Verified-buyer indicator.
-   Review dimensions may include scent longevity, sillage, and note
    accuracy.
-   Moderation, reporting, editing, and eligibility rules must be
    defined.
-   Only label reviews as verified when purchase verification supports
    that claim.

## 7. Admin dashboard requirements

### 7.1 Dashboard and analytics

-   Daily and monthly gross sales.
-   Order volume.
-   Average order value (AOV).
-   Conversion rates.
-   Best-selling fragrances.
-   Best-selling Discovery Sets.
-   Graphs for product and collection performance.

**Access restriction:** Sensitive revenue and financial analytics must
be available only to the master Admin unless a future permission policy
explicitly changes this.

Metric definitions and data sources should be agreed before analytics
are treated as business reporting.

### 7.2 Catalogue and inventory management

-   Add, edit, and archive perfumes, travel atomizers, and discovery
    kits.
-   Manage product details and descriptions.
-   Manage scent notes and olfactory pyramids.
-   Assign fragrance families.
-   Manage concentration percentages.
-   Manage sizes and variants.
-   Manage pricing and volume tiers.
-   Manage product images.
-   Update stock quantities.
-   View automated low-stock alerts.
-   Manage incoming batch stock information.

The requirements mention multi-tier pricing for 10 ml, 50 ml, and 100
ml. Confirm which product types are offered in each size and whether
each fragrance is available in all formats.

### 7.3 Order and fulfilment management

-   View and filter orders.
-   Manage statuses: Pending, Processing, Shipped, Delivered, Cancelled.
-   View order details and customer information.
-   Generate GST-compliant invoices after GST configuration is
    confirmed.
-   Generate shipping labels through the selected courier integration.
-   Manage return, exchange, cancellation, and refund requests.
-   Update fulfilment and tracking information.

Additional statuses may be required for payment failures, refunds,
returned shipments, and delivery exceptions.

### 7.4 Customer management

-   View customer profiles.
-   View order history.
-   View lifetime spend.
-   View saved addresses where permitted.
-   Review support requests.
-   Manage customer service cases.

Access to personal information should be limited to staff who need it
for their role.

### 7.5 Discount and promotion management

-   Create percentage discounts.
-   Create fixed-amount discounts.
-   Schedule promotional codes.
-   Create launch vouchers.
-   Define validity and usage limits.
-   Track redemption.

Discovery Set credits should have distinct rules and tracking so they
are not confused with general promotional coupons.

### 7.6 Customer support

-   Track customer support tickets.
-   Associate a ticket with an order where relevant.
-   Track ticket status and assignment.
-   Maintain an operational record of responses and resolution.

Support channels, ticket statuses, and response ownership are not yet
specified.

### 7.7 Website content management

Admin should be able to manage: - Homepage banners. - Campaign
content. - Brand stories. - Product and collection content. -
Promotional messages. - Selected editorial sections.

Define which content areas must be editable through the admin dashboard
at launch.

## 8. Staff management and permissions

Separate Admin and Staff accounts with role-based access control (RBAC)
are required.

### 8.1 Master Admin

Proposed responsibilities: - Full store administration. - Manage staff
accounts and permissions. - Manage products, categories, prices, and
inventory. - Manage orders, refunds, and promotions. - Manage website
content and settings. - Access financial and revenue analytics. - Manage
integrations and operational settings.

### 8.2 Store Manager

-   Oversee inventory and orders.
-   Coordinate store operations.
-   Access only operational information granted by the Admin.

Whether Store Managers can access sales totals or customer lifetime
spend must be decided. Profit margins and sensitive financial analytics
are restricted to the master Admin by the supplied requirement.

### 8.3 Fulfilment Staff

Allowed tasks: - View relevant live orders. - Print shipping labels. -
Update shipment and delivery statuses. - Access customer and shipping
information required to fulfil orders.

Restrictions: - Cannot delete products. - Cannot change store
settings. - Cannot view profit margins. - Cannot access restricted
financial analytics.

### 8.4 Inventory Staff

Allowed tasks: - Update stock counts. - Assist with incoming batch
shipments. - Maintain inventory records within assigned permissions.

Restrictions for product deletion, price editing, and stock adjustments
beyond normal receiving workflows must be defined.

### 8.5 RBAC principles

-   Use individual staff accounts; do not share administrator
    credentials.
-   Grant minimum permissions needed for each role.
-   Restrict sensitive analytics to master Admin.
-   Record important administrative actions where feasible.
-   Review and revoke access when responsibilities change.
-   Define view, create, edit, approve, and delete permissions for each
    resource.

A detailed permission matrix remains to be finalized.

## 9. Payments, delivery, and fulfilment

### 9.1 Payment preference

Razorpay is the preferred payment provider. Requested methods are UPI,
Google Pay, PhonePe, Paytm where supported, debit/credit cards, net
banking, supported wallets, and COD.

Merchant onboarding, fees, settlement, refunds, provider-supported
methods, and COD handling require confirmation.

### 9.2 Delivery region

-   Intended coverage: India-wide.
-   Courier partner/integration: undecided.
-   Shiprocket is mentioned as an example, not a finalized provider.
-   Shipping rates, delivery estimates, tracking, returns pickup, and
    COD serviceability need to be defined.

### 9.3 Shipping rules to decide

-   Free-shipping threshold.
-   Flat-rate or weight/zone-based shipping.
-   Remote-area surcharges.
-   COD availability and any COD fee.
-   Dispatch handling time.
-   Return and exchange shipping policy.
-   Courier serviceability checks.
-   Packaging and damage/loss process.

## 10. GST and invoicing

**Requirement:** GST invoices are required.

Business and tax details not yet provided: - Legal business name. - GST
registration status and GSTIN, if registered. - Registered business
address. - Invoice numbering approach. - Applicable product tax
classifications and rates. - Place-of-supply and tax treatment rules. -
Whether displayed prices are tax-inclusive. - Credit note and refund
invoice handling. - Accounting/export requirements.

Do not assume GST registration or invent a GSTIN or tax rate. Invoice
rules must be configured using confirmed business details and
appropriate professional guidance before live sales.

## 11. Technical stack and platform preferences

The user specified this preferred stack:

  -----------------------------------------------------------------------
  Layer                   Preference              Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend framework      React                   Customer storefront and
                                                  admin interface

  Build tool              Vite                    Frontend development
                                                  and production build

  Styling                 Tailwind CSS            Responsive styling and
                                                  design system

  Backend services        Supabase                Database,
                                                  authentication,
                                                  storage, and backend
                                                  services

  Database                Supabase PostgreSQL     Products, customers,
                                                  orders, inventory, and
                                                  related records

  Hosting                 Paid plan for           Production host must allow
                          production (see §0)     commercial use; free tier OK
                                                  for dev/staging

  Payment gateway         Razorpay                Payment processing,
                                                  subject to merchant
                                                  onboarding

  Courier integration     To be decided           Shipping labels,
                                                  fulfilment, and
                                                  tracking
  -----------------------------------------------------------------------

### Technical clarification

The phrase "backend React Vite with Supabase" is documented as **React +
Vite for the frontend, with Supabase as the backend service platform**.
Vite is a build tool, not itself a backend.

### Hosting decision

> **Superseded by R-10 in §0:** production runs on paid plans. The paragraph below is the original v1 text, kept for history.

The user prefers free hosting through Vercel or Render. The final choice
remains open. Compare current free-tier limits, deployment workflow,
custom-domain support, build limits, bandwidth, availability behavior,
and project requirements before selecting. A React/Vite frontend can be
deployed as a static site; Supabase is a separate backend service with
its own plan and usage limits. Do not assume a free tier will be
sufficient for production traffic or all integrations.

### Architecture decisions still open

-   Final hosting provider: Vercel or Render.
-   Supabase project region.
-   Authentication provider and OTP configuration.
-   Storage strategy for product and campaign images.
-   Backend validation and privileged operations strategy.
-   Email provider for OTP, order confirmations, and notifications.
-   Courier provider and integration method.
-   Monitoring, backups, and recovery approach.
-   Domain registration and DNS configuration.

## 12. Security, privacy, and operational requirements

Recommended baseline requirements for a store handling customer and
payment information: - Never store raw card details in the Vespera
application database. - Use the payment provider's secure payment
flow. - Enforce authorization on the backend, not only by hiding admin
UI controls. - Apply Supabase Row Level Security (RLS) policies to
customer and business data. - Restrict staff access according to
assigned roles. - Keep privileged service credentials out of
browser-accessible frontend code. - Validate important order, price,
voucher, inventory, and payment operations in trusted backend
services. - Verify payment-provider callbacks/webhooks before changing
payment status. - Protect OTP flows against abuse and excessive
requests. - Collect only necessary customer information. - Publish clear
privacy, shipping, returns, cancellation, and terms information. -
Define data retention and account deletion processes. - Maintain backups
and an appropriate incident/recovery plan.

These are planning requirements, not a completed security review.

## 13. Initial functional scope

### Customer storefront

-   Homepage with editorial brand presentation.
-   Browse six planned signature scents.
-   Product listing and product detail pages.
-   Scent-family and concentration filters.
-   Search.
-   Brand story and fragrance note pyramids.
-   Scent Finder quiz.
-   Discovery Sets and voucher-credit journey.
-   Curated Duo Sets and gifting.
-   Wishlist.
-   Slide-out cart.
-   Guest checkout.
-   OTP account access.
-   Payment integration.
-   Order confirmation and tracking.
-   Customer profile and order history.
-   Reviews and ratings.
-   Return and cancellation requests.

### Admin application

-   Admin authentication.
-   Dashboard and analytics.
-   Product and category management.
-   Scent metadata and variant management.
-   Pricing and volume tiers.
-   Inventory and low-stock alerts.
-   Order and fulfilment management.
-   Shipping label and tracking operations.
-   Customer records.
-   Discounts and voucher management.
-   Return, exchange, cancellation, and refund management.
-   Support ticket tracking.
-   Homepage and content management.
-   Staff account and role management.

### Staff capabilities

-   Fulfilment operations.
-   Inventory updates.
-   Permission-controlled order access.
-   Role-restricted data and actions.

## 14. Non-functional requirements

-   Responsive desktop, tablet, and mobile layouts.
-   Accessible navigation, labels, contrast, and keyboard interactions.
-   Fast-loading, optimized product imagery.
-   Consistent design tokens and reusable UI components.
-   Clear loading, empty, success, and error states.
-   Reliable cart and checkout behavior.
-   Secure handling of customer and order data.
-   Backend-enforced permissions.
-   Maintainable product and order data structures.
-   Clear operational feedback for staff.
-   Graceful handling of payment and courier integration failures.

## 15. Open decisions and clarification register

  -------------------------------------------------------------------------------
  Area                    Current status                 Decision required
  ----------------------- ------------------------------ ------------------------
  Brand/domain            Vespera; `vesperascent.com`    Confirm domain
                          mentioned                      ownership/registration

  Six signature scents    Count specified                Names, notes, families,
                                                         descriptions, SKU,
                                                         prices, stock

  Scent Finder            Both 4-step and 30-step        Clarify whether 30 means
                          descriptions supplied          questions, screens, or
                                                         another scope

  Discovery credit        Full sample-set price credited Eligibility, expiry,
                          toward full-size bottle        shipping/tax treatment,
                                                         stacking, refunds

  Reward points           Mentioned in customer          Earning/redemption
                          dashboard                      rules; launch or later
                                                         phase

  Free shipping           Progress bar required          Threshold and exceptions

  Complimentary sample    Cart option requested          Sample selection and
                                                         eligibility rules

  Volume pricing          Dynamic updates requested      Exact tiers and
                                                         qualifying products

  Guest wishlist          Guest save and account sync    Guest persistence and
                          requested                      merge behavior

  OTP login               Email or phone OTP requested   Provider, channels,
                                                         expiry, rate limits,
                                                         recovery

  Payment                 Razorpay preferred             Merchant onboarding and
                                                         enabled methods

  COD                     Requested                      Serviceability, fees,
                                                         order verification,
                                                         returns

  Courier                 India-wide delivery intended   Select provider;
                                                         Shiprocket is only an
                                                         example

  GST                     GST invoices required          Registration status,
                                                         GSTIN, legal details,
                                                         tax rules

  Staff roles             Admin, Store Manager,          Final permission matrix
                          Fulfilment Staff, Inventory    
                          Staff examples                 

  Admin analytics         Financial data restricted to   Exact metrics and access
                          master Admin                   policy

  Support tickets         Tracking requested             Channels, assignment,
                                                         statuses, SLA

  Hosting                 Vercel or Render free tier     Select after comparing
                                                         current plan limits

  Supabase                Preferred backend              Region, RLS, storage,
                                                         backup plan

  Budget                  Not decided                    Domain, payment fees,
                                                         shipping, email, hosting
                                                         and other costs

  Platform                React/Vite/Tailwind/Supabase   Confirm final hosting
                          preference                     and service
                                                         configuration
  -------------------------------------------------------------------------------

## 16. Recommended delivery priorities

### Phase 1 --- Business and catalogue foundation

-   Confirm the six signature scents and product data.
-   Confirm product sizes, SKUs, pricing, and inventory.
-   Confirm sample-set contents and voucher rules.
-   Confirm legal business and GST details.
-   Confirm shipping and returns policies.

### Phase 2 --- Core storefront and shopping

-   Establish brand-led homepage and navigation.
-   Implement catalogue, product details, search, and filters.
-   Implement cart, guest checkout, and customer account access.
-   Configure payment and order confirmation flows.

### Phase 3 --- Differentiating fragrance experience

-   Implement Scent Finder after quiz scope and recommendation logic are
    approved.
-   Implement Discovery Set voucher credit.
-   Add duo recommendations and gifting options.
-   Add wishlist and customer reviews.

### Phase 4 --- Operations and administration

-   Implement admin catalogue, inventory, orders, and fulfilment.
-   Implement staff accounts and role-based permissions.
-   Add courier integration and tracking.
-   Add customer support, returns, refunds, and content management.
-   Add reporting and analytics with restricted access.

### Phase 5 --- Launch readiness

-   Verify GST invoice configuration.
-   Test payment success, failure, refund, and webhook scenarios.
-   Test shipping, tracking, cancellation, and return workflows.
-   Test guest checkout and account linking.
-   Test access controls and data privacy.
-   Test responsive layouts and accessibility.
-   Verify backups, monitoring, and production hosting capacity.

This phase order is a planning recommendation; final sequencing depends
on confirmed business rules and integration availability.

## 17. Project success criteria

The project is ready for launch evaluation when: 1. Customers can browse
the catalogue without signing in. 2. Customers can find fragrances using
search and approved filters. 3. Product pages display accurate product,
size, price, and scent information. 4. Customers can complete guest
checkout using enabled payment methods. 5. Orders and payment statuses
are recorded reliably. 6. The agreed Discovery Set credit rules work
correctly. 7. Customers can access orders and relevant post-purchase
services. 8. Admin can manage products, stock, orders, promotions, and
content. 9. Staff can perform assigned tasks without accessing
restricted functions or data. 10. Shipping, tracking, returns, and
invoice workflows operate according to confirmed policies. 11. The site
is usable on mobile and desktop, with appropriate accessibility and
performance. 12. Security and operational checks are completed before
accepting live orders.

## 18. Final project summary

**Vespera** is planned as a premium, single-brand D2C fragrance
e-commerce store for the Indian market. It will offer six planned
signature scents across Extrait de Parfum and Eau de Parfum, with 50 ml
and 100 ml full bottles, 10 ml travel atomizers, 5 × 2 ml discovery
sample sets, curated duo sets, and luxury gift packaging.

Its customer experience will combine a warm, luxury-editorial visual
identity with public product browsing, scent-family and concentration
filters, a guided Scent Finder, wishlist, a slide-out mini cart, guest
checkout, OTP account access, Razorpay payments, order tracking,
customer reviews, and a profile dashboard. A Discovery Set credit
program is intended to encourage customers to sample before purchasing a
full-size fragrance.

The administration system will support catalogue and inventory
management, order fulfilment, analytics, promotions, customer service,
website content, and role-based staff operations. Sensitive financial
analytics are reserved for the master Admin.

**Preferred technology:** React + Vite + Tailwind CSS for the frontend;
Supabase for backend services and PostgreSQL; Vercel or Render free-tier
hosting to be evaluated and selected. Razorpay is the preferred payment
gateway. The courier provider remains undecided.

This document captures requirements supplied so far, adds clearly
labelled recommendations, and preserves unresolved decisions for
confirmation. It is a project planning baseline---not a claim that
legal, tax, payment, shipping, or production-readiness decisions have
already been completed.
