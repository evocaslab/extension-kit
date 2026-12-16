# User stories

One entry per goal a person reaches with the kit. Status: `built` (a test in this repo covers it), `partial`
(some of it is tested), `planned`.

Not stories (yet): other languages, other cloud services, a compiled distribution.

| Id | Goal | Actor | Status | Tests |
| --- | --- | --- | --- | --- |
| US-1 | open the same app page as pop-up, side panel, tab or window | extension developer | built | `packages/shell/src/shell.test.ts` |
| US-2 | keep a value in storage and share it between pages | extension developer | partial | `useStored` has no test of its own yet |
| US-3 | update an unpacked extension folder from a release | extension developer | built | `packages/shell/src/release.test.ts` |
| US-4 | follow the system theme, or force light or dark, with readable text | extension user | built | `packages/theme/src/theme.test.ts` |
| US-5 | read the extension in English or Ukrainian, with English as fallback | extension user | built | `packages/i18n/src/i18n.test.ts` |
| US-6 | fail a test when a locale file misses a key or a placeholder | extension developer | built | `packages/i18n/src/i18n.test.ts` |
| US-7 | list, read and create files in a Nextcloud folder through the signed-in session | extension user | built | `packages/nextcloud/src/nextcloud.test.ts` |
