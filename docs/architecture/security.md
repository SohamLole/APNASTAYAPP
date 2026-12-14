# Security conventions

## Authorization and session boundaries

Use `requireAuthenticatedUser`, `requireSuperAdmin`, `requirePropertyAdmin`, `requireTenant`, `requirePartnerMembership` or `requireCorporateMembership` within **every new server data operation**. Page/layout checks are only an additional barrier. Repository queries must include the authorized property, tenant or billing account in their `where` clauses before reading a resource. Do not fetch a private object first and filter its fields later. Opaque IDs are not permission grants.

Current grants and account status are reloaded from PostgreSQL for every operation. Better Auth cookie caching is off. Sessions are server managed, expire after 12 hours, refresh after one hour, and use HttpOnly/SameSite=Lax cookies with Secure in production. A fresh token is created on sign-in. SQL triggers invalidate sessions when identity role, account status, verified email state, email address or property assignment changes. Email changes additionally reset verification and revoke outstanding invitations. Future membership-editing services must also delete that user's sessions and audit the change in the same transaction; live guards already stop revoked memberships. MFA can be introduced through Better Auth's supported plugin architecture after enrollment, recovery and enforcement policies are designed.

Better Auth's session table contains its managed opaque token; treat database access/backups as sensitive. The HTTP adapter omits the token from successful response JSON. Password reset, email changes and MFA are not publicly enabled in this foundation. Do not manually set `emailVerified` as an administrative convenience. The activation link is the only implemented path to email verification.

## Input, CSRF and abuse

Zod strict object schemas reject unexpected fields, including client role and property overrides. Explicit fields are mapped to Prisma operations; never spread arbitrary request objects into an ORM write. JSON reads stop at 8 KiB. Passwords permit 15–128 characters without arbitrary character-class requirements. React escapes output; no unsafe HTML rendering is used. Redirects use a fixed server mapping and do not accept arbitrary callback URLs.

All mutations reject absent/mismatched Origin and cross-site Fetch Metadata. Better Auth's own Origin/session protections remain enabled. Public login failures use the same body/status for unknown, unverified, suspended, or incorrect credentials; no account-existence endpoint is exposed. Authentication and activation use an atomic PostgreSQL upsert limiter, shared across application instances. Login also has an HMAC-keyed per-email budget. Invitation creation/reissue has actor limits. Better Auth's built-in limiter stays enabled as an extra layer.

Only set `TRUSTED_PROXY_IP_HEADER` if your actual ingress removes visitor-supplied copies and inserts a verified address. Without that setting, the custom limiter uses a shared unattributed bucket (safe but restrictive), rather than trusting a spoofable header. Browser fixtures use explicit simulated client headers on their local test server only. Production ingress also needs a connection/request body cap and its own volumetric abuse protection. Regularly delete expired rate-limit rows and expired sessions using a privileged maintenance job; no scheduler/service has been invented here.

## Activation and email

Activation secrets contain 256 bits from Node's cryptographic RNG; only SHA-256 digests are stored. They expire in 24 hours and are consumed with a conditional transactional update. Simultaneous activations cannot create multiple credentials. Exact invitation email must match current User email. Reissue rotates the token; the old value cannot activate. Activation links keep the token in a URL fragment, the form moves it into memory/hidden input and removes the fragment before submitting it in a same-origin POST. GET requests and mail-link scanners cannot consume an invitation.

The development sink is private local storage, not a publicly accessible route. Do not copy its contents into logs, screenshots or issue reports. SMTP requires real operator configuration, verified sender/domain and TLS. Production fails on missing required configuration or a development sink. Credential presence is not proof of deliverability; validate the real SMTP service before deployment. Delivery failure revokes a service-issued invitation and leaves the account INVITED for authorized reissue. Bootstrap has explicit operator reissue recovery.

## CSP and browser headers

`src/proxy.ts` applies the security policy from `src/middleware/security-headers.ts`. That module generates a fresh nonce, forwards CSP and `x-nonce` as request headers so Next.js can attach it to its scripts, and returns the same policy in the response. Root layout calls `connection()` to render per request. The matcher intentionally covers RSC/prefetch requests as well as normal pages. Authenticated HTML and nonce HTML use private, no-store caching. JS, CSS, and fonts remain cacheable framework assets.

Production script policy uses self, nonce and strict-dynamic, with no unsafe-eval or unsafe-inline. Styles use self/nonce. Development permits the framework's eval/inline style requirements and WebSocket connection. Policies also forbid framing and objects, restrict base/form actions, use no-referrer, disable unused browser permissions, apply nosniff, and add HSTS in production. HSTS does not preload or include subdomains without a deployment-level decision.

## Audit and document privacy

Audit events are append-only via a database trigger. The service validates action/subject types and UUID identifiers. Metadata uses an allowlist of keys **and enumerated values**; free-text strings and nested objects are discarded. Do not copy passwords, session/verification tokens, Aadhaar/PAN identifiers, provider payloads, document contents, email bodies or arbitrary request data into audit records. Business changes and audit events should be in the same transaction. A database owner can disable triggers: production application credentials must not be superuser/migration-owner credentials, and database access needs separate auditing and backups.

Future sensitive files must use private object storage, random object keys, server-authorized retrieval, short-lived signed URLs, strict size limits, MIME and magic-byte validation, and malware scanning/quarantine where supported. No public buckets, original sensitive filenames, identifiers in paths/URLs/analytics/localStorage, or `/public/uploads` documents. Uploads are intentionally absent. Define legal basis, consent, retention/deletion, encryption/key management and access logging before adding real identity data.

Corporate projections contain only responsibility ID, authorized employee reference, property name, billing effective dates, currency and amount. They do not join private tenant profiles. Bills and payer relationships must never grant access to identity documents, contacts, complaints, requests or unrelated stays.

## Before production

Supply the official brand asset; confirm real email delivery, canonical HTTPS origin, ingress/header trust and a suitable pool limit. Use separate migration and application database roles, approved backups, TLS and observability with redaction. Decide identity-provider legal/consent/retention requirements, MFA policy for privileged roles, tenant-account transfer handling, and finance posting rules before those features are enabled. This is a tested foundation, not an absolute security certification.
