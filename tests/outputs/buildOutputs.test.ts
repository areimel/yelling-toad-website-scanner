import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { META_KEYS } from "../../electron/engine/schema";
import { buildOutputs } from "../../electron/features/outputs/buildOutputs";
import { NO_OUTPUTS } from "../../shared/crawl/outputs";
import { TEST_CONFIG } from "../engine/engineHelpers";
import { addUrl, emptyCrawlDb } from "../crawl/queryDb";

function sample() {
  const db = emptyCrawlDb();
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run(META_KEYS.startUrl, "https://example.com/");
  meta.run(META_KEYS.mode, "raw");
  meta.run(META_KEYS.status, "done");
  meta.run(META_KEYS.config, JSON.stringify(TEST_CONFIG));
  addUrl(db, 1, "https://example.com/", { title: "Home", indexable: 1, index_reason: "ok" });
  addUrl(db, 2, "https://example.com/a", { title: "A", indexable: 1, index_reason: "ok" });
  addUrl(db, 3, "https://example.com/n", { title: "N", indexable: 0, index_reason: "noindex" });
  return db;
}
const tmp = () => join(mkdtempSync(join(tmpdir(), "yt-out-")), "out");

describe("buildOutputs", () => {
  it("writes the report and the chosen sitemap formats and replaces the old ones", async () => {
    const db = sample();
    const dir = tmp();
    const r = await buildOutputs({ db, crawlId: "c1", dir, now: 1000, spec: { reportMd: true, reportPdf: false, sitemap: { formats: ["xml", "csv"], all: false } } });
    expect(readdirSync(dir).sort()).toEqual(["report.md", "sitemap.csv", "sitemap.xml"]);
    expect(r.entries.map((e) => [e.id, e.state, e.files])).toEqual([["report", "ready", ["report.md"]], ["sitemap", "ready", ["sitemap.xml", "sitemap.csv"]]]);
    expect(r.reportHtml).toBeNull();
    expect(readFileSync(join(dir, "sitemap.xml"), "utf8")).toContain("<loc>https://example.com/a</loc>");
    const again = await buildOutputs({ db, crawlId: "c1", dir, now: 2000, spec: { reportMd: false, reportPdf: false, sitemap: { formats: ["json"], all: true } } });
    expect(readdirSync(dir).sort()).toEqual(["report.md", "sitemap.json"]);   // the report kind was not asked for, so it stays
    expect(again.entries).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, "sitemap.json"), "utf8")).pages).toHaveLength(3);
  });
  it("hands back the PDF's HTML and leaves the entry pending", async () => {
    const r = await buildOutputs({ db: sample(), crawlId: "c1", dir: tmp(), now: 1, spec: { reportMd: true, reportPdf: true, sitemap: null } });
    const e = r.entries[0];
    expect(e?.files).toEqual(["report.md", "report.pdf"]);
    expect(e?.state).toBe("pending");
    expect(r.reportHtml).toContain("<html");
  });
  it("makes nothing for an empty spec", async () => {
    const dir = tmp();
    const r = await buildOutputs({ db: sample(), crawlId: "c1", dir, now: 1, spec: NO_OUTPUTS });
    expect(r.entries).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });
});
