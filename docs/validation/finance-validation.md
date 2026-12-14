# Prompt 5 completion and validation

## Completion matrix

| Requested area           | Implementation                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. Finance architecture  | Existing billing accounts/responsibilities extended with durable ledger records and server posting services                                                                                      |
| B. Invoice lifecycle     | Line items; draft → issued/void; derived partial/paid/overdue; immutable amounts and retained corrections                                                                                        |
| C. Rent generation       | Explicit monthly command, actual stay dates, exact responsibilities, bounded batches and unique business keys                                                                                    |
| D. Rent terms            | Check-in snapshot and effective-dated future revisions, historical billed terms protected                                                                                                        |
| E. Responsibility        | Exact fixed paise shares, dated boundaries, database-enforced term totals                                                                                                                        |
| F. Corporate/split payer | Occupant, debtor and actual payer remain separate; one payment can settle several occupants                                                                                                      |
| G. Payments              | Confirmed admin-recorded receipts with exact amount, method, date/reference and stable numbering                                                                                                 |
| H. Allocation            | Durable many-to-many rows; partial, bulk and unused-credit handling                                                                                                                              |
| I. Corrections           | Payment/allocation reversals, invoice credits and configured withholding; no financial hard deletes                                                                                              |
| J. Deposits              | Funding allocations, held liability, controlled refund/deduction service and original-payer recipient protection                                                                                 |
| K. Documents             | Scoped invoice detail and print-friendly HTML receipt with allocation/correction history                                                                                                         |
| L. Expenses              | Category-table outflows, exact amounts and reversal history                                                                                                                                      |
| M. Bills                 | Unpaid vendor obligations, derived due/overdue, one active linked paid expense                                                                                                                   |
| N. Salaries              | Minimal named staff payee, staff/month obligation, gross/deductions/net, linked salary expense                                                                                                   |
| O. Analytics             | Tested server totals; documented billing-period and receipt-date formulas                                                                                                                        |
| P. ROI                   | Unavailable; investment basis not configured                                                                                                                                                     |
| Q. Dashboard             | Compact real rent summary and finance attention alongside existing operations                                                                                                                    |
| R. Database              | Finance schema, indexes, monetary/date checks, ownership/history triggers and deferred posting validation                                                                                        |
| S. Audit                 | Atomic, append-only financial actions using the existing redacted audit boundary                                                                                                                 |
| T. Authorization         | Live single-property assignment; strict inputs, scoped IDs and private billing projections                                                                                                       |
| U. Concurrency/retries   | Property transaction locks, database allocation checks, counters, business uniqueness and request fingerprints                                                                                   |
| V. Fixtures              | Guarded additive fictional finance data using development alias 2 / 2                                                                                                                            |
| W. Responsive behavior   | Desktop tables and mobile labeled rows, usable entry forms and operational actions                                                                                                               |
| X. Accessibility         | Labels, headers, textual statuses, live success/errors, keyboard disclosures and print styles                                                                                                    |
| Y. Tests                 | See executed results below                                                                                                                                                                       |
| Z. Tooling checks        | See executed results below                                                                                                                                                                       |
| AA. Deliberate deferrals | Gateways, tax calculations, PDF/CSV reports, secure uploads, recurring scheduler, full checkout settlement/HR, amended payroll workflow, investment configuration and per-bed denominator policy |

## Executed checks

Validation completed on 16 September 2026. Results below distinguish the full browser run from the focused follow-up.

| Check                      | Result                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Prisma validate / generate | Passed                                                                                                                  |
| Finance migrations         | All three finance migrations applied to isolated development and disposable test PostgreSQL databases                   |
| Unit tests                 | 81 passed                                                                                                               |
| PostgreSQL integration     | 90 passed, including 23 finance tests and all prior regression tests                                                    |
| Browser tests              | 61 passed in the full regression run; all 3 isolated role checks passed in the focused rerun (64 current cases covered) |
| Typecheck                  | Passed                                                                                                                  |
| Lint / formatting          | Passed; zero lint warnings                                                                                              |
| Production build           | Passed                                                                                                                  |
| Local HTTPS / nonce CSP    | Passed: finance routes and expense entry, strict nonce CSP, secure login/logout and development-alias exclusion         |
| npm audit                  | Zero vulnerabilities                                                                                                    |

The finance integration tests cover exact seed analytics, concurrent idempotent generation, same-day checkout without blocking the monthly batch, price snapshot/revision behavior, partial/multiple/bulk payments, credit, withholding configuration, payment/allocation reversal, deposit payer/refund separation, expense corrections, bill double-payment prevention, salary uniqueness, atomic audit failure rollback, strict origin controls and cross-property ID tampering. Real development login sessions cover denial for Super Admin, Tenant, Partner and Corporate identities.

The latest full browser run passed 61 cases and timed out in one test that bundled three role logins and nine denial navigations. That test was split into three independent role cases, and the finance login helper now verifies the expected portal using the existing suites' 15-second navigation allowance. All three focused cases passed. The desktop/mobile finance accessibility checks, rent generation after a same-day checkout, corporate allocation/receipt flow, expenses/bills/salary review, print views and foreign-ID checks passed in the full run. There was no single all-green full run after splitting the role test; the 64 current cases were verified across these runs. Earlier shared-alias rate-limit interference was isolated within the disposable test database without changing production limits.

The Windows environment initially blocked the Argon2 native binding. The official version-matched WebAssembly fallback was installed locally with `--no-save --package-lock=false`; repository dependencies were not changed. Validation uses `NAPI_RS_ASYNC_WORK_POOL_SIZE=1` for this local runtime. An earlier unconstrained WASI run failed in its worker; the subsequent complete PostgreSQL suite passed. The existing `pg` driver logs a concurrency deprecation warning; it does not indicate a failed financial integrity assertion.

Current screenshots, traces, and browser reports are gitignored under `.local/artifacts/playwright`, with command logs under `.local/logs`. Production smoke uses the existing isolated test database and local TLS certificate, with development login disabled. No gateway or SMTP delivery is claimed by these checks.
