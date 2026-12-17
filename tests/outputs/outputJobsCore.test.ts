import { describe, expect, it } from "vitest";
import { emptyManifest, upsertEntry, type OutputEntry, type OutputManifest } from "../../shared/crawl/outputManifest";
import { NO_OUTPUTS, type OutputSpec } from "../../shared/crawl/outputs";
import { TEST_CONFIG } from "../engine/engineHelpers";
import {
  failEntries, pendingEntries, pendingToResume, planAfterCrawl, readyNotice, mergeBuilt, specOfEntries,
} from "../../electron/features/outputs/outputJobsCore";

const ID = "0123456789abcdef";
const ID2 = "fedcba9876543210";
const entry = (o: Partial<OutputEntry> = {}): OutputEntry => ({
  id: "report", kind: "report", formats: ["md"], files: ["report.md"], options: { all: false }, state: "ready", errors: [],
  createdAt: 5, crawlStatus: "done", urlCount: 3, ...o,
});
const both: OutputSpec = { reportMd: true, reportPdf: true, sitemap: { formats: ["xml", "csv"], all: true } };
const withOutputs = { ...TEST_CONFIG, outputs: both };

describe("planAfterCrawl", () => {
  it("returns the spec for done and stopped crawls that ask for outputs", () => {
    expect(planAfterCrawl({ status: "done" }, withOutputs)).toEqual(both);
    expect(planAfterCrawl({ status: "stopped" }, withOutputs)).toEqual(both);
  });
  it("returns null for every other end, for no config and for a config that asks for nothing", () => {
    for (const status of ["paused", "interrupted", "failed", "running", null] as const) expect(planAfterCrawl({ status }, withOutputs)).toBeNull();
    expect(planAfterCrawl({ status: "done" }, null)).toBeNull();
    expect(planAfterCrawl({ status: "done" }, { ...TEST_CONFIG, outputs: NO_OUTPUTS })).toBeNull();
  });
});

describe("pendingEntries", () => {
  it("makes one pending entry per kind asked for, with the formats and no files yet", () => {
    const es = pendingEntries(both, 9, "stopped");
    expect(es.map((e) => [e.id, e.state, e.files, e.formats, e.crawlStatus, e.createdAt])).toEqual([
      ["report", "pending", [], ["md", "pdf"], "stopped", 9],
      ["sitemap", "pending", [], ["xml", "csv"], "stopped", 9],
    ]);
    expect(es[1]?.options).toEqual({ all: true });
  });
  it("skips the kinds not asked for", () => {
    expect(pendingEntries({ reportMd: false, reportPdf: true, sitemap: null }, 1, "done").map((e) => e.formats)).toEqual([["pdf"]]);
    expect(pendingEntries(NO_OUTPUTS, 1, "done")).toEqual([]);
  });
});

describe("specOfEntries", () => {
  it("is the inverse of pendingEntries", () => {
    expect(specOfEntries(pendingEntries(both, 1, "done"))).toEqual(both);
    expect(specOfEntries([])).toEqual(NO_OUTPUTS);
  });
});

describe("mergeBuilt", () => {
  const base = upsertEntry(emptyManifest(ID), entry({ id: "report", state: "pending", files: [] }));
  it("replaces entries by id and leaves the other kind alone", () => {
    const m = upsertEntry(base, entry({ id: "sitemap", kind: "sitemap", formats: ["xml"], files: ["sitemap.xml"] }));
    const out = mergeBuilt(m, [entry({ files: ["report.md"] })], null);
    expect(out.entries.map((e) => [e.id, e.state])).toEqual([["report", "ready"], ["sitemap", "ready"]]);
  });
  it("a printed PDF turns the pending report ready", () => {
    const built = entry({ formats: ["md", "pdf"], files: ["report.md", "report.pdf"], state: "pending" });
    const out = mergeBuilt(base, [built], { ok: true });
    expect(out.entries[0]).toMatchObject({ state: "ready", errors: [], files: ["report.md", "report.pdf"] });
  });
  it("a PDF that fails beside a good Markdown report is partial, with the error, and report.pdf is not listed", () => {
    const built = entry({ formats: ["md", "pdf"], files: ["report.md", "report.pdf"], state: "pending" });
    const out = mergeBuilt(base, [built], { ok: false, error: "x".repeat(500) });
    const e = out.entries[0];
    expect(e?.state).toBe("partial");
    expect(e?.files).toEqual(["report.md"]);
    expect(e?.errors[0]).toMatch(/^pdf: x+/);
    expect(e?.errors[0]?.length).toBeLessThanOrEqual(300);
  });
  it("a PDF-only report whose PDF fails is failed", () => {
    const built = entry({ formats: ["pdf"], files: ["report.pdf"], state: "pending" });
    const e = mergeBuilt(base, [built], { ok: false, error: "no printer" }).entries[0];
    expect(e).toMatchObject({ state: "failed", files: [], errors: ["pdf: no printer"] });
  });
  it("keeps earlier errors of the build when the PDF is fine", () => {
    const built = entry({ formats: ["md", "pdf"], files: ["report.pdf"], state: "pending", errors: ["md: disk full"] });
    expect(mergeBuilt(base, [built], { ok: true }).entries[0]?.state).toBe("partial");
  });
  it("does not touch the input manifest", () => {
    const before = JSON.stringify(base);
    mergeBuilt(base, [entry()], null);
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("failEntries", () => {
  it("marks every entry failed with one clipped line", () => {
    const es = failEntries(pendingEntries(both, 1, "done"), "Took too long\nreally" + "!".repeat(400));
    expect(es.every((e) => e.state === "failed" && e.files.length === 0)).toBe(true);
    expect(es[0]?.errors[0]).toHaveLength(300);
    expect(es[0]?.errors[0]).not.toContain("\n");
  });
});

describe("pendingToResume", () => {
  const manifest = (id: string, ...es: OutputEntry[]): OutputManifest => es.reduce(upsertEntry, emptyManifest(id));
  it("lists crawls with a pending entry whose crawl file exists, with the kinds and the spec to rebuild", () => {
    const m1 = manifest(ID, ...pendingEntries(both, 1, "done"));
    const m2 = manifest(ID2, entry({ state: "pending" }));
    const r = pendingToResume([m1, m2], (id) => id === ID);
    expect(r).toEqual([{ crawlId: ID, kinds: ["report", "sitemap"], spec: both }]);
  });
  it("ignores ready and failed entries and manifests with nothing pending", () => {
    const m = manifest(ID, entry({ state: "ready" }), entry({ id: "sitemap", kind: "sitemap", state: "failed" }));
    expect(pendingToResume([m, emptyManifest(ID2)], () => true)).toEqual([]);
  });
  it("only the pending kind is rebuilt", () => {
    const m = manifest(ID, entry({ state: "ready" }), entry({ id: "sitemap", kind: "sitemap", formats: ["json"], files: [], state: "pending" }));
    expect(pendingToResume([m], () => true)).toEqual([{ crawlId: ID, kinds: ["sitemap"], spec: { reportMd: false, reportPdf: false, sitemap: { formats: ["json"], all: false } } }]);
  });
});

describe("readyNotice", () => {
  const rep = entry();
  const site = entry({ id: "sitemap", kind: "sitemap" });
  it("names the kinds that are ready", () => {
    expect(readyNotice("example.com", [rep, site])).toEqual({ title: "Outputs ready", body: "example.com: report and sitemap" });
    expect(readyNotice("example.com", [site]).body).toBe("example.com: sitemap");
  });
  it("counts a partial entry as ready, and leaves out failed and pending ones", () => {
    expect(readyNotice("a.test", [entry({ state: "partial" }), entry({ id: "sitemap", kind: "sitemap", state: "failed" })]).body).toBe("a.test: report");
  });
});
