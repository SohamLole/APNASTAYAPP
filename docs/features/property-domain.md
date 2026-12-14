# Prompt 3 — property domain, discovery and local identities

APNASTAY and Partner listings now present physical properties. `/pg` searches published inventory and `/pg/[slug]` shows factual public details. The approved spatial homepage remains intact. No booking, payment or enquiry submission is implied.

## DEVELOPMENT ONLY — quick login

Set `APNASTAY_DEV_LOGIN_ENABLED=true` in your **local** `.env`, apply migrations with `npm run db:deploy`, then run `npm run dev:seed` and `npm run dev`. Open `/login`.

| Alias / password | Identity                   | Scope                                                     |
| ---------------- | -------------------------- | --------------------------------------------------------- |
| `1 / 1`          | Dev Super Admin            | Internal Super Admin portal                               |
| `2 / 2`          | Dev Property Admin         | Exactly one APNASTAY property, `DEV-RESIDENCE-0`          |
| `3 / 3`          | Dev Tenant                 | Own tenant profile and stay at that property              |
| `4 / 4`          | Dev Partner Owner          | DEV Partner Organization and its four physical properties |
| `5 / 5`          | Dev Corporate Finance User | DEV Corporate Account billing projection                  |

**These credentials MUST NOT work with `NODE_ENV=production`.** Production startup/environment validation rejects the flag when true. Production auth session creation and principal resolution also reject fixture users, and public queries exclude fixture properties. Set the flag to `false` before a production launch. The development account section is rendered only after the server confirms the guard; production markup contains no aliases.

The capability requires `NODE_ENV=development` or `test`, the explicit flag, and a loopback `APP_URL`. The seed additionally requires a loopback database named with `_dev` or `_test`. The CLI sets development mode only if NODE_ENV is absent; it never overwrites production. It runs only by explicit command, never during startup. Existing records with conflicting fixture identifiers cause a refusal rather than an overwrite. Repeating the seed keeps the same identities and property graph.

Aliases enter the existing same-origin, bounded-body, rate-limited sign-in handler. A valid alias pair resolves only a marked, enabled, email-verified fictional user. HMAC-SHA256 of the environment's random AUTH_SECRET derives a long internal password, stored only as an Argon2id hash. Better Auth verifies that credential and issues its real HttpOnly/SameSite session cookie. Neither the internal password nor the session token is returned in JSON. Password policy, activation, logout, invitations and all authorization guards remain in force. Wrong pairs, unknown aliases and disabled quick login fail with generic invalid credentials. There is no role selector or public internal signup.

The fixture tenant is **IDENTITY_PENDING**, with no Aadhaar/PAN or government-verification claim. A fictional ₹8,000 monthly responsibility is split into exact 480000 company paise and 320000 tenant paise. A configured occupied bed represents inventory only; this phase does not pretend to allocate that bed to a tenancy.

## Physical domain and migration

`Property.ownershipType` is APNASTAY or PARTNER. Its SQL ownership check requires a partner organization exactly when ownership is PARTNER. One organization may own many properties. Property status controls public eligibility independently of listing publication.

`PublicPropertyListing.propertyId` is required and unique. DRAFT is the default; only PUBLISHED listings of ACTIVE properties render. DRAFT, PAUSED and ARCHIVED detail URLs return the same safe not-found response. Legacy `/pg?property=valid-slug` links redirect to the new route and recheck publication there.

Migration `202609110001_property_inventory` is transactional. It creates a distinct physical Property for **every** former partner listing, copies the public property name and organization relationship, and then replaces the obsolete listing relationship. It preserves listing IDs, slugs, status, timestamps, descriptions and historical prices. Existing APNASTAY property IDs and operational relations stay intact. No test-only relationship or production-like row is silently discarded. Migrated partner IDs/codes carry a `migrated-partner-` / `MIGRATED-PARTNER-` prefix; new records retain UUID defaults.

Former explicitly public covers become PUBLISHED PropertyMedia metadata. Legacy `coverImagePath` and `startingRentPaise` remain stored for migration/history compatibility but are **not read as public truth**. There is no price fallback to the old marketing field. Slug, positive legacy-rent and cover allowlist checks from Prompt 2 remain enforced. Use migration deploy, never `db push`.

PropertyAdminAssignment keeps its unique user constraint and role trigger. An APNASTAY-only CHECK plus a composite `(propertyId, ownershipType)` foreign key rejects Partner assignments and prevents changing an assigned property's ownership to PARTNER. The invitation service checks ownership before creating an Admin. Partner reads derive the authenticated user and constrain the property through current, non-suspended organization membership; no body organization ID grants access.

## Inventory and availability

The hierarchy is Property → Building → Floor → Room → Bed, supporting multiple buildings and floors. Codes/numbers are unique within their parent. Room types are property-scoped, with flexible slugs, names and sharing capacities of 1–100. Room capacity references the type's capacity through a composite foreign key. A room cannot use a different property's type. Parent reparenting is prohibited until an audited move service exists.

Bed inserts/moves lock the room and reject a count above capacity. Capacity cannot be reduced below configured beds. Having fewer configured beds than capacity is allowed: the actual configured bed rows alone contribute to offerings. A reserved/occupied status is never inferred from a marketing label.

Bed states are VACANT, OCCUPIED, RESERVED, UNAVAILABLE and MAINTENANCE; new beds default to UNAVAILABLE. Room states are ACTIVE, UNAVAILABLE, MAINTENANCE and INACTIVE, and rooms are private until `isPublic=true`.

Two **live, read-only SQL views** provide the server availability calculation: `PublicRoomOffering` and `PropertyDiscovery`. They include active properties/buildings and active explicitly public rooms. Available counts include VACANT beds only. OCCUPIED, RESERVED, UNAVAILABLE and MAINTENANCE never count as available. The views are not cached/materialized counters. Publication is checked by the repository on every request.

This represents an inventory snapshot, **not a reservation promise**. There is no tenancy-to-bed assignment or booking table yet. Future reservation/tenancy services must drive operational status and add transactional holds, expiry, conflict exclusion and concurrency tests. RESERVED is currently an exclusion state only; no permanently reserved fixture or manual reservation UI is provided.

## Exact pricing and offerings

Monthly rent precedence is Bed rent override → Room rent → RoomType rent. Deposit precedence is Room deposit → RoomType deposit. SQL checks require positive configured rent and non-negative deposit. All amounts use BigInt INR paise; DTOs serialize decimal integer strings and UI uses centralized `formatMoney`.

An offering groups beds only when **property, type, sharing capacity, effective rent and effective deposit** are identical. Different prices/deposits stay in separate rows. Offerings show configured sharing, current available counts, rent per bed per month and deposit; they never contain operational room/bed identifiers or occupant names. Property amenities are not falsely labelled as room-specific amenities.

Starting rent is the minimum non-null effective rent among **available** offerings. A full property or unpriced inventory displays “Contact for pricing.” No missing price becomes ₹0; a genuinely configured zero deposit remains valid. A budget filter requires an available offering within the selected range. When a property has several prices, its tile still states its overall available starting price; exact matching prices can be compared in details.

## Amenities, rules, location and media

Amenities use a catalog plus a property join table, never CSV storage. Categories support grouped detail presentation. Room amenities are deferred until a real per-room distinction is needed. Rules are bounded plain-text titles/descriptions with explicit `isPublic` and order. Descriptions are plain text; React escapes them.

Structured property location stores street lines, locality, city, state, postal code, country and optional paired decimal coordinates. SQL enforces coordinate ranges. Public labels are deliberately configured on listings. Search matches name, label, locality, city and state; it never searches private street lines. Full street address is not even selected until `showFullAddressPublicly` is true, and that flag/publication is rechecked in the address query. Coordinates are kept private for a future map; no distance sorting is advertised.

PropertyMedia holds storage keys, IMAGE type, category, alt text, sort order, public state and cover intent. Metadata defaults to DRAFT; at most one published cover per property is enforced. Public repository selection uses PUBLISHED metadata, an anchored local-rendition allowlist and file existence checks. Unknown/missing media renders the existing architectural placeholder. Gallery supports one or multiple images and mobile horizontal scrolling with keyboard focus.

`public/properties` is supported **only for intentionally public, trusted local assets**. Files there are inherently public static files; never put private uploads there. No upload endpoint or remote URL input is introduced. A future pipeline must validate MIME/magic bytes/size, retain private source storage and publish controlled generated renditions with revocation/access policy. Test-only gallery sentinels copy the existing logo under clearly named temporary paths, clean them up, and do not claim to be property photography. Development properties use honest placeholders because genuine PG photographs were not supplied.

## Search, performance and SEO

Filters live in the URL: location, minRent/maxRent in exact rupee strings, sharing slug, available=true, sorted comma-separated amenity slugs, sort and page. All selected amenities must match (AND). Sharing/budget/availability must match a **single compatible offering**. Input parsing bounds location, money, slug collections and page; duplicate/unknown parameters and malformed input produce safe validation. All database search predicates use Prisma query builders; there is no interpolated visitor SQL.

Relevance is deliberately simple: case-insensitive normalized text inclusion plus selected criteria, then available-bed count descending and slug as a stable tie-break. Availability sort uses the same count ordering. Price sorts use actual starting rent, missing prices last, slug as tie-break. Ownership never boosts rank; there is no rating or distance option.

Pages contain at most nine properties; page input is 1–9999. Counts and rows use a repeatable-read transaction. An out-of-range catalog page returns a safe empty result with navigation back. No entire property catalog is loaded for client-side sorting. Selected relations are batched by Prisma instead of per-property queries. Filter option reads are bounded to 100 configured room types/amenities, sourced from published active properties.

Indexes cover listing publication/order, ownership/status, partner scope, parent relationships, room type/public status, bed status, amenity joins, rules and media. Contains/ILIKE location search intentionally does not add a useless ordinary B-tree index for leading-wildcard queries; evaluate pg_trgm/PostGIS only after measured catalog growth. The SQL views aggregate configured inventory at read time; load-test representative inventory before large-scale deployment. Their DDL must remain in migrations: Prisma's views feature does not generate it.

`/pg` and all filtered/paginated combinations use noindex/follow and canonical `/pg`. Published detail pages use a factual title/description and `/pg/[slug]` canonical; production may index them. Unavailable details are noindex. No fake AggregateRating, review or address schema is emitted.

## Components, accessibility and security

Search uses the approved header/portal motif, modern gradients, image-first tiles, horizontal desktop filters and a native modal mobile filter panel. The modal contains Tab/Shift+Tab, closes on Escape and restores trigger focus. Controls have labels; selected chips remove one filter, and Clear all resets the URL. Result counts use a status region. Server filtering works with safe URL navigation; the homepage location form retains its no-JavaScript behavior.

Details prioritize media, identity, ownership, public location, rent and availability, then an actionable “Check rooms” anchor, overview, grouped room offerings, amenities, rules, location and an honest reviews-empty state. There is no fake enquiry submission, booking success or nonfunctional checkout button. Desktop and mobile are explicitly styled; no sticky overlay covers content. Manrope is the functional face, with architectural depth and orange/gold actions.

Public projections exclude operational IDs, assignments, tenant data, billing, identity, private street address, organization legal/private details, subscription, audit and maintenance data. Existing nonce CSP, same-origin controls, session cookies, invitation activation, audit immutability, identity verification and billing isolation remain in force. Fixed error events omit raw malicious input and Prisma/driver diagnostics.

## Validation and remaining work

See [Prompt 3 validation](../validation/property-validation.md) for executed results and screenshot review. Prompt 1/2 suites remain enabled; assertions for the replaced handoff route and missing-price copy were updated to the new behavior.

Deferred: booking checkout, holds and assignment conflict handling, tenancy onboarding/allocation, payment gateway/ledger, Admin dashboards/finance, uploads, enquiry backend, reviews/submission, maps/distance, DigiLocker/UIDAI, subscription checkout, corporate billing UI and production property content. No government verification, real reviews or real PG photography is fabricated.
