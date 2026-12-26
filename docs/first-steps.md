# First steps: a small extension

This builds a working Manifest V3 extension with three parts of the kit: the toolbar button opens a page
(`shell`), the page has a light/dark switch (`theme`) and its label follows the browser's language (`i18n`). It needs
[Node.js](https://nodejs.org/), [pnpm](https://pnpm.io/) and Chrome or Chromium.

## Make the project

```bash
mkdir my-extension
cd my-extension
pnpm init
pnpm add github:evocaslab/extension-kit#v0.7.2 vue
pnpm add -D vite
mkdir public
```

`vue` is listed although this example does not use it: in `v0.7.2` the `shell` entry point also exports two Vue helpers,
so a build that imports anything from `shell` needs `vue` installed.

## The files

`public/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Kit demo",
  "version": "0.0.1",
  "action": {},
  "permissions": ["storage"],
  "background": { "service_worker": "background.js", "type": "module" }
}
```

`vite.config.js`:

```js
export default {
  build: {
    rolldownOptions: {
      input: { app: "app.html", background: "background.js" },
      output: { entryFileNames: "[name].js" },
    },
  },
};
```

`background.js`:

```js
import { createShell } from "@evocaslab/extension-kit/shell";

const shell = createShell({
  browser: chrome,
  page: "app.html",
  name: "demo",
  // An app with a setting returns "tab" or "window" from its own storage here.
  chosenView: async () => undefined,
});

chrome.action.onClicked.addListener(() => {
  shell.openFromButton("");
});
```

`app.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Kit demo</title>
  </head>
  <body>
    <label>
      <span id="label"></span>
      <select id="mode"></select>
    </label>
    <script type="module" src="./app.js"></script>
  </body>
</html>
```

`app.js`:

```js
import "@evocaslab/extension-kit/theme/tokens.css";
import { startTheme, MODES } from "@evocaslab/extension-kit/theme";
import { createTranslator, genericEn, genericUk, pickLocale } from "@evocaslab/extension-kit/i18n";

document.body.style.background = "var(--kit-paper)";
document.body.style.color = "var(--kit-ink)";

const locale = pickLocale(["en", "uk"], navigator.languages);
const t = createTranslator({ defaults: genericEn, locales: { uk: genericUk }, locale: () => locale });

const theme = startTheme({
  root: document.documentElement,
  media: matchMedia("(prefers-color-scheme: dark)"),
  storage: localStorage,
  key: "demo.theme",
  events: globalThis,
});

const names = { system: "kit.themeSystem", light: "kit.themeLight", dark: "kit.themeDark" };
document.querySelector("#label").textContent = t("kit.theme");
const select = document.querySelector("#mode");
for (const mode of MODES) {
  select.add(new Option(t(names[mode]), mode));
}
select.value = theme.mode();
select.addEventListener("change", () => {
  theme.setMode(select.value);
});
```

## Build and load it

```bash
pnpm exec vite build
```

The extension is now in `dist/`. In Chrome, open `chrome://extensions`, switch on **Developer mode**, choose **Load
unpacked** and pick `dist/`. Click the new toolbar button: a tab opens with the theme switch. Pick **Dark** and reload
the tab; the choice stays.

Next: the [package table and usage notes](../README.md#usage).
