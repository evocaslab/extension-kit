// The toolbar button: sets it up for a view and opens the app page the way the view says.
import { readView } from "./view";
import type { View } from "./view";

/** What is used of the `browser` object (a test stands in for it; pass `browser` or `chrome` itself). */
export interface ShellBrowser {
  tabs: { create: (properties: { url: string }) => Promise<unknown> };
  windows: {
    create: (properties: { url: string; type: "popup"; width: number; height: number }) => Promise<{ id?: number } | undefined>;
    update: (id: number, properties: { focused: boolean }) => Promise<unknown>;
  };
  storage: {
    session: { get: (key: string) => Promise<Record<string, unknown>>; set: (items: Record<string, unknown>) => Promise<void> };
  };
  action: { setPopup: (details: { popup: string }) => Promise<void> };
  runtime: { getURL: (path: string) => string };
  /** Chrome and Edge. */
  sidePanel?: { setPanelBehavior: (behaviour: { openPanelOnActionClick: boolean }) => Promise<void> };
  /** Firefox. */
  sidebarAction?: { toggle: () => Promise<void> };
}

export interface ShellOptions {
  browser: ShellBrowser;
  /** The app page, as in the manifest: `app.html`. */
  page: string;
  /** A prefix for the keys this shell keeps, so that two apps do not meet: `myapp`. */
  name: string;
  /** The person's chosen view, read from the app's own storage. */
  chosenView: () => Promise<View | undefined>;
  /**
   * A copy of the view in `localStorage` (or any `Storage`): Firefox's sidebar toggle must run inside the click itself,
   * before storage can be read. Leave out where there is no `localStorage` (a service worker) and no sidebar.
   */
  mirror?: Pick<Storage, "getItem" | "setItem">;
  /** Size of the separate window. */
  window?: { width: number; height: number };
}

export interface Shell {
  /** Sets the toolbar button up for a view; run when the choice is made and when the extension starts. */
  applyView: (view: View) => Promise<void>;
  /** A click the browser did not answer itself (a pop-up, and Chrome's panel, open without this). */
  openFromButton: (search: string) => void;
  /** The app in a tab. */
  openApp: (search: string) => Promise<void>;
  /** The app in its own window; one already open is brought to the front, with its work in it. */
  openWindow: (search: string) => Promise<void>;
}

export function createShell(options: ShellOptions): Shell {
  const { browser, page, name, chosenView, mirror } = options;
  const size = options.window ?? { width: 960, height: 860 };
  const mirrorKey = `${name}.view`;
  const windowKey = `${name}.window`;
  const pageUrl = () => browser.runtime.getURL(`/${page}`);

  const openApp = async (search: string): Promise<void> => {
    await browser.tabs.create({ url: `${pageUrl()}${search}` });
  };

  const openWindow = async (search: string): Promise<void> => {
    const open = (await browser.storage.session.get(windowKey))[windowKey];
    if (typeof open === "number") {
      try {
        await browser.windows.update(open, { focused: true });
        return;
      } catch {
        // That window is gone.
      }
    }
    const query = new URLSearchParams(search);
    query.set("view", "window");
    const made = await browser.windows.create({ url: `${pageUrl()}?${query.toString()}`, type: "popup", ...size });
    await browser.storage.session.set({ [windowKey]: made?.id });
  };

  const applyView = async (view: View): Promise<void> => {
    try {
      mirror?.setItem(mirrorKey, view);
    } catch {
      // Storage may be blocked; the sidebar then opens from the stored choice like any other view.
    }
    await browser.action.setPopup({ popup: view === "popup" ? `${page}?view=popup` : "" });
    await browser.sidePanel?.setPanelBehavior({ openPanelOnActionClick: view === "panel" });
  };

  const mirrored = (): View => {
    try {
      return readView(mirror?.getItem(mirrorKey));
    } catch {
      return "tab";
    }
  };

  const openFromButton = (search: string): void => {
    if (browser.sidebarAction && mirrored() === "panel") {
      void browser.sidebarAction.toggle();
      return;
    }
    void (async () => {
      const view = (await chosenView()) ?? "tab";
      await (view === "window" ? openWindow : openApp)(search);
    })();
  };

  return { applyView, openFromButton, openApp, openWindow };
}
