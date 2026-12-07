---
date:
  created: 2026-10-24
  updated: 2026-11-03
authors: [jane]
categories: [Setup, Guides]
tags: [setup, upgrade]
links:
  - notes/components/code.md
  - notes/basics/admonitions.md
---

# Moving an existing site to bondad

A post with two categories, an updated date and related links, which show
in the sidebar of the post page.

<!-- more -->

## Install first

```bash
uv add bondad-zensical
uv run zensical build --clean
```

!!! warning
    `--clean` deletes the `site/` folder before building.

## Then switch the theme

```bash
sed -i '' 's/name = "material"/name = "bondad"/' zensical.toml
```

Remove your own palette, fonts and `extra_css` once the build looks right.
