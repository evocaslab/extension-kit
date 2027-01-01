// The built extension in a real Chromium against a real, throwaway Nextcloud on this machine, signed in through its
// login page. The browser talks to a small proxy, which can refuse connections and cut an upload halfway.
//
//   CHROMIUM=<chrome binary> WORK=<empty folder> NEXTCLOUD=http://127.0.0.1:8080 ADMIN=<name> ADMIN_PASSWORD=<password>
//   SQLITE3=<sqlite3 binary> node test/real.js
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer, request as ask } from "node:http";
import { join } from "node:path";
import { chromium } from "playwright-core";

const { CHROMIUM, WORK, NEXTCLOUD, ADMIN, ADMIN_PASSWORD, SQLITE3 } = process.env;
assert(CHROMIUM && WORK && NEXTCLOUD && ADMIN && ADMIN_PASSWORD && SQLITE3, "see the head of this file");
const dist = join(import.meta.dirname, "..", "dist", "app");
const results = {};
const note = (key, value) => {
  results[key] = value;
  console.log(key, JSON.stringify(value));
};

// The proxy. `down` drops every connection; `cut` matches the next PUT whose upload is broken off halfway.
const target = new URL(NEXTCLOUD);
let down = false;
let cut;
let cuts = 0;
const proxy = createServer((incoming, outgoing) => {
  if (down) return void incoming.socket.destroy();
  const upstream = ask(
    { host: target.hostname, port: target.port, method: incoming.method, path: incoming.url, headers: incoming.headers },
    (answer) => {
      outgoing.writeHead(answer.statusCode, answer.headers);
      answer.pipe(outgoing);
    },
  );
  upstream.on("error", () => incoming.socket.destroy());
  if (incoming.method === "PUT" && cut?.test(decodeURIComponent(incoming.url))) {
    cut = undefined;
    const chunks = [];
    incoming.on("data", (chunk) => chunks.push(chunk));
    incoming.on("end", () => {
      const body = Buffer.concat(chunks);
      cuts += 1;
      upstream.write(body.subarray(0, body.length >> 1), () => {
        upstream.destroy();
        incoming.socket.destroy();
      });
    });
    return;
  }
  incoming.pipe(upstream);
});
await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${proxy.address().port}`;
const folder = `${base}/apps/files/files?dir=/spike-sqlite`;

const basic = (user, password) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

async function account(name) {
  const password = `${randomUUID()}-Aa1`;
  const answer = await fetch(`${NEXTCLOUD}/ocs/v2.php/cloud/users?format=json`, {
    method: "POST",
    headers: { Authorization: basic(ADMIN, ADMIN_PASSWORD), "OCS-APIRequest": "true" },
    body: new URLSearchParams({ userid: name, password }),
  });
  assert.equal(answer.status, 200, `creating ${name}: ${await answer.text()}`);
  return { name, password };
}
const owner = await account("spike-owner");
const other = await account("spike-other");

const dav = (user, path, init = {}) =>
  fetch(`${NEXTCLOUD}/remote.php/dav/files/${user.name}/${path}`, {
    ...init,
    headers: { Authorization: basic(user.name, user.password), ...init.headers },
  });

/** The names of the files in the sync folder of a user; `undefined` when there is no such folder. */
async function namesOf(user) {
  const answer = await dav(user, "spike-sqlite/", { method: "PROPFIND", headers: { Depth: "1" } });
  if (answer.status === 404) return undefined;
  assert.equal(answer.status, 207);
  return [...(await answer.text()).matchAll(/<d:href>[^<]*\/spike-sqlite\/([^<]+)<\/d:href>/g)].map((m) => m[1]);
}

async function signIn(context, user) {
  await context.clearCookies();
  const page = await context.newPage();
  await page.goto(`${base}/index.php/login`);
  await page.fill("input[name=user]", user.name);
  await page.fill("input[name=password]", user.password);
  await page.press("input[name=password]", "Enter");
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 60_000 });
  await page.close();
}

/** One device: a profile with the extension, signed in. Runs `work` and closes the browser. */
async function within(profile, work, user = owner) {
  const context = await chromium.launchPersistentContext(join(WORK, "profiles", profile), {
    executablePath: CHROMIUM,
    headless: true,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  try {
    await signIn(context, user);
    const background = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(background.url()).host}/app.html`);
    const call = (...args) => page.evaluate((all) => globalThis.store(...all), args);
    return await work({ context, call });
  } finally {
    await context.close();
  }
}

const stateOf = async ({ call }) => ({ items: await call("items"), conflicts: await call("conflicts") });
const titles = (state) => state.items.map((item) => item.title).sort();

// Two devices, the same and different rows, changed while the server cannot be reached.
const rows = await within("a", async ({ call }) => {
  await call("add", ["one", "two", "three"].map((title) => ({ title, qty: 1 })));
  await call("sync", folder);
  return Object.fromEntries((await call("items")).map((item) => [item.title, item.id]));
});
await within("b", async ({ call }) => {
  await call("sync", folder);
  assert.equal((await call("items")).length, 3);
});
await within("a", async ({ call }) => {
  down = true;
  await call("edit", rows.one, "title", "one from a");
  await call("edit", rows.two, "title", "two from a");
  await assert.rejects(call("sync", folder));
  down = false;
});
await within("b", async ({ call }) => {
  down = true;
  await call("edit", rows.one, "title", "one from b");
  await call("edit", rows.three, "title", "three from b");
  await assert.rejects(call("sync", folder));
  down = false;
});
await within("a", ({ call }) => call("sync", folder));
const seenByB = await within("b", async (b) => {
  await b.call("sync", folder);
  return stateOf(b);
});
const seenByA = await within("a", async (a) => {
  await a.call("sync", folder);
  return stateOf(a);
});
assert.deepEqual(seenByA, seenByB);
assert.deepEqual(titles(seenByA), ["one from b", "three from b", "two from a"]);
assert.equal(seenByA.conflicts.length, 1);
note("two devices", seenByA);

// The upload of a change file is cut halfway.
await within("a", async ({ call }) => {
  await call("edit", rows.two, "title", "sent through a cut");
  cut = /\/changes-/;
  const first = await call("sync", folder).then(
    (report) => report,
    (error) => String(error).split("\n")[0],
  );
  assert.equal(cuts, 1, "the upload was not cut");
  note("cut upload", { first, pendingAfter: (await call("info")).pending, files: await namesOf(owner) });
  await call("sync", folder);
  assert.equal((await call("info")).pending, 0);
});
const afterCut = await within("b", async (b) => {
  const report = await b.call("sync", folder);
  assert.deepEqual(report.waiting, []);
  return stateOf(b);
});
assert.deepEqual(titles(afterCut), ["one from b", "sent through a cut", "three from b"]);
note("second device after the cut", "has the change");

// The same database, another account: sync stops and that account gets nothing.
await within(
  "a",
  async ({ call }) => {
    await assert.rejects(call("sync", folder), (error) => {
      note("other account", String(error).split("\n")[0]);
      return true;
    });
    await assert.rejects(call("publishSnapshot", folder));
  },
  other,
);
assert.equal(await namesOf(other), undefined, "the other account's folder was written");

// The snapshot, taken from the server, in the command line tool.
const snapshot = await within("a", async ({ call }) => {
  await call("sync", folder);
  return call("publishSnapshot", folder);
});
const saved = join(WORK, "snapshot.sqlite");
writeFileSync(saved, Buffer.from(await (await dav(owner, `spike-sqlite/${snapshot.name}`)).arrayBuffer()));
const sql = (query) => execFileSync(SQLITE3, ["-readonly", saved, query], { encoding: "utf8" }).trim();
assert.equal(sql("PRAGMA integrity_check"), "ok");
assert.equal(sql("SELECT count(*) FROM items"), "3");
note("snapshot", { bytes: snapshot.size, integrity: "ok", rows: 3 });

// Sizes and times with 10,000 rows, in a folder and profiles of their own.
const large = `${base}/apps/files/files?dir=/spike-large`;
const written = await within("large-a", async ({ call }) => {
  await call("addMany", 10_000);
  const push = await call("sync", large);
  const idle = await call("sync", large);
  const published = await call("publishSnapshot", large);
  return { pushMs: push.ms, idleMs: idle.ms, snapshotMs: published.ms, snapshotBytes: published.size };
});
const read = await within("large-b", async ({ call }) => {
  const pull = await call("sync", large);
  assert.equal(pull.pulled, 20_000);
  return { pullMs: pull.ms };
});
note("10000 rows", { ...written, ...read });

proxy.closeAllConnections();
proxy.close();
writeFileSync(join(WORK, "results.json"), JSON.stringify(results, null, 2));
console.log("all checks passed");
