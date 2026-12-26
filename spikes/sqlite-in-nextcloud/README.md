# Spike: an extension with SQLite, synced through Nextcloud

Not shipped and not part of the kit's packages. Question: can a Chrome extension keep its data in SQLite and sync it
through a person's own Nextcloud, without a server of its own? Measured on 2026-12-26.

## Answer

**Provisional go (logic tests not run yet)**, with conditions, for small personal data (up to about 10,000 rows, a few devices). SQLite runs well inside a
Manifest V3 extension, and files that are written once make the sync safe without a live shared database.

Before a real app uses it:

1. Run it against a real Nextcloud. Everything below used a fake server.
2. Build compaction. Change files are never deleted here, so the folder and the operation table only grow.
3. Decide what happens to a copied or restored browser profile. The spike detects it and stops; it does not repair it.
4. See `test/sync.test.js` pass in `spike-sqlite.yml` (see [What was not checked](#what-was-not-checked)).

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
  `snapshot-<operations>-<device>-<sha256>.sqlite`. A reader skips a file that is not whole and says so.
- **The one replacement.** A device replaces only its own torn file, with `If-Match` on the version it just read.
- **Snapshots** are ordinary SQLite files (`items`, `conflicts`, `ops`). A new one is read back before older ones are
  deleted, and one older whole snapshot is kept. No device reads its data from a snapshot yet.

## Results

"Browser" is headless Chrome for Testing 161 on Linux with the built extension; two profiles were the two devices, run
one after the other. The server was always the fake one in `test/fake-webdav.js`, on the same machine.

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

One run on a fast desktop; a second run differed by less than a factor of two. A row is two fields, so two operations. The extension is 1.15 MB, of which SQLite's
WebAssembly file is 909 KB (417 KB with gzip). The first open took 418 ms, one after a restart 82 ms.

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
- **Into the kit's `nextcloud` package**: the ETag of a read, and replacing a file only with `If-Match`. Today it can
  only create, or overwrite without a condition.

## What was not checked

- `test/sync.test.js` was **not run yet**. The workflow `spike-sqlite.yml` runs it on the first pull request. It covers
  clock errors, deletes, any order of operations, a lost answer, a missing file and a copied profile. Until it passes,
  those behaviours are written, not proven.
- The browser test runs by hand only. It needs a browser download, kills processes and takes measurements, and nobody
  has seen how stable that is on a hosted runner.
- Nothing ran against a real Nextcloud: ETags behind a compressing proxy, locks (423), quotas, sign-in, shared folders.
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
