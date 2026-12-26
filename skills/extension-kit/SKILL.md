---
name: extension-kit
description: Use the shared extension-kit packages (shell, theme, i18n, nextcloud, update) in a browser extension instead of rewriting them. Use when an extension needs one page as pop-up, side panel, tab or window, a light/dark theme, English and Ukrainian texts, Nextcloud WebDAV access, or self-update of an unpacked install.
---

# extension-kit

Five small TypeScript packages for browser extensions, installed as one dependency and imported by subpath. Each
takes its inputs as arguments (a browser object, a storage area, a fetch function); nothing is read from a global.

## When to use

- The extension has one app page that must open as pop-up, side panel, tab or window: `shell`.
- It needs system, light and dark themes with contrast-checked colours: `theme`.
- It shows texts in English and Ukrainian, with fallback to English, or must check its locale files: `i18n`.
- It lists, reads or creates files in a Nextcloud through the signed-in session: `nextcloud`.
- It is loaded unpacked and must update itself from a signed release (Nextcloud folder, base address or chosen files):
  `update`. Do not call `writeRelease` with files that were not checked.

## Steps

1. Install a release tag, never a branch: `pnpm add github:evocaslab/extension-kit#vX.Y.Z` (latest tag on the
   releases page). An extension that imports `shell` also needs `vue` installed, even when it does not use Vue;
   `@evocaslab/extension-store-client` is needed only for `update`.
2. Import from the subpath: `@evocaslab/extension-kit/shell`, `/theme`, `/i18n`, `/nextcloud`, `/update`; the colour tokens
   are `@evocaslab/extension-kit/theme/tokens.css`.
3. Pass the browser object, storage area or fetch function in; do not reach for a global.
4. Test the app's locale files with `expectLocaleParity` from `i18n`.

## Rules

- The skill runs no scripts and fetches nothing.
- Do not copy kit code into the app; if a part is missing, say so rather than forking it.
- Only `update` builds on other packages; use only the ones the extension needs.
- Details and signatures: the README and the sources in `packages/<name>/src`.
