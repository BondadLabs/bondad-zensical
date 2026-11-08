---
date:
  created: 2026-10-12
authors: [jane]
categories: [Setup]
tags: [config, schemes]
---

# Choosing a scheme with `palette`

The theme sets its own `palette`, so most sites never touch it. Set
one only to pin a single scheme.

<!-- more -->

```toml
[project.theme]
# One entry: no light/dark switch
palette = { scheme = "bondad-dark" }
```

With a single scheme, the header and footer leave out the switch.
