import { describe, expect, it } from "vitest";

import { openModal } from "./index";

function fakes(connected: boolean) {
  const calls: string[] = [];
  return {
    calls,
    dialog: { showModal: () => void calls.push("show"), close: () => void calls.push("close") },
    safe: { focus: () => void calls.push("safe") },
    page: { activeElement: { isConnected: connected, focus: () => void calls.push("opener") } },
  };
}

describe("openModal", () => {
  it("shows the dialog, focuses the safe answer and gives the focus back", () => {
    const { calls, dialog, safe, page } = fakes(true);
    const close = openModal(dialog, safe, page);
    expect(calls).toEqual(["show", "safe"]);
    close();
    expect(calls).toEqual(["show", "safe", "close", "opener"]);
  });

  it("leaves the focus alone when the opener is gone", () => {
    const { calls, dialog, page } = fakes(false);
    openModal(dialog, null, page)();
    expect(calls).toEqual(["show", "close"]);
  });
});
