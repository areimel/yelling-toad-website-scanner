import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { healManifest, removeEntry, upsertEntry, type OutputEntry } from "../../shared/crawl/outputManifest";
import { outputsDirFor, outputsFolder } from "../../electron/features/crawl/crawlFilesCore";
import { outputsDirOf } from "../../cli/dataDir";
import { readManifest, writeManifest } from "../../electron/features/outputs/manifestStore";
import { isBuildMessage, isWorkerReply } from "../../electron/features/outputs/outputProtocol";

const entry = (o: Partial<OutputEntry> = {}): OutputEntry => ({
  id: "report", kind: "report", formats: ["md"], files: ["report.md"], options: { all: false }, state: "ready", errors: [],
  createdAt: 5, crawlStatus: "done", urlCount: 3, ...o,
});
const ID = "0123456789abcdef";

describe("manifest", () => {
  it("drops an entry with a path in a file name and keeps a good one", () => {
    const m = healManifest({ version: 1, entries: [entry({ files: ["../x.md"] }), entry({ id: "sitemap", kind: "sitemap", files: ["sitemap.xml"] })] }, ID);
    expect(m.entries.map((e) => e.id)).toEqual(["sitemap"]);
  });
  it("heals junk to an empty manifest and clips errors", () => {
    expect(healManifest("x", ID).entries).toEqual([]);
    expect(healManifest({ version: 2, entries: [entry()] }, ID).entries).toEqual([]);
    expect(healManifest({ version: 1, entries: [entry({ errors: ["x".repeat(900)] })] }, ID).entries[0]?.errors[0]).toHaveLength(300);
  });
  it("upserts by id and removes", () => {
    let m = healManifest({ version: 1, entries: [entry()] }, ID);
    m = upsertEntry(m, entry({ state: "failed" }));
    expect(m.entries).toHaveLength(1);
    expect(m.entries[0]?.state).toBe("failed");
    m = upsertEntry(m, entry({ id: "sitemap", kind: "sitemap", files: [] }));
    expect(m.entries.map((e) => e.id)).toEqual(["report", "sitemap"]);
    expect(removeEntry(m, "report").entries.map((e) => e.id)).toEqual(["sitemap"]);
  });
  it("round-trips through the folder and reads a missing one as empty", async () => {
    const dir = join(mkdtempSync(join(tmpdir(), "yt-man-")), "sub");
    expect(readManifest(dir, ID).entries).toEqual([]);
    await writeManifest(dir, upsertEntry({ version: 1, crawlId: ID, entries: [] }, entry()));
    expect(readManifest(dir, ID).entries).toHaveLength(1);
    expect(readdirSync(dir)).toEqual(["manifest.json"]);
  });
  it("puts outputs in outputs/<id> and refuses a bad id", () => {
    expect(outputsFolder("/d")).toBe("/d/outputs");
    expect(outputsDirFor("/d", ID)).toBe(`/d/outputs/${ID}`);
    expect(outputsDirOf("/d", ID)).toBe(`/d/outputs/${ID}`);
    expect(() => outputsDirOf("/d", "../x")).toThrow("Invalid crawl id");
  });
  it("checks worker messages", () => {
    expect(isBuildMessage({ t: "build", crawlId: ID, dbPath: "a", dir: "b", spec: { reportMd: true, reportPdf: false, sitemap: null }, now: 1 })).toBe(true);
    expect(isBuildMessage({ t: "build", crawlId: ID, dbPath: "a", dir: "b", spec: { reportMd: 1 }, now: 1 })).toBe(false);
    expect(isWorkerReply({ t: "built", entries: [entry()], reportHtml: null })).toBe(true);
    expect(isWorkerReply({ t: "built", entries: [entry({ files: ["../a.md"] })], reportHtml: null })).toBe(false);
    expect(isWorkerReply({ t: "error", message: "m" })).toBe(true);
    expect(isWorkerReply({ t: "built" })).toBe(false);
  });
});
