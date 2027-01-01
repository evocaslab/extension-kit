# Why extension-kit

`extension-kit` gives browser-extension developers five TypeScript subpath packages (`shell`, `theme`, `i18n`,
`nextcloud`, `update`) and an unpacked-folder `install` script so common tasks are not rewritten per extension. Every
external input—browser object, storage area, `fetch` function, clock—is passed as an argument rather than read from
globals. Most extensions need only some of these parts.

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

## Do not use it if

- You are looking for a framework that builds the extension, writes the manifest and handles several browsers. The best
  known is [WXT](https://wxt.dev/), which has its own storage and i18n helpers and is the better start for most
  extensions. This kit is only a set of libraries, to be used with a bundler such as WXT or Vite.
- You write plain JavaScript without a bundler: the packages ship as TypeScript source.
- You need the kit's own words and error messages in a language other than English or Ukrainian.
- You need a stable API: releases are `0.x`, so a minor version may break it.

## When not to use it

- You want an extension build framework with manifest generation, HMR, file-based entrypoints and multi-browser
  packaging: use **WXT** (`wxt`), with `@wxt-dev/storage` and `@wxt-dev/i18n`.
- You only need cross-context extension storage syncing or React storage hooks: use **`@plasmohq/storage`**.
- You only need defaults, migrations and HTML `<form>` autosave over `chrome.storage.sync`: use
  **`webext-options-sync`**.
- You only need `browser.*` APIs on a Chrome too old to have them: use **`webextension-polyfill`** (archived).
- You need typed message passing across background, content scripts, popups, options, devtools and page windows: use
  **`webext-bridge`**.
- You want general Vue UI, keyboard, color-mode or web-storage composables: use **`@vueuse/core`**.
- You talk to a generic WebDAV server (Basic, Digest or OAuth token auth) rather than a signed-in Nextcloud browser
  session and OCS endpoints: use **`webdav`**.
- You are building a frontend app hosted inside Nextcloud rather than a browser extension: use **`@nextcloud/auth`**
  and **`@nextcloud/axios`**.
- You write plain JavaScript without a bundler, need the kit's own texts in languages beyond English and Ukrainian, or
  need a post-`1.0` stable API.

## Compared with

Checked on 2026-12-31.

| Tool | What it does better | What it does not do of this job | Pick it instead when |
| --- | --- | --- | --- |
| [WXT](https://wxt.dev/) | Builds the whole extension: dev mode with HMR, file-based entrypoints, many browsers, MV2 and MV3; its [storage package](https://wxt.dev/storage) adds watching and versioned items (`defineItem`), its [i18n package](https://wxt.dev/i18n) YAML/JSON messages with plural forms. | Its README lists no Nextcloud client, contrast-checked theme or self-update of an unpacked folder; [its i18n](https://wxt.dev/i18n) follows the browser's language. | You start a new extension and want the build and structure handled. |
| [`@plasmohq/storage`](https://github.com/PlasmoHQ/storage) | Extension storage with a `localStorage` fallback, [`watch` for changes and a React `useStorage` hook](https://docs.plasmo.com/framework/storage). | Storage only. | You need storage shared between pages, mainly in React. |
| [`webext-options-sync`](https://github.com/fregante/webext-options-sync) | Defaults, autosave for an options `<form>`, migrations, import and export, over `chrome.storage.sync`. | Options only. | You need an options page and little else. |
| [`webextension-polyfill`](https://github.com/mozilla/webextension-polyfill) | Gives older Chrome the Promise-based `browser.*` namespace. | API names only. Archived: it gets no more updates, because Chrome now has `browser` itself. | You still support a Chrome without the `browser` namespace. |
| [`webext-bridge`](https://github.com/serversideup/webext-bridge) | Messages between background, content scripts, popup, options, devtools and page windows, with [typed protocols](https://github.com/serversideup/webext-bridge/blob/main/docs/content/docs/3.guide/2.type-safe-protocols.md). | Messaging only. | Your parts talk to each other a lot. |
| [`@vueuse/core`](https://vueuse.org/functions) | Many Vue composables, including `useColorMode`, `onKeyStroke` and `useStorage`. | General Vue helpers, not an extension or Nextcloud kit. | You need more Vue helpers than the few in this kit. |
| [`webdav`](https://github.com/perry-mitchell/webdav-client) | A fuller WebDAV client for Node.js, browsers and React Native: stat, quota, move, copy; Basic, Digest or token auth. | Not made for the signed-in Nextcloud session or for OCS. | Your server is any WebDAV server. |
| [`@nextcloud/auth`](https://github.com/nextcloud-libraries/nextcloud-auth) and [`@nextcloud/axios`](https://github.com/nextcloud-libraries/nextcloud-axios) | Nextcloud's own helpers: current user, [request token added to requests](https://github.com/nextcloud-libraries/nextcloud-axios/blob/main/lib/client.ts), [one retry after a CSRF failure](https://github.com/nextcloud-libraries/nextcloud-axios/blob/main/lib/interceptors/csrf-token.ts). [GPL-3.0-or-later](https://github.com/nextcloud-libraries/nextcloud-axios/blob/main/package.json). | No WebDAV folder operations. | You write an app that runs inside Nextcloud. |

## What stays out

- **Extension build system, manifest generation, HMR and multi-browser packaging** — pair `extension-kit` with
  [WXT](https://wxt.dev/) or Vite.
- **A `browser.*` polyfill**: current Chrome has the namespace itself; for an older one add
  [`webextension-polyfill`](https://github.com/mozilla/webextension-polyfill) (archived) and pass its `browser` object
  into `extension-kit`.
- **Cross-context RPC messaging** between background, content scripts and UI pages — use
  [`webext-bridge`](https://github.com/serversideup/webext-bridge).
- **General Vue DOM and state composables** outside `browser.storage` sync — use [`@vueuse/core`](https://vueuse.org/).
- **Generic WebDAV protocol support** (arbitrary servers, quotas, Digest or token auth) — use
  [`webdav`](https://github.com/perry-mitchell/webdav-client).
- **Signed release verification** — stays in
  [`@evocaslab/extension-store-client`](https://github.com/evocaslab/extension-store), an optional peer dependency of
  `update`.

## Sources

- WXT: [wxt.dev](https://wxt.dev/), [storage](https://wxt.dev/storage), [i18n](https://wxt.dev/i18n) and
  [github.com/wxt-dev/wxt](https://github.com/wxt-dev/wxt)
- `@plasmohq/storage`: [github.com/PlasmoHQ/storage](https://github.com/PlasmoHQ/storage) and
  [docs.plasmo.com](https://docs.plasmo.com/framework/storage)
- `webext-options-sync`: [github.com/fregante/webext-options-sync](https://github.com/fregante/webext-options-sync)
- `webextension-polyfill`: [github.com/mozilla/webextension-polyfill](https://github.com/mozilla/webextension-polyfill)
- `webext-bridge`: [github.com/serversideup/webext-bridge](https://github.com/serversideup/webext-bridge)
- `@vueuse/core`: [vueuse.org](https://vueuse.org/) and [github.com/vueuse/vueuse](https://github.com/vueuse/vueuse)
- `webdav`: [github.com/perry-mitchell/webdav-client](https://github.com/perry-mitchell/webdav-client)
- `@nextcloud/auth`: [github.com/nextcloud-libraries/nextcloud-auth](https://github.com/nextcloud-libraries/nextcloud-auth)
- `@nextcloud/axios`: [github.com/nextcloud-libraries/nextcloud-axios](https://github.com/nextcloud-libraries/nextcloud-axios)
