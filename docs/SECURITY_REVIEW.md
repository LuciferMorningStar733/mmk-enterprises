# MMK Enterprises — Pre-Release Defensive Security Review

**Date:** 3 December 2026  
**Scope:** Independent Netlify + Turso + Netlify Blobs deployment (`https://mmkenterprises.in`)

---

## 1. Attack Surfaces Audited & Controls Verified

| Attack Vector | Control in Place | Verification |
| --- | --- | --- |
| **Spoofed ChatGPT Proxy Headers** | `ownerIdentity()` fails closed unless `STORE_HOSTED_AUTH=chatgpt` | Tested in `tests/admin.test.mjs` |
| **Owner Self-Claim / Escalation** | `POST /api/admin/auth/bootstrap-owner` requires `>=32`-char `STORE_OWNER_BOOTSTRAP_SECRET` (constant-time SHA-256 compare) + atomic `WHERE NOT EXISTS`; `/api/admin/accounts` blocks `role='owner'` creation/demotion/disabling | Tested in `tests/admin.test.mjs` |
| **Brute-Force / Rate-Limit DoS** | Fixed `ip()` in `lib/admin-auth.mjs` & `rate()` in `lib/store-api.ts` to read Netlify's trusted `x-nf-client-connection-ip` before `cf-connecting-ip` so visitors do not share a single `'local'` bucket | Verified in code + `tests/admin.test.mjs` |
| **Clickjacking** | Tightened `Content-Security-Policy` `frame-ancestors` from `'self' https://chatgpt.com` to `'self'` | Verified in `lib/security.ts` |
| **Prototype Pollution (`__proto__`)** | `JSON.parse` reviver in `lib/store-api.ts` rejects `__proto__`, `constructor`, and `prototype` keys | Verified in `lib/store-api.ts` |
| **CSRF & Cross-Origin Writes** | Same-origin `Origin` + `Sec-Fetch-Site` checks on all non-GET APIs + `X-MMK-CSRF` session token on manager/owner password sessions | Tested in `tests/admin.test.mjs` & `tests/store.test.mjs` |
| **Session Hijacking / Fixation** | `__Host-mmk_admin` (`Secure; HttpOnly; SameSite=Strict; Path=/`), 30-min idle / 8-hr absolute expiry, rotated on login/password change, revoked on role/disable/reset | Tested in `tests/admin.test.mjs` |
| **IDOR (Orders & Carts)** | Guest orders scoped by `WHERE id=? AND session_id=?`; `publicOrder()` strips encrypted customer delivery data; `/api/admin/orders` requires `orders` capability | Tested in `tests/store.test.mjs` |
| **Price / Quantity / Variant Tampering** | Server `normalizeCart()` and `cartAmount()` compute integer paise from server catalogue/variant records; `pricePending` items rejected | Tested in `tests/store.test.mjs` & `tests/catalogue.test.mjs` |
| **Malicious Uploads (SVG/XXE/Polyglot/EXIF)** | `sanitizeImage()` validates PNG/JPEG/WebP structure, CRC, dimensions (`<=24 MP`), strips EXIF/comments; `validateCataloguePdf()` screens active PDF objects | Tested in `tests/security.test.mjs` |
| **Path Traversal (`/media/:key`, `/catalogues/:key`)** | Strict UUIDv4 regex + extension allowlist | Verified in `app/media/[key]/route.ts` & `lib/catalogue-docs.mjs` |
| **CSV Formula Injection** | Manager CSV export escapes leading `=`, `+`, `-`, `@` | Verified in `public/manager.js` |

---

## 2. Residual Operational Notes
- `STORE_LIVE_ENABLED` remains `false` (online payments disabled until Razorpay TEST acceptance and business policies are complete).
- Keep `STORE_DATA_ENCRYPTION_KEY` backed up privately; losing it makes future encrypted order records unreadable.
- Security controls reduce risk and do not replace periodic dependency updates or an external penetration test.
