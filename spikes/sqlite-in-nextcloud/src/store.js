// The local database. Every edit is an operation in `ops`; `items` and `conflicts` are computed from the operations of a
// row and can always be computed again. The result depends on the set of operations only, not on their order of arrival.

export const FIELDS = ["title", "qty"];
const DELETED = "deleted";

const TABLES = (schema) => `
  CREATE TABLE IF NOT EXISTS ${schema}.ops (
    device TEXT NOT NULL, seq INTEGER NOT NULL, row TEXT NOT NULL, field TEXT NOT NULL, value,
    bases TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (device, seq)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS ${schema}.ops_row ON ops (row);
  CREATE TABLE IF NOT EXISTS ${schema}.items (id TEXT PRIMARY KEY, title, qty) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS ${schema}.conflicts (
    row TEXT NOT NULL, field TEXT NOT NULL, op TEXT PRIMARY KEY, value, device TEXT NOT NULL, at INTEGER NOT NULL
  ) WITHOUT ROWID;`;

const idOf = (op) => `${op.device}:${op.seq}`;

/** Later wins; the clock decides only between edits that did not know of each other. */
const later = (a, b) => a.at - b.at || (a.device < b.device ? -1 : a.device > b.device ? 1 : a.seq - b.seq);

/** Per field the operations that no other operation of the field replaced, the winner last. */
function headsOf(ops) {
  const fieldOf = new Map(ops.map((op) => [idOf(op), op.field]));
  const replaced = new Set(ops.flatMap((op) => op.bases.filter((base) => fieldOf.get(base) === op.field)));
  const heads = new Map();
  for (const op of ops.filter((one) => !replaced.has(idOf(one))).sort(later)) {
    heads.set(op.field, [...(heads.get(op.field) ?? []), op]);
  }
  return heads;
}

/** The visible row (`undefined` when deleted) and the edits that lost against one they did not know. */
export function foldRow(ops) {
  const heads = headsOf(ops);
  const deletes = (heads.get(DELETED) ?? []).filter((op) => op.value === 1);
  heads.delete(DELETED);
  const known = [...heads.values()].flat().map(idOf);
  // An edit made elsewhere without knowing of the delete brings the row back; the delete is then the losing edit.
  if (known.length === 0 || deletes.some((op) => known.every((id) => op.bases.includes(id)))) {
    return { row: undefined, lost: [] };
  }
  const row = {};
  const lost = [...deletes];
  for (const [field, all] of heads) {
    const winner = all.at(-1);
    row[field] = winner.value;
    lost.push(...all.filter((op) => op.value !== winner.value));
  }
  return { row, lost };
}

/** The database was synced with another server, account or folder before: going on would mix two people's data. */
export class OtherPlaceError extends Error {
  constructor(known, place) {
    super(`this database belongs to ${known}, not to ${place}`);
    this.name = "OtherPlaceError";
  }
}

export class Store {
  /** `sqlite3` is the initialised module, `db` an open `oo1.DB`. */
  constructor(sqlite3, db, clock = Date.now) {
    this.sqlite3 = sqlite3;
    this.db = db;
    this.clock = clock;
    db.exec(`${TABLES("main")} CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value) WITHOUT ROWID;`);
    db.exec({ sql: "INSERT OR IGNORE INTO meta VALUES ('device', ?), ('pushed', 0)", bind: [crypto.randomUUID()] });
    this.device = db.selectValue("SELECT value FROM meta WHERE key = 'device'");
  }

  /** Ties the database to the first place it is synced with, for good. */
  bind(place) {
    this.db.exec({ sql: "INSERT OR IGNORE INTO meta VALUES ('place', ?)", bind: [place] });
    const known = this.db.selectValue("SELECT value FROM meta WHERE key = 'place'");
    if (known !== place) throw new OtherPlaceError(known, place);
  }

  get pushed() {
    return this.db.selectValue("SELECT value FROM meta WHERE key = 'pushed'");
  }

  set pushed(seq) {
    this.db.exec({ sql: "UPDATE meta SET value = ? WHERE key = 'pushed'", bind: [seq] });
  }

  /** The last operation known of a device; operations of one device are always taken in without a gap. */
  lastSeq(device = this.device) {
    return this.db.selectValue("SELECT coalesce(max(seq), 0) FROM ops WHERE device = ?", [device]);
  }

  ops(where, bind) {
    return this.db
      .selectObjects(`SELECT device, seq, row, field, value, bases, at FROM ops WHERE ${where} ORDER BY device, seq`, bind)
      .map((op) => ({ ...op, bases: JSON.parse(op.bases) }));
  }

  ownOps(first, last) {
    return this.ops("device = ? AND seq BETWEEN ? AND ?", [this.device, first, last]);
  }

  items() {
    return this.db.selectObjects("SELECT id, title, qty FROM items ORDER BY id");
  }

  conflicts() {
    return this.db.selectObjects("SELECT row, field, op, value, device, at FROM conflicts ORDER BY op");
  }

  /** Takes operations in, all or none. One that is known already changes nothing. */
  apply(ops) {
    this.db.transaction(() => {
      const insert = this.db.prepare("INSERT OR IGNORE INTO ops VALUES (?, ?, ?, ?, ?, ?, ?)");
      try {
        for (const op of ops) {
          insert.bind([op.device, op.seq, op.row, op.field, op.value, JSON.stringify(op.bases), op.at]).stepReset();
        }
      } finally {
        insert.finalize();
      }
      for (const row of new Set(ops.map((op) => op.row))) {
        this.#show(row);
      }
    });
  }

  #show(id) {
    const { row, lost } = foldRow(this.ops("row = ?", [id]));
    this.db.exec({ sql: "DELETE FROM items WHERE id = ?", bind: [id] });
    this.db.exec({ sql: "DELETE FROM conflicts WHERE row = ?", bind: [id] });
    if (row) {
      this.db.exec({ sql: "INSERT INTO items VALUES (?, ?, ?)", bind: [id, row.title ?? null, row.qty ?? null] });
    }
    for (const op of lost) {
      this.db.exec({
        sql: "INSERT INTO conflicts VALUES (?, ?, ?, ?, ?, ?)",
        bind: [id, op.field, idOf(op), op.value, op.device, op.at],
      });
    }
  }

  #record(changes, notBefore = 0) {
    const at = Math.max(this.clock(), notBefore);
    let seq = this.lastSeq();
    this.apply(changes.map((change) => ({ ...change, device: this.device, seq: ++seq, at })));
  }

  /** Adds rows (`{ title, qty }`) and returns their ids. */
  add(rows) {
    const ids = rows.map(() => crypto.randomUUID());
    this.#record(rows.flatMap((row, i) => FIELDS.map((field) => ({ row: ids[i], field, value: row[field], bases: [] }))));
    return ids;
  }

  #heads(id, field) {
    return headsOf(this.ops("row = ?", [id])).get(field) ?? [];
  }

  /** Sets one field. A losing edit that is on show stays on show until `settle`. */
  edit(id, field, value) {
    const heads = this.#heads(id, field);
    const bases = heads.filter((op) => op.value === heads.at(-1).value).map(idOf);
    // A losing edit stays a head: the new edit is dated after it, so that a slow clock cannot make it win again.
    this.#record([{ row: id, field, value, bases }], Math.max(0, ...heads.map((op) => op.at + 1)));
  }

  /** The person looked at the conflict and chose: the value replaces every edit known of the field. */
  settle(id, field, value) {
    if (field === DELETED && value === 1) {
      // A delete counts only when it knows every field's edits, not just the other deletes.
      this.remove(id);
      return;
    }
    this.#record([{ row: id, field, value, bases: this.#heads(id, field).map(idOf) }]);
  }

  remove(id) {
    const bases = [...headsOf(this.ops("row = ?", [id])).values()].flat().map(idOf);
    this.#record([{ row: id, field: DELETED, value: 1, bases }]);
  }

  opCount() {
    return this.db.selectValue("SELECT count(*) FROM ops");
  }

  /** An ordinary SQLite file with the rows, the conflicts and the operations, without this device's own state. */
  snapshot() {
    this.db.exec("ATTACH ':memory:' AS snap");
    try {
      this.db.exec(TABLES("snap"));
      for (const table of ["ops", "items", "conflicts"]) {
        this.db.exec(`INSERT INTO snap.${table} SELECT * FROM main.${table}`);
      }
      return this.sqlite3.capi.sqlite3_js_db_export(this.db, "snap");
    } finally {
      this.db.exec("DETACH snap");
    }
  }
}
