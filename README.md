# extension-kit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/generated/wordmark-dark.svg">
  <img alt="extension-kit logo" src="brand/generated/wordmark.svg" height="56">
</picture>

<!-- dossier:readme-badges:start -->

[![CI](https://github.com/evocaslab/extension-kit/actions/workflows/check.yml/badge.svg)](https://github.com/evocaslab/extension-kit/actions/workflows/check.yml) [![Release](https://img.shields.io/github/v/tag/evocaslab/extension-kit?sort=semver&label=release)](https://github.com/evocaslab/extension-kit/tags) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](https://github.com/evocaslab/extension-kit/blob/HEAD/LICENSE)

<!-- dossier:readme-badges:end -->

Shared TypeScript packages for browser extensions. Small, app-neutral, with their own tests; every input is an argument
(a browser object, a storage area, a fetch function), nothing is read from a hidden global.

**New here?** [First steps](docs/first-steps.md) builds a small working extension with it.

**Choosing a library?** [WHY.md](WHY.md) compares `extension-kit` with other tools and says when to pick one instead.

## Do not use it if

- You are looking for a framework that builds the extension, writes the manifest and handles several browsers. The best
  known is [WXT](https://wxt.dev/), which has its own storage and i18n helpers and is the better start for most
  extensions. This kit is only a set of libraries, to be used with a bundler such as WXT or Vite.
- You write plain JavaScript without a bundler: the packages ship as TypeScript source.
- You need the kit's own words and error messages in a language other than English or Ukrainian.
- You need a stable API: releases are `0.x`, so a minor version may break it.

## In plain words

`extension-kit` is a set of tested helper packages for people building browser extensions, so that common jobs are not
written again for each one.

Think of a shared tool cupboard. Instead of every person making their own tools, the cupboard keeps one set that has
been checked. You take what your job needs and leave the rest on the shelf. When a tool changes, you decide when to
swap your old one for the new one.

For example, an extension that saves nothing to a Nextcloud server can use `shell` to open its page as a pop-up or side
panel, `theme` for light and dark, and `i18n` for English and Ukrainian, and never import `nextcloud`.

Where the analogy breaks:

- You do not carry tools out one by one: you install the whole kit, and your extension imports only the parts it uses.
- It is not a finished extension: the app, its screens and its own texts are still yours to write.

**Status: beta.** Releases are `0.x` tags: a breaking change is a minor bump ([CHANGELOG.md](CHANGELOG.md)).

| Package | Import | What it gives |
| --- | --- | --- |
| `shell` | `@evocaslab/extension-kit/shell` | One app page opened as pop-up, side panel, tab or window (`createShell`, `viewOf`), `openModal` (a native modal `<dialog>` with a safe first focus), `writeRelease` (self-update into the unpacked folder). For a Vue page, `.../shell/vue` has `useEscape` and `useStored`/`syncStored` (a value kept in storage and shared between pages) |
| `theme` | `@evocaslab/extension-kit/theme`, `.../theme/tokens.css` | System, light and dark (`startTheme`), the colour tokens as CSS and as data, a contrast check of every text pair (WCAG AA) |
| `i18n` | `@evocaslab/extension-kit/i18n` | English and Ukrainian: `createTranslator` with fallback to English, `pickLocale`, the kit's generic words, `expectLocaleParity` to check an app's own locale files |
| `nextcloud` | `@evocaslab/extension-kit/nextcloud` | WebDAV and OCS through the signed-in session and request token: folder address, session, listing, read, create without overwrite, delete, create a folder, permission check, with worded errors in English and Ukrainian |
| `update` | `@evocaslab/extension-kit/update` | Self-update of an unpacked extension: `createUpdater` finds a signed release in a Nextcloud folder, at a base address or in chosen files, checks it, writes it over the extension's own folder and reloads; `createDailyCheck` looks once a day without asking anything. Needs the store client ([Self-update](#self-update)) |
| `install` | `bash node_modules/@evocaslab/extension-kit/packages/install/replace-folder.sh` | A shell script for an app's install script: puts the built extension into the one folder the browser loads it from. It replaces only a new, empty or marked folder, and leaves the installed copy alone when the build is missing (`--help`) |

Each package lives in `packages/<name>/src` with its tests beside the code. They do not import each other, except
`update`, which builds on `nextcloud` and the folder writer of `shell`; a test (`packages/independence.test.ts`) fails
on any other import between packages.

## Without Nextcloud

Nextcloud is optional. An extension that does not talk to a Nextcloud server imports only the subpaths it uses; the
bundler leaves `nextcloud` out, and nothing in `shell`, `theme` or `i18n` needs it:

```ts
import { createShell, viewOf } from "@evocaslab/extension-kit/shell";
import { startTheme } from "@evocaslab/extension-kit/theme";
import { createTranslator, genericEn, genericUk } from "@evocaslab/extension-kit/i18n";
```

## One package, not several

The kit stays one installable package with subpath exports. It splits into separate npm packages only when its parts
must be versioned apart (for example, `nextcloud` needs a breaking change that `shell` consumers should not take).
Until then one tag, one lock-file entry and one release note are less work for every consumer. The decision and its
trade-offs: [docs/decisions/](docs/decisions/).

## Install

The kit is one package at the repository root; the packages are its subpath exports. Pin a release tag (a branch or
a bare commit is never used). `update` is there from `v0.4.0` on.

<!-- dossier:readme-install:start -->

```bash
pnpm add github:evocaslab/extension-kit#v0.7.2
```

<!-- dossier:readme-install:end -->

pnpm resolves `github:` over HTTPS and records the commit in the lock file, so the lock file diff is the upgrade. A semver range
(`#semver:^0.1.0`) also works, but the exact tag is preferred.

## Usage

The packages ship as TypeScript source, which a bundler (Vite, WXT, esbuild) and Vitest compile. Only
`shell/vue` needs `vue`. Up to `v0.7.2` there is no `shell/vue`: its parts are in `shell`, which then needs
`pnpm add vue` even in an extension that does not use Vue.

The app page, with a theme and two languages:

```ts
import { createTranslator, genericEn, genericUk, pickLocale } from "@evocaslab/extension-kit/i18n";
import { startTheme } from "@evocaslab/extension-kit/theme";

const theme = startTheme({
  root: document.documentElement,
  media: matchMedia("(prefers-color-scheme: dark)"),
  storage: localStorage,
  key: "my-app.theme",
  events: globalThis,
});

const locale = pickLocale(["en", "uk"], navigator.languages);
const t = createTranslator({
  defaults: { ...genericEn, hello: "Hello, {name}" },
  locales: { uk: { ...genericUk, hello: "Вітаю, {name}" } },
  locale: () => locale,
});

document.body.textContent = t("hello", { name: "Olena" });
theme.setMode("dark"); // kept in localStorage; "system" follows the browser again
```

The background script, which makes the toolbar button open that page in the side panel:

```ts
import { createShell } from "@evocaslab/extension-kit/shell";

const shell = createShell({
  browser: chrome,
  page: "app.html",
  name: "my-app",
  chosenView: () => Promise.resolve("panel"), // or read the person's choice from your storage
});

chrome.runtime.onInstalled.addListener(() => { void shell.applyView("panel"); });
chrome.action.onClicked.addListener(() => { shell.openFromButton(""); });
```

Its manifest needs `action`, `side_panel.default_path` set to `app.html`, and the permissions `sidePanel` and `storage`.
The colour tokens are a stylesheet:

```css
@import "@evocaslab/extension-kit/theme/tokens.css";
```

### Redirects

A request with a token, a caller's headers or a document is not sent on to another origin (http to https on the same
host is one too). A read is repeated once when the same file is at another address of the same origin; a write never is.
The `NextcloudError` names the address found (`error.redirected`, `error.redirectedSave`), or says that the browser
does not show it (`error.redirectedUnknown`), so that the person can correct the saved address. There is no setting to
allow another origin. An app's own requests with a token use `fetchPrivately(url, init)` in place of `fetch`.

### Self-update

`update` needs one more package, the client of [extension-store](https://github.com/evocaslab/extension-store), which
checks the signed release. It is an optional peer dependency: an app that does not import `update` never installs it.

```bash
pnpm add "github:evocaslab/extension-store#v0.2.1&path:/client"
```

```ts
import { createUpdater, UpdateError } from "@evocaslab/extension-kit/update";

const updater = createUpdater({
  browser,
  id: "my-app", // extension_id in release.json
  publicKey: UPDATE_KEY,
  channel: "stable",
  pages: ["app.html", "background.js", "build.json"],
  handle: { database: "my-app", store: "handles", key: "extension" }, // never change these: the chosen folder is kept there
  reload: () => { browser.runtime.reload(); },
});

const update = await updater.find({ kind: "nextcloud", address });
// Later, straight from a click: asks for the folder, writes the files, reloads.
await update?.install();
```

Every failure is an `UpdateError` with a stable `code` and `params`; the app words it. An `Update` exists only after the
signature, id, channel, version, size and hash were checked, whatever the source. Writing works in Chrome and Edge
(`canPickFolder()`).

### Checking an app's locale files

```ts
import { expectLocaleParity } from "@evocaslab/extension-kit/i18n";
import { en } from "./locales/en";
import { uk } from "./locales/uk";

it("says the same things in both languages", () => {
  expect(() => { expectLocaleParity(en, { uk }); }).not.toThrow();
});
```

It reports missing keys, extra keys, empty texts and different `{placeholders}`. `catalogueTexts` turns a
`_locales/<code>/messages.json` into the same shape, so the manifest's texts are checked the same way.

## Use with AI agents

The repo ships one agent skill, [skills/extension-kit/SKILL.md](skills/extension-kit/SKILL.md): when to reach for each
package and how to install and import it. It runs no scripts and fetches nothing. Copy the `skills/extension-kit`
folder into your agent's skills directory (for Claude Code, `.claude/skills/`). This repo's own rules for agents are in
[AGENTS.md](AGENTS.md); the parts and their boundaries are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Develop

Needs `git`, `just`, `prek`, Node.js and pnpm.

```bash
prek install
just q-check
```

`just` lists every recipe; `just q-ts` runs only the types, lint and tests. Release: set `version` in `package.json`,
land it, then push an annotated tag `vX.Y.Z` that equals it. See [SECURITY.md](SECURITY.md) for reporting a
vulnerability.

## How this is built

Most of this code and documentation is written by AI coding agents (Claude Code and others) under the maintainer's
direction. Changes pass the repository's automated checks before they land: types, lints, unit tests and a secret
scan. Not every line is reviewed by a person. The working rules are in [AGENTS.md](AGENTS.md).

## Licence

Code and examples: licensed under either of the Apache License 2.0 ([LICENSE-APACHE](LICENSE-APACHE)) or the MIT
license ([LICENSE-MIT](LICENSE-MIT)), at your option. Documentation: CC BY 4.0. The name and logo are not licensed;
see [TRADEMARKS.md](TRADEMARKS.md). Contributions: [CONTRIBUTING.md](CONTRIBUTING.md).

## Needs

Generated from `needs.yaml` (`needs render`).

<!-- needs:begin (generated by scripts/needs.py render; do not edit) -->
| Need | Contexts | Level | Why |
| --- | --- | --- | --- |
| `git` (tool) | develop, release | required | version control and worktrees |
| `just` (tool) | develop, test | required | every command is a recipe |
| `prek` (tool) | develop, test | required | runs the gate hooks (.pre-commit-config.yaml) |
| `node` (tool) | develop, test | required | the tests and the markdownlint hook run on Node |
| `pnpm` (tool) | develop, test | required | installs the dependencies from the lock file |
| `github.com` (network) | develop, test | required | the hook repos are fetched on first use; later runs work offline |
<!-- needs:end -->
