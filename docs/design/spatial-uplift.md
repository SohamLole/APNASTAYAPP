# Prompt 2.2: spatial hospitality

Implemented on 11 September 2026, continuing the Prompt 2 working tree. This is public presentation work. Authentication, role hierarchy, authorization, single-property scope, tenant isolation, verification, billing, CSP, activation and sessions retain their existing implementation. There are no schema, repository or service changes in this uplift.

## Composition and hierarchy

The hero keeps its asymmetric grid, approved three-line headline and location search. Its right side now reads as an architectural model: a lit rear wall, a floor in perspective, a thick frame with a recessed opening, an offset slatted plane and a small threshold. A solid foreground plaque crosses the media boundary slightly. Upper-left illumination, darker lower/right edges and contact shadows explain how the planes sit relative to one another. The artwork is visibly captioned as an architectural study, never a property photograph.

Newsreader and Manrope remain the only fonts. Italic is reduced to the hero's “Live better” and the quiet closing accent. The actual official logo is untouched; desktop public rendering increases from 60px to 75px in height (25%). Mobile stays at 54px. Public supporting text, ownership explanations, journey descriptions and footer labels have been enlarged. Search inputs remain 16px at all widths.

The location console has a stone outer frame, highlighted upper/left edges, an inset light input and a structural divider. Its orange action has a darker lower edge and a small contact shadow. Fine-pointer hover lifts it 1px; pressing lowers it 1px. The input retains its visible focus-within outline, label, error announcement and safe search handoff, including submission without JavaScript.

## Public depth system

The scoped tokens in `src/frontend/styles/public-spatial.css` name contact-shadow treatments. The complete levels also depend on their material, edge and position rules; they are not a ladder of progressively larger shadows.

| Level         | Use                                                  | Spatial cues                                                            |
| ------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| depth-0       | Structural ownership surface                         | Warm stone, top light edge, no movement                                 |
| depth-1       | Search console, ownership planes, empty-state marker | Small lower/right contact, solid material, inset field where functional |
| depth-2       | Property media                                       | Offset stone backing, upper highlight, projecting photograph            |
| depth-3       | Hero foreground plaque                               | Boundary overlap, opaque light surface, lower/right contact             |
| depth-overlay | Optional supporting photograph                       | Small framed crop over primary media, limited contact shadow            |

One imaginary light source comes from the upper left. Architectural edges stay square or use 2–3px radii. Very faint 4px material lines are confined to the decorative wall and removed from the mobile hero. No texture sits behind body text.

## Property photography

`PublicPropertyTile` keeps its facts on the page rather than inside a white card. The dominant media plane projects above an offset backing, with ownership, location, name and rent anchored below. Its default crop is 6:5; explicit `mediaFormat="portrait"` (4:5) and `mediaFormat="wide"` (16:10) support later editorial composition without changing listing data.

The optional `supportingImage` prop accepts a distinct approved `/properties/` image and descriptive alt text. It is presentation capacity for genuine photography supplied later, not a new gallery data model. A single cover renders exactly one image. A duplicate cover, absent cover or disallowed supporting path adds no second image. Missing primary media uses a labelled architectural placeholder; a failed secondary image disappears. No stock/generated property image or fixture listing is added to the application database.

Media uses Next/Image responsive sizes, lazy loading and reserved aspect ratios. Fine-pointer hover moves primary media 2px and its backing 1px; the link arrow moves 2px. Reduced-motion users get the same static composition. There is no mouse tracking or continuous animation.

## Surface pacing and connected stay

The sequence is warm light hero, quiet discovery, stone ownership, light journey, deep ink connected stay, the established maroon partner interruption, then a warm quiet finish. A narrow light break separates the two dark sections. Most surfaces stay neutral; orange identifies the discovery action, maroon anchors the business invitation, and source logo colors are preserved.

Ownership remains an equal-weight comparison. Two offset material planes share a structural edge, the same elevation and similar tone. Neither is styled as a premium or verified tier. Numbered journey stages remain on a continuous line, with small physical markers and grounded numerals; they never become cards.

The connected-stay section is the one additional immersive moment. A warm doorway projects into deep ink, with opaque editorial fragments for rent/receipts, maintenance and notices. They contain no financial values, dates, resident details or working controls. The visible caption says “Connected-stay concept · tools are being built.” This is not an implemented dashboard screenshot.

**Glass usage: zero.** Every context plaque and fragment is opaque. There are no backdrop filters, translucent navigation/search surfaces or glass primitives.

Static CSS perspective is limited to the art: 1000px for hero geometry and 900px for connected stay, small Y rotations for wall/frame/screen planes, X rotation for floor planes, and a slight threshold skew. Supporting text is not rotated. No 3D transform drives behavior. Browsers without those effects retain the opaque frame, edge, overlap and background composition.

## Mobile, accessibility and performance

Mobile follows headline, search, spatial media and discovery in document order. The extra slatted hero plane and material texture disappear; the plaque stays close to its media; connected-stay offsets shrink to 0.4/0.8rem. Property columns reduce from three to two to one. Ownership and the numbered journey stack, and footer groups reflow. Tablet uses a wide hero study and a separate connected-stay composition.

Decorative geometry is hidden from assistive technology. Text carries management and future-function meaning; elevation never indicates availability, verification or errors. Solid surfaces preserve legibility. Search controls retain keyboard focus and accessible names. Reduced motion disables all interactive spatial movement as well as transitions. Existing skip-link and mobile drawer behavior is preserved.

No dependencies, new client components, animation engine, canvas, WebGL, scroll listeners or mousemove handlers are added. The new art and connected-stay component render on the server. The existing image client island gains only optional secondary-failure handling and responsive sizes. Added visual cost is CSS and small amounts of HTML; there are no new bitmap downloads. There is no field-performance or lower-end-device benchmark claim.

The final production manifest contains the same application client boundaries: error handling, navigation/drawer, homepage search and property image handling. The discovery-specific entry chunk measures 7,917 bytes uncompressed / 3,189 bytes gzip, close to Prompt 2's recorded approximately 7.5KB / 3.1KB. The compiled public stylesheet, including existing public styles and italic font declarations, measures 25,392 bytes / 6,065 bytes gzip. These are asset sizes, not total transfer size or speed scores; framework bundles, shared CSS, font files and the official logo are separate.

## Validation and visual review

| Check                           | Final result                                      |
| ------------------------------- | ------------------------------------------------- |
| Typecheck                       | Passed                                            |
| ESLint                          | Passed, zero warnings                             |
| Format check                    | Passed                                            |
| Unit tests                      | 34 passed; all 33 Prompt 1/2 cases retained       |
| PostgreSQL integration          | 30 passed; all existing cases retained            |
| Chrome browser suite            | 32 passed; all 31 existing cases retained         |
| Focused tablet/property refresh | 4 passed after final tablet typography refinement |
| Production build                | Passed                                            |
| Production HTTPS/CSP smoke      | Passed; zero captured CSP violations              |
| Production axe scans            | No violations at 1440, 1024, 768 and 390px        |
| Git whitespace check            | Passed                                            |

New checks cover a distinct approved supporting image without duplicates or fabricated secondary media, readable 16px search input at a 720 CSS-pixel viewport (a 1440px display at 200% zoom), explicit conceptual stay content without money/dates, and static button hover with reduced motion. Existing keyboard, progressive enhancement, public-data isolation, publication handoff, mobile focus, authentication and all five portal tests remain active.

The production smoke uses the existing local self-signed HTTPS proxy and disposable test database. It checks nonce CSP without unsafe-inline/unsafe-eval, HSTS, actual logo rendering, absence of development notes, responsive layouts, encoded search, hydrated mobile navigation, Secure/HttpOnly/SameSite cookies and tenant login/logout. SMTP delivery and real production deployment are outside this check.

The first visual pass caught insufficient gold-label contrast on the adjusted maroon partner surface; the label now uses an accessible lighter gold. A build/browser-runner output-directory collision was resolved by running those validations sequentially. Windows PostgreSQL startup and test-server cleanup required the existing local process permissions. No assertion, CSP rule or application boundary was relaxed.

| Viewport | Screenshot observations                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1440px   | Three-line headline and console remain primary. Wall, recessed frame and foreground plaque create separate planes. Quiet discovery, stone ownership and deep ink/maroon interruptions provide clear pacing. |
| 1024px   | Hero stays asymmetric. Search action moves below its input for usable width. Foreground overlap remains small; connected-stay text and architecture fit side by side.                                       |
| 768px    | Headline and search precede a wide study. The plaque was widened slightly to balance its two lines. Ownership has equal side-by-side weight; the immersive illustration moves below its story.              |
| 390px    | Search precedes media; secondary hero screen disappears. The plaque remains readable, journey becomes a vertical line and connected-stay offsets shrink. Footer and ownership reflow cleanly.               |

At the time of this review, the browser suite also passed at 360px and 430px with no horizontal overflow. The review included desktop and mobile connected stay, tablet ownership, mobile journey, and populated property layouts at 1440, 768, and 390 pixels. Populated screenshots show explicitly fictional test records only. Current browser captures are stored under `.local/artifacts/playwright/results`.

The review confirms depth is carried by composition and material edges: architecture remains visible without motion, type stays dominant, and the accommodation search leads the page. Real property photography remains the major future visual input. Chrome/axe testing does not establish exhaustive cross-browser, screen-reader or low-end Android coverage.
