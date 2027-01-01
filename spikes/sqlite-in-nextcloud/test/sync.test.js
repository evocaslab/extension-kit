// The sync logic in Node: the same SQLite build in memory, the kit's Nextcloud calls, the fake server.
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openRemote } from "../src/remote.js";
import { foldRow, OtherPlaceError, Store } from "../src/store.js";
import { CopiedProfileError, publishSnapshot, readSnapshot, sync } from "../src/sync.js";
import { FakeWebdav } from "./fake-webdav.js";

let sqlite3;
let server;
let remote;
let now;

const device = () => new Store(sqlite3, new sqlite3.oo1.DB(":memory:"), () => now++);
const stateOf = (store) => ({ items: store.items(), conflicts: store.conflicts() });
const names = (start) => [...server.files.keys()].filter((name) => name.startsWith(`app/${start}`));

beforeAll(async () => {
  sqlite3 = await sqlite3InitModule();
});

beforeEach(async () => {
  now = 1000;
  server = await new FakeWebdav().start();
  remote = await openRemote(server.address("app"));
});

afterEach(() => server.stop());

/** Two devices that both hold the same three rows. */
async function pair() {
  const [a, b] = [device(), device()];
  const ids = a.add([
    { title: "one", qty: 1 },
    { title: "two", qty: 2 },
    { title: "three", qty: 3 },
  ]);
  await sync(a, remote);
  await sync(b, remote);
  expect(stateOf(b)).toEqual(stateOf(a));
  return { a, b, ids };
}

async function settleDown(...stores) {
  for (const store of [...stores, ...stores]) await sync(store, remote);
}

describe("two devices", () => {
  it("merges edits of different rows and of different fields of one row", async () => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "one from a");
    b.edit(ids[1], "title", "two from b");
    a.edit(ids[2], "title", "three from a");
    b.edit(ids[2], "qty", 33);
    await settleDown(a, b);
    expect(stateOf(a)).toEqual(stateOf(b));
    expect(a.conflicts()).toEqual([]);
    expect(Object.fromEntries(a.items().map((i) => [i.title, i.qty]))).toEqual({
      "one from a": 1,
      "two from b": 2,
      "three from a": 33,
    });
  });

  it("keeps the losing edit of one field on show on both until it is settled", async () => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "from a");
    b.edit(ids[0], "title", "from b");
    await settleDown(a, b);
    expect(stateOf(a)).toEqual(stateOf(b));
    expect(a.items().find((i) => i.id === ids[0]).title).toBe("from b");
    expect(a.conflicts()).toMatchObject([{ row: ids[0], field: "title", value: "from a", device: a.device }]);

    a.edit(ids[0], "title", "a later edit");
    await settleDown(a, b);
    expect(b.conflicts()).toMatchObject([{ value: "from a" }]);

    b.settle(ids[0], "title", "from both");
    await settleDown(a, b);
    expect(stateOf(a)).toEqual(stateOf(b));
    expect(a.conflicts()).toEqual([]);
    expect(a.items().find((i) => i.id === ids[0]).title).toBe("from both");
  });

  it("lets an edit that knows of another win, however wrong the clocks are", async () => {
    const { a, b, ids } = await pair();
    now = 9_000_000_000_000;
    a.edit(ids[0], "title", "from the future");
    await settleDown(a, b);
    now = 5;
    b.edit(ids[0], "title", "corrected");
    await settleDown(b, a);
    expect(a.items().find((i) => i.id === ids[0]).title).toBe("corrected");
    expect(a.conflicts()).toEqual([]);
  });

  it("does not let a losing edit win again over a new one made with a clock behind it", async () => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "from a");
    b.edit(ids[0], "title", "from b");
    await settleDown(a, b);
    now = 5;
    b.edit(ids[0], "title", "after both");
    await settleDown(b, a);
    expect(a.items().find((i) => i.id === ids[0]).title).toBe("after both");
    expect(a.conflicts()).toMatchObject([{ value: "from a" }]);
  });

  it("deletes everywhere, and an edit made elsewhere meanwhile brings the row back", async () => {
    const { a, b, ids } = await pair();
    a.remove(ids[0]);
    a.remove(ids[1]);
    b.edit(ids[1], "qty", 22);
    await settleDown(a, b);
    expect(stateOf(a)).toEqual(stateOf(b));
    expect(a.items().map((i) => i.id).sort()).toEqual([ids[1], ids[2]].sort());
    expect(a.conflicts()).toMatchObject([{ row: ids[1], field: "deleted", device: a.device }]);
    b.settle(ids[1], "deleted", 1);
    await settleDown(a, b);
    expect(a.items()).toHaveLength(1);
    expect(a.conflicts()).toEqual([]);
  });

  it("computes the same from any order of the operations, and nothing from a repeat", async () => {
    const { a, b, ids } = await pair();
    for (let i = 0; i < 40; i++) {
      const [store, id] = [i % 3 === 0 ? a : b, ids[i % 2]];
      if (i % 7 === 6) await sync(store, remote);
      if (i % 11 === 10) store.remove(id);
      else store.edit(id, i % 4 === 0 ? "qty" : "title", `v${i}`);
    }
    await settleDown(a, b);
    expect(stateOf(a)).toEqual(stateOf(b));
    const before = stateOf(a);
    for (const id of ids) {
      const ops = a.ops("row = ?", [id]);
      const shuffled = ops.map((op, i) => [(i * 7919) % 101, op]).sort((x, y) => x[0] - y[0]).map(([, op]) => op);
      expect(foldRow(shuffled)).toEqual(foldRow(ops));
      a.apply(shuffled);
    }
    expect(stateOf(a)).toEqual(before);
  });
});

describe("interrupted uploads of changes", () => {
  it.each(["nothing", "half", "lost-answer"])("recovers when the connection drops (%s)", async (kind) => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "important");
    server.fault = { match: /changes-/, kind };
    await expect(sync(a, remote)).rejects.toThrow();
    expect(a.lastSeq() - a.pushed).toBe(1);

    const report = await sync(b, remote);
    expect(report.waiting).toHaveLength(kind === "half" ? 1 : 0);
    expect(b.items()).toHaveLength(3);

    a.edit(ids[1], "title", "made after the drop");
    await settleDown(a, b);
    expect(stateOf(b)).toEqual(stateOf(a));
    expect(b.items().map((i) => i.title).sort()).toEqual(["important", "made after the drop", "three"]);
    expect((await sync(b, remote)).waiting).toEqual([]);
  });

  it("writes a torn file again under a new name, however often it is torn, and says so until then", async () => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "important");
    for (let i = 0; i < 2; i++) {
      server.fault = { match: /changes-/, kind: "half" };
      await expect(sync(a, remote)).rejects.toThrow();
      expect(a.lastSeq() - a.pushed).toBe(1);
      expect((await sync(b, remote)).waiting).toHaveLength(i + 1);
    }
    expect((await sync(a, remote)).pushed).toBe(1);
    expect(server.refused).toEqual([]);
    a.edit(ids[1], "title", "a later file");
    await sync(a, remote);
    expect(await sync(b, remote)).toMatchObject({ pulled: 2, waiting: [] });
    expect(stateOf(b)).toEqual(stateOf(a));
    expect(await sync(a, remote)).toEqual({ pulled: 0, pushed: 0, waiting: [] });
  });

  it("passes over a file of a later format and goes on with the other devices", async () => {
    const { a, b, ids } = await pair();
    const other = crypto.randomUUID();
    server.put(`app/changes-${other}-0000000001-0000000001.jsonl`, Buffer.from('{"format":2}\n'));
    a.edit(ids[0], "title", "still arrives");
    await sync(a, remote);
    const report = await sync(b, remote);
    expect(report).toMatchObject({ pulled: 1 });
    expect(report.waiting).toHaveLength(1);
  });

  it("writes its changes again when the folder was emptied", async () => {
    const { a } = await pair();
    server.files.clear();
    await sync(a, remote);
    const c = device();
    await sync(c, remote);
    expect(stateOf(c)).toEqual(stateOf(a));
  });

  it("stops at a missing file instead of skipping it", async () => {
    const { a, ids } = await pair();
    const [first] = names("changes-");
    a.edit(ids[0], "title", "second file");
    await sync(a, remote);
    const kept = server.files.get(first);
    server.files.delete(first);
    const c = device();
    expect((await sync(c, remote)).waiting).toHaveLength(1);
    expect(c.items()).toEqual([]);
    server.files.set(first, kept);
    await sync(c, remote);
    expect(stateOf(c)).toEqual(stateOf(a));
  });
});

describe("conditions", () => {
  it("never writes over a file", async () => {
    await remote.create("x", new Uint8Array([1]));
    expect(await remote.create("x", new Uint8Array([2]))).toBe(false);
    expect(await remote.read("x")).toEqual(new Uint8Array([1]));
    expect(server.refused).toHaveLength(1);
  });

  it.each(["another account", "another folder"])("stops before it writes or reads anything in %s", async (kind) => {
    const { a, ids } = await pair();
    a.edit(ids[0], "title", "private");
    const before = { state: stateOf(a), files: new Map(server.files), folders: new Set(server.folders) };
    if (kind === "another account") server.user = "someone-else";
    const other = await openRemote(server.address(kind === "another account" ? "app" : "other"));
    await expect(sync(a, other)).rejects.toThrow(OtherPlaceError);
    await expect(publishSnapshot(a, other)).rejects.toThrow(OtherPlaceError);
    expect({ state: stateOf(a), files: server.files, folders: server.folders }).toEqual(before);

    server.user = "tester";
    expect((await sync(a, remote)).pushed).toBe(1);
  });

  it("stops when a copy of the profile wrote under the same id, and overwrites nothing", async () => {
    const { a, ids } = await pair();
    const copy = device();
    copy.apply(a.ops("1", []));
    copy.db.exec({ sql: "UPDATE meta SET value = ? WHERE key = 'device'", bind: [a.device] });
    copy.device = a.device;
    copy.pushed = a.pushed;
    a.edit(ids[0], "title", "original");
    copy.edit(ids[0], "title", "copy");
    await sync(a, remote);
    const before = new Map(server.files);
    await expect(sync(copy, remote)).rejects.toThrow(CopiedProfileError);
    expect(server.files).toEqual(before);
  });
});

describe("snapshots", () => {
  const open = (bytes) => {
    const db = new sqlite3.oo1.DB();
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    const flags = sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE;
    db.checkRc(sqlite3.capi.sqlite3_deserialize(db, "main", p, bytes.length, bytes.length, flags));
    return db;
  };

  it.each(["nothing", "half", "lost-answer"])("leaves a whole one readable when the upload drops (%s)", async (kind) => {
    const { a, ids } = await pair();
    const first = await publishSnapshot(a, remote);
    a.edit(ids[0], "title", "newer");
    server.fault = { match: /snapshot-/, kind };
    await expect(publishSnapshot(a, remote)).rejects.toThrow();

    const found = await readSnapshot(remote);
    expect(found.name === first.name).toBe(kind !== "lost-answer");
    expect(open(found.bytes).selectValue("SELECT count(*) FROM items")).toBe(3);

    const second = await publishSnapshot(a, remote);
    const again = await readSnapshot(remote);
    expect(again.name).toBe(second.name);
    expect(open(again.bytes).selectValue("SELECT title FROM items WHERE id = ?", [ids[0]])).toBe("newer");
  });

  it("holds the rows, the conflicts and the operations, not the device's own state, and keeps two", async () => {
    const { a, b, ids } = await pair();
    a.edit(ids[0], "title", "from a");
    b.edit(ids[0], "title", "from b");
    await settleDown(a, b);
    for (let i = 0; i < 4; i++) {
      a.edit(ids[1], "qty", 10 + i);
      await publishSnapshot(a, remote);
    }
    expect(names("snapshot-")).toHaveLength(2);
    const db = open((await readSnapshot(remote)).bytes);
    expect(db.selectValue("PRAGMA integrity_check")).toBe("ok");
    expect(db.selectObjects("SELECT id, title, qty FROM items ORDER BY id")).toEqual(a.items());
    expect(db.selectValue("SELECT value FROM conflicts")).toBe("from a");
    expect(db.selectValue("SELECT count(*) FROM ops")).toBe(a.opCount());
    expect(db.selectValue("SELECT count(*) FROM sqlite_schema WHERE name = 'meta'")).toBe(0);
  });
});
