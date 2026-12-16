# Architecture

extension-kit is one npm-style package at the repository root (`@evocaslab/extension-kit`) whose subpath exports point
at four source folders. It ships TypeScript source; the consumer's bundler compiles it.

| Package | Folder | Role | Needs from the app |
| --- | --- | --- | --- |
| `shell` | `packages/shell/src` | one app page as pop-up, side panel, tab or window; stored values; self-update | a browser object, a storage area |
| `theme` | `packages/theme/src` | system, light and dark themes; colour tokens as CSS and data; contrast check | nothing |
| `i18n` | `packages/i18n/src` | English and Ukrainian translator with fallback; locale parity check | the app's own message catalogues |
| `nextcloud` | `packages/nextcloud/src` | WebDAV and OCS through the signed-in session | a fetch function, the page's session |

## Boundaries

- The four packages do not import each other. A test may import across packages.
- No hidden globals: every outside thing (browser object, storage, fetch, clock) is an argument.
- No app names, app strings or storage keys inside the kit.
- Only `vue` is a peer dependency, optional, used by `useEscape` and `useStored`.

## Flow of a release

Set `version` in `package.json`, land it through the `check` workflow, push an annotated tag `vX.Y.Z`; the `release`
workflow checks the tag equals the version and creates a GitHub release. Consumers pin the tag.

## User stories

Status: `built` means each Given/When/Then line is covered by a test beside the code.

| Id | Goal | Actor | Status |
| --- | --- | --- | --- |
| US-1 | open the same app page as pop-up, side panel, tab or window | extension developer | built (`packages/shell/src/shell.test.ts`) |
| US-2 | keep a value in storage and share it between pages | extension developer | built (`packages/shell/src`) |
| US-3 | update an unpacked extension folder from a release | extension developer | built (`packages/shell/src/release.test.ts`) |
| US-4 | follow the system theme, or force light or dark, with readable text | extension user | built (`packages/theme/src`) |
| US-5 | read the extension in English or Ukrainian, with English as fallback | extension user | built (`packages/i18n/src`) |
| US-6 | fail a test when a locale file misses a key or a placeholder | extension developer | built (`packages/i18n/src`) |
| US-7 | list, read and create files in a Nextcloud folder without a password prompt | extension user | built (`packages/nextcloud/src`) |

Not stories (yet): other languages, other cloud services, a built (compiled) distribution.
