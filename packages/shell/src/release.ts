// Writing an update into the extension's own (unpacked) folder through the File System Access API. Each file is replaced
// as a whole when its stream closes; `manifest.json` goes last, so that a run that stops half way leaves the old
// manifest, and running the update again finishes the job. When all is written, files of the earlier build are removed.

/** The part of the directory handle used here (lets a test stand in for the browser). */
export interface Dir {
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<Dir>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileEntry>;
  removeEntry: (name: string) => Promise<void>;
  /** The names of the files and folders inside. */
  keys: () => AsyncIterable<string>;
}

export interface FileEntry {
  createWritable: () => Promise<{
    write: (data: Uint8Array<ArrayBuffer>) => Promise<void>;
    close: () => Promise<void>;
    /** Gives the file up after a failure, which frees its lock (the browser's stream has it). */
    abort?: () => Promise<void>;
  }>;
}

/** What a build of the extension consists of; nothing outside it is ever removed. */
export interface ReleaseLayout {
  /** Files at the top that a build owns besides the manifest (`app.html`, `background.js`): removed when a build lacks them. */
  pages: readonly string[];
  /** Folders of build-tool output whose files are named `name-<8 characters of hash>.ext` (default `assets`, `chunks`). */
  hashedFolders?: readonly string[];
}

/** The error of a file that could not be written. */
export class ReleaseWriteError extends Error {
  constructor(
    readonly path: string,
    readonly detail: string,
  ) {
    super(`${path}: ${detail}`);
    this.name = "ReleaseWriteError";
  }
}

const HASHED = /^[\w.-]+-[\w-]{8}\.(?:css|js|wasm|woff2)$/;

async function writeFile(root: Dir, path: string, data: Uint8Array): Promise<void> {
  const segments = path.split("/");
  const name = segments.pop() ?? path;
  let dir = root;
  for (const segment of segments) {
    dir = await dir.getDirectoryHandle(segment, { create: true });
  }
  const stream = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try {
    await stream.write(data.slice());
    await stream.close();
  } catch (error) {
    await stream.abort?.().catch(() => undefined);
    throw error;
  }
}

/** Code and pages before the files that name them, the manifest last. */
function rank(path: string, layout: ReleaseLayout): number {
  if (path === "manifest.json") {
    return 2;
  }
  return path.endsWith(".html") || layout.pages.includes(path) ? 1 : 0;
}

async function namesIn(dir: Dir): Promise<string[]> {
  const names: string[] = [];
  for await (const name of dir.keys()) {
    names.push(name);
  }
  return names;
}

async function remove(dir: Dir, name: string): Promise<void> {
  await dir.removeEntry(name).catch(() => undefined);
}

/** The folder, or `undefined` when there is none (or `name` is a file). */
async function folderIn(root: Dir, name: string): Promise<Dir | undefined> {
  return root.getDirectoryHandle(name).catch(() => undefined);
}

async function removeStale(root: Dir, files: ReadonlyMap<string, Uint8Array>, layout: ReleaseLayout): Promise<void> {
  for (const folder of layout.hashedFolders ?? ["assets", "chunks"]) {
    const dir = await folderIn(root, folder);
    if (dir) {
      for (const name of await namesIn(dir)) {
        if (HASHED.test(name) && !files.has(`${folder}/${name}`)) {
          await remove(dir, name);
        }
      }
    }
  }
  const locales = await folderIn(root, "_locales");
  if (locales) {
    for (const language of await namesIn(locales)) {
      if (files.has(`_locales/${language}/messages.json`)) {
        continue;
      }
      const dir = await folderIn(locales, language);
      // Only a folder that holds nothing but the catalogue: the browser refuses a locale folder without one.
      if (dir && (await namesIn(dir)).join() === "messages.json") {
        await remove(dir, "messages.json");
        await remove(locales, language);
      }
    }
  }
  for (const name of layout.pages) {
    if (!files.has(name)) {
      await remove(root, name);
    }
  }
}

/** Writes the build (path to bytes) into `root`, then removes what the earlier build had and this one does not. */
export async function writeRelease(
  root: Dir,
  files: ReadonlyMap<string, Uint8Array>,
  layout: ReleaseLayout,
): Promise<void> {
  const paths = [...files.keys()].sort((a, b) => rank(a, layout) - rank(b, layout) || a.localeCompare(b));
  for (const path of paths) {
    try {
      await writeFile(root, path, files.get(path) ?? new Uint8Array());
    } catch (e) {
      throw new ReleaseWriteError(path, e instanceof Error ? e.message : String(e));
    }
  }
  // The new build is complete: a leftover that cannot be removed does no harm, so it never fails the update.
  await removeStale(root, files, layout).catch(() => undefined);
}

/**
 * Whether `root` is the folder the running extension is served from: a file written there must be readable at the
 * extension's own address (`read` fetches it).
 */
export async function isOwnFolder(root: Dir, read: (path: string) => Promise<string | undefined>): Promise<boolean> {
  const name = `update-probe-${crypto.randomUUID()}.txt`;
  try {
    await writeFile(root, name, new TextEncoder().encode(name));
    return (await read(name)) === name;
  } finally {
    await root.removeEntry(name).catch(() => undefined);
  }
}
