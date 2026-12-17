// The crawl report as one HTML document, for printing to PDF. Same sections as reportMd.ts. Pure; never imports
// electron. Every crawled string is HTML-escaped; the page has no script and a CSP that allows nothing but inline
// styles and data: fonts and images. Fonts arrive as base64 woff2 from the caller (reportFonts.ts bundles them for the
// app; tests pass none), so this file loads under vitest without an asset loader.
import { SEVERITIES } from "../../../shared/crawl/issues";
import { formatCount } from "../../../shared/format";
import { htmlEscape as e } from "./escape";
import type { ReportModel } from "./outputModel";

/** Base64 woff2 data for the two faces; either may be missing. */
export interface ReportFonts { regular?: string; condensed?: string }
/** Fonts are left out when together they would pass this many characters. */
export const FONT_BUDGET_CHARS = 1_500_000;

export const REPORT_CSP = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";

const iso = (ms: number | null): string => (ms === null ? "unknown" : new Date(ms).toISOString());
const plural = (n: number, one: string, many: string): string => `${formatCount(n)} ${n === 1 ? one : many}`;

function fontFaces(fonts: ReportFonts | undefined): string {
  const regular = fonts?.regular ?? "";
  const condensed = fonts?.condensed ?? "";
  if (regular.length + condensed.length > FONT_BUDGET_CHARS) return "";
  const face = (family: string, weight: number, b64: string): string =>
    b64 === "" ? "" : `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
  return face("Barlow", 400, regular) + face("Barlow Condensed", 600, condensed);
}

const STYLE = `
@page{size:A4;margin:16mm}
body{font-family:'Barlow',Arial,sans-serif;font-size:10.5pt;color:#111;line-height:1.4;margin:0}
h1,h2,h3{font-family:'Barlow Condensed','Barlow',Arial,sans-serif;font-weight:600;margin:0}
h1{font-size:24pt;margin-bottom:2pt}h2{font-size:15pt;margin:16pt 0 6pt;border-bottom:1px solid #999;padding-bottom:2pt}
h3{font-size:12pt;margin:10pt 0 4pt}
ul,ol{margin:0;padding-left:16pt}li{margin:2pt 0;overflow-wrap:anywhere}
.when{color:#555;margin:0 0 8pt}
`;

export function writeReportHtml(m: ReportModel, fonts?: ReportFonts): string {
  const f = m.facts;
  const host = (() => { try { return new URL(f.siteOrigin).host; } catch { return f.siteOrigin; } })();
  const b: string[] = [];
  b.push(`<h1>Crawl report: ${e(host)}</h1>`, `<p class="when">Generated ${e(iso(m.generatedAt))}.</p>`);
  b.push("<h2>Summary</h2>", "<ul>");
  b.push(`<li>Start address: ${e(f.startUrl)}</li>`, `<li>Mode: ${e(f.mode)}</li>`, `<li>Status: ${e(f.status)}</li>`);
  b.push(`<li>Started: ${e(iso(f.startedAt))}</li>`, `<li>Finished: ${e(iso(f.finishedAt))}</li>`);
  b.push(`<li>Addresses found: ${formatCount(m.totals.discovered)}</li>`, `<li>Internal pages crawled: ${formatCount(m.totals.internal)}</li>`);
  b.push(`<li>External addresses checked: ${formatCount(m.totals.external)}</li>`);
  b.push(`<li>Indexable pages: ${formatCount(m.indexable.yes)} of ${formatCount(m.indexable.yes + m.indexable.no)}</li>`);
  if (m.statusClasses.length > 0) b.push(`<li>Response codes: ${m.statusClasses.map((c) => `${c.cls === "none" ? "no response" : c.cls} ${formatCount(c.count)}`).join(", ")}</li>`);
  b.push("</ul>", "<h2>Issues</h2>");
  if (m.issues.length === 0) b.push("<p>No issues found.</p>");
  for (const sev of SEVERITIES) {
    const list = m.issues.filter((i) => i.severity === sev.id);
    if (list.length === 0) continue;
    b.push(`<h3>${e(sev.label)} (${formatCount(list.reduce((a, i) => a + i.count, 0))})</h3>`, "<ul>");
    for (const i of list) {
      b.push(`<li><strong>${e(i.label)}</strong>: ${formatCount(i.count)}`);
      if (i.examples.length > 0) b.push(`<ul>${i.examples.map((u) => `<li>${e(u)}</li>`).join("")}</ul>`);
      b.push("</li>");
    }
    b.push("</ul>");
  }
  b.push("<h2>Pages with the most issues</h2>");
  if (m.topPages.length === 0) b.push("<p>None.</p>");
  else b.push("<ol>", ...m.topPages.map((p) => `<li>${e(p.url)}: ${plural(p.issueCount, "issue", "issues")}, ${plural(p.errors, "error", "errors")}</li>`), "</ol>");
  if (m.sitemapFiles.length > 0) {
    b.push("<h2>Sitemap</h2>", `<ul>${m.sitemapFiles.map((s) => `<li>${e(s)}</li>`).join("")}</ul>`);
    if (m.otherOriginPages > 0) b.push(`<p>${formatCount(m.otherOriginPages)} pages on other origins are not in sitemap.xml.</p>`);
  }
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}">`
    + `<title>Crawl report: ${e(host)}</title><style>${fontFaces(fonts)}${STYLE}</style></head><body>\n${b.join("\n")}\n</body></html>\n`;
}
