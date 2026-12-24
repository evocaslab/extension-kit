# Changelog

All notable changes are listed here; versions follow [SemVer](https://semver.org/) (a breaking change is a minor bump
while `0.x`).

## [Unreleased]

### Added: logo

- A logo (a letter mark in its own colour), favicon and icon files, built from `brand/brand.yaml`.

### Added: release package

- `release`: `@evocaslab/extension-kit/release` verifies a signed release (`parseReleaseMeta`, `verifyRelease`: SHA-256
  and Ed25519 by Web Crypto), plans retention of `<package>-<semver>.zip` and `.zip.sig` pairs (`planRetention`) and reads
  GitHub Releases through an injected `fetch` (`latestRelease`, `downloadAsset`).

### Changed: GitHub release notes

- A GitHub release now carries the version's `CHANGELOG.md` section instead of generated notes.

### Documentation: plain-words README

- `README.md`: add an `In plain words` section explaining what the kit does in everyday terms.

### Fixed: reading a hostile server answer

- `nextcloud`: reading the server's reason from a refused request takes linear time, also on a hostile body.
- `release`: trimming the trailing slashes of `apiBase` takes linear time.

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
