# inlikeflynn.io

Marketing site for **Flynn** — an embedded, self-calibrating anomaly detector for
industrial telemetry. *Equipment talks. Flynn listens.*

A static, dependency-light site with a custom Tron-flavored visual system — and a
fully playable arcade game hidden inside it.

![status](https://img.shields.io/badge/status-live-1f8a5b) ![license](https://img.shields.io/badge/license-proprietary-ff8a3a) ![build](https://img.shields.io/badge/build-no%20build%20step-47d8ff) ![hosting](https://img.shields.io/badge/hosting-GitHub%20Pages-555)

---

## Stack

- **Plain HTML/CSS** — no build step, no framework for the site itself.
- **three.js (vendored, trimmed)** — the volumetric "grid void" backdrop
  (`assets/js/grid-void.js`), shared across every page. `assets/js/three.min.js` is a
  **subset build of three r149** containing only the 35 classes the site uses (109 KB
  gzipped, down from 148 KB). It's built by `scripts/three-subset.mjs` (the header there
  has the one-line rebuild command), loaded with an SRI hash, and precached by the service
  worker, so the grid renders fully offline and the served site has **zero external
  `<script>` dependencies**.
- **No framework on the served site.** The home page was previously the only page
  to load React + in-browser Babel (for an optional **Tweaks** panel); that authoring
  harness has been **removed from production** — the panel's settings are now baked in
  statically (see [Production notes](#production-notes)). The old `*.jsx` Tweaks modules and
  the `index_v1.html` rollback snapshot now live under `legacy_files/`, out of the served tree.
- **Self-hosted fonts** (`assets/fonts/`, `assets/css/fonts.css`, SIL OFL 1.1, via
  Fontsource): **Share** for body copy, **Share Tech** for section headings and subtitles,
  **Share Tech Mono** for the nav, footer, labels, footnotes and game HUD, and **Orbitron**
  only for the large hero display lines (*Equipment talks. Flynn listens.*). No font CDN:
  the site makes no third-party requests at all.

Everything loads from relative paths, so the site runs from any static host.

---

## Structure

```
index.html              Landing page
why-flynn.html          One-page "Why Flynn" brief
404.html                Branded not-found page (root-relative assets)
sw.js                   Service worker (offline shell, cache-first assets)
robots.txt              Crawl rules + sitemap pointer
sitemap.xml             Indexed pages (lastmod maintained by bump-cache.mjs)
site.webmanifest        PWA manifest
pages/
  whitepaper.html       Technical whitepaper (with sticky table of contents)
  two-birds-one-stone.html  Field note: LINK / Swift
  validation.html       Deployed-numbers / validation tables
  roadmap.html          Composable-architecture roadmap
  tiers.html            Engagement tiers
  industries.html       Industry applications
  team.html             Team
text/                   Text-only edition of every page (no JS, terminal-browser friendly)
assets/
  css/                  styles.css (core), fonts.css, tron.css (Tron/void + game HUD),
                        site-footer.css, install-button.css, infographic.css
  fonts/                Share, Share Tech, Share Tech Mono, Orbitron (woff2 + OFL licenses)
  js/                   grid-void.js (grid + game loader), grid-game.js (the game,
                        loaded on demand), tron-fx.js, hero-waveform.js, site-nav.js,
                        site-footer.js, anim-suspend.js, install-button.js,
                        sw-register.js, three.min.js (three r149 subset)
  anim/                 Embedded SVG animations (adaptive vs locked baseline)
  img/                  logos, favicons, PWA icons, og-flynn.png, article photos (+ WebP),
                        team/ headshots (JPEG + WebP)
  audio/
    music/              In-game soundtrack (synthwave)
    sfx/                In-game sound effects
scripts/                bump-cache.mjs (cache stamps + sitemap), three-subset.mjs,
                        text-parity.mjs (text edition check), social/og-card.html
docs/                   TECH-DEBT.md (audit log and resolutions)
legacy_files/           Docs, backups, explorations, screenshots — not served, git-ignored
.github/                CI workflow, issue/PR templates, CODEOWNERS
uploads/                Source material (PDFs, logos, raw audio) — local only, git-ignored
```

The **root** is canonical. Asset references are relative, so the site runs from
any static host; favicons/manifest and the 404 page use root-relative paths.

---

## The hidden game — CYBERSPACE ANOMALOIDS 🕹️

An easter-egg arcade game built into the grid-void engine. You *are* Flynn:
equipment faults fly in as tumbling neon wireframe craft, and you shoot them down
before they breach the threshold — a literal, playable version of the pitch.

**Unlock it (any page):**
- Type **`FLYNN`**, or
- The **Konami code** — ↑ ↑ ↓ ↓ ← → ← → B A

On phones, rotating to landscape also opens it.

The game isn't part of the page weight: `grid-void.js` carries only a small loader.
The first unlock shows a **boot HUD** while `grid-game.js`, the craft textures and the
blaster sound banks download (with live progress; ESC hides it and the download keeps
going). After that the same instance is reused for the rest of the visit, and the
service worker serves those files from cache on every other page, so later launches
skip straight to the coin-op **attract / splash screen** ("INSERT 25 CENTS"). Click the
coin slot or press **Enter** to start.

**Controls**
- **Aim** — mouse / pointer (a targeting reticle locks onto craft and names the fault)
- **Fire** — click (hold to charge a heavier shot)
- **Death Blossom** — at a 12-combo it arms; press **SPACE** to unleash a homing
  **Itano-Circus missile swarm** that clears the field
- **Exit** — **ESC**

**Mechanics**
- Named equipment faults (`BEARING WEAR`, `CAVITATION`, `ARC FAULT`, …)
- Waves that ramp in speed and count
- Combo multiplier, score, and a `localStorage` high score
- **TANDEM SCAN** cyan power-up → 40% slow-mo
- Live **radar** plotting incoming anomalies; a **BREACH IMMINENT** alarm
- Asteroids-style wireframe shatter on every kill
- Full arcade HUD: framing brackets, scanline, radar sweep, readout modules

**Audio**
- Soundtrack: original synthwave by **entropywalker** (`assets/audio/music/`)
- SFX (`assets/audio/sfx/`): blaster + heavy blaster, missile launch/travel, target
  explosion, slow-mo sting. Sounds are decoded once and auto-trimmed of leading
  silence so shots fire instantly.
- Audio unlocks on first interaction (browser autoplay policy); a mute toggle
  lives in the HUD.

> The game's motion, fades, and audio require a **live, foreground browser tab** —
> backgrounded tabs freeze animation timelines.

---

## Run locally

It's static — serve the folder with anything:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` via `file://` mostly works, but a local server avoids any
fetch/CORS quirks with the audio buffers.)

## Deploy

Pushes to `main` deploy through **GitHub Pages** from the repo root. All paths are
relative, so no extra configuration is needed. Nothing is fetched from third-party
origins at runtime: fonts and three.js are self-hosted.

### Cache-busting (do this before each deploy)

Mobile browsers cache `grid-void.js` / `tron.css` etc. hard, so returning visitors
can run stale code after an update. Every local asset reference carries a `?v=`
version tag (e.g. `grid-void.js?v=20260604-1530`); bumping the tag forces a fresh
fetch. Run `node scripts/bump-cache.mjs` right before committing: it re-stamps every
HTML page, the `var V` constants in `site-nav.js` / `site-footer.js` and `VERSION` in
`sw.js`, and moves each changed page's `<lastmod>` in `sitemap.xml` to today. CI
fails if those stamps disagree, if a three.js SRI hash doesn't match the file, or if
the text edition has drifted from the rich pages.

---

## Production notes

**The Tweaks panel has been removed from production.** The home page once loaded
React + in-browser Babel to power a live Tweaks panel (fonts, glow, motion). That
shipped a dev-only transpiler and ~2 MB of framework to every home-page visitor and
printed a Babel console warning. It has been **stripped out**: the panel's chosen
defaults (Orbitron headline, glow 1.2, motion on, scope speed 22) are now **baked in
statically** — a `<style>` block plus `window.FLYNN_WAVE_SPEED` in `index.html` — so
the page looks identical with no React, no Babel, and a clean console. The
`tweaks-panel.jsx` / `tron-tweaks.jsx` modules and the `index_v1.html` rollback
snapshot have since been moved out of the served tree into `legacy_files/` (kept local,
git-ignored), so production no longer carries any React, Babel, or JSX at all.

---

## Credits

- **Music:** entropywalker — *Neon Nights*, *Chasing the Mirage*, *Silent Cinema*
- **Design & build:** Flynn / inlikeflynn.io

*Get in like Flynn.* 🟧🟦
