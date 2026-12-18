# archive/

Retired files kept for reference. Nothing here is deployed, and nothing in `site/`
may link here (`npm run check` enforces it).

| File | Why it's here |
|---|---|
| `assets/audio/sfx/fire-z-missiles-2.mp3` | Earlier missile-launch sample. The game uses `fire-z-missiles-3.mp3` (a trimmed single launch); this two-launch take is no longer referenced. Archived Dec 2026. |

## In the Design project only

The Design project's `archive/` holds this folder plus two more that are too large
for the repo (about 33 MB). Neither is linked from the site.

| Folder | What's in it |
|---|---|
| `legacy_files/` | Earlier page drafts and backups, layout explorations, social animation sources, review screenshots, and older notes (the mid-2026 changelog, remediation plan, audit, tech-debt log and messaging gap analysis). |
| `uploads/` | Source material shared during design: PDFs, logos, photos, raw music and sound effects, pasted reference images, and the Flynn deployment one-pager drafts. |

Two drafts (`legacy_files/validation.pre-animation.html` and
`legacy_files/Two Birds One Stone.html`) had their `../` paths deepened to `../../`
when they moved, so they still load the live site's styles and images. Nothing else
was changed.
