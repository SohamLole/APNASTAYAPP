# Production deployment runbook

APNASTAY ships as a Next.js standalone container. It is designed to run behind a trusted TLS reverse proxy/WAF with managed PostgreSQL. A static export is not supported because authentication, authorization, rate limiting, and application routes require the Node.js server.

No internet-facing system can be guaranteed "cyber attack proof." This repository uses defense in depth, but production safety also depends on the cloud account, network, secrets, backups, monitoring, patching, and incident response described below.

## Inputs the operator must provide

### Required for the core application

1. **Domain and hosting:** the final HTTPS origin for `APP_URL`, a container host, and a TLS reverse proxy/WAF. Netlify supplies `x-nf-client-connection-ip`; another trusted ingress must supply a sanitized `x-real-ip` or left-most `x-forwarded-for`. That exact choice becomes `TRUSTED_PROXY_IP_HEADER`.
2. **PostgreSQL:** a managed PostgreSQL connection URL with TLS, point-in-time recovery, encryption at rest, and regional placement chosen for the data policy. Supply separate migration-owner and runtime credentials. The runtime role must not be a superuser or own the audit/guard triggers.
3. **Application secret:** at least 32 cryptographically random bytes, unique to production, stored only in the platform secret manager as `AUTH_SECRET`. Do not send it in chat or commit it.
4. **Email:** verified sender/domain, SMTP hostname, port, username, password, and SPF/DKIM/DMARC configuration. Activation links cannot be delivered without this.
5. **Initial operator:** the real Super Admin name and mailbox for the one-time bootstrap procedure. Remove all `BOOTSTRAP_*` variables immediately afterward.
6. **Operations:** alert destination/on-call owner, backup retention and restore-test schedule, log/SIEM destination, uptime monitor, privacy policy/terms/support contacts, data-retention rules, and an incident-response owner.

### Required to enable currently gated features

- **DigiLocker:** approved requester/partner organization, client ID and secret, the exact registered callback `https://app.example.invalid/api/identity/digilocker/callback`, plus the approved issuer ID and document type. These five settings are all-or-nothing.
- **UIDAI Offline e-KYC:** written legal/OVSE approval and current official UIDAI DER signing certificates. The operator owns certificate rotation. Do not enable it based only on receiving a certificate file.
- **PAN verification:** an approved provider contract, API specification, credentials, callback/webhook verification rules, sandbox access, retention terms, and allowed production IPs. No production PAN adapter exists yet.
- **Phone OTP:** an approved SMS provider, template/entity registration where required, sender ID, credentials, rate limits, and delivery/webhook specification. Phone verification is not implemented yet.
- **Private tenant documents:** a private object-storage bucket/account, region/endpoint, workload identity or narrowly scoped credentials, KMS/encryption policy, retention/deletion rules, access logs, and a real malware scanning/quarantine service. Production upload/download remains disabled until both adapters are implemented and tested.
- **Public property photos:** an object storage/CDN image pipeline that re-encodes images, strips metadata, enforces pixel limits, and supports deletion. Production media upload is intentionally blocked until this replaces writes to the application filesystem.
- **Online rent payments:** complete Razorpay merchant onboarding and the checkout setup below. Subscription checkout has a separate setup.

## Release procedure

1. Build from a reviewed commit with `docker build -t apnastay:<immutable-sha> .`. Never bake `.env` or secrets into the image.
2. Run CI and require `npm audit --omit=dev --audit-level=moderate`, validation, lint, typecheck, unit tests, and build to pass.
3. In a release job using the migration-owner credential, run `npm run db:deploy`. Never use `prisma db push` in production.
4. Start the container with the restricted runtime `DATABASE_URL` and all required environment variables from the secret manager. Run it as the image's non-root user. Prefer a read-only root filesystem, drop Linux capabilities, set CPU/memory/PID limits, and allow outbound traffic only to PostgreSQL, SMTP, DNS, and explicitly enabled identity providers.
5. Run `NODE_ENV=production npm run deploy:check` from a one-off task with the runtime configuration. It validates production settings and database reachability without printing secrets.
6. Bootstrap the initial Super Admin using [bootstrap.md](bootstrap.md), confirm activation, and remove the bootstrap variables.
7. Verify `/api/health`, login/logout, invitation email delivery, role boundaries, CSP/security headers, and one backup restore before directing public traffic.

## Ingress requirements

- Terminate TLS 1.2+ and redirect HTTP to HTTPS. Preserve the canonical host only; reject unknown hosts.
- Strip and replace the configured client-IP header. Never append to an untrusted value.
- Apply request/header timeouts, slow-client protection, and a default body limit of 1 MiB. Allow at most 16 MiB only on the document endpoints and 11 MiB only on property-media endpoints when those features are enabled.
- Add edge rate limits for authentication, activation, identity, uploads, and expensive search routes. Application limits are a second layer, not a WAF replacement.
- Do not cache authenticated pages, API responses, redirects containing state, or `Set-Cookie` responses. Cache only immutable `/_next/static/*` and reviewed public assets.
- Restrict direct access to the container so traffic can arrive only through the trusted ingress.

## Runtime and database operations

- Run one application migration job per release; roll application instances only after it succeeds.
- Schedule `npm run maintenance:rate-limits` hourly to remove expired rate-limit buckets.
- Use at least two application instances only after externalizing all runtime-written public media. The current production routes block those writes, so the container itself is stateless.
- Size the database for up to 10 connections per application instance plus release/admin connections, or place a compatible connection pooler in front.
- Back up PostgreSQL with point-in-time recovery, encrypt backups, restrict restore permission, and perform documented restore drills.
- Alert on 5xx rate, latency, failed login spikes, invitation/email failures, database saturation, storage/scanner failures, provider errors, and dependency/container vulnerabilities. Keep logs free of credentials, tokens, identity payloads, and document data.

## Secret and security policy

- Store secrets only in a managed secret store; grant the workload read access to the exact secrets it needs. Rotate on staff/vendor changes and immediately after suspected exposure.
- Keep production, staging, test, and development accounts/databases/secrets separate. Never use `TEST_DATABASE_URL` against shared or production data.
- Patch regularly. Dependabot is configured, but every update still requires the complete CI suite and a staged rollout.
- Enable MFA at the hosting, database, DNS, email, object-storage, identity-provider, and source-control accounts. Application-level MFA remains a follow-up before high-risk production administration.
- Commission an independent penetration test and privacy/legal review before storing real identity documents or opening the service broadly. Repeat after major authentication, payment, or identity changes.

## Rollback

Deploy immutable image tags. Roll application code back only when the database migration is backward-compatible. Never reverse a production migration automatically; prepare and review a forward-fix migration. Preserve audit records and evidence during incident response.

## Tenant rent checkout

Apply the checked-in database migrations before deploying the tenant checkout
routes. Online checkout stays off until all Razorpay variables in
`.env.example` are configured. Set `RAZORPAY_PROPERTY_IDS` to a comma-separated
list of APNASTAY-owned property IDs whose rent is payable to this merchant.
Set `RAZORPAY_LEDGER_ACTOR_ID` to the ID of an enabled, verified Super Admin
designated for gateway ledger entries.

Configure a Razorpay webhook at `/api/payments/razorpay` for
`payment_link.paid` using the independent webhook secret. Use test keys with
fictional property fixtures and live keys with real properties. Verify a test
checkout, its return, and the matching paid invoice and receipt before enabling
live checkout. Keep the webhook secret and API secret on the server.

Razorpay captures the payment and APNASTAY posts it after checking the signed
event. If a manual payment or credit reduced the invoice in the meantime,
staff can handle any unapplied amount from the payment ledger. Refunds and
chargebacks require reconciliation in the gateway and the ledger.
