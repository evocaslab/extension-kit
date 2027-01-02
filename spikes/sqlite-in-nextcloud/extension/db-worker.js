// The only place that opens the database: a dedicated worker, where private file storage can be read synchronously.
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { openRemote } from "../src/remote.js";
import { Store } from "../src/store.js";
import { publishSnapshot, readSnapshot, sync } from "../src/sync.js";

async function open() {
  const started = performance.now();
  const sqlite3 = await sqlite3InitModule();
  const pool = await sqlite3.installOpfsSAHPoolVfs({ name: "spike" });
  const store = new Store(sqlite3, new pool.OpfsSAHPoolDb("/spike.sqlite"));
  return { store, version: sqlite3.version.libVersion, openMs: performance.now() - started };
}

const opened = open();

const timed = async (work) => {
  const started = performance.now();
  const result = await work();
  return { ...result, ms: Math.round(performance.now() - started) };
};

const calls = {
  info: async ({ store, version, openMs }) => ({
    version,
    openMs: Math.round(openMs),
    device: store.device,
    ops: store.opCount(),
    pending: store.lastSeq() - store.pushed,
    journal: store.db.selectValue("PRAGMA journal_mode"),
    fileBytes: store.db.selectValue("SELECT page_count * page_size FROM pragma_page_count, pragma_page_size"),
    storage: await navigator.storage.estimate(),
    persisted: await navigator.storage.persisted(),
  }),
  items: ({ store }) => store.items(),
  conflicts: ({ store }) => store.conflicts(),
  add: ({ store }, rows) => store.add(rows),
  addMany: ({ store }, count) =>
    timed(() => {
      store.add(Array.from({ length: count }, (_, i) => ({ title: `Row number ${i} of the measurement`, qty: i })));
      return { rows: count };
    }),
  edit: ({ store }, id, field, value) => store.edit(id, field, value),
  settle: ({ store }, id, field, value) => store.settle(id, field, value),
  remove: ({ store }, id) => store.remove(id),
  sync: ({ store }, address) => timed(async () => sync(store, await openRemote(address))),
  publishSnapshot: ({ store }, address) => timed(async () => publishSnapshot(store, await openRemote(address))),
  readSnapshot: (_, address) =>
    timed(async () => {
      const found = await readSnapshot(await openRemote(address));
      return { name: found?.name, size: found?.bytes.length };
    }),
};

// Network rounds run one after the other; edits do not wait for them.
const NETWORK = ["sync", "publishSnapshot"];
let round = Promise.resolve();

self.addEventListener("message", async ({ data: { id, call, args } }) => {
  try {
    // Only the calls listed above: a name such as "constructor" exists on every object.
    const action = Object.hasOwn(calls, call) ? calls[call] : undefined;
    if (typeof action !== "function") throw new Error(`Unknown call: ${call}`);
    const state = await opened;
    const run = () => action(state, ...args);
    const work = NETWORK.includes(call) ? round.then(run) : run();
    if (NETWORK.includes(call)) round = work.catch(() => undefined);
    self.postMessage({ id, result: (await work) ?? null });
  } catch (error) {
    self.postMessage({ id, error: String(error?.stack ?? error) });
  }
});
