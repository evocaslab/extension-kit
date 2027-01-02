// The whole path of an update over stand-ins for the browser: a server, a folder in memory and IndexedDB. The keys are
// made when the tests run and never stored.
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { deflateRawSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NextcloudError } from "../../nextcloud/src/index";
import { canPickFolder, createDailyCheck, createUpdater } from "./index";
import type { FolderHandle, UpdaterOptions, UpdateSource } from "./index";

const OWN = "chrome-extension://own/";
const CLOUD: UpdateSource = { kind: "nextcloud", address: "https://cloud.example.org/apps/files/files?dir=/Updates" };
const DAV = "https://cloud.example.org/remote.php/dav/files/u/Updates/";
const SHARE: UpdateSource = {
  kind: "base",
  address: "https://files.example.org/public.php/webdav/",
  headers: { Authorization: "Basic abc" },
};
const PLACE = { database: "db", store: "handles", key: "extension" };

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PUBLIC = Buffer.from(publicKey.export({ format: "jwk" }).x ?? "", "base64url").toString("base64");
const OTHER_KEY = generateKeyPairSync("ed25519").privateKey;

type Files = Record<string, string>;

/** A folder in memory that behaves like the browser's handle for what the updater uses. */
class Folder implements FolderHandle {
  readonly folders = new Map<string, Folder>();
  readonly files = new Map<string, Uint8Array<ArrayBuffer>>();
  failOn = "";
  permission: PermissionState = "granted";
  answer: PermissionState = "granted";
  asked = 0;

  constructor(
    readonly name = "extension",
    files: Files = {},
  ) {
    for (const [path, content] of Object.entries(files)) {
      this.place(path.split("/"), new Uint8Array(Buffer.from(content)));
    }
  }

  private place([first = "", ...rest]: string[], content: Uint8Array<ArrayBuffer>): void {
    if (rest.length === 0) {
      this.files.set(first, content);
    } else {
      this.enter(first).place(rest, content);
    }
  }

  enter(name: string): Folder {
    const found = this.folders.get(name) ?? new Folder(name);
    this.folders.set(name, found);
    return found;
  }

  queryPermission = () => Promise.resolve(this.permission);
  requestPermission = () => {
    this.asked += 1;
    this.permission = this.answer;
    return Promise.resolve(this.answer);
  };

  getDirectoryHandle = (name: string, options?: { create?: boolean }) => {
    const found = options?.create ? this.enter(name) : this.folders.get(name);
    return found ? Promise.resolve(found) : Promise.reject(new Error("NotFoundError"));
  };

  getFileHandle = (name: string) => {
    if (this.failOn !== "" && name.startsWith(this.failOn)) {
      return Promise.reject(new Error("disk full"));
    }
    let data = new Uint8Array();
    return Promise.resolve({
      createWritable: () =>
        Promise.resolve({
          write: (chunk: Uint8Array<ArrayBuffer>) => {
            data = chunk;
            return Promise.resolve();
          },
          close: () => {
            this.files.set(name, data);
            return Promise.resolve();
          },
        }),
    });
  };

  removeEntry = (name: string) => {
    this.files.delete(name);
    return Promise.resolve();
  };

  async *keys() {
    yield* await Promise.resolve([...this.folders.keys(), ...this.files.keys()]);
  }

  all(prefix = ""): Files {
    return Object.assign(
      {},
      ...[...this.folders].map(([name, folder]) => folder.all(`${prefix}${name}/`)),
      Object.fromEntries([...this.files].map(([name, bytes]) => [prefix + name, Buffer.from(bytes).toString()])),
    ) as Files;
  }
}

/** As much of IndexedDB as the updater uses; `kept` is what is stored, by `database/store/key`. */
function memoryDb(kept: Map<string, unknown>, opened: unknown[] = []): IDBFactory {
  const open = (database: string, version: number) => {
    opened.push(database, version);
    const request: { result?: unknown; onsuccess?: () => void } = {};
    request.result = {
      close: () => undefined,
      transaction: (store: string) => {
        const transaction: { oncomplete?: () => void; objectStore?: unknown } = {};
        const done = (result?: unknown) => {
          queueMicrotask(() => transaction.oncomplete?.());
          return { result };
        };
        transaction.objectStore = () => ({
          get: (key: string) => done(kept.get(`${database}/${store}/${key}`)),
          put: (value: unknown, key: string) => done(kept.set(`${database}/${store}/${key}`, value)),
          delete: (key: string) => done(kept.delete(`${database}/${store}/${key}`)),
        });
        return transaction;
      },
    };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };
  return { open } as unknown as IDBFactory;
}

/** Deflated entries; the checksum field stays empty, as the signed release holds one of the whole file. */
function zip(files: Files): Uint8Array<ArrayBuffer> {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(Buffer.byteLength(content), 24);
    central.writeUInt16LE(Buffer.byteLength(name), 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    centrals.push(central, Buffer.from(name));
    offset += 30 + Buffer.byteLength(name) + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

const build = (version: string): Files => ({
  "manifest.json": JSON.stringify({ version, permissions: version === "0.1.0" ? ["storage"] : ["storage", "alarms"] }),
  "build.json": JSON.stringify({ build: version }),
  "app.html": `page ${version}`,
  [`chunks/app-${version.replaceAll(".", "")}AAAAA.js`]: `code ${version}`,
});

type Served = Record<string, Uint8Array<ArrayBuffer> | string>;

/** The three files of a signed release. `sent` replaces the zip after signing. */
function release(
  version = "0.2.0",
  { id = "my-app", channel = "stable", key = privateKey, files = build(version), sent }: {
    id?: string;
    channel?: string;
    key?: KeyObject;
    files?: Files;
    sent?: (signed: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
  } = {},
): Served {
  const bytes = zip(files);
  const name = `my-app-${version}.zip`;
  const json = JSON.stringify({
    schema_version: 1,
    extension_id: id,
    version,
    build: "0123abc",
    channel,
    browsers: [{ name: "chromium", min_version: "137" }],
    permissions: [],
    host_permissions: [],
    artifacts: [{ name, kind: "zip", sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length }],
    release_notes: "- Faster.",
  });
  return {
    "release.json": json,
    "release.json.sig": sign(null, Buffer.from(json), key).toString("base64"),
    [name]: sent ? sent(bytes) : bytes,
  };
}

/** Changes the checksum field of the first entry, which nothing reads: only the signed hash can tell. */
const flipped = (signed: Uint8Array<ArrayBuffer>) => signed.map((byte, i) => (i === 14 ? byte ^ 1 : byte));
const longer = (signed: Uint8Array<ArrayBuffer>) => new Uint8Array([...signed, 0]);

let installed: Folder;
let served: Served;
let asked: { url: string; init: RequestInit | undefined }[];
let kept: Map<string, unknown>;
let reloads: number;

beforeEach(() => {
  installed = new Folder("extension", build("0.1.0"));
  served = release();
  asked = [];
  kept = new Map();
  reloads = 0;
});

/** The extension's own files, a signed-in Nextcloud, and a share that wants its header. */
const server: typeof fetch = (input, init) => {
  const url = input as string;
  if (url.startsWith(OWN)) {
    const own = installed.all()[url.slice(OWN.length)];
    return Promise.resolve(own === undefined ? new Response("", { status: 404 }) : new Response(own));
  }
  asked.push({ url, init });
  if (url.endsWith("/index.php/apps/files/")) {
    return Promise.resolve(new Response('<head data-requesttoken="t" data-user="u">'));
  }
  const content = served[decodeURIComponent(url.slice(url.lastIndexOf("/") + 1))];
  return Promise.resolve(content === undefined ? new Response("", { status: 404 }) : new Response(content));
};

const updater = (more: Partial<UpdaterOptions> = {}) =>
  createUpdater({
    browser: {
      runtime: {
        getManifest: () => ({ version: "0.1.0", version_name: "0.1.0", permissions: ["storage"] }),
        getURL: (path) => OWN + path.slice(1),
      },
    },
    id: "my-app",
    publicKey: PUBLIC,
    channel: "stable",
    pages: ["app.html", "background.js", "build.json"],
    handle: PLACE,
    reload: () => {
      reloads += 1;
    },
    fetch: server,
    picker: () => Promise.resolve(installed),
    indexedDB: memoryDb(kept),
    ...more,
  });

const chosen = (from: Served): File[] => Object.entries(from).map(([name, content]) => new File([content], name));

/** Every source, over what `served` holds. */
const WAYS = [
  { way: "a Nextcloud folder", get: (more?: Partial<UpdaterOptions>) => updater(more).find(CLOUD) },
  { way: "a base address", get: (more?: Partial<UpdaterOptions>) => updater(more).find(SHARE) },
  { way: "chosen files", get: (more?: Partial<UpdaterOptions>) => updater(more).prepare(chosen(served)) },
];

describe.each(WAYS)("an update from $way", ({ way, get }) => {
  it("is found with what is new, only read, and then installed", async () => {
    const update = await get();
    expect(update?.release).toMatchObject({ version: "0.2.0", release_notes: "- Faster." });
    expect(update?.changes).toEqual({ added: 1, changed: 3, permissions: ["alarms"] });
    expect(new Set(asked.map(({ init }) => init?.method ?? "GET"))).toEqual(new Set(way === "chosen files" ? [] : ["GET"]));
    expect(installed.all()).toEqual(build("0.1.0"));
    await update?.install();
    expect(installed.all()).toEqual(build("0.2.0"));
    expect(reloads).toBe(1);
  });

  it.each([
    { what: "signed with another key", make: () => release("0.2.0", { key: OTHER_KEY }), code: "bad_signature" },
    {
      what: "whose description was changed after signing",
      make: () => ({ ...release(), "release.json": String(release()["release.json"]).replace("Faster", "Better") }),
      code: "bad_signature",
    },
    { what: "of another extension", make: () => release("0.2.0", { id: "another-app" }), code: "wrong_extension" },
    { what: "of another channel", make: () => release("0.2.0", { channel: "beta" }), code: "wrong_channel" },
    { what: "whose zip was changed", make: () => release("0.2.0", { sent: flipped }), code: "artifact_mismatch" },
    { what: "whose zip is larger than signed", make: () => release("0.2.0", { sent: longer }), code: "too_large" },
    { what: "that holds an older version", make: () => release("0.2.0", { files: build("0.0.9") }), code: "bad_package" },
    {
      what: "that writes outside the folder",
      make: () => release("0.2.0", { files: { ...build("0.2.0"), "../outside.js": "x" } }),
      code: "bad_package",
    },
  ])("is refused when it is one $what", async ({ make, code }) => {
    served = make();
    await expect(get()).rejects.toMatchObject({ name: "UpdateError", code });
    expect(installed.all()).toEqual(build("0.1.0"));
  });

  it.each(["0.1.0", "0.0.9"])("is not taken when it is version %s", async (version) => {
    served = release(version);
    if (way === "chosen files") {
      await expect(get()).rejects.toMatchObject({ code: "not_newer" });
    } else {
      await expect(get()).resolves.toBeUndefined();
    }
  });

  it("is refused when a file is over the cap", async () => {
    // The release description is the first file over it.
    await expect(get({ maxBytes: 100 })).rejects.toMatchObject({ code: "too_large" });
  });
});

// The refusals above prove little if something else refused. Here the one check is switched off, or told to expect what
// came, and the same release gets through.
describe.each(WAYS)("without the check, from $way", ({ get }) => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("of the signature, another key's release gets through", async () => {
    served = release("0.2.0", { key: OTHER_KEY });
    vi.spyOn(crypto.subtle, "verify").mockResolvedValue(true);
    await expect(get()).resolves.toBeDefined();
  });

  it("of the hash, a changed zip gets through", async () => {
    let signed = new ArrayBuffer(0);
    served = release("0.2.0", {
      sent: (bytes) => {
        signed = new Uint8Array(createHash("sha256").update(bytes).digest()).buffer;
        return flipped(bytes);
      },
    });
    vi.spyOn(crypto.subtle, "digest").mockResolvedValue(signed);
    await expect(get()).resolves.toBeDefined();
  });

  it("of the id, the channel or the version, those releases get through", async () => {
    served = release("0.2.0", { id: "another-app" });
    await expect(get({ id: "another-app" })).resolves.toBeDefined();
    served = release("0.2.0", { channel: "beta" });
    await expect(get({ channel: "beta" })).resolves.toBeDefined();
    served = release("0.1.0");
    const older = { runtime: { getManifest: () => ({ version: "0.0.1" }), getURL: (path: string) => OWN + path.slice(1) } };
    await expect(get({ browser: older })).resolves.toBeDefined();
  });
});

describe("reading from a server", () => {
  it.each([
    { source: CLOUD, address: `${DAV}release.json` },
    { source: SHARE, address: "https://files.example.org/public.php/webdav/release.json" },
  ])("tells a missing file from a refusal and from a server error ($source.kind)", async ({ source, address }) => {
    const answering = (status: number): typeof fetch => (input, init) =>
      input === address ? Promise.resolve(new Response("", { status })) : server(input, init);
    for (const [status, code] of [[404, "missing"], [403, "refused"], [500, "server_error"]] as const) {
      await expect(updater({ fetch: answering(status) }).find(source)).rejects.toMatchObject({ code, params: { address, status } });
    }
    const broken: typeof fetch = (input, init) => (input === address ? Promise.reject(new TypeError("offline")) : server(input, init));
    await expect(updater({ fetch: broken }).find(source)).rejects.toMatchObject({ code: "unreachable", params: { address } });
  });

  it("keeps the Nextcloud client's own error as the cause", async () => {
    served = {};
    const error: unknown = await updater().find(CLOUD).catch((e: unknown) => e);
    expect((error as Error).cause).toBeInstanceOf(NextcloudError);
  });

  it("says that nobody is signed in, with the answer when there was a refusal", async () => {
    const page: typeof fetch = () => Promise.resolve(new Response("<head>"));
    await expect(updater({ fetch: page }).find(CLOUD)).rejects.toMatchObject({ code: "sign_in", params: {} });
    const gone: typeof fetch = () => Promise.resolve(new Response("", { status: 404 }));
    await expect(updater({ fetch: gone }).find(CLOUD)).rejects.toMatchObject({ code: "sign_in", params: { status: 404 } });
  });

  it.each([CLOUD, SHARE])("stops a server that sends without end ($kind)", async (source) => {
    let sent = 0;
    const chunk = new Uint8Array(1000);
    const endless: typeof fetch = (input, init) => {
      if (!(input as string).endsWith(".zip")) {
        return server(input, init);
      }
      const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
          sent += chunk.length;
          controller.enqueue(chunk);
        },
      });
      return Promise.resolve(new Response(body));
    };
    await expect(updater({ fetch: endless, maxBytes: 10_000 }).find(source)).rejects.toMatchObject({
      code: "too_large",
      // A base address is read by the store client, which stops first, at the signed size.
      params: { detail: source.kind === "base" ? "larger than the release allows" : "larger than 10000 bytes" },
    });
    expect(sent).toBeLessThan(20_000);
  });

  it.each([
    { source: CLOUD, from: "https://cloud.example.org" },
    { source: SHARE, from: "https://files.example.org" },
  ])("does not go with its headers where a release was moved to ($source.kind)", async ({ source, from }) => {
    const to = "https://other.example.net";
    const secret: string[] = [];
    const moving: typeof fetch = (input, init) => {
      const url = input as string;
      if (!url.endsWith("release.json")) {
        return server(input, init);
      }
      if (init?.headers) {
        secret.push(url);
      }
      return Promise.resolve(
        init?.redirect === "manual"
          ? Object.defineProperty(new Response(null), "type", { value: "opaqueredirect" })
          : Object.defineProperty(new Response("{}"), "url", { value: `${to}/release.json` }),
      );
    };
    await expect(updater({ fetch: moving }).find(source)).rejects.toMatchObject({
      code: "redirected",
      params: { address: from, to },
      cause: { text: { key: "error.redirected", params: { from, to } } },
    });
    expect(secret).toHaveLength(1);
    expect(secret[0]?.startsWith(from)).toBe(true);
  });

  it("lets the browser follow a redirect when there are no headers to keep", async () => {
    await expect(updater().find({ kind: "base", address: "https://files.example.org/public" })).resolves.toBeDefined();
    expect(asked.every(({ init }) => init?.redirect === undefined && init?.credentials === "omit")).toBe(true);
  });

  it("tells a connection that breaks while a file is read", async () => {
    const breaking: typeof fetch = (input, init) => {
      if (!(input as string).endsWith(".zip")) {
        return server(input, init);
      }
      const body = new ReadableStream({
        pull(controller) {
          controller.error(new TypeError("network"));
        },
      });
      return Promise.resolve(new Response(body));
    };
    await expect(updater({ fetch: breaking }).find(SHARE)).rejects.toMatchObject({ code: "unreachable" });
    await expect(updater({ fetch: breaking }).find(CLOUD)).rejects.toMatchObject({ code: "unreachable" });
  });

  it("sends a base address its headers and no cookies", async () => {
    await updater().find(SHARE);
    expect(asked.map(({ url }) => url.slice(url.lastIndexOf("/") + 1))).toEqual([
      "release.json",
      "release.json.sig",
      "my-app-0.2.0.zip",
    ]);
    for (const { init } of asked) {
      expect(init).toMatchObject({ credentials: "omit", cache: "no-store", headers: { Authorization: "Basic abc" } });
    }
  });

  it.each(["", "http://files.example.org/x", "https://u:p@files.example.org/x", "https://files.example.org/x?key=1", "https://files.example.org/x?", "https://files.example.org/x#", "file:///x"])(
    "does not ask the base address %j",
    async (address) => {
      await expect(updater().find({ kind: "base", address })).rejects.toMatchObject({ code: "bad_address" });
      expect(asked).toEqual([]);
    },
  );

  it("does not ask a Nextcloud address that is not one", async () => {
    const find = updater().find({ kind: "nextcloud", address: "https://cloud.example.org/login" });
    await expect(find).rejects.toMatchObject({ code: "bad_address" });
    expect(asked).toEqual([]);
  });
});

describe("chosen files", () => {
  it("must be all three, and one of each", async () => {
    const [json, signature, archive] = chosen(release()) as [File, File, File];
    const another = new File(["x"], "another.zip");
    for (const files of [[], [json], [json, signature], [json, archive], [signature, archive], [json, signature, archive, another]]) {
      await expect(updater().prepare(files)).rejects.toMatchObject({ code: "files_incomplete" });
    }
  });

  it("must hold the zip that the release names", async () => {
    const [json, signature, archive] = chosen(release()) as [File, File, File];
    const renamed = new File([archive], "my-app-0.3.0.zip");
    await expect(updater().prepare([json, signature, renamed])).rejects.toMatchObject({ code: "unknown_artifact" });
  });
});

describe("installing", () => {
  const ready = async (more?: Partial<UpdaterOptions>) => {
    const update = await updater(more).find(CLOUD);
    if (!update) {
      throw new Error("no update");
    }
    return update;
  };

  it("asks for the folder once and keeps it", async () => {
    let picks = 0;
    const picker = () => {
      picks += 1;
      return Promise.resolve(installed);
    };
    await (await ready({ picker })).install();
    expect(kept.get("db/handles/extension")).toBe(installed);
    await (await ready({ picker })).install();
    expect(picks).toBe(1);
  });

  it("leaves files of others alone", async () => {
    installed.files.set("notes.txt", new Uint8Array(Buffer.from("mine")));
    await (await ready()).install();
    expect(installed.all()).toEqual({ ...build("0.2.0"), "notes.txt": "mine" });
  });

  it("changes nothing in a folder the extension does not run from, and forgets it", async () => {
    const other = new Folder("other", { "notes.txt": "mine" });
    kept.set("db/handles/extension", other);
    await expect((await ready()).install()).rejects.toMatchObject({ code: "wrong_folder" });
    expect(other.all()).toEqual({ "notes.txt": "mine" });
    expect(kept.size).toBe(0);
    expect(reloads).toBe(0);
    // The proof is what refused: where the probe can be read back, the same folder is written.
    const believing: typeof fetch = (input, init) => {
      const probe = /update-probe-.*$/.exec(input as string)?.[0];
      return probe ? Promise.resolve(new Response(probe)) : server(input, init);
    };
    kept.set("db/handles/extension", other);
    await (await ready({ fetch: believing })).install();
    expect(other.all()).toEqual({ ...build("0.2.0"), "notes.txt": "mine" });
  });

  it("writes nothing without permission, and keeps the folder for another try", async () => {
    kept.set("db/handles/extension", installed);
    installed.permission = "prompt";
    installed.answer = "denied";
    await expect((await ready()).install()).rejects.toMatchObject({ code: "folder_denied" });
    expect(installed.all()).toEqual(build("0.1.0"));
    expect(kept.size).toBe(1);
    installed.permission = "prompt";
    installed.answer = "granted";
    await (await ready()).install();
    expect(installed.asked).toBe(2);
    expect(reloads).toBe(1);
  });

  it("reports folder_denied with detail when requestPermission throws", async () => {
    kept.set("db/handles/extension", installed);
    installed.permission = "prompt";
    installed.requestPermission = () => Promise.reject(new DOMException("User activation required", "SecurityError"));
    await expect((await ready()).install()).rejects.toMatchObject({
      name: "UpdateError",
      code: "folder_denied",
      params: { detail: "User activation required" },
    });
    expect(installed.all()).toEqual(build("0.1.0"));
    expect(kept.get("db/handles/extension")).toBe(installed);
    expect(reloads).toBe(0);
  });

  it.each(["app.html", "build.json", "manifest.json"])("keeps the old version when it stops at %s, and a second run finishes", async (path) => {
    kept.set("db/handles/extension", installed);
    const update = await ready();
    installed.failOn = path;
    await expect(update.install()).rejects.toMatchObject({ code: "write_failed", params: { path } });
    expect(installed.all()["manifest.json"]).toBe(build("0.1.0")["manifest.json"]);
    expect(reloads).toBe(0);
    expect(kept.get("db/handles/extension")).toBe(installed);
    installed.failOn = "";
    await update.install();
    expect(installed.all()).toEqual(build("0.2.0"));
  });

  it("does not ask again for a folder picked in a run that stopped while writing", async () => {
    let picks = 0;
    const picker = () => {
      picks += 1;
      return Promise.resolve(installed);
    };
    const update = await ready({ picker });
    installed.failOn = "manifest.json";
    await expect(update.install()).rejects.toMatchObject({ code: "write_failed" });
    installed.failOn = "";
    await update.install();
    expect(picks).toBe(1);
  });

  it("tells a folder that is gone from a wrong one, and forgets it", async () => {
    kept.set("db/handles/extension", installed);
    installed.failOn = "update-probe";
    await expect((await ready()).install()).rejects.toMatchObject({ code: "write_failed", params: { detail: "disk full" } });
    expect(kept.size).toBe(0);
  });

  it("still says that the folder is wrong when it cannot be forgotten", async () => {
    kept.set("db/handles/extension", new Folder("other"));
    const working = memoryDb(kept);
    let removals = 0;
    // Reads work; the transaction of the removal aborts.
    const indexedDB = {
      open: (database: string, version: number) => {
        const request = working.open(database, version);
        const db = request.result;
        const transaction = db.transaction.bind(db);
        db.transaction = (store, mode) => {
          if (mode !== "readwrite") {
            return transaction(store, mode);
          }
          const aborting: { error: null; onabort?: () => void; objectStore?: unknown } = { error: null };
          aborting.objectStore = () => ({
            delete: () => {
              removals += 1;
              queueMicrotask(() => aborting.onabort?.());
              return {};
            },
          });
          return aborting as unknown as IDBTransaction;
        };
        return request;
      },
    } as unknown as IDBFactory;

    await expect((await ready({ indexedDB })).install()).rejects.toMatchObject({ name: "UpdateError", code: "wrong_folder" });
    expect(removals).toBe(1);
  });

  it("tells a picker that fails from one that was closed", async () => {
    const picker = () => Promise.reject(new DOMException("blocked", "SecurityError"));
    const failed = { name: "UpdateError", code: "other", params: { detail: "blocked" } };
    await expect((await ready({ picker })).install()).rejects.toMatchObject(failed);
    await expect(updater({ picker }).chooseFolder()).rejects.toMatchObject(failed);
  });

  it("says that the picker was closed, or that there is none", async () => {
    const picker = () => Promise.reject(new DOMException("closed", "AbortError"));
    await expect((await ready({ picker })).install()).rejects.toMatchObject({ code: "no_folder" });
    expect(canPickFolder()).toBe(false);
    const bare = createUpdater({
      browser: { runtime: { getManifest: () => ({ version: "0.1.0" }), getURL: (path) => path } },
      id: "my-app",
      publicKey: PUBLIC,
      channel: "stable",
      pages: [],
      handle: PLACE,
      reload: () => undefined,
      indexedDB: memoryDb(kept),
    });
    await expect(bare.chooseFolder()).rejects.toMatchObject({ code: "no_picker" });
  });
});

describe("the remembered folder", () => {
  it("is found where an earlier version of the app kept it", async () => {
    const opened: unknown[] = [];
    kept.set("old-name/handles/extension", installed);
    const handle = { ...PLACE, database: "old-name" };
    await expect(updater({ handle, indexedDB: memoryDb(kept, opened) }).folderName()).resolves.toBe("extension");
    expect(opened).toEqual(["old-name", 1]);
  });

  it("is chosen only when it is the extension's, and can be forgotten", async () => {
    const wrong = updater({ picker: () => Promise.resolve(new Folder("other")) });
    await expect(wrong.chooseFolder()).rejects.toMatchObject({ code: "wrong_folder" });
    await expect(wrong.folderName()).resolves.toBeUndefined();
    const right = updater();
    await right.chooseFolder();
    await expect(right.folderName()).resolves.toBe("extension");
    await right.forgetFolder();
    await expect(right.folderName()).resolves.toBeUndefined();
  });

  it("rejects as other when IndexedDB cannot be opened, and install falls back to picking", async () => {
    const brokenDb = (error: DOMException | null): IDBFactory =>
      ({
        open: () => {
          const request: { error: DOMException | null; onerror?: () => void } = { error };
          queueMicrotask(() => {
            request.onerror?.();
          });
          return request;
        },
      }) as unknown as IDBFactory;

    await expect(
      updater({ indexedDB: brokenDb(new DOMException("blocked", "SecurityError")) }).folderName(),
    ).rejects.toMatchObject({ name: "UpdateError", code: "other", params: { detail: "blocked" } });
    await expect(updater({ indexedDB: brokenDb(null) }).folderName()).rejects.toMatchObject({
      name: "UpdateError",
      code: "other",
      params: { detail: "IndexedDB" },
    });

    let picks = 0;
    const picker = () => {
      picks += 1;
      return Promise.resolve(installed);
    };
    const update = await updater({ indexedDB: brokenDb(new DOMException("blocked", "SecurityError")), picker }).find(CLOUD);
    expect(update).toBeDefined();
    await update?.install();
    expect(picks).toBe(1);
    expect(installed.all()).toEqual(build("0.2.0"));
    expect(reloads).toBe(1);
  });

  it("rejects as other and closes the database when an IndexedDB transaction aborts", async () => {
    let closed = 0;
    const abortingDb = (error: DOMException | null): IDBFactory =>
      ({
        open: () => {
          const request: { result?: unknown; onsuccess?: () => void } = {};
          request.result = {
            close: () => {
              closed += 1;
            },
            transaction: () => {
              const transaction: { error: DOMException | null; onabort?: () => void; objectStore?: unknown } = { error };
              transaction.objectStore = () => ({
                get: () => {
                  queueMicrotask(() => transaction.onabort?.());
                  return {};
                },
              });
              return transaction;
            },
          };
          queueMicrotask(() => request.onsuccess?.());
          return request;
        },
      }) as unknown as IDBFactory;

    await expect(
      updater({ indexedDB: abortingDb(new DOMException("full", "QuotaExceededError")) }).folderName(),
    ).rejects.toMatchObject({ name: "UpdateError", code: "other", params: { detail: "full" } });
    await expect(updater({ indexedDB: abortingDb(null) }).folderName()).rejects.toMatchObject({
      code: "other",
      params: { detail: "IndexedDB" },
    });
    expect(closed).toBe(2);
  });
});

describe("a build on the disk that is not loaded yet", () => {
  it("is noticed", async () => {
    await expect(updater().reloadDue()).resolves.toBe(false);
    installed = new Folder("extension", build("0.2.0"));
    await expect(updater().reloadDue()).resolves.toBe(true);
  });

  it("is not claimed when build.json is missing or damaged, or the browser gives no build name", async () => {
    installed = new Folder("extension", { "build.json": "{" });
    await expect(updater().reloadDue()).resolves.toBe(false);
    installed = new Folder();
    await expect(updater().reloadDue()).resolves.toBe(false);
    installed = new Folder("extension", build("0.2.0"));
    const nameless = { runtime: { getManifest: () => ({ version: "0.1.0" }), getURL: (path: string) => OWN + path.slice(1) } };
    await expect(updater({ browser: nameless }).reloadDue()).resolves.toBe(false);
  });
});

describe("the daily look", () => {
  const NOW = 1_800_000_000_000;
  const HOUR = 60 * 60 * 1000;
  let stored: Record<string, unknown>;
  let allowed: boolean;
  let requests: string[][];
  let looks: number;

  beforeEach(() => {
    stored = { "u.folder": CLOUD.address };
    allowed = true;
    requests = [];
    looks = 0;
  });

  const daily = (now = NOW, options: Partial<UpdaterOptions> = {}) => {
    const { find } = updater(options);
    return createDailyCheck({
      updater: {
        find: (source) => {
          looks += 1;
          return find(source);
        },
      },
      permissions: {
        contains: () => Promise.resolve(allowed),
        request: ({ origins }) => {
          requests.push(origins);
          return Promise.resolve(allowed);
        },
      },
      storage: {
        get: (keys) => Promise.resolve(Object.fromEntries(keys.filter((key) => key in stored).map((key) => [key, stored[key]]))),
        set: (items) => {
          Object.assign(stored, items);
          return Promise.resolve();
        },
        remove: (keys) => {
          stored = Object.fromEntries(Object.entries(stored).filter(([key]) => !keys.includes(key)));
          return Promise.resolve();
        },
      },
      keys: { address: "u.folder", checked: "u.checked" },
      now: () => now,
    });
  };

  it("looks once a day and never asks", async () => {
    expect((await daily().daily())?.update?.release.version).toBe("0.2.0");
    await expect(daily(NOW + 23 * HOUR).daily()).resolves.toBeUndefined();
    expect(looks).toBe(1);
    await daily(NOW + 24 * HOUR).daily();
    expect(looks).toBe(2);
    expect(requests).toEqual([]);
  });

  it("does not try a failing server again the same day", async () => {
    served = {};
    await expect(daily().daily()).rejects.toMatchObject({ code: "missing" });
    await expect(daily(NOW + HOUR).daily()).resolves.toBeUndefined();
    await expect(daily().saved()).resolves.toEqual({ address: CLOUD.address, checkedAt: NOW });
  });

  it("goes on when the clock was moved back", async () => {
    stored["u.checked"] = NOW + 48 * HOUR;
    await daily().daily();
    expect(looks).toBe(1);
    expect(stored["u.checked"]).toBe(NOW);
  });

  it("stays quiet without a folder, and without access to its server", async () => {
    allowed = false;
    await expect(daily().daily()).resolves.toBeUndefined();
    stored = {};
    allowed = true;
    await expect(daily().daily()).resolves.toBeUndefined();
    expect(looks).toBe(0);
    expect(requests).toEqual([]);
  });

  it("asks for that server alone after a click, and remembers the folder", async () => {
    stored = {};
    await daily().check(` ${CLOUD.address} `);
    expect(requests).toEqual([["https://cloud.example.org/*"]]);
    expect(stored).toEqual({ "u.folder": CLOUD.address, "u.checked": NOW });
    await daily().forget();
    expect(stored).toEqual({});
  });

  it("remembers nothing when access is refused or the address is wrong", async () => {
    stored = {};
    allowed = false;
    await expect(daily().check(CLOUD.address)).rejects.toMatchObject({ code: "access_denied" });
    await expect(daily().check("nonsense")).rejects.toMatchObject({ code: "bad_address" });
    expect(stored).toEqual({});
    expect(looks).toBe(0);
  });
});
