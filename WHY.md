# Why extension-kit

`extension-kit` gives browser-extension developers five TypeScript subpath packages (`shell`, `theme`, `i18n`,
`nextcloud`, `update`) and an unpacked-folder `install` script so common tasks are not rewritten per extension. Every
external input—browser object, storage area, `fetch` function, clock—is passed as an argument rather than read from
globals. No single existing library covers all five parts together (one page opened as pop-up, side panel, tab or
window plus `<dialog>` focus handling and Vue storage sync; WCAG AA contrast-checked colour tokens; English/Ukrainian
lookup with fallback and locale parity tests; Nextcloud WebDAV and OCS over the signed-in session; and signed
self-update of an unpacked folder), though most extensions only need part of that list.

## When not to use it

- You want an extension build framework with manifest generation, HMR, file-based entrypoints and multi-browser
  packaging: use **WXT** (`wxt`), with `@wxt-dev/storage` and `@wxt-dev/i18n`.
- You only need cross-context extension storage syncing or React storage hooks: use **`@plasmohq/storage`**.
- You only need defaults, migrations and HTML `<form>` autosave over `chrome.storage.sync`: use
  **`webext-options-sync`**.
- You only want Promise-based `browser.*` APIs on Chrome: use **`webextension-polyfill`**.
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

| Tool | What it does better | What it does not do of this job |
| --- | --- | --- |
| [WXT](https://wxt.dev/) | Vite build workflow with HMR, file-based entrypoints, manifest generation for Chrome/Firefox/Edge/Safari and MV2/MV3; `@wxt-dev/storage` adds area-prefixed keys, watching and versioned migrations (`defineItem`); `@wxt-dev/i18n` compiles YAML/JSON locales with pluralization and VS Code I18n Ally support. | No colour tokens or WCAG AA contrast check, no `<dialog>` modal focus helper, no unpacked-folder self-updater, no Nextcloud WebDAV/OCS session client, and its helpers read extension globals rather than injected arguments. |
| [`@plasmohq/storage`](https://github.com/PlasmoHQ/storage) | Wraps `chrome.storage` (with `localStorage` fallback) across popup, options, content scripts and background, watches multiple keys with old/new values, and includes a React `useStorage` hook. | Storage only: no view shell, modal helper, Vue composables, theme tokens, i18n/parity check, unpacked self-update or Nextcloud client. |
| [`webext-options-sync`](https://github.com/fregante/webext-options-sync) | Defaults, HTML options `<form>` autoload/autosave, update migrations and import/export over `chrome.storage.sync`. | Options storage only: no view shell, modal helper, Vue reactivity, themes, i18n, unpacked self-update or Nextcloud client. |
| [`webextension-polyfill`](https://github.com/mozilla/webextension-polyfill) | Wraps Chrome's callback-based `chrome.*` APIs in the Promise-based `browser.*` namespace across browsers. | Low-level API polyfill only: no view shell, storage sync, modals, themes, i18n, unpacked self-update or Nextcloud client. |
| [`webext-bridge`](https://github.com/serversideup/webext-bridge) | Typed Promise-based messaging (`sendMessage`/`onMessage`) across background, content scripts, popup, options, devtools and page windows. | Messaging only: no view shell, storage sync, modals, themes, i18n, unpacked self-update or Nextcloud client. |
| [`@vueuse/core`](https://vueuse.org/) | Broad tree-shakable library of Vue composables including `useColorMode`, `onKeyStroke` and `useStorage` (`localStorage`/`sessionStorage` or custom drivers). | General Vue utilities: no extension view shell, `browser.storage` sync, WCAG AA colour tokens, i18n parity check, unpacked self-update or Nextcloud client. |
| [`webdav`](https://github.com/perry-mitchell/webdav-client) | Full Promise-based WebDAV client for Node.js, browsers and React Native with stat, quotas, move/copy, streaming and Basic, Digest or OAuth token auth. | Generic WebDAV only: no Nextcloud signed-in session or request-token handling, no OCS endpoints, no English/Ukrainian error messages, and no extension shell, theme, i18n or updater. |
| [`@nextcloud/auth`](https://github.com/nextcloud-libraries/nextcloud-auth) & [`@nextcloud/axios`](https://github.com/nextcloud-libraries/nextcloud-axios) | Official Nextcloud frontend helpers for current-user data, automatic CSRF request-token attachment and expired-token retries inside Nextcloud-hosted apps. | Built for Nextcloud server-hosted frontend apps rather than external browser extensions; no WebDAV folder listing or extension shell, theme, i18n or updater. |

Checked on 2026-12-31.

## What stays out

- **Extension build system, manifest generation, HMR and multi-browser packaging** — pair `extension-kit` with
  [WXT](https://wxt.dev/) or Vite.
- **Promise normalization of `chrome.*` APIs** — use
  [`webextension-polyfill`](https://github.com/mozilla/webextension-polyfill) and pass the `browser` object into
  `extension-kit`.
- **Cross-context RPC messaging** between background, content scripts and UI pages — use
  [`webext-bridge`](https://github.com/serversideup/webext-bridge).
- **General Vue DOM and state composables** outside `browser.storage` sync — use [`@vueuse/core`](https://vueuse.org/).
- **Generic WebDAV protocol support** (arbitrary servers, streaming, quotas, Digest/OAuth auth) — use
  [`webdav`](https://github.com/perry-mitchell/webdav-client).
- **Signed release verification** — stays in
  [`@evocaslab/extension-store-client`](https://github.com/evocaslab/extension-store), an optional peer dependency of
  `update`.

## Sources

- WXT: [wxt.dev](https://wxt.dev/) and [github.com/wxt-dev/wxt](https://github.com/wxt-dev/wxt)
- `@plasmohq/storage`: [github.com/PlasmoHQ/storage](https://github.com/PlasmoHQ/storage)
- `webext-options-sync`: [github.com/fregante/webext-options-sync](https://github.com/fregante/webext-options-sync)
- `webextension-polyfill`: [github.com/mozilla/webextension-polyfill](https://github.com/mozilla/webextension-polyfill)
- `webext-bridge`: [github.com/serversideup/webext-bridge](https://github.com/serversideup/webext-bridge)
- `@vueuse/core`: [vueuse.org](https://vueuse.org/) and [github.com/vueuse/vueuse](https://github.com/vueuse/vueuse)
- `webdav`: [github.com/perry-mitchell/webdav-client](https://github.com/perry-mitchell/webdav-client)
- `@nextcloud/auth`: [github.com/nextcloud-libraries/nextcloud-auth](https://github.com/nextcloud-libraries/nextcloud-auth)
- `@nextcloud/axios`: [github.com/nextcloud-libraries/nextcloud-axios](https://github.com/nextcloud-libraries/nextcloud-axios)
