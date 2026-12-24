# MMK Enterprises — Owner Operations & Recovery Runbook

## 1. Independent Owner Authentication (`/admin/bootstrap` & `/admin/login`)
- **Fail-Closed Header Rule:** On independent hosting (`STORE_HOSTED_AUTH=independent`, the default), `oai-authenticated-*` headers are **never trusted**.
- **First-Time Bootstrap (One-Time Only):**
  1. Generate a 32+ character secret locally (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Never paste it into chat.
  2. Set `STORE_OWNER_BOOTSTRAP_SECRET` in your hosting runtime secrets.
  3. Visit `/admin/bootstrap`, enter the secret, your display name, owner username, and a unique `15–128` character passphrase.
  4. Once created, `bootstrap-owner` permanently locks (`409 Conflict`)—only **one** `role = 'owner'` account can exist.
- **After Bootstrap:** Sign in at `/admin/login` with your owner username and password. You can change your own password from **My account**.

---

## 2. Team & Account Management (`/admin#team`)
- **Roles:**
  - `owner`: Full store access + Team management + `/api/admin/export` backup.
  - `manager` (Dad's role `<manager-username>`): Products, PDF catalogues, Shop settings, Orders. Cannot access Team or Export, and cannot modify/disable the owner account.
  - `catalogue`: Products and PDF catalogues only.
- **Resetting Dad's Password:** Click **New setup link / Reset access** on his card in **Team & security** and send him the private `/admin/activate#token=...` link privately (expires in 24 hours).

---

## 3. Secrets & Environment Variables (Never Commit to Git)
Configure these in your hosting dashboard:
- `STORE_HOSTED_AUTH=independent`
- `STORE_OWNER_BOOTSTRAP_SECRET` (set for initial setup; can be removed after owner account exists)
- `STORE_DATA_ENCRYPTION_KEY`: Base64-encoded 32-byte AES-256-GCM key (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). **CRITICAL:** Back this up in a password manager; losing it makes encrypted order delivery details unreadable.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (use `rzp_test_...` for testing).
- `STORE_LIVE_ENABLED=false` (keep `false` until Razorpay TEST acceptance and all business policies are complete and explicitly approved).

---

## 4. Backups & Migration
- **Source Code:** Backed up on your **Private GitHub** repo (`.gitignore` excludes `outputs/`, `.env*`, `.wrangler/`, `node_modules/`, `dist/`).
- **Business Data Export:** Owner can download `mmk-store-export.json` from `/admin#team` → **Download store backup** (products, settings, inventory, up to 5,000 orders). Store privately, never in Git.
- **Live Override Import Tool:** Use `node scripts/import-live-overrides.mjs <export.json> --sql-out outputs/import.sql` (for local D1) or `--apply-turso` (for Turso) to preserve manual product overrides and inventory.

---

## 5. Domain Cutover & Rollback (`mmkenterprises.in`)
1. Test the new host on its temporary staging URL first with `STORE_LIVE_ENABLED=false`.
2. **Do not** delete the old ChatGPT Site or detach `mmkenterprises.in` until staging is verified.
3. Preserve all GoDaddy email records (`MX`, `SPF`, `DMARC`, `DKIM`) untouched.
4. At cutover: release `mmkenterprises.in` and `www.mmkenterprises.in` from the old host if required, update GoDaddy `A`/`CNAME`/`TXT` to the new host's targets, verify HTTPS + `/robots.txt` + `/sitemap.xml` + `/admin/login`.
5. **Rollback:** Keep the previous deployment and database snapshot intact until the new host is proven live.
