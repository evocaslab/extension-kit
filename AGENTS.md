# Instructions for AI agents

`extension-kit` holds shared TypeScript packages for browser extensions: `shell` (one app page as popup, side panel,
tab or window), `theme` (system, light and dark with contrast-checked tokens), `i18n` (English and Ukrainian with
fallback and a locale check) and `nextcloud` (WebDAV and OCS through the signed-in session). The README says how a
consumer installs and pins it.

## Rules

- Keep it simple: the smallest change that solves the task, no refactoring outside its scope.
- Apps stay out of the kit: no app names, no app strings, no storage keys of an app. Inputs are arguments (a browser
  object, a storage area, a fetch function, a clock); no hidden globals.
- The four packages do not import each other (a consumer installs the whole kit, but each stays usable alone); a test
  may import across packages.
- Each package has its own tests next to the code (`packages/<name>/src/*.test.ts`). A new behaviour comes with one.
- Never edit on `main`: work in a branch inside a worktree (`git worktree add -b <type>/<name> .worktrees/<name>
  origin/main`). Commits are Conventional Commits.
- Run `just q-check` before calling a change done. Never `--no-verify` or `SKIP=`; fix a failing hook at its cause.
- Development flow: T0 commit runs the prek hooks (`git commit`); T1 push runs nothing extra; T2 landing runs
  `just q-check` on the branch merged with `origin/main` (the `check` workflow runs the same on every push and pull
  request). WIP is committed and pushed to the work branch too. An unlanded or WIP branch merges origin/main first,
  then continues, and lands only by the dev flow; never a hand-written push to `main`.
- Change files with the Edit and Write tools, not `sed -i` or heredocs through the shell.
- Releases: a tag `vX.Y.Z` (annotated, equal to `version` in `package.json`), never moved or deleted; a bad release is
  superseded by the next patch. A breaking change is a minor bump while `0.x`, and the release note carries a
  Migration line.
- Never commit a secret (the gitleaks hook stops it); a real hit is rotated, never allowlisted.
- This repository is meant to be public: no private names, hostnames, accounts or links to private repositories.

## Tasks live in HQ

This repo keeps no `docs/backlog/B-*.md` files: its tasks live in HQ's backlog (`backlog_repo.source = hub`,
exported at `9a81dee8d6deb520c2a5ba8e4bda4a9aa97b02a1`). Pick, claim, note, file and close them with the `hq` MCP (`backlog_next`,
`backlog_file`, `backlog_done`) or `hq backlog`; the `no-backlog-files` hook refuses an item file. The old
text of an item: `git show 9a81dee8d6deb520c2a5ba8e4bda4a9aa97b02a1:docs/backlog/<id>.md`. Practice:
[tasks-in-hq](https://github.com/evocaslab/hq/blob/main/practices/tasks-in-hq.md).
