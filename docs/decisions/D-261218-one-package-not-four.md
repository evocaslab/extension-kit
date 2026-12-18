---
id: D-261218-one-package-not-four
status: accepted
date: 2026-12-18
reopen_when: one of the four parts needs a breaking change that consumers of the others should not take
---

# One installable package with four subpaths, not four packages

## Context

The kit holds four parts (`shell`, `theme`, `i18n`, `nextcloud`) that do not import each other. An extension may need
only some of them, for example none of the Nextcloud code. The choice is how consumers install and pin them.

## Drivers

- A consumer pins a git tag, without a package registry.
- Little release work: one version, one note.
- An extension that does not use Nextcloud must not ship it.

## Considered options

| Option | Fits the drivers | Cost | Hard to undo | Evidence |
| --- | --- | --- | --- | --- |
| **One package with subpath exports** (chosen) | all three: the bundler leaves unused subpaths out | every part shares one version | no: parts can be split later | `package.json` `exports`, 2026-12-18 |
| Four packages | versions apart | four tags or a registry, more work for each consumer | yes: published names stay | README "One package, not four", 2026-12-18 |

## Decision

In the context of small shared parts for browser extensions, facing consumers that need only some of them, we chose one
package with subpath exports over four packages, to keep one tag and one lock-file entry, accepting one shared version.

## Consequences

- Good: one release, one upgrade for a consumer.
- Bad: a breaking change in one part raises the version for all.

## Confirmation

`packages/independence.test.ts` fails when one package's sources import another, which keeps a later split possible.

## Sources

- `README.md` and `package.json` of this repository, read 2026-12-18
