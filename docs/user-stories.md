# User stories

One entry per goal a person reaches with the kit. Status: `built` (a test in this repo covers it), `partial`
(some of it is tested), `planned`.

Not stories (yet): other languages, other cloud services, a compiled distribution.

## US-1: open the same app page as pop-up, side panel, tab or window

Actor: extension developer. Status: built. Tests: `packages/shell/src/shell.test.ts`.

As an extension developer I build one page and let the user choose how it opens, so I do not write four entry points.

## US-2: keep a value in storage and share it between pages

Actor: extension developer. Status: partial. Tests: `useStored` has no test of its own yet.

As an extension developer I keep a setting in a storage area I pass in, and every open page of the extension sees the
change.

## US-3: update an unpacked extension folder from a release

Actor: extension developer. Status: built. Tests: `packages/shell/src/release.test.ts`.

As an extension developer I let an unpacked extension replace its own files from a release archive, so a self-hosted
install stays current without the store.

## US-4: follow the system theme, or force light or dark, with readable text

Actor: extension user. Status: built. Tests: `packages/theme/src/theme.test.ts`.

As an extension user I get the system theme by default and can force light or dark; every text and background pair
passes the WCAG AA contrast check.

## US-5: read the extension in English or Ukrainian, with English as fallback

Actor: extension user. Status: built. Tests: `packages/i18n/src/i18n.test.ts`.

As an extension user I read the interface in my language, and a missing translation shows the English text instead of
a blank.

## US-6: fail a test when a locale file misses a key or a placeholder

Actor: extension developer. Status: built. Tests: `packages/i18n/src/i18n.test.ts`.

As an extension developer I run one parity check over my locale files, so a missing key or placeholder fails the build
and not the user.

## US-7: list, read and create files in a Nextcloud folder through the signed-in session

Actor: extension user. Status: built. Tests: `packages/nextcloud/src/nextcloud.test.ts`.

As an extension user I use the extension with my Nextcloud folder without a second login: it reuses the signed-in
browser session and never overwrites an existing file.
