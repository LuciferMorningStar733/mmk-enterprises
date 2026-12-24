# MMK digital-only launch checklist

## Intended public mode

Premium online-only Hyderabad electrical showroom, catalogue browsing, project planning and confirmed quotations. No online payment launch is authorized. The published same-day delivery cutoff is 1 PM IST; confirmed stock, eligible Hyderabad address, carrier availability and holiday delays apply. No new offers or guaranteed delivery are introduced.

## Catalogue review

Read-only public snapshot on 25 December 2026 (before this patch): 564 grouped products, 724 variants, 38 categories and 4 brands. 45 product groups were price-pending or zero-priced; 18 marked approved for sale, 11 stock-confirmed, 10 both approved and in stock. Some historical flags may have been inferred by the old quick-edit handler. Review each flagged item against supplier price, real selling price and physical availability; do not promote reference MRP or placeholder quantities into real selling prices or availability. Descriptions and missing supplier documents need source confirmation; no stock, price or source claim has been invented. GM 1003 was intentionally removed, and should remain removed.

## Before promoting the public site

- Confirm the deployed commit includes the regression fixes, test home, catalogue, BOQ and product pages on mobile.
- Confirm the official FOUR FIVE manufacturer's viewer opens; upload the correct PDF later if desired.
- Confirm anonymous admin requests remain denied and hosting edge enforces HTTPS even for static assets.
- Confirm the encryption key is present before enabling stored enquiries or saved quotes; see CUSTOMER_PRIVACY_OPERATIONS.md for key preservation and protected backups. When absent, local quote PDFs and customer-initiated WhatsApp/email remain available.
- Review delivery PINs, actual returns and retention terms, privacy contact and business information with the owner. Do not guess a legal address or retention period.
- Configure MFA at the trusted hosting/identity layer with an owner recovery path; never lock the owner out. Stronger KDF cost is optional until tested within the actual production host budget.

## Before enabling payments (separate decision)

Require verified price/stock, tax and delivery policy, payment gateway integration, end-to-end test payments, reservations and reconciliation flows, and protected backups. Do not automatically release inventory if provider outcome is unknown. Keep the payment feature disabled until explicitly approved.

## Rollback

Git rollback checkpoint: rollback/pre-launch-audit-2026-12-25 (pre-change master). Restore application versions without destructive force-push; retain this hardening code and encryption key for decoding newly protected records. A Git rollback is not a database backup. Production data migration, deletion, backup restore and payment activation are separate actions.
