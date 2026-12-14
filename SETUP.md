# Redesign: setup and go-live guide

The redesign was pushed to `main` on 2026-12-14, so it is on the theme connected to
`main`. The last commit before the redesign work reached `main` is `5a8be2b`.

## 1. Fix first

- **Free shipping says two different things.** Theme settings → Print to Gift →
  "Free shipping on every order" is on by default, while the announcement bar and
  home stats say free shipping over $50. Turn the setting off and set the
  threshold to 50, or change the wording. Match your rates in Shopify admin →
  Settings → Shipping and delivery.
- **Check these claims already in the theme:** "Returns are always on us",
  "30-day returns", "24/7 support", "Tracked shipping", dispatch within 2 business
  days, delivery days and holiday dates on the product page, and "Get 20% off your
  first order" in the footer (the discount code must exist).
- **Christmas:** check the delivery estimate settings and cut-off dates.

## 2. Check it on your store

In Shopify admin → Online Store → Themes, open the theme connected to `main` and
check:

- [ ] Home, a collection, the rose product and the cart, on a phone and a computer
- [ ] Add the rose box with both hearts engraved: the names show in the cart drawer,
      the cart page and checkout
- [ ] Tick the card add-on, add to cart: card and box both arrive
- [ ] Change quantity and remove lines in the drawer
- [ ] With reward levels set: cross each level and check the free gift is added,
      free, and removed again below the level
- [ ] PayPal / Google Pay buttons in the drawer
- [ ] Change a heading and reorder a section in the theme editor
- [ ] Lighthouse (Chrome DevTools) on the home page and the rose product

## 3. Set up in Shopify admin

**Products**
- Message card, stocking (or other named extra), delivery protection and an upsell
  product (e.g. a keychain). Delivery protection is a normal product; keep it out of
  collections.
- Assign the rose box to the `eternal-rose-box` theme template.

**Metafields** (Settings → Custom data; all single line text, all optional)

| On | Namespace and key | Used for |
|---|---|---|
| Product | `custom.tagline` | Italic line on product cards |
| Product | `custom.badge` | Badge on cards (or tag `badge:best-seller`) |
| Collection | `custom.eyebrow` | Small text above the collection title |
| Collection | `custom.hero_accent` | Italic phrase after the collection title |

`reviews.rating` and `reviews.rating_count` are filled in by your review app.

**Discounts** (only for rewards you really give)
- Free gift: an automatic "Buy X get Y" discount with the same minimum spend as the
  reward level, 100% off the gift. With more than one, allow them to combine.
- Free shipping level: a matching shipping rate.
- Gift card level: the bar only announces it. You send the card yourself.

**Menus** (Content → Menus): `main-menu` (header), `footer`, `customer-service`,
`information` (footer columns).

**Apps**
- Review app: add its block in the rose product's Reviews section. No review app
  block was found in the template.
- Search & Discovery: choose the collection filters.

## 4. Fill in the theme editor

**Theme settings → Redesign:** colours, heading font, snow, and Cart rewards
(up to 4 levels: spend, reward, icon, optional gift variant ID; lowest first).

| Where | What to fill in |
|---|---|
| Announcement bar | Messages and links; stripes, snow, rotation speed |
| Header | Logo (and seasonal logo), menu, menu images, country, search, account |
| Footer | Logo, brand name, tagline, rating (only if true), email, phone, address, "Message us" link |
| Home: Hero polaroids | 4 photos or products, heading, button, rating |
| Home: Stats strip | 4 true statements or numbers |
| Home: Moments | A collection, image and text per card |
| Home: Featured grid | Collection and product count |
| Home: Video reactions | Your videos, posters and products |
| Home: Review cards | Real reviews only |
| Home: Photo marquee | Customer photos you have permission to use |
| Product: blocks | Engraving preview image and text positions, add-on product, social proof count and reviewer (only if true), story images and videos, trust icons |
| Product: Product tools | Note under Add to cart (only what your policy covers), mobile buy bar |
| Product: sections | Image and text rows, videos, FAQ answers, reviews, "Pairs well" products |
| Cart drawer | Upsell, name card, message card and protection products; wording; express buttons |
| Collection | A "Moment" block per collection, hero text, trust lines, quick add |

Videos, reviews, stories and empty cards stay hidden until you fill them.

## 5. What was checked, and what wasn't

Checked with a local render and sample data: layout at 1440 and 390 px, add to
cart with engraving and add-on, cart drawer and free gift flows, collection
filtering, sorting, load more and quick add, an automated accessibility scan, and
theme check (the only new findings are untranslated strings in other languages).

Not checked: anything on your real store, including checkout, real variant
pickers and galleries, express buttons, the theme editor and Lighthouse scores.

## 6. Differences from the original brief

- Existing product blocks and cart drawer were extended, not rebuilt.
- Reward levels are theme settings, so the product page can read them.
- Product page: 4 trust icons, no quantity selector, your theme's accordions.
- Cart quantity changes use `/cart/update.js` so add-ons move with their product.
- Quick add is off by default and skips products needing a photo or engraving.
- Small red labels use a lighter tint so they can be read.
- Only the reference's all-products page was measured for collections.
- `collection.ptg.json` keeps its previous design.
- New wording is in English only.

## 7. Files

**New**
- `assets/`: er-base.css, er-chrome.css/js, er-home.css/js, er-product.css/js,
  er-cart.css/js, er-collection.css
- `sections/`: er-announcement, er-header, er-footer, er-hero-polaroids,
  er-stats-strip, er-moments, er-featured-grid, er-video-reactions,
  er-review-cards, er-ugc-marquee, er-product-tools, er-collection
- `snippets/`: er-head, er-button, er-stars, er-eyebrow-heading, er-badge,
  er-product-card, er-snow, er-country, er-video-card, er-cart-card, er-rewards,
  er-quick-add
- `DESIGN-NOTES.md`, `SETUP.md`

**Changed**
- `assets/`: pdp.js, ptg-cart.js, ptg-collection.js, ptg-rose.js
- `config/settings_schema.json`, `layout/theme.liquid`, `locales/en.default.json`
- `sections/`: header-group.json, footer-group.json, main-cart-items,
  main-product, ptg-cart-drawer, ptg-rose-faq, ptg-rose-reviews
- `snippets/`: ptg-cart-line, ptg-rose-addon, ptg-rose-giftbar, ptg-rose-proof,
  ptg-rose-rating, ptg-rose-stories
- `templates/`: index.json, collection.json, product.eternal-rose-box.json

Old sections are turned off in the templates, not deleted.
