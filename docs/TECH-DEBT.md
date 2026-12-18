# Technical-debt audit — December 2026

Audit of inlikeflynn.io run on 17 Dec 2026, with the resolution of each finding.
Tooling: Playwright (Chromium), axe-core 4.x (WCAG 2 A/AA + best practice),
html-validate, a gzip-weighted page-weight probe, a pixel diff for the three.js
subset, and a sentence-level parity check between each page and its text edition.

## Results at a glance

| Measure | Before | After |
|---|---|---|
| Page weight, average of 10 pages (gzip on the wire, full scroll) | ~697 KB | ~300 KB (−57%) |
| three.js | 148 KB gzip (full r149) | 109 KB gzip (subset) |
| Game code on a normal page view | 99 KB raw, always | 0 (loads on unlock) |
| Logo | 131 KB, downloaded twice | 28.5 KB + 7 KB nav size |
| Third-party origins at runtime | Google Fonts (2 hosts) | none |
| axe violations (rich pages) | landmark-one-main, region, image-redundant-alt, heading-order, scrollable-region-focusable | none |
| html-validate errors | 3 kinds | 0 (2 advisory warnings, kept on purpose) |
| Lighthouse, desktop (performance · accessibility · best practices · SEO) | not measured | 100 · 100 · 100 · 100 on every page (the 404 page scores 66 on SEO by design: it is marked noindex) |
| Lighthouse, mobile performance (slow 4G, 4× CPU, software WebGL) | not measured | 81–98; the remaining cost is the 3D background, kept by decision |

The "before" font figure is an estimate: Google Fonts' own subsetting was
approximated with Fontsource files, since the font CDN wasn't reachable from the
audit environment.

## Findings and resolutions

| # | Finding | Resolution |
|---|---|---|
| 1 | "Patent-pending" in the Why Flynn copy | Removed from the page, its text edition and its meta description. |
| 2 | Test-vector wording didn't say how evaluators get access | Reworded: test vectors are available to evaluators, and source to certifying authorities, under NDA (home, validation, whitepaper, and their text editions). |
| 3 | Game credit line due for an update | Scheduled for a later pass. |
| 4 | Full three.js r149 (593 KB raw) on every page | Replaced with a 35-class subset built by `scripts/three-subset.mjs` (428 KB raw, 109 KB gzip). Pixel diff against the full build: identical on three pages; home differs only within the same frame-to-frame noise two full-build runs show. New SRI hash on all 10 tags; CI now checks it. |
| 5 | Logo PNG was 131 KB and fetched twice (nav + footer at different URLs) | Rebuilt from the live artwork as a palette PNG (28.5 KB, ~39 dB PSNR, visually identical), plus a 96 px version for the nav and 404 page. Game and footer share one URL and stamp, so it downloads once. |
| 6 | Background animation cost (8–17% of script time at 4× CPU throttle) | Kept, by decision. |
| 7 | Images oversized | PWA icons, apple-touch icon and OG image recompressed; article photos get WebP at two widths with JPEG fallback, `width`/`height` and lazy loading. |
| 8 | Five font families from Google Fonts; Chakra Petch and Michroma loaded on 8 pages but unused | Self-hosted Share (body), Share Tech (headings, subtitles), Share Tech Mono (nav, footer, labels, footnotes, HUD); Orbitron kept for the hero display lines. `size-adjust: 106%` keeps the optical size and layout rhythm of the faces they replaced. |
| 9 | No `<main>` landmark on any page | `<main id="main">` wraps the content on every page without changing layout (screenshot diffs within noise). The visually hidden text-edition link sits in its own labelled `nav`; the decorative grid canvas is `aria-hidden`; the now-playing card is a polite live region. |
| 10 | Scrollable regions not reachable by keyboard (tiers comparison table, text-edition diagrams) | `tabindex="0"`, a role and an accessible name on each, with a visible focus ring. |
| 11 | Heading levels skipped (footer `h4` after page `h2`; `h4` sections on validation and industries; text-edition "Contents"/"Protocol"/"Result") | Re-levelled, with styles carried over so nothing moves visually. |
| 12 | Docs out of date: CONTRIBUTING described a protected branch, PRs, tags and a CHANGELOG that don't exist; README listed Google Fonts and a deleted page; SECURITY carried a stale SRI hash | README, CONTRIBUTING and SECURITY rewritten to match how the site is actually built and shipped. This file added. |
| 13 | CI blind spots: text edition and embedded animations not link-checked; sw.js and injector stamps not compared; sitemap `lastmod` stuck at 16 Nov | lychee now covers `text/` and `assets/anim/`; CI compares the HTML stamp with `sw.js`, `site-nav.js` and `site-footer.js` and checks every three.js SRI hash. `bump-cache.mjs` now moves each page's `lastmod` when its content changes. |
| 14 | Service worker cached 404/5xx responses, opaque cross-origin bodies and 206 audio ranges (which throw), with no size bound | Only same-origin 200 responses are cached; Range and media requests stream past the worker; runtime entries are capped at 160; fonts and the nav logo were added to the offline shell. |
| 15 | `pages/industries-print.html` orphaned | Deleted, with its robots.txt entry. |
| 16 | Company name written "FlynnComm" | "FLYNNCOMM, LLC" everywhere, including the LICENSE and new Organization JSON-LD on the home page. |
| 17 | Two hand-synced copies of the site (Design project and repo) | The repo is the master copy. Design is a one-way mirror refreshed after each push; Design edits are brought into the repo before any new work. See CONTRIBUTING. |
| 18 | Game code (≈99 KB) loaded on every page view | Split into `grid-void.js` (grid + loader) and `grid-game.js` (game, 50 KB), loaded on first unlock behind an arcade-style boot HUD with live progress. The same instance is reused for the rest of the visit; on other pages the service worker serves it from cache. |
| 19 | Text edition drifting from the rich pages | Parity check run on all 10 pairs. Fixed the roadmap availability line, the tiers comparison labels, and added photo notes to the field note. |
| 20 | Found during verification: the 404 page's "now playing" card rendered as unstyled text in the bottom-left corner, because its styles live in `tron.css`, which the self-contained 404 page doesn't load | The card's styles are inlined in the 404 page. |
| 21 | Link-preview image and app-install screenshots still showed an old tagline ("Telemetry talks.") | Preview card re-rendered from a new source template (`scripts/social/og-card.html`) in the site's own fonts; screenshots are fresh captures of the home page. The preview URL now carries the cache stamp, so link scrapers pick up future changes. |
| 22 | The 404 page plays music with no way to pause it | A Sound toggle sits in the lower-left corner: keyboard-accessible, remembered across visits. Tabbing through the page no longer starts the music. |
| 23 | Nothing caught text-edition drift between audits | `scripts/text-parity.mjs` runs in CI, with intentional differences listed in `scripts/text-parity.ignore`. |
| 24 | Revision tags still read November after December copy changes | Footer, home-page whitepaper chip and whitepaper header now read December 2026. |
| 25 | Layout shift on every page (CLS 0.093): the nav was injected at the end of the page, and the bold, heading and mono fonts arrived after first paint | The nav script now loads right after its placeholder, and the four above-the-fold font files are preloaded. CLS is 0 on every page. |
| 26 | End-of-page scripts blocked parsing; two decorative "install" gems each built a WebGL bloom pipeline during page load and kept drawing when off screen | Page scripts are `defer`red (same order, after parsing). The gems start when the browser is idle and the gem is near the screen, fade in, and pause when scrolled away. |
| 27 | `/favicon.ico` returned 404 (text edition pages name no icon, and bots ask for it anyway) | Added a root `favicon.ico` and icon links on the text pages. |
| 28 | GitHub Pages published the whole repo: README, docs, scripts and audit notes were all reachable at inlikeflynn.io, and Pages deployed even when CI failed | The site moved to `site/`. A single Site workflow runs the checks and deploys `site/` only when they pass. Tooling, docs and `archive/` stay in the repo and are never published. One command (`npm run check`) runs every repo-side check locally. |

## Deliberately not done

- **Splitting the game's CSS out of `tron.css`.** About 7 KB gzipped, cached
  after the first page, and splitting it would add a second on-demand request
  to the unlock path. Not worth it.
- **Branch protection, PR gates, tags and a CHANGELOG.** Changes go straight to
  `main` by agreement; CI is the safety net. Revisit if more people start editing.
- **Two html-validate warnings** (`prefer-native-element` on the home-page scope
  figure and the tiers table wrapper). Both use an ARIA role on a `div` so the
  existing layout CSS keeps working unchanged.
