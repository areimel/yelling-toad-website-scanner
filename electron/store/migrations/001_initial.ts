// Schema 001. CHECKs mirror the heal() rules in shared/collections (lengths count characters, so they are never
// stricter than the UTF-16 limits there); heal() stays the one source of field rules. Never edit a shipped
// migration: add 002_*.ts and list it in index.ts.
import type { Migration } from "./index";

const ID = "id TEXT PRIMARY KEY CHECK (length(id) = 16)";
const STAMPS = "created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, position INTEGER NOT NULL";
const BOOL = (name: string): string => `${name} INTEGER NOT NULL DEFAULT 0 CHECK (${name} IN (0, 1))`;
const DATE = (name: string): string => `${name} TEXT CHECK (${name} IS NULL OR (length(${name}) = 10 AND ${name} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))`;

const sql = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;

CREATE TABLE notes (
  ${ID}, ${STAMPS},
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 100000),
  ${BOOL("pinned")}
);

CREATE TABLE tasks (
  ${ID}, ${STAMPS},
  title TEXT NOT NULL CHECK (title <> '' AND length(title) <= 500),
  ${BOOL("done")},
  ${DATE("due")}
);

CREATE TABLE snippets (
  ${ID}, ${STAMPS},
  label TEXT NOT NULL DEFAULT '' CHECK (length(label) <= 100),
  text TEXT NOT NULL CHECK (text <> '' AND length(text) <= 20000)
);
`;

export const INITIAL: Migration = { version: 1, name: "initial", sql };
