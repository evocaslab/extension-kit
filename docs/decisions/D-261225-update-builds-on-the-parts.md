---
id: D-261225-update-builds-on-the-parts
status: accepted
date: 2026-12-25
reopen_when: a second package wants to build on the others, or the store client gets a package registry release
---

# `update` may import `nextcloud` and `shell`, and the store client is an optional peer

## Context

Extensions that update themselves need the same steps: read a signed release, check it, prove the folder, write it,
reload. The parts exist (`nextcloud`, the folder writer of `shell`, the release check of the store client); the code
between them was written again in each extension.

## Drivers

- One release check, used by every extension.
- An extension that does not update itself must not install or ship anything new.
- One `StoreError` class in an app that also uses the store client directly: `instanceof` must work.

## Considered options

| Option | Fits the drivers | Cost |
| --- | --- | --- |
| **`update` imports the two parts; the client is an optional peer** (chosen) | all three | an app that uses `update` adds one line to its dependencies |
| The app passes the parts in as arguments | all three | every app repeats the wiring, which is where the copies differed |
| The client is a normal dependency, pinned by tag | the first only | every consumer installs it, a second copy is possible, and pnpm refuses git dependencies of a dependency by default |

## Decision

`update` is the one package built on others: it imports `nextcloud` and `shell/src/release` (no Vue). The store client is
an optional peer dependency with a version range; the kit's own tests install it by tag.

## Consequences

- Good: every extension uses one release check, and an extension that does not update itself installs and ships nothing
  new.
- Good: an app that also uses the store client directly has one `StoreError` class, so `instanceof` works.
- Bad: an app that uses `update` adds one line to its dependencies.
- Bad: `update` is an exception to the rule that the packages do not import each other.

## Confirmation

`packages/independence.test.ts` fails on any other import between packages, and when another package imports the client.
