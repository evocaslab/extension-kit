# Architecture

extension-kit is one npm-style package at the repository root (`@evocaslab/extension-kit`) whose subpath exports point
at one source folder per package. It ships TypeScript source; the consumer's bundler compiles it.

Reviewed against the code on 2026-12-25.

| Package | Folder | Role | Needs from the app |
| --- | --- | --- | --- |
| `shell` | `packages/shell/src` | one app page as pop-up, side panel, tab or window; stored values; self-update | a browser object, a storage area |
| `theme` | `packages/theme/src` | system, light and dark themes; colour tokens as CSS and data; contrast check | the root element, a media query, a storage area and key, an event target |
| `i18n` | `packages/i18n/src` | English and Ukrainian translator with fallback; locale parity check | the app's own message catalogues |
| `nextcloud` | `packages/nextcloud/src` | WebDAV and OCS through the signed-in session | a fetch function, the page's session |
| `update` | `packages/update/src` | finds a signed release, installs it into the extension's own folder, daily check | a browser object, its id, public key, reload function and storage names; the store client |

## Boundaries

- The packages do not import each other, except `update`: it uses `nextcloud` and the folder writer of `shell`
  ([decision](docs/decisions/D-261225-update-builds-on-the-parts.md)). A test may import across packages.
- The signed release check is the store client's alone (`@evocaslab/extension-store-client`); the kit holds no other.
- No hidden globals: every outside thing (browser object, storage, fetch, clock) is an argument.
- No app names, app strings or storage keys inside the kit.
- Two optional peer dependencies: `vue`, used by `useEscape` and `useStored`, and the store client, used by `update`.

## Flow of a release

Set `version` in `package.json`, land it through the `check` workflow, push an annotated tag `vX.Y.Z`; the `release`
workflow checks the tag equals the version and creates a GitHub release. Consumers pin the tag.

## User stories

The goals each package serves, with their status and tests, are in [docs/user-stories.md](docs/user-stories.md).
