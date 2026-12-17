// One output run over a finished crawl: reads the crawl file, writes every non-PDF file into `dir` atomically and
// returns the manifest entries. The PDF is printed by the caller from `reportHtml`. Never imports electron.
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { MAX_ERROR_CHARS, type OutputEntry, type OutputState } from "../../../shared/crawl/outputManifest";
import type { OutputKind, OutputSpec, SitemapFormat } from "../../../shared/crawl/outputs";
import { writeFileAtomic } from "../crawl/csvWrite";
import { readCrawlFacts, readReportModel, selectSitemapPages, type CrawlFacts } from "./outputModel";
import { writeReportHtml, type ReportFonts } from "./reportHtml";
import { writeReportMd } from "./reportMd";
import { buildTree } from "./sitemapTree";
import { sitemapCsvLines, writeSitemapJson, writeSitemapMd } from "./sitemapText";
import { writeSitemapXml } from "./sitemapXml";

export interface BuildInput {
  db: DatabaseSync; crawlId: string; spec: OutputSpec; dir: string; now: number; fonts?: ReportFonts;
}
export interface BuildResult { entries: OutputEntry[]; reportHtml: string | null }

const OLD_FILES: Record<OutputKind, RegExp> = { sitemap: /^sitemap(-\d+)?\.(xml|md|csv|json)$/, report: /^report\.(md|pdf)$/ };

async function removeOld(dir: string, kind: OutputKind): Promise<void> {
  for (const name of await readdir(dir).catch(() => [] as string[])) if (OLD_FILES[kind].test(name)) await rm(join(dir, name), { force: true });
}

async function writeText(path: string, text: string): Promise<void> {
  await writeFileAtomic(path, async (sink) => { await sink(text); return text.length; });
}

const oneLine = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, MAX_ERROR_CHARS);

function entryOf(kind: OutputKind, facts: CrawlFacts, o: Omit<OutputEntry, "id" | "kind" | "crawlStatus" | "createdAt">, now: number): OutputEntry {
  return { id: kind, kind, crawlStatus: facts.status, createdAt: now, ...o };
}

/** Each format is tried on its own: files that were written stay, and a failure is listed. */
async function buildSitemap(db: DatabaseSync, facts: CrawlFacts, dir: string, now: number, s: { formats: SitemapFormat[]; all: boolean }): Promise<OutputEntry> {
  const files: string[] = [];
  const errors: string[] = [];
  let urlCount = 0;
  const attempt = async (format: SitemapFormat, run: () => Promise<string[]>): Promise<void> => {
    try { files.push(...await run()); } catch (e) { errors.push(`${format}: ${oneLine(e)}`); }
  };
  const listed = { all: s.all, xmlOnly: false };
  for (const format of s.formats) {
    if (format === "xml") {
      await attempt(format, async () => {
        const pages = [...selectSitemapPages(db, facts, { all: false, xmlOnly: true })];   // search engines get indexable pages of one origin
        urlCount = Math.max(urlCount, pages.length);
        const parts = writeSitemapXml(pages, facts.siteOrigin);
        for (const p of parts) await writeText(join(dir, p.name), p.text);
        return parts.map((p) => p.name).sort((a, b) => (a === "sitemap.xml" ? -1 : b === "sitemap.xml" ? 1 : a.localeCompare(b, "en", { numeric: true })));
      });
    } else if (format === "md") {
      await attempt(format, async () => {
        const pages = [...selectSitemapPages(db, facts, listed)];
        urlCount = Math.max(urlCount, pages.length);
        await writeText(join(dir, "sitemap.md"), writeSitemapMd(buildTree(pages), facts, now));
        return ["sitemap.md"];
      });
    } else if (format === "csv") {
      await attempt(format, async () => {
        let n = 0;
        await writeFileAtomic(join(dir, "sitemap.csv"), async (sink) => {
          let buf = "";
          for (const line of sitemapCsvLines(selectSitemapPages(db, facts, listed))) {
            buf += line; n++;
            if (buf.length > 65_536) { await sink(buf); buf = ""; }
          }
          if (buf !== "") await sink(buf);
          return n;
        });
        urlCount = Math.max(urlCount, n - 1);   // minus the header line
        return ["sitemap.csv"];
      });
    } else {
      await attempt(format, async () => {
        const pages = [...selectSitemapPages(db, facts, listed)];
        urlCount = Math.max(urlCount, pages.length);
        await writeText(join(dir, "sitemap.json"), writeSitemapJson(pages, facts, now));
        return ["sitemap.json"];
      });
    }
  }
  const state: OutputState = errors.length === 0 ? "ready" : files.length > 0 ? "partial" : "failed";
  return entryOf("sitemap", facts, { formats: s.formats, files, options: { all: s.all }, state, errors, urlCount }, now);
}

async function buildReport(db: DatabaseSync, facts: CrawlFacts, o: BuildInput, sitemapFiles: string[]): Promise<{ entry: OutputEntry; html: string | null }> {
  const { spec } = o;
  const formats = [...(spec.reportMd ? ["md"] : []), ...(spec.reportPdf ? ["pdf"] : [])];
  const files: string[] = [];
  const errors: string[] = [];
  let html: string | null = null;
  let urlCount = 0;
  try {
    const model = readReportModel(db, facts, o.now, sitemapFiles);
    urlCount = model.totals.crawled;
    if (spec.reportMd) {
      try { await writeText(join(o.dir, "report.md"), writeReportMd(model)); files.push("report.md"); } catch (e) { errors.push(`md: ${oneLine(e)}`); }
    }
    if (spec.reportPdf) {
      try { html = writeReportHtml(model, o.fonts); files.push("report.pdf"); } catch (e) { errors.push(`pdf: ${oneLine(e)}`); }
    }
  } catch (e) {
    errors.push(oneLine(e));
  }
  // The PDF is listed but not written yet: the entry stays pending until the caller prints it.
  const state: OutputState = html !== null ? "pending" : errors.length === 0 ? "ready" : files.length > 0 ? "partial" : "failed";
  return { entry: entryOf("report", facts, { formats, files, options: { all: false }, state, errors, urlCount }, o.now), html };
}

export async function buildOutputs(o: BuildInput): Promise<BuildResult> {
  await mkdir(o.dir, { recursive: true, mode: 0o700 });
  const facts = readCrawlFacts(o.db, o.crawlId);
  const entries: OutputEntry[] = [];
  let sitemapFiles: string[] = [];
  if (o.spec.sitemap !== null) {
    await removeOld(o.dir, "sitemap");
    const e = await buildSitemap(o.db, facts, o.dir, o.now, o.spec.sitemap);
    entries.push(e);
    sitemapFiles = e.files.filter((f) => f.endsWith(".xml"));
  }
  let reportHtml: string | null = null;
  if (o.spec.reportMd || o.spec.reportPdf) {
    await removeOld(o.dir, "report");
    const r = await buildReport(o.db, facts, o, sitemapFiles);
    entries.unshift(r.entry);
    reportHtml = r.html;
  }
  return { entries, reportHtml };
}
