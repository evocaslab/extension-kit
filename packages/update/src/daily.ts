// A remembered Nextcloud folder that is looked at once a day. The daily look never asks the person anything.
import { originPattern, parseFolderUrl } from "../../nextcloud/src/index";
import { toUpdateError, UpdateError } from "./errors";
import type { Update, Updater } from "./updater";

const DAY = 24 * 60 * 60 * 1000;

/** `browser.permissions`, as far as it is used here. */
export interface HostPermissions {
  contains(permissions: { origins: string[] }): Promise<boolean>;
  request(permissions: { origins: string[] }): Promise<boolean>;
}

/** `browser.storage.local`, as far as it is used here. */
export interface UpdateStorage {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface DailyOptions {
  updater: Pick<Updater, "find">;
  permissions: HostPermissions;
  storage: UpdateStorage;
  /** The storage keys of the folder's address and of the time of the last look (milliseconds). */
  keys: { address: string; checked: string };
  /** The clock (default `Date.now`). */
  now?: () => number;
}

export interface Look {
  /** The newer release; `undefined` when there is nothing new. */
  update: Update | undefined;
}

export interface DailyCheck {
  /** The remembered address, and when it was last looked at, successfully or not. */
  saved: () => Promise<{ address: string | undefined; checkedAt: number | undefined }>;
  /** Looks unless it did within a day, no folder is set or its server was never allowed: then `undefined`. */
  daily: () => Promise<Look | undefined>;
  /** Asks for access to the server, remembers the folder and looks. Must run straight from a click. */
  check: (address: string) => Promise<Look>;
  /** Forgets the address, which ends the daily looks. */
  forget: () => Promise<void>;
}

export function createDailyCheck({ updater, permissions, storage, keys, now = Date.now }: DailyOptions): DailyCheck {
  const typed = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      throw toUpdateError(error);
    }
  };
  const originsOf = (address: string) => ({ origins: [originPattern(parseFolderUrl(address))] });

  const look = async (address: string): Promise<Look> => {
    // Noted before looking: a server that fails is not asked again by every page that opens.
    await storage.set({ [keys.checked]: now() });
    return { update: await updater.find({ kind: "nextcloud", address }) };
  };

  const saved = async () => {
    const stored = await storage.get([keys.address, keys.checked]);
    const address = stored[keys.address];
    const checkedAt = stored[keys.checked];
    return {
      address: typeof address === "string" ? address : undefined,
      checkedAt: typeof checkedAt === "number" ? checkedAt : undefined,
    };
  };

  return {
    saved: () => typed(saved),
    daily: () =>
      typed(async () => {
        const { address, checkedAt } = await saved();
        // A time far in the future (the clock was moved back) does not stop the looks.
        if (address === undefined || (checkedAt !== undefined && Math.abs(now() - checkedAt) < DAY)) {
          return undefined;
        }
        return (await permissions.contains(originsOf(address))) ? look(address) : undefined;
      }),
    check: (address) =>
      typed(async () => {
        const folder = address.trim();
        // Nothing is awaited before the question: the click must still count.
        if (!(await permissions.request(originsOf(folder)))) {
          throw new UpdateError("access_denied");
        }
        await storage.set({ [keys.address]: folder });
        return look(folder);
      }),
    forget: () => typed(() => storage.remove([keys.address, keys.checked])),
  };
}
