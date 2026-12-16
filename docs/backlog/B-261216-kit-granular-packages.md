---
id: B-261216-kit-granular-packages
status: todo
requested: 2026-12-16
area: product
size: m
priority: 15
---

# Kit: keep Nextcloud optional, enforce that the four packages stay independent

Request R-2612160954-3da2. The maintainer asked whether every extension needs Nextcloud. Today the kit is one package
with subpath exports (`shell`, `theme`, `i18n`, `nextcloud`); an extension imports only what it uses, but nothing proves
the four stay independent.

## Done when

- A test or lint rule fails when one package imports another (`nextcloud` must not leak into `shell`, `theme` or
  `i18n`); shown by a failing run on a deliberate cross import.
- The README names the subpaths a non-Nextcloud extension needs, with a sample.
- The decision is recorded: split into separate packages only when versions must diverge (default: keep one package
  with subpaths).

## Progress

Not started.
