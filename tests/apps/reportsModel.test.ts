import { describe, expect, it } from "vitest";
import type { Crawl } from "../../shared/collections/crawls";
import type { OutputEntry, OutputManifest } from "../../shared/crawl/outputManifest";
import {
  canMakeOutputs, entryNote, entryTitle, formatsLabel, groupOutputs, hasOutputsFor, pickSelection, severityRank, sitemapRowCells,
} from "../../renderer/apps/reports/reportsModel";

const entry = (kind: "report" | "sitemap", over: Partial<OutputEntry> = {}): OutputEntry => ({
  id: kind, kind, formats: kind === "report" ? ["md", "pdf"] : ["xml", "md"], files: [], options: { all: false }, state: "ready",
  errors: [], createdAt: 1000, crawlStatus: "done", urlCount: 12, ...over,
});
const manifest = (crawlId: string, entries: OutputEntry[]): OutputManifest => ({ version: 1, crawlId, entries });
const crawl = (id: string, name: string, startedAt: number): Crawl => ({
  id, name, startUrl: `https://${name}/`, mode: "raw", status: "done", urlCount: 1, issueCount: 0, startedAt, finishedAt: null,
} as Crawl);

describe("formatsLabel", () => {
  it("names the formats in words", () => {
    expect(formatsLabel(["xml", "md"])).toBe("XML, Markdown");
    expect(formatsLabel(["md", "pdf"])).toBe("Markdown, PDF");
    expect(formatsLabel([])).toBe("");
  });
});

describe("entryTitle and entryNote", () => {
  it("says the kind and its formats", () => {
    expect(entryTitle(entry("report"))).toBe("Report (Markdown, PDF)");
    expect(entryTitle(entry("sitemap"))).toBe("Sitemap (XML, Markdown)");
  });
  it("notes states other than ready, with the first error", () => {
    expect(entryNote(entry("report"))).toBeNull();
    expect(entryNote(entry("report", { state: "pending" }))).toBe("Being made");
    expect(entryNote(entry("report", { state: "partial", errors: ["PDF failed"] }))).toBe("Partly made: PDF failed");
    expect(entryNote(entry("sitemap", { state: "failed", errors: [] }))).toBe("Failed");
  });
});

describe("groupOutputs", () => {
  it("groups by crawl, newest crawl first, report before sitemap, and drops empty manifests", () => {
    const g = groupOutputs(
      [manifest("a", [entry("sitemap"), entry("report")]), manifest("b", [entry("sitemap")]), manifest("c", [])],
      [crawl("a", "old.test", 100), crawl("b", "new.test", 900)],
    );
    expect(g.map((x) => x.crawlId)).toEqual(["b", "a"]);
    expect(g[1].entries.map((e) => e.kind)).toEqual(["report", "sitemap"]);
    expect(g[0].name).toBe("new.test");
  });
  it("falls back to the newest entry time and the id when the crawl record is gone", () => {
    const g = groupOutputs([manifest("a", [entry("report", { createdAt: 5 })]), manifest("b", [entry("report", { createdAt: 50 })])], []);
    expect(g.map((x) => x.crawlId)).toEqual(["b", "a"]);
    expect(g[0].name).toBe("Deleted crawl");
  });
});

describe("selection and entry points", () => {
  const groups = groupOutputs([manifest("a", [entry("report"), entry("sitemap")])], [crawl("a", "x.test", 1)]);
  it("prefers the asked crawl's first entry, then the current one, then the first", () => {
    expect(pickSelection(groups, "a", null)).toEqual({ crawlId: "a", outputId: "report" });
    expect(pickSelection(groups, null, { crawlId: "a", outputId: "sitemap" })).toEqual({ crawlId: "a", outputId: "sitemap" });
    expect(pickSelection(groups, null, { crawlId: "gone", outputId: "report" })).toEqual({ crawlId: "a", outputId: "report" });
    expect(pickSelection([], "a", null)).toBeNull();
  });
  it("knows which crawls have outputs and which can make them", () => {
    expect(hasOutputsFor([manifest("a", [entry("report")]), manifest("b", [])], "a")).toBe(true);
    expect(hasOutputsFor([manifest("b", [])], "b")).toBe(false);
    expect(canMakeOutputs("done")).toBe(true);
    expect(canMakeOutputs("stopped")).toBe(true);
    expect(canMakeOutputs("running")).toBe(false);
    expect(canMakeOutputs("paused")).toBe(false);
  });
});

describe("severityRank and sitemapRowCells", () => {
  it("orders errors first", () => {
    expect(["notice", "error", "warning"].sort((a, b) => severityRank(a as "error") - severityRank(b as "error"))).toEqual(["error", "warning", "notice"]);
  });
  it("turns a page into grid cells: path, title, status, indexable, inlinks", () => {
    const p = { id: 1, url: "https://x.test/a", origin: "https://x.test", path: "/a", depth: 1, title: "A", status: 200, indexable: true, indexReason: null, inlinks: 3, lastModified: null };
    expect(sitemapRowCells(p)).toEqual(["https://x.test/a", "A", 200, "Yes", 3]);
    expect(sitemapRowCells({ ...p, indexable: false, title: null, status: null })).toEqual(["https://x.test/a", null, null, "No", 3]);
  });
});
