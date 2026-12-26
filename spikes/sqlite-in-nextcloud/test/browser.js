// The Done-when list in a real Chromium with the built extension and the fake server: two profiles are two devices, and
// one browser runs at a time.
//
//   CHROMIUM=<chrome binary> WORK=<empty folder> [SQLITE3=<sqlite3 binary>] node test/browser.js
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { FakeWebdav } from "./fake-webdav.js";

const { CHROMIUM, WORK, SQLITE3 } = process.env;
assert(CHROMIUM && WORK, "set CHROMIUM and WORK");
const dist = join(import.meta.dirname, "..", "dist", "app");
const withoutPolicy = join(import.meta.dirname, "..", "dist", "no-csp");
const results = {};
const note = (key, value) => {
  results[key] = value;
  console.log(key, JSON.stringify(value));
};

/** Opens the profile's browser with the extension; `call` reaches the database worker as the app page does. */
async function open(profile, extension = dist) {
  const context = await chromium.launchPersistentContext(join(WORK, "profiles", profile), {
    executablePath: CHROMIUM,
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const background = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const id = new URL(background.url()).host;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/app.html`);
  const call = (...args) => page.evaluate((all) => globalThis.store(...all), args);
  return { context, background, page, call, close: () => context.close() };
}

async function within(profile, work) {
  const device = await open(profile);
  try {
    return await work(device);
  } finally {
    await device.close();
  }
}

const stateOf = async ({ call }) => ({ items: await call("items"), conflicts: await call("conflicts") });

/** Kills the browser processes of a profile the hard way, found by the profile folder this test made. */
function kill(profile) {
  const folder = join(WORK, "profiles", profile);
  for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
    let line;
    try {
      line = execFileSync("cat", [`/proc/${pid}/cmdline`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      continue;
    }
    if (line.split("\0").includes(`--user-data-dir=${folder}`)) process.kill(Number(pid), "SIGKILL");
  }
}

const server = await new FakeWebdav().start();
const { port } = server;
const app = server.address("app");

// Which context may do what.
await within("a", async ({ background, page }) => {
  const probe = () => ({
    Worker: typeof Worker,
    getDirectory: typeof navigator.storage?.getDirectory,
    createSyncAccessHandle: typeof globalThis.FileSystemFileHandle?.prototype.createSyncAccessHandle,
    SharedArrayBuffer: typeof SharedArrayBuffer,
  });
  note("service worker", await background.evaluate(probe));
  note("extension page", await page.evaluate(probe));
});
const compile = async () => {
  try {
    await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return "compiles";
  } catch (error) {
    return String(error);
  }
};
{
  const plain = await chromium.launchPersistentContext(join(WORK, "profiles", "no-csp"), {
    executablePath: CHROMIUM,
    headless: true,
    args: [`--disable-extensions-except=${withoutPolicy}`, `--load-extension=${withoutPolicy}`],
  });
  const background = plain.serviceWorkers()[0] ?? (await plain.waitForEvent("serviceworker"));
  const page = await plain.newPage();
  await page.goto(`chrome-extension://${new URL(background.url()).host}/offscreen.html`);
  note("WebAssembly without a policy line", await page.evaluate(compile));
  await plain.close();
}

// 1. Rows, offline, restart.
await server.stop();
await within("a", async ({ page, call }) => {
  note("first open", await call("info"));
  for (const title of ["one", "two", "three"]) {
    await page.fill("[name=title]", title);
    await page.click("#add button");
    await page.getByText(`${title} (1)`).waitFor();
  }
  await assert.rejects(call("sync", app), /error.unreachable/);
});
const rows = await within("a", async ({ page, call }) => {
  await page.getByText("3 rows, 6 changes waiting").waitFor();
  assert.deepEqual(await page.locator("#items li").allTextContents().then((all) => all.sort()), [
    "one (1)",
    "three (1)",
    "two (1)",
  ]);
  return Object.fromEntries((await call("items")).map((item) => [item.title, item.id]));
});
const killed = await open("a");
await killed.call("edit", rows.three, "qty", 3);
kill("a");
await killed.close().catch(() => undefined);
await within("a", async ({ call }) => {
  assert.equal((await call("items")).find((item) => item.id === rows.three).qty, 3);
  note("reopen after a kill", await call("info"));
});
note("1 rows, offline, restart, kill", "ok");

// 2. Two devices.
await server.start(port);
await within("a", ({ call }) => call("sync", app));
await within("b", async (b) => {
  await b.call("sync", app);
  assert.equal((await b.call("items")).length, 3);
});
await server.stop();
await within("a", async ({ call }) => {
  await call("edit", rows.one, "title", "one from a");
  await call("edit", rows.two, "title", "two from a");
  await assert.rejects(call("sync", app));
});
await within("b", async ({ call }) => {
  await call("edit", rows.one, "title", "one from b");
  await call("edit", rows.three, "title", "three from b");
  await assert.rejects(call("sync", app));
});
await server.start(port);
await within("a", ({ call }) => call("sync", app));
const seenByB = await within("b", async (b) => {
  await b.call("sync", app);
  return stateOf(b);
});
const seenByA = await within("a", async (a) => {
  await a.call("sync", app);
  await a.page.evaluate(() => globalThis.show());
  assert.deepEqual(await a.page.locator("#conflicts li").allTextContents(), ["title: one from a"]);
  return stateOf(a);
});
assert.deepEqual(seenByA, seenByB);
assert.deepEqual(seenByA.items.map((item) => item.title).sort(), ["one from b", "three from b", "two from a"]);
note("2 after both synced", seenByA);

// 3. Interrupted uploads, 4. the snapshot in the command line tool.
const good = await within("a", ({ call }) => call("publishSnapshot", app));
const uploading = await open("a");
await uploading.call("edit", rows.two, "title", "newer than the snapshot");
await new Promise((resolve) => {
  server.fault = { match: /snapshot-/, kind: "stall", onCut: resolve };
  uploading.call("publishSnapshot", app).catch(() => undefined);
});
kill("a");
await uploading.close().catch(() => undefined);
const inFolder = () => [...server.files].filter(([name]) => name.includes("snapshot-")).map(([, file]) => file.bytes.length);
note("3 snapshot files after the kill, bytes", inFolder());
assert.equal(inFolder().length, 2);
await within("b", async ({ call }) => assert.equal((await call("readSnapshot", app)).name, good.name));
await within("a", async ({ call }) => {
  server.fault = { match: /changes-/, kind: "half" };
  server.log.length = 0;
  server.refused.length = 0;
  const outcome = await call("sync", app).catch((error) => String(error).split("\n")[0]);
  // Either way the changes still count as not uploaded.
  assert.equal((await call("info")).pending, 1);
  note("3 dropped change file", {
    outcome,
    puts: server.log.filter((line) => line.startsWith("PUT")).length,
    refused: server.refused.length,
  });
});
await within("b", async (b) => {
  const report = await b.call("sync", app);
  assert.equal(report.waiting.length, 1);
  assert.deepEqual(await stateOf(b), seenByB);
});
const last = await within("a", async (a) => {
  await a.call("sync", app);
  await a.call("publishSnapshot", app);
  return stateOf(a);
});
await within("b", async (b) => {
  assert.deepEqual((await b.call("sync", app)).waiting, []);
  assert.deepEqual(await stateOf(b), last);
});
note("3 interrupted uploads", "ok");

const saved = join(WORK, "from-server");
mkdirSync(saved, { recursive: true });
for (const [name, { bytes }] of server.files) writeFileSync(join(saved, basename(name)), bytes);
if (SQLITE3) {
  const file = readdirSync(saved).filter((name) => name.startsWith("snapshot-")).sort().at(-1);
  const ask = (sql) => execFileSync(SQLITE3, ["-readonly", join(saved, file), sql], { encoding: "utf8" }).trim();
  assert.equal(ask("PRAGMA integrity_check"), "ok");
  assert.equal(ask("SELECT count(*) FROM items"), "3");
  note("4 sqlite3 tool", {
    tool: execFileSync(SQLITE3, ["--version"], { encoding: "utf8" }).split(" ")[0],
    tables: ask(".tables").split(/\s+/),
    titles: ask("SELECT title FROM items ORDER BY title").split("\n"),
    conflict: ask("SELECT field, value FROM conflicts"),
  });
}

// 5. Sizes and times.
note(
  "extension files, bytes",
  Object.fromEntries(
    readdirSync(dist).map((name) => [name, [statSync(join(dist, name)).size, gzipSync(readdirBytes(name)).length]]),
  ),
);
function readdirBytes(name) {
  return execFileSync("cat", [join(dist, name)], { maxBuffer: 1 << 26 });
}
for (const [count, delay] of [
  [1000, 0],
  [1000, 100],
  [10_000, 0],
  [50_000, 0],
]) {
  const folder = server.address(`m${count}-${delay}`);
  const inside = (start) => [...server.files].filter(([name]) => name.startsWith(`m${count}-${delay}/${start}`));
  const bytes = (start) => inside(start).reduce((sum, [, file]) => sum + file.bytes.length, 0);
  const writer = await within(`w${count}-${delay}`, async ({ call }) => {
    const add = await call("addMany", count);
    server.delay = delay;
    const push = await call("sync", folder);
    server.log.length = 0;
    const idle = await call("sync", folder);
    const requests = server.log.length;
    const [{ id }] = await call("items");
    await call("edit", id, "title", "one edit");
    const oneEdit = await call("sync", folder);
    const snapshot = await call("publishSnapshot", folder);
    server.delay = 0;
    const info = await call("info");
    return {
      addMs: add.ms, pushMs: push.ms, idleMs: idle.ms, idleRequests: requests, oneEditMs: oneEdit.ms,
      snapshotMs: snapshot.ms, fileBytes: info.fileBytes,
    };
  });
  const reader = await within(`r${count}-${delay}`, async ({ call }) => {
    server.delay = delay;
    const pull = await call("sync", folder);
    server.delay = 0;
    assert.equal(pull.pulled, count * 2 + 1);
    return { pullMs: pull.ms };
  });
  const [, change] = inside("changes-")[0];
  note(`5 ${count} rows, ${delay} ms per answer`, {
    ...writer,
    ...reader,
    changeFiles: inside("changes-").length,
    changeBytes: bytes("changes-"),
    firstChangeFile: [change.bytes.length, gzipSync(change.bytes).length],
    snapshotBytes: bytes("snapshot-"),
    snapshotGzip: gzipSync(inside("snapshot-")[0][1].bytes).length,
  });
}

await server.stop();
writeFileSync(join(WORK, "results.json"), JSON.stringify(results, null, 2));
console.log("all checks passed");
