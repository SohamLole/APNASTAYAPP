# Tenant registration and police records

Invited tenants must submit the full registration form, four JPEG/PNG scans (passport photograph, signature, Aadhaar with both sides in one image, and company ID/joining letter/email), and agreement to the current PG terms before account activation. Other invitation kinds retain password-only activation. Phone and identity verification and actual check-in remain separate from account activation.

Super-admins configure each PG on its property details page. Business owners configure their own PGs on the partner property details page. Property admins and organization administrators cannot edit terms or owner signatures. Save owner/signatory name, PG phone, optional email, and full terms, then upload the property signatory's signature. Owner photographs are not collected in the settings form or included in police records. Terms remain fully visible to tenants. Each edit increments the revision; a registration saves the exact accepted text, revision and acceptance time. Existing accepted terms are retained after edits. A concurrent terms edit invalidates a stale acceptance; the tenant can refresh terms without losing form fields.

Property admins open a tenant's stay to view the submitted registration and generate the police PDF. The record has exactly three A4 pages: registration information, Aadhaar scan, employment scan. Images retain their aspect ratios. All pages contain an ApnaStay watermark, generation time in IST, and an ApnaStay document seal at bottom right. The first page uses a letterhead, aligned field rows, a tenant photograph, and equally sized tenant/property-signatory signature boxes. ApnaStay properties include its logo; partner properties use the business name. Generation requires the property signatory's signature; an owner photo is never required or accessed. The PDF can be downloaded or opened and printed.

The tenant and property-signatory signatures are uploaded images. The ApnaStay footer is explicitly an unsigned document seal, **not a certificate-backed cryptographic PDF signature**. Certificate signing needs an approved certificate and signing provider before it can be added. English and Devanagari fonts are embedded in exported PDFs. Lengthy registration text is reduced to fit the required first page; the exporter rejects content that cannot fit rather than truncating it.

## Deployment and private data

- Apply the migration with `npm run db:deploy` before deploying this version. Run `npm run db:generate` for a local checkout.
- The existing private-storage interface currently supports development filesystem storage only. Production uploads/exports remain disabled until a production private-storage provider is configured in `src/server/documents/storage.ts`. Never put these documents in public property media.
- Uploads accept only JPEG/PNG images up to 10 MB. The server decodes pixels with a pixel limit, strips metadata, and re-encodes PNG before storing and serving it. This is raster sanitization, not a claim that an antivirus provider scanned the file. Existing arbitrary-document uploads retain their separate scan workflow.
- Aadhaar numbers are encrypted using AES-256-GCM with a domain-separated key derived from `AUTH_SECRET`; only the last four digits go into the identity verification record. Preserve the original secret or migrate the ciphertext before rotating it. Scanned documents rely on the private-storage provider's encryption at rest.
- Invitation tokens are sent in request bodies, never query strings. Upload/document IDs are bound to the invited user, PG, tenancy and scan slot. Admin viewing/export requires current property authorization. Exports and document downloads produce access audits. Responses are not cacheable.

## DigiLocker integration point

The admission context explicitly reports `identityProvider: MANUAL_DOCUMENT` and `digiLocker: PENDING_APPROVAL`. Keep pre-activation scan collection here until provider permission is granted. The existing authenticated DigiLocker flow in `src/server/identity/digilocker.ts` and its configuration remain available for the subsequent verification stage. A future pre-activation adapter must bind the provider result to the same invitation/user/PG and supply validated source documents; it must not enable accounts without the registration and current terms agreement.

## Verification

Unit coverage checks mandatory admission, agreement, stale terms, tenant/PG/slot-bound scans, encryption/tamper detection, edit permissions, and three-page PDFs for both ownership types. Integration coverage includes single-use activation with a completed registration and rollback when the form is missing. Browser fixtures fill the new form and upload fictional raster scans. Integration and browser tests require a separate disposable `TEST_DATABASE_URL` ending in `_test`.
