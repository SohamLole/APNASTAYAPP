# Property Admin operations

Prompt 4 extends the existing property/inventory and invitation foundation. Every Admin operation belongs to exactly one server-assigned APNASTAY property. There is no property selector, browser-supplied authorization scope, multi-property endpoint or inherited Super Admin mutation access.

## Product and routes

| Area                      | Delivered behavior                                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard                 | Live occupancy, today's arrivals and scheduled departures, pending invitations and bookings, next seven days, working quick actions                                          |
| `/admin/occupancy`        | Building → ordered floor → room → bed map, room search, six status filters, keyboard-accessible bed controls, contextual native dialog                                       |
| `/admin/occupancy/manage` | Create/edit buildings, floors, rooms and beds; create room types; configured room amenities; room rent/deposit overrides and explicit public visibility                      |
| `/admin/tenants`          | Server-normalized name/email/phone/current room/bed search, active/pending/past stay filters and pagination                                                                  |
| `/admin/tenants/[id]`     | Scoped stays, contact and activation information, verification status and legitimately stored last four characters, booking information, bed assignment history and checkout |
| `/admin/tenants/invite`   | Name/email, optional phone, expected dates and payer type; resident sets their own password through the established single-use invitation                                    |
| `/admin/bookings`         | Server-filtered/paginated bookings, bed assignment, confirmation, cancellation, explicit expiry, check-in and links to checkout                                              |
| `/admin/bookings/new`     | Select an existing preliminary stay created by invitation, room type, optional eligible bed and planned dates                                                                |
| `/api/admin/operations`   | Strict discriminated commands with same-origin enforcement, body limit, rate limiting, live authorization, atomic audit and safe responses                                   |

The shell retains Manrope, static server-derived property context, logout and mobile navigation. Its functional navigation contains only Dashboard, Rooms & Occupancy, Tenants and Bookings. Charcoal navigation, neutral surfaces, compact typography, orange primary actions, blue selection and centralized semantic status colors distinguish it from the public marketing site. Status always includes text, including each bed's accessible name.

## Authoritative occupancy

`BedAvailability` is a live SQL view used by Admin queries **and** the existing `PublicRoomOffering` view. There is no persisted occupancy percentage or second public availability calculation.

1. A current `BedAssignment` (`endsOn IS NULL`) produces OCCUPIED.
2. A CONFIRMED booking assigned to the bed produces RESERVED.
3. Inactive property/building/floor or unavailable/inactive room produces UNAVAILABLE.
4. A maintenance room or maintenance bed produces MAINTENANCE.
5. A manually unavailable bed produces UNAVAILABLE; otherwise the bed is VACANT.

Occupancy = occupied ÷ (occupied + vacant + reserved) × 100, rounded to one decimal. Operational capacity includes reserved beds and excludes maintenance/unavailable beds. Zero eligible beds yields 0%, with the denominator displayed. Total configured beds includes every configured bed. Private rooms participate in Admin occupancy; the public view additionally requires explicit room/public listing visibility. Active assignments remain visible if external legacy data has an inconsistent parent state; Admin mutations prohibit creating that inconsistency.

The existing `Bed.status` column now describes operational availability only: VACANT means available for use, MAINTENANCE and UNAVAILABLE block assignment. SQL rejects writes of its legacy OCCUPIED/RESERVED enum values. Those states come exclusively from durable domain records. Saving an occupied bed with its operational flag still set to VACANT does not release the bed.

## Reservations and dates

`Booking` reuses `Tenancy`: an invitation already creates the preliminary tenancy, and each stay has at most one booking. It stores property, requested type, optional bed, planned check-in, expected checkout, source, creator and timestamps. There is no duplicate guest/password model.

| From                            | Allowed next states            |
| ------------------------------- | ------------------------------ |
| PENDING                         | CONFIRMED, CANCELLED, EXPIRED  |
| CONFIRMED                       | CHECKED_IN, CANCELLED, EXPIRED |
| CHECKED_IN                      | CHECKED_OUT                    |
| CANCELLED, EXPIRED, CHECKED_OUT | None                           |

The transition map is enforced in the service and PostgreSQL. Pending bookings do not reserve inventory. Confirmation with an assigned bed holds that bed **immediately**, including for a future arrival, until explicit cancellation/expiry or check-in. Confirmation without a bed is permitted and holds no inventory. Assigning a bed to a confirmed booking acquires the hold. This phase conservatively permits only one live hold per bed, even for potentially non-overlapping future dates; a range-based calendar is deferred. EXPIRED is an explicit operator action, not an automatic timer or silent release.

Planned/actual stay days are PostgreSQL DATE values. Expected checkout must follow planned check-in. Actual check-in cannot be in the future or on/after expected checkout. Early actual arrival is allowed. Checkout must fall between actual check-in and today's Asia/Kolkata business day, inclusive; same-day checkout is allowed. UTC `startedAt`, `endedAt`, creation/update and audit timestamps remain distinct from these calendar days. Expected checkout and actual checkout are separate fields.

## Atomic check-in and checkout

Check-in rechecks a CONFIRMED booking, enabled resident account, verified email, eligible bed/type/property and absence of another current stay. Government verification is not mandatory in this phase. The explicit operational readiness boundary does not alter identity verification records or assurance. Invitation activation retains the established phone/identity onboarding progression; operational check-in promotes the tenancy to ACTIVE without asserting those independent verifications.

Within one transaction, check-in advances the booking, starts the tenancy, creates its bed assignment and writes assignment/check-in audit events. Any failure, including audit insertion failure, rolls all of it back. No active assignment is overwritten.

Checkout closes the assignment interval, records actual checkout and end timestamp, sets the tenancy to CHECKED_OUT, advances its booking if present, and audits the checkout in the same transaction. Double checkout, future checkout, checkout before check-in and foreign-property IDs fail. Inventory becomes vacant only when the authoritative view finds no active assignment/hold and the bed remains operationally eligible. The UI explicitly says that settlement and billing are separate.

Transfers are deferred. `BedAssignment` already supports a sequence of intervals for one tenancy: a future transfer will close the old interval and append another. Its tenancy, bed and start date cannot be overwritten, and closed assignment intervals cannot be reopened/edited. Historical rows retain restrictive foreign keys.

## Authorization, concurrency and data integrity

`requirePropertyAdmin()` reads the current server session and grants. It requires the PROPERTY_ADMIN role, exactly one assignment and APNASTAY ownership. Tenant, Partner, Corporate and Super Admin users receive no Property Admin API access. Production rejects development principals and development properties. Database assignment constraints independently enforce one property per Admin and APNASTAY-only ownership.

Each mutation uses `adminTransaction`: it locks the assigned property, then rechecks and holds the current assignment/user grants. Every supplied building, floor, room, room type, bed, tenancy, tenant and booking ID is verified through that property relationship. Browser `propertyId`, role, creator, ownership, audit and credential fields are rejected by strict schemas. Read queries apply scope before search and projection. Foreign tenant detail URLs render the Admin record-unavailable fallback with no foreign data and noindex; as documented by the installed Next.js version, a not-found page may have HTTP 200 if streaming has already begun. Services and mutation APIs reject foreign IDs with safe 404 responses.

Property-row transaction locks serialize Admin inventory, reservation and check-in/check-out mutations. Subsequent READ COMMITTED statements see the preceding winner's committed result. Check-in additionally locks the tenant profile across properties. PostgreSQL partial unique indexes independently prohibit multiple confirmed holds for a bed, multiple current assignments per bed/stay, and multiple current started tenancies per tenant. Booking/assignment triggers enforce property/type chains, eligible bed state and conflicting reservation/assignment checks while locking the bed. These protections are exercised with simultaneous PostgreSQL-backed service requests, not mocked availability.

Building/floor/room archival and bed availability changes reject active occupancy or holds. Room capacity cannot fall below configured beds, and it must equal the chosen room type's sharing capacity, preserving Prompt 3's existing composite foreign key. Room types referenced by bed booking history cannot be changed. Inventory cannot be reparented. Room money enters as decimal strings, passes exact `inr` conversion and is stored as bigint paise. No floating-point value is authoritative. Only amenities configured on the Admin's property can be assigned to its rooms.

There are no hard-delete Admin commands. Inactive building/floor/room states and unavailable beds provide removal from operation without cascading away history. Existing restrictive foreign keys prevent deleting a referenced bed or room.

## Invitations and privacy

Invitation tokens remain random, hashed at rest, expiring and single-use. Raw activation tokens are never API results or audit metadata. Development delivery remains in the guarded private local mailbox; production uses the existing SMTP adapter. Cancellation uses a conditional update so an activation race cannot silently cancel an already completed invitation. Resend rotates the token and rechecks Admin authorization in its transaction. Invitation creation, cancellation and resend are audited.

An existing email connected to an authorized local stay directs the Admin to the existing resident/resend workflow. Other existing identities receive a generic support-assisted linking message that discloses no role or unrelated stay. Cross-property attachment, repeat-stay provisioning for existing accounts and role changes are deliberately not automatic. Admins cannot set a resident's password.

The bed drawer receives only the selected bed's operational context, occupant/reservation name, stay reference and dates. Tenant detail uses an explicit scoped projection; identity display is status/assurance plus existing last-four characters, never full identifiers or provider references. There are no document retrieval/reveal controls. Company/employment fields, private documents and verification-provider integration are absent rather than fabricated.

## Audit events

The existing append-only, redacted audit service now accepts Building, Floor, RoomType, Room, Bed, Booking, Tenancy and BedAssignment subjects. Events cover creation/edit of each inventory level, room type creation, bed availability changes, tenant invitation/cancellation/resend, booking creation/confirmation/cancellation/expiry, bed assignment, check-in and checkout. Actor, assigned property and subject IDs are structured fields; arbitrary forms, contact details and tokens are not copied into metadata. Mutation and audit insertion commit together.

## Migration and fixtures

`202609120001_admin_operations` adds Booking, BedAssignment, RoomAmenity, Floor.status, separate expected/actual tenancy dates, indexes, checks, history/scope/transition triggers and the shared availability view. Existing public inventory views retain their output contract. Legacy OCCUPIED/RESERVED flags have no resident/booking provenance and therefore migrate to UNAVAILABLE. They are not converted to invented tenancies or silently released. Operators can reconcile those blocked legacy beds through authorized workflows. The populated prior-schema migration test verifies this preservation behavior.

The guarded explicit development seed preserves aliases 1–5, including **2 / 2**. The assigned `DEV APNASTAY Baner 1` property contains two buildings, two floors in A, one in B, and rooms 101 (single), 102 (double), 103 (triple), 201 (single), 202 (double) and 301 (single). Its initial ten beds comprise 2 occupied, 4 vacant, 2 reserved, 1 maintenance and 1 unavailable: **25% occupancy of 8 operational beds**. Active stays, scheduled checkout, today's arrival, an upcoming reservation and an invitation awaiting activation are real fictional records. No government verification is seeded.

Seeds are explicit, idempotent and restricted to flagged development/test mode, loopback URLs and local `_dev`/`_test` databases. No startup seeding or production convenience controls were added. Dates are anchored when fixture records are first created; repeated seeding preserves subsequent operator actions rather than resetting stays. Browser tests remove only their development publications when finished so existing empty-public-catalog tests remain independent.

## Rendering and limits

Dashboard and list data are server-rendered. Inventory uses explicit batched relation queries and a repeatable-read snapshot with live availability. Tenant/booking lists use 30-row pages, bounded normalized search and stable ordering. Booking creation offers the most recent 200 eligible preliminary stays; a searchable large-scale selector is a future improvement. The dashboard limits each seven-day arrival/departure list to 30 records. Mutation lists are advisory and are always revalidated in the transaction. Property writes serialize deliberately for this single-property product phase; sustained high write volume should be measured before changing that strategy.

An `EXPLAIN (ANALYZE, BUFFERS)` of the scoped availability aggregation on the ten-bed development fixture executed in 0.383 ms, using property/building/room/bed indexes and the current-assignment partial index. This is a query-shape check on a tiny local fixture, not a production-scale performance claim.

At 1440/1024 the map uses three/two room columns; at 390 it stacks rooms and opens details as a bottom drawer. Tenant tables become labeled stacked rows at tablet/mobile widths, keeping names, search and stay state readable. Native modal behavior provides focus containment, Escape and focus restoration; ordinary Tab navigation remains valid. There are no inline-style charts or public marketing visuals in Admin.

Finance/rent collection/ledgers, expenses, salary, maintenance and complaint workflows, reports, payment gateway/public checkout, document access, identity-provider integrations and transfers remain deferred. There are no fabricated finance/operations counts or dead navigation links for those modules. See `admin-validation.md` for executed checks and the A–V completion report.
