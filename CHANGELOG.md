# Changelog

Notable changes to inlikeflynn.io. Every push to `main` that passes the checks is a
release, so entries are dated rather than versioned. Format based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 2026-12-18

### Changed
- The repository is restructured: the website lives in `site/`, and the Site workflow
  publishes only `site/`, and only after the checks pass. Tooling, docs and `archive/`
  are never published.
- One command runs every repo-side check (`npm run check`); `npm run serve` previews the
  site the way Pages serves it. Dependabot keeps the workflow's Actions current.

### Removed
- An unused missile sound effect (moved to `archive/`), and the `robots.txt` rule for a
  folder that is no longer published.

## 2026-12-17

### Added
- Rebuilt Team page: founder feature; leadership and advisors (Philip Donegan, COO;
  Maxine Aitkenhead, SVP of Business Development; John Josserand, Strategic Advisor and
  EntroMorphic Co-Founder); headshots; LinkedIn links. Selecting a card brings it to the
  top, and `team.html#name` links open with that person featured.
- A Sound on/off switch on the 404 page.
- A text-edition parity check, a source template for the link-preview card, and a root
  `favicon.ico`.

### Changed
- Home hero: the headline stays on two lines at every desktop width, with the spec line
  and "Read the whitepaper" beneath it.
- Fonts self-hosted (Share, Share Tech, Share Tech Mono; Orbitron for hero lines);
  three.js trimmed to a subset; the game loads only when unlocked, behind a boot HUD;
  images recompressed. Pages are about 57% lighter, nothing shifts while loading, and
  Lighthouse (desktop) scores 100 in every category.
- Accessibility: landmarks, heading order and keyboard-reachable scroll regions; no axe
  violations.
- "FLYNNCOMM, LLC" in capitals throughout; test-vector wording; revision tags to
  December 2026; link-preview card and app screenshots now show the current tagline.

### Removed
- All patent claims.
- `pages/industries-print.html`.

### Fixed
- The 404 page's "now playing" card rendered as unstyled text.
- The service worker cached error pages and failed on streamed audio.

## 2026-11-22
- Site copy reflects that FLYNNCOMM, LLC owns Flynn outright.

## 2026-11-16
- Prose pass: claims revision, licensing language, pilot pricing per phase, 2027 pilots.
- Footer revision tag.

## 2026-11-12
- Team page reduced to two members; updated titles.

## 2026-09-01 to 09-02
- Text-only edition for terminal browsers and no-JS readers.
- Locked-versus-adaptive baseline animations; embedded animations pause during play.
- Sitemap freshness fixes.

## 2026-08-23
- "Two Birds. One Stone." field note; grouped navigation.

## 2026-07-16
- Technical-debt remediation pass; orphaned images archived.

## 2026-05-31 to 06-21
- First release: home, whitepaper, validation, industries, roadmap, tiers, Why Flynn and
  Team pages; the arcade game; installable app with service worker; shared nav and
  footer; CI.
