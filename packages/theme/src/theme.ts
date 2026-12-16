// The colour mode: system, light or dark. The choice is kept in a storage area given by the app, and every page applies
// it as `data-theme` on <html>; without the attribute the page follows the system (tokens.css).

export const MODES = ["system", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];
export type Applied = "light" | "dark";

/** A stored value as a mode; anything unknown is `system`. */
export function readMode(value: unknown): Mode {
  return MODES.find((mode) => mode === value) ?? "system";
}

/** The mode actually shown. */
export function resolveMode(mode: Mode, systemDark: boolean): Applied {
  return mode === "system" ? (systemDark ? "dark" : "light") : mode;
}

/** What is used of the root element. */
export interface Root {
  dataset: Record<string, string | undefined>;
  style: { colorScheme: string };
}

/** Sets `data-theme` for a chosen mode (removes it for `system`) and `color-scheme`; returns what is shown. */
export function applyMode(root: Root, mode: Mode, systemDark: boolean): Applied {
  const shown = resolveMode(mode, systemDark);
  if (mode === "system") {
    Reflect.deleteProperty(root.dataset, "theme");
  } else {
    root.dataset.theme = mode;
  }
  root.style.colorScheme = mode === "system" ? "light dark" : mode;
  return shown;
}

export interface ThemeOptions {
  /** Usually `document.documentElement`. */
  root: Root;
  /** Usually `matchMedia("(prefers-color-scheme: dark)")`. */
  media: Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">;
  /** Usually `localStorage`; the choice is a plain string under `key`. */
  storage: Pick<Storage, "getItem" | "setItem">;
  key: string;
  /** Usually `globalThis`: another page's change arrives as a `storage` event. */
  events: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}

export interface Theme {
  mode: () => Mode;
  setMode: (mode: Mode) => void;
  stop: () => void;
}

/** Applies the stored mode now and again when the system's or another page's choice changes. */
export function startTheme(options: ThemeOptions): Theme {
  const { root, media, storage, key, events } = options;
  const stored = (): Mode => {
    try {
      return readMode(storage.getItem(key));
    } catch {
      return "system";
    }
  };
  const paint = () => applyMode(root, stored(), media.matches);
  const onStorage = (event: Event) => {
    const changed = (event as Partial<StorageEvent>).key;
    if (changed === undefined || changed === null || changed === key) {
      paint();
    }
  };
  paint();
  media.addEventListener("change", paint);
  events.addEventListener("storage", onStorage);
  return {
    mode: stored,
    setMode: (mode) => {
      try {
        storage.setItem(key, mode);
      } catch {
        // Storage may be blocked; the mode still applies to this page.
      }
      applyMode(root, mode, media.matches);
    },
    stop: () => {
      media.removeEventListener("change", paint);
      events.removeEventListener("storage", onStorage);
    },
  };
}
