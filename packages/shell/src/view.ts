// Where the app opens. One app page is shown in a tab, a separate window, the toolbar pop-up or the side panel, as the
// person chose; the pop-up and the panel are set up in the browser, so they open without the background script's help.

export const VIEWS = ["tab", "popup", "panel", "window"] as const;
export type View = (typeof VIEWS)[number];

/** A stored value as a view; anything unknown is `fallback`. */
export function readView(value: unknown, fallback: View = "tab"): View {
  return VIEWS.find((view) => view === value) ?? fallback;
}

/** The view a page was opened in, from its address (`?view=popup`); `fallback` when it says nothing. */
export function viewOf(search: string, fallback: View = "tab"): View {
  return readView(new URLSearchParams(search).get("view"), fallback);
}

/**
 * The `?<param>=<address>` part that hands the current tab to the app, for a tab whose address `matches`; else nothing.
 * Example: `tabContext(url, "folder", (u) => u.includes("/apps/files"))`.
 */
export function tabContext(tabUrl: string | undefined, param: string, matches: (url: string) => boolean): string {
  return tabUrl !== undefined && matches(tabUrl) ? `?${param}=${encodeURIComponent(tabUrl)}` : "";
}

/**
 * The value of `param` that a button passed, or for the pop-up and the panel (which have no say in the address) the
 * current tab's, through `fromTab`.
 */
export async function contextFromButton(
  search: string,
  param: string,
  fromTab: () => Promise<string | null>,
): Promise<string | null> {
  const params = new URLSearchParams(search);
  const view = viewOf(search);
  if (params.has(param) || (view !== "popup" && view !== "panel")) {
    return params.get(param);
  }
  return fromTab();
}
