# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

`bondad-zensical` is a theme for [Zensical](https://zensical.org/): a
Python package (`src/bondad_zensical/`) registered under the
`mkdocs.themes` entry point as `bondad`. The repo root is also the theme's
demo site (`zensical.toml`, `docs/`), which shows every part of the design
in both colour schemes.

```sh
uv sync                              # install (Zensical is pinned exactly)
uv run zensical serve                # demo site with live reload
uv run zensical build --clean        # must finish with no issues
uv build                             # wheel
```

## The rule: extend Zensical, don't rebuild it

The theme sits on top of Zensical's built-in theme (`extends: material`)
and inherits every template, stylesheet and script it doesn't override. Any
file we override no longer gets upstream fixes or features and must be
ported by hand on every upgrade, and Zensical releases about weekly.

So change things in this order, taking the first step that works:

1. CSS on the markup Zensical already renders
2. a Zensical feature flag or front-matter setting that produces it
3. a block override in `main.html`
4. an override of the single upstream partial that must change, at the
   same path, starting from the pinned upstream copy, with a
   `Based on zensical-ui <version>: <path>` / `Changed: …` header
5. a new template, only for a page type upstream doesn't have

Don't rebuild something upstream renders, don't add parallel files beside
upstream ones (`partials/bondad/footer.html` next to `partials/footer.html`),
and don't hide upstream markup to replace it with your own. If the design
seems to need any of that, explain the trade-off to the user before writing
it. The [zensical-upstream](.claude/skills/zensical-upstream/SKILL.md) skill
has the details, the pitfalls (instant navigation, the search dialog's
shadow root, MiniJinja) and the tool that shows upstream files at any
version. Upstream files are never stored in this repo.

## Layout

```
src/bondad_zensical/
  mkdocs_theme.yml        extends: material; default palette, fonts, logo
  main.html               entry point: fonts, styles and scripts blocks
  partials/…              overrides of upstream partials, same paths
  assets/stylesheets/bondad.css
  assets/javascripts/     only behaviour upstream doesn't have
  assets/images/          favicon and logo
zensical.toml, docs/      demo site
.claude/skills/           zensical-upstream, upgrade-zensical, visual-check
```

`bondad.css` is organised in numbered sections: 1 scheme tokens
(`--bondad-*`, one block per scheme), 2 light/dark mode rules, 3 the mapping
onto every Zensical variable, then components. New colours become tokens in
section 1 for every scheme, never literals in a component rule. A new
scheme is one token block named `bondad-<name>-light|dark` (see README,
"Adding a scheme").

## Standards

- **Contrast:** text at least 4.5:1, large text and UI at least 3:1,
  measured on the composited background, in every scheme. Light-mode tints
  stay at 8% or below for this reason (see the README's Contrast section).
- **Touch targets** at least 44×44px for buttons, icon buttons, tabs and
  standalone links. The exception is dense navigation lists: the section
  nav, "On this page" and Zensical's drawer keep 32px rows at every width
  and on touch screens. 44px made them too loose (decided after comparing
  both on a phone and a tablet), so the visual check's small-target
  warnings for `.md-nav__link` are expected.
- **Keyboard focus** always visible; animation stops under
  `prefers-reduced-motion`.
- **Fonts:** JetBrains Mono for text and code.
- **Scope** colour rules to the Bondad schemes
  (`[data-md-color-scheme^="bondad-"]`) so a site palette isn't recoloured.
- **Verify in a browser.** After any template, CSS or JS change, build and
  run the [visual-check](.claude/skills/visual-check/SKILL.md) skill, in
  both schemes, at desktop and phone widths, and look at the result
  (see "Working economically" for how to do that cheaply).
- **Upgrades** of Zensical follow the
  [upgrade-zensical](.claude/skills/upgrade-zensical/SKILL.md) skill.
- **README:** every option, required feature flag and front-matter field
  the theme reads is documented there. Breaking changes bump the minor
  version (0.x) and get a "what changed" section.

## Working economically

Context is re-read on every step, and images cost far more than text, so:

- **Measure before you look.** Answer layout questions (alignment, widths,
  padding, which rule won) with
  `node .claude/skills/visual-check/scripts/measure.mjs PAGE SELECTOR...`.
  Take a screenshot only once the numbers look right.
- **Script behaviour, don't photograph it.** Check clicks, toggles,
  search and navigation with `interact.mjs PAGE STEP...`, which prints
  one line per step.
- **Diff instead of re-reviewing.** `check.mjs --diff` compares against
  the last commit and lists only the runs whose pixels changed, with a
  crop of the changed box. Look at those crops, not every page.
- **Screenshot small.** Crop to the element that changed. Take full-page
  shots once per component, before committing, to review the whole page.
- **Batch edits.** Make several CSS changes, then build and check once.
- **Audit profiles once per component.** `profiles.py check` builds and
  audits all of them in one line each; run it before the commit, not
  after every tweak.
- **Don't dump files.** Use `upstream.py show` for upstream templates,
  `upstream.py css SELECTOR` for the upstream rules you're overriding, and
  search the design files for the part you need; never print whole
  bundles, stylesheets or design files.
- **Keep tool output in `.tool-cache/`.** `zensical build --clean` wipes
  `.cache/`.
- **Ask when feedback is ambiguous.** Ask which width, scheme or element
  is meant before rebuilding anything.
- **One component per chat.** When a component is committed and the
  context is long, write a hand-off note (`HANDOFF-*.md`, git-excluded) so
  a fresh chat can continue.

## Git

- Commit each component as soon as it's finished and verified, one commit
  per component, not one large commit at the end. Stage only that
  component's files.
- Never commit `HANDOFF*.md`, `design/` or `_original/`: they're local
  working files (listed in `.git/info/exclude`).
- Ask before pushing, tagging or opening a pull request.
