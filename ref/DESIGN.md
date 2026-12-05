# DESIGN.md — Vespera · Premium Fragrance E-Commerce (v2, binding)

> **Purpose:** Primary design blueprint for building the storefront. An AI coding agent should be able to implement the full visual and UX system from this file alone, without re-consulting the reference screenshot.
>
> **Scope:** Design direction and specification only. No code, no coding prompt.


---

## Vespera Binding Addendum (owner-confirmed — overrides anything below that conflicts)

This document is the **binding design authority** for Vespera. The owner has confirmed the design in this file (cream + forest green + champagne gold, arch motif, serif-led editorial type) is the design to be built. Where `PROJECT_OVERVIEW.md` describes colors differently, **this file wins on all visual matters**; `PROJECT_OVERVIEW.md` wins on business facts.

| # | Decision | Detail |
|---|---|---|
| V-1 | **Brand** | **Vespera.** `{BRAND}` below means Vespera. No reference-brand name, logo, or imagery anywhere. |
| V-2 | **Palette** | Exactly the §2 palette (cream, forest green, champagne gold, blush, warm ink). The espresso-brown palette mentioned in the overview is **not used**. |
| V-3 | **Scent-family tiles** | "Shop by Mood" becomes **"Shop by Scent"** with **five arch tiles**: **Woody & Oud · Fresh & Citrus · Amber & Spicy · Floral & Musky · Discovery Sets**. Tile tints: Woody & Oud → warm tan; Fresh & Citrus → olive-lime; Amber & Spicy → amber-caramel; Floral & Musky → soft blush; Discovery Sets → forest green with a gold hairline (the one dark tile). §2.3 and §5.2 apply to these. Everywhere below, read "Mood tile" / "Shop by Mood" as "Scent tile" / "Shop by Scent". |
| V-4 | **Category/filters** | Only Vespera's catalogue: scent family, concentration (Extrait de Parfum, Eau de Parfum), size/format (10 ml, 50 ml, 100 ml, sample sets, duo sets, gift packaging). |
| V-5 | **Frontend technology** | The app is a **React + Vite single-page app** with Supabase. Sections of this file that mention server rendering or Next.js apply as **prerendering + route metadata** instead (see §16.1). |
| V-6 | **Currency** | INR (₹) with Indian digit grouping. Multi-currency is not a launch requirement. |
| V-7 | **Product facts** | Concentrations, sizes, notes, prices, and claims come from the owner; the design must never hard-code them. Placeholder content must be visibly labelled in the admin and removed before launch. |
| V-8 | **Extra sections kept** | Reviews and gifting sections stay. Reward-points UI is **excluded at launch**. |

---

## 0. How to Read This Document

### 0.1 Confidence labels

Every specification carries one of these labels where it matters:

| Label | Meaning |
|---|---|
| **[V] Visible** | Directly observable in the reference screenshot (layout, content types, shapes, structure, general color families). |
| **[E] Estimated** | A value (HEX, px, font size, shadow, radius) inferred by eye from a static image. Treat as a sensible starting point, not a measurement. Tune visually. |
| **[I] Inferred** | Behavior that cannot be seen in a screenshot (hover, animation, responsive, accessibility). Recommended by the designer based on premium e-commerce conventions. |
| **[R] Recommended** | A deliberate improvement or divergence from the reference, made to improve usability, accessibility, conversion, or originality. |

### 0.2 Assumptions about the project

The brief did not specify the exact brand name or catalog, so this document assumes:

- **Category:** Premium fragrance / beauty-adjacent lifestyle products (the reference is a perfume brand). The system also scales to candles, skincare, home scent, jewelry, and other "considered luxury" categories — see §13.6 for category adaptation notes.
- **Brand:** The brand is **Vespera** (V-1). `{BRAND}` in this document means Vespera. The reference brand shown in the screenshot must **not** be reused anywhere.
- **Market:** Global, with currency flexibility. The reference shows USD; the project owner is based in India, so the system must support ₹ (INR) and other currencies (see §7.5).
- **Platform:** Responsive web storefront, desktop-first visual design with mobile-first implementation.

If the real product category differs, keep the *system* (tokens, shapes, spacing, motion) and swap imagery and copy.

---

## 1. Design Philosophy & Visual Direction

### 1.1 What the reference is [V]

A **soft-luxury, botanical-editorial** fragrance storefront. It reads as a magazine spread meeting a boutique counter: warm cream surfaces, deep olive green anchors, metallic gold accents, floral and ingredient photography, and a signature **arch (portal) motif** repeated across the hero, category tiles, and product cards.

### 1.2 Core pillars

1. **Quiet luxury, not loud luxury.** Warmth, softness, and restraint. Large amounts of cream negative space; gold used sparingly as punctuation, never as a fill for large areas.
2. **The Arch as brand device.** Rounded-top arch shapes frame hero imagery, category tiles, and product stages. It evokes doorways, perfume-bottle silhouettes, and architectural elegance. This is the single most recognizable visual idea and must be applied consistently.
3. **Botanical storytelling.** Imagery shows the *ingredients and mood* (flowers, wood, vanilla, citrus, leaves), not only the bottle. Photography sells a feeling first, a product second.
4. **Serif-led editorial voice.** A high-contrast serif for emotion, a clean geometric/humanist sans for function. A single script-style flourish for emphasis in one place per page.
5. **Light, depth, and reflection.** Soft directional light, gentle shadows, marble/water reflections, and layered foliage create tactile depth without heavy UI effects.
6. **Dark green as the grounding color.** Used for primary buttons, badges, and the footer to anchor an otherwise airy page.

### 1.3 Emotional keywords

*Elegant · Warm · Intimate · Botanical · Refined · Calm · Feminine-leaning but gender-flexible · Timeless*

### 1.4 How this project must differ from the reference [R]

The goal is **inspiration, not duplication.** To keep the result original:

| Reference element | Our adaptation |
|---|---|
| Name, logo (lotus/flower mark), tagline "Discover the Art of Fragrance" | Entirely original brand mark, name, and hero headline. |
| Olive green + gold + cream | Keep the *warm-luxury family* but shift the specific hues (e.g., a slightly deeper, cooler "forest/moss" green and a more champagne-leaning gold), so the brand is distinguishable. Values in §2. |
| Identical arch shape on every tile | Keep the arch, but introduce a **secondary shape language** (oval "pebble" crops for editorial images, circular badges) so the system has a signature rather than a single repeated trick. |
| Stock-like bottle photography | Use the project's own product photography; follow the lighting recipe in §13, not the exact scenes. |
| "Luxury in Every Spray" circular badge | Replace with a brand-specific seal (e.g., batch/craft claim) — keep the circular, gold-ring, dark-fill construction. |
| Footer newsletter layout | Keep the pattern (strong conversion moment) but restructure content and add legal/payment/trust rows. |

---

## 2. Color System

All HEX values are **[E] Estimated** from the screenshot unless marked otherwise, then adjusted **[R]** for originality and contrast. Final brand colors may be refined with swatches in context.

### 2.1 Core palette

| Token | Role | HEX | Notes |
|---|---|---|---|
| `color-cream-50` | Lightest page highlight | `#FBF6EE` | Top-lit areas, card highlights. |
| `color-cream-100` | **Primary page background** | `#F5EDE0` | Dominant surface (~65% of the page). [E] |
| `color-cream-200` | Secondary surface / tinted sections | `#EBDFCC` | Section bands, product-card stage backgrounds. [E] |
| `color-cream-300` | Borders on cream, dividers | `#DCCCB2` | Hairlines, input borders. [E] |
| `color-forest-900` | **Footer / deepest anchor** | `#1C2618` | Footer base, text on light when maximum contrast needed. [E] |
| `color-forest-800` | **Primary button, badges, dark UI** | `#243020` | Pill buttons, badge fill. [E] |
| `color-forest-600` | Hover/active for dark elements, link color | `#3A4A33` | [R] |
| `color-forest-400` | Leaf-green accent, citrus/fresh tile tint | `#7A8B62` | [E] |
| `color-gold-500` | **Primary accent (metallic)** | `#C9A15B` | Subscribe button, rings, icons, hairlines. [E] |
| `color-gold-400` | Light gold highlight | `#DDB878` | Button hover highlight, gradient top. [E] |
| `color-gold-700` | Deep gold (text-safe) | `#8C6A2B` | Gold as text on cream (passes contrast, see §15). [R] |
| `color-blush-300` | Rose/floral accent | `#E9B5AE` | Floral tile tint, sale/limited tags. [E] |
| `color-blush-500` | Stronger rose | `#D98B86` | Rare accent; "Rose" product tint. [E] |
| `color-ink-900` | Primary text on light | `#2B261F` | Warm near-black, never pure `#000`. [E] |
| `color-ink-600` | Secondary text | `#5E564A` | Descriptions, captions. [E] |
| `color-ink-400` | Tertiary / placeholder | `#8A8070` | Placeholder text, disabled. Large text only for contrast. [R] |
| `color-white` | Pure white | `#FFFFFF` | Reserved for input fields, modals, and glass highlights. |

### 2.2 Semantic colors [R]

The reference shows none of these (a screenshot of a homepage rarely does), but a real store needs them. Keep them desaturated to fit the palette.

| Token | HEX | Use |
|---|---|---|
| `color-success` | `#4F7A4A` | In stock, order confirmed, valid input. |
| `color-warning` | `#B7822A` | Low stock ("Only 3 left"), shipping notice. |
| `color-error` | `#A8463D` | Form errors, out-of-stock messaging. |
| `color-info` | `#4B6A78` | Informational banners. |

### 2.3 Scent-family color mapping [V/E → adapted for Vespera, see V-3]

The reference uses a tinted background per scent family. Reuse this as a **wayfinding system**:

| Mood | Tile tint (estimated) | Dominant imagery |
|---|---|---|
| Floral & Musky | `#E8CFC3` → soft blush-cream | White/pink blooms, soft musk textures |
| Woody & Oud | `#C9A98A` → warm tan | Wood chips, bark, oud resin |
| Amber & Spicy | `#C7A27C` → amber-caramel | Amber resin, vanilla, spices |
| Fresh & Citrus | `#B9B56A` → olive-lime | Lemon, bergamot, green leaves |
| Discovery Sets | `#243020` → forest green with `#C9A15B` hairline | Sample vials in an open gift box |

Product-card stage backgrounds follow the same tint logic, lightened to ~40% over cream.

### 2.4 Gradients [E/R]

| Name | Definition | Use |
|---|---|---|
| `gradient-hero-wash` | Radial, warm white (`#FFFFFF` at ~50%) from the top-left fading to transparent over cream | Simulates window light behind hero. |
| `gradient-tile-scrim` | Linear, bottom-up: transparent → `rgba(36,48,32,0.55)` over the lower ~45% of tile | Makes mood-tile labels readable. [V that a scrim exists; E on values; R on stronger opacity for contrast] |
| `gradient-gold-button` | Linear vertical `#DDB878` → `#C9A15B` | Gold CTA fill. Subtle: ≤12% difference. |
| `gradient-footer-depth` | Linear vertical `#243020` → `#1C2618` | Footer background richness. |
| `gradient-section-fade` | Cream → slightly deeper cream, 180° | Soft section transitions in place of hard lines. |

### 2.5 Color usage ratios [E]

- Cream family: ~65%
- Photography (flowers, wood, bottles): ~20%
- Forest green: ~10% (buttons, badge, footer)
- Gold: ~3% (accents only)
- Blush/other: ~2%

### 2.6 Dark mode

**Not recommended for launch.** The reference is a light-warm brand; dark mode would dilute it. The footer already provides the dark moment. If added later, derive from `forest-900` backgrounds with cream text and keep gold accents. [R]

---

## 3. Typography System

### 3.1 Observed type voice [V]

- **Display headline:** Elegant high-contrast serif (didone/transitional feel) in a dark tone. Large, tight leading.
- **Script flourish:** One word ("Fragrance") in a flowing italic/calligraphic script, noticeably larger, overlapping the serif line above. Used **once** on the page.
- **Section titles:** The same serif at medium size ("Featured Fragrances", "Crafted with Passion, Inspired by You").
- **Eyebrow labels:** Small, wide-tracked uppercase sans ("TIMELESS ELEGANCE", "SHOP BY MOOD", "OUR SIGNATURE COLLECTION").
- **Body & UI:** Clean humanist/geometric sans, light-to-regular weight.
- **Product names:** Sans, medium weight; descriptor line smaller and lighter.

### 3.2 Recommended font stack [R]

Free, commercially licensed Google Fonts are recommended so the agent can implement without license friction. Each has a graceful fallback.

| Role | Primary recommendation | Alternate | Fallback stack |
|---|---|---|---|
| **Display serif** | **Cormorant Garamond** (weights 400, 500, 600) | Playfair Display, Fraunces | Georgia, "Times New Roman", serif |
| **Script accent** | **Pinyon Script** or **Italianno** | Great Vibes, Allura | cursive, Georgia italic |
| **Sans (UI/body)** | **Jost** (400, 500) or **Manrope** | DM Sans, Inter | system-ui, -apple-system, "Segoe UI", sans-serif |
| **Numerals (prices)** | Sans (tabular numerals on) | — | — |

> **Differentiation note [R]:** The reference's serif resembles a refined editorial serif with a signature script. Choosing Cormorant + Pinyon (or equivalents) keeps the character without cloning a specific typeface. Use script **only** in the hero and at most one more feature moment.

Load rules: `font-display: swap`, subset to Latin (+ Devanagari if Indian-language support is added), preload the display serif and the sans body weight used above the fold.

### 3.3 Type scale

Sizes are **[E]** (the screenshot is ~736px wide; values are projected to a 1440px desktop canvas). Use fluid scaling between breakpoints.

| Token | Desktop | Tablet | Mobile | Weight | Line height | Letter spacing | Case | Usage |
|---|---|---|---|---|---|---|---|---|
| `display-hero` | 76–88px | 60px | 42–46px | 400–500 | 1.02–1.08 | −0.01em | Sentence/Title | Hero headline (serif) |
| `display-script` | 100–120px | 80px | 56–64px | 400 | 0.9 | 0 | — | Script word in hero |
| `h1` | 56px | 46px | 36px | 500 | 1.1 | −0.005em | Title | Page headers (collection pages) |
| `h2` | 44px | 38px | 30px | 500 | 1.15 | 0 | Title | Section titles |
| `h3` | 32px | 28px | 24px | 500 | 1.2 | 0 | Title | Sub-section, story headline |
| `h4` | 24px | 22px | 20px | 500 | 1.25 | 0 | Title | Card titles, drawer headers |
| `body-lg` | 20px | 19px | 18px | 400 | 1.6 | 0 | — | Hero subtext, lead paragraphs |
| `body` | 17px | 16px | 16px | 400 | 1.65 | 0 | — | Standard paragraphs |
| `body-sm` | 15px | 15px | 14px | 400 | 1.55 | 0 | — | Product descriptor lines, captions |
| `label-eyebrow` | 13px | 12px | 12px | 500 | 1.3 | 0.22–0.3em | UPPERCASE | Eyebrows ("SHOP BY MOOD") |
| `label-nav` | 15px | 15px | — | 400–500 | 1.2 | 0.01em | Title | Nav links |
| `button` | 15px | 15px | 15px | 500 | 1 | 0.02em | Title | Buttons |
| `price` | 20px | 19px | 18px | 500 | 1 | 0 | — | Prices (tabular numerals) |
| `caption` | 13px | 13px | 12px | 400 | 1.4 | 0.01em | — | Fine print, legal |

### 3.4 Typography rules

1. **Never** set long paragraphs in the serif. Serif is for headlines up to ~2 lines.
2. Eyebrow labels always precede serif headlines to create the signature "label → headline → subtext → CTA" stack.
3. Script word is decorative; **it must not be the only carrier of meaning** (the headline must read fully without it for screen readers — wrap script in a presentational element with proper text).
4. Max line length: 60–70 characters for body; 18–24ch for hero subtext.
5. Use tabular/lining numerals for prices so columns align.
6. Minimum body text 16px on mobile (prevents iOS zoom on inputs).
7. Text over images always sits on a scrim or a protected zone (see §9).

---

## 4. Spacing, Grid & Layout System

### 4.1 Base unit

An **8px base unit** with a 4px half-step for fine-tuning. [E — the screenshot's rhythm fits an 8px grid.]

| Token | Value | Typical use |
|---|---|---|
| `space-1` | 4px | Icon-to-text gaps |
| `space-2` | 8px | Tight inline gaps |
| `space-3` | 12px | Button icon gap, small stacks |
| `space-4` | 16px | Card inner padding (compact), grid gutter (mobile) |
| `space-5` | 24px | Card padding, gutter (tablet) |
| `space-6` | 32px | Grid gutter (desktop), block gaps |
| `space-7` | 48px | Section inner spacing |
| `space-8` | 64px | Section padding (mobile/tablet) |
| `space-9` | 96px | Section padding (desktop) |
| `space-10` | 128px | Hero/footer breathing room (large desktop) |

### 4.2 Container & grid

| Property | Value |
|---|---|
| Max content width | **1280px** (text/grid), with hero allowed to bleed to **1440px** [E] |
| Side padding | Desktop 64px · Tablet 32px · Mobile 20px [E/R] |
| Columns | Desktop 12 · Tablet 8 · Mobile 4 |
| Gutter | Desktop 32px · Tablet 24px · Mobile 16px |
| Section vertical padding | Desktop 96px · Tablet 72px · Mobile 56px |

### 4.3 Observed layout rhythm [V]

- Left-aligned text columns paired with large right-side imagery in the hero.
- Section headers are **centered** (eyebrow with flanking hairlines) for Shop by Mood and Featured; the "Our Story" block is left-aligned in a split layout.
- Content areas sit on a continuous cream "sheet" whose top edge has a **soft organic wave curve** separating it from the hero (not a straight line).
- Right-aligned micro-links ("View All →") sit on the same baseline as the section title.

### 4.4 Alignment rules

1. Grid-align everything to the 12-column structure; arch tiles are equal widths.
2. Eyebrow + headline + subtext + CTA are a single left-aligned stack with consistent vertical rhythm (eyebrow → 16px → headline → 20px → subtext → 32px → CTA).
3. Product card text is **centered** within the card; price and cart icon share a horizontal row.
4. Hairlines flanking section titles are ~60–120px wide, gold or ink at 30–40% opacity.

---

## 5. Page Structure (Homepage)

The reference is a single-page homepage. Sections in order, with purpose and specifications:

### 5.0 Section map

| # | Section | Reference [V] | Purpose |
|---|---|---|---|
| 0 | Announcement bar | Not visible | **[R] Added:** shipping/offer message |
| 1 | Header / navigation | Visible | Brand + navigation + utility icons |
| 2 | Hero | Visible | Emotional entry + primary CTA |
| 3 | Shop by Scent (was "Shop by Mood") | Visible | Scent-family wayfinding + Discovery Sets entry |
| 4 | Featured / Signature Collection | Visible | Merchandise bestsellers |
| 5 | Brand story | Visible | Trust, emotion, differentiators |
| 6 | **[R] Social proof / reviews** | Not visible | Added conversion section |
| 7 | **[R] Gifting / sets / discovery** | Not visible | Added AOV driver |
| 8 | Newsletter + Footer | Visible | Lead capture + site map |

> Sections 6–7 are recommended additions that don't exist in the screenshot. They slot between the Story and Footer without breaking the visual rhythm.

### 5.1 Hero

**Observed [V]:** Two-zone composition. Left: eyebrow, huge serif headline with script word, short subtext, dark pill CTA with arrow. Right: a large product bottle on a marble pedestal standing inside a thin gold **arch outline**, surrounded by white roses and baby's-breath, with a reflective water/marble surface below, soft draped fabric behind, and dark foliage at the top-right and left edges. A dark circular badge with a gold ring and a four-point sparkle sits at the arch's top-right.

**Specification:**

- Height: 100vh capped at 880px desktop [E]; min 560px. Mobile ~ auto (content-driven), image first or text first per §12.
- Background: `gradient-hero-wash` over a full-bleed photographic scene (soft fabric, window light). Bottom edge ends in a **wave/curve** that overlaps into the next section.
- Text column: occupies ~5 of 12 columns on desktop, vertically centered, left-aligned.
- Image column: occupies ~7 columns, overlapping and bleeding right. The arch outline is a thin (1.5–2px) gold stroke, ~420px wide × 560px tall [E], layered above the photo and below the badge.
- Badge: 112px diameter [E], `forest-800` fill, 1px `gold-500` ring with 6px inner gap, centered text in serif ("Luxury in Every Spray" in reference — **replace with own claim**) with sparkle icon above.
- CTA: primary dark pill (§8.1). Optional secondary text link ("Find your scent" quiz) [R].
- Headline lockup: eyebrow (`label-eyebrow`) → `display-hero` two lines → `display-script` word overlapping the line above by ~10–15% for the editorial layered look.
- Subtext: `body-lg`, `ink-600`, 2 lines max.

**Improvements [R]:**
- Add a subtle trust microline under the CTA (e.g., "Free shipping over {threshold} · 30-day returns").
- Ensure the headline is real, selectable text, never baked into an image.
- Hero image must have an alt-text-bearing, `<img>`-style element (not CSS background) for the featured product, or a clear descriptive label.

### 5.2 Shop by Scent (adapted from the reference's "Shop by Mood")

**Observed [V]:** A centered eyebrow label flanked by thin lines. Below, **five equal arch-shaped tiles** in one row (for Vespera: the four scent families plus Discovery Sets, see V-3). Each tile shows a lifestyle/ingredient photo (flowers, wood, vanilla, lemon, leaves), a lower gradient scrim, the category name in serif white text, and a small "Shop Now →" micro-link beneath it. The row sits on the wave-topped cream sheet.

**Specification:**

- Tile aspect ratio: ~ **3:4.2** (portrait arch) [E]; width ≈ (container − gutters)/5 ≈ 200–230px desktop.
- Top corners: fully rounded (radius = half the tile width) forming a semicircular arch; bottom corners small radius (~12–16px) [E].
- Label: serif `h4` white, centered at ~18% from the bottom; "Shop Now →" in `body-sm` white at 85% opacity beneath.
- Gap: 24–32px.
- Tint overlay per mood from §2.3.
- **[R] Contrast fix:** reference labels on lighter photos (floral, fresh) appear low-contrast; apply a stronger `gradient-tile-scrim` (≥55% at the label zone) or a subtle text shadow to guarantee 4.5:1.

### 5.3 Featured / Signature Collection

**Observed [V]:** Eyebrow ("OUR SIGNATURE COLLECTION"), centered serif title flanked by gold hairlines, "View All →" at the far right. Four **arch-topped product cards** in a row; each contains a bottle photographed on its scent-matched floral/wood/citrus styling, then a light panel with name, descriptor ("Floral • Elegant"), price, and a circular outlined cart icon button at bottom-right. A fifth card is **partially visible on the right edge**, hinting at horizontal scroll/carousel.

**Specification:**

- 4 cards per view desktop; peek of the 5th card (~8–10% visible) as a scroll affordance [V → keep].
- Card details in §7.
- Section title row: `h2` centered; "View All →" absolute-right on desktop, below the title on mobile.

### 5.4 Brand Story

**Observed [V]:** Split layout on a slightly tinted cream panel. Left (~40–45%): lifestyle photo of a woman with eyes closed holding a bottle near her face, dark green silk garment, small white blossoms behind; the photo is cropped with a soft curved right edge. Center: "Our Story" label, serif headline, short paragraph, dark pill CTA ("Our Story →"). Right (~25%): a vertical divider then three icon + text value props (Premium Quality, Long-Lasting Formula, Elegant Packaging) with thin-line gold/ink icons (diamond, leaf, gift box).

**Specification:**

- Three-column composition on desktop: image (5/12), copy (4/12), value props (3/12) [E].
- Divider: 1px `cream-300` vertical line with 32px padding either side.
- Icons: 28–32px, 1.25–1.5px stroke, `ink-900` or `gold-700`; text `body-sm`.
- Replace the three claims with truthful, brand-specific ones (see §13.5 on claims).
- Photo: must be original, model-released, brand-owned imagery. Do not reuse the reference photo.

### 5.5 Newsletter + Footer

**Observed [V]:** Deep green footer with gold botanical line-art leaves at both bottom corners. Top row: logo (left), "Stay in the Scent" heading + helper line + email pill input + gold "Subscribe" pill (center), social icons (Instagram, Pinterest, Facebook, YouTube) in white line style (right). Bottom row: small horizontal link list and copyright, separated by a thin line.

**Specification:**

- Footer background `gradient-footer-depth`; padding 64px top / 32px bottom.
- Line-art leaves: thin-stroke SVG in `gold-500` at 40–60% opacity, anchored to bottom-left and bottom-right, partially cropped by the viewport edge, decorative (`aria-hidden`).
- Email input: pill, 52px tall, transparent fill, 1px `gold-500` border at 70% opacity, cream placeholder; Subscribe is a solid gold pill, `forest-900` text.
- **[R] Expanded footer:** add (below the reference's simple link row) columns for Shop, Help (shipping, returns, FAQ, contact), Company, Legal, payment-method icons, and currency/region selector. Keep the reference's single-row compactness on mobile via accordions.

---

## 6. Navigation & Header Design

### 6.1 Observed [V]

- Logo at far left: a small lotus-style flower mark above the wordmark, centered stack.
- Primary nav to the right of the logo: **Home** (active, underlined), **Shop ⌄** (dropdown indicator), **Journal**, **Contact**.
- Utility icons at far right: search (magnifier), wishlist (heart), cart (bag with a numeric badge).
- Header is **transparent**, overlaid on the hero scene; no visible bar background.

### 6.2 Noted defects in the reference [V → R]

- The "Journal" label appears **doubled/misregistered** in the screenshot (likely a rendering artifact). Do not replicate.
- Transparent header text sits over varying photo brightness, risking low contrast.
- No account/login icon, no announcement bar, no currency/language selector.

### 6.3 Specification

**Announcement bar [R]:** 36–40px, `forest-800` background, `cream-100` text `caption`/`body-sm`, centered rotating message (shipping threshold, launch offer). Dismissible with a labeled close button; hidden on scroll-down is optional.

**Header (desktop ≥1024px):**

| Property | Value |
|---|---|
| Height | 88px at top of page; condenses to 64–72px on scroll [I/R] |
| Layout | 3 zones: Logo (left) · Nav (center-left or center) · Utilities (right) |
| Initial state | Transparent over hero, text `ink-900` |
| Scrolled state | Cream-tinted frosted bar: `cream-100` at ~85% opacity, 12–16px backdrop blur [E/R], 1px bottom hairline `cream-300`, soft shadow (§9.3) |
| Nav link | `label-nav`; spacing between links 32–40px |
| Active link | 1px gold or ink underline, 6–8px below baseline, ~100% of text width |
| Hover | Underline animates in left→right, 200ms, ease-out (§10) |
| Logo size | ~120–150px wide [E] |

**Utilities:** Search · Account **[R added]** · Wishlist · Cart. Icon size 22–24px, 1.5px stroke, hit area 44×44px. Cart badge: 18px circle, `forest-800` fill with cream numeral, offset top-right.

**Shop mega-menu [I/R]:** On hover/focus of "Shop", open a full-width panel (cream, subtle top border) with: (1) mood list with small arch thumbnails, (2) "By Collection / Best Sellers / New / Gift Sets" links, (3) one featured product or editorial image in an arch frame. Opens with fade+4px upward slide, 200ms; closes after 150ms leave delay. Must be keyboard-accessible (see §15).

**Search [I/R]:** Click opens a full-width overlay/drawer with a large input, recent searches, trending scents, and live product suggestions with thumbnails and prices.

**Cart [I/R]:** Click opens a right-side **mini-cart drawer** (no navigation away): line items with thumbnail, size, quantity stepper, subtotal, free-shipping progress bar, primary CTA "Checkout", secondary "View cart".

**Mobile header (<768px):**

- Height 64px; left: hamburger; center: logo; right: cart (and search icon).
- Hamburger opens a left or full-screen drawer: large serif links, accordion for Shop → moods, account/wishlist/search shortcuts at the bottom, currency selector, socials.
- Header becomes solid cream (no transparency) once past the hero; transparent only at scroll-top.
- Optional **sticky bottom bar** on product pages (see §12).

---

## 7. Product Cards & Product Display System

### 7.1 Observed [V]

Arch-topped card with: (a) a stage image area (soft scent-matched background with florals/wood/citrus props around the bottle, the bottle front and center), (b) a flat light-cream label panel below the image containing product name (sans, medium), descriptor "Family • Mood" (smaller), price (bold), and (c) a circular outlined cart button at the bottom-right of the panel. Cards sit on slightly deeper cream with a faint shadow; the shape reads as a single arch silhouette.

### 7.2 Product card specification

| Property | Value |
|---|---|
| Card width | ~ (container − 3 gutters)/4 ≈ 275–300px desktop [E] |
| Overall aspect | Portrait; image area ~ **4:5** (≈ 280×350px), label panel ~ 110–130px tall [E] |
| Top shape | Full arch (top radius = half card width); bottom corners 20–24px [E] |
| Bottom shape | Panel with 20–24px bottom radius; one continuous outline [V] |
| Card background | `cream-50` / `cream-200` panel |
| Border | 1px `cream-300` at 60% (or none; rely on shadow) |
| Shadow rest | Very soft: 0 8px 24px rgba(43,38,31,0.06) [E] |
| Shadow hover | 0 16px 40px rgba(43,38,31,0.12) [E/R] |
| Inner padding (text) | 16–20px |
| Gap between cards | 24–32px |

**Content order:** [Image] → **Name** (`body` 500, `ink-900`) → **Descriptor** (`body-sm`, `ink-600`) → row: **Price** (left or centered) + **Add-to-cart circle button** (right).

### 7.3 Card state variations [R]

| State | Treatment |
|---|---|
| Default | As above |
| Hover (desktop) | Card lifts 4–6px; image scales 1.04 inside the arch (overflow hidden); cart button fills `forest-800` with cream icon; optionally crossfade to an alternate image (e.g., bottle on neutral background) |
| Focus-visible | 2px `gold-700` outline with 3px offset, following the arch shape |
| Badge | Pill in top-left of the stage: "New", "Bestseller", "Limited", "Sold out" — see §8.4 |
| Out of stock | Image at 60% saturation, "Sold out" badge, cart button replaced by "Notify me" |
| Wishlist | Heart icon button, top-right of stage, 36px circle, glass background (§9.4) |
| Quick add | On hover, an "Add to cart" full-width pill slides up at the bottom of the image (desktop only) |
| Loading | Skeleton: arch-shaped shimmer on `cream-200` |
| Size/price | If multiple sizes: "From {price}" and a tiny size chip row (30 / 50 / 100 ml) on hover |

### 7.4 Product card information additions [R]

- **Rating:** 5 small stars + count (e.g., "4.8 (212)") under the name, `caption`.
- **Size** under descriptor (e.g., "50 ml").
- **Compare-at price** struck through when discounted.
- **Scent notes preview** on hover (top/heart/base notes) as small text chips.

### 7.5 Pricing display

- Currency symbol precedes the number; no decimals when whole (e.g., `₹3,499`; `$120`).
- Support INR (₹), USD, EUR, GBP via selector; format via locale (Indian digit grouping for INR: `₹1,25,000`).
- Tax-inclusive/exclusive label shown consistently (India: prices typically tax-inclusive — state it near the price on PDP/cart).
- Discounts: sale price in `ink-900`, original in `ink-400` with strikethrough, small `%` badge in blush.

### 7.6 Collection / listing page [R]

- Grid: 4 columns desktop, 3 tablet, 2 mobile. Cards use the same arch silhouette.
- Top: breadcrumb, `h1` with eyebrow, short intro, mood chips (arch-shaped mini chips) for quick filtering.
- Toolbar: filters (left drawer or sidebar: mood, notes, price, size, gender-neutral, ingredients), sort (right).
- Pagination: "Load more" button (primary outline pill) with "Showing 24 of 96" and a progress hairline — preferred over infinite scroll for accessibility and footer reachability.
- Active filter pills below toolbar with clear-all.

### 7.7 Product detail page (PDP) [R — not in reference, extrapolated from its system]

- **Gallery (left, ~55%):** large arch-framed main image + thumbnails strip; lifestyle and ingredient images included; zoom on hover (desktop) / pinch (mobile); swipe gallery on mobile with dot indicators.
- **Buy box (right, ~45%, sticky on desktop):**
  - Eyebrow (collection), `h1` product name (serif), descriptor, rating link.
  - Price.
  - Size selector (pill chips: 30 / 50 / 100 ml) with price updates.
  - Quantity stepper + primary "Add to Cart" (full-width dark pill) + wishlist button.
  - Delivery estimate, pincode checker (India), free-shipping threshold, returns note.
  - **Scent pyramid** visual (Top / Heart / Base) with ingredient icons — uses the arch motif as a stacked/tiered graphic.
  - Accordions: Description · Ingredients & Notes · How to Wear · Shipping & Returns.
- **Below:** reviews, "Pairs well with" / "You may also like" arch carousel, recently viewed.
- **Mobile:** sticky bottom bar with price + "Add to cart".

---

## 8. Buttons, Badges, Icons & UI Components

### 8.1 Buttons

| Variant | Appearance | Use |
|---|---|---|
| **Primary (Dark pill)** [V] | `forest-800` fill, `cream-50` text, **fully rounded (pill)**, trailing arrow "→" icon, 52px tall, padding 0 28–32px [E] | Main CTAs: "Explore Collection", "Our Story", "Checkout" |
| **Accent (Gold pill)** [V] | `gradient-gold-button` fill, `forest-900` text, pill, 52px | "Subscribe", promotional CTAs on dark backgrounds |
| **Secondary (Outline pill)** [R] | Transparent, 1px `forest-800` border, `forest-800` text | Secondary CTAs, "Load more" |
| **Ghost / text link** [V] | Text with trailing arrow, no container ("Shop Now →", "View All →") | Inline, tile links |
| **Icon-circle** [V] | 40–44px circle, 1px `ink-900` outline, cart icon (product cards) | Quick add |
| **Icon-glass** [R] | 40px circle with frosted background | Wishlist on imagery |
| **Destructive/Danger** [R] | Text-style or outline in `color-error` | Remove item |

**States (all buttons) [I/R]:**

- Hover: Primary → `forest-600` fill, arrow nudges 4px right; Accent → lightens to `gold-400`; Outline → fills with `forest-800`, text turns cream. Duration 200ms.
- Active/pressed: scale 0.98, 80ms.
- Focus-visible: 2px `gold-700` ring + 3px offset (on dark backgrounds use `gold-400`).
- Disabled: 45% opacity, no pointer events, cursor not-allowed, not color-alone (add `aria-disabled`).
- Loading: label replaced by a small spinner; width locked to prevent layout shift.

**Touch target:** minimum 44×44px (WCAG 2.5.5 target; 48px preferred on mobile).

### 8.2 Inputs & forms

- Height 52px; pill-shaped for newsletter and search, **rounded-rectangle (12px)** for address/checkout fields to improve legibility of long entries [R].
- Border 1px `cream-300`, focus 1.5px `forest-800` + faint gold glow; error border `color-error` with inline message and icon (not color only).
- Floating or persistent labels (persistent preferred — placeholders alone are not labels).
- Newsletter input on dark footer: transparent fill, gold 1px border at 70%, cream text.
- Selects, radios, checkboxes: custom-styled with forest-green checked states; radio/size chips as pills.

### 8.3 Icons

- **Style [V]:** thin monoline, rounded caps/joins, ~1.25–1.5px stroke, outlined (never filled except active wishlist heart and cart badge).
- Sizes: 16 (inline), 20 (in-button), 24 (header), 28–32 (value props).
- Color: inherit text color; value-prop icons `gold-700` or `ink-900`.
- Recommended library: a single consistent set (e.g., Lucide or Phosphor "light" weight). Do **not** mix sets. Custom: logo mark, botanical line-art ornaments, scent-note icons.
- Social icons: Instagram, Pinterest, Facebook, YouTube (as in reference) + optional WhatsApp for India.

### 8.4 Badges & tags

| Badge | Spec |
|---|---|
| **Circular seal** [V] | 112px, `forest-800` fill, gold ring (1px, with inner gap), sparkle icon + 2–3 lines serif text, `cream-50` |
| **Cart count** [V] | 18px circle, `forest-800`, cream numeral `caption` weight 600 |
| **Product tag** [R] | Pill, 24px tall, `label-eyebrow`-style 11–12px uppercase tracked; New = `forest-800`/cream; Bestseller = gold/`forest-900`; Limited = blush/`ink-900`; Sale = `color-error` tint |
| **Scent-note chip** [R] | Pill, `cream-200` fill, 1px `cream-300`, `body-sm` |
| **Trust marks** [R] | Small line-icon + label row (Free shipping, Secure payment, Authentic, Easy returns) |

### 8.5 Dividers & ornaments

- **Section header ornament [V]:** eyebrow or title flanked by thin hairlines (60–120px, 1px).
- **Botanical line-art [V]:** gold outline leaves/flowers used as corner ornaments (footer). Reuse sparingly in hero, newsletter, and empty states — never in text areas.
- **Wave edge [V]:** soft curved top edge on the cream sheet between hero and content. Implement as a smooth organic curve (SVG mask or clip), not a repeating wave.

### 8.6 Other components [R]

Accordion (PDP, FAQ, mobile nav), tabs (reviews/description), modals (quick view, newsletter pop-up — delayed and dismissible), toast notifications (added to cart), breadcrumbs, pagination, progress bar (free-shipping), quantity stepper, review stars, skeleton loaders, empty states (empty cart/wishlist with arch illustration), cookie/consent banner, 404 page with the arch motif.

---

## 9. Backgrounds, Gradients, Shadows, Glass & Depth

### 9.1 Surfaces & layering model

Think in **five depth layers** (back → front):

1. **Page base:** `cream-100` (or hero photograph).
2. **Atmosphere:** soft light wash/gradient, fabric folds, blurred foliage at edges.
3. **Content sheet:** the wave-topped cream panel that holds sections 3–5 [V].
4. **Cards/tiles:** arch cards with soft shadows.
5. **Overlays:** badges, drawers, modals, floating buttons.

### 9.2 Imagery lighting recipe [V → guideline]

- Warm, diffused "window light" from upper-left; gentle highlights on glass.
- Shallow depth of field; foliage and petals out of focus at frame edges to frame the subject.
- Reflective surface (marble, water, polished stone) beneath hero bottle for a mirrored base.
- Palette harmony: all photos grade toward warm cream/olive/gold; avoid cold or oversaturated color.

### 9.3 Shadows (all **[E]**)

| Token | Value | Use |
|---|---|---|
| `shadow-xs` | 0 1px 2px rgba(43,38,31,0.06) | Inputs, small chips |
| `shadow-sm` | 0 4px 12px rgba(43,38,31,0.06) | Resting cards |
| `shadow-md` | 0 10px 28px rgba(43,38,31,0.09) | Raised cards, sticky header |
| `shadow-lg` | 0 20px 48px rgba(43,38,31,0.14) | Hover cards, dropdowns, drawers |
| `shadow-glow-gold` | 0 0 0 4px rgba(201,161,91,0.25) | Focus halo on form fields |
| `shadow-inset-soft` | inset 0 1px 0 rgba(255,255,255,0.7) | Subtle top highlight on cream panels |

Shadows are warm-tinted (brown-black), never neutral grey.

### 9.4 Glass & blur [R — the reference does not use heavy glassmorphism]

Use glass **only** for floating UI over imagery:

- Wishlist button on product imagery: white at 55–65% opacity, 10–14px backdrop blur, 1px white-at-50% border.
- Scrolled header bar: cream at ~85% with 12–16px blur.
- Mini-cart/search drawers: solid cream (not glass) for legibility.
- Provide a solid fallback where `backdrop-filter` is unsupported.

### 9.5 Corner radius scale

| Token | Value | Use |
|---|---|---|
| `radius-xs` | 6px | Chips, small tags |
| `radius-sm` | 12px | Form fields (checkout), small cards |
| `radius-md` | 20–24px | Card bottoms, drawers, modals |
| `radius-lg` | 32px | Large content panels |
| `radius-pill` | 999px | Buttons, inputs, badges |
| `radius-arch` | top = 50% of width; bottom = `radius-md` | Signature arch tiles/cards/images |
| `radius-circle` | 50% | Seals, icon buttons |

### 9.6 The Arch System (signature device)

| Variant | Where | Notes |
|---|---|---|
| **Arch outline (stroke only)** | Hero frame | 1.5–2px gold stroke, ~420×560 [E] |
| **Arch image mask** | Mood tiles, product image areas | Portrait ~3:4 to 4:5 |
| **Arch card (image + label)** | Product cards | Single silhouette |
| **Arch chip (mini)** | Filter chips on collection pages [R] | 48×64px thumbnails |
| **Arch frame** | PDP gallery main image [R] | Gold hairline offset 12px behind image |
| **Arch empty state** | Empty cart/404 [R] | Line art |

Rule: arch edges must be **perfect semicircles** at the top; never use ellipses or squashed arcs, which look cheap.

### 9.7 Background textures

Optional ultra-subtle paper/linen grain (≤3% opacity) over cream to add tactility. Never over images or text areas where it reduces clarity. [R]

---

## 10. Animation & Interaction Specifications

> **All motion in this section is [I] Inferred / [R] Recommended** — a static screenshot shows no animation. The motion language below matches the calm, premium character of the design.

### 10.1 Motion principles

1. **Slow, soft, and confident.** Nothing bouncy or cartoonish; no spring overshoot except on very small controls.
2. **Meaningful.** Motion explains state (open, added, loaded), not decoration for its own sake.
3. **Respect users.** Honor `prefers-reduced-motion`: replace movement with simple opacity crossfades or no motion at all.
4. **Performance first.** Animate only `transform` and `opacity`; avoid animating layout properties and large blurs.

### 10.2 Timing tokens

| Token | Duration | Easing | Use |
|---|---|---|---|
| `motion-instant` | 80–100ms | ease-out | Press feedback |
| `motion-fast` | 150–200ms | cubic-bezier(0.2, 0.0, 0.0, 1) | Hover, color, underline |
| `motion-base` | 300–400ms | cubic-bezier(0.22, 1, 0.36, 1) | Card lift, drawer, menu |
| `motion-slow` | 600–800ms | cubic-bezier(0.22, 1, 0.36, 1) | Section reveals |
| `motion-hero` | 1000–1400ms | cubic-bezier(0.16, 1, 0.3, 1) | Hero intro choreography |

### 10.3 Interaction catalog

| Element | Trigger | Behavior |
|---|---|---|
| **Page load (hero)** | Initial | Sequence: background fades in (600ms) → eyebrow fades up (staggered) → headline lines mask-reveal upward (80ms stagger) → script word draws in via a left-to-right wipe → subtext + CTA fade up → arch outline draws via stroke animation (~1s) → bottle gently fades/rises 16px → badge scales from 0.9 → 1 with a faint glow. Total ≤ 1.8s; skippable on reduced motion. |
| **Hero parallax** | Scroll | Foliage layers translate at 0.85–0.95× scroll speed; florals ±8px drift; max 40px total shift. Disabled on mobile/reduced motion. |
| **Bottle idle** | Ambient | Very slow float (±4px, 6–8s loop) or a faint light-sweep across glass; optional and subtle. |
| **Nav link hover** | Hover/focus | Underline expands from left, 200ms. |
| **Header on scroll** | Scroll > 80px | Transition from transparent to frosted cream bar, height reduction 88→68px, 300ms; hides on scroll-down and reappears on scroll-up (optional). |
| **Mega-menu** | Hover/focus | Fade + 6px up, 250ms; items stagger 30ms. |
| **Section reveal** | In-view (≈20% visible) | Fade up 24px + opacity 0→1, 600ms, once only. Eyebrow hairlines grow from the center outward. |
| **Mood tile hover** | Hover | Image scales 1.06 (600ms slow ease); scrim deepens 8%; "Shop Now →" arrow slides 6px; label lifts 4px. Tile border gains a 1px gold inner stroke. |
| **Product card hover** | Hover | Lift −6px + `shadow-lg` (300ms); image scale 1.04; secondary image crossfade (350ms); cart button fills dark with icon rotate/scale; quick-add bar slides up. |
| **Add to cart** | Click | Button morphs to a check mark (300ms), cart badge bumps (scale 1.2 → 1, 300ms), mini-cart drawer slides in from the right (400ms) with item highlighted; toast on mobile. |
| **Wishlist heart** | Click | Heart fills with gentle scale pulse (250ms) and a tiny gold particle burst (optional, ≤6 particles). |
| **Carousel** | Drag/arrow/swipe | Scroll-snap with momentum; arrows (desktop) fade in on hover; pagination dots or a thin progress line below. Peek of next card preserved. |
| **Accordions** | Click | Height animates 300ms; chevron rotates 180°. |
| **Newsletter submit** | Submit | Button spinner → success state with check and confetti-free confirmation text; inline validation on blur. |
| **Image loading** | Load | Blur-up/LQIP crossfade (400ms) from a dominant-color placeholder; reserved aspect ratio prevents layout shift. |
| **Page transitions** | Navigation | Soft crossfade (200–300ms); optional arch-shaped wipe reveal for hero-level transitions. |
| **Cursor** | Desktop | Native cursor retained; avoid custom cursors (usability/accessibility). |

### 10.4 Scroll behaviors

- Native smooth scrolling with respect to reduced motion.
- Anchor links scroll with an offset equal to the sticky header height.
- No scroll-jacking. Ever.

---

## 11. Responsive Design Rules & Breakpoints

### 11.1 Breakpoints [R]

| Name | Range | Layout intent |
|---|---|---|
| `xs` | 0–479px | Small phones — single column, compact type |
| `sm` | 480–767px | Large phones — 2-up product grids |
| `md` | 768–1023px | Tablets — 8-column grid, simplified nav |
| `lg` | 1024–1279px | Small laptops — full desktop nav |
| `xl` | 1280–1535px | Desktop — design baseline |
| `2xl` | ≥1536px | Large — container caps at 1280px; hero may bleed to 1440–1600px |

Design **mobile-first** in implementation; desktop is the visual benchmark.

### 11.2 Section-by-section adaptation

| Section | Desktop (≥1024) | Tablet (768–1023) | Mobile (<768) |
|---|---|---|---|
| **Announcement bar** | Single centered message | Same | One line, truncates/rotates, 32px |
| **Header** | Logo + inline nav + 4 icons | Logo + hamburger + 3 icons | Hamburger + centered logo + cart/search |
| **Hero** | 2-zone side-by-side, 100vh | Text above, image below or overlap; ~85vh | **Image first** (arch-framed bottle, ~60vw tall) then text and full-width CTA; arch outline scaled; badge repositioned overlapping arch edge; reduce parallax to none |
| **Shop by Mood** | 5 arches in a row | 5 → 3+2 or horizontal scroller | **Horizontal scroll-snap carousel**, ~44–48% width each (peek of the next), or 2-column grid with a 5th tile spanning; labels persistent |
| **Featured** | 4 cards + peek | 3 cards + peek | **2 columns grid** (preferred for scanability) or carousel with 1.2 cards visible; "View All" under title |
| **Story** | 3-column split | 2 rows: image + copy; value props below in a 3-up row | Stack: image (curved edge), copy, CTA full width; value props as a vertical list or 3 compact columns of icon + label |
| **Reviews** [R] | 3-up | 2-up | Swipeable cards |
| **Newsletter/Footer** | Multi-column | 2-column | Stacked; link groups as accordions; input and button stacked full width; social row centered; leaf ornaments scaled down and tucked in corners |

### 11.3 Fluid rules

- Headline sizes scale fluidly between breakpoints (clamp-style behavior; sizes in §3.3).
- Arch tiles keep aspect ratio; widths flex.
- Images use responsive source sets (see §13); art-direct hero crops per breakpoint (square/portrait crop for mobile).
- Never horizontally scroll the page body. Horizontal scrolling lives only within intentional carousels.
- Support landscape phones and 320px width without breakage.
- Large screens: content stays centered; surplus space becomes cream, not stretched images.

---

## 12. Mobile-Specific UI/UX Behavior

> **[R]** — The reference does not show mobile. These behaviors adapt the design for premium mobile commerce (and the likely high share of mobile shoppers, particularly in India).

1. **Navigation:** Full-height drawer with large serif links (≥20px), accordion sub-menus, search field at the top, quick links to account/wishlist/orders, currency/language, WhatsApp support.
2. **Bottom sticky bar (PDP only):** Price + size + primary "Add to cart" button; respects iOS/Android safe areas; hides when keyboard is open.
3. **Optional bottom tab bar:** Not recommended for a boutique-luxury feel; prefer a clean header + drawer. Reconsider only if analytics justify.
4. **Tap targets:** ≥44px, with ≥8px spacing between adjacent targets.
5. **Gestures:** Swipe on carousels and PDP gallery; no gesture-only functionality (always provide visible controls). Pinch-zoom on product images.
6. **Cart:** Slide-up sheet or full-screen drawer; sticky checkout button; one-thumb reachable.
7. **Filters:** Bottom sheet with chips, "Apply (N results)" sticky footer button.
8. **Checkout:** Single-page or clear 3-step; address autofill; numeric keypad for phone/PIN; UPI/COD/cards/wallets options visible for India; express pay (Apple Pay/Google Pay) when applicable; guest checkout default.
9. **Performance targets:** LCP < 2.5s on mid-range Android over 4G; hero image ≤ 120–160KB on mobile; defer non-critical JS; avoid heavy parallax/blur on low-end devices.
10. **Forms:** Correct `inputmode`/`autocomplete` attributes; 16px minimum font size in inputs; inline errors; avoid hidden fields behind keyboard.
11. **Pop-ups:** No instant pop-ups. Newsletter prompt only after meaningful engagement (time/scroll/exit-intent equivalent), easily dismissible, never covering the full viewport on first load.
12. **Hero on mobile:** Reduce decorative foliage; keep the arch, bottle, badge; ensure text over image has sufficient contrast or is placed on cream below the image.
13. **Orientation:** Support portrait and landscape; avoid fixed 100vh issues (use dynamic viewport units).
14. **Data saver:** Respect `prefers-reduced-data` where possible; lazy-load below-fold images and videos.

---

## 13. Image & Asset Guidelines

### 13.1 Photography types needed

| Type | Description | Used in |
|---|---|---|
| **Hero scene** | Product on stone pedestal + florals + reflection + fabric/light; space on the left for text | Home hero |
| **Scent tiles (×5)** | Close, evocative ingredient shots for each of the four scent families plus a Discovery Set shot, portrait arch-safe composition | Shop by Scent |
| **Product stage shots** | Bottle in scent-matched styling (florals, wood, citrus), centered, eye-level | Product cards, PDP gallery |
| **Packshots** | Bottle on clean cream/white, soft shadow, multiple angles | PDP alternate images, cart thumbs, emails |
| **Lifestyle / editorial** | Model with product, natural pose, warm light | Brand story, journal |
| **Texture & detail** | Cap, glass, label, packaging, ingredients | PDP gallery, journal |
| **UGC** | Customer photos (with permission) | Reviews, social feed |

### 13.2 Technical specs

| Asset | Recommended source size [E] | Aspect | Format |
|---|---|---|---|
| Hero | 2400×1500 (desktop), 1200×1500 (mobile art-directed) | 16:10 / 4:5 | AVIF/WebP + JPEG fallback |
| Mood tile | 800×1100 | ~3:4.2 | AVIF/WebP |
| Product card image | 900×1125 | 4:5 | AVIF/WebP |
| PDP gallery | 1600×2000 | 4:5 (+ some 1:1) | AVIF/WebP |
| Story image | 1400×1400 | ~1:1 / 4:5 | AVIF/WebP |
| Thumbnails | 200×250 | 4:5 | WebP |
| OG/social share | 1200×630 | 1.91:1 | JPEG |

Rules: responsive `srcset`/`sizes`; explicit width/height to prevent layout shift; lazy-load all except hero (eager, high priority); dominant-color or blur placeholders; keep image weights tight (card images ~40–80KB).

### 13.3 Treatment & overlays

- Consistent warm color grade across all images (cream/olive/gold-harmonized).
- Overlays: use `gradient-tile-scrim` only where text sits on the image.
- Arch masks applied at the layout level (not baked into image files) so images are reusable across crops.
- No heavy filters, vignettes, or drop shadows baked in; shadows are part of the UI.

### 13.4 Illustration & ornament assets

- Brand mark (symbol + wordmark) in SVG: full-color, one-color cream, one-color forest.
- Botanical gold line-art set (3–5 leaf/flower SVGs) for footers, empty states, and dividers.
- Scent-note icons (floral, woody, citrus, spice, musk, vanilla, etc.), line style.
- Sparkle/seal glyphs for the badge.
- All SVGs optimized, with `currentColor` where possible.

### 13.5 Content & claims guidelines

- Replace all reference copy ("Luxury in Every Spray", "Premium Quality", "Long-Lasting Formula") with brand-specific claims that the business can **substantiate** (longevity hours, concentration %, ingredient sourcing, packaging materials).
- Avoid unverifiable superlatives. Fragrance/cosmetic claims may be regulated; confirm local rules (e.g., labeling, allergens, restricted ingredients, shipping restrictions for flammable goods).
- Always use original or properly licensed imagery; do not reuse the reference screenshot's photos or brand elements.

### 13.6 Category adaptation notes

The system is category-flexible as long as products can be photographed with a lifestyle/ingredient "stage":

| Category | Adaptations |
|---|---|
| Fragrance (default) | As specified |
| Candles / home scent | Mood tiles by room/season; product stage shows lit/unlit; scent pyramid |
| Skincare | Tiles by concern/ingredient; add "Routine" builder; clinical-feeling icons; stronger claim compliance |
| Jewelry | Gold accents grow in importance; tiles by occasion/metal; macro detail photography |
| Tea / gourmet | Tiles by flavor/origin; packaging and pour shots |
| Fashion accessories | Tiles by collection; model-led imagery, arch masks on lifestyle shots |

---

## 14. Component Design Specifications (Summary Table)

Quick-reference specs for implementation. All sizes **[E]/[R]** unless noted.

| Component | Size | Shape | Fill | Border | Text | Notes |
|---|---|---|---|---|---|---|
| Primary button | H52, px 28–32 | Pill | `forest-800` | none | `cream-50`, 15px/500 | Trailing arrow icon 18px |
| Accent button | H52 | Pill | gold gradient | none | `forest-900` | On dark BGs |
| Outline button | H52 | Pill | transparent | 1px `forest-800` | `forest-800` | |
| Icon-circle button | 44×44 | Circle | transparent | 1px `ink-900` | icon 20px | Cart on cards |
| Nav link | H44 hit area | — | — | underline on active | 15px | |
| Header | H88→68 | — | transparent → frosted | 1px bottom on scroll | — | |
| Announcement bar | H36–40 | — | `forest-800` | — | `cream-100` 13–14px | |
| Hero | min-h 560, ≤880 | Wave bottom | photo + wash | — | — | |
| Arch outline | ~420×560 | Arch | none | 1.5–2px gold | — | |
| Circular seal | 112 | Circle | `forest-800` | 1px gold ring | serif cream | |
| Mood tile | ~210×290 | Arch | photo + scrim | optional gold on hover | serif white 22–24px | |
| Product card | ~285×(≈480) | Arch | `cream-50`/`200` | optional hairline | name 17/500 | |
| Cart count | 18 | Circle | `forest-800` | — | 11px/600 | |
| Value-prop item | icon 28 + text | — | — | — | 14–15px | Divider-separated |
| Input (pill) | H52 | Pill | transparent/white | 1px | 15–16px | Newsletter/search |
| Input (checkout) | H52 | Radius 12 | white | 1px `cream-300` | 16px | |
| Tag pill | H24 | Pill | per variant | — | 11–12px uppercase | |
| Mini-cart drawer | W420 desktop / full mobile | Rounded left 24 | `cream-50` | — | — | Shadow lg |
| Footer | auto | — | `gradient-footer-depth` | top gold hairline optional | cream | Leaf art |
| Social icon | 22–24, hit 44 | — | — | — | cream | Hover → gold |

---

## 15. Accessibility & Usability Guidelines

> Target: **WCAG 2.2 AA** at minimum. Items marked **[Observed risk]** are concerns visible in the reference.

### 15.1 Color & contrast

- Body text `ink-900`/`ink-600` on cream exceeds 4.5:1; verify final HEX pairs with a contrast tool before sign-off.
- **Gold text on cream is a known contrast risk.** Use `gold-700` (or darker) for text; reserve `gold-500` for decorative strokes, icons ≥ 3:1, and on dark backgrounds.
- **[Observed risk]** White labels over light mood-tile photos and cream-on-photo header text: require scrims and verified contrast (≥4.5:1 for text, ≥3:1 for large text and UI components).
- `ink-400` only for placeholder/disabled and large text.
- Don't convey meaning by color alone (stock status, errors, active nav): pair with text, icon, or underline.

### 15.2 Keyboard & focus

- All interactive elements reachable by keyboard in logical order; visible focus ring (2px `gold-700`, offset 3px; on dark use `gold-400`).
- Mega-menu, search overlay, mini-cart drawer, and modals: focus trapping, ESC to close, focus returns to trigger, `aria-expanded`/`aria-controls` managed.
- "Skip to main content" link as the first focusable element.
- Carousel controls are real buttons with labels ("Next products"); carousels never auto-advance without a pause control (prefer no autoplay).

### 15.3 Semantics & screen readers

- One `h1` per page (hero headline); logical heading hierarchy for sections.
- Landmarks: header, nav (labeled), main, footer.
- The hero's script word must remain part of the accessible headline text.
- Meaningful `alt` text for product images (name, variant, view); decorative flourishes (leaf art, hairlines, sparkle) use empty alt/`aria-hidden`.
- Icon-only buttons (search, wishlist, cart, close) have `aria-label`; cart count announced ("Cart, 2 items") and updates via a polite live region.
- Forms: associated `<label>`, error summary + inline errors with `aria-describedby`, required indicators in text.
- Product cards: one primary link target (the product), with secondary actions (wishlist, add) as separate, labeled controls; avoid nested interactive links.

### 15.4 Motion & sensory

- Respect `prefers-reduced-motion` (disable parallax, idle float, stroke draw, and large translations).
- No flashing content; no autoplaying audio; any autoplay video is muted, short, with a pause control.

### 15.5 Touch & readability

- 44×44px minimum target size, 8px spacing.
- Support 200% text zoom and 320px reflow with no loss of content or function.
- Text spacing overrides must not break layouts (no fixed-height text containers).
- Avoid text in images; if needed for logos, provide text alternatives.

### 15.6 Usability & trust

- **Clear primary action** per section; avoid competing CTAs.
- Persistent, recognizable cart; real-time cart feedback.
- Transparent pricing (taxes, shipping thresholds, COD fees) shown before checkout.
- Visible shipping, return, and authenticity information near the buy box and in the footer.
- Guest checkout; address/PIN validation; clear error recovery.
- Accessible, dismissible consent banner; no dark patterns in newsletter pop-ups.
- Support product-ingredient/allergen disclosure on PDP (fragrance allergens are a real user need).
- Search tolerant to typos and synonyms (e.g., "oud", "woody").
- Localization-ready: RTL-safe layout, currency/number formatting, translatable strings, Devanagari fallback fonts if multilingual.

---

## 16. Frontend Implementation Recommendations

> Guidance on **architecture and approach only** — no code.

### 16.1 Architecture

- **Framework (fixed by owner, V-5):** React + Vite single-page app. Because a SPA is weak for SEO and link previews, add: per-route titles and meta tags, Open Graph tags, structured data, a generated sitemap, and a **build-time prerender** of the key public pages (home, collection pages, product pages). Do not switch frameworks without an owner decision.
- **Commerce backend (fixed by owner):** Supabase (Postgres, Auth, Storage, Edge Functions) with Razorpay for payments. All price, stock, voucher, and payment logic runs in trusted server-side functions, never in the browser. Must support UPI, COD (as its own order path), cards, net banking, wallets, GST invoicing, and PIN-code serviceability.
- **CMS:** Headless CMS for the homepage sections, journal, and banners so non-developers can update content without code.
- **Styling:** A token-driven system (CSS custom properties) mapped from §2–§9. Utility-first CSS is acceptable if tokens are encoded in config. Avoid hard-coded one-off values.
- **Component library:** Build small, composable primitives (Button, Input, Badge, Card, ArchImage, SectionHeader, Drawer, Accordion, Carousel) first; then compose sections.
- **State:** Lightweight global state for cart/wishlist/currency; server state through the commerce API; persist cart across sessions.

### 16.2 Token strategy

- Define tokens in three tiers: **primitive** (raw HEX/px), **semantic** (e.g., `surface-page`, `text-primary`, `action-primary`), **component** (e.g., `button-primary-bg`). Components consume semantic/component tokens only.
- Keep tokens in a single source of truth that can be exported to design tools.
- Provide reduced-motion and (future) dark-mode token overrides at the semantic tier.

### 16.3 The Arch as a reusable primitive

- Build one **ArchImage/ArchFrame** component that takes aspect ratio, image, and optional outline/inner stroke, and is used by hero, mood tiles, product cards, PDP gallery, and empty states. Radii derive from the component's rendered width so the top is always a true semicircle.
- Build one **WaveEdge** divider using an SVG clip/mask with a smooth path, responsive to width.

### 16.4 Performance

- Hero image preloaded with high fetch priority; all other images lazy.
- Self-host fonts, subset, `font-display: swap`, limit to ≤3 families/≈6 files.
- Use modern image formats via an image CDN/optimizer; define `sizes` carefully.
- Keep third-party scripts minimal and deferred; budget total JS (~170KB gzipped initial target [R]).
- Animation via CSS transforms/opacity or a lightweight library; avoid heavy animation libraries unless needed; defer parallax libraries.
- Core Web Vitals targets: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.

### 16.5 SEO & analytics

- Server-rendered product and collection pages; structured data (Product, Offer, AggregateRating, BreadcrumbList, Organization).
- Clean URLs, canonical tags, sitemap, OG/Twitter images, descriptive titles.
- Track key events: view item, add to cart, begin checkout, purchase, search, filter usage, newsletter signup.
- Consent-aware analytics (comply with applicable privacy law).

### 16.6 Quality & testing

- Visual regression testing of tokens and key components.
- Cross-browser: latest Chrome, Safari (including iOS), Firefox, Edge; test on low/mid-range Android devices.
- Automated accessibility checks plus manual keyboard and screen reader passes.
- Test `backdrop-filter`, `clip-path`, and `mask` fallbacks.

### 16.7 Security & compliance (design-relevant)

- Secure checkout via the provider's hosted/embedded fields; never store card data.
- Clear policies (privacy, terms, shipping, returns); age/consent where required; cookie preferences.

---

## 17. Design Quality Checklist

Use before sign-off of each page/release.

### 17.1 Brand & originality
- [ ] No reference logo, name, copy, or photography is used.
- [ ] The arch motif is applied consistently and with perfect semicircular tops.
- [ ] Palette reads as the project's own (cream/forest/champagne-gold), not a copy.
- [ ] Gold is used sparingly (≈3% of the page).
- [ ] One script moment per page maximum.

### 17.2 Layout & spacing
- [ ] Everything aligns to the 8px scale and 12-column grid.
- [ ] Section spacing consistent (96/72/56px by breakpoint).
- [ ] Eyebrow → headline → subtext → CTA rhythm is consistent.
- [ ] Peek of the next card is present on carousels as an affordance.
- [ ] No horizontal page scroll at any width (320px–1920px).

### 17.3 Typography
- [ ] Serif for headlines only; sans for UI and body.
- [ ] Min 16px body on mobile; line length ≤ 70 characters.
- [ ] Headlines are live text and wrap gracefully at all widths.
- [ ] Prices use tabular numerals and correct currency formatting.

### 17.4 Color & contrast
- [ ] All text/UI pairs meet WCAG AA (verified, not assumed).
- [ ] Gold text uses the darker `gold-700` variant on cream.
- [ ] Text on photography sits on scrims with verified contrast.

### 17.5 Components
- [ ] Buttons, inputs, and chips share consistent heights and radii.
- [ ] All hover, focus, active, disabled, loading, and error states are defined.
- [ ] Product cards include name, descriptor, price, and quick add; states for sale/out-of-stock exist.
- [ ] Icons are one consistent style/weight.

### 17.6 Imagery
- [ ] Consistent warm grade and lighting across all photos.
- [ ] All images have defined aspect ratios, dimensions, alt text, and responsive sources.
- [ ] Hero is art-directed for mobile.

### 17.7 Interaction & motion
- [ ] Motion is subtle, purposeful, and under defined durations.
- [ ] Reduced-motion behavior verified.
- [ ] No scroll-jacking or autoplay with sound.

### 17.8 Accessibility & usability
- [ ] Keyboard navigation and visible focus verified throughout.
- [ ] Menus, drawers, and modals trap/restore focus and close with ESC.
- [ ] Screen-reader pass on header, product card, cart, and checkout.
- [ ] Touch targets ≥ 44px; forms use correct input modes and labels.

### 17.9 Performance
- [ ] LCP ≤ 2.5s, CLS ≤ 0.1, INP ≤ 200ms on mid-tier mobile.
- [ ] Hero and above-the-fold assets optimized; fonts subset and preloaded.

### 17.10 Commerce readiness
- [ ] Mini-cart, wishlist, search, filter, sort, and PDP flows are complete.
- [ ] Shipping, returns, taxes, and payment methods are visible before purchase.
- [ ] Legal pages, consent, and ingredient/allergen info present.

---

## 18. Implementation Priorities

### Phase 0 — Foundations (do first)
1. Confirm brand name, logo, final palette swatches, and font choices.
2. Establish design tokens (color, type, spacing, radius, shadow, motion).
3. Build core primitives: Button, Input, Badge, Icon wrapper, Section header, ArchImage/ArchFrame, WaveEdge.
4. Set up responsive grid, container, and breakpoints.

### Phase 1 — Core homepage (MVP visual identity)
5. Header + announcement bar + mobile drawer.
6. Hero (static first; animation layer later).
7. Shop by Mood tiles.
8. Featured products (product card + carousel/grid).
9. Brand story section.
10. Footer with newsletter.

### Phase 2 — Commerce essentials
11. Collection/listing page with filters, sort, and pagination.
12. Product detail page (gallery, buy box, accordions, scent pyramid).
13. Mini-cart drawer, cart page, checkout styling, order confirmation.
14. Search overlay with live results.
15. Wishlist and account pages.

### Phase 3 — Conversion & trust
16. Reviews/social proof section and PDP reviews.
17. Gift sets / discovery sets / bundles section.
18. Shipping/returns/FAQ content pages; trust marks; payment icons.
19. Email capture refinements (timed, dismissible pop-up; footer form states).

### Phase 4 — Polish & delight
20. Hero intro choreography, parallax, section reveals, hover refinements.
21. Mega-menu enhancements; page transitions.
22. Image art direction pass; LQIP/blur-up; secondary hover images.
23. Journal/blog templates; scent quiz ("Find your scent") [optional].

### Phase 5 — Hardening
24. Accessibility audit and fixes; reduced-motion QA.
25. Performance tuning to Core Web Vitals targets; image/font audit.
26. Cross-browser/device QA; visual regression baseline.
27. SEO/structured data/analytics verification; legal/compliance review.

### Priority rules of thumb
- **Must-have for launch:** Phases 0–2 plus trust content from Phase 3.
- **Never ship without:** accessible contrast, mobile hero art direction, working mini-cart, clear shipping/returns info.
- **Cut first if time is short:** parallax, idle animations, mega-menu imagery, scent quiz, page transitions.

---

## Appendix A — Reference Observation Log

A concise record of what was seen versus assumed, to help resolve future ambiguity.

### A.1 Directly visible [V]
- Transparent header over hero; centered-stack logo with flower mark; nav: Home (underlined active), Shop with chevron, Journal, Contact; search, heart, bag-with-count icons.
- Hero: eyebrow, large serif headline with oversized script word, subtext, dark pill CTA with arrow; right-side bottle on marble pedestal inside a gold arch outline with white roses; reflective base; dark circular seal badge with sparkle at the arch's top-right; dark foliage at the edges.
- Soft wave edge between hero and cream content sheet.
- Shop by Mood: centered spaced-caps label with flanking lines; five arch tiles with photo, scrim, serif labels, "Shop Now →".
- Featured: eyebrow + serif title with flanking gold hairlines; "View All →" right; four arch product cards; a fifth partially visible at the right edge; circular outline cart buttons; names, descriptors ("Floral • Elegant", "Woody • Bold", "Floral • Romantic", "Citrus • Fresh"), prices ($110–$150).
- Brand story: curved-edge lifestyle photo; "Our Story" label; serif headline; short paragraph; dark pill CTA; vertical divider; three line-icon value props.
- Footer: deep green with gold botanical line-art leaves in both bottom corners; logo, newsletter heading/helper/pill input/gold pill button, four social icons; bottom link row and copyright.
- Overall palette: cream, olive/forest green, metallic gold, blush pink accents, warm browns in wood imagery.

### A.2 Estimated [E]
- All HEX values, pixel sizes, radii, shadows, spacing, grid values, type sizes and weights, aspect ratios, and opacities in this document.
- The screenshot is a scaled-down capture (~736px wide); dimensions were projected to a 1440px desktop canvas.

### A.3 Inferred / not visible [I]
- All hover, focus, scroll, load, and carousel behaviors; menu/dropdown contents; mini-cart; search; mobile and tablet layouts; fonts' actual identities; accessibility behaviors; real data models; performance characteristics.

### A.4 Defects/risks noticed in the reference [V → R]
- "Journal" nav label appears doubled (artifact).
- Low-contrast white text on light mood tiles (floral, fresh).
- Header text legibility depends on background photo.
- No announcement bar, account icon, currency/language selector, rating/reviews, size info, or trust signals — all addressed above.
- Gold-on-cream and cream-on-gold text pairs are marginal for contrast unless darkened.

---

*End of DESIGN.md*
