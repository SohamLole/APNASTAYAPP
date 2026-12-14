# Identity verification

## Assurance and privacy

An uploaded document, a manually reviewed document, a provider result and a government-backed result are separate states. `MANUAL_DOCUMENT` can produce only `MANUALLY_REVIEWED` with `MANUAL_REVIEW` assurance. DigiLocker and a successfully signed UIDAI Offline e-KYC package can produce `GOVERNMENT_BACKED` assurance. The local simulator always uses `DEVELOPMENT_MOCK` method and assurance and cannot run in production.

APNASTAY stores no full Aadhaar or PAN field. Provider tokens, PAN input, offline packages, XML, photos, addresses, share codes and complete provider payloads are transient and are not audit metadata. A retained Aadhaar reference is limited to the last four digits from the signed offline reference ID; provider references are secret-keyed hashes. Name and full DOB are retained only when the provider actually returns them and are needed for profile matching.

Exact normalized name and, when both sides contain a full DOB, exact DOB are compared. A difference creates `REQUIRES_REVIEW`; it never overwrites the tenant profile. Fuzzy matching is deliberately not an automatic identity decision.

## DigiLocker prerequisites

Production availability requires APNASTAY to be approved and registered as a DigiLocker requester/partner organization, an exact registered callback, server-side client credentials, and an explicitly selected issuer ID/document type. Configure all `DIGILOCKER_*` values together. The implementation uses the official authorization-code endpoints, PKCE, a short-lived random state/nonce pair, single-use callback records and the issued-documents endpoint. Only exact issuer-backed metadata configured by the operator is accepted; self-uploaded drive files are never considered evidence. Access tokens are used server-side, revoked after the request, and never stored.

Protocol reference: [DigiLocker Authorized Partner API Specification](https://img1.digitallocker.gov.in/assets/img/Digital%20Locker%20Authorized%20Partner%20API%20Specification%20v1.10.pdf).

## UIDAI Offline e-KYC prerequisites

Availability requires an explicit OVSE/legal review, `UIDAI_OFFLINE_ENABLED=true`, and current official UIDAI Paperless Offline e-KYC signing certificates supplied as semicolon-separated base64 DER in `UIDAI_OFFLINE_CERTIFICATES_BASE64`. Certificate rotation is an operator responsibility; expired certificates are rejected.

The server accepts one encrypted ZIP containing one XML file, enforces compressed and expanded limits, rejects malformed/unsafe XML, validates the official signature only against configured UIDAI certificate pins, extracts name/full DOB when present and last four from the signed reference ID, then erases its in-memory byte buffers. It does not call an online UIDAI verification API.

Current references: [UIDAI Paperless Offline e-KYC](https://www.uidai.gov.in/en/about-uidai/307-english-uk/faqs/aadhaar-online-services/aadhaar-paperless-offline-e-kyc.html), [UIDAI certificate downloads](https://uidai.gov.in/en/data-and-download), and [UIDAI offline-verification guidance](https://www.uidai.gov.in/images/resource/Authentication_Verification_of_Aadhaar_vide_file_no_10_22_2017_EG_II_Vol-I_dated_19_06_2023.pdf).

## PAN prerequisite

No Income Tax Department access or commercial provider approval is assumed. `PanVerificationProvider` defines transient PAN input, an idempotency key, normalized results and fixed error mapping. The installed provider is intentionally unavailable, so the UI does not collect a PAN and cannot report success. Add a production adapter only after provider authorization, contract/privacy review and credentials are available.

## Manual fallback and audit

Only an Admin assigned to the document's property can review an available, scanned `TENANT_IDENTITY` document. Approval records manual assurance only; rejection records a fixed non-sensitive reason. Sensitive downloads remain governed and audited by the private document service.

Audit records contain only verification lifecycle actions, actor/property/verification IDs, and no identity values or provider payloads.
