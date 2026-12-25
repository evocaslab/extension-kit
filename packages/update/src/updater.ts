// Self-update of an unpacked extension: find a signed release, check it, write it over the extension's own folder and
// reload. The release check is the store client's, reading and writing are the kit's `nextcloud` and `shell`.
import { checkForUpdate, downloadUpdate } from "@evocaslab/extension-store-client";
import type { Changes, Channel, Release } from "@evocaslab/extension-store-client";

import { isOwnFolder, ReleaseWriteError, writeRelease } from "../../shell/src/release";
import { detailOf, toUpdateError, UpdateError } from "./errors";
import { openHandles } from "./handles";
import type { FolderHandle, HandlePlace } from "./handles";
import { openFiles, openSource, watch } from "./source";
import type { ReadFile, UpdateSource, Watched } from "./source";

/** What is used of the `browser` object. Methods, not properties: WXT narrows `getURL` to the names of the build. */
export interface UpdateBrowser {
  runtime: {
    getManifest(): { version: string; version_name?: string | undefined };
    getURL(path: string): string;
  };
}

export type FolderPicker = (options: { id: string; mode: "readwrite" }) => Promise<FolderHandle>;

export interface UpdaterOptions {
  browser: UpdateBrowser;
  /** The extension's id in `release.json`. */
  id: string;
  /** The publisher's public key: base64 of the raw 32 bytes, built into the extension. */
  publicKey: string;
  channel: Channel;
  /** Files at the top of a build besides the manifest: written after the rest, removed when a build lacks them. */
  pages: readonly string[];
  /** Where the chosen folder is kept in IndexedDB. */
  handle: HandlePlace;
  /** Loads the new build: keep what the app needs to open again, then `browser.runtime.reload()`. */
  reload: () => void | Promise<void>;
  /** No file of a release may be larger; counted while reading (default 32 MB). */
  maxBytes?: number;
  /** These default to the browser's own; a test stands in for them. */
  fetch?: typeof fetch;
  picker?: FolderPicker;
  indexedDB?: IDBFactory;
}

/** A newer release that passed every check, not written yet. */
export interface Update {
  release: Release;
  /** What installing it would change: files, and the permissions it adds. */
  changes: Changes;
  /** Writes it and reloads the extension. Must run from a click: the browser may ask for the folder or for permission. */
  install: () => Promise<void>;
}

export interface Updater {
  /** The newer release of a source; `undefined` when there is none. Writes nothing. */
  find: (source: UpdateSource) => Promise<Update | undefined>;
  /** The release in files a person chose; one that is not newer is refused as `not_newer`. Writes nothing. */
  prepare: (files: readonly File[]) => Promise<Update>;
  /** Asks for the extension's folder, proves that it is the one, and remembers it. Must run from a click. */
  chooseFolder: () => Promise<void>;
  /** The name of the remembered folder. */
  folderName: () => Promise<string | undefined>;
  forgetFolder: () => Promise<void>;
  /** Whether the folder on the disk holds another build than the one that is loaded, so that a reload is due. */
  reloadDue: () => Promise<boolean>;
}

const MAX_BYTES = 32 * 1024 * 1024;

const browserPicker = () => (globalThis as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;

/** Whether this browser can write to a chosen folder at all (Chrome and Edge can). */
export function canPickFolder(): boolean {
  return browserPicker() !== undefined;
}

async function typed<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toUpdateError(error);
  }
}

export function createUpdater(options: UpdaterOptions): Updater {
  const { runtime } = options.browser;
  const ask: typeof fetch = options.fetch ?? ((input, init) => fetch(input, init));
  const maxBytes = options.maxBytes ?? MAX_BYTES;
  const handles = openHandles(options.handle, () => options.indexedDB ?? indexedDB);

  /** A file of the extension's folder as it is on the disk now. */
  const readOwn = async (path: string): Promise<Uint8Array | undefined> => {
    const answer = await ask(runtime.getURL(`/${path}`), { cache: "no-store" }).catch(() => undefined);
    return answer?.ok ? new Uint8Array(await answer.arrayBuffer()) : undefined;
  };
  const readOwnText = async (path: string): Promise<string | undefined> => {
    const bytes = await readOwn(path);
    return bytes && new TextDecoder().decode(bytes);
  };

  const pick = async (): Promise<FolderHandle> => {
    const picker = options.picker ?? browserPicker();
    if (!picker) {
      throw new UpdateError("no_picker");
    }
    try {
      return await picker({ id: "extension", mode: "readwrite" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new UpdateError("no_folder", {}, error);
      }
      throw error;
    }
  };

  const allowWriting = async (folder: FolderHandle): Promise<void> => {
    const mode = { mode: "readwrite" } as const;
    let state = await folder.queryPermission(mode);
    if (state !== "granted") {
      try {
        state = await folder.requestPermission(mode);
      } catch (error) {
        // The click no longer counts.
        throw new UpdateError("folder_denied", { detail: detailOf(error) }, error);
      }
    }
    if (state !== "granted") {
      throw new UpdateError("folder_denied");
    }
  };

  const proveOwn = async (folder: FolderHandle): Promise<void> => {
    let own: boolean;
    try {
      own = await isOwnFolder(folder, readOwnText);
    } catch (error) {
      throw new UpdateError("write_failed", { detail: detailOf(error) }, error);
    }
    if (!own) {
      throw new UpdateError("wrong_folder");
    }
  };

  const write = async (folder: FolderHandle, files: ReadonlyMap<string, Uint8Array>): Promise<void> => {
    try {
      await writeRelease(folder, files, { pages: options.pages });
    } catch (error) {
      const path = error instanceof ReleaseWriteError ? { path: error.path } : {};
      throw new UpdateError("write_failed", { ...path, detail: detailOf(error) }, error);
    }
  };

  const install = async (files: ReadonlyMap<string, Uint8Array>): Promise<void> => {
    // The questions first, while the click still counts. A folder that cannot be looked up is asked for.
    const kept = await handles.get().catch(() => undefined);
    const folder = kept ?? (await pick());
    await allowWriting(folder);
    try {
      await proveOwn(folder);
    } catch (error) {
      // Moved, gone or wrong: the next click asks for the folder again.
      await handles.remove().catch(() => undefined);
      throw error;
    }
    if (!kept) {
      // Before writing: when that stops, the next click goes on in the same folder. Only a convenience: without it the
      // folder is asked for again.
      await handles.put(folder).catch(() => undefined);
    }
    await write(folder, files);
    await options.reload();
  };

  /** The one way to an `Update`: signature, id, channel, newer version, size, hash and the manifest inside, in this order. */
  const check = async (read: ReadFile, watched?: Watched): Promise<Update | undefined> => {
    // The store client words every failed read alike; what really happened is kept here.
    const failed: unknown[] = [];
    const manifest = runtime.getManifest();
    const from = {
      baseUrl: "release:",
      publicKey: options.publicKey,
      extensionId: options.id,
      channel: options.channel,
      installedVersion: manifest.version,
      now: Date.now,
      fetch: async (url: string): Promise<Response> => {
        try {
          return await read(decodeURIComponent(url.slice(url.lastIndexOf("/") + 1)));
        } catch (error) {
          failed.push(error);
          throw error;
        }
      },
    };
    try {
      const { release } = await checkForUpdate(from);
      if (!release) {
        return undefined;
      }
      const { changes, files } = await downloadUpdate(from, release, { manifest, read: readOwn });
      return { release, changes, install: () => typed(() => install(files)) };
    } catch (error) {
      throw toUpdateError(failed[0] ?? error, watched?.trouble);
    }
  };

  return {
    find: async (source) => {
      const watched = watch(ask, maxBytes);
      let read: ReadFile;
      try {
        read = await openSource(source, watched);
      } catch (error) {
        throw toUpdateError(error, watched.trouble);
      }
      return check(read, watched);
    },
    prepare: async (files) => {
      const update = await check(openFiles(files, maxBytes));
      if (!update) {
        throw new UpdateError("not_newer");
      }
      return update;
    },
    chooseFolder: () =>
      typed(async () => {
        const folder = await pick();
        await allowWriting(folder);
        await proveOwn(folder);
        await handles.put(folder);
      }),
    folderName: () => typed(async () => (await handles.get())?.name),
    forgetFolder: () => typed(() => handles.remove()),
    reloadDue: async () => {
      const loaded = runtime.getManifest().version_name;
      if (!loaded) {
        return false;
      }
      try {
        const file: unknown = JSON.parse((await readOwnText("build.json")) ?? "null");
        const build = typeof file === "object" && file !== null && "build" in file ? file.build : undefined;
        return typeof build === "string" && build !== loaded;
      } catch {
        // The folder is being replaced this moment; the next look will tell.
        return false;
      }
    },
  };
}
