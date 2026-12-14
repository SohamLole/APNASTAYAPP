# Prompt 6 property workflows

## Scope and architecture

Property Admin continues to manage one property derived from the live
PropertyAdminAssignment. The new navigation activates Maintenance, Complaints,
Requests, Notices, Staff and Documents. Existing occupancy and finance services
remain the authorities for bed assignments and financial postings.

OperationalRequest owns the shared title, description, domain/category, priority,
requester, responsible staff, version and lifecycle timestamps. MaintenanceDetail
owns the physical hierarchy, visit time and explicit bed block. ComplaintDetail
records ADMIN_ONLY confidentiality. General requests use the shared record with
their own categories and state machine. OperationEvent is the append-only shared
timeline. This keeps domain workflows distinct without duplicating comments,
authorization or concurrency handling.

The authenticated recorder, optional resident stay or staff requester, and current
assignee are separate. Admin-created records retain ADMIN origin even when entered
on a resident's behalf. Staff records do not grant application permissions or
create login accounts.

## Workflows and privacy

Maintenance supports open, acknowledged, scheduled, in progress, waiting, resolved,
closed and cancelled states. Resolution and formal closure are separate. Complaint
review supports open, under review, action required, resolved, closed, rejected and
cancelled states. General requests progress through submitted, review, approval,
work and completion, or a retained rejection/cancellation. Reasons are required for
resolution, completion, rejection and cancellation. Reopening is deliberately not
supported in this phase.

Comments explicitly choose INTERNAL_ONLY or TENANT_VISIBLE, defaulting to internal.
Assignment, priority, schedule and bed-change events are internal. Status changes
and their resolution/rejection reasons are tenant visible, as explained in the
form. Original reports are immutable; corrections can be recorded in the timeline.
Generic audits contain identifiers and actions, never complaint narratives or
filenames.

Only active staff can receive new assignments. Inactive/left staff remain attached
to historical work and salary obligations. StaffPayee is extended rather than
replaced, preserving its payroll relationships. Existing vendor/payee fields are
text labels on finance records, not a vendor directory; this phase assigns work
to property staff. It does not recast external vendors as employees.

A maintenance record can explicitly block a vacant bed through the existing
Bed.status/BedAvailability architecture. Occupied/reserved beds cannot be blocked.
The request records the block and reason. Resolving or closing the issue does not
release the bed; restoration is explicit. ROOM_CHANGE approval never edits
BedAssignment. Actual occupancy actions continue through the occupancy domain.

## Notices

Drafts are editable with version checks. Publication is explicit and snapshots
distinct residents of active, non-ended stays at that instant. Building, floor
and room audiences are resolved from current BedAssignment rows; all-active
audiences include active stays across the assigned property. Client location IDs
are scoped and hierarchy checked.

Published content and audience are immutable. Archive and create another notice
for a material correction. Expiry is derived from expiresAt; no scheduler is
required. Archived/expired notices are excluded from the tenant inbox. Individual
NoticeRecipient rows retain eligibility, read and acknowledgement timestamps.
Email delivery does not set read state. Publication currently delivers in-app;
the existing email abstraction is activation-specific and is not misused to claim
notice email delivery. SMTP, SMS and push notice channels remain future work.

## Private documents

One Document model and pipeline serves stay documents, property records,
maintenance/complaint/request attachments, staff documents, expense receipts,
vendor bills and salary proof. Context must match the category and belong to the
assigned property. Documents for one property cannot be obtained through a tenant's
stay in another property. Finance attachments add relations without rewriting
financial amounts or records. IdentityVerification is independent of uploaded
documents.

The upload route checks authentication and same-origin protections before reading
a bounded multipart body. File validation checks size, extension, declared MIME
and PDF/JPEG/PNG signatures. PDFs are limited to 15 MiB; images to 10 MiB. HTML,
SVG, JavaScript, executables and archives are rejected. Filename display values
are normalized, path components/control characters removed and length bounded.
Random UUID storage keys never contain original filenames or identity numbers.

PrivateStorage is the provider boundary. The implemented LOCAL_DEVELOPMENT provider
stores bytes under .local/private-documents outside the public root. It permits
only UUID keys, uses exclusive creation and restrictive filesystem modes, and
verifies SHA-256 before scanning and downloads. Windows deployments also need
appropriate filesystem ACLs. Unreferenced bytes may remain after a process crash;
retention and orphan cleanup are not automated in this phase.

With the server Cloudinary credentials configured, new private files are
encrypted by APNASTAY and uploaded as authenticated raw assets. The document
row stores the unsigned Cloudinary reference. Authorized application routes
retrieve and decrypt the file on the server and verify its original SHA-256.
The encryption key is derived from `AUTH_SECRET`, as is the tenant Aadhaar
number key. Preserve that secret and plan a data re-encryption before rotating
it. Production has no temporary-directory fallback.

Uploads enter PENDING_SCAN. The default scanner returns PENDING. The explicit
development-fixture scanner is a test double that recognizes only the exact
bundled fictional PDF. Its AVAILABLE result is labeled DEVELOPMENT_FIXTURE_MOCK
in the UI; it is not an antivirus assertion. Arbitrary development uploads remain
pending. A trusted scanner's infected result quarantines the document, and the
database prevents returning a quarantined/rejected file to AVAILABLE.

Downloads use an authenticated server route, fresh property/context checks, a
clean/available state check, integrity validation and an atomic access audit.
Responses use attachment Content-Disposition, nosniff, no-store, a restrictive
CSP and no-referrer. Private object keys are not included in page projections.
All private downloads are audited, including the mandatory sensitive categories.
Rejected file validation logs a redacted DocumentUpload attempt without retaining
invalid bytes. The public property-media system remains separate.

Tenant document download policy and UI remain for the Tenant Portal phase.
Current private download routes require Property Admin. Corporate, Partner,
Tenant and Super Admin identities cannot use these Admin endpoints.

## Prompt 7 foundations

getMyMaintenanceRequests, getMyComplaints, getMyRequests, getMyNotices and
getMyNoticeUnreadCount derive tenant identity server-side. Request projections
require the resident's own associated stay; there is no broad room/property
sharing in this phase. They whitelist fields and tenant-visible events and omit
staff contacts, salary data, internal comments and storage metadata. The
/api/tenant/operations read API and notice-read/acknowledgement action exercise
these services without implementing a Tenant Portal UI.

## Concurrency, database and audit

Mutations use the existing property transaction lock and recheck the live
assignment. Version checks reject stale edits. OperationCommand stores
property-scoped retry keys and request fingerprints, preventing duplicate events
or notice recipients on retry. Audit inserts share the mutation transaction.

The three Prompt 6 migrations add tables/enums, query-shaped indexes, foreign
keys, hierarchy/context checks, category/status checks, transition guards,
immutable parent ownership, append-only history, immutable published notices and
recipient history. The third migration fixes table-specific trigger field
resolution and adds required subtype and document transition guards. Existing
custom finance foreign keys are retained.

Lists paginate at 30; timelines page at 50. Notice detail shows up to 100 recipient
rows with the total count. Selector datasets are bounded (200 buildings, 300
floors, 500 rooms/stays/staff, 1,000 beds; recent document-context options up to
200). Record-specific attachment links handle older contexts. Larger-property
typeahead selectors and comprehensive exports are deferred. Dashboard counts use
aggregates and a bounded visit query, not complete timelines. Attention is derived
from authoritative records; no duplicate attention store or decorative charts.

## UI and fixtures

Existing Manrope typography, orange actions, labeled mobile rows, native
disclosures, focus styling and live form errors are reused. Maintenance emphasizes
location and visits; complaints explain privacy; notices emphasize publication
and audience; staff cards show role/contact/open work without salary amounts.
Downloads require an explicit action.

The guarded additive development seed retains aliases 1–5 and adds fictional
staff, maintenance examples, a complaint, room-change/document requests, all-active
and building notices, and a pending fictional PDF. It creates no real identity
documents. Development aliases and local file access remain excluded in production.

## Deliberate boundaries

No full Tenant Portal, staff login, vendor directory, live identity providers,
Super Admin platform, Partner/Corporate portal, payment gateway, reporting/export
suite, recurring notification sender, cloud storage deployment or real antivirus
integration is included. These match the current phase's boundaries. Validation
evidence and remaining operational configuration are recorded separately in
operations-validation.md.
