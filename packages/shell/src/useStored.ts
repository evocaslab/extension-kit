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
  // What this page wrote and has not yet heard back, in order: an echo must not undo what was typed since.
  const pending: string[] = [];
  // What the storage holds, or will once the writes arrive: only a value that differs from it is written.
  let last: string | undefined;
  let unsubscribe: (() => void) | undefined;
  // Counts the stops: a load that was asked for before one of them is late.
  let stops = 0;
  const persist = (next: T | undefined) => {
    if (next === undefined) {
      return;
    }
    const text = options.canon(next);
    if (text !== last) {
      last = text;
      pending.push(text);
      void options.save(next);
    }
  };
  const watching = () => watch(value, persist, { deep: true });
  let unwatch: (() => void) | undefined = watching();
  return {
    value,
    start: async () => {
      const asked = stops;
      unwatch ??= watching();
      unsubscribe = options.onChange((raw) => {
        if (value.value === undefined) {
          return;
        }
        const next = options.read(raw);
        const text = options.canon(next);
        // The echo of a write also covers the earlier ones: the storage may say nothing of a write that changed nothing.
        const echoed = pending.indexOf(text);
        pending.splice(0, echoed + 1);
        if (echoed >= 0 && pending.length > 0) {
          return;
        }
        // The last write's echo, or another page's write: either way this is what the storage holds.
        last = text;
        if (text !== options.canon(value.value)) {
          value.value = next;
        }
      });
      const loaded = await options.load();
      if (asked === stops) {
        value.value = loaded;
      }
    },
    stop: () => {
      stops += 1;
      unsubscribe?.();
      unsubscribe = undefined;
      if (unwatch) {
        unwatch();
        unwatch = undefined;
        // A change the watcher has not run for yet.
        persist(value.value);
      }
      // No echo is heard from here on.
      pending.length = 0;
      last = undefined;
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
