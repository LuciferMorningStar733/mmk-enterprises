# MMK Enterprises — Task Ledger

## P0 — Identity, Preservation & Baseline
- [x] Verify `MMK_SOURCE_v19.zip` SHA-256 (`7fcb4d4d...51da2f`)
- [x] Safely extract to `mmk-web/` without nesting or overwriting archive
- [x] Install pinned dependencies (`corepack pnpm install --frozen-lockfile`)
- [x] Run baseline regression suite (`35/35` passing)
- [x] Record baseline `tsc --noEmit` status (9 pre-existing errors in `lib/store-api.ts`)
- [x] Initialize Git repository with baseline commit
- [x] Verify `corepack pnpm build`
- [x] Apply local D1 migrations in journal order (`0000`–`0005`) and verify local dev server

## P1 — Concrete Blockers
- [x] Fix `lib/store-api.ts` TypeScript errors (`tsc --noEmit` clean)
- [x] Fix Google indexing blockers (`app/store.html` meta robots + `lib/security.ts` `X-Robots-Tag` split for public vs admin/private routes + `lib/page-shell.ts`)
- [x] Add initial server-rendered product metadata/content for `/products/[slug]` (SEO-03) and dynamic `/robots.txt` + `/sitemap.xml`
- [ ] Verify mobile/accessibility/390px layout on local dev

## P2 — Daily Administration & Independent Owner Auth
- [x] Design & implement independent owner authentication (no spoofable `oai-authenticated-*` headers; atomic single-owner bootstrap via `STORE_OWNER_BOOTSTRAP_SECRET`)
- [x] Audit & update `.env.example` completeness (`STORE_DATA_ENCRYPTION_KEY`, `STORE_HOSTED_AUTH`, `STORE_OWNER_BOOTSTRAP_SECRET`)
- [x] Write `docs/OWNER_RUNBOOK.md` and `docs/DAD_MANAGER_GUIDE.md`

## P3 — Quotations & Catalogue Usability
- [x] Dedicated item-name/model/SKU autocomplete (`#searchSuggestions` ARIA combobox in `app/store.html` + `public/store.js`)
- [x] Cart estimated quote + special-discount request (WhatsApp/email draft, zero PII in URLs, explicit unapproved-estimate status)
- [x] Brand filter normalization (`GM`, `GM Modular`, `GM Modular Private limited` matched under `GM Modular` without altering stored D1 data)
- [x] Clarified Option 2 quote builder (`showQuickQuoteBuilder()` — quick manual item/SKU/variant list builder with live subtotal & `pricePending` separation)

## P4 — Affordable Hosting Proof (<= INR 159/month)
- [x] Benchmark PBKDF2 600k iterations (`1126 ms` hash / `1215 ms` verify) vs Cloudflare Workers Free 10 ms CPU budget
- [x] Compare verified month-by-month plans <= INR 159 incl. tax (`docs/ARCHITECTURE.md`)
- [x] Create portable Turso/libSQL & S3/R2 adapters (`lib/portable-db.mjs`, `lib/portable-r2.mjs`) and live-override importer (`scripts/import-live-overrides.mjs`)
- [x] Deploy staging build to Netlify + Turso + Blobs (`https://mmk-enterprises.netlify.app`, `products=559`, `/admin/bootstrap` locked)
- [ ] Re-upload 3 photos (`1392`, `1393`, `1394`) and 2 PDFs (`CUBA`, `FOUR FIVE`) + invite Dad (`<manager-username>`)
- [x] Cut over `mmkenterprises.in` DNS from ChatGPT Sites to Netlify (`Server: Netlify`, HTTPS active, `/robots.txt` + `/sitemap.xml` live, `/admin/login` `noindex` intact)
- [ ] Submit `https://mmkenterprises.in/sitemap.xml` in Google Search Console & verify Google Business Profile

## P5/P6 — Razorpay TEST & Approved LIVE Release
- [ ] Real Razorpay TEST transaction & webhook acceptance (secrets configured by owner)
- [ ] Explicit owner approval gate before enabling LIVE payments
