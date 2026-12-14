# Redesign notes

Reference: sparklyroses.com, measured from its HTML and CSS on 2026-12-14.
Structure and styling only. No assets or copy are taken from it.

## Measured values
| Item | Value |
|---|---|
| Heading font | System serif stack: "New York", Iowan Old Style, Apple Garamond, Baskerville, Times… weight 400. No web font |
| Body font | system-ui stack; weights 400 / 700 |
| Page width | 1200px (footer 1180px), side padding 30px desktop, 16px mobile |
| Breakpoints | 750, 990 (some 1199) |
| Page background | #000000 |
| Accent / hover | #C0282E / #A92026 |
| Deep green | #0C2B1F → #061810 (vertical gradient) |
| Muted text | #9D9698; body on black #ECE7E8 |
| Hairlines | #241D1F, stronger #3A3032 |
| Star boxes | #00B67A |
| Button radius | pill (40px+) |
| Announcement | padding 9px 14px 13px; serif 17px (15px mobile); small text 13px uppercase .6px; pill 12px/700, padding 6px 12px 6px 14px; 4px stripe at -45deg, 7px bands |
| Header | padding 12px desktop; logo 250px wide; 3 columns |
| Footer | grid 1.5fr 1fr 1fr 1.25fr, gap 34px; social 42px circles; column titles 12px/600, .16em, uppercase; submit 38px; copyright 11.5px |
| Floating button | 46px high, 15px/700; 48px circle on mobile |

### Home (phase 2)
| Item | Value |
|---|---|
| Hero | max 1240px, columns 1fr 1.05fr from ~900px; headline 40px, 64px desktop; button 52px high; polaroid #F4EFE8, 7px frame, 4:5 photo, sway 5.5s, bulbs twinkle 2.6s |
| Stats | 2 columns, 4 from 750px; figure serif 23–27px; label 10.5px/600, .12em |
| Occasion cards | radius 16–18px, 2/4 columns, gap 10/14px, gradient to 92% black, 34px arrow ring |
| Product grid | 2/4 columns, gap 28x12 then 44x26px; title 14.5px; tagline serif italic 13px |
| Videos | 200px cards, 250px from 750px, 9:16, radius 14px, gap 12px |
| Reviews | 82vw swipe, 4 columns on desktop, even cards offset 14px; quote serif 16.5px |
| Marquee | tiles 124x155 / 142x178, desktop 176x220 / 200x250, stage tilted -2.6deg |

Product, cart and collection measurements are added in their phases.

## Existing theme
Base theme: "Wonder". A `ptg-*` layer already provides a cart drawer, predictive
search, dialogs, and product-page blocks (badge, swatches, engraving, add-ons,
gift bar, arrival date, social proof, stories, trust icons) plus `ptg-rose-*`
sections used by `product.eternal-rose-box`. `main-product.liquid` must stay under
256 KB.

## Plan
`er-*` files hold the new design and reuse `ptg-core.js` / `ptg-header.js` /
`ptg-cart.js` for behaviour.

1. **Done:** tokens, settings, snippets, announcement, header, footer
2. **Done:** `er-hero-polaroids`, `er-stats-strip`, `er-moments`, `er-featured-grid`,
   `er-video-reactions` (+ `er-video-card`), `er-review-cards`, `er-ugc-marquee`,
   `templates/index.json`
3. **Done:** product page. Existing `ptg-rose-*` blocks and sections restyled and
   extended (no parallel product section); `er-product-tools` section adds
   `er-product.css/js` and the mobile buy bar
4. **Done:** cart drawer and cart page. `ptg-cart-drawer` extended (reward levels,
   upsell, name and message cards), `er-cart.css/js`, `er-rewards`, `er-cart-card`
5. **Done:** collection. `er-collection` (+ `er-quick-add`, `er-collection.css`) on
   `collection.json`, reusing `ptg-collection.js`; `ptg-collection-grid` and
   `collection.ptg.json` unchanged
6. **Done locally:** QA (theme check, schema check, browser tests, accessibility).
   Live preview, theme editor, checkout and Lighthouse still to do: see SETUP.md

## Home page content
Videos and reviews are empty on purpose and stay hidden on the live store until
filled with real ones. The previous home sections are disabled, not deleted.

## Product page notes
- The theme-editor save on `main` (47e7896) had overwritten
  `product.eternal-rose-box.json` with a copy of the default product template. The
  rose template was restored on `redesign` only.
- Empty until real content exists: videos, stories, reviews (no review app block in
  the template), social proof, gift progress threshold, note under Add to cart.
- One cart request for add-on + product needs the theme's cart drawer enabled;
  otherwise it falls back to two requests.
- Checked with a local render and sample data only, not in a live Shopify theme.

## Cart notes
- Reward levels live in Theme settings -> Redesign -> Cart rewards (not section
  blocks) so the product page gift bar can read the same values.
- A free gift needs its variant ID in the level AND an automatic discount that makes
  it free. An undiscounted gift is removed again by `er-cart.js`.
- Quantity changes use `/cart/update.js` so add-ons move with their parent line.
- Checked against a local mock of the cart endpoints, not a live store.

## Collection notes
- Measured from `/collections/all` only: title 34/50px, accent line 19/23px, pills
  36px, grid 2/4 columns with gaps 30x10 / 44x20, image radius 10px.
- Quick add is off by default and skips products that need a photo or engraving.
