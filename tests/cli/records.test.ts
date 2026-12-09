import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CliError } from "../../cli/errors";
import { RECORDS_FILE, createRecords } from "../../cli/records";
import type { CrawlFields } from "../../shared/collections/crawls";
import { tempDir } from "./cliIo";

const fields = (name: string, startedAt = 1000): CrawlFields => ({
  name, startUrl: `https://${name}/`, mode: "raw", status: "running", urlCount: 0, issueCount: 0, startedAt, finishedAt: null,
});
const codeOf = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return e instanceof CliError ? e.code : `Error: ${(e as Error).message}`; }
  return "ok";
};

describe("records", () => {
  it("create, update, remove round trip through crawls.json; a fresh folder is created on the first write only", () => {
    const dir = join(tempDir(), "data");
    const r = createRecords(dir, { now: () => 5 });
    expect(r.list()).toEqual([]);
    expect(existsSync(dir)).toBe(false);
    const a = r.create(fields("a.com"));
    expect(a).toMatchObject({ name: "a.com", status: "running", createdAt: 5 });
    expect(a.id).toMatch(/^[0-9a-f]{16}$/);
    const file = JSON.parse(readFileSync(join(dir, RECORDS_FILE), "utf8"));
    expect(file).toMatchObject({ version: 1, items: [{ id: a.id, name: "a.com" }] });
    expect(r.update(a.id, { status: "done", urlCount: 12 })).toMatchObject({ status: "done", urlCount: 12 });
    expect(r.get(a.id)?.urlCount).toBe(12);
    expect(r.remove(a.id).id).toBe(a.id);
    expect(r.list()).toEqual([]);
    expect(codeOf(() => r.update(a.id, { status: "done" }))).toBe("Error: Not found");
  });

  it("re-reads the file each time: a change another process made between two operations is kept", () => {
    const dir = tempDir();
    const mine = createRecords(dir);
    const other = createRecords(dir);
    const a = mine.create(fields("a.com"));
    const b = other.create(fields("b.com"));           // the other process adds a record
    mine.update(a.id, { status: "paused" });           // must not drop b
    expect(mine.list().map((x) => x.name)).toEqual(["a.com", "b.com"]);
    other.update(b.id, { name: "renamed" });           // the other process edits b
    expect(mine.get(b.id)?.name).toBe("renamed");
    expect(mine.get(a.id)?.status).toBe("paused");
  });

  it("a damaged file: reads, update and remove refuse with DATA_DAMAGED and leave it; create moves it aside", () => {
    const dir = tempDir();
    writeFileSync(join(dir, RECORDS_FILE), "{ not json");
    const warnings: string[] = [];
    const r = createRecords(dir, { warn: (m) => warnings.push(m) });
    expect(codeOf(() => r.list())).toBe("DATA_DAMAGED");
    expect(codeOf(() => r.get("0123456789abcdef"))).toBe("DATA_DAMAGED");
    expect(codeOf(() => r.update("0123456789abcdef", { status: "done" }))).toBe("DATA_DAMAGED");
    expect(codeOf(() => r.remove("0123456789abcdef"))).toBe("DATA_DAMAGED");
    expect(readFileSync(join(dir, RECORDS_FILE), "utf8")).toBe("{ not json");
    expect(readdirSync(dir)).toEqual([RECORDS_FILE]);

    r.create(fields("a.com"));
    expect(readdirSync(dir).some((n) => n.startsWith(`${RECORDS_FILE}.unreadable-`))).toBe(true);
    expect(warnings).toHaveLength(1);
    expect(r.list().map((x) => x.name)).toEqual(["a.com"]);
  });

  it("an envelope without items is damaged too", () => {
    const dir = tempDir();
    writeFileSync(join(dir, RECORDS_FILE), JSON.stringify({ version: 1 }));
    expect(codeOf(() => createRecords(dir).list())).toBe("DATA_DAMAGED");
  });

  it("a newer file is refused for reads and writes, and never touched", () => {
    const dir = tempDir();
    const text = JSON.stringify({ version: 99, items: [] });
    writeFileSync(join(dir, RECORDS_FILE), text);
    const r = createRecords(dir);
    expect(codeOf(() => r.list())).toBe("DATA_NEWER");
    expect(codeOf(() => r.create(fields("a.com")))).toBe("DATA_NEWER");
    expect(readFileSync(join(dir, RECORDS_FILE), "utf8")).toBe(text);
  });
});
