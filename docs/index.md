# demo

A [Zensical](https://zensical.org/) theme: one framed, monospace column
for a blog, a set of notes and an about page, in a dark scheme
(`bondad-dark`) and a light one (`bondad-light`).

This site is the theme's demo. Flip the scheme with the toggle in the
header to check both.

## Enable it

```toml
[project.theme]
name = "bondad"
```

The theme brings its own palette, fonts, favicon and logo. Set any of them
in `[project.theme]` to override the default. The README lists the
navigation features the design is built around.

## What's where

| Section | Shows |
|---------|-------|
| [Blog](blog/index.md) | The post index, posts, categories, tags, read time, a pinned post, a draft (under `serve` only), pagination and the archive |
| [Notes](notes/index.md) | The docs layout, with every Markdown element: [typography](notes/basics/typography.md), [admonitions](notes/basics/admonitions.md), [code](notes/components/code.md) and [diagrams](notes/components/diagrams.md) |
