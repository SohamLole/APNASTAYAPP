# Prompt 6 completion and validation

## Completion matrix

| Requested area            | Implementation / boundary                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Pre-Prompt-6 baseline  | Recorded separately below; all 64 browser cases passed, but Windows teardown did not exit cleanly                                                                   |
| B. Shared architecture    | OperationalRequest, typed maintenance/complaint details and append-only shared events; distinct domain state machines                                               |
| C. Maintenance            | Categories, priority, scoped location/requester, active-staff assignment, property-timezone visits, resolution/closure and explicit vacant-bed blocking/restoration |
| D. Complaints             | Private Admin review, explicit internal/tenant-visible messages, retained decisions and tenant-safe projections                                                     |
| E. Requests               | Controlled review/approval/completion; room-change approval never modifies occupancy                                                                                |
| F. Notices                | Editable drafts, explicit publication, immutable content/audience snapshots, individual read/acknowledgement, derived expiry and archive                            |
| G. Staff                  | Existing StaffPayee extended with operational role/contact/employment state; no login creation; payroll/history preserved                                           |
| H. Vendors                | Existing finance vendor labels remain separate; external vendor directory/assignment is not invented                                                                |
| I. Secure documents       | Shared private metadata/context model, bounded uploads, authorization, safe download headers and access audits                                                      |
| J. Local storage          | Opaque UUID keys under gitignored .local/private-documents, outside public; exclusive writes and integrity hashes                                                   |
| K. Production storage     | Upload/download disabled without a production private-storage adapter; infrastructure encryption, credentials and scanner remain deployment requirements            |
| L. File validation        | PDF/JPEG/PNG extension, declared MIME, signatures/end markers and size checks; normalized display filenames                                                         |
| M. Scanning               | Default PENDING_SCAN; trusted scanner result boundary; quarantine protection; explicitly labeled fictional-fixture test double only                                 |
| N. Document authorization | Live one-property scope plus category/parent checks; other roles and foreign IDs denied                                                                             |
| O. Sensitive access       | Atomic redacted access audits for downloads; no document contents or identity numbers in logs                                                                       |
| P. Finance attachments    | Expense, bill and salary-proof links reuse the document pipeline without rewriting financial values                                                                 |
| Q. Dashboard              | Real open/urgent/overdue counts and scheduled visits alongside existing occupancy/finance attention                                                                 |
| R. Tenant foundation      | Identity-derived own-request and notice APIs; internal notes, staff contacts and finance documents excluded                                                         |
| S. Database               | Three additive migrations with ownership/hierarchy/context, lifecycle, subtype, immutable-history guards and query indexes                                          |
| T. Authorization          | Server-derived assignment, strict inputs, scoped IDs, same-origin checks, rate limits and bounded reads                                                             |
| U. Audit                  | Transactional workflow/document events, version conflicts and durable scoped retry fingerprints                                                                     |
| V. Fixtures               | Guarded additive fictional staff/issues/notices/document metadata; development Admin alias 2 / 2                                                                    |
| W. Responsive             | Compact desktop tables, labeled mobile rows, native disclosures and usable forms                                                                                    |
| X. Accessibility          | Semantic labels/headings, textual statuses, keyboard controls, live errors/success and automated desktop/mobile checks                                              |
| Y. Unit/integration tests | Final results below                                                                                                                                                 |
| Z. Complete browser suite | Final result below; focused runs are not treated as a complete regression run                                                                                       |
| AA. Build/CSP/audit       | Final results below                                                                                                                                                 |
| AB. Deferrals             | Full Tenant Portal, staff login, live identity providers, cloud deployment/scanner, notice email/SMS/push, full HR, reporting/export and other excluded portals     |

See [architecture and policies](../features/property-workflows.md) for the detailed boundaries.

## Pre-Prompt-6 baseline

Before implementation on 16 September 2026, all 64 existing browser cases passed
in one invocation. The Windows runner then stalled during child-process teardown
and was interrupted, yielding exit code 1. This is not described as a clean-exit
browser run. Initial attempts also encountered a stopped local database and an
occupied test port; these environment issues were resolved before implementation.

Typecheck, lint (zero warnings) and formatting passed before implementation.
Typecheck used APNASTAY_DEV_LOGIN_ENABLED=false because the production-mode
environment guard correctly refuses development login.

## Post-Prompt-6 validation

Final validation completed on 24 September 2026. The results below are from
completed checks, including one all-green current browser invocation.

| Check                        | Result                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma validate / generate   | Passed                                                                                                                                  |
| Migrations                   | All 11 migrations, including the three Prompt 6 migrations, applied; development schema current and test migration deployment passed    |
| Unit tests                   | 103 passed                                                                                                                              |
| PostgreSQL integration       | 123 passed in one full run, including 33 workflow/document tests                                                                        |
| Typecheck                    | Passed                                                                                                                                  |
| Lint                         | Passed with zero warnings                                                                                                               |
| Formatting                   | Passed                                                                                                                                  |
| Complete browser suite       | 76 passed in one complete run (5.2 minutes), exit code 0; no retries                                                                    |
| Production build             | Passed                                                                                                                                  |
| Local production HTTPS / CSP | Passed: workflow/finance routes and writes, disabled production uploads, strict nonce CSP, secure login/logout, fixture/alias exclusion |
| npm audit                    | Zero vulnerabilities                                                                                                                    |

The integration suite covers controlled lifecycle/history, assignment and scheduling,
bed blocking/restoration, concurrent stale-version and retry handling, room-change
approval isolation, notice snapshots/read/acknowledgement, inactive staff and payroll
history, tenant-safe projections, foreign-ID rejection across all scoped entities,
real login role denial, origin controls, audit rollback, document pending/available/
quarantine states, download headers/access auditing, finance links, rejected-upload
audits and exact dashboard totals.  

The final browser invocation covered all 64 pre-existing cases and all 12 new
cases together. It includes desktop/mobile accessibility and overflow checks,
maintenance create/assign/schedule/resolve/close with dashboard reconciliation,
complaint private-note isolation, room-scoped notice publication/archive, staff
deactivation, request processing, private document upload/mock scan/download,
invalid file and foreign-ID rejection, and denial for all four other roles.

File fixtures now include a complete one-page fictional PDF with tested
cross-reference offsets and complete one-pixel JPEG/PNG images. The images were
also decoded locally to verify their structure. An earlier browser invocation
overlapped the PDF fixture correction and failed the exact-byte mock-scan check;
the final successful invocation ran against unchanged application/test code.

The guarded additive development seed completed successfully. Production smoke
used the existing local TLS certificate and disposable test database, verified
maintenance creation and production document-upload disabling, and exited 0.
No required implementation or validation work remains within Prompt 6's scope;
the explicitly deferred provider integrations and later portals are not claimed
as implemented.

## Environment and evidence 

Tests use the existing isolated local PostgreSQL development database and a separate
disposable test database. Integration and browser suites run sequentially because
both reset test fixtures. Production smoke uses the test database and existing
local TLS certificate; it does not test SMTP or any external provider.

This Windows machine blocks the native Argon2 binding. The version-matched official
WebAssembly fallback was installed locally without changing package.json or the
lockfile. Validation sets NAPI_RS_ASYNC_WORK_POOL_SIZE=1. The existing pg driver
emits a concurrency deprecation warning; failed assertions are reported separately.

Early focused Prompt 6 browser attempts exposed a fixture import of Next navigation
under react-server conditions and selectors that matched required markers, option
text or the Next route announcer. The fixture/service import boundary and test
selectors were corrected. The new multi-step lifecycle cases use a 90-second case
budget and 15-second assertions for cold development compilation; assertions and
production rate limits were not removed or weakened.

Current screenshots, traces, and browser reports are gitignored under
`.local/artifacts/playwright`. Local private bytes stay in `.local/private-documents`.
No live identity verification, antivirus, object-store service or email delivery
is claimed by these checks.
