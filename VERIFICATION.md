# MMK storefront — switch and plate configurator, 3 November 2026

## Latest revision

The switch studio now keeps a selected switch module and its finish fixed while customers swipe through plate finishes. The model offers 10 real switch SKUs (five models in two finishes), 32 plate SKUs across the documented G1/G3 families, 16 finish choices per family, on/off illustration, native horizontal finish browsing, preview swipes, arrow buttons and keyboard navigation. Switching between 10AX and 16AX retains the finish and selects the matching plate family. Contextual product links open the configurator with the requested SKU.

A combined bag action sends both parts in one cart update using the existing server-side price and quantity validation. A rejected part leaves the cart unchanged. The enquiry action prepares text only. Access and payment settings are preserved: owner-private, live payments disabled. The preview labels finish, scale and assembly as illustrative and asks for physical-fit confirmation; catalogue family suitability is sourced to PDF pages 10 and 11.

Latest checks passed:

- All 13 tests in `tests/store.test.mjs`, `tests/catalogue.test.mjs` and `tests/switch-builder.test.mjs` passed. The new cases iterate all plate choices for every supported switch, verify switch/finish/light-state retention, G1/G3 restrictions, matching-finish transfer, invalid/deleted products, exact pair prices, cart merge without input mutation and backend atomic update failure.
- TypeScript check passed. Storefront and module JavaScript syntax checks passed.
- Configurator stylesheet parsed successfully with PostCSS. All referenced component DOM IDs resolve uniquely.
- Production build is performed by the packaging workflow against the exact pushed source.

Browser/device QA remains unverified because the managed preview route returned ERR_CONNECTION_REFUSED in this environment. Native touch gestures, sticky layout and live visual composition still require device review; state/API tests do not certify those browser behaviors. The implementation uses native overflow scrolling, pan-y on the assembly, keyboard alternatives and reduced-motion support. No alternate browser server or network bypass was used.

---

## Earlier catalogue revision


## Result

Added the user-supplied GM October 2026 catalogue and restyled the storefront with a twilight navy background, translucent glass surfaces, blue/lilac/pink heading glow, restrained reflections, dimensional hover states and a brighter catalogue section. All customer routes share the new theme. Mobile layouts retain readable text, bounded grids, accessible controls and reduced-motion support.

560 source SKUs are represented in 392 model groups; 408 products include the earlier showroom selections. Real finish/configuration variants are grouped. Category and collection dropdowns, SKU search and 24-item pagination support the larger collection. Product pages link to the source PDF. Listed MRPs are distinguished from MMK sale prices. GM 8059 has an ambiguous printed MRP and is labelled On request; the server rejects adding it to the cart.

Existing server-backed carts, delivery validation, checkout review, enquiry preparation, protected admin and Razorpay preparation are preserved. Admin edits retain imported metadata and categories. Sale approval and confirmed stock remain false for every new imported model. The existing Site remains owner-private. Live payments remain disabled.

## Passed checks

- `node --test tests/store.test.mjs tests/catalogue.test.mjs`: 9 tests passed. Coverage includes all 560 source-to-variant price mappings, model/SKU uniqueness, source references, variant prices, unknown variants, ambiguous-price rejection, category/collection/SKU search, 24/48-item pagination, cart persistence/updates/removal, delivery review, server-owned amounts, CSRF/body limits, session/owner isolation, idempotent payment order creation, captured-payment validation and signed webhook replay handling.
- `node node_modules/typescript/bin/tsc --noEmit`: passed.
- JavaScript syntax checks for the storefront and admin: passed.
- Theme parsed with PostCSS without errors.
- All 416 referenced image files decoded successfully (392 new references plus 24 earlier photos).
- Catalogue table layouts and source image crops were visually inspected; see CATALOGUE_IMPORT.md for image-reference limitations.
- Production build is run by the packaging workflow against the exact pushed source revision.

## Browser verification limit

The first managed-preview attempt was blocked by a stale local Vinext lock for a process that no longer existed. After removing that generated stale lock, the supported preview launcher reported `http://terminal.local:4173/` running. The cloud browser still returned `ERR_CONNECTION_REFUSED`. No replacement preview server, network permission change or sandbox bypass was used. Consequently, visual viewport, keyboard, native touch, WebGL and motion regression checks on this revision remain unverified in-browser. Source responsiveness and automated rendering/filter checks are not substitutes for device QA.

Razorpay requests in the tests are mocked. No real gateway transaction, public webhook delivery, refund, public launch, DNS change or payment activation was performed.
