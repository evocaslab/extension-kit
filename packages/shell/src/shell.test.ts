import { nextTick, ref } from "vue";
import { describe, expect, it } from "vitest";

import { contextFromButton, createShell, readView, tabContext, viewOf } from "./index";
import type { ShellBrowser, View } from "./index";
import { syncStored, useEscape } from "./vue";
import type { KeyTarget } from "./vue";

describe("views", () => {
  it("reads the view from the address, a tab when it says nothing", () => {
    expect(viewOf("?view=popup")).toBe("popup");
    expect(viewOf("?view=window&x=1")).toBe("window");
    expect(viewOf("?view=other")).toBe("tab");
    expect(viewOf("")).toBe("tab");
    expect(viewOf("", "panel")).toBe("panel");
    expect(readView("panel")).toBe("panel");
    expect(readView(3)).toBe("tab");
  });

  it("hands the current tab to the app only when it matches", () => {
    const matches = (url: string) => url.includes("/apps/files");
    expect(tabContext("https://x.org/apps/files/?dir=/a", "folder", matches)).toBe(
      "?folder=https%3A%2F%2Fx.org%2Fapps%2Ffiles%2F%3Fdir%3D%2Fa",
    );
    expect(tabContext("https://x.org/other", "folder", matches)).toBe("");
    expect(tabContext(undefined, "folder", matches)).toBe("");
  });

  it("asks the tab only for the pop-up and the panel, and only when the address has no value", async () => {
    const fromTab = () => Promise.resolve("from-tab");
    await expect(contextFromButton("?folder=given&view=popup", "folder", fromTab)).resolves.toBe("given");
    await expect(contextFromButton("?view=popup", "folder", fromTab)).resolves.toBe("from-tab");
    await expect(contextFromButton("?view=panel", "folder", fromTab)).resolves.toBe("from-tab");
    await expect(contextFromButton("?view=tab", "folder", fromTab)).resolves.toBeNull();
  });
});

function fakeBrowser(options: { firefox?: boolean; windowGone?: boolean } = {}) {
  const calls: string[] = [];
  const session: Record<string, unknown> = {};
  const browser: ShellBrowser = {
    tabs: { create: (p) => (calls.push(`tab ${p.url}`), Promise.resolve()) },
    windows: {
      create: (p) => (calls.push(`window ${p.url} ${String(p.width)}x${String(p.height)}`), Promise.resolve({ id: 7 })),
      update: (id) =>
        options.windowGone === true
          ? Promise.reject(new Error("gone"))
          : (calls.push(`focus ${String(id)}`), Promise.resolve()),
    },
    storage: {
      session: {
        get: (key) => Promise.resolve(key in session ? { [key]: session[key] } : {}),
        set: (items) => (Object.assign(session, items), Promise.resolve()),
      },
    },
    action: { setPopup: (d) => (calls.push(`popup "${d.popup}"`), Promise.resolve()) },
    runtime: { getURL: (path) => `chrome-extension://id${path}` },
    sidePanel: { setPanelBehavior: (b) => (calls.push(`panel ${String(b.openPanelOnActionClick)}`), Promise.resolve()) },
    ...(options.firefox === true
      ? { sidebarAction: { toggle: () => (calls.push("toggle"), Promise.resolve()) } }
      : {}),
  };
  return { browser, calls };
}

function shellFor(view: View | undefined, extra: Parameters<typeof fakeBrowser>[0] = {}) {
  const { browser, calls } = fakeBrowser(extra);
  const store = new Map<string, string>();
  const shell = createShell({
    browser,
    page: "app.html",
    name: "demo",
    chosenView: () => Promise.resolve(view),
    mirror: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  });
  return { shell, calls, store };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the toolbar button", () => {
  it("sets the pop-up and the panel for a view, and keeps a copy of the view", async () => {
    const { shell, calls, store } = shellFor(undefined);
    await shell.applyView("popup");
    await shell.applyView("panel");
    expect(calls).toEqual(['popup "app.html?view=popup"', "panel false", 'popup ""', "panel true"]);
    expect(store.get("demo.view")).toBe("panel");
  });

  it("opens a tab by default and a window when chosen", async () => {
    const tab = shellFor(undefined);
    tab.shell.openFromButton("?x=1");
    await settle();
    expect(tab.calls).toEqual(["tab chrome-extension://id/app.html?x=1"]);
    const win = shellFor("window");
    win.shell.openFromButton("?x=1");
    await settle();
    expect(win.calls).toEqual(["window chrome-extension://id/app.html?x=1&view=window 960x860"]);
  });

  it("brings an open window to the front, and makes a new one when it is gone", async () => {
    const open = shellFor("window");
    await open.shell.openWindow("");
    await open.shell.openWindow("");
    expect(open.calls[1]).toBe("focus 7");
    const gone = shellFor("window", { windowGone: true });
    await gone.shell.openWindow("");
    await gone.shell.openWindow("");
    expect(gone.calls.filter((call) => call.startsWith("window "))).toHaveLength(2);
  });

  it("toggles Firefox's sidebar from the copy, without reading storage", async () => {
    const { shell, calls } = shellFor("tab", { firefox: true });
    await shell.applyView("panel");
    calls.length = 0;
    shell.openFromButton("");
    await settle();
    expect(calls).toEqual(["toggle"]);
  });
});

describe("useEscape", () => {
  it("answers Esc inside the panel and stops when the panel goes", async () => {
    const listeners = new Set<(event: KeyboardEvent) => void>();
    const element: KeyTarget = {
      addEventListener: (_, listener) => listeners.add(listener),
      removeEventListener: (_, listener) => listeners.delete(listener),
    };
    const panel = ref<KeyTarget | null>(null);
    let answered = 0;
    useEscape(panel, () => (answered += 1));
    panel.value = element;
    await nextTick();
    for (const listener of listeners) {
      listener({ key: "a" } as KeyboardEvent);
      listener({ key: "Escape" } as KeyboardEvent);
    }
    expect(answered).toBe(1);
    panel.value = null;
    await nextTick();
    expect(listeners.size).toBe(0);
  });
});

describe("syncStored", () => {
  interface Doc {
    a: number;
    b: number;
  }

  function setup() {
    const saved: Doc[] = [];
    let push: ((raw: unknown) => void) | undefined;
    const stored = syncStored<Doc>({
      load: () => Promise.resolve({ a: 1, b: 2 }),
      save: (value) => (saved.push({ ...value }), Promise.resolve()),
      read: (raw) => raw as Doc,
      canon: (value) => JSON.stringify([value.a, value.b]),
      onChange: (listener) => {
        push = listener;
        return () => (push = undefined);
      },
    });
    return { stored, saved, push: (raw: unknown) => push?.(raw), listening: () => push !== undefined };
  }

  it("loads, saves a change and takes over another page's change", async () => {
    const { stored, saved, push } = setup();
    await stored.start();
    await nextTick();
    expect(stored.value.value).toEqual({ a: 1, b: 2 });
    // Our own load is written back once and its echo is ignored.
    push({ a: 1, b: 2 });
    stored.value.value = { a: 5, b: 2 };
    await nextTick();
    expect(saved.at(-1)).toEqual({ a: 5, b: 2 });
    push({ a: 5, b: 2 });
    expect(stored.value.value).toEqual({ a: 5, b: 2 });
    push({ a: 9, b: 9 });
    expect(stored.value.value).toEqual({ a: 9, b: 9 });
  });

  it("ignores a change before the first load and after stop", async () => {
    const { stored, push, listening } = setup();
    const started = stored.start();
    push({ a: 3, b: 3 });
    await started;
    expect(stored.value.value).toEqual({ a: 1, b: 2 });
    stored.stop();
    expect(listening()).toBe(false);
  });

  it("ignores a load that arrives after stop", async () => {
    const { stored, saved } = setup();
    const started = stored.start();
    stored.stop();
    await started;
    await nextTick();
    expect(stored.value.value).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("saves nothing after stop, and works again after another start", async () => {
    const { stored, saved, push } = setup();
    await stored.start();
    await nextTick();
    stored.stop();
    stored.value.value = { a: 7, b: 7 };
    await nextTick();
    expect(saved).toEqual([{ a: 1, b: 2 }]);
    await stored.start();
    await nextTick();
    expect(stored.value.value).toEqual({ a: 1, b: 2 });
    stored.value.value = { a: 8, b: 8 };
    await nextTick();
    expect(saved.at(-1)).toEqual({ a: 8, b: 8 });
    push({ a: 8, b: 8 });
    push({ a: 9, b: 9 });
    expect(stored.value.value).toEqual({ a: 9, b: 9 });
  });

  it("saves a change made just before stop", async () => {
    const { stored, saved } = setup();
    await stored.start();
    await nextTick();
    stored.value.value = { a: 6, b: 2 };
    stored.stop();
    await nextTick();
    expect(saved).toEqual([
      { a: 1, b: 2 },
      { a: 6, b: 2 },
    ]);
  });

  /** A storage that tells of each write only when `echo` is called, in the order of the writes. */
  async function delayed() {
    const { stored, saved, push } = setup();
    await stored.start();
    await nextTick();
    let heard = 0;
    const echo = async (most = 50) => {
      for (let n = 0; n < most && heard < saved.length; n += 1) {
        push(saved[heard++]);
        await nextTick();
      }
    };
    const set = async (a: number) => {
      stored.value.value = { a, b: 2 };
      await nextTick();
    };
    return { stored, saved, push, echo, set };
  }

  it("writes each change once and keeps the last one, however late the echoes come", async () => {
    const { stored, saved, echo, set } = await delayed();
    // Back and forth between two values before the storage has told of the first write.
    for (const a of [3, 4, 3, 4]) {
      await set(a);
    }
    await echo();
    expect(saved.map((doc) => doc.a)).toEqual([1, 3, 4, 3, 4]);
    expect(stored.value.value).toEqual({ a: 4, b: 2 });
  });

  it("does not write back another page's change", async () => {
    const { saved, push } = await delayed();
    push({ a: 9, b: 9 });
    await nextTick();
    expect(saved).toHaveLength(1);
  });

  it("ends with the stored value when another page wrote just before this one", async () => {
    const { stored, saved, push, echo, set } = await delayed();
    await echo();
    await set(5);
    push({ a: 9, b: 9 });
    await nextTick();
    await echo();
    expect(stored.value.value).toEqual({ a: 5, b: 2 });
    expect(saved).toHaveLength(2);
  });

  it("takes another page's change after a write the storage never told of", async () => {
    const { stored, push, set } = await delayed();
    // Chrome says nothing of a write that changes nothing, such as the one after the load.
    await set(5);
    push({ a: 5, b: 2 });
    push({ a: 1, b: 2 });
    expect(stored.value.value).toEqual({ a: 1, b: 2 });
  });
});
