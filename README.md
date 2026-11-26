# MMK Enterprises — separate living showroom preview

Premium electrical storefront with an interactive CSS 3D lighting scene, D1-backed guest carts, owner order/inventory screens, and server-side Razorpay Standard Checkout integration.

## Catalogue and visual theme

The supplied October 2026 GM price list contributes 560 source SKUs grouped into 392 models. Together with the retained showroom edit, 408 products are searchable by category, collection, model and SKU. Cards paginate in groups of 24. Manufacturer MRPs and reference imagery are labelled; the single ambiguous MRP stays On request and cannot enter the cart. `CATALOGUE_IMPORT.md` records the source and image details. `public/theme.css` defines the responsive twilight glass design shared by the storefront routes.

## Switch and plate configurator

The existing switch studio now offers a catalogue-backed combination builder. Customers choose one of five G-Magic switch models (10AX one-way, two-way and bell push; 16AX one-way and two-way), then choose Graphite Grey or Snow White. G1 or G3 plates are offered according to the source catalogue fit notes. Sixteen real catalogue finishes are available in each family.

The assembly is a CSS illustration with approximate finishes and scale, not an exact assembled-product photograph. Swiping the preview or scrolling the finish rail changes only the plate. Arrow buttons and keyboard controls provide the same action. The switch SKU, switch finish and light state stay selected. Mobile preview positioning keeps the result visible while changing controls; reduced-motion preferences disable plate animation.

Both chosen SKUs can be added to the saved bag in one validated cart update, or used to prepare a compatibility enquiry. Nothing is sent automatically. Model links open the relevant product page. Selection preferences are saved in this browser; no personal information is stored with them. `public/switch-builder-model.js` owns pairing/selection logic; `public/switch-builder.js` and `public/switch-builder.css` implement the interface.

Run `node --test tests/store.test.mjs tests/catalogue.test.mjs tests/switch-builder.test.mjs` for the full regression suite.

## Runtime

Uses the supplied Sites/Vinext integration and Cloudflare D1. Preserve `.openai/hosting.json` project identity. Build through the Sites `build-site.mjs` helper. `node --test tests/store.test.mjs tests/catalogue.test.mjs` runs payment and API security tests against SQLite and a mocked Razorpay provider. `node node_modules/typescript/bin/tsc --noEmit` checks types.

`app/store.html` is the storefront; `public/store.js` and `public/store.css` implement the UI. API routes delegate to `lib/store-api.ts`. `business.json` and `catalogue.json` are authoritative shop configuration. `db/schema.ts` and ordered Drizzle migrations own schema changes. Order/customer information is never stored in source.

## Owner workspace

Visit `/admin` using the owner's ChatGPT account. The server authorizes using the configured `STORE_OWNER_USER_ID` or verified `STORE_OWNER_EMAIL`; these are runtime settings, never browser values. Owner email is configured for this site. Orders are read-only here; inventory changes require same-origin requests and owner authorization.

## Checkout review

The bag leads to delivery details, then a server-validated itemised review. With payments disabled the final action only prepares a copyable enquiry. No order or payment success is fabricated. Delivery information used for a preview review is validated transiently and is not saved as an order. Missing delivery and tax configuration leaves the payable total unavailable.

## Payment activation

No Razorpay credentials were supplied. No real gateway transaction has been tested. Live payments are intentionally disabled.

1. Complete Razorpay business/account activation outside chat. Configure test-mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and an independently generated `RAZORPAY_WEBHOOK_SECRET` as secret runtime values through the hosting controls. Never paste secret values into source, issue comments, or ordinary chat.
2. Make the merchant's chosen callback/webhook origin publicly reachable when ready. The current site remains owner-private. A private Sites authentication wall prevents Razorpay from reaching its webhook. Do not place service-bypass credentials in webhook URLs. Arrange a supported public endpoint or explicitly change the site's audience for the store launch.
3. Register `/api/payments/webhook` for `payment.captured` and `order.paid` in Razorpay. Enable automatic payment capture. The handler verifies the raw-body HMAC, checks the payment against Razorpay's API, matches amount/currency/order, and deduplicates event IDs. Provider notification reaches the handler only after the hosting access boundary permits it.
4. Perform actual Razorpay test payments, including success, failure, dismissal, delayed capture, interrupted browser return, resumption after refresh, and duplicate webhook delivery. The local tests use a mocked provider and do not establish that the merchant account or gateway configuration works.
5. Replace sample product prices and quantities. Mark every product's `approvedForSale` only after verification. Fill `business.json` with the real shop address, phone, WhatsApp (`91` plus 10-digit mobile), email, delivery PIN codes, final shipping charge in paise, tax treatment, shipping policy, cancellation/returns/refund/warranty terms, and privacy contact. Confirm data retention and deletion procedures with the business. Set `readyForSales` only after review.
6. Count stock and set available quantities in `/admin`. Live stock deductions and order insertion are one D1 transaction with a nonnegative stock constraint. Unpaid/uncertain orders keep their allocation for manual review; never blindly restock or retry an uncertain gateway creation with a new key.
7. Replace test credentials with live credentials and set runtime `STORE_LIVE_ENABLED=true` only after the above has been verified. Publish the environment revision. The server also requires completed business settings, approved catalogue prices, owner access configuration and a webhook secret before enabling live payments. Resolve existing test/pending orders before changing gateway credentials.
8. Check publicly accessible checkout, webhook reachability, owner access, order fulfilment, refund handling, backups and operational monitoring before advertising the store. Refunds and disputes are managed manually in Razorpay; there is no automated refund/fulfilment integration.

## Payment consistency

The browser sends product IDs/quantities and an idempotency UUID, never a trusted price. Orders use server-side catalogue totals. A verified signature alone is insufficient: captured amount, currency and gateway order must also match. Payment retries reuse the original gateway order, including after refresh. An uncertain create request is held for reconciliation rather than risk creating a duplicate payable order. An order is not marked paid on client callbacks alone.

## Data

Guest carts are bound to an opaque HttpOnly, Secure, SameSite=Lax cookie with 30-day expiry. A narrowly scoped HTTP preview cookie supports local development only. Carts are not account-synchronized across devices. Session expiration and rate buckets are periodically pruned; order retention is an owner operational responsibility pending a confirmed policy. Losing browser cookies loses guest access; the shop owner can look up the order using its reference.


## Living showroom rendering and verification

The new preview has its own Site identity, D1 database and R2 binding. It does not modify the prior MMK Site or connect mmkenterprises.in.

`public/scene.js` builds original illustrative ceiling and table fans. Blade groups rotate independently at a 16-second display cycle; mount, motor, housing, grille and stands stay fixed. Three.js WebGL is progressive and used only on the showroom home. A Canvas 2D software renderer projects the same 3D mesh when WebGL is unavailable; it is not a rotating photograph or prerecorded video. `?no3d=1` exercises the explicitly labelled static fallback. All automatic movement stops offscreen, on hidden tabs and for reduced-motion preferences. Manual viewpoints and switch controls remain. Vertical touch panning is preserved with pan-y and a horizontal drag threshold.

The cloud preview browser has WebGL disabled. Browser verification uses software 3D; the GPU renderer must still be checked on a WebGL-enabled device. Native touch gestures and OS preference emulation are not exposed by this test browser. Responsive captures use a real 390×844 same-origin iframe viewport, not a mockup or physical phone. The supported motion clip is a recording of the rendered canvas, not a full desktop screen recording.

Product pages are real `/products/:slug` routes with galleries, specifications, product selections and quantities. Samples have real manufacturer photos, sample prices and explicitly unconfirmed stock. Admin product overrides, settings and photo references are stored in D1/R2. API mutations require owner identity and same-origin checks. Photos accept bounded JPEG/PNG/WebP payloads; SVG uploads are rejected. Live payment gating also requires confirmed stock, delivery and tax terms. Quote totals stay unavailable until configured; no delivery charge is invented.

Source photo provenance is recorded per product in catalogue.json. Third-party photographs remain subject to their owners' rights and should be replaced with business-owned or otherwise authorised assets before public launch. Fonts are locally hosted open-font Manrope and DM Sans with accompanying licenses. Three.js is MIT-licensed with its license included under public/vendor.
