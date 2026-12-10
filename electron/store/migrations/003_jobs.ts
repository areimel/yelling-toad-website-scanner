// Schema 003: the jobs (queue) and schedules collections. CHECKs mirror the heal() rules in shared/collections/jobs.ts and
// schedules.ts. jobs.schedule_id has no foreign key on purpose: a job outlives the schedule that queued it.
import { CRAWL_MODES } from "../../../shared/crawl/status";
import { JOB_SOURCES, REPEATS } from "../../../shared/jobs/types";
import type { Migration } from "./index";

const ID = "id TEXT PRIMARY KEY CHECK (length(id) = 16)";
const STAMPS = "created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, position INTEGER NOT NULL";
const list = (items: readonly string[]): string => items.map((s) => `'${s}'`).join(", ");
const TIME = "INTEGER CHECK (%C IS NULL OR %C >= 0)";
const time = (c: string): string => `${c} ${TIME.replaceAll("%C", c)}`;

const sql = `
CREATE TABLE schedules (
  ${ID}, ${STAMPS},
  name TEXT NOT NULL CHECK (name <> '' AND length(name) <= 120),
  start_url TEXT NOT NULL CHECK (start_url <> '' AND length(start_url) <= 2048),
  mode TEXT NOT NULL CHECK (mode IN (${list(CRAWL_MODES)})),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  date TEXT NOT NULL CHECK (length(date) = 10),
  time TEXT NOT NULL CHECK (length(time) = 5),
  repeat TEXT NOT NULL CHECK (repeat IN (${list(REPEATS)})),
  every INTEGER NOT NULL CHECK (every BETWEEN 1 AND 99),
  weekdays INTEGER NOT NULL CHECK (weekdays BETWEEN 0 AND 127),
  end_date TEXT CHECK (end_date IS NULL OR length(end_date) = 10),
  ${time("next_run_at")},
  ${time("last_run_at")},
  ${time("last_missed_at")}
);
CREATE TABLE jobs (
  ${ID}, ${STAMPS},
  start_url TEXT NOT NULL CHECK (start_url <> '' AND length(start_url) <= 2048),
  mode TEXT NOT NULL CHECK (mode IN (${list(CRAWL_MODES)})),
  source TEXT NOT NULL CHECK (source IN (${list(JOB_SOURCES)})),
  schedule_id TEXT CHECK (schedule_id IS NULL OR length(schedule_id) = 16),
  last_error TEXT NOT NULL DEFAULT '' CHECK (length(last_error) <= 200)
);
`;

export const JOBS: Migration = { version: 3, name: "jobs", sql };
