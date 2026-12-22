---
name: extension-kit
description: Use the shared extension-kit packages (shell, theme, i18n, nextcloud, release) in a browser extension instead of rewriting them. Use when an extension needs one page as pop-up, side panel, tab or window, a light/dark theme, English and Ukrainian texts, or Nextcloud WebDAV access.
---

# extension-kit

Five small TypeScript packages for browser extensions, installed as one dependency and imported by subpath. Each
takes its inputs as arguments (a browser object, a storage area, a fetch function); nothing is read from a global.

## When to use

- The extension has one app page that must open as pop-up, side panel, tab or window: `shell`.
- It needs system, light and dark themes with contrast-checked colours: `theme`.
- It shows texts in English and Ukrainian, with fallback to English, or must check its locale files: `i18n`.
- It lists, reads or creates files in a Nextcloud through the signed-in session: `nextcloud`.
- It checks a signed release (SHA-256 and Ed25519 over a zip), plans which old release files to delete, or reads the
  latest GitHub release and its assets: `release` (verify before `writeRelease` or before publishing).

## Steps

1. Install a release tag, never a branch: `pnpm add github:evocaslab/extension-kit#vX.Y.Z` (latest tag on the
   releases page). `vue` is an optional peer dependency, needed only for `useEscape` and `useStored`.
2. Import from the subpath: `@evocaslab/extension-kit/shell`, `/theme`, `/i18n`, `/nextcloud`, `/release`; the colour tokens
   are `@evocaslab/extension-kit/theme/tokens.css`.
3. Pass the browser object, storage area or fetch function in; do not reach for a global.
4. Test the app's locale files with `expectLocaleParity` from `i18n`.

## Rules

- The skill runs no scripts and fetches nothing.
- Do not copy kit code into the app; if a part is missing, say so rather than forking it.
- The packages do not import each other; use only the ones the extension needs.
- Details and signatures: the README and the sources in `packages/<name>/src`.
