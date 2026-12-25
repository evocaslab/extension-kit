# User stories

One entry per goal a person reaches with the kit, the Given/When/Then lines that confirm it, and the test that proves
it. Status: `built` (every line names a test that exists), `partial`, `planned`.

Not stories (yet): other languages, other cloud services, a compiled distribution.

## Index

| Id | Goal | Actor | Status |
| --- | --- | --- | --- |
| US-1 | open the same app page as pop-up, side panel, tab or window | extension developer | built |
| US-2 | keep a value in storage and share it between pages | extension developer | built |
| US-3 | update an unpacked extension folder from a release | extension developer | built |
| US-4 | follow the system theme, or force light or dark, with readable text | extension user | built |
| US-5 | read the extension in English or Ukrainian, with English as fallback | extension user | built |
| US-6 | fail a test when a locale file misses a key or a placeholder | extension developer | built |
| US-7 | list, read and create files in a Nextcloud folder through the signed-in session | extension user | built |

## US-1: open the same app page as pop-up, side panel, tab or window

```yaml
schema: 1
id: US-1
actor: extension developer
goal: open the same app page as pop-up, side panel, tab or window
why: so that one page serves every way the user may want to open it
status: built
accept:
  - gwt: Given an address without a view, when the view is read, then it is a tab.
    test: reads the view from the address, a tab when it says nothing
  - gwt: Given a chosen window, when it is opened twice, then the open one comes to the front and a closed one is made anew.
    test: brings an open window to the front, and makes a new one when it is gone
proof:
  cmd: pnpm vitest run packages/shell/src/shell.test.ts
```

## US-2: keep a value in storage and share it between pages

```yaml
schema: 1
id: US-2
actor: extension developer
goal: keep a value in storage and share it between pages
why: so that a setting changed in one page shows in every other open page
status: built
accept:
  - gwt: Given a stored value, when one page saves a change, then another page takes it over.
    test: loads, saves a change and takes over another page's change
  - gwt: Given a stopped listener, when a change arrives, then it is ignored.
    test: ignores a change before the first load and after stop
proof:
  cmd: pnpm vitest run packages/shell/src/shell.test.ts
```

## US-3: update an unpacked extension folder from a release

```yaml
schema: 1
id: US-3
actor: extension developer
goal: update an unpacked extension folder from a release
why: so that a self-hosted install stays current without a store
status: built
accept:
  - gwt: Given a new build, when it is written, then no file of the earlier build is left behind.
    test: leaves no file of the earlier build that the new one does not have
  - gwt: Given an update that stops half way, when it fails, then nothing is removed and the file is named.
    test: removes nothing when the update stops half way, and names the file
  - gwt: Given a signed newer release, when it is installed, then the folder holds it and the extension reloads.
    test: is found with what is new, only read, and then installed
  - gwt: Given a remembered folder, when a day has passed, then it is looked at once and nothing is asked.
    test: looks once a day and never asks
proof:
  cmd: pnpm vitest run packages/shell/src/release.test.ts packages/update/src/update.test.ts
```

## US-4: follow the system theme, or force light or dark, with readable text

```yaml
schema: 1
id: US-4
actor: extension user
goal: follow the system theme, or force light or dark, with readable text
why: so that the extension looks right in any setting and stays legible
status: built
accept:
  - gwt: Given the stored mode is system, when the system prefers dark, then dark is applied.
    test: resolves system by the system's choice
  - gwt: Given the colour tokens, when the contrast of every text pair is computed, then it passes WCAG AA.
    test: computes the WCAG ratio
proof:
  cmd: pnpm vitest run packages/theme/src/theme.test.ts
```

## US-5: read the extension in English or Ukrainian, with English as fallback

```yaml
schema: 1
id: US-5
actor: extension user
goal: read the extension in English or Ukrainian, with English as fallback
why: so that a missing translation shows English text and not a blank
status: built
accept:
  - gwt: Given a missing key or an unknown language, when a text is asked for, then the English text is shown.
    test: falls back to English for a missing key and for an unknown language
  - gwt: Given a choice, a browser language and English, when the language is picked, then the choice wins, then the browser.
    test: prefers the choice, then the browser, then English
proof:
  cmd: pnpm vitest run packages/i18n/src/i18n.test.ts
```

## US-6: fail a test when a locale file misses a key or a placeholder

```yaml
schema: 1
id: US-6
actor: extension developer
goal: fail a test when a locale file misses a key or a placeholder
why: so that a missing key or placeholder fails the build and not the user
status: built
accept:
  - gwt: Given locale files that agree, when the parity check runs, then it passes.
    test: passes when the languages agree
  - gwt: Given a missing key, an extra key, an empty text or a different placeholder, when the check runs, then each is named.
    test: names a missing key, an extra key, an empty text and a different placeholder
proof:
  cmd: pnpm vitest run packages/i18n/src/i18n.test.ts
```

## US-7: list, read and create files in a Nextcloud folder through the signed-in session

```yaml
schema: 1
id: US-7
actor: extension user
goal: list, read and create files in a Nextcloud folder through the signed-in session
why: so that the extension reaches my folder without a second login
status: built
accept:
  - gwt: Given the Files page of a signed-in session, when the extension opens, then it reads the server, folder and token.
    test: opens from the Files page and refuses a sign-in page
  - gwt: Given a file that exists, when it is created again, then it is not overwritten and the user is told.
    test: reports a name clash as its own error kind, in our own wording
proof:
  cmd: pnpm vitest run packages/nextcloud/src/nextcloud.test.ts
```
