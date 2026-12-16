import { watch } from "vue";
import type { Ref } from "vue";

/** What is used of a button held by reference. */
export interface Focusable {
  focus: () => void;
}

/** What is used of the panel element. */
export interface KeyTarget {
  addEventListener: (type: "keydown", listener: (event: KeyboardEvent) => void) => void;
  removeEventListener: (type: "keydown", listener: (event: KeyboardEvent) => void) => void;
}

/** Esc pressed anywhere inside a panel (not on the whole page: several panels can ask at once) answers it. */
export function useEscape(panel: Readonly<Ref<KeyTarget | null>>, answer: () => void): void {
  watch(panel, (element, _, onCleanup) => {
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        answer();
      }
    };
    element?.addEventListener("keydown", listen);
    onCleanup(() => element?.removeEventListener("keydown", listen));
  });
}
