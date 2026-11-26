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
- [ ] Design & implement independent owner authentication (no spoofable `oai-authenticated-*` headers)
- [ ] Audit & verify Dad's manual product/PDF/settings workflows and `.env.example` completeness (`STORE_DATA_ENCRYPTION_KEY`)

## P3 — Quotations & Catalogue Usability
- [ ] Dedicated item-name/model/SKU autocomplete
- [ ] Cart estimated quote + special-discount request (WhatsApp/email)
- [ ] Clarified Option 2 quote builder

## P4 — Affordable Hosting Proof (<= INR 159/month)
- [ ] Benchmark PBKDF2 600k iterations vs Cloudflare Workers Free CPU budget
- [ ] Compare verified month-by-month plans <= INR 159 incl. tax
- [ ] Prepare portable staging build, backup/restore test, and DNS cutover plan

## P5/P6 — Razorpay TEST & Approved LIVE Release
- [ ] Real Razorpay TEST transaction & webhook acceptance (secrets configured by owner)
- [ ] Explicit owner approval gate before enabling LIVE payments
