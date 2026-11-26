# GM October 2026 catalogue import

Imported from the user-supplied `GMAGIC Price List Artwork 24102026.pdf` (41 PDF pages). The original PDF is preserved at `/catalogues/gmagic-oct-2026.pdf` on the owner-private Site.

## Coverage

- 560 distinct priced/listed source SKUs across the 18 price-table PDF pages.
- 392 model groups, with real catalogue finishes or configurations as variants.
- The earlier 16 showroom selections are preserved, for 408 total products.
- Collections: G-Magic, G-Met, G-Wood, G-Home, G-Era, Cuba and GM Essentials.
- Categories include switches, sockets, plates/boxes, extension boards, adapters, doorbells, night lamps, lamp holders, plug tops, dimmers/regulators, data/TV and electrical accessories. Existing fans, bulbs, battens and wires remain available.
- Page, model, SKU, HSN, item text and price provenance are retained. Each product links back to the source PDF page.

The displayed catalogue amounts are manufacturer MRPs printed in October 2026, not confirmed MMK selling prices. Sale approval and confirmed-stock flags remain false. Internal preview quantity limits are not presented as physical stock.

## Source ambiguity

The MRP printed for GM 8059 / `10GM8059XSSABFT` reads `112100`, without a decimal point. This amount was not guessed. The product is displayed as **On request** and blocked from the cart until its price is confirmed. It remains visible and can be included in a prepared product enquiry.

## Images

392 compact WebP reference assets were extracted from the source PDF, totalling about 3 MB. 322 are tied to printed model labels, 43 are explicitly labelled range references, and 27 use an explicitly labelled catalogue excerpt because a reliable separate product photo was unavailable. A source image may show a different finish; it is not represented as a verified photo of every variant. Original catalogue layout and model-reference crops were visually sampled. Exact-SKU image verification across every source photograph remains an owner review item.

## Reproduction

Run `scripts/catalogue/import-gmagic.py INPUT_PDF SCRATCH_OUTPUT_DIRECTORY`, followed by `scripts/catalogue/build-gmagic.py INPUT_PDF SCRATCH_OUTPUT_DIRECTORY/rows.json SITE_ROOT`. The build helper replaces only its generated asset folder and catalogue entries marked with a source PDF. Existing showroom selections and database catalogue overrides are preserved. Ordered source rows and the crop/import report live in `data/`.

Storefront cards load 24 items at a time. Filters cover category, collection and brand; search matches names, model codes and complete variant SKUs. Admin edits retain catalogue provenance. No payment setting, domain or audience expansion was performed.
