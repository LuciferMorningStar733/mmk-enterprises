# GM Fans & Appliances · August 2026

Reviewed import from the owner's 118-page `A4 Fan Catalogue Aug 2026.pdf` on 14 November 2026. The catalogue contains 150 enriched model ranges: 148 additions and improvements to the existing Cosmos and Aero 360 identities. Existing database overrides remain authoritative.

Each range has three reviewed features, a distinct sales hook, a description, selection guidance, specifications, a manufacturer reference photograph and an exact catalogue-page link. These are model families, not an invented SKU/finish inventory. Coming-soon advertisements were excluded. Inconsistent technical values were omitted rather than guessed; see `provenance.json` and each affected buying note.

## Prices and availability

105 ranges have one reviewed catalogue MRP. Forty have a selection-dependent range and five have no clear printed MRP: Artic Mist, Fortune, Air Blast Farrata D, Air Burst D and Dynamite Pedestal. These 45 ranges require price confirmation and cannot enter a payable cart. Catalogue MRPs are reference amounts, not confirmed MMK selling prices. Imported products have unconfirmed stock and sale approval disabled. Preview quantities follow the existing storefront convention. Live payments remain disabled.

## Images and documents

Original embedded PDF images were extracted with their alpha masks and converted to lossless WebP. Thirteen models additionally use matching official GM store packshots, whose source URLs remain in `official-photos.json`. Candidate photos were visually checked; unrelated fashion artwork was excluded. No generated product geometry, simulated detail or false high-resolution claim is used. Small supplier originals retain their actual resolution.

Seven losslessly split PDF volumes preserve all 118 pages while fitting the hosting asset limit. `sourcePage` identifies the page within its volume; `originalSourcePage` identifies the supplied PDF page. `pdf-integrity.json` pins structurally screened files by SHA-256. Raw compressed image bytes can coincidentally contain PDF action keywords. Every PDF object dictionary was checked with PyMuPDF, excluding raw image streams; no JavaScript, launch action, embedded-file, rich-media, XFA or encryption object was found. The stricter raw-byte screen for manager uploads was not weakened.

## Editing and repeatability

The protected product editor supports the hook, feature list, description, buying notes, price-confirmation status and normal product fields. Manual edits retain server validation, role checks, CSRF protection and optimistic revisions.

These scripts are offline maintenance helpers, not automatic PDF importing or runtime AI. `build-gm-fans.py --pdf /path/to/original.pdf --ocr-dir /path/to/reviewed-ocr` expects reviewed 2× Tesseract TSV files and `technical-rows.txt`. Check extracted image candidates visually, apply `reviewed-prices.json` and the official-photo manifest, then run `finalize-gm-fans.py` once to convert native PNGs and assemble the catalogue. Re-run the build step before another finalization. The original PDF and temporary OCR files are not bundled into the source repository.

No inference provider, API key or recurring service was added. Descriptions and feature claims are reviewed catalogue content, with official imagery where a reliable model match was available. Separate quotation and compatibility-recommendation features are not part of this import.
