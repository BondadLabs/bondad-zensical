# Code

## Python

```python title="contrast.py" linenums="1" hl_lines="7 8"
from dataclasses import dataclass


@dataclass
class Scheme:
    name: str
    target: float = 4.5  # (1)!
    measured: float = 4.5

    def passes(self, margin: float = 1.0) -> bool:
        """Return True if the measured contrast meets the target."""
        return self.measured / self.target >= margin
```

1.  Annotations render as a numbered marker; click it to open this note.

## Shell

```bash
# Build the site and publish it
uv run zensical build --clean
rsync -a site/ ~/public_html/ && echo "published: $(date -Iseconds)"
```

## YAML

```yaml
name: docs
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v6
      - run: uv run zensical build --clean
```

## Go

```go
package main

import "fmt"

func main() {
	for i := 0; i < 3; i++ {
		fmt.Printf("attempt %d\n", i)
	}
}
```

## Rust

```rust
fn main() {
    let schemes = vec!["light", "dark", "system"];
    let count: usize = schemes.iter().filter(|s| **s != "system").count();
    println!("{count} fixed schemes");
}
```

## Tabs

=== "pip"

    ```bash
    pip install bondad-zensical
    ```

=== "uv"

    ```bash
    uv add bondad-zensical
    ```

=== "Plain text"

    Tabs can hold any content, not only code.
