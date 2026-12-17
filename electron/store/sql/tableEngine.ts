// Generic table engine: turns a TableDef into SQL. Entity tables carry id, created_at, updated_at and position
// plus the def's columns; child tables hang off the id through `def.fk` with ON DELETE CASCADE.
// Pure (takes a DatabaseSync, never imports electron).
import type { DatabaseSync, StatementSync } from "node:sqlite";
import type { ColType, TableDef } from "./tableDef";

type Rec = Record<string, unknown>;
type Cell = string | number | null;

const cache = new WeakMap<DatabaseSync, Map<string, StatementSync>>();
function stmt(db: DatabaseSync, sql: string): StatementSync {
  let m = cache.get(db);
  if (m === undefined) { m = new Map(); cache.set(db, m); }
  let s = m.get(sql);
  if (s === undefined) { s = db.prepare(sql); m.set(sql, s); }
  return s;
}

const isObj = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const getPath = (obj: unknown, path: string): unknown => {
  let cur = obj;
  for (const k of path.split(".")) {
    if (!isObj(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
};
/** Sets `path` only when its parent object exists (a missing row child stays undefined). */
function setPath(obj: Rec, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys.pop() as string;
  const parent = keys.length === 0 ? obj : getPath(obj, keys.join("."));
  if (isObj(parent)) parent[last] = value;
}

const toDb = (type: ColType, v: unknown): Cell => {
  if (v === null || v === undefined) return null;
  if (type === "bool") return v ? 1 : 0;
  if (type === "json") return JSON.stringify(v);
  return v as string | number;
};
function parseJson(v: unknown): unknown {
  if (typeof v !== "string") return null;
  try { return JSON.parse(v); } catch { return null; }   // unreadable text reads as absent; the collection's heal() decides
}
const fromDb = (type: ColType, v: unknown): unknown =>
  v === null || v === undefined ? null : type === "bool" ? v === 1 || v === 1n : type === "json" ? parseJson(v) : v;

const marks = (n: number): string => Array.from({ length: n }, () => "?").join(", ");

function readRows(db: DatabaseSync, sql: string): Rec[] {
  return stmt(db, sql).all() as Rec[];
}
function group(rows: Rec[], fk: string): Map<string, Rec[]> {
  const out = new Map<string, Rec[]>();
  for (const r of rows) {
    const id = r[fk] as string;
    const l = out.get(id);
    if (l === undefined) out.set(id, [r]); else l.push(r);
  }
  return out;
}

/** Every record in position order: one query for the main table and one for each child table. */
export function readAll(db: DatabaseSync, def: TableDef): Rec[] {
  const fk = def.fk;
  const mains = readRows(db, `SELECT * FROM ${def.table} ORDER BY position`);
  const recs: Rec[] = mains.map((m) => {
    const rec: Rec = { id: m.id, createdAt: m.created_at, updatedAt: m.updated_at };
    for (const c of def.cols) setPath(rec, c.path, fromDb(c.type, m[c.column]));
    return rec;
  });
  for (const child of def.children) {
    const by = group(readRows(db, orderedSelect(child.table, child, fk)), fk);
    recs.forEach((rec) => {
      const rows = by.get(rec.id as string) ?? [];
      switch (child.kind) {
        case "row":
          if (rows.length === 0) break;
          if (getPath(rec, child.path) === undefined) setPath(rec, child.path, {});
          for (const c of child.cols) setPath(rec, `${child.path}.${c.path}`, fromDb(c.type, rows[0][c.column]));
          break;
        case "list":
          setPath(rec, child.path, rows.map((r) => r[child.column]));
          break;
        case "map": {
          const o: Rec = {};
          for (const r of rows) o[r[child.keyColumn] as string] = r[child.valueColumn];
          setPath(rec, child.path, o);
          break;
        }
        case "tuples":
          setPath(rec, child.path, rows.map((r) => child.cols.map((c) => fromDb(c.type, r[c.column]))));
          break;
      }
    });
  }
  return recs;
}

function orderedSelect(table: string, child: TableDef["children"][number], fk: string): string {
  const order = child.kind === "list" ? `${fk}, position`
    : child.kind === "map" ? `${fk}, ${child.keyColumn}`
    : child.kind === "tuples" ? `${fk}, ${child.cols[0].column}`
    : fk;
  return `SELECT * FROM ${table} ORDER BY ${order}`;
}

function insertChildren(db: DatabaseSync, def: TableDef, rec: Rec): void {
  const id = rec.id as string;
  const fk = def.fk;
  for (const child of def.children) {
    const value = getPath(rec, child.path);
    switch (child.kind) {
      case "row": {
        if (!isObj(value)) break;
        const cols = child.cols;
        stmt(db, `INSERT INTO ${child.table} (${fk}, ${cols.map((c) => c.column).join(", ")}) VALUES (${marks(cols.length + 1)})`)
          .run(id, ...cols.map((c) => toDb(c.type, getPath(value, c.path))));
        break;
      }
      case "list": {
        if (!Array.isArray(value)) break;
        const s = stmt(db, `INSERT INTO ${child.table} (${fk}, position, ${child.column}) VALUES (?, ?, ?)`);
        value.forEach((v, i) => s.run(id, i, v as string));
        break;
      }
      case "map": {
        if (!isObj(value)) break;
        const s = stmt(db, `INSERT INTO ${child.table} (${fk}, ${child.keyColumn}, ${child.valueColumn}) VALUES (?, ?, ?)`);
        for (const [k, v] of Object.entries(value)) if (v !== null && v !== undefined) s.run(id, k, v as string);
        break;
      }
      case "tuples": {
        if (!Array.isArray(value)) break;
        const cols = child.cols;
        const s = stmt(db, `INSERT INTO ${child.table} (${fk}, ${cols.map((c) => c.column).join(", ")}) VALUES (${marks(cols.length + 1)})`);
        for (const t of value as unknown[][]) s.run(id, ...cols.map((c, i) => toDb(c.type, t[i])));
        break;
      }
    }
  }
}

const mainValues = (def: TableDef, rec: Rec): Cell[] => def.cols.map((c) => toDb(c.type, getPath(rec, c.path)));

export function insertRecord(db: DatabaseSync, def: TableDef, rec: Rec, position: number): void {
  const names = ["id", "created_at", "updated_at", "position", ...def.cols.map((c) => c.column)];
  stmt(db, `INSERT INTO ${def.table} (${names.join(", ")}) VALUES (${marks(names.length)})`)
    .run(rec.id as string, rec.createdAt as number, rec.updatedAt as number, position, ...mainValues(def, rec));
  insertChildren(db, def, rec);
}

/** UPDATE of the main row, then every child table's rows for the id are deleted and written again. */
export function updateRecord(db: DatabaseSync, def: TableDef, rec: Rec, position: number): void {
  const sets = ["created_at", "updated_at", "position", ...def.cols.map((c) => c.column)].map((n) => `${n} = ?`);
  stmt(db, `UPDATE ${def.table} SET ${sets.join(", ")} WHERE id = ?`)
    .run(rec.createdAt as number, rec.updatedAt as number, position, ...mainValues(def, rec), rec.id as string);
  for (const t of new Set(def.children.map((c) => c.table))) stmt(db, `DELETE FROM ${t} WHERE ${def.fk} = ?`).run(rec.id as string);
  insertChildren(db, def, rec);
}

export function deleteRecord(db: DatabaseSync, def: TableDef, id: string): void {
  stmt(db, `DELETE FROM ${def.table} WHERE id = ?`).run(id);   // children go by ON DELETE CASCADE
}

export function setPosition(db: DatabaseSync, def: TableDef, id: string, position: number): void {
  stmt(db, `UPDATE ${def.table} SET position = ? WHERE id = ?`).run(position, id);
}

export function deleteAll(db: DatabaseSync, def: TableDef): void {
  stmt(db, `DELETE FROM ${def.table}`).run();
}
