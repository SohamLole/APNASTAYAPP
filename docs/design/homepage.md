# Prompt 2: APNASTAY public homepage

This preserves the Prompt 2 record. The current public presentation is documented in [Prompt 2.2: spatial hospitality](spatial-uplift.md).

Implemented on 10 September 2026. The homepage leads with finding PG accommodation, then explains the intended continuity into stay management. The existing protected application remains the foundation.

## Design and content

The concept is an architectural editorial: warm ivory, large left-aligned statements, precise rules and an abstract study in space. The desktop hero has unequal columns on a capped 90rem grid. Gold marks the integrated search action; the supplied logo remains small. There are no stock photographs, invented properties, social proof, ratings, gradients, floating panels or decorative feature cards.

The sections, in order, are: refined public header; hero/location search; published PG discovery or editorial empty state; APNASTAY versus partner management explanation; connected-stay journey; everyday tenant narrative; partner business band; short brand statement; grouped public footer. Every route link has a destination. About, Contact and Partner With Us retain their existing shells; no contact details or registration workflow were invented.

Newsreader supplies the headline, section introductions, large journey numerals and selected italic phrases. The actual italic font face is imported from the existing Fontsource package. Manrope supplies navigation, form labels, controls, property names, management labels, prices and utility copy. The five dashboards keep their Manrope typography and existing layouts.

Existing semantic tokens are retained. Public-only aliases use gold for the main search/partner actions, maroon for selected italic emphasis and the partner band, warm neutrals for most surfaces, and dark ink for type and structural controls. Blue remains the accessible focus color, plus its use inside the untouched official logo. Abstract geometry uses additional scoped surface and line tokens. No global dashboard tokens were changed.

The official PNG is present and unchanged, with intrinsic dimensions 2152 × 1892. Real property photographs have not been supplied. The hero has a bounded replaceable media region and an explicit illustration caption. Listing placeholders say that photography is to come. No generated or downloaded property image is used.

## Publication and security

Migration `202609100003_public_listings` adds `ListingStatus` and `PublicPropertyListing`. It was applied to the local development and disposable test databases. It creates no listings and changes no existing operational records.

The existing `Property` model stays APNASTAY-only. A public listing links to exactly one operational Property or one PartnerOrganization. For an APNASTAY listing the existing Property name is reused; partner listings have a public property name. Ownership is derived from this source, without introducing a ranking or verification score. SQL constraints enforce the source relationship, unique lower-case hyphenated slugs of at most 80 characters, positive optional rent and constrained local media paths. New listings default to DRAFT.

The repository has explicit `select` projections and a `listingStatus: PUBLISHED` predicate for both list and individual reads. Homepage results are capped at six in one shared constant and ordered by creation time descending, then slug ascending. No ownership preference affects ordering. Individual handoffs recheck publication and use generic unavailable copy for invalid, private or missing selections.

The DTO contains only slug, name, ownership, public location label, short description, optional cover path, optional starting rent as an exact integer paise string, and currency. It excludes internal IDs/codes, assignments, residents, finance, legal organization names, contact information, timestamps and private relationships. There are no speculative rating, availability, amenity or verification fields. A local cover must match the allowlisted path pattern and exist; an image load failure also falls back to the architectural placeholder.

Server Components perform the data reads. Pages wait for request-time rendering before accessing the database, preserving the nonce CSP and avoiding build-time reads. A safe failure state is distinct from an empty listing set. Failures log only the fixed `public_discovery_unavailable` event; driver error text never reaches the UI or ordinary logs. No publication/registration API was added. Future publication mutations require their own authorization and audit design.

## Search, routes and reusable pieces

`/` is the new homepage. `/pg` is a minimal public handoff with published introductions, not the full search engine or detail page. `?property=<slug>` retains a selected listing and revalidates it server-side. No `/pg/[slug]` route or broken detail CTA was added.

Homepage metadata uses the exact title “APNASTAY | Find & Manage Your PG Stay”, a factual description, canonical origin from validated `APP_URL`, and basic website OpenGraph metadata. Development and loopback origins are not indexable; a production HTTPS origin is indexable. The incomplete `/pg` handoff remains noindex. No fabricated social profiles, ratings schema or business address metadata were added.

The small `HomepageSearch` client component uses Next Form and framework routing. Input is limited to 100 UTF-16 code units, normalized with NFKC, whitespace-collapsed and trimmed. Control/format characters, repeated query values and overlong values are rejected. Empty input goes to `/pg`; nonempty input becomes `/pg?location=<URLSearchParams-encoded-value>`. The destination independently validates query parameters and renders accepted text with React escaping. It explicitly states that location filtering is coming later. The native GET form remains useful without JavaScript. There is no autocomplete, raw HTML, query logging or SQL search construction.

Reusable components are `HomepageSearch`, `PublicPropertyTile`, `PropertyImage`, `OwnershipMark`, `ArchitecturalPlaceholder`, `DiscoveryState` and `JourneySequence`. The existing Logo/PublicShell components were refined. The existing mobile dialog component and all protected route implementations were retained. New styles are scoped to the public shell or homepage classes.

## Responsive and accessibility review

Screenshots were captured and manually inspected at 1440, 1024, 768 and 390 pixels, including full pages, heroes, journeys and populated test property grids. The suite also checks 360 and 430 pixels. Current runs write local screenshots to per-test folders under `.local/artifacts/playwright/results`.

At 1440px the three-line headline balances one large abstract media region. At 1024px the search action drops beneath the field within the two-column hero. At 768px text/search sit beside each other above a wide media crop, while listings use two columns. At 390px the headline remains three lines; the search precedes the image, listings use one column and the journey becomes a vertical track. The ownership comparison and footer recompose at narrow widths. An initial aspect-ratio overflow was found and corrected; final automated checks show no horizontal overflow at any tested width.

The page uses one h1, ordered section headings, labelled search, navigation/main/footer landmarks, visible keyboard focus, meaningful links, accessible controls and hidden decorative geometry. Keyboard tests cover the skip link, search focus/submission and the unchanged drawer cycle, Escape and trigger restoration. Reduced motion keeps the composition complete. Automated axe scans cover empty and populated pages as well as existing public/auth/portal flows. These are Chrome checks, not a claim of exhaustive assistive-technology testing.

The identity review also considered the page without its logo: the repeated fine rules, large regular/italic type, asymmetric opening, architectural media treatment and continuous journey establish a consistent composition independently of the brand artwork.

## Performance and deferred work

No dependencies were added. Database, authorization and dashboard modules are absent from the homepage client boundary. New browser behavior is limited to location search and image-failure handling; the rest remains server-rendered HTML and CSS. Property images use Next/Image dimensions, responsive sizes, lazy loading and a stable 4:3 crop. The logo uses its real proportions and is not redundantly preloaded in the footer. Next/Image's unnecessary inline color is explicitly omitted so strict production CSP remains intact.

No speed score or Core Web Vitals claim is made: no Lighthouse or field benchmark was run. The media regions reserve space, font files are local, motion is CSS-only and the server listing query is bounded.

The production client-reference manifest was inspected: application client entries are the existing error/navigation/drawer components plus homepage search and property image handling. There are no Prisma, auth service or portal component references in that boundary. The additional homepage entry chunk was approximately 7.5KB uncompressed / 3.1KB gzip in the reviewed build; that is not the total page transfer size and excludes shared framework bundles, CSS, fonts and media.

Prompt 3 retains full location/budget/room/availability search, real listing authoring, `/pg/[slug]` details and room/inventory modeling. Booking, payments, reviews, verification integrations, tenant onboarding, operational dashboards, partner registration/subscriptions and corporate billing remain deferred. Journey and tenant copy identify the planned experience instead of presenting those tools as already available.

## Validation

| Check                            | Result                                            |
| -------------------------------- | ------------------------------------------------- |
| Prisma validation and generation | Passed                                            |
| Migrations                       | Applied to development and the disposable test DB |
| Unit tests                       | 33 passed: 22 existing, 11 new                    |
| PostgreSQL integration tests     | 30 passed: 20 existing, 10 new                    |
| Chrome browser tests             | 31 passed: 17 existing, 14 new                    |
| Typecheck, lint, formatting      | Passed                                            |
| Production build                 | Passed                                            |
| Local production HTTPS smoke     | Passed with zero captured CSP violations          |
| npm audit                        | Zero reported vulnerabilities; no package changes |
| Git whitespace check             | Passed                                            |

New unit coverage includes Unicode normalization, encoded/empty/malicious searches, input bounds, slug validation, factual property presentation, exact rent, missing media/rent, safe failure logging and CSP-safe optimized image markup. Integration tests exercise all publication states, explicit projections, partner separation, missing files, limits/order, opt-in listing creation and SQL constraints. Test fixtures live under `tests/`, require a separate database ending in `_test` and clean up their own listing records. No application database was seeded.

Browser coverage includes the six viewport widths, empty/populated states, keyboard search, no-JavaScript submission, query validation, metadata, protected-data absence, safe property handoff, partner routing, mobile focus cycling and reduced motion. All existing auth/activation/portal assertions remain enabled. Only the old homepage headline expectation was updated to the new copy.

The production smoke uses the built app behind the existing ephemeral local HTTPS proxy with fictional test credentials. It verifies the official logo, absence of development notes, empty listings, responsive layouts, encoded search, hydrated navigation, strict nonce CSP, Secure/HttpOnly/SameSite cookies and tenant login/logout. SMTP delivery was not exercised. During this check, Next/Image's default inline `color:transparent` was found to conflict with CSP; rendering now omits it, with no policy relaxation.

The final browser suite runs beside the port-3000 preview using port 3100 and `.next/e2e`. `APNASTAY_E2E_OUTPUT=1` affects only build output, not application access rules. Windows process management needed sandbox escalation for PostgreSQL startup and Playwright cleanup. A conflicting inherited terminal color setting was resolved for the runner; application warnings were not suppressed.

Reviewed screenshots include `homepage-1440.png`, `homepage-1024.png`, `homepage-768.png`, and `homepage-390.png`, along with populated fixture grids at 1440, 768, and 390 pixels. Populated screenshots depict fictional test data only. New captures are generated by the browser suite.
