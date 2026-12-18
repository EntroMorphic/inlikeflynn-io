# inlikeflynn.io

The marketing site for **Flynn** by FLYNNCOMM, LLC: deterministic, on-device
equipment-health intelligence. *Equipment talks. Flynn listens.*

A static site with no build step, a Tron-flavored visual system, a text-only edition
for terminal browsers and screen readers, and a playable arcade game hidden inside it.

[![Site](https://github.com/EntroMorphic/inlikeflynn-io/actions/workflows/site.yml/badge.svg?branch=main)](https://github.com/EntroMorphic/inlikeflynn-io/actions/workflows/site.yml)
![license](https://img.shields.io/badge/license-proprietary-ff8a3a)
![build](https://img.shields.io/badge/build-none-47d8ff)
![hosting](https://img.shields.io/badge/hosting-GitHub%20Pages-555)

---

## Quick start

Requires Node 20+ (for the tooling only; the site has no dependencies).

```bash
npm run serve     # preview site/ at http://localhost:8000
npm run check     # everything CI checks, except external links
npm run bump      # re-stamp cache versions and sitemap dates before committing
```

## Repository layout

```
site/                     Everything that is deployed, and nothing else
  index.html              Home
  why-flynn.html          One-page brief
  404.html                Self-contained not-found page
  pages/                  Whitepaper, Two Birds field note, validation, industries,
                          roadmap, tiers, team
  text/                   Text-only edition of every page (no scripts, no images)
  assets/
    css/                  styles.css, fonts.css, tron.css, site-footer.css, …
    fonts/                Share, Share Tech, Share Tech Mono, Orbitron (woff2 + OFL licenses)
    js/                   grid-void.js (grid + game loader), grid-game.js (game, on demand),
                          three.min.js (three r149 subset), nav/footer injectors, …
    img/                  Logos, icons, social card, article photos, team/ headshots
    anim/                 Embedded SVG animations
    audio/                Game soundtrack and sound effects
  sw.js                   Service worker (offline shell, cache-first assets)
  CNAME  robots.txt  sitemap.xml  site.webmanifest  favicon.ico
scripts/                  Tooling (Node, no dependencies)
  check.mjs               All repo-side checks in one command
  bump-cache.mjs          Cache stamps + content-aware sitemap dates
  text-parity.mjs         Keeps site/text/ in step with the rich pages (+ .ignore list)
  three-subset.mjs        Source of the trimmed three.js build
  serve.mjs               Local preview server
  social/og-card.html     Source of the link-preview image
docs/                     TECH-DEBT.md (audit log and resolutions)
archive/                  Retired files kept for reference; never deployed
.github/                  Workflow (checks + deploy), Dependabot, templates, CODEOWNERS
```

## How it's built

- **Plain HTML, CSS and JavaScript.** No framework, no bundler, no runtime dependencies.
  Every page works from relative paths on any static host.
- **three.js, vendored and trimmed.** The volumetric grid behind every page
  (`site/assets/js/grid-void.js`) uses a subset build of three r149 holding only the
  35 classes the site needs (109 KB gzipped). It's built from `scripts/three-subset.mjs`
  and loaded with a Subresource Integrity hash.
- **Self-hosted fonts** (SIL OFL 1.1): Share for body copy, Share Tech for headings,
  Share Tech Mono for the nav, footer, labels and game HUD, Orbitron for the large hero
  lines. The site makes no third-party requests.
- **Service worker** for an offline shell and fast repeat visits; the game downloads
  only when someone unlocks it.
- **Text edition** at `/text/` for terminal browsers, screen readers and no-JS readers.
  CI fails if it drifts from the rich pages.

Lighthouse (desktop): 100 for performance, accessibility, best practices and SEO on
every page. See `docs/TECH-DEBT.md` for the audit behind those numbers.

## Deploying

Pushing to `main` runs the **Site** workflow (`.github/workflows/site.yml`):

1. **Check:** `scripts/check.mjs` (cache stamps, integrity hashes, local links, text
   edition, copy rules) and lychee for external links.
2. **Deploy:** only if the checks pass, `site/` is published to GitHub Pages at
   inlikeflynn.io. Nothing outside `site/` is ever published.

Pushes to other branches and pull requests run the checks only. Before committing a
change to anything in `site/`, run `npm run bump` so returning visitors get fresh files.

## The hidden game: CYBERSPACE ANOMALOIDS

An arcade game built into the grid engine. You *are* Flynn: equipment faults fly in as
tumbling neon wireframe craft, and you shoot them down before they breach the threshold.

**Unlock it on any page** by typing **`FLYNN`**, entering the **Konami code**
(↑ ↑ ↓ ↓ ← → ← → B A), or rotating a phone to landscape.

The first unlock shows a **boot HUD** while the game code, craft textures and sound banks
download, with live progress (ESC hides it; the download continues). After that the same
instance is reused for the rest of the visit, and the service worker serves those files
from cache on every other page.

**Controls:** aim with the pointer (the reticle names the fault it locks onto); click to
fire, hold to charge; at a 12-combo press **SPACE** for the Death Blossom missile swarm;
**ESC** pauses.

**Mechanics:** named equipment faults (`BEARING WEAR`, `CAVITATION`, `ARC FAULT`, …),
ramping waves, combo multiplier and a local high score, the **TANDEM SCAN** slow-mo
power-up, live radar and a **BREACH IMMINENT** alarm.

**Audio:** original synthwave by **entropywalker** (`site/assets/audio/music/`) and
custom sound effects (`site/assets/audio/sfx/`), decoded once and trimmed of leading
silence so shots fire instantly. Audio unlocks on first interaction; the HUD has a mute
toggle, and the 404 page has its own Sound switch.

## More

- [CONTRIBUTING.md](CONTRIBUTING.md): workflow, conventions, the Design mirror
- [SECURITY.md](SECURITY.md): reporting a vulnerability
- [CHANGELOG.md](CHANGELOG.md): what changed and when
- [LICENSE](LICENSE): proprietary; © FLYNNCOMM, LLC

## Credits

- **Music:** entropywalker: *Neon Nights*, *Chasing the Mirage*, *Silent Cinema*
- **Design & build:** FLYNNCOMM, LLC

*Get in like Flynn.*
