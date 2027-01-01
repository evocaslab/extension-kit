import { describe, expect, it } from "vitest";

import { isOwnFolder, ReleaseWriteError, writeRelease } from "./index";
import type { Dir, ReleaseLayout } from "./index";

/** A folder in memory that behaves like the browser's handle for what the writer uses. */
class Fake implements Dir {
  readonly folders = new Map<string, Fake>();
  readonly files = new Map<string, Uint8Array>();
  failOn = "";
  failKeys = false;

  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Dir> {
    let found = this.folders.get(name);
    if (!found && options?.create === true) {
      found = new Fake();
      this.folders.set(name, found);
    }
    return found ? Promise.resolve(found) : Promise.reject(new Error("NotFoundError"));
  }

  getFileHandle(name: string) {
    if (name === this.failOn) {
      return Promise.reject(new Error("denied"));
    }
    let data = new Uint8Array();
    return Promise.resolve({
      createWritable: () =>
        Promise.resolve({
          write: (chunk: Uint8Array) => {
            data = chunk.slice();
            return Promise.resolve();
          },
          close: () => {
            this.files.set(name, data);
            return Promise.resolve();
          },
        }),
    });
  }

  removeEntry(name: string): Promise<void> {
    const folder = this.folders.get(name);
    if (folder && (folder.files.size > 0 || folder.folders.size > 0)) {
      return Promise.reject(new Error("InvalidModificationError"));
    }
    return this.files.delete(name) || this.folders.delete(name)
      ? Promise.resolve()
      : Promise.reject(new Error("NotFoundError"));
  }

  async *keys() {
    if (this.failKeys) {
      throw new Error("cannot list");
    }
    yield* await Promise.resolve([...this.folders.keys(), ...this.files.keys()]);
  }

  all(prefix = ""): string[] {
    return [
      ...[...this.files.keys()].map((name) => prefix + name),
      ...[...this.folders].flatMap(([name, folder]) => [`${prefix}${name}/`, ...folder.all(`${prefix}${name}/`)]),
    ].sort();
  }
}

const bytes = (text: string) => new TextEncoder().encode(text);
const release = (paths: string[]) => new Map(paths.map((path) => [path, bytes(path)]));
const layout: ReleaseLayout = { pages: ["app.html", "options.html", "background.js", "build.json"] };

const OLD = [
  "manifest.json",
  "build.json",
  "app.html",
  "options.html",
  "background.js",
  "assets/page-AAAAAAAA.css",
  "chunks/app-BBBB_-BB.js",
  "_locales/en/messages.json",
  "_locales/de/messages.json",
];
const NEW = [
  "manifest.json",
  "build.json",
  "app.html",
  "background.js",
  "assets/page-CCCCCCCC.css",
  "chunks/app-DDDDDDDD.js",
  "_locales/en/messages.json",
];

describe("writing an update", () => {
  it("leaves no file of the earlier build that the new one does not have", async () => {
    const root = new Fake();
    await writeRelease(root, release(OLD), layout);
    await writeRelease(root, release(NEW), layout);
    expect(root.all()).toEqual([...NEW, "assets/", "chunks/", "_locales/", "_locales/en/"].sort());
  });

  it("removes nothing that is not the extension's own", async () => {
    const root = new Fake();
    const own = [
      ".app-folder",
      "notes.txt",
      "report.docx",
      "popup.html",
      "assets/photo.png",
      "assets/my-own.css",
      "chunks/notes.txt",
      "backup/app-EEEEEEEE.js",
      "_locales/fr/messages.json",
      "_locales/fr/draft.json",
    ];
    await writeRelease(root, release(own), layout);
    await writeRelease(root, release(NEW), layout);
    for (const path of own) {
      expect(root.all()).toContain(path);
    }
  });

  it("removes nothing when the update stops half way, and names the file", async () => {
    const root = new Fake();
    await writeRelease(root, release(OLD), layout);
    root.failOn = "manifest.json";
    await expect(writeRelease(root, release(NEW), layout)).rejects.toThrow(ReleaseWriteError);
    await expect(writeRelease(root, release(NEW), layout)).rejects.toMatchObject({
      path: "manifest.json",
      detail: "denied",
    });
    expect(root.all()).toContain("options.html");
    expect(root.all()).toContain("assets/page-AAAAAAAA.css");
  });

  it.each(["write", "close"])("aborts the stream when %s fails, and reports that error", async (step) => {
    const root = new Fake();
    let aborted = 0;
    const failing = (name: string) => (name === step ? Promise.reject(new Error(`${name} failed`)) : Promise.resolve());
    root.getFileHandle = () =>
      Promise.resolve({
        createWritable: () =>
          Promise.resolve({
            write: () => failing("write"),
            close: () => failing("close"),
            abort: () => {
              aborted += 1;
              return Promise.reject(new Error("abort failed"));
            },
          }),
      });
    await expect(writeRelease(root, release(["a.js"]), layout)).rejects.toMatchObject({ detail: `${step} failed` });
    expect(aborted).toBe(1);
  });

  it("writes the manifest last", async () => {
    const order: string[] = [];
    const root = new Fake();
    const original = root.getFileHandle.bind(root);
    root.getFileHandle = (name: string) => {
      order.push(name);
      return original(name);
    };
    await writeRelease(root, release(["manifest.json", "z.js", "app.html", "a.txt"]), layout);
    expect(order).toEqual(["a.txt", "z.js", "app.html", "manifest.json"]);
  });

  it("still succeeds when listing a folder for stale cleanup fails", async () => {
    const root = new Fake();
    await writeRelease(root, release(OLD), layout);
    const assets = root.folders.get("assets");
    expect(assets).toBeDefined();
    if (assets) {
      assets.failKeys = true;
    }
    await expect(writeRelease(root, release(NEW), layout)).resolves.toBeUndefined();
    for (const path of NEW) {
      expect(root.all()).toContain(path);
    }
  });
});

describe("isOwnFolder", () => {
  it("is true when the probe file can be read back at the extension's address, and cleans up", async () => {
    const root = new Fake();
    await expect(isOwnFolder(root, (path) => Promise.resolve(path))).resolves.toBe(true);
    await expect(isOwnFolder(root, () => Promise.resolve(undefined))).resolves.toBe(false);
    expect(root.all()).toEqual([]);
  });

  it("keeps the write error when removing an uncreated probe fails", async () => {
    const root = new Fake();
    root.getFileHandle = () => Promise.reject(new Error("read-only"));
    await expect(isOwnFolder(root, () => Promise.resolve(undefined))).rejects.toThrow("read-only");
  });
});
