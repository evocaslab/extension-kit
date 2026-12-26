// Sync through a folder of files that are written once. A device writes only files that carry its own id, so two devices
// never write the same file, and every file says how to tell whether it is whole.
//
//   changes-<device>-<first>-<last>.jsonl    a header line with the SHA-256 of the rest, then one operation per line
//   changes-<device>-<first>-<last>-<try>.jsonl    the same again, when an upload before left a torn file
//   snapshot-<operations>-<device>-<sha256>.sqlite

const SEGMENT = /^changes-([0-9a-f-]{36})-(\d+)-(\d+)(?:-\d+)?\.jsonl$/;
const SNAPSHOT = /^snapshot-(\d+)-([0-9a-f-]{36})-([0-9a-f]{64})\.sqlite$/;
const pad = (n) => String(n).padStart(10, "0");

/** The most operations in one change file: bounds the memory and what an interrupted upload repeats. */
export const SEGMENT_OPS = 5000;

/** The folder holds operations under this device's id that this device did not write: a copied or restored profile. */
export class CopiedProfileError extends Error {
  constructor(name) {
    super(`${name} was written by a copy of this profile`);
    this.name = "CopiedProfileError";
  }
}

async function sha256(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function encodeSegment(ops) {
  const lines = ops.map((op) => JSON.stringify([op.seq, op.row, op.field, op.value, op.bases, op.at]));
  const body = new TextEncoder().encode(`${lines.join("\n")}\n`);
  const header = new TextEncoder().encode(`${JSON.stringify({ format: 1, sha256: await sha256(body) })}\n`);
  const all = new Uint8Array(header.length + body.length);
  all.set(header);
  all.set(body, header.length);
  return all;
}

/** The operations of a change file; `undefined` when it is not whole or of a format this version does not know. */
export async function decodeSegment(bytes, { device, first, last }) {
  const end = bytes.indexOf(10);
  let header;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
  } catch {
    return undefined;
  }
  if (header.format !== 1) {
    return undefined;
  }
  const body = bytes.subarray(end + 1);
  if ((await sha256(body)) !== header.sha256) {
    return undefined;
  }
  const ops = new TextDecoder()
    .decode(body)
    .trimEnd()
    .split("\n")
    .map((line) => {
      const [seq, row, field, value, bases, at] = JSON.parse(line);
      return { device, seq, row, field, value, bases, at };
    });
  return ops.length === last - first + 1 && ops.every((op, i) => op.seq === first + i) ? ops : undefined;
}

function segmentsIn(files) {
  return files
    .flatMap(({ name }) => {
      const [, device, first, last] = SEGMENT.exec(name) ?? [];
      return device ? [{ name, device, first: Number(first), last: Number(last) }] : [];
    })
    .sort((a, b) => a.first - b.first || a.last - b.last);
}

/**
 * Compares this device's files in the folder with what it believes is uploaded: a lost answer, a torn or missing file.
 * Returns the names of its torn files; their operations count as not uploaded, so they are written again.
 */
async function reconcile(store, remote, own) {
  const torn = new Set();
  let covered = 0;
  for (const segment of own) {
    if (segment.first > covered + 1) break;
    if (segment.last > store.pushed) {
      if (segment.last > store.lastSeq()) throw new CopiedProfileError(segment.name);
      const bytes = await remote.read(segment.name);
      const there = bytes && (await decodeSegment(bytes, segment));
      if (!there) {
        torn.add(segment.name);
        continue;
      }
      if (JSON.stringify(there) !== JSON.stringify(store.ownOps(segment.first, segment.last))) {
        throw new CopiedProfileError(segment.name);
      }
    }
    covered = Math.max(covered, segment.last);
  }
  store.pushed = covered;
  return torn;
}

/**
 * One round: take in what the others wrote, then write what is new here. Can be stopped at any point and run again.
 * `waiting` names the files that could not be taken in yet; they are tried again in the next round.
 */
export async function sync(store, remote) {
  store.bind(remote.place);
  await remote.prepare();
  const segments = segmentsIn(await remote.list());
  const torn = await reconcile(store, remote, segments.filter((s) => s.device === store.device));

  const report = { pulled: 0, pushed: 0, waiting: [] };
  const skipped = [];
  for (const segment of segments) {
    const known = store.lastSeq(segment.device);
    if (segment.device === store.device || segment.last <= known) continue;
    // A file that starts after a gap is not taken in, so the operations of a device never have a hole.
    const bytes = segment.first > known + 1 ? undefined : await remote.read(segment.name);
    const ops = bytes && (await decodeSegment(bytes, segment));
    if (!ops) {
      skipped.push(segment);
      continue;
    }
    const fresh = ops.filter((op) => op.seq > known);
    store.apply(fresh);
    report.pulled += fresh.length;
  }
  // A torn file does not matter once its operations came in another file.
  report.waiting = skipped.filter((s) => s.last > store.lastSeq(s.device)).map((s) => s.name);

  for (let ops; (ops = store.ownOps(store.pushed + 1, store.pushed + SEGMENT_OPS)).length > 0; ) {
    const [first, last] = [ops[0].seq, ops.at(-1).seq];
    const range = `changes-${store.device}-${pad(first)}-${pad(last)}`;
    let name = `${range}.jsonl`;
    for (let again = 2; torn.has(name); again++) name = `${range}-${again}.jsonl`;
    if (!(await remote.create(name, await encodeSegment(ops)))) {
      // It appeared after the listing; the next round compares it.
      report.waiting.push(name);
      break;
    }
    store.pushed = last;
    report.pushed += ops.length;
  }
  return report;
}

function snapshotsIn(files) {
  return files
    .flatMap(({ name }) => {
      const [, ops, device, hash] = SNAPSHOT.exec(name) ?? [];
      return device ? [{ name, ops: Number(ops), device, hash }] : [];
    })
    .sort((a, b) => b.ops - a.ops || (a.name < b.name ? 1 : -1));
}

/** The snapshot with the most operations that is whole; a torn one is passed over. */
export async function readSnapshot(remote) {
  for (const { name, hash } of snapshotsIn(await remote.list())) {
    const bytes = await remote.read(name);
    if (bytes && (await sha256(bytes)) === hash) {
      return { name, bytes };
    }
  }
  return undefined;
}

/** Writes a snapshot under a new name, reads it back, and only then deletes this device's older ones but one. */
export async function publishSnapshot(store, remote) {
  store.bind(remote.place);
  await remote.prepare();
  const bytes = store.snapshot();
  const hash = await sha256(bytes);
  const name = `snapshot-${pad(store.opCount())}-${store.device}-${hash}.sqlite`;
  const whole = async (file, wanted) => {
    const found = await remote.read(file);
    return found !== undefined && (await sha256(found)) === wanted;
  };
  if (!(await remote.create(name, bytes)) && !(await whole(name, hash))) {
    // Torn. The name says what the content has to be, so nothing else can be lost by deleting it.
    await remote.remove(name);
    await remote.create(name, bytes);
  }
  if (!(await whole(name, hash))) {
    throw new Error(`${name} did not arrive whole`);
  }
  const own = snapshotsIn(await remote.list()).filter((s) => s.device === store.device && s.name !== name);
  // The first of the rest stays as the one before; it may be torn, so whole ones are looked for.
  let kept = false;
  for (const old of own) {
    if (!kept && (await whole(old.name, old.hash))) {
      kept = true;
    } else {
      await remote.remove(old.name);
    }
  }
  return { name, size: bytes.length };
}
