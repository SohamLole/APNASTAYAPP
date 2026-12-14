# APNASTAY design foundation

The public website now follows [Prompt 2.2 spatial hospitality](spatial-uplift.md), with public-only architectural depth, larger support text and orange search actions. The foundation and Prompt 2 notes below remain historical context; dashboard presentation stays unchanged.

The visual direction is restrained hospitality: warm surfaces, architectural dividers, deliberate space, crisp alignment and small functional radii. No charts, fake metrics, property cards, testimonials, gradients or stock illustrations fill the placeholders.

## Brand and color

Source brand tokens preserve Gold `#FAA831`, Orange `#F16136`, Blue `#14A9E1` and Maroon `#673435`. Maroon is the main interactive color; gold and orange mark edges and selection. Source gold/orange/blue are not used as small body text on white. Semantic ink, warm surfaces, border, focus, success, warning, danger and info tokens live in `src/frontend/styles/tokens.css`. Form borders and focus rings use stronger contrast than decorative separators.

The official artwork is now supplied at `public/brand/apnastay-logo.png`. The wrapper uses Next/Image with the original 2152 × 1892 aspect ratio and a 54–60px rendered height on public pages. Artwork and internal colors are unchanged. The text branch is failure handling, not the final brand asset.

## Typography and layout

Public pages use Newsreader for expressive display type and Manrope for functional text. All five portals use Manrope exclusively, including headings. Fonts are legally distributed Fontsource packages bundled and served locally; there is no browser request to Google Fonts. Central tokens cover display metrics, page titles, section headings, subheadings, body, small body, labels, captions, tables, buttons and inputs. Financial/table styles use tabular numerals.

Public layouts use a capped 82rem grid, responsive gutters and a restrained asymmetric introduction. Tenant uses a calm, narrower 66rem workspace with horizontal navigation. Property Admin uses a compact operational side rail and tighter content padding, showing one assigned property with no switcher. Super Admin uses a wider business layout and dark navigation rail. Partner uses a business-oriented horizontal layout. Corporate uses a professional billing context and maroon header accent. Navigation only includes implemented routes; future functions are not decorative dead links.

The tokens also centralize spacing, radii, shadows, widths, layer order, weights, line height, tracking, borders, focus and motion. At 800px the navigation becomes a modal drawer; at tablet widths secondary header actions drop before navigation crowds. At 1100px layouts reduce spacing; wide screens increase operational space. Touch controls are approximately 44–48px or taller. Motion is limited to short control transitions and respects reduced-motion preferences.

## Accessibility baseline

Pages have semantic header/nav/main/footer landmarks, a skip link, heading hierarchy, visible focus, text status/errors, form labels, autocomplete and connected field descriptions. The native modal dialog provides inert background content and Escape behavior; explicit Tab cycling and focus restoration keep keyboard navigation predictable. No meaning depends only on color. Errors use a generic alert, and activation success uses a status message. Browser checks run axe against public/login and every portal plus the mobile drawer; keyboard and overflow checks supplement automated scans. These checks are a baseline and do not replace assistive technology/user testing.

Prompt 2 adds a public-only stylesheet and a capped 90rem grid for an asymmetric editorial homepage. An ivory hero combines a three-line Newsreader statement, integrated gold search control and abstract doorway geometry. Property introductions use large 4:3 media regions, Manrope information and thin separators. Ownership uses a structured comparison; the three-stage, nine-step journey becomes a vertical track on mobile. A maroon partner band and a quieter brand statement change the pacing. Newsreader's actual italic face is bundled locally for the public design. All dashboard typography and density remain unchanged.

The hero illustration explicitly says it is not a property photograph, and the development-only replacement note disappears in production. Missing listing photographs use the same abstract visual language. Unknown rent is described without a numeric value; availability, reviews and verification are omitted. Future stay workflows are described as being built. See [the homepage report](homepage.md) for implementation, responsive review and validation.
