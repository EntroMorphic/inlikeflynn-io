# Contributing to inlikeflynn.io

It's a **static, dependency-light** site with no build step: what's in the repo is
what ships.

## Where the site lives

**This repository is the master copy.** GitHub Pages serves it from the root of `main`.

A mirror of the site also lives in a Claude Design project, for visual review and
quick edits. The mirror never leads:

1. **Before starting work,** diff the Design copy against the repo. If someone edited in
   Design since the last push, bring those edits into the repo first.
2. **Make changes in the repo.** Commit, push, and wait for CI and the Pages deploy.
3. **After each push,** copy every changed file into Design so it matches the repo
   byte for byte (cache stamps included). Sync runs one way only, repo → Design.

## Run it locally

It's static; serve the folder with anything:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

A local server (rather than `file://`) is needed for the service worker and the
game's audio buffers.

## Project layout

```
/                       site root (served by GitHub Pages)
  index.html  why-flynn.html  404.html  sw.js
  robots.txt  sitemap.xml  site.webmanifest  CNAME
  pages/                whitepaper, two-birds-one-stone, validation, industries,
                        roadmap, tiers, team
  text/                 text-only edition (one page per rich page; keep in step)
  assets/
    css/                styles.css, fonts.css, tron.css, site-footer.css, …
    fonts/              self-hosted woff2 + OFL licenses
    js/                 grid-void.js (grid + game loader), grid-game.js (game),
                        three.min.js (three r149 subset), nav/footer injectors, …
    anim/               embedded SVG animations
    img/  audio/{music,sfx}/
  scripts/              bump-cache.mjs, three-subset.mjs, text-parity.mjs (+ .ignore),
                        social/og-card.html (source of the link-preview image)
  docs/                 TECH-DEBT.md
```

`legacy_files/` and `uploads/` are local-only and git-ignored.

## Commits and pushes

Changes go **straight to `main`**. There is no protected branch, no PR gate and no
release tagging; the team is small and works together on each change. CI runs on
every push and must be green before the change is considered done:

- lychee link and local-asset check (root pages, `pages/`, `text/`, `assets/anim/`)
- cache stamps agree across HTML, `sw.js`, `site-nav.js` and `site-footer.js`
- every three.js SRI hash matches `assets/js/three.min.js`
- the text edition says what the rich pages say (`scripts/text-parity.mjs`)
- no patent language anywhere on the site
- no `href="#"` placeholder links

Use [Conventional Commits](https://www.conventionalcommits.org) for messages
(`fix: …`, `feat: …`, `chore: …`, `docs: …`).

## Before every push: bump the cache version

Mobile browsers cache `grid-void.js` / `tron.css` etc. hard. Every local asset
reference carries a `?v=YYYYMMDD-HHMM` tag. Run:

```bash
node scripts/bump-cache.mjs            # current UTC time
node scripts/bump-cache.mjs 20260609-1200   # or an explicit stamp
```

It re-stamps every HTML page, the `var V` constants in `site-nav.js` /
`site-footer.js`, and `VERSION` in `sw.js` (which retires the previous service-worker
cache). It also sets `<lastmod>` in `sitemap.xml` to today for each page whose content,
ignoring stamps, differs from the last commit. Edits that only touch shared CSS/JS
don't move a page's `lastmod`; adjust it by hand if that change matters to search.

## Copy changes

Every rich page has a text-only twin in `text/`. When you change copy on a rich page,
make the same change in its twin in the same commit. CI runs
`node scripts/text-parity.mjs`, which compares every sentence on both sides and fails on
anything one side has that the other lacks. Intentional differences (layout labels,
tables the text edition writes out longhand) live in `scripts/text-parity.ignore`; if a
new difference is deliberate, run `node scripts/text-parity.mjs --baseline` and review the
diff of that file before committing.

Don't add patent language ("patent-pending" and the like) until an application is on
file; CI fails on it. When one is filed, remove that check from `.github/workflows/ci.yml`.

The link-preview card (`assets/img/og-flynn.png`) is rendered from
`scripts/social/og-card.html`; re-render it whenever the hero copy changes (command in
that file). The app-install screenshots (`assets/img/screenshot-*.webp`) are plain
captures of the home page at 1280×720 and 720×1280.

## Fonts

Fonts are self-hosted from Fontsource under the SIL OFL 1.1 (licenses in
`assets/fonts/`). Share and Share Tech are declared with `size-adjust: 106%` so they
sit at the same optical size as the faces they replaced. `Share Tech Mono` is
declared twice: unscaled for the nav, footer links and game HUD, and as
`"Share Tech Mono Text"` (scaled) for body-size labels. Orbitron is reserved for the
large hero display lines. Don't add a font CDN back; the site makes no third-party
requests.

## three.js

`assets/js/three.min.js` is a subset of three r149 holding only the classes the site
uses. If you use a new three.js class, add it to `scripts/three-subset.mjs`, rebuild
with the command in that file's header, then regenerate the SRI hash:

```bash
openssl dgst -sha384 -binary assets/js/three.min.js | openssl base64 -A
```

and replace it in every `<script … three.min.js … integrity="sha384-…">` tag (CI
checks this).

## Editing the game

`assets/js/grid-void.js` holds the grid, the unlock triggers and the boot HUD. The
game itself is `assets/js/grid-game.js`, loaded only on first unlock. The two talk
through `window.__gridVoidCore` (shared scene, audio and state) and the hook table
`G`, which the game fills in when it loads. Asset paths resolve relative to
grid-void.js's own URL (`MUSIC_BASE`), and the game script and logo reuse its `?v=`
stamp, so test the game
from **both** `/` and `/pages/*`, and test a second page after the first launch to
confirm the cached copy is reused.
