// A value kept in the browser's storage as a page sees it: read once, saved on every change, and taken over when
// another page or the service worker writes it.
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Ref } from "vue";

export interface StoredOptions<T> {
  /** Reads the stored value; also where one-time preparation of it belongs. */
  load: () => Promise<T>;
  save: (value: T) => Promise<void>;
  /** Makes a value of what another page wrote (what `onChange` hands over). */
  read: (raw: unknown) => T;
  /** The same text for the same value, whatever order the storage gives the keys back in. */
  canon: (value: T) => string;
  /**
   * Calls `listener` with the new raw value whenever another page writes it; returns the way to stop. Filter by key and
   * area here (`browser.storage.onChanged`).
   */
  onChange: (listener: (raw: unknown) => void) => () => void;
}

export interface Stored<T> {
  value: Ref<T | undefined>;
  start: () => Promise<void>;
  stop: () => void;
}

/** The logic without Vue's lifecycle: `start` once the page is ready, `stop` when it goes. */
export function syncStored<T>(options: StoredOptions<T>): Stored<T> {
  const value = ref<T>();
  // What this page wrote and has not yet heard back: an echo must not undo what was typed since.
  const written = new Set<string>();
  let unsubscribe: (() => void) | undefined;
  watch(
    value,
    (next) => {
      if (next !== undefined) {
        written.add(options.canon(next));
        void options.save(next);
      }
    },
    { deep: true },
  );
  return {
    value,
    start: async () => {
      unsubscribe = options.onChange((raw) => {
        if (value.value === undefined) {
          return;
        }
        const next = options.read(raw);
        const text = options.canon(next);
        if (!written.delete(text) && text !== options.canon(value.value)) {
          value.value = next;
        }
      });
      value.value = await options.load();
    },
    stop: () => {
      unsubscribe?.();
      unsubscribe = undefined;
    },
  };
}

/** `syncStored` for a component: starts when it is mounted and stops before it is unmounted. */
export function useStored<T>(options: StoredOptions<T>): Ref<T | undefined> {
  const stored = syncStored(options);
  onMounted(stored.start);
  onBeforeUnmount(stored.stop);
  return stored.value;
}
