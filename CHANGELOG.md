# Changelog — MMK Enterprises (`mmkenterprises.in`)

All notable updates, security hardening, UI/UX improvements, and admin/storefront features are documented here.

## [2026-12-26] — Cloudflare Git Auto-Deployment Enabled
- Connected `LuciferMorningStar733/mmk-enterprises` (`master`) to Cloudflare Workers Builds (`mmk-enterprises`).
- Documentation-only follow-up to verify the Git-triggered production deployment.

## [2026-12-11] — Pre-Launch Hardening, Admin Tools & Brand Polish
### Added
- **Admin Product Row Actions:** 1-tap **Photo** swap (client-side 1600px compression + EXIF rotation), **Save**, **Edit**, and permanent **Delete** (`/api/admin/products/:id/delete`) with confirmation.
- **Admin Product Sorting:** Sort by **Relevant (AI)**, **Newest listed**, **Price: low to high**, and **Price: high to low**.
- **Official Contact & Online-Only Delivery Banner:** Centralized `support@mmkenterprises.in`, `orders@mmkenterprises.in`, `+91 86886 79800`, clickable footer links, `Organization` JSON-LD, and top flex banner (*100% Online-Only for Direct-to-You Prices · Same-Day Hyderabad Delivery if Ordered Before 2 PM*) linked to full legal `/terms`.
- **Raster OpenGraph Card:** Added `1200×630` `/og-image.png` for WhatsApp and social link previews.
- **Website Editor AI:** Added `GEMINI_API_KEY` (`gemini-2.0-flash`) support alongside `OPENAI_API_KEY`.

### Fixed
- Removed `pricePending` / `approvedForSale` gating for all admin-saved products so uploaded items immediately display their selling price.
- Fixed admin sidebar `height: 100vh; overflow-y: auto` clipping on tablets/iPads.
- Fixed mobile touch targets (`>= 44px` on `.menu-toggle`, `.bag`, `.chip`, `.scene-toolbar button`, and mobile Quote Maker buttons) and admin notice button spacing.
- Added atomic `AND available>=?` inventory guard, `O(1)` `invMap` lookup, `pricePending` cart filter, empty-bag `/api/quote` guard, and `X-Frame-Options: SAMEORIGIN`.

## [2026-12-07] — Security & WCAG AA Audit Fixes
- Defaulted Quote Maker, A4 PDFs, and WhatsApp summaries to **No GST (Unregistered)** (`gstMode: 'none'`).
- Added client-side `preparePhoto()` (1600px max, `< 400 KB`, EXIF orientation baked) and chunked Base64 in `lib/portable-db.mjs`.
- Prioritized `cf-connecting-ip` (with `x-forwarded-for` first-hop fallback) for rate limiting.
- Fixed WCAG AA lime button contrast (`#080a10`), dark focus rings (`var(--highlight)`), muted text floor (`#8a97b0`), `overflow-x: clip`, and `public, max-age=31536000, immutable` caching on `/media/:key`.
- **Contractor Bulk SKU Pad:** Added multi-line SKU paste (`GM 1001 x 40`) inside Quick Quote Builder (`public/store.js`) and wired `orders@mmkenterprises.in` for quote email drafts.
- **Quote Maker & CSV Power Tools:** Added 1-tap **Bulk % Off MRP** in Quote Maker and **Import CSV (`SKU,Price,Stock`)** in `/admin` → Products (`app/admin/admin.html`, `public/manager.js`).

## 2026-12-25 — Launch-readiness hardening

- Preserve the pre-change Git commit in the rollback branch `rollback/pre-launch-audit-2026-12-25`.
- Keep payments disabled. Separate explicit price/stock approval from imported supplier reference values and reject stale quick edits.
- Atomically reserve aggregate inventory with order creation; prevent partial commits on the portable database adapter.
- Sign checkout reviews with the existing protected key rather than using an unauthenticated digest.
- Align the fallback delivery policy with the public 1 PM cutoff. Same-day Hyderabad delivery remains subject to confirmed stock, eligible address and holiday/carrier conditions.
- Redact unnecessary specific internal identifiers in current documentation; historic public commits remain available. Do not place secrets in this repository.
- Run regression checks on push/PR and read-only scheduled production health checks.
- BOQ adds all eligible lines in one transaction-like bag update; oversized/unavailable estimates become complete enquiries, with printable A4 and explicit attachment guidance.
- Merchant metadata now omits misleading offers; missing uploaded FOUR FIVE PDF links to the verified manufacturer viewer. Missing other uploads are hidden and reported in admin; /boq is in the sitemap and both dispatchers.
- Customer records now use authenticated encryption when a valid hosting key exists, with consent, validation, deduplication, owner-managed legacy protection and protected backups. Without the key, direct enquiry and local quotation/PDF remain available; saved customer data is disabled. See docs/CUSTOMER_PRIVACY_OPERATIONS.md before rolling back.
- Authentication requires 15-character new passphrases, bounded concurrent login attempts, and trusted ingress selection. Existing passwords remain valid; 600k KDF upgrade is opt-in after hosting CPU verification, and edge MFA still requires configuration.
- Updated dependency locks, including Next, React/RSC and Vite. Final local test/build and audit: 59/59 tests pass; TypeScript, Cloudflare and Netlify builds pass; npm audit reports zero vulnerabilities in the installed lock at the time of the check.
