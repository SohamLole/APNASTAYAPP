# APNASTAY PG Services

Prompt 4 adds the Property Admin operational workspace: live occupancy and bed map, inventory management, tenant invitations and profiles, reservations, atomic check-in and checkout. Each Admin manages exactly one assigned APNASTAY property. See [the Admin domain guide](docs/features/admin-operations.md) and [completion/validation report](docs/validation/admin-validation.md). Development alias **2 / 2** opens the fictional Admin property.

The public homepage, property discovery and independent protected workspaces remain intact. Account activation, authorization, CSP and identity/billing boundaries are preserved. Finance, public checkout and payment processing remain deferred. See [the property-domain guide](docs/features/property-domain.md), [Prompt 3 validation](docs/validation/property-validation.md) and [spatial uplift report](docs/design/spatial-uplift.md) for the preceding foundation.

## Local setup

Requires Node.js 22.12+ and PostgreSQL. The checked-in lockfile resolves Next.js 16.3.4, React 19.3.0, Prisma 7.10.0, Better Auth 1.7.3 and Tailwind 4.3.3. Use `npm.cmd` / `npx.cmd` on Windows if PowerShell blocks `.ps1` execution.

1. Run `npm ci`.
2. Copy `.env.example` to `.env`. Set `DATABASE_URL`, a randomly generated `AUTH_SECRET` of at least 32 characters, `APP_URL=http://localhost:3000`, `EMAIL_PROVIDER=development`, and optionally `APP_TIMEZONE=Asia/Kolkata`. Never reuse a sample secret.
3. Create the database named in your connection URL. Run `npm run db:deploy` to apply the checked-in migrations, then `npm run db:generate`.
4. Run `npm run dev` and open http://localhost:3000.
5. Follow [the bootstrap procedure](docs/operations/bootstrap.md) to invite the initial Super Admin with your explicitly chosen email. There are no production default accounts or passwords. For fictional local accounts, explicitly enable `APNASTAY_DEV_LOGIN_ENABLED=true` and run `npm run dev:seed`; see [DEVELOPMENT ONLY credentials](docs/features/property-domain.md#development-only--quick-login).

Use your own local PostgreSQL instance and a separate disposable database for integration tests. For production, use the [deployment runbook](docs/operations/deployment.md).

## Checks

```sh
npm run db:validate
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:integration
npm run test:e2e
npm run build
```

If local quick login is enabled, set `APNASTAY_DEV_LOGIN_ENABLED=false` for production build/start. On PowerShell, use `$env:APNASTAY_DEV_LOGIN_ENABLED='false'; npm.cmd run build` in that terminal. `npm run test:production` runs the local HTTPS smoke after a build and browser fixture setup; it requires the gitignored local TLS certificate/key described in [the validation report](docs/validation/property-validation.md).

Integration and browser tests require `TEST_DATABASE_URL` for a **separate disposable database whose name ends in `_test`**. Both suites apply migrations and truncate that database's fixture tables. Never point it at production, staging, or shared data. Run the suites sequentially. Tests use unmistakably fictional `example.invalid` identities, real PostgreSQL constraints, and actual Better Auth sessions. Automated tests seed only the test database. The explicit `dev:seed` command can seed the guarded local development database.

Browser tests use an installed Google Chrome (`channel: chrome`) and an isolated Next.js server on port 3100. Its build output is in `.local/cache/next-e2e`. Run `npm run test:e2e -- <spec or options>` to select a test. On Windows, use a terminal that can manage its child processes so Playwright can stop Next.js after the run. Screenshots and traces go into per-test folders under `.local/artifacts/playwright/results`. Open the HTML report with `npx playwright show-report .local/artifacts/playwright/report`.

For later schema changes use `npm run db:migrate -- --name descriptive_change`, inspect the SQL, and commit the new migration. Production uses `npm run db:deploy`; **never use schema push as the production workflow**. Migrations include checks and triggers not expressible in Prisma; preserve them.

## Configuration

| Name                                                                 | Purpose                                                                                                                                              |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                       | Server-only PostgreSQL connection; TLS as required by your host                                                                                      |
| `AUTH_SECRET`                                                        | Random secret, at least 32 characters; unique per environment                                                                                        |
| `APP_URL`                                                            | Canonical origin, HTTPS in production, no subpath                                                                                                    |
| `APP_TIMEZONE`                                                       | Optional IANA timezone, default `Asia/Kolkata`                                                                                                       |
| `EMAIL_PROVIDER`                                                     | `development` locally or `smtp` for production                                                                                                       |
| `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Required for SMTP; TLS is required by the adapter                                                                                                    |
| `TRUSTED_PROXY_IP_HEADER`                                            | Required in production: Netlify uses `x-nf-client-connection-ip`; other trusted ingresses may use a sanitized `x-real-ip` or `x-forwarded-for`      |
| `TEST_DATABASE_URL`                                                  | Disposable integration/browser database; never used by application routes                                                                            |
| `DOCUMENT_SCANNER`                                                   | Optional `development-fixture` test double for the bundled fictional PDF only; otherwise files remain pending. Never a production antivirus provider |
| `BOOTSTRAP_EMAIL`, `BOOTSTRAP_NAME`, `BOOTSTRAP_CONFIRM`             | Explicit one-time operator input; see bootstrap documentation                                                                                        |

No secrets are exposed through `NEXT_PUBLIC_` variables. The development email sink writes activation messages to `.local/mail/*.json` with random filenames; inspect them locally. Treat these files as sensitive. Tokens never appear in ordinary logs. Production refuses the development sink and fails startup if HTTPS or required email configuration is absent. Building does not contact email services; successful build is not email delivery validation.

## Repository map

| Location                 | Responsibility                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `src/app`                | Next.js pages, layouts, route-local styles, and API handlers                                |
| `src/frontend`           | Reusable UI components and stylesheets                                                      |
| `src/domain`             | Business rules, data contracts, and validation shared by UI and server code                 |
| `src/shared`             | Date and money utilities                                                                    |
| `src/server`             | Authentication, authorization, configuration, security, repositories, and business services |
| `src/server/agents`      | [Planned agent workflows](src/server/agents/README.md)                                      |
| `src/database`, `prisma` | Runtime database client, Prisma schema, and migration history                               |
| `src/middleware`         | Request security headers called by the Next.js entry point in `src/proxy.ts`                |
| `src/generated`          | Ignored Prisma client generated by the existing install and build commands                  |
| `tests`                  | Unit, PostgreSQL integration, and Playwright browser checks                                 |
| `scripts`                | Setup, maintenance, and verification commands                                               |
| `docs`                   | Architecture, feature guides, operations, design, and historical validation reports         |

See [architecture](docs/architecture/architecture.md), [security conventions](docs/architecture/security.md), [design system](docs/design/design-system.md), [bootstrap](docs/operations/bootstrap.md), and [validation](docs/validation/foundation.md).

### Project root and local files

- The project root contains the package and lockfile, Next.js and TypeScript configuration, deployment and tooling entry points, and environment files. `public` serves assets at their existing URLs. `node_modules`, `.next`, `next-env.d.ts`, and `.local` are generated or local-only.
- `tests/playwright.config.ts` and `tests/vitest.config.ts` configure browser, unit, and integration tests. The npm scripts select the appropriate config.
- `.local/cache` holds the browser test build and the TypeScript build cache. `.local/artifacts` holds browser reports and screenshots. `.local/logs` holds local service and diagnostic logs.
- `.local/postgres`, `.local/mail`, `.local/private-documents`, `.local/tls`, and `.local/previews` hold the local database, development email, private uploads, test certificates, and preview files at their existing paths.

## Intentionally unfinished

The supplied official logo is used at `public/brand/apnastay-logo.png`. Genuine property photography and real public listings have not been supplied; the homepage intentionally supports zero published properties and uses abstract architectural placeholders. See [the homepage implementation and validation report](docs/design/homepage.md).

Property Admin booking/occupancy, finance and property workflows are implemented. See [occupancy operations](docs/features/admin-operations.md), [finance architecture](docs/features/finance-core.md), [property workflows and private documents](docs/features/property-workflows.md), and [Prompt 6 validation](docs/validation/operations-validation.md). Private document storage uses authenticated Cloudinary when configured. General documents still need a clean scan before downloading. Live identity providers, the full Tenant Portal, full onboarding/HR, payment gateways, tax automation, subscriptions, partner registration and corporate portal billing interfaces remain deferred. Search and details use live published inventory; see [the Prompt 3 report](docs/validation/property-validation.md).
