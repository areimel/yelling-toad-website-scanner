// Migration 004: jobs and schedules gain an `outputs` JSON column; old rows keep their data. Round trip over the table defs.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { jobs } from "../../shared/collections/jobs";
import { schedules } from "../../shared/collections/schedules";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { createCollection } from "../../electron/store/collectionCore";
import { MIGRATIONS } from "../../electron/store/migrations";
import { configure, migrate } from "../../electron/store/sql/dbCore";
import { createSqlIo } from "../../electron/store/sql/sqlIo";
import { TABLE_DEFS } from "../../electron/store/sql/tables";
import { counters, id, memoryDb } from "./sqlHelpers";

const ID = id(7);
const schedRow = (over = "") => `INSERT INTO schedules (id, created_at, updated_at, position, name, start_url, mode, enabled, date, time, repeat, every, weekdays)
  VALUES ('${ID}', 1, 1, 0, 'Old', 'https://example.com/', 'raw', 1, '2026-12-14', '09:00', 'none', 1, 0) ${over}`;

describe("migration 004 outputs", () => {
  it("adds the columns to a version 3 database and keeps its rows", () => {
    const db = new DatabaseSync(":memory:");
    configure(db);
    migrate(db, MIGRATIONS.filter((m) => m.version <= 3));
    db.exec(schedRow());
    db.exec(`INSERT INTO jobs (id, created_at, updated_at, position, start_url, mode, source) VALUES ('${ID}', 1, 1, 0, 'https://example.com/', 'raw', 'manual')`);
    migrate(db);
    const s = db.prepare("SELECT name, outputs FROM schedules").get() as { name: string; outputs: string };
    expect(s.name).toBe("Old");
    expect(JSON.parse(s.outputs)).toEqual(NO_OUTPUTS);
    expect((db.prepare("SELECT outputs FROM jobs").get() as { outputs: unknown }).outputs).toBeNull();
    // and the collections read the old rows
    const io = (def: keyof typeof TABLE_DEFS) => createSqlIo({ db: () => db, def: TABLE_DEFS[def], version: 1, newer: () => false, ...counters() });
    expect(createCollection(schedules, io("schedules")).list()[0].outputs).toEqual(NO_OUTPUTS);
    expect(createCollection(jobs, io("jobs")).list()[0].outputs).toBeNull();
  });

  it("round trips a spec through both tables", () => {
    const db = memoryDb();
    const spec = { reportMd: true, reportPdf: false, sitemap: { formats: ["xml" as const, "md" as const], all: true } };
    const io = (def: keyof typeof TABLE_DEFS) => createSqlIo({ db: () => db, def: TABLE_DEFS[def], version: 1, newer: () => false, ...counters() });
    const j = createCollection(jobs, io("jobs"));
    j.create({ startUrl: "https://example.com/", mode: "raw", source: "schedule", scheduleId: ID, lastError: "", outputs: spec });
    j.create({ startUrl: "https://example.com/", mode: "raw", source: "manual", scheduleId: null, lastError: "", outputs: null });
    expect(createCollection(jobs, io("jobs")).list().map((r) => r.outputs)).toEqual([spec, null]);
    const s = createCollection(schedules, io("schedules"));
    s.create({
      name: "n", startUrl: "https://example.com/", mode: "raw", enabled: false, date: "2026-12-14", time: "09:00", repeat: "none",
      every: 1, weekdays: 0, endDate: null, nextRunAt: null, lastRunAt: null, lastMissedAt: null, outputs: spec,
    });
    expect(createCollection(schedules, io("schedules")).list()[0].outputs).toEqual(spec);
  });

  it("reads unparseable JSON text as absent", () => {
    const db = memoryDb();
    db.exec(schedRow().replace("weekdays)", "weekdays, outputs)").replace("0) ", "0, 'not json') "));
    const c = createCollection(schedules, createSqlIo({ db: () => db, def: TABLE_DEFS.schedules, version: 1, newer: () => false, ...counters() }));
    expect(c.list()[0].outputs).toEqual(NO_OUTPUTS);
  });
});
