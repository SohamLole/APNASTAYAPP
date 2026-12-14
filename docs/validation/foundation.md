# Prompt 1 validation

This preserves the foundation validation record. For the subsequent homepage work and current asset status, see [Prompt 2 validation](../design/homepage.md). The official logo was supplied for Prompt 2.

Executed locally on 10 September 2026, using Node.js 24.13.0, PostgreSQL 18.1 and installed Google Chrome. Tests used an isolated loopback PostgreSQL cluster and a separate disposable test database. No production services or real resident records were used.

| Check                                | Result                                                                |
| ------------------------------------ | --------------------------------------------------------------------- |
| Dependency installation              | Passed; exact versions recorded in package.json and package-lock.json |
| Prisma schema validation             | Passed                                                                |
| Prisma client generation             | Passed                                                                |
| Migrations                           | Both applied successfully to development and test databases           |
| Strict TypeScript                    | Passed (`npm run typecheck`)                                          |
| ESLint                               | Passed, zero warnings (`npm run lint`)                                |
| Prettier                             | Passed (`npm run format:check`)                                       |
| Unit tests                           | 22 passed                                                             |
| PostgreSQL integration tests         | 20 passed                                                             |
| Chrome end-to-end tests              | 17 passed                                                             |
| Production Next.js build             | Passed                                                                |
| Local production HTTPS smoke         | Passed                                                                |
| npm audit after patched resolutions  | Zero reported vulnerabilities                                         |
| Git whitespace check                 | Passed                                                                |
| Secret/generated artifact exclusions | `.env`, `.local` and generated Prisma files confirmed ignored         |

The unit suite covers every role boundary, suspended/unverified identities, input mass assignment, passphrases/Argon2id, random token digests, audit redaction, production environment failures, identity assurance, lifecycle transitions, exact money and timezone display.

The integration suite uses actual Better Auth sessions and PostgreSQL constraints. It verifies server functions without UI access, cross-property and tenant isolation, corporate billing-only projections, positive Admin/tenant invitations, forbidden client property overrides, one-property uniqueness, external identity assignment rejection, billing owners/amounts, manual identity assurance restrictions, append-only audit records, atomic concurrent activation, expiry, email-change invalidation, session revocation, shared limiter concurrency, generic login errors, signup rejection and CSRF. The bootstrap CLI is executed with fictional explicit operator input, refuses duplicate creation, and rotates an unactivated invitation without creating a password.

The browser suite checks public and all five portal shells, actual credential login/logout, anonymous and wrong-role redirects, absent signup URLs and role selectors, HttpOnly/SameSite cookies, absence of auth localStorage, activation from a token fragment, keyboard drawer focus cycling/Escape/restoration, mobile overflow, and axe WCAG A/AA scans. Public/login/all five portal scans and the mobile drawer had no axe violations. Browser screenshots were reviewed for the public desktop/mobile and operational/business shells. This is Chrome coverage, not a claim of exhaustive browser or assistive technology testing.

The local production smoke ran the built application behind an ephemeral self-signed HTTPS proxy and used only test credentials. It confirmed a strict nonce CSP without unsafe-eval/unsafe-inline, working hydrated mobile navigation, Secure/HttpOnly/SameSite session cookies, tenant login/logout, absent development notes and zero captured CSP violations. The temporary proxy/certificate/smoke script are local ignored artifacts. SMTP delivery was not exercised by this check.

During verification, a drawer focus-cycle issue and Strict Mode activation-token replay issue were found and fixed. The final 17-test browser run passed. Windows sandbox child-process cleanup required running the browser suite with permission to manage its own process tree; no test assertions were disabled. ESLint 10's installed React-plugin incompatibility was resolved by selecting ESLint 9.39.5, not by suppressing rules. See the architecture document for this tooling maintenance limitation and patched dependency overrides.

## Remaining production prerequisites

The official APNASTAY logo, real verified SMTP sender/deliverability, production HTTPS/ingress configuration, restricted DB credentials and deployment operations remain external prerequisites. Live DigiLocker/UIDAI/PAN, real payment services, production email sending and any complete property/billing workflows were **not** implemented or tested. Do not infer production readiness from the foundation checks alone.
