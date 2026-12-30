// The file names a profile's folder had when it was last opened, so that a settings page can show which files a rule
// matches. Kept in the browser's storage area given by the app and never exported.

/** What is used of `browser.storage.local`. */
export interface StorageArea {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
}

export interface Listing {
  /** The path of the folder, as shown to the person. */
  folder: string;
  names: string[];
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** The listing of one profile out of what the storage holds. */
export function readListing(stored: unknown, profileId: string): Listing | undefined {
  const { folder, names } = record(record(stored)[profileId]);
  return typeof folder === "string" && Array.isArray(names)
    ? { folder, names: names.filter((name): name is string => typeof name === "string") }
    : undefined;
}

/** The last change of each area and key: the next one reads only after it has written. */
const queues = new WeakMap<StorageArea, Map<string, Promise<void>>>();

function change(
  area: StorageArea,
  key: string,
  edit: (all: Record<string, unknown>) => Record<string, unknown>,
): Promise<void> {
  const keys = queues.get(area) ?? new Map<string, Promise<void>>();
  queues.set(area, keys);
  const next = (keys.get(key) ?? Promise.resolve())
    // The failure of the one before is its caller's to see.
    .catch(() => undefined)
    .then(async () => {
      const all = record((await area.get(key))[key]);
      await area.set({ [key]: edit(all) });
    });
  keys.set(key, next);
  return next;
}

export async function saveListing(
  area: StorageArea,
  key: string,
  profileId: string,
  folder: string,
  names: readonly string[],
): Promise<void> {
  await change(area, key, (all) => ({ ...all, [profileId]: { folder, names: [...names] } }));
}

export async function forgetListing(area: StorageArea, key: string, profileId: string): Promise<void> {
  await change(area, key, (all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== profileId)));
}
