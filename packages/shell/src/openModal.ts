import type { Focusable } from "./useEscape";

/** What is used of a `<dialog>` element. */
export interface ModalElement {
  showModal: () => void;
  close: () => void;
}

/** What is used of the element that had the focus before the dialog. */
export interface Opener extends Focusable {
  isConnected: boolean;
}

/**
 * Shows a native `<dialog>` as a modal one and puts the focus on the given answer, which should be the one that changes
 * nothing. The returned function closes the dialog and gives the focus back to what had it, if that is still on the
 * page; call it when the question goes away (`onBeforeUnmount`). `window.confirm` and `alert` are never needed.
 * Answer the dialog's `cancel` event (Esc) and its `close` event: a browser may close it on a second Esc without the
 * first. A toolbar pop-up closes when it loses the focus, so nothing there may depend on a dialog staying open.
 */
export function openModal(
  dialog: ModalElement,
  safe?: Focusable | null,
  page: { readonly activeElement: unknown } = document,
): () => void {
  const opener = page.activeElement as Partial<Opener> | null;
  dialog.showModal();
  safe?.focus();
  return () => {
    dialog.close();
    if (opener?.isConnected === true) {
      opener.focus?.();
    }
  };
}
