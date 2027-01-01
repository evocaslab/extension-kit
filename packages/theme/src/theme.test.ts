import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { applyMode, contrastRatio, DARK, LIGHT, PAIRS, readMode, resolveMode, startTheme, TOKEN_NAMES } from "./index";
import type { Palette, Root } from "./index";

const css = readFileSync(new URL("tokens.css", import.meta.url), "utf8");

/** The `--kit-*` values inside the block that starts with `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--kit-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
}

describe("contrast of the tokens", () => {
  const cases: [string, Palette][] = [
    ["light", LIGHT],
    ["dark", DARK],
  ];

  it.each(cases)("every text pair of the %s palette reaches its minimum", (_, palette) => {
    for (const pair of PAIRS) {
      const ratio = contrastRatio(palette[pair.foreground], palette[pair.background]);
      expect(ratio, `${pair.foreground} on ${pair.background}`).toBeGreaterThanOrEqual(pair.minimum);
    }
  });

  it("computes the WCAG ratio", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
    expect(() => contrastRatio("red", "#fff")).toThrow(/not a #rrggbb/);
  });

  it("tokens.css carries exactly the palettes of tokens.ts", () => {
    expect(block(":root")).toEqual(LIGHT);
    expect(block(':root[data-theme="dark"]')).toMatchObject(DARK);
    expect(block(":root:not([data-theme])")).toEqual(DARK);
    expect(Object.keys(LIGHT)).toEqual([...TOKEN_NAMES]);
  });
});

describe("modes", () => {
  it("reads a stored value, system when unknown", () => {
    expect(readMode("dark")).toBe("dark");
    expect(readMode("sepia")).toBe("system");
    expect(readMode(null)).toBe("system");
  });

  it("resolves system by the system's choice", () => {
    expect(resolveMode("system", true)).toBe("dark");
    expect(resolveMode("system", false)).toBe("light");
    expect(resolveMode("light", true)).toBe("light");
  });

  it("sets and removes data-theme", () => {
    const root: Root = { dataset: {}, style: { colorScheme: "" } };
    expect(applyMode(root, "dark", false)).toBe("dark");
    expect(root.dataset).toEqual({ theme: "dark" });
    expect(root.style.colorScheme).toBe("dark");
    applyMode(root, "system", true);
    expect(root.dataset).toEqual({});
    expect(root.style.colorScheme).toBe("light dark");
  });
});

describe("startTheme", () => {
  type Listener = (event: Event) => void;

  function setup(initial?: string, storage?: Pick<Storage, "getItem" | "setItem">) {
    const root: Root = { dataset: {}, style: { colorScheme: "" } };
    const values = new Map<string, string>(initial ? [["k", initial]] : []);
    const media = { matches: false, listeners: new Set<Listener>() };
    const events = new Set<Listener>();
    const theme = startTheme({
      root,
      media: {
        get matches() {
          return media.matches;
        },
        addEventListener: (_: string, listener: Listener) => media.listeners.add(listener),
        removeEventListener: (_: string, listener: Listener) => media.listeners.delete(listener),
      } as never,
      storage: storage ?? { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) },
      key: "k",
      events: {
        addEventListener: (_: string, listener: Listener) => events.add(listener),
        removeEventListener: (_: string, listener: Listener) => events.delete(listener),
      },
    });
    return { root, values, media, events, theme };
  }

  it("applies the stored mode at once", () => {
    expect(setup("dark").root.dataset).toEqual({ theme: "dark" });
    expect(setup().root.dataset).toEqual({});
  });

  it("keeps a choice and follows another page's change", () => {
    const { root, values, events, theme } = setup();
    theme.setMode("light");
    expect(values.get("k")).toBe("light");
    expect(root.dataset.theme).toBe("light");
    values.set("k", "dark");
    for (const listener of events) {
      listener({ key: "k" } as unknown as Event);
    }
    expect(root.dataset.theme).toBe("dark");
    expect(theme.mode()).toBe("dark");
  });

  it("ignores another key and stops listening", () => {
    const { root, values, events, media, theme } = setup("light");
    values.set("k", "dark");
    for (const listener of events) {
      listener({ key: "other" } as unknown as Event);
    }
    expect(root.dataset.theme).toBe("light");
    expect(events.size).toBe(1);
    expect(media.listeners.size).toBe(1);
    theme.stop();
    expect(events.size + media.listeners.size).toBe(0);
  });

  it("falls back to system and still applies setMode when storage throws", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    const { root, theme } = setup(undefined, { getItem: blocked, setItem: blocked });
    expect(theme.mode()).toBe("system");
    expect(root.dataset).toEqual({});
    expect(root.style.colorScheme).toBe("light dark");
    theme.setMode("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
  });
});
