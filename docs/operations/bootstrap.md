# Initial Super Admin

Bootstrap is a server-only CLI operation, never a route, seed on startup, or public signup. It creates an unverified INVITED identity and emails an activation link. No default or operator-chosen password is created. The operator must already control the deployment configuration and intended email inbox.

1. Apply migrations and configure the database, random auth secret, canonical APP_URL and email delivery.
2. Set `BOOTSTRAP_EMAIL` to the actual authorized operator email and `BOOTSTRAP_NAME` to their chosen name.
3. Explicitly set `BOOTSTRAP_CONFIRM=CREATE_INITIAL_SUPER_ADMIN`.
4. Run `npm run bootstrap`.
5. Open the invitation and set your own password within 24 hours, then log in. In development only, the email is saved under `.local/mail` with a random filename.
6. Remove the bootstrap environment variables from your regular application configuration.

Production also requires `NODE_ENV=production`, HTTPS APP_URL and all real SMTP settings. Never run the CLI against production with development-mode configuration. No credentials or tokens are printed. A PostgreSQL advisory transaction lock serializes concurrent bootstrap calls, and any existing Super Admin blocks another initial creation.

## Undelivered or expired invitation

If the initial account exists but remains unactivated, correct email delivery first. Keep the exact original email/name, set `BOOTSTRAP_CONFIRM=REISSUE_INITIAL_SUPER_ADMIN`, and run `npm run bootstrap -- --reissue`. This only rotates an unconsumed bootstrap invitation whose account remains INVITED and has no credential. It cannot reset an activated Super Admin password or silently create an additional administrator. The rotation is audited. Remove the operator variables again afterward.

If the operator email was entered incorrectly, do not automatically rewrite or grant access to another address. Resolve that as an audited, privileged database recovery procedure after confirming the intended operator and verifying that no account was activated. Production password recovery requires a separately reviewed flow; it is intentionally not exposed in Prompt 1.

## Next account tiers

An authenticated Super Admin may POST `{ "name": "...", "email": "...", "propertyId": "..." }` to `/api/super-admin/invitations` for an existing APNASTAY property. The property ID must be a real record from authorized property provisioning; no fictional inventory is created automatically.

An authenticated Property Admin may POST `{ "name": "...", "email": "..." }` to `/api/admin/invitations`, with optional E.164 `phone`, ISO date `expectedCheckIn` and `payerType` of TENANT, CORPORATE or SPLIT. The server assigns their saved property. A client-supplied property ID, role or password is rejected. All HTTP calls require same-origin session cookies. Invite management UI is deferred.

For failed/expired regular invitations, the authorized issuer context can POST to `/api/invitations/:id/reissue`. A tenant may not reissue their own invitation and an Admin may not reissue another property's invitation. The original token is invalidated.
