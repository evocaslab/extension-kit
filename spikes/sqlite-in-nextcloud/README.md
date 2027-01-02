# Spike: an extension with SQLite, synced through Nextcloud

Not shipped and not part of the kit's packages. Question: can a Chrome extension keep its data in SQLite and sync it
through a person's own Nextcloud, without a server of its own? Measured on 2026-12-26.

## Answer

**Provisional go**, with conditions, for small personal data: up to about
10,000 rows and a few devices of one person. SQLite runs well inside a Manifest V3 extension, and files that are written
once avoid that two devices write the same file. They do not make the sync safe by themselves: see [Limits](#limits).

Before a real app uses it:

1. Run it against the server it will use, over HTTPS and through its usual reverse proxy (see
   [Against a real Nextcloud](#against-a-real-nextcloud)). The manifest allows only `127.0.0.1`: this needs the server's
   address in `host_permissions`.
2. Build compaction. Change files are never deleted here, so the folder and the operation table only grow.
3. Decide what happens to a copied or restored browser profile. The spike detects it and stops, unless both copies sync
   at the same moment; it does not repair it.

No-go for several people editing one data set live, or for data that must never merge by rule (payments, stock limits).

## How it works

- **Where the database lives.** `background.js` opens one hidden page (offscreen document, reason `WORKERS`), which
  starts one dedicated worker. Only that worker opens the database, through SQLite's `opfs-sahpool` storage. All pages
  of the extension send it messages.
- **Edits are operations.** An edit records the operations it replaces (`bases`). Of two edits, the one that knew of
  the other wins, whatever the clocks say. If neither knew of the other, the later clock wins and the other is listed
  in the `conflicts` table until the person settles it. A delete loses against an edit made elsewhere meanwhile.
- **Files are written once.** A device writes only names with its own id, always with `If-None-Match: *`:
  `changes-<device>-<first>-<last>.jsonl` (with a SHA-256 in its first line) and
  `snapshot-<operations>-<device>-<sha256>.sqlite`.
- **Torn files.** A reader skips a change file that is not whole **and every later file of that device**, and names them
  as waiting. The device that wrote it counts those changes as not uploaded and writes them again under a new name
  (`...-2.jsonl`), after which the readers go on. Nothing is compared by ETag, so a proxy that changes ETags does no
  harm. A torn snapshot is deleted and written again; its name fixes what the content has to be.
- **One place.** The first sync or snapshot upload ties the database to the server, account and folder. With any other,
  both stop with an error before they read or write a file there. `readSnapshot` does not check this: it downloads the
  snapshot of whoever is signed in, and returns only its name and size. An app should show the account before the first
  sync.
- **Snapshots** are ordinary SQLite files (`items`, `conflicts`, `ops`). A new one is read back before older ones are
  deleted, and one older whole snapshot is kept. No device reads its data from a snapshot yet.

## Results

"Browser" is headless Chrome for Testing 161 on Linux with the built extension; two profiles were the two devices, run
one after the other. The server was always the fake one in `test/fake-webdav.js`, on the same machine.

These are results of the first version of the code (2026-12-26). Afterwards the repair of torn files, the tie to one
account, unknown formats, one case of `settle` and the manifest's permissions changed, and the browser test was not
repeated.

| Done when | Result |
| --- | --- |
| Rows in SQLite, offline, restart | Browser: passed, also after killing the browser right after an edit. "Offline" means that the server was down |
| Two devices, different rows and the same row | Browser: both ended the same; the losing title was listed on both |
| Interrupted upload | Browser: killed in the middle of a snapshot upload with half a file stored; the other device read the one before. A half-stored change file was passed over, then repaired |
| Snapshot in the command line tool | `sqlite3` 3.46.1 opened the file that the browser uploaded; `integrity_check` said `ok` |
| Sizes, times, limits | below |

Chrome repeated an upload by itself after the connection dropped (two PUTs in the server's log, the second refused with
412). So "the file exists" can mean "my own half-written file", and it must be compared, never taken as success.

### Sizes and times

One run on a fast desktop; a second run differed by less than a factor of two. A row is two fields, so two operations.
The extension is 1.15 MB, of which SQLite's WebAssembly file is 909 KB (417 KB with gzip). The first open took 418 ms,
one after a restart 82 ms.

| | 1,000 rows | 1,000 rows, 100 ms per answer | 10,000 rows | 50,000 rows |
| --- | --- | --- | --- | --- |
| Add the rows locally | 0.17 s | 0.19 s | 1.4 s | 7.7 s |
| First upload | 0.04 s | 0.45 s | 0.40 s | 1.8 s |
| New device, first sync | 0.19 s | 0.71 s | 1.8 s | 8.0 s |
| Sync with nothing new (3 requests) | 4 ms | 0.31 s | 7 ms | 7 ms |
| Sync of one edit | 24 ms | 0.44 s | 33 ms | 59 ms |
| Write a snapshot | 13 ms | 0.52 s | 86 ms | 0.38 s |
| Local database | 0.58 MB | 0.58 MB | 5.4 MB | 27 MB |
| Change files | 0.18 MB | 0.18 MB | 1.8 MB | 9.3 MB |
| Snapshot | 0.52 MB | 0.52 MB | 4.8 MB | 24 MB |

Gzip would shrink change files and snapshots to about a fifth. It is not built.

### Limits

- **Do not share the folder.** The checksum finds damage, not forgery: whoever can write there can add changes in the
  name of any device.
- **The tie to one place cannot be undone.** It is stored before the folder is prepared, so a mistyped folder on the first
  sync keeps the database tied to it until the database is wiped. Another host name of the same server also stops the
  sync.
- **A database from before the tie existed** is tied to whoever is signed in at its next sync, without a check, even if
  it was synced with another account before.
- **Two copies of one profile that sync at the same moment are not detected.** Both list the folder before either
  writes, the files overlap, and devices can end up different without an error.
- A change file that is damaged after its upload (a server restored from a backup, say) is not repaired. New devices stop
  there and name it as waiting; the device that wrote it does not notice.
- If the folder is lost, each device writes only its own changes again. Those of a device no longer in use do not come
  back, and nothing says so.
- Change files of a later format are named as waiting, not explained. The local tables have no version, so there is no
  way to upgrade them yet.
- The page can only add and show rows. Sync, editing, deleting and settling are reachable only through the test.
- Each sync with changes adds a file, and every sync lists the whole folder.
- A snapshot is built in memory and sent as one PUT. The server's request limit and timeouts apply; Nextcloud's manual
  names 1 GiB as Apache's default for clients that do not split uploads.
- Sync runs through the signed-in browser session, so it stops when the person is signed out.
- `navigator.storage.persisted()` was false even with the `unlimitedStorage` permission. Chrome's page says that the
  permission exempts from eviction; treat the local copy as replaceable anyway.

## What the platform allows

Read on 2026-12-26; "seen" was also observed in the browser run.

- Synchronous private file access exists only in dedicated workers ([MDN][sync-handle]). Seen: missing in the service
  worker and in pages.
- A service worker cannot start a worker ([MDN][worker]; seen). An offscreen document can, may stay open except for the
  audio reason, and only one may exist ([Chrome][offscreen]).
- WebAssembly needs `'wasm-unsafe-eval'` in `extension_pages` ([Chrome][csp]). Seen: without that line, compiling is
  refused.
- `opfs-sahpool` needs no COOP/COEP headers and allows one connection ([SQLite][persistence]).
- Nextcloud's WebDAV server library answers 412 when `If-Match` or `If-None-Match` fails ([sabre/dav][sabre]).
  Nextcloud's own WebDAV page does not describe these two headers ([manual][nc-dav]).
- Nextcloud writes an upload to a `.part` file and renames it, and refuses a wrong length, but on some storages it
  writes the final file directly ([source][nc-file]). Hence the checksum in every file.
- Nextcloud's upload lock is not taken for a file that does not exist yet ([source][nc-lock]), so two devices creating
  one name at once might not be kept apart. Names that carry the device id avoid the question.

## Encryption, designed only

- One random 256-bit data key per folder encrypts every file with AES-GCM and a fresh 96-bit nonce. The file name goes
  in as additional data, so a renamed or swapped file is refused.
- The data key lies in the folder, wrapped by a key derived from a passphrase (PBKDF2 from WebCrypto, or Argon2id with
  one more WebAssembly file). Changing the passphrase wraps the key again and rewrites no data.
- File names still show device ids, counts, sizes and times. The hash in a snapshot's name must be of the encrypted
  bytes, or it tells whether two contents are equal.
- An encrypted snapshot no longer opens in other tools, so the app needs an export. A lost passphrase loses the server
  copy; the devices keep theirs.
- The local database stays unencrypted.

## If this goes on

- **Compaction**: a device deletes its change files up to N only once a whole snapshot covers them, and a device that
  finds a gap takes the operations from the snapshot. Without the second half, the first loses data.
- **The Dependabot entry** for this folder goes when the spike ends: when the code moves into an app or the kit, or when
  the folder is deleted.

## Against a real Nextcloud

`test/real.js`, run in `spike-sqlite.yml` on 2027-01-01: the built extension in headless Chromium, signed in through the
login page of a throwaway Nextcloud 35 (SQLite inside, plain HTTP, a small test proxy in front).

- Two devices changed different rows and the same row while the server could not be reached; both ended the same and
  the losing title was listed as a conflict.
- The upload of a change file was cut halfway. The same sync still stored it, and the second device got the change.
- Signed in as another user, sync and snapshot upload stopped, and nothing was written to that account.
- The snapshot downloaded from the server passed `integrity_check` in `sqlite3`.
- 10,000 rows: first upload 0.8 s, a new device's first sync 1.5 s, a sync with nothing new 64 ms, snapshot 0.24 s
  (4.8 MB).

## What was not checked

- `spike-sqlite.yml` runs `test/sync.test.js` and `test/real.js`, only on pull requests, not on `main`.
- `test/browser.js` runs by hand only. It needs a browser download, kills processes and takes measurements, and nobody
  has seen how stable that is on a hosted runner. It passed on the current code on 2026-12-27.
- Against a real Nextcloud: locks (423), quotas, HTTPS and a production reverse proxy were not tried. The cut upload went
  through within the same sync, so the repair of a torn file was only exercised with the fake server.
- Both devices were never open at the same time, and no other browser or operating system was tried.
- Nobody looked into the Chrome Web Store review.

## Run it

```bash
pnpm install --frozen-lockfile
CHROMIUM=/path/to/chrome WORK=/an/empty/folder SQLITE3=/path/to/sqlite3 pnpm run browser
```

It needs the kit's own `pnpm install` first. Packages, for the spike only: `@sqlite.org/sqlite-wasm` 3.55.0-build1
(Apache-2.0), `esbuild` 0.28.2 (MIT), `playwright-core` 1.66.0 (Apache-2.0), each older than the 7-day cooldown.

[sync-handle]: https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle
[worker]: https://developer.mozilla.org/en-US/docs/Web/API/Worker
[offscreen]: https://developer.chrome.com/docs/extensions/reference/api/offscreen
[csp]: https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy
[persistence]: https://sqlite.org/wasm/doc/trunk/persistence.md
[sabre]: https://github.com/sabre-io/dav/blob/master/lib/DAV/Server.php
[nc-dav]: https://docs.nextcloud.com/server/latest/developer_manual/client_apis/WebDAV/basic.html
[nc-file]: https://github.com/nextcloud/server/blob/master/apps/dav/lib/Connector/Sabre/File.php
[nc-lock]: https://github.com/nextcloud/server/blob/master/apps/dav/lib/Connector/Sabre/LockPlugin.php
