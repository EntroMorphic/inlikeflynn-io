# Contributing to inlikeflynn.io

A static site with no build step. Everything that ships lives in `site/`; everything
else in the repo is tooling, documentation or archive.

## Setup

You need Node 20+ for the tooling. There is nothing to install.

```bash
npm run serve     # preview site/ at http://localhost:8000 (gzip + 404 page, like Pages)
npm run check     # every check CI runs, except external links
npm run bump      # re-stamp cache versions and sitemap dates
```

Use the preview server rather than opening files directly: the service worker and the
game's audio need `http://`.

## Where things go

| Path | What belongs there |
|---|---|
| `site/` | Only files the website serves. If a page doesn't reference it, it doesn't belong here. |
| `scripts/` | Tooling. No dependencies, Node built-ins only. |
| `docs/` | Documentation about the site (audits, decisions). |
| `archive/` | Retired files worth keeping for reference. Never deployed; nothing in `site/` may point here. |
| `.github/` | The Site workflow, Dependabot, templates, CODEOWNERS. |

`npm run check` fails if anything in `site/` links outside `site/`.

## Where the site lives

**This repository is the master copy.** A mirror of `site/` also lives in a Claude
Design project for visual review. The mirror never leads:

1. **Before starting work,** diff the Design copy against `site/`. If someone edited in
   Design since the last push, bring those edits into the repo first.
2. **Make changes in the repo,** commit, push, and wait for the Site workflow to deploy.
3. **After each push,** copy every changed file from `site/` into the Design project's
   `project/` folder, byte for byte (cache stamps included). Sync runs one way only.

The repo's `archive/` is mirrored the same way, to `project/archive/`. Tooling and
docs (`scripts/`, `docs/`, `.github/`, the root Markdown files) stay in the repo only.
The Design archive also holds old drafts and source uploads that are too large for
this repo, and the project keeps a `github.md` sync log; neither comes back here.

## Commits and deploys

Changes go **straight to `main`**; the team is small and works together on each change.
Use a branch and pull request when a change needs review first; the checks run on
every branch and pull request too.

Every push to `main` runs the **Site** workflow: the checks first, then, only if they
pass, the deploy of `site/` to GitHub Pages. A red check means nothing was published.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
`feat(team): …`, `fix: …`, `chore: …`, `docs: …`, `ci: …`. Add a line to
`CHANGELOG.md` for anything a visitor would notice.

### What the checks cover

- **Cache stamps:** one `?v=` stamp across every page, matching `VERSION` in `sw.js` and
  `var V` in `site-nav.js` / `site-footer.js`
- **Integrity:** every three.js `<script integrity>` hash matches the file
- **Local links:** every `href`, `src` and `srcset` in `site/` resolves to a real file
- **Text edition:** `site/text/` says what the rich pages say (`scripts/text-parity.mjs`)
- **Copy rules:** no patent language; no `href="#"` placeholders
- **External links:** lychee, in CI only (LinkedIn is excluded: it blocks automated checkers)

## Before every push: bump the cache version

Mobile browsers cache `grid-void.js`, `tron.css` and the rest hard. Every local asset
reference carries a `?v=YYYYMMDD-HHMM` stamp, and `npm run bump` re-stamps all of them,
plus the service worker's `VERSION` (which retires the previous offline cache). It also
moves each page's `<lastmod>` in `sitemap.xml` to today when that page's content changed
since the last commit. Pin a stamp with `node scripts/bump-cache.mjs 20260609-1200`.

Edits that only touch shared CSS or JS don't move a page's `lastmod`; adjust it by hand
if the change matters to search engines.

## Copy changes

Every rich page has a text-only twin in `site/text/`. Change both in the same commit.
`npm run parity` shows any drift. Intentional differences (layout labels, tables the
text edition writes out longhand) are listed in `scripts/text-parity.ignore`; if a new
difference is deliberate, run `npm run parity:baseline` and review the diff of that file.

Don't add patent language ("patent-pending" and the like) until an application is on
file; the checks fail on it. When one is filed, remove that rule from `scripts/check.mjs`.

## Images

- **Link-preview card** (`site/assets/img/og-flynn.png`): rendered from
  `scripts/social/og-card.html`. Re-render it whenever the hero copy changes (command in
  that file). Its URL carries the cache stamp, so LinkedIn and Slack pick up the new one.
- **App-install screenshots** (`site/assets/img/screenshot-*.webp`): plain captures of
  the home page at 1280×720 and 720×1280.
- **Team headshots** (`site/assets/img/team/`): 900×1125 portraits, JPEG + WebP.
- New photos: serve WebP with a JPEG fallback, set `width`/`height`, lazy-load anything
  below the fold.

## Fonts

Self-hosted from Fontsource under the SIL OFL 1.1 (licenses in `site/assets/fonts/`).
Share and Share Tech are declared with `size-adjust: 106%`. `Share Tech Mono` is declared
twice: unscaled for the nav, footer links and game HUD, and as `"Share Tech Mono Text"`
(scaled) for body-size labels. Orbitron is reserved for the large hero lines. Don't add
a font CDN back; the site makes no third-party requests.

## three.js

`site/assets/js/three.min.js` is a subset of three r149 holding only the classes the site
uses. If you use a new three.js class, add it to `scripts/three-subset.mjs`, rebuild with
the command in that file's header, then regenerate the integrity hash
(`openssl dgst -sha384 -binary site/assets/js/three.min.js | openssl base64 -A`) and
replace it in every `<script … three.min.js … integrity="sha384-…">` tag. The checks
catch a mismatch.

## The game

`site/assets/js/grid-void.js` holds the grid, the unlock triggers and the boot HUD. The
game is `site/assets/js/grid-game.js`, loaded only on first unlock. The two talk through
`window.__gridVoidCore` (shared scene, audio and state) and the hook table `G`, which the
game fills in when it loads. Asset paths resolve relative to grid-void.js's own URL, so
test the game from **both** `/` and `/pages/*`, and test a second page after the first
launch to confirm the cached copy is reused.
