# Contributing to extension-kit

Bug reports and small, focused pull requests are welcome. For a vulnerability, follow [SECURITY.md](SECURITY.md)
instead of opening an issue.

## Set up and check

You need `git`, `just`, `prek`, Node.js and pnpm. Then:

```bash
prek install
just q-check
```

`just` lists every recipe; `just q-ts` runs only the types, lint and unit tests of the packages.

## Release

Set `version` in `package.json`, land it, then push an annotated tag `vX.Y.Z` that equals it.

## What a change to the kit needs

- A test next to the code (`packages/<name>/src/*.test.ts`) for new behaviour.
- No app names, app strings or storage keys; every outside thing (browser object, storage, fetch, clock) is an argument.
- No imports between the packages (tests may).
- Both English and Ukrainian texts for a new message.
- A line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) when a consumer would notice the change.

The boundaries are explained in [ARCHITECTURE.md](ARCHITECTURE.md).

## Licence and sign-off

A contribution you submit is licensed like the rest of the repository (code `MIT OR Apache-2.0`, documentation
CC BY 4.0), with no extra terms. Sign off each commit (`git commit --signoff`) to certify the
[Developer Certificate of Origin 1.1](https://developercertificate.org/); there is no contributor agreement.
