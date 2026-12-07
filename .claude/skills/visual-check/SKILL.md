---
name: visual-check
description: Audit the bondad demo site across pages, widths, both schemes and the navigation feature profiles (contrast, touch targets, fonts, Zensical hooks, JS errors), measure elements as text with measure.mjs, and take screenshots only when needed (opt-in, or clipped to one element). Use after any change to the theme's templates, CSS or JS, before committing a component, when comparing against the design files, and as the last step of a Zensical upgrade.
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
`--schemes light,dark`, `--out DIR` (default `.tool-cache/visual-check/`),
`--site PATH`, `--verbose`. Output is quiet: failing runs (with up to
three reasons each), then one totals line; `--verbose` prints every run
and every contrast failure and small target. No screenshots by default:
the text report is enough for the audit, and images are expensive to
look at. Add `--clip SELECTOR` for just one element
(`--clip .md-footer`), `--shots` for the first screen, or `--full` for
the whole page (once per component, before committing). It serves
`site/` itself on a free port and drives the installed Google Chrome; no
browser download.

All tool output goes to `.tool-cache/` (git-ignored), not `.cache/`:
`zensical build --clean` wipes `.cache/`.

## What changed, as numbers: `--diff`

```sh
node .claude/skills/visual-check/scripts/check.mjs --diff --pages notes/ --widths 1280,390
```

`--diff` builds the last commit (or `--diff REF`) into
`.tool-cache/baseline/<sha>/` once, screenshots both sites with animations
off, and prints one line per run that changed: changed-pixel percentage
and bounding box. Each changed run also gets `<name>.diff.png`, just the
changed box, before above after. Look at those, not whole pages, and
only where the change wasn't expected. `--full` compares whole pages;
`--base DIR` compares against any built site.

## Measuring without screenshots

`scripts/measure.mjs` prints position, size and computed styles as text.
Use it first; it answers most layout questions for far fewer tokens than
an image.

```sh
node .claude/skills/visual-check/scripts/measure.mjs notes/basics/typography/ \
  ".md-path" ".md-content__inner > h1" ".md-nav__link--active|::before" \
  --width 1280 --scheme dark --props margin,padding,max-width
```

`SELECTOR|::before` measures a pseudo-element; `--all` lists every match;
`--scroll SEL` and `--click SEL` set the page up first (TOC tracking, the
drawer, an annotation). It serves `site/` itself; build first.

## Behaviour without screenshots: `interact.mjs`

`scripts/interact.mjs` loads a page, runs steps in order and prints one
line each. Use it for theme switching, the drawer, search, tabs,
annotations and instant navigation.

```sh
node .claude/skills/visual-check/scripts/interact.mjs notes/ \
  "click:.bondad-scheme__option >> text=Dark" "attr:body@data-md-color-scheme" \
  "click:.md-tabs__item:last-child a" wait:600 "eval:location.pathname" \
  "expect:.bondad-scheme__option >> text=Dark@aria-pressed=true" \
  "press:Meta+k" "type:[role=combobox]|scheme" "count:[role=option]"
```

Steps: `click:SEL`, `press:KEY`, `type:SEL|TEXT`, `goto:PATH`, `wait:MS`,
`text:SEL`, `count:SEL`, `attr:SEL@NAME`, `style:SEL@PROP`, `eval:JS`,
`expect:SEL` (visible), `expect-not:SEL`, `expect:SEL@NAME=VALUE`,
`shot:SEL`. Selectors are Playwright's (CSS plus `>> text=…`,
`>> nth=N`) and reach into the search dialog's shadow root. Exits 1 if
an expect failed or the page threw.

## Feature profiles

The theme must work with any combination of Zensical's navigation
features, not only the design's. `scripts/profiles.py` builds the demo
once per profile, swapping only the layout flags (tabs, sticky tabs,
sections, indexes, path, expand, prune, toc.follow / toc.integrate,
footer links, back-to-top):

```sh
P=.claude/skills/visual-check/scripts/profiles.py
python3 $P list                       # reference, tabs, minimal, integrate, expand, prune, extras
python3 $P build                      # all, into .tool-cache/profiles/<name>/site/
python3 $P check                      # build + audit all: one line per profile
python3 $P check reference tabs -- --pages notes/ --widths 1280,390
python3 $P serve                      # http://127.0.0.1:8931/<name>/site/ for the user
```

Anything after `--` goes to check.mjs (add `--clip …` or `--shots` there
for screenshots, saved in `.tool-cache/visual-check/<profile>/`).

`reference` is what the design files show and what Bondad-KB uses; the demo's
own `zensical.toml` uses the same flags, so a plain `zensical build` is the
reference profile.

Which profiles to check depends on what the change touches. The flags
don't only change the nav: they move the header (sticky tabs live inside
it), change the page grid (`toc.integrate` drops the right column) and add
footer links.

| The change styles… | Check |
|---|---|
| content inside the page: typography, admonitions, code, tables, blog rows and posts, About, 404, colours and tokens | the reference profile only |
| the header, tabs, sidebars, TOC, breadcrumb, footer, frame or column widths: anything touching `.md-header`, `.md-tabs`, `.md-nav`, `.md-sidebar`, `.md-main__inner`, `.md-content`, `.md-footer`, `.md-path`, `.md-top` | every profile |

Compare the reference profile against the design files; the others only need
to work and look intentional, not match pixels. When unsure, build them
all: it takes seconds. When the user wants to look too, run `serve` in the
background and give them the URLs.

## What it checks

| Check | Fails when |
|---|---|
| Font | JetBrains Mono isn't loaded (screenshots would use another mono) |
| Contrast | text under 4.5:1, or 3:1 for large text, against the composited background |
| Hooks | a `data-md-component` the Zensical JS needs is missing |
| Errors | console errors or uncaught exceptions |
| Targets (warning) | links, buttons and controls under 44×44px; inline links in running text are exempt. Nav-list links (`.md-nav__link`) are 32px by decision (AGENTS.md, Standards), so their warnings are expected |

It writes `report.json` with the details (element, text, ratio, colour)
and exits 1 on any failure.
Fix contrast failures in the scheme tokens or the component, not by
excluding elements from the check.

## What it can't check

Look at the screenshots yourself, but measure first (`measure.mjs`) and
take them clipped to what changed. Open them with the Read tool and compare
them with the design. For the 0.2 redesign, the references are the canvas
files in `design/blog-redesign/` (local only, never committed); their inline
styles and each file's `renderVals()` hold the exact values. Check layout,
spacing, sizes, colours, and the states the script can't see: hover,
focus rings, the open search dialog, the phone drawer, the scheme toggle.
For interactive states use `interact.mjs` (`shot:SEL` for a picture);
write a Playwright snippet only for what its steps can't do.

The standard matrix for a release: blog index, a post, About, both docs
pages, search open and the 404, in light and dark, at 1280px and 390px
(and about 1000px for docs pages).
