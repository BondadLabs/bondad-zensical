---
name: zensical-upstream
description: Look up Zensical's own theme files (zensical-ui) and override one the right way. Use before changing any template, partial or layout in the bondad theme, before restyling something Zensical renders (nav, TOC, search, admonitions, code blocks, blog), and whenever you need to know what markup, classes or data-md-component hooks upstream produces.
---

# Working on top of Zensical's theme

Bondad **extends** Zensical's built-in theme (`extends: material` in
`mkdocs_theme.yml`). Everything we don't override is inherited and keeps
getting upstream fixes and features. Every file we do override is frozen at
the version we copied it from, and has to be ported by hand on each upgrade.
So: override as little as possible.

Upstream files are not stored in this repo. The pinned version in `uv.lock`
is the baseline; `scripts/upstream.py` downloads any zensical-ui wheel from
PyPI into `.tool-cache/upstream/` and reads it from there.

```sh
U=.claude/skills/zensical-upstream/scripts/upstream.py
python3 $U versions                     # pinned vs latest
python3 $U overrides                    # what we override, and from which version
python3 $U show partials/toc.html       # upstream file at the pinned version
python3 $U show base.html --ui 0.0.41   # …or at any version (z0.1.5 = zensical 0.1.5)
python3 $U hooks                        # data-md-component hooks the JS needs
python3 $U search-css                   # the search dialog's own CSS
python3 $U css '\.md-top\b'              # upstream rules for a selector, with @media
python3 $U css 'md-progress' --decl     # …or rules whose declarations match
```

`css` reads the minified `main` and `palette` stylesheets of the variant
the pages load (`modern`; `--variant classic` for the other), prints one
rule per line with its `@media`/`@supports` context, and shortens inline
SVG icons to `url(data:…)`. Use it to find which upstream rule (and
specificity, e.g. `[dir=ltr] …`) you're up against instead of grepping
the bundle.

The installed copy is also at
`.venv/lib/python3.*/site-packages/zensical_ui/templates/` after `uv sync`.

## The ladder: take the first step that works

1. **CSS only** on the markup Zensical already renders, in
   `assets/stylesheets/bondad.css`. Look at the real DOM first (build the
   demo and inspect it, or `show` the partial). Most of the design is this.
2. **Zensical features and front matter.** Check whether a feature flag
   already produces the structure (`navigation.tabs`,
   `navigation.sections`, `navigation.indexes`, `navigation.path`,
   `toc.follow`, `content.code.copy` …) or a page setting does (`hide:`,
   `template:`). Document any feature the design relies on in the README.
3. **Override a block** in `main.html` (`fonts`, `styles`, `scripts`,
   `extrahead`, `announce` …) when you only need to add to a page, with
   `{{ super() }}` to keep upstream's content.
4. **Override the one partial** that has to change, at the **same path**
   as upstream (`partials/footer.html`, not a new
   `partials/bondad/footer.html`):
   - start from `python3 $U show <path>` at the pinned version, unchanged
   - add this header as the file's first lines:
     ```jinja
     {#-
       Based on zensical-ui 0.0.44: partials/footer.html
       Changed: <one line per deliberate change, so the next upgrade can
       re-apply them to the new upstream version>
     -#}
     ```
   - keep every `data-md-component`, `data-md-*` attribute, `id` and
     `md-*` class the upstream JS or CSS uses (`python3 $U hooks`)
   - change only what the design needs; keep upstream's structure,
     includes and feature checks so new features still arrive
5. **A new template** only for a page type upstream doesn't have
   (`about.html`). It extends `main.html` and overrides as few blocks as
   possible.

Never copy upstream files "just in case", never rebuild a component that
upstream already renders, and never add a parallel file next to an upstream
one. If a change seems to need a rewrite, stop and explain the trade-off to
the user first.

## Things that bite

- **Instant navigation** (`navigation.instant`) swaps only some elements on
  page change: `[data-md-component=container]`, `announce`,
  `header-topic`, `outdated`, `logo`, `skip`, and `tabs` only with
  `navigation.tabs.sticky`. The header is not swapped. Anything in it that
  depends on the page needs one of those hooks or a `document$`
  subscription.
- **Scripts run once.** Per-page behaviour subscribes to `window.document$`
  (Zensical's page observable); event listeners are delegated from
  `document`.
- **The search dialog** is rendered by JS into an open shadow root on a
  `<div>` appended to `<body>`. Page CSS doesn't reach it; styles are added
  to the shadow root by script. Its class names are minified **and change
  between releases** (`.o` became `.i` from 0.0.41 to 0.0.44). Target its
  stable structure only: `dialog`, `input[role=combobox]`,
  `[role=listbox]`, `[role=option]`, `[aria-selected=true]`, `h2`, `menu`,
  `mark`, `[aria-label=…]`. Never a minified class.
- **Templates are rendered by MiniJinja**, not Python's Jinja2. Check a
  filter exists before using it: `round` takes no method, there's no
  `wordcount`; `split`, `striptags`, `trim`, `join`, `lower`, slices and
  `//` work. Output of `split` loses markup safety; use `| safe` on HTML.
- **Custom schemes inherit nothing** from `default` / `slate`; every
  variable a component needs comes from section 3 of `bondad.css`.
