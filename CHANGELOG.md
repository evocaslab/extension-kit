# Changelog

All notable changes are listed here; versions follow [SemVer](https://semver.org/) (a breaking change is a minor bump
while `0.x`).

## [Unreleased]

**Migration**: import `useEscape`, `useStored`, `syncStored` and their types `KeyTarget`, `Stored` and `StoredOptions`
from `@evocaslab/extension-kit/shell/vue` instead of `@evocaslab/extension-kit/shell`.

### Documentation: a shorter README

- `README.md` is a front page; the package table and usage notes are in `docs/usage.md`, the plain-words text in
  `WHY.md`, the needs table in `docs/needs.md`.

### Documentation: why extension-kit exists

- `WHY.md`: explain why `extension-kit` exists, compare it with existing tools and link it from `README.md`.

### Fixed: `shell` without Vue

- `@evocaslab/extension-kit/shell` bundles in an extension that does not install `vue`. The parts that need Vue moved to
  `@evocaslab/extension-kit/shell/vue`.

### Fixed: bugs found by a code hunt

- `install`: a marker named `.` or `..` let `replace-folder.sh` empty a folder it had not made; those names and names
  with `*`, `?`, `[` or a backslash are now refused.
- `nextcloud`: a malformed character reference no longer throws or prints a function; two listing changes made at once
  are both kept; only `http:` may be used instead of `https:` for this computer; `withExtension` also finds files when
  the extension is given in capitals (`.DOCX`).
- `shell`: after `stop`, `syncStored`/`useStored` take no late load and save no further change, and `start` works again;
  a failed file write of an update releases the file.
- `update`: a server address that ends in a bare `?` or `#` is refused.
- `i18n`: a placeholder such as `{toString}` stays as written.

### Changed: smaller install

- The installed package no longer carries the kit's own tests: 45% less to unpack, with the same code and exports.

## [0.7.2] - 2026-12-26

### Fixed: stored values

- `shell`: `useStored`/`syncStored` no longer write one value again and again, or lose what was typed, when the storage
  tells of a write late. A change taken over from another page is not written back.

## [0.7.1] - 2026-12-26

### Changed: store client

- `update` accepts the store client 0.2 as well as 0.1; the kit is tested with 0.2.0.

## [0.7.0] - 2026-12-26

### Added: install script

- `install/replace-folder.sh`: the folder-replacing part of an app's install script (new, empty or marked folder only;
  a former marker; `--check` before a long build).

## [0.6.0] - 2026-12-26

**Migration**: `NextcloudKey` has two new keys (`error.createFolder`, `error.delete`, worded in `nextcloudEn` and
`nextcloudUk`).

### Added: Nextcloud folders

- `nextcloud`: `createFolder`, `deleteFile` and `readFileIfExists`.
- `nextcloud`: `listFiles` works without `DOMParser`, so in a service worker too.

## [0.5.0] - 2026-12-26

**Migration**: `UpdateErrorCode` has a new code, `redirected`, and `NextcloudKey` three new keys (`error.redirected`,
`error.redirectedSave`, `error.redirectedUnknown`, worded in `nextcloudEn` and `nextcloudUk`).

### Security

- `nextcloud`, `update`: requests with credentials or content stay on the server they were made for. All apps should
  update.
- `nextcloud`: `fetchPrivately`, the same for an app's own requests.

### Changed: self-update

- `update`: an install that stops while writing (`write_failed`) keeps the chosen folder, so that running it again goes
  on there without asking. A folder that is gone or is not the extension's is still forgotten.
- `update`: `too_large` of a download carries a `detail` that names the limit.

## [0.4.0] - 2026-12-26

**Migration**: an app that imported `@evocaslab/extension-kit/release` uses `@evocaslab/extension-store-client` instead.

### Added: logo

- A logo (a letter mark in its own colour), favicon and icon files, built from `brand/brand.yaml`.

### Added: self-update

- `update`: `@evocaslab/extension-kit/update` updates an unpacked extension from a signed release in a Nextcloud folder,
  at a base address or in chosen files (`createUpdater`), and looks for one once a day (`createDailyCheck`). Failures
  are an `UpdateError` with a stable code. It needs `@evocaslab/extension-store-client`, a new optional peer dependency.

### Removed: release module

- The unused `release` module is removed. The release check to use is the store client's
  (`@evocaslab/extension-store-client`).

### Changed: GitHub release notes

- A GitHub release now carries the version's `CHANGELOG.md` section instead of generated notes.

### Documentation: plain-words README

- `README.md`: add an `In plain words` section explaining what the kit does in everyday terms.

### Fixed: reading a hostile server answer

- `nextcloud`: reading the server's reason from a refused request takes linear time, also on a hostile body.

## [0.3.0] - 2026-12-18

### Added: modal dialogs

- `shell`: `openModal(dialog, safeAnswer)` shows a native `<dialog>` as a modal, puts the focus on the answer that
  changes nothing and returns a function that closes it and gives the focus back.

### Documentation

- `TRADEMARKS.md` (name and logo are not licensed), `CONTRIBUTING.md` (DCO sign-off), REUSE metadata (documentation is
  CC BY 4.0) and a docs site at <https://docs.evocaslab.com/extension-kit/>.

## [0.2.0] - 2026-12-17

### Changed

- `nextcloud`: `createFile` takes `options.overwrite` (default off: the `If-None-Match: *` header stays). A name clash
  (412) is its own error, `error.exists` (English and Ukrainian wording), instead of `error.save` with `why.412`.
  Migration: an app that told a clash by the reason inside `error.save` now checks `error.exists`; add the key to
  any own dictionary.

### Tests

- A test that fails when one package's sources import another; the README names the subpaths a non-Nextcloud
  extension needs and records the decision to keep one package with subpaths.

## [0.1.1] - 2026-12-16

### Fixed

- The `files` list left the sources out of a git install; the whole `packages` folder is shipped now. Use 0.1.1:
  0.1.0 installs without the packages.

## [0.1.0] - 2026-12-16

First release: four app-neutral packages, installable by git tag.

### Added

- `shell`: one app page as pop-up, side panel, tab or window (`createShell`), `useEscape`, `useStored`, `writeRelease`.
- `theme`: system, light and dark, contrast-checked colour tokens (`tokens.css`).
- `i18n`: English and Ukrainian, fallback to English, `expectLocaleParity` for an app's own locale files.
- `nextcloud`: WebDAV and OCS through the signed-in session and request token, folder listing, worded errors.
