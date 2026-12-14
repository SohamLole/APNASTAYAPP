# Architecture decisions

## Runtime and ownership

Next.js App Router renders public and protected layouts on the server. Small client boundaries handle navigation, forms and logout. PostgreSQL runs behind Prisma 7's explicit `PrismaPg` driver adapter. DB, authentication, environment, email and privileged services import `server-only`. Generated Prisma client output is ignored and recreated during install/build. Strict TypeScript, current installed API checks and the lockfile define compatibility.

Better Auth owns credential sign-in and server sessions. Password hashing uses the proven `@node-rs/argon2` Argon2id implementation with 19 MiB, two iterations and parallelism one; benchmark before increasing cost under production load. Credential account rows follow Better Auth's documented `providerId=credential`, `accountId=user.id` convention and are created by atomic invitation activation, or the explicitly guarded local fixture seed. Production rejects development fixture identities. There is no general signup handler. Keep the integration login test when upgrading Better Auth or changing its credential schema.

## Distinct identities

`User` is authentication identity, not a tenant or payer. `internalRole` permits NONE, PROPERTY_ADMIN or SUPER_ADMIN. Tenant access requires a separate `TenantProfile`. Partner access requires `PartnerMembership` in a non-suspended `PartnerOrganization`. Corporate access requires `CorporateMembership` in a non-suspended `CorporateAccount`. Neither membership confers internal privileges. The automatic post-login route is selected from server grants, not request parameters. A person may eventually hold explicitly provisioned separate contexts; sharing a User ID never implies permission inheritance between them.

`Property` represents a physical APNASTAY or Partner PG. Ownership is constrained in PostgreSQL; Partner properties belong to an organization. Internal Property Admin assignment remains APNASTAY-only, and external membership grants no internal access. Super Admin access to APNASTAY business relationships must later use explicit business-safe projections. Private partner operations remain outside that scope. No Super Admin override exists in the partner or corporate guards.

`PropertyAdminAssignment.userId` is UNIQUE. An Admin can have one saved assignment, and has no property switcher. The SQL role trigger also rejects assigning an external identity. Scope is always derived on the server. The schema permits several Admin users assigned to one property; confirm a stricter one-admin-per-property requirement before introducing it, rather than assuming one.

## Invitations and occupancy

Bootstrap creates one unverified Super Admin identity with a single-use activation invitation. Super Admin can invite a Property Admin for an existing APNASTAY property. Property Admin can invite a tenant into their own property. No invite operation accepts a password. Each invitation stores a digest of a random 256-bit token, exact recipient email, issuer, property where applicable, expiration and consumed/revoked timestamps. Activation claims the invitation atomically, writes a hashed credential, verifies email, revokes other outstanding invitations and audits the event in one transaction.

Email activation does not verify a phone or government identity and does not approve occupancy. `TenantProfile` identifies the person; `Tenancy` identifies a stay and holds the lifecycle. `features/tenants/lifecycle.ts` defines allowed transitions. Activation advances INVITED to PHONE_VERIFICATION_PENDING. Future transition services must verify their specific evidence and perform conditional writes; the transition graph alone is not authorization.

Preliminary name, email, phone, expected check-in calendar date and payer type are supported. Room/bed allocation and agreements are deferred until their real relational models exist; no misleading free-text bed foreign keys were invented. Inviting an email already in use currently fails; transfers, merging identities, and adding stays to an existing account need explicit product/security design.

## Billing foundations

The occupant and payer are different concepts. `BillingAccount` has explicit nullable foreign keys to `TenantProfile` and `CorporateAccount`, with an exactly-one-owner SQL check. `TenancyBillingResponsibility` links one stay to multiple billing accounts with exact monthly amounts in **BigInt paise**, currency, employee reference and effective dates. Corporate legal/billing contacts and agreement/PO references live in the corporate account.

`features/billing/contracts.ts` distinguishes Invoice, Payment and PaymentAllocation without prematurely creating a ledger. A future corporate payment can allocate to multiple employee invoices. Posting services must atomically enforce totals, currency/account consistency, rounding/reconciliation policies and authorization. Effective responsibility overlaps, immutable invoice snapshots, GST fields, and balancing are deferred to the finance design. The present skeleton does not calculate rent or post payments. Do not expose a responsibility-editing endpoint until these invariants are implemented.

`lib/money` parses decimal strings to paise and formats through Intl without converting authoritative amounts to floating point. JSON projections serialize paise as decimal integer strings. UTC timestamps use PostgreSQL `timestamptz`; business calendar dates use `date`. Use the centrally validated `APP_TIMEZONE` when rendering operational timestamps; avoid implicit browser timezone conversions for calendar dates.

## Identity verification

`IdentityVerification` stores method, provider, safe reference, status, assurance, optional four masked digits, minimum verified attributes and lifecycle timestamps. Assurance distinguishes manual review, government-backed evidence and a development-only mock. SQL checks prevent manual documents or the simulator from receiving government assurance. No full Aadhaar or PAN fields exist. DigiLocker is enabled only with requester credentials and exact issuer-document configuration; UIDAI Paperless Offline e-KYC is enabled only with explicit policy configuration and pinned official signing certificates; PAN remains unavailable behind its provider boundary. See [identity verification](../features/identity-verification.md).

## Routes

| Context        | Routes                                                               |
| -------------- | -------------------------------------------------------------------- |
| Public         | `/`, `/pg`, `/about`, `/partner-with-us`, `/contact`                 |
| Authentication | `/login`, `/activate`, `/verify-email`, `/account`, `/access-denied` |
| Tenant         | `/tenant`                                                            |
| Property Admin | `/admin`                                                             |
| Super Admin    | `/super-admin`                                                       |
| Partner        | `/partner`                                                           |
| Corporate      | `/corporate`                                                         |

The public group contains the homepage, real `/pg` inventory search, `/pg/[slug]` details and supporting page shells. Authenticated layouts and their pages call guards. Protected repositories/services enforce authorization even when invoked without a page. The deliberately public listing repository instead enforces `PUBLISHED` in each database query and returns only a narrow public projection. Unknown routes return 404. Partner registration is deferred; there is no tenant/admin signup or visitor role selector.

`PublicPropertyListing` is the explicit public presentation of one physical Property. Migration `202609110001_property_inventory` preserves former partner listings as distinct physical properties, requires a unique property link and adds inventory, amenities, rules and media. Read-only SQL views derive pricing and availability. There is no public authoring endpoint. See [the current property-domain architecture](../features/property-domain.md) and [validation](../validation/property-validation.md).

| HTTP mutation                       | Authority                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `POST /api/auth/sign-in/email`      | Anonymous; validated email/password, Origin and rate checks                   |
| `POST /api/auth/sign-out`           | Existing Better Auth session cookie                                           |
| `POST /api/invitations/activate`    | Possession of valid unexpired single-use invitation token                     |
| `POST /api/super-admin/invitations` | Current Super Admin; explicit existing property ID                            |
| `POST /api/admin/invitations`       | Current Property Admin; property ID prohibited in body                        |
| `POST /api/invitations/:id/reissue` | Super Admin for Admin invites; assigned Admin for own-property tenant invites |

All mutations require the configured same origin. No public endpoint exposes Better Auth signup, user update, email change, password reset, account linking, token JSON, or plugin/admin endpoints. Add an endpoint deliberately with server schemas, checks and tests. Invite-management UI is deferred; authorized endpoints are concrete and integration-tested foundations.

## Compatibility references

Implementation checked the installed Next.js guides in `node_modules/next/dist/docs` and current official [CSP guidance](https://nextjs.org/docs/app/guides/content-security-policy), [Better Auth configuration](https://better-auth.com/docs/reference/options), [credential database schema](https://better-auth.com/docs/concepts/database), and [Prisma 7 upgrade/API changes](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7).

The lockfile uses Vitest 4.1.11 because Better Auth 1.7.3's optional peer range excludes Vitest 5. ESLint 9.39.5 is retained for the installed Next.js React plugin; ESLint 10 was verified incompatible with that plugin. The npm deprecation notice for ESLint 9 remains an upstream tooling maintenance item. No lint rules were disabled to conceal the incompatibility.

Narrow overrides upgrade Prisma config's `deepmerge-ts` to 8.0.2 and `mysql2` to 3.24.4 to resolve transitive advisories. Prisma validation, migrations, generation and build are tested with those resolutions. Revisit/remove overrides when upstream packages adopt patched versions.
