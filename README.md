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

**Status: beta.** Releases are `0.x` tags: a breaking change is a minor bump ([CHANGELOG.md](CHANGELOG.md)).

## Install 📦

<!-- dossier:readme-install:start -->

```bash
pnpm add github:evocaslab/extension-kit#v0.7.2
```

<!-- dossier:readme-install:end -->

Or follow a semver range: [pinning a release](docs/usage.md#pinning-a-release).

## Use 🚀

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

In a browser set to English the page reads `Hello, Olena`.

## Docs 📚

- [First steps](docs/first-steps.md): build a small working extension with the kit.
- [Usage](docs/usage.md): the packages, the other examples, redirects, self-update and locale checks.
- [WHY.md](WHY.md): when to use the kit, when not, and what else does the job.
- [ARCHITECTURE.md](ARCHITECTURE.md): the parts and their boundaries.
- [Decisions](docs/decisions/): why the kit is built this way.
- [User stories](docs/user-stories.md): what the kit is meant to do, and for whom.
- [Needs](docs/needs.md): what to install to work on the kit.
- [CONTRIBUTING.md](CONTRIBUTING.md): set up, check, change and release.
- [Development flow](docs/dev-flow.md): what runs at commit, landing and release.
- [Brand](docs/brand.md): the logo and colours.
- [SECURITY.md](SECURITY.md): report a vulnerability.

## Use with AI agents 🤖

The repo ships one agent skill, [skills/extension-kit/SKILL.md](skills/extension-kit/SKILL.md); copy its folder into your
agent's skills directory (for Claude Code, `.claude/skills/`). It runs no scripts and fetches nothing. Rules for agents
in this repo: [AGENTS.md](AGENTS.md).

## How this is built

Most of this code and documentation is written by AI coding agents (Claude Code and others) under the maintainer's
direction. Changes pass automated checks (types, lints, unit tests, a secret scan) before they land. Not every line is
reviewed by a person.

## License 📄

Code and examples: `MIT OR Apache-2.0` ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)), at your option.
Documentation: CC BY 4.0. The name and logo are not licensed ([TRADEMARKS.md](TRADEMARKS.md)).
