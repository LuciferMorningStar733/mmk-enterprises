# MMK Enterprises — Architecture & Hosting Decision (P4)

**Prepared:** 26 November 2026  
**Budget Ceiling:** ≤ ₹159/month total (including GST and mandatory add-ons), billed month-by-month, commercial use allowed, custom domain + HTTPS required.

---

## 1. Verified PBKDF2 CPU Benchmark (26 Nov 2026)

Measured on Node `v24.19.0` running the existing `lib/admin-auth.mjs` (`@noble/hashes` PBKDF2-SHA256 at `600,000` iterations, required to stay byte-for-byte compatible with Dad's existing `<manager-username>` verifier):

- `hashAdminPassword`: **1,126 ms** CPU time
- `verifyAdminPassword`: **1,215 ms** CPU time

### Critical Portability Finding
**Cloudflare Workers Free** enforces a **10 ms CPU time limit** per invocation. Running `600,000`-iteration PBKDF2 in JS (`~1,200 ms`) exceeds that limit by **>100×** and will fail on `/admin/login` and `/admin/activate` on Cloudflare Free. Lowering iterations is rejected by security policy.

---

## 2. Hosting Comparison (Verified 26 Nov 2026)

| Option | Commercial Use | Monthly Cost (incl. tax) | Billing Cycle | PBKDF2 `600k` Fit | DB & File Storage | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **Cloudflare Workers Free + D1 + R2** | Yes | ₹0 | Monthly | **FAILS** (10 ms CPU cap vs ~1,200 ms PBKDF2) | Native D1 + R2 | Blocked unless Paid ($5/mo) |
| **Cloudflare Workers Paid** | Yes | $5 USD/mo (~₹425+ + tax) | Monthly | Passes (30s–5m CPU) | Native D1 + R2 | **Over ₹159/mo budget** |
| **Netlify Free + Turso/libSQL Free + Cloudflare R2 Free** | **Yes** | **₹0** (300 credits/mo; pauses if exhausted) | Monthly | **Passes** (10s sync function limit) | External DB + R2 (needs adapter) | **Best ₹0 commercial candidate** |
| **HostStack Shared Node.js Nano** *(India)* | Yes | ₹99 + 18% GST = **₹116.82** *(arithmetic; checkout unverified)* | Monthly (UPI) | Passes (Node v22, 1 GB RAM) | Local SQLite/files (unverified persistence) | Candidate — needs live checkout/runtime check |
| **HostStack KVM VPS (Spark X1)** *(India)* | Yes | ~$5/mo (~₹425+ + GST) | Monthly (UPI) | Passes (full Node + PM2) | Local SQLite + disk | **Over ₹159/mo budget** |
| **Vercel Hobby / Pro** | Hobby: **No** (commercial banned); Pro: $20/mo | $0 (ineligible) / $20+ | Monthly | — | — | **Ineligible / Over budget** |

---

## 3. Recommended Migration Path

1. **Primary ₹0/month Staging & Launch Candidate**: **Netlify Free** (commercial-eligible, 10s function timeout handles `1.2s` PBKDF2 cleanly, custom domain + HTTPS) paired with **Turso (libSQL) Free** (SQLite-compatible, so `drizzle/` migrations & `db/schema.ts` port with minimal adapter changes) + **Cloudflare R2 Free Tier** (10 GB storage, zero egress fees for `/media/*` & `/catalogues/*`).
2. **Alternative ≤ ₹159/month Single-Box Candidate**: Verify **HostStack Node.js Nano** (`₹116.82/mo` incl. 18% GST) checkout availability and disk persistence before any purchase.
3. **Cutover Rule**: Stage and test everything on a temporary hostname first with `STORE_LIVE_ENABLED=false`, then release `mmkenterprises.in` / `www` from ChatGPT Sites (`custom-domains.chatgpt.site`) only at the approved cutover window while preserving GoDaddy `MX` / `SPF` / `DMARC` records.
