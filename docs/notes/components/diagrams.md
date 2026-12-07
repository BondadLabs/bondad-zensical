# Diagrams

Mermaid diagrams pick up the scheme colours: coral node borders, muted edges.

## Flowchart

```mermaid
graph LR
  A[Request] --> B{Cached?}
  B -- yes --> C[Serve from cache]
  B -- no --> D[Render page]
  D --> E[(Store)]
  E --> C
```

## Sequence

```mermaid
sequenceDiagram
  autonumber
  participant U as Reader
  participant B as Browser
  participant S as Site
  U->>B: Click a link
  B->>S: Fetch the page
  S-->>B: HTML
  Note over B,S: Instant navigation swaps the content
  B-->>U: Page shown
```
