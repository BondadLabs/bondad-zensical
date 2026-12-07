---
name: visual-check
description: Screenshot the bondad demo site across pages, widths and both schemes, and audit contrast, touch targets, fonts, Zensical hooks and JS errors. Use after any change to the theme's templates, CSS or JS, before committing a component, when comparing against the design files, and as the last step of a Zensical upgrade.
---

# Visual check

`scripts/check.mjs` builds nothing itself: build first, then check.

```sh
uv run zensical build --clean
npm install --prefix .claude/skills/visual-check/scripts   # once
node .claude/skills/visual-check/scripts/check.mjs
```

Options: `--pages blog/,notes/` (paths under the site root; `""` is the
home page, `404.html` the 404), `--widths 1280,1000,390`,
`--schemes light,dark`, `--out DIR` (default `.cache/visual-check/`),
`--no-shots` (checks only). It serves `site/` itself on a free port and
drives the installed Google Chrome; no browser download.

## What it checks

| Check | Fails when |
|---|---|
| Font | JetBrains Mono isn't loaded (screenshots would use another mono) |
| Contrast | text under 4.5:1, or 3:1 for large text, against the composited background |
| Hooks | a `data-md-component` the Zensical JS needs is missing |
| Errors | console errors or uncaught exceptions |
| Targets (warning) | links, buttons and controls under 44×44px; inline links in running text are exempt |

It prints one line per page × width × scheme, writes `report.json` with
the details (element, text, ratio, colour), and exits 1 on any failure.
Fix contrast failures in the scheme tokens or the component, not by
excluding elements from the check.

## What it can't check

Look at the screenshots yourself. Open them with the Read tool and compare
them with the design. For the 0.2 redesign, the references are the canvas
files in `design/blog-redesign/` (local only, never committed); their inline
styles and each file's `renderVals()` hold the exact values. Check layout,
spacing, sizes, colours, and the states the script can't see: hover,
focus rings, the open search dialog, the phone drawer, the scheme toggle.
For interactive states, write a short Playwright snippet next to
`check.mjs` in the scratchpad rather than in the repo.

The standard matrix for a release: blog index, a post, About, both docs
pages, search open and the 404, in light and dark, at 1280px and 390px
(and about 1000px for docs pages).
