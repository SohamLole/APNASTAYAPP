# Prompt 3 completion and validation

Implemented and validated locally on 11 September 2026 against the existing loopback PostgreSQL 18 development cluster and separate disposable `_test` database. Existing uncommitted Prompt 2/2.2 design work was preserved. The implementation and exact behavior are documented in [property-domain.md](../features/property-domain.md).

| Requested area           | Delivered                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Property domain       | Unified physical Property, ownership/status, structured private location and controlled full-address disclosure                                                                             |
| B. Partner migration     | Every former organization-backed listing migrates to its own Property; organization may own many PGs                                                                                        |
| C. Inventory             | Building → Floor → Room → Bed, flexible room types, relational capacity/scope constraints and guarded bed count                                                                             |
| D. Amenities/rules/media | Structured amenity joins, public plain-text rules, ordered explicit-public image metadata, cover uniqueness and allowlisted local fixtures                                                  |
| E. Availability          | Live SQL views aggregate VACANT beds in eligible active/public inventory; no booking guarantee                                                                                              |
| F. Pricing               | Exact paise, bed → room → type rent precedence, separate incompatible offerings, minimum available rent, honest missing pricing                                                             |
| G. Search                | Location, exact budget, actual sharing, available-now and AND amenities; relevance/price/availability sorts without ownership boost                                                         |
| H. Pagination            | Nine results/page, bounded page parsing, count/page snapshot consistency and URL navigation                                                                                                 |
| I. PG details            | Gallery, identity/ownership, price and availability, Check rooms anchor, overview, offerings, amenities, rules, public location and honest review state                                     |
| J. Public projections    | Only explicit DTOs; no operational IDs, private addresses, tenants, identity, billing, subscriptions or audit data                                                                          |
| K. Dev identities        | All five requested alias pairs; real Better Auth sessions and existing role redirects                                                                                                       |
| L. Production guards     | Development/test + explicit flag + loopback checks; production config rejects flag before listening; runtime env guard and fixture-session/principal rejection                              |
| M. Fixtures              | Idempotent guarded seed: 12 fictional published PGs, four Partner PGs in one organization, varied inventory/types/rent/amenities, full/unpriced cases, five users and 60/40 billing fixture |
| N. Migration             | `202609110001_property_inventory` applied to development and test DBs; populated prior-schema migration tested separately                                                                   |
| O. Routes/components     | `/pg`, `/pg/[slug]`, legacy redirect, search form/dialog/chips/results, gallery/offerings, existing homepage tiles now link to details                                                      |
| P. Accessibility         | Labels, native modal focus containment/restoration/Escape, keyboard controls, status results, text availability, alt text and axe checks                                                    |
| Q. Visual QA             | HOME/SEARCH/DETAILS captured and reviewed at 1440, 1024, 768 and 390; overflow checked additionally at 360 and 430                                                                          |
| R. Tests                 | 49 unit, 46 PostgreSQL integration and 47 Chrome browser tests passed; existing suites remain enabled                                                                                       |
| S. Build/security        | Prisma validate/generate/deploy, TypeScript, lint, format, production build, HTTPS/CSP smoke and npm audit; details below                                                                   |
| T. Deferred work         | Checkout, reservation/tenancy allocation, payments/ledger, Admin workflows, uploads, enquiries, reviews, maps, identity integrations, subscriptions and corporate billing UI                |

## Executed checks

| Check                        | Result                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma validate              | Passed                                                                                                                                          |
| Prisma generate              | Passed                                                                                                                                          |
| Migrate deploy               | Passed on development/test                                                                                                                      |
| Populated Prompt 2 migration | Passed: APNASTAY identity and both Partner property names/statuses/prices/organization preserved                                                |
| TypeScript                   | Passed                                                                                                                                          |
| ESLint                       | Passed, zero warnings                                                                                                                           |
| Prettier                     | Passed                                                                                                                                          |
| Unit tests                   | 49 passed                                                                                                                                       |
| PostgreSQL integration       | 46 passed                                                                                                                                       |
| Chrome end-to-end            | 47 passed in the final full browser run                                                                                                         |
| Production Next.js build     | Passed with development-login flag disabled                                                                                                     |
| Local HTTPS production smoke | Passed: public routes, strict nonce CSP, interactive filters, secure login/logout, aliases denied, fixture exclusion and startup flag rejection |
| npm audit                    | Zero vulnerabilities reported                                                                                                                   |
| Git whitespace check         | Passed                                                                                                                                          |

The integration suite tests each excluded publication/bed state, explicit publication, multiple properties per Partner, private projections, conditional address disclosure, price overrides, incompatible offering groups, room/property scope, capacity, APNASTAY-only assignment and ownership changes, exact budgets, filter intersections, pagination and actual sessions for all five aliases. Wrong pairs, unknown/disabled aliases and suspended identities fail. Role boundaries include another organization's property, protected Admin/tenant records and corporate billing-only data.

The migration test constructs the actual first three schemas in a generated isolated PostgreSQL schema, inserts existing APNASTAY and Partner listings, applies migration four, verifies preserved values and relationships, and removes only its generated schema.

Browser coverage includes existing foundation login/logout/activation/authorization checks, all requested viewport widths, filter application/removal/clear, reload/back/forward persistence, pagination, keyboard modal behavior, safe hostile input, published/unavailable details, full and unpriced inventory, amenities/rules and zero/one/multiple gallery images. Axe found no violations for the checked WCAG A/AA tags. Gallery image tests use explicit test-only logo sentinels, never fabricated property photographs.

HOME, SEARCH and DETAILS screenshots are in `test-results/prompt3-{home,search,details}-{1440,1024,768,390}.png`. Review confirmed preserved homepage composition; large media/architectural placeholders; Manrope-led functional UI; controlled orange/gold and pale-blue gradients; legible ownership/prices; 3/2/1-column results; and a mobile details layout with pricing/action before offerings. No horizontal overflow was measured at 360, 390, 430, 768, 1024 or 1440. This is Chrome validation, not a claim of complete browser/assistive-technology coverage.

Query inspection on the 12-property development fixture measured **eight SELECTs** for both a nine-result page and a three-result page (nine statements including transaction setup), confirming batched relation reads rather than per-property N+1 calls. An EXPLAIN ANALYZE of the summary used parent/bed indexes and executed in about 0.42 ms on this tiny local fixture. This is query-shape evidence, not a production-scale performance claim. Live aggregation and contains matching should be load-tested on a representative catalog before scaling.

During validation, the old handoff URL/missing-price assertions were updated to the requested product behavior, and a location-only locator was narrowed because the new page has budget textboxes. Each login browser client now gets a distinct test-only trusted proxy address so repeated local tests exercise the real limiter without sharing one bucket. No limiter or authorization assertion was disabled. Next's browser output moved from nested `.next/e2e` to `.next-e2e` so production build cleanup cannot erase the active browser server output; generated-output lint/format exclusions were updated accordingly.

The HTTPS smoke found that the existing instrumentation condition did not fail before listening. An explicit production development-flag rejection was added to `next.config.ts`, alongside the runtime environment guard. The smoke checks actual startup failure rather than relying on hidden UI. The smoke uses the existing gitignored self-signed certificate under `.local/tls`, starts only owned loopback test services and exercises no SMTP delivery.

Production build/start require `APNASTAY_DEV_LOGIN_ENABLED=false`. Locally, the requested flag has been enabled in ignored `.env` and `npm run dev:seed` has created the fictional development inventory/accounts. No production records or credentials were created. Genuine property photographs, operational booking/assignment concurrency, production SMTP delivery and deployment operations remain outside this phase.
